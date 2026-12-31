"""Ensaio integrado de junho de 2026 em ambiente descartável."""

import csv
import io
import json
import subprocess
from urllib.error import HTTPError

import testar_interface
import validar_indicadores as v
from povoar_empresa import APIClient, populate_company

CONTEXT = {
    "CALENDARIO": "periodo;dias_uteis;feriados;periodo_especial\n2026-07;23;0;Campanha de verão\n",
    "PROMOCOES": "produto;inicio;fim;descricao\nNX-001;2026-07-01;2026-07-15;Campanha Norte\n",
}


def run(base, accounts, sql):
    (v.ROOT / "tmp/ciclo-sop.json").unlink(missing_ok=True)
    report = populate_company(base, accounts, v.DATA, sql, context=CONTEXT)
    validate(base, accounts, report)


def validate(base, accounts, report):
    matrix = []

    def check(name, condition, evidence):
        if not condition:
            raise AssertionError(f"{name} ({evidence})")
        matrix.append({"controlo": name, "observado": evidence})

    clients = {}
    for a in accounts:
        if a["key"] in ("admin", "planeador", "comercial", "aprovador", "consumidor"):
            api = APIClient(base)
            api.login(a["email"], a["password"])
            clients[a["key"]] = api
    p = clients["planeador"]

    def call(method, path, data=None, actor="planeador", raw=False):
        return clients[actor].request(method, "/api/v1/" + path, data, raw=raw)

    def get(path):
        return call("GET", path)

    def conflict(method, path, body):
        try:
            call(method, path, body)
        except HTTPError as e:
            if e.code == 409:
                return True
            raise
        return False

    c = report["ciclos"][0]
    plan = c["plano"]
    pid = plan["id"]
    lot = report["lotes"]["historico_treino.csv"]["id"]
    basecase = c["cenarios"]["BASE"]
    old = basecase["revisaoDevolvida"]
    rev = basecase["revisao"]
    q = next(r for r in call("GET", f"lotes/{lot}/qualidade", actor="admin") if r["serie"] == "VENDAS")
    check(
        "Catálogo e histórico",
        len(q["produtos"]) == len(report["produtos"]) == 24 and q["evolucao"][-1]["cobertura"] == 100,
        q["evolucao"][-1],
    )
    invalid = [k for k, x in report["lotes"].items() if x["estado"] == "REJEITADO"]
    check("Importações rejeitadas", len(invalid) == 2, invalid)
    check(
        "Previsões",
        all(c["execucoes"][k]["totalLinhas"] == 72 for k in ("MEDIA_MOVEL", "ETS")),
        {k: x["totalLinhas"] for k, x in c["execucoes"].items()},
    )
    check(
        "Comparação retrospetiva",
        report["backtest"]["totalCelulas"] == 144 and len(report["comparacaoBacktest"]) == 72,
        len(report["comparacaoBacktest"]),
    )
    factors = {k: float(x["revisao"]["fator"]) for k, x in c["cenarios"].items()}
    check("Cenários", factors == {"BASE": 1, "OTIMISTA": 1.1, "CONSERVADOR": 0.9}, factors)
    check(
        "Devolução e correção",
        old["estado"] == "DEVOLVIDA" and rev["revisaoOrigemId"] == old["id"],
        [old["id"], rev["id"]],
    )
    check(
        "Aprovação independente",
        rev["estado"] == "APROVADA"
        and plan["revisaoId"] == rev["id"]
        and plan["aprovadoPor"] == clients["aprovador"].user["id"] != rev["criadoPor"],
        pid,
    )
    lines = c["lines"] = p.all(f"/api/v1/planos/{pid}/linhas")
    c["cells"] = p.all("/api/v1/avaliacoes/" + c["avaliacao"]["id"] + "/celulas")
    case = v.inputs(c)
    case["budget"]["limite"] = 50000
    cid = call("POST", "ciclos", {"mes": c["treino"]})["id"]
    path = f"ciclos/{cid}"

    def version():
        return {"versao": get(path)["ciclo"]["versao"]}

    def stages(expected):
        snapshot = get(path)
        done = sorted(int(s["ordem"]) for s in snapshot["etapas"] if s["feita"])
        check(f"Etapas concluídas ({len(expected)}/7)", done == expected, done)
        return snapshot["ciclo"]

    check("Fecho prematuro", conflict("POST", path + "/encerrar", version()), 409)
    call("PUT", path + "/origem", dict(**version(), planoId=pid))
    cycle = stages([1, 2, 7])
    origin = [cycle[k] for k in ("loteId", "previsaoId", "planoId")]
    check("Origem do plano", origin == [lot, plan["execucaoId"], pid], origin)
    call("PUT", "capacidade/" + pid, {"nome": "Turnos de verão", "versao": 0, "configuracao": case["setup"]})
    stages([1, 2, 3, 7])
    for i, (key, rule) in enumerate(case["policies"].items(), 1):
        call("PUT", "stocks/" + pid, dict(**rule, produtoId=key, versao=0))
        if i == 23:
            stages([1, 2, 3, 7])
    stages([1, 2, 3, 4, 7])
    call("PUT", "financeiro/" + pid, {"versao": 0, "parametros": case["budget"]})
    stages([1, 2, 3, 4, 5, 7])
    case["setup"] = get("capacidade/" + pid)["configuracao"]
    case["policies"] = {x["produtoId"]: x["politica"] for x in get("stocks/" + pid)}
    case["budget"] = get("financeiro/" + pid)["parametros"]
    c["abc"] = [get(f"abcxyz/{pid}?meses={n}") for n in (6, 12)]
    classes = v.segmentation(c)
    check("ABC/XYZ em duas janelas", sum(classes.values()) == 48, classes)

    def node(script, data):
        return json.loads(
            subprocess.check_output(
                ["node", str(v.ROOT / "scripts" / script)], input=json.dumps(data), text=True
            )
        )

    result = node("indicadores.mjs", case)
    for i in range(len(case["changes"])):
        v.reference(case, result, i)
    v.executive(c, result["metrics"])
    check(
        "Capacidade insuficiente",
        result["loads"][0]["shortage"] > 0,
        [x["shortage"] for x in result["loads"]],
    )
    orders = [x for rows in result["stocks"].values() for x in rows if x["order"] > 0]
    check(
        "Rutura e reposição",
        any(x["shortage"] > 0 for x in orders) and all(x["balance"] >= 0 for x in orders),
        len(orders),
    )
    costs = [x["cost"] for x in result["finance"][0]["months"]]
    check(
        "Custos em cêntimos",
        case["budget"]["limite"] == 50000 and len(costs) == 3 and all(x > 5000000 for x in costs),
        costs,
    )
    rows = sorted((x for x in lines if x["produto"] == "NX-001"), key=lambda x: x["periodo"])
    sims = node("ciclo.mjs", rows)
    normal, shock, delay, combined = [sims[k] for k in ("normal", "procura", "atraso", "combinado")]
    check(
        "Procura adicional de 20%",
        normal["shortage"] == 0
        and abs(shock["total"] - 1.2 * normal["total"]) < 0.0002
        and shock["shortage"] > 0,
        shock["shortage"],
    )
    july, aug, _ = delay["months"]
    check(
        "Entrega adiada um mês",
        july["received"] == 0
        and july["missing"] == july["base"]
        and abs(aug["received"] - july["base"] - aug["base"]) < 0.0001,
        delay["shortage"],
    )
    check(
        "Choques simultâneos",
        combined["shortage"] > max(shock["shortage"], delay["shortage"]),
        combined["shortage"],
    )
    context = p.all("/api/v1/execucoes-previsao/" + plan["execucaoId"] + "/contexto")
    check(
        "Calendário e promoção",
        len(context) == 2
        and any(x["produto"] == "NX-001" for x in context)
        and all(
            rev[key] == report["lotes"][file]["id"]
            for key, file in [("loteCalendarioId", "calendario.csv"), ("lotePromocoesId", "promocoes.csv")]
        ),
        context,
    )
    approved = p.all("/api/v1/revisoes/" + rev["id"] + "/linhas")

    def quantities(data, field, basefield="quantidadeBase"):
        return sorted(
            (x["produto"], x["periodo"], x["unidade"], v.D(x[basefield]), v.D(x[field])) for x in data
        )

    expected = quantities(approved, "quantidadeFinal")
    check(
        "Revisão e plano", len(expected) == 72 and expected == quantities(lines, "quantidade"), len(expected)
    )
    meeting = {
        "titulo": "Reunião executiva de junho",
        "dia": "2026-06-30",
        "hora": "14:00",
        "categoria": "REUNIAO",
        "responsavel": "Inês Seabra",
        "notas": "Plano trimestral",
        "concluido": False,
        "versao": 0,
        "planoId": pid,
        "ordem": "Rever capacidade, stocks e custos de julho.",
    }
    call("POST", "agenda", meeting)
    mid = next(
        t["id"] for t in get("agenda?dia=" + meeting["dia"])["tarefas"] if t["titulo"] == meeting["titulo"]
    )
    url = "reunioes/" + mid
    call("PUT", path + "/origem", dict(**version(), planoId=pid, reuniaoId=mid))
    decision = "Antecipar a entrega de julho"
    task = "Confirmar entrega com o fornecedor"
    call("POST", url + "/decisoes", {"versao": get(url)["reuniao"]["versao"], "texto": decision})
    minutes = get(url)
    did = minutes["decisoes"][0]["id"]
    call(
        "POST",
        url + "/tarefas",
        {
            "versao": minutes["reuniao"]["versao"],
            "titulo": task,
            "decisaoId": did,
            "responsavelId": clients["comercial"].user["id"],
            "prazo": "2026-07-01",
            "prioridade": "ALTA",
        },
    )
    action = get(url)["tarefas"][0]
    call(
        "PUT",
        url + "/tarefas/" + action["id"],
        {"versao": action["versao"], "estado": "CONCLUIDA"},
        "comercial",
    )
    minutes = get(url)
    check(
        "Tarefa comercial",
        minutes["tarefas"][0]["estado"] == "CONCLUIDA" and minutes["tarefas"][0]["decisaoId"] == did,
        task,
    )
    meeting.update(versao=minutes["reuniao"]["versao"], concluido=True)
    call("PUT", "agenda/" + mid, meeting)
    pdf = call("GET", url + "/ata.pdf", raw=True)
    text = " ".join(subprocess.check_output(["pdftotext", "-", "-"], input=pdf).decode().split())
    check("Ata em PDF", decision in text and task in text, decision)
    stages(list(range(1, 8)))
    call("POST", path + "/encerrar", version())
    check(
        "Ciclo encerrado",
        get(path)["ciclo"]["encerradoEm"]
        and conflict("PUT", path + "/origem", dict(**version(), planoId=pid)),
        409,
    )
    exported = call("GET", f"planos/{pid}/exportacao.csv", actor="consumidor", raw=True)
    data = csv.DictReader(io.StringIO(exported.decode("utf-8-sig")), delimiter=";")
    check(
        "Exportação após o fecho",
        quantities(data, "quantidade", "quantidade_base") == expected,
        len(expected),
    )
    check("Monitorização", len(c["cells"]) == 72 and c["avaliacao"]["planoId"] == pid, result["metrics"])
    for api in clients.values():
        api.logout()
    out = v.ROOT / "tmp/ciclo-sop.json"
    out.write_text(
        json.dumps(
            {
                "mes": c["treino"],
                "dados": report["sha256Dataset"],
                "derivados": report["sha256HistoricosDerivados"],
                "controlos": matrix,
            },
            indent=2,
            ensure_ascii=False,
        )
        + "\n"
    )
    print(len(matrix), "controlos concluídos.", out)


if __name__ == "__main__":
    testar_interface.main(company_seed=run)
