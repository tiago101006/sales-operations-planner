"""Demonstração de janeiro a junho de 2027, apenas na cópia local da Atlântico."""
import datetime as dt
import json

import empresa_grande as demo
from empresa_grande import API, backup, login, post

MONTHS = ["2026-12"] + [f"2027-{n:02}" for n in range(1, 7)]
TOPICS = ["Arranque do semestre", "Reposição de inverno", "Campanha de primavera",
          "Revisão trimestral", "Distribuição de verão", "Fecho do semestre"]


def prepare():
    db = backup.compose_container("db")
    if backup.sql(db, "SELECT DATABASE()").strip() != "atlantico46":
        raise RuntimeError("É necessária a cópia principal da Atlântico.")
    if backup.run(["docker", "compose", "port", "backend", "8080"]).strip() != b"127.0.0.1:8080":
        raise RuntimeError("Instalação inesperada.")
    if backup.sql(db, "SELECT COUNT(*) FROM produto WHERE codigo LIKE 'AT-%'").strip() != "1000":
        raise RuntimeError("Catálogo inesperado.")
    people = json.loads(demo.LOGINS.read_text())
    url = "http://127.0.0.1:8080"
    once = demo.checkpoint("semestre-2027")
    planner = login(url, people[3])
    approver = login(url, people[30])
    try:
        seed(planner, approver, people, once)
    finally:
        planner.logout()
        approver.logout()


def seed(p, approver, people, once):
    source = p.request("GET", API + "planos/36")
    if str(source["execucaoId"]) != "36":
        raise RuntimeError("Plano de partida inesperado.")
    forecast = once("previsao", lambda: post(
        p, "execucoes-previsao", loteHistoricoId="1", tipoSerie="VENDAS",
        corteTemporal="2026-12-30T12:00:00Z", ultimoPeriodoTreino="2026-11",
        horizonteMeses=len(MONTHS), metodo="MEDIA_MOVEL",
        parametros={"janela": 4, "multiplosPassos": "RECURSIVO"}))
    if forecast["estado"] != "CONCLUIDA" or forecast["totalLinhas"] != 7000:
        raise RuntimeError("Previsão incompleta.")
    for kind, title, factor, reason in [
        ("BASE", "Plano semestral", 1, "Reposição regular com base nas vendas dos últimos quatro meses."),
        ("OTIMISTA", "Expansão da rede", 1.08, "Abertura de lojas na região Centro."),
        ("CONSERVADOR", "Entregas faseadas", 0.95, "Adiamento de encomendas no canal alimentar."),
    ]:
        scenario = once(kind, lambda: post(
            p, "cenarios", execucaoId=forecast["id"], nome=title+" · 1.º semestre de 2027",
            tipo=kind, fator=f"{factor:.2f}", pressupostos={"descricao": reason}))
        route = "revisoes/" + scenario["revisao"]["id"]
        if kind != "CONSERVADOR":
            once(kind+"-sub", lambda: post(p, route+"/submissao", versaoEsperada=0))
        if kind == "BASE":
            pid = once("plano", lambda: post(approver, route+"/aprovacao", versaoEsperada=1))["planoId"]
    print("Plano", pid, flush=True)
    capacity = p.request("GET", API+"capacidade/36")["configuracao"]
    for center in capacity["centros"]:
        hours = center["horas"]
        center["horas"] = {m: round(hours["2027-01"]*k)
                           for m,k in zip(MONTHS,[1.12,1,0.96,1.05,1.03,1.09,1.12],strict=True)}
    once("capacidade", lambda: p.request("PUT", API+"capacidade/"+pid, {
        "versao": 0, "nome": "Distribuição · 1.º semestre", "configuracao": capacity}))
    prices = p.request("GET", API+"financeiro/36")["parametros"]
    once("financeiro", lambda: p.request("PUT", API+"financeiro/"+pid, {"versao": 0, "parametros": prices}))
    saved = {str(x["produtoId"]) for x in p.request("GET", API+"stocks/"+pid)}
    for row in p.request("GET", API+"stocks/36"):
        if row["periodo"] == MONTHS[0] and str(row["produtoId"]) not in saved:
            p.request("PUT", API+"stocks/"+pid, dict(row["politica"], versao=0))
    team = {member["nome"]: member["id"] for member in p.request("GET", API+"ciclos/opcoes")["equipa"]}
    for n, (m, topic) in enumerate(zip(MONTHS[1:], TOPICS, strict=True)):
        day = dt.date.fromisoformat(m+"-25")
        while day.weekday() > 4:
            day -= dt.timedelta(days=1)
        title = topic+" · S&OP"
        def meeting():
            post(p, "agenda", titulo=title, dia=day.isoformat(), hora="14:30", categoria="REUNIAO",
                 responsavel=people[2+n]["nome"], notas="Planeamento mensal da Atlântico Distribuição.",
                 concluido=False, versao=0, planoId=pid if n == 0 else None, ordem="Rever procura, capacidade, stocks e margem.")
            return next(x["id"] for x in p.request("GET", API+"agenda?dia="+day.isoformat())["tarefas"]
                        if x["titulo"] == title)
        mid = once("reuniao-"+m, meeting)
        cid = once("ciclo-"+m, lambda: post(p, "ciclos", mes=m))["id"]
        origin = {"planoId": pid} if n == 0 else {}
        once("origem-"+m, lambda: p.request("PUT", API+"ciclos/"+cid+"/origem",
             {"versao": 0, "reuniaoId": mid, **origin}))
        # Atribuir as etapas a membros reais da equipa simulada e alinhar o prazo da reunião.
        def assign():
            path = API+"ciclos/"+cid
            owners = [2, 4+n, 6, 8, 10, 2+n, 30+n%5]
            for step in p.request("GET", path)["etapas"]:
                order = step["ordem"]
                owner = team[people[owners[order-1]]["nome"]]
                deadline = day.isoformat() if order == 6 else step["prazo"]
                if step["responsavelId"] == owner and deadline == step["prazo"]:
                    continue
                version = p.request("GET", path)["ciclo"]["versao"]
                p.request("PUT", path+f"/etapas/{order}", {
                    "versao": version, "responsavelId": owner, "prazo": deadline,
                    "iniciada": step["iniciada"], "nota": step["nota"]})
        once("equipa-"+m, assign)
        print(m, cid, mid, flush=True)


if __name__ == "__main__":
    prepare()
