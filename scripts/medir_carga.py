"""Ensaio local de carga e escala. Só utiliza o ambiente descartável de testar_interface."""

import hashlib
import json
import math
import os
import platform
import secrets
import subprocess
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime
from decimal import Decimal
from pathlib import Path
from urllib.error import HTTPError

import backup
from povoar_empresa import APIClient
from testar_interface import ROOT
from testar_interface import main as isolated

API = "/api/v1/"
clock = time.perf_counter


def require(ok, label):
    if not ok:
        raise RuntimeError(label)


def now():
    return datetime.now(UTC).isoformat()


def sample(pid):
    fields = Path(f"/proc/{pid}/stat").read_text().rsplit(")", 1)[1].split()
    return (
        (int(fields[11]) + int(fields[12])) / os.sysconf("SC_CLK_TCK"),
        int(fields[21]) * os.sysconf("SC_PAGE_SIZE") / 1048576,
    )


class Resources:
    """CPU total dos processos por tempo decorrido e pico de RSS observado."""

    def __init__(self, java, db):
        mysql = subprocess.check_output(["docker", "inspect", "--format", "{{.State.Pid}}", db], text=True)
        self.pids = {"java": java, "mysql": int(mysql)}
        self.db = db

    def counters(self):
        rows = backup.sql(
            self.db,
            "SHOW GLOBAL STATUS WHERE Variable_name IN "
            "('Com_select','Com_insert','Com_update','Slow_queries','Innodb_buffer_pool_reads')",
        )
        return {name: int(n) for name, n in (line.split() for line in rows.splitlines())}

    def measure(self, fn):
        before = self.counters()
        cpu = {k: sample(pid)[0] for k, pid in self.pids.items()}
        peak = {k: sample(pid)[1] for k, pid in self.pids.items()}
        stop = threading.Event()

        def watch():
            while not stop.wait(0.1):
                for k, pid in self.pids.items():
                    peak[k] = max(peak[k], sample(pid)[1])

        worker = threading.Thread(target=watch)
        worker.start()
        start = clock()
        try:
            result = fn()
        finally:
            elapsed = clock() - start
            stop.set()
            worker.join()
        usage = {}
        for k, pid in self.pids.items():
            seconds, rss = sample(pid)
            usage[k] = {
                "cpuPct": round(100 * (seconds - cpu[k]) / elapsed, 2),
                "rssMiB": round(max(peak[k], rss), 2),
            }
        after = self.counters()
        return dict(
            result,
            seconds=round(elapsed, 3),
            resources=usage,
            sql={k: after[k] - v for k, v in before.items()},
        )


def post(client, route, **data):
    return client.request("POST", API + route, data)


def create_user(admin, i, role):
    email = f"ensaio{i}@ui.test"
    pw = secrets.token_urlsafe(24)
    invite = post(admin, "utilizadores", nome=f"Ensaio {i}", email=email, papeis=[role])
    post(admin, "auth/ativacao", token=invite["token"], password=pw, confirmacao=pw)
    client = APIClient(admin.base)
    client.login(email, pw)
    return client


def month(n):
    return f"{n // 12:04d}-{n % 12 + 1:02d}"


def timed(times, name, fn):
    start = clock()
    result = fn()
    times[name] = round(1000 * (clock() - start), 3)
    return result


def run_case(admin, size, months, end):
    times = {}
    periods = range(end - months + 1, end + 1)
    csv = "produto;periodo;tipo;quantidade;unidade;disponivel_em\n" + "".join(
        f"P{i:04d};{month(t)};VENDAS;{50 + i * 3 + t % 7};un;{month(t + 1)}-01T00:00:00Z\n"
        for i in range(1, size + 1)
        for t in periods
    )
    lot = timed(
        times,
        "csv",
        lambda: admin.request("POST", API + "lotes", upload=("HISTORICO", f"p{size}m{months}.csv", csv)),
    )
    require(lot["estado"] == "VALIDADO" and lot["totalLinhas"] == size * months, "Importação incompleta")
    shared = {"loteHistoricoId": lot["id"], "tipoSerie": "VENDAS", "horizonteMeses": 3}
    for method, params in [
        ("MEDIA_MOVEL", {"janela": 3, "multiplosPassos": "RECURSIVO"}),
        ("ETS", {"variante": "AAN", "historicoMeses": months, "recurso": "SEM_RECURSO"}),
    ]:
        forecast = timed(
            times,
            method,
            lambda method=method, params=params: post(
                admin,
                "execucoes-previsao",
                **shared,
                ultimoPeriodoTreino=month(end),
                corteTemporal=now(),
                metodo=method,
                parametros=params,
            ),
        )
        require(forecast["estado"] == "CONCLUIDA" and forecast["totalLinhas"] == 3 * size, method)
    back = timed(
        times,
        "backtest",
        lambda: post(
            admin,
            "backtests",
            **shared,
            primeiroCorte=month(end - 4),
            ultimoCorte=month(end - 3),
            janelaMediaMovel=3,
            historicoEtsMeses=months - 4,
            corteRealizados=now(),
        ),
    )
    require(back["estado"] == "CONCLUIDO" and back["totalCelulas"] == 6 * size, "Comparação incompleta")
    scenario = timed(
        times,
        "scenario",
        lambda: post(
            admin,
            "cenarios",
            execucaoId=forecast["id"],
            nome=f"Escala {size} x {months}",
            tipo="OTIMISTA",
            fator="1.10",
            pressupostos={"descricao": "Ensaio sintético de carga com aumento de dez por cento."},
        ),
    )
    rev = scenario["revisao"]
    require(rev["totalLinhas"] == size * 3, "Cenário incompleto")
    path = API + "revisoes/" + rev["id"]
    cell = admin.request("GET", path + "/linhas?size=1")["items"][0]
    timed(times, "adjust", lambda: adjust(admin, path, cell, 0, "123.0001"))
    check = admin.request("GET", path + "/linhas?size=1")["items"][0]
    require(Decimal(check["quantidadeFinal"]) == Decimal("123.0001"), "Ajuste não confirmado")
    pdf = timed(times, "pdf", lambda: admin.request("GET", path + "/relatorio.pdf?detalhe=true", raw=True))
    require(pdf.startswith(b"%PDF") and b"%%EOF" in pdf[-100:], "PDF inválido")
    return {
        "products": size,
        "months": months,
        "csvBytes": len(csv.encode()),
        "pdfBytes": len(pdf),
        "revision": rev["id"],
        "timesMs": times,
    }


def adjust(client, path, cell, version, amount):
    return client.request(
        "POST",
        path + "/ajustes",
        {
            "produtoId": cell["produtoId"],
            "periodo": cell["periodo"],
            "quantidade": amount,
            "versaoEsperada": version,
            "justificacao": "Teste de concorrência na revisão.",
        },
    )


def load(users, rev):
    path = API + "revisoes/" + rev
    n = len(users)
    gate = threading.Barrier(n + 1, timeout=60)
    routes = [
        "produtos?size=20",
        "planos?size=10",
        "execucoes-previsao?size=10",
        f"revisoes/{rev}/linhas?size=50",
        "cenarios?size=10",
    ]
    cell = users[0].request("GET", path + "/linhas?size=1")["items"][0]
    version = users[0].request("GET", path)["versao"]

    def reads(i):
        client = users[i]
        timings = []
        gate.wait()
        for j in range(25):
            route = (i + j) % len(routes)
            start = clock()
            data = client.request("GET", API + routes[route])
            timings.append([route, round((clock() - start) * 1000, 3)])
            require(data["items"], routes[route])
        return timings

    def write(i):
        gate.wait()
        start = clock()
        try:
            adjust(users[i], path, cell, version, f"{500 + version * 100 + i}.0000")
            status = "accepted"
        except HTTPError as exc:
            if exc.code != 409:
                raise
            status = "conflict409"
        return [status, round((clock() - start) * 1000, 3)]

    with ThreadPoolExecutor(max_workers=n) as pool:
        tasks = [pool.submit(reads, i) for i in range(n)]
        start = clock()
        gate.wait()
        samples = [pair for task in tasks for pair in task.result()]
        elapsed = clock() - start
        tasks = [pool.submit(write, i) for i in range(n)]
        gate.wait()
        attempts = [task.result() for task in tasks]
    winners = [i for i, (status, _) in enumerate(attempts) if status == "accepted"]
    require(len(winners) == 1, "Número incorreto de ajustes confirmados")
    expected = 500 + version * 100 + winners[0]
    require(
        users[0].request("GET", path)["versao"] == version + 1
        and users[0].request("GET", path + "/ajustes?size=1")["totalElements"] == version + 1
        and Decimal(users[0].request("GET", path + "/linhas?size=1")["items"][0]["quantidadeFinal"])
        == expected,
        "Conflito de edição ou auditoria inconsistente",
    )
    return {
        "users": n,
        "routes": routes,
        "reads": samples,
        "requestsPerSecond": round(len(samples) / elapsed, 2),
        "p95Ms": sorted(t for _, t in samples)[math.ceil(0.95 * len(samples)) - 1],
        "writes": attempts,
    }


def browser(base, password, plan, size):
    env = dict(os.environ, SOP_UI_BASE_URL=base, SOP_UI_PASSWORD=password)
    output = subprocess.check_output(
        ["node", "medir-escala.mjs", plan, str(size)],
        env=env,
        cwd=ROOT / "frontend-tests",
        text=True,
        timeout=180,
    )
    return json.loads(output)


def campaign(base, password, db, pid, logs):
    admin = APIClient(base)
    admin.login("admin@ui.test", password)
    monitor = Resources(pid, db)
    stamp = datetime.now(UTC)
    end = stamp.year * 12 + stamp.month - 2
    jar = ROOT / "backend/target/sales-operations-planner-0.0.1-SNAPSHOT.jar"
    report = {
        "start": now(),
        "cpu": platform.processor() or platform.machine(),
        "cores": os.cpu_count(),
        "platform": platform.platform(),
        "mysql": backup.sql(db, "SELECT VERSION(),@@innodb_buffer_pool_size,@@long_query_time").strip(),
        "java": subprocess.run(
            ["java", "-version"], check=True, capture_output=True, text=True
        ).stderr.splitlines()[0],
        "jar": hashlib.sha256(jar.read_bytes()).hexdigest(),
        "lastMonth": month(end),
        "commit": subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT, text=True).strip(),
        "cases": [],
        "browser": [],
        "load": [],
    }

    def save():
        (logs / "escala.json").write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n")

    print(logs, flush=True)
    approver = create_user(admin, 0, "APROVADOR")
    previous = 0
    for size in (100, 500, 1000):
        for i in range(previous + 1, size + 1):
            post(admin, "produtos", codigo=f"P{i:04d}", nome=f"Produto de ensaio {i}", unidade="un")
        previous = size
        for months in (12, 24, 36):
            result = monitor.measure(lambda size=size, months=months: run_case(admin, size, months, end))
            report["cases"].append(result)
            save()
            print(size, months, result["timesMs"], flush=True)
        route = "revisoes/" + result["revision"]
        post(admin, route + "/submissao", versaoEsperada=1)
        plan = post(approver, route + "/aprovacao", versaoEsperada=2)["planoId"]
        report["browser"].append(browser(base, password, plan, size))
        save()
    users = [create_user(admin, i, "PLANEADOR") for i in range(1, 21)]
    for count in (5, 10, 20):
        data = monitor.measure(lambda count=count: load(users[:count], report["cases"][-2]["revision"]))
        report["load"].append(data)
        print(count, data["p95Ms"], flush=True)
        save()
    report["end"] = now()
    save()


if __name__ == "__main__":
    os.umask(0o077)
    try:
        isolated(load_test=campaign)
    except HTTPError as error:
        print(error.code, error.url.split("/api/")[-1].split("?")[0])
        raise
