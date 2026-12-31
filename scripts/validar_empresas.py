"""Duas instalações descartáveis da Atlas. Executar na raiz com Python 3 e Docker."""
import csv
import io
import json
import os
import secrets
import subprocess
import sys
import tempfile
from contextlib import ExitStack, contextmanager
from datetime import datetime, timezone
from decimal import Decimal
from pathlib import Path

import backup
from povoar_empresa import APIClient

ROOT = backup.ROOT
OUT = ROOT / "tmp/isolamento-empresas.json"
API = "/api/v1/"
ADMIN = "admin@atlas.test"
SKU = "SKU001"


def require(condition, message):
    if not condition:
        raise AssertionError(message)


def history(units):
    rows = (ROOT / "data/exemplos/historico_sku001_valido.csv").read_text().splitlines()
    result = [rows[0]]
    for row in rows[1:]:
        fields = row.split(";")
        fields[3] = str(units)
        result.append(";".join(fields))
    return "\n".join(result) + "\n"


def publish(client, name, units):
    def post(path, body):
        return client.request("POST", API + path, body)

    require(not client.all(API + "produtos"), "Esperava um catálogo vazio.")
    post("produtos", {"codigo": SKU, "nome": name, "unidade": "un"})
    lot = client.request("POST", API + "lotes", upload=("HISTORICO", "vendas.csv", history(units)))
    require(lot["estado"] == "VALIDADO", "Histórico recusado.")
    forecast = post("execucoes-previsao", {
        "loteHistoricoId": lot["id"], "tipoSerie": "VENDAS",
        "corteTemporal": datetime.now(timezone.utc).isoformat(timespec="milliseconds"),
        "ultimoPeriodoTreino": "2026-10", "horizonteMeses": 3, "metodo": "MEDIA_MOVEL",
        "parametros": {"janela": 3, "multiplosPassos": "RECURSIVO"}})
    revision = post("cenarios", {
        "execucaoId": forecast["id"], "nome": "Plano " + name, "tipo": "BASE", "fator": "1.00",
        "pressupostos": {"descricao": "Vendas constantes no trimestre do ensaio de isolamento."}
    })["revisao"]
    path = "revisoes/" + revision["id"]
    post(path + "/submissao", {"versaoEsperada": revision["versao"]})
    version = client.request("GET", API + path)["versao"]
    email = "aprovador@atlas.test"
    invite = post("utilizadores", {"nome": "Aprovação " + name, "email": email, "papeis": ["APROVADOR"]})
    other = APIClient(client.base)
    password = "Teste-" + secrets.token_urlsafe(24)
    other.request("POST", API + "auth/ativacao", {
        "token": invite["token"], "password": password, "confirmacao": password})
    other.login(email, password)
    decision = other.request("POST", API + path + "/aprovacao", {"versaoEsperada": version})
    require(str(decision["planoId"]) == "1", "Esperava o plano n.º 1 numa instalação nova.")


def check_rows(rows, units, base):
    require(len(rows) == 3, "Número de linhas inesperado.")
    for row, period in zip(sorted(rows, key=lambda x: x["periodo"]), ("2026-11", "2026-12", "2027-01")):
        require(row["produto"] == SKU and row["periodo"] == period and row["unidade"] == "un"
                and Decimal(row[base]) == units and Decimal(row["quantidade"]) == units,
                "O plano diverge da referência da empresa.")


def read_plan(url, password, name, units):
    client = APIClient(url)
    client.login(ADMIN, password)
    products = client.all(API + "produtos")
    require([(p["codigo"], p["nome"]) for p in products] == [(SKU, name)], "Catálogo inesperado.")
    require(len(client.all(API + "planos")) == 1, "Esperava apenas um plano.")
    path = API + "planos/1/"
    check_rows(client.all(path + "linhas"), units, "quantidadeBase")
    data = client.request("GET", path + "exportacao.csv", raw=True)
    check_rows(list(csv.DictReader(io.StringIO(data.decode("utf-8-sig")), delimiter=";")),
               units, "quantidade_base")
    return data


@contextmanager
def installation(key):
    project = "atlasdemo" + secrets.token_hex(8)
    env = {k: v for k, v in os.environ.items() if not k.startswith("COMPOSE_")}
    env.update(COMPOSE_PROJECT_NAME=project, COMPOSE_FILE=str(ROOT / "compose.yaml"),
               COMPOSE_DISABLE_ENV_FILE="1", MYSQL_DATABASE="atlas_" + key, MYSQL_USER="atlas_" + key,
               MYSQL_PASSWORD=secrets.token_hex(20), MYSQL_ROOT_PASSWORD=secrets.token_hex(20),
               BACKEND_PORT="0", MYSQL_PORT="0", SESSION_COOKIE_SECURE="false", SOP_AI_ENABLED="false")
    compose = ["docker", "compose", "-p", project, "-f", env["COMPOSE_FILE"]]

    def run(*args):
        return subprocess.check_output(compose + list(args), cwd=ROOT, env=env).decode().strip()

    password = "Teste-" + secrets.token_urlsafe(24)
    try:
        run("build", "--quiet", "backend")
        run("up", "-d", "--wait", "db")
        backup.run(compose + ["run", "--rm", "-T", "--no-deps",
                   "-e", "SPRING_PROFILES_ACTIVE=bootstrap-admin",
                   "-e", "SPRING_MAIN_WEB_APPLICATION_TYPE=none",
                   "-e", "SOP_ADMIN_EMAIL", "-e", "SOP_ADMIN_PASSWORD", "backend"],
                   env=dict(env, SOP_ADMIN_EMAIL=ADMIN, SOP_ADMIN_PASSWORD=password))
        run("up", "-d", "--wait", "backend")
        resources = set()
        for service, mount in (("backend", "/app/imports"), ("db", "/var/lib/mysql")):
            container = run("ps", "-q", service)
            info = json.loads(backup.run(["docker", "inspect", container]))[0]
            require(info["Config"]["Labels"]["com.docker.compose.project"] == project, "Projeto inesperado.")
            networks = info["NetworkSettings"]["Networks"]
            require(list(networks) == [project + "_default"], "Rede inesperada.")
            resources.update(networks)
            volume, = [v["Name"] for v in info["Mounts"] if v["Destination"] == mount and v["Type"] == "volume"]
            require(volume.startswith(project + "_"), "Volume inesperado.")
            resources.add(volume)
        # Docker pode atribuir outra porta após a pausa para a cópia.
        def address():
            return "http://" + run("port", "backend", "8080")

        yield address, password, env, resources
    finally:
        run("down", "-v", "--rmi", "local")


def main():
    OUT.parent.mkdir(exist_ok=True)
    OUT.unlink(missing_ok=True)
    results = {}
    with ExitStack() as stack:
        companies = {}
        used = set()
        for key, name, units in (("norte", "Arroz Norte", 120), ("sul", "Arroz Sul", 350)):
            address, password, env, resources = stack.enter_context(installation(key))
            require(not used.intersection(resources), "Recursos partilhados.")
            used.update(resources)
            client = APIClient(address())
            client.login(ADMIN, password)
            publish(client, name, units)
            companies[key] = (address, password, name, units, env)
            print(key, "· plano publicado", flush=True)

        def snapshot():
            return {k: read_plan(addr(), pwd, product, amount)
                    for k, (addr, pwd, product, amount, _) in companies.items()}

        baseline = snapshot()
        for key, (_, password, name, units, env) in companies.items():
            with tempfile.TemporaryDirectory() as work:
                subprocess.run([sys.executable, str(ROOT / "scripts/backup.py"), "criar", "--destino", work],
                               cwd=ROOT, env=env, check=True)
                folder, = Path(work).glob("nexoplan-*")
                manifest = backup.validate_backup(folder)
                require(manifest["database"] == "atlas_" + key and manifest["referencedOriginals"] == 1,
                        "Cópia de outra instalação ou originais inesperados.")

                def verify(restored):
                    require(read_plan(restored, password, name, units) == baseline[key], "CSV restaurado diferente.")

                backup.verify_backup(folder, check_restored=verify)
                require(snapshot() == baseline, "Uma das instalações originais mudou.")
                results[key] = {"produto": name, "codigo": SKU, "plano": 1, "unidadesPorMes": units,
                                "linhasPorPlano": 3, "originais": 1, "apiECSV": True,
                                "restauroVerificado": True, "exportacoesOriginaisInalteradas": True}
    report = {"dataUTC": datetime.now(timezone.utc).isoformat(), "redesEVolumesDistintos": True,
              "empresas": results}
    OUT.write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n")
    print("Ensaio concluído.", OUT)


if __name__ == "__main__":
    main()
