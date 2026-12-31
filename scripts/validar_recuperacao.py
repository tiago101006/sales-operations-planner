"""Ensaio destrutivo apenas em recursos efémeros próprios de Docker Compose."""

import json
import os
import secrets
import select
import subprocess
import tempfile
import time
from pathlib import Path

import backup
import medir_carga
import validar_ciclo
from povoar_empresa import ACCOUNTS, APIClient, populate_company
from preparar_empresa import wait_web

ROOT = backup.ROOT
OUT = ROOT / "tmp/recuperacao.json"


def main():
    (ROOT / "tmp").mkdir(exist_ok=True)
    project = "sop45" + secrets.token_hex(6)
    accounts = [dict(a, password="Test-" + secrets.token_urlsafe(21)) for a in ACCOUNTS]
    os.environ.update(
        COMPOSE_PROJECT_NAME=project,
        COMPOSE_FILE=str(ROOT / "compose.yaml"),
        COMPOSE_PROFILES="",
        MYSQL_DATABASE="sop45",
        MYSQL_USER="sop45",
        MYSQL_PASSWORD=secrets.token_hex(18),
        MYSQL_ROOT_PASSWORD=secrets.token_hex(18),
        BACKEND_PORT="0",
        MYSQL_PORT="0",
        SESSION_COOKIE_SECURE="false",
        SOP_AI_ENABLED="false",
    )
    compose = ["docker", "compose", "-p", project, "-f", str(ROOT / "compose.yaml")]
    OUT.unlink(missing_ok=True)
    try:
        subprocess.run(compose + ["build", "backend"], check=True)
        subprocess.run(compose + ["up", "--wait", "db"], check=True)
        backup.run(
            compose
            + [
                "run",
                "--rm",
                "-T",
                "--no-deps",
                "-e",
                "SPRING_PROFILES_ACTIVE=bootstrap-admin",
                "-e",
                "SPRING_MAIN_WEB_APPLICATION_TYPE=none",
                "-e",
                "SOP_ADMIN_EMAIL",
                "-e",
                "SOP_ADMIN_PASSWORD",
                "backend",
            ],
            env=dict(
                os.environ, SOP_ADMIN_EMAIL=accounts[0]["email"], SOP_ADMIN_PASSWORD=accounts[0]["password"]
            ),
        )
        subprocess.run(compose + ["up", "--wait", "backend"], check=True)
        db, web = [backup.compose_container(s) for s in ("db", "backend")]
        for c in (db, web):
            label = backup.run(
                ["docker", "inspect", "--format", '{{index .Config.Labels "com.docker.compose.project"}}', c]
            )
            if label.decode().strip() != project:
                raise RuntimeError("O contentor não pertence ao ensaio.")
        base = "http://" + backup.run(compose + ["port", "backend", "8080"]).decode().strip()
        print("A preparar os dados na instalação temporária.")
        report = populate_company(
            base, accounts, ROOT / "data/empresa", lambda q: backup.sql(db, q), context=validar_ciclo.CONTEXT
        )
        validar_ciclo.validate(base, accounts, report)
        exercise(base, accounts, db, web, report)
    finally:
        subprocess.run(compose + ["down", "-v", "--rmi", "local"], check=True)


def exercise(base, accounts, db, web, report):
    results = {}

    def passed(name, condition, observed):
        if not condition:
            raise AssertionError(f"{name} ({observed})")
        results[name] = observed
        print(name, observed, flush=True)

    def login(role, url):
        a = next(x for x in accounts if x["key"] == role)
        client = APIClient(url)
        client.login(a["email"], a["password"])
        return client

    def snapshot(url):
        api = login("planeador", url)
        try:
            plans = [
                api.request("GET", "/api/v1/planos/" + c["plano"]["id"] + "/exportacao.csv", raw=True)
                for c in report["ciclos"]
            ]
            meeting = api.request(
                "GET", "/api/v1/reunioes/" + api.request("GET", "/api/v1/ciclos/1")["ciclo"]["reuniaoId"]
            )
            return (
                plans,
                meeting["decisoes"],
                meeting["tarefas"],
                api.all("/api/v1/revisoes/" + rev + "/eventos"),
            )
        finally:
            api.logout()

    subprocess.run(["node", str(ROOT / "frontend-tests/recuperacao.mjs"), base], check=True, timeout=60)
    passed("Rascunho após falha do separador", True, "Recuperado apenas com utilizador e versão originais")
    rev = report["ciclos"][0]["cenarios"]["OTIMISTA"]["revisao"]["id"]
    users = [login(role, base) for role in ("planeador", "planeador2")]
    try:
        writes = medir_carga.load(users, rev)["writes"]
        statuses = sorted(w[0] for w in writes)
        passed("Edições simultâneas", statuses == ["accepted", "conflict409"], statuses)
    finally:
        for api in users:
            api.logout()
    before = snapshot(base)
    counts = [len(x) for x in before]
    passed(
        "Referência antes das falhas",
        counts[:3] == [4, 1, 1] and counts[3] > 0,
        dict(zip(("planos", "decisões", "tarefas", "eventos da revisão"), counts, strict=True)),
    )

    def restart(container):
        start = time.monotonic()
        backup.run(["docker", "start", container])
        if container == db:
            backup.wait_database(db)
        url = "http://" + backup.run(["docker", "port", web, "8080/tcp"]).decode().strip()
        wait_web(url)
        return url, round(time.monotonic() - start, 2)

    backup.run(["docker", "kill", web])
    base, elapsed = restart(web)
    passed("Reinício do servidor (s)", snapshot(base) == before, elapsed)
    results["Ciclo de S&OP"] = len(json.loads((ROOT / "tmp/ciclo-sop.json").read_text())["controlos"])
    digest = backup.data_hash(db)
    # O cliente conserva a transação aberta até à interrupção do MySQL.
    with subprocess.Popen(
        ["docker", "exec", "-i", db, "sh", "-c", backup.MYSQL + " --unbuffered"],
        stdin=subprocess.PIPE,
        stdout=subprocess.PIPE,
        text=True,
    ) as sql:
        sql.stdin.write(
            "START TRANSACTION; UPDATE produto SET nome='Teste sem confirmação' WHERE codigo='NX-001'; SELECT ROW_COUNT();\n"
        )
        sql.stdin.flush()
        if not select.select([sql.stdout], [], [], 15)[0] or sql.stdout.readline().strip() != "1":
            sql.stdin.close()
            raise RuntimeError("A transação não alterou um produto.")
        backup.run(["docker", "kill", db])
        sql.wait(timeout=20)
    base, elapsed = restart(db)
    passed("Reinício do MySQL (s)", backup.data_hash(db) == digest and snapshot(base) == before, elapsed)
    results["Transação sem confirmação"] = "Anulada, dados SQL idênticos"
    with tempfile.TemporaryDirectory(prefix="sop45-") as tmp:
        folder = backup.create_backup(Path(tmp))
        manifest = backup.validate_backup(folder)
        for name in manifest["payloads"]:
            payload = folder / name
            original = payload.stat().st_size
            with payload.open("ab") as stream:
                stream.write(b"alterado")
            try:
                backup.validate_backup(folder)
            except ValueError as exc:
                passed("Alteração detetada em " + name, "Integridade inválida" in str(exc), "Rejeitada")
            else:
                raise AssertionError("Cópia inválida aceite")
            finally:
                with payload.open("r+b") as stream:
                    stream.truncate(original)
        start = time.monotonic()

        def check_copy(url):
            passed(
                "Consulta na cópia restaurada",
                snapshot(url) == before,
                "Planos, decisão, tarefa e eventos coincidentes",
            )

        backup.verify_backup(folder, check_restored=check_copy)
        elapsed = round(time.monotonic() - start, 2)
        rows = manifest["inventory"]["rows"]
        results["Restauro integral (s)"] = elapsed
        results["tabelas"] = len(rows)
        results["registos"] = {
            k: rows[k]
            for k in (
                "produto",
                "plano_publicado",
                "linha_plano",
                "revisao_cenario",
                "evento_revisao",
                "atividade",
                "decisao_reuniao",
                "tarefa_reuniao",
                "avaliacao",
                "lote",
            )
        }
        results["originais"] = len(manifest["files"])
    OUT.write_text(json.dumps(results, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(OUT)


if __name__ == "__main__":
    main()
