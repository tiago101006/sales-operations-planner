"""Empresa de demonstração de grande dimensão, sempre num projeto Compose separado."""

import calendar
import csv
import json
import os
import random
import secrets
import subprocess
import time

import backup
from medir_carga import month, post
from povoar_empresa import APIClient

ROOT = backup.ROOT
DIR = ROOT / "tmp/empresa46"
ENV = DIR / "compose.env"
LOGINS = DIR / "contas.json"
API = "/api/v1/"


def prepare():
    DIR.mkdir(exist_ok=True, parents=True, mode=0o700)
    names = [
        "Leonor",
        "Miguel",
        "Inês",
        "Rui",
        "Carolina",
        "Sofia",
        "Tomás",
        "Duarte",
        "Mariana",
        "Pedro",
        "Rita",
        "João",
        "Diogo",
        "Ana",
        "Luísa",
        "Manuel",
        "Tiago",
        "Clara",
        "Sara",
        "Afonso",
        "Teresa",
        "António",
        "Vasco",
        "Isabel",
        "Maria",
        "Francisco",
        "Leonor",
        "Nuno",
        "Eva",
        "Simão",
        "Henrique",
        "Margarida",
        "Ricardo",
        "Marta",
        "Luís",
        "André",
        "Beatriz",
        "Joana",
        "Matilde",
        "José",
        "Catarina",
        "Lara",
        "David",
        "Filipe",
        "Ana",
        "Paulo",
        "Madalena",
        "Hugo",
        "Rodrigo",
        "Alice",
    ]
    last = [
        "Matos",
        "Varela",
        "Seabra",
        "Falcão",
        "Pires",
        "Neves",
        "Brito",
        "Esteves",
        "Lobo",
        "Teles",
        "Vieira",
        "Costa",
        "Mendes",
        "Silva",
        "Lima",
        "Pereira",
        "Santos",
        "Martins",
        "Rocha",
        "Reis",
        "Cunha",
        "Sousa",
        "Duarte",
        "Lopes",
        "Antunes",
        "Gomes",
        "Morais",
        "Oliveira",
        "Ferreira",
        "Fernandes",
        "Alves",
        "Costa",
        "Pinho",
        "Pinto",
        "Torres",
        "Cruz",
        "Monteiro",
        "Correia",
        "Azevedo",
        "Maia",
        "Gomes",
        "Neto",
        "Nunes",
        "Costa",
        "Borges",
        "Carvalho",
        "Costa",
        "Campos",
        "Faria",
        "Fonseca",
    ]
    roles = ["ADMIN"] * 2 + ["PLANEADOR"] * 12 + ["COMERCIAL"] * 16 + ["APROVADOR"] * 5 + ["CONSUMIDOR"] * 15
    people = [
        {
            "nome": f"{n} {s}",
            "email": f"p{i:02}@atlanticodistribuicao.test",
            "papeis": [role],
            "password": "Nx9!" + secrets.token_urlsafe(18),
        }
        for i, (n, s, role) in enumerate(zip(names, last, roles, strict=True), 1)
    ]
    with ENV.open("x") as out:
        print(
            "COMPOSE_PROJECT_NAME=atlantico46" + secrets.token_hex(4),
            "MYSQL_DATABASE=atlantico46",
            "MYSQL_USER=demo46",
            "MYSQL_PASSWORD=" + secrets.token_hex(20),
            "MYSQL_ROOT_PASSWORD=" + secrets.token_hex(20),
            "BACKEND_PORT=0",
            "MYSQL_PORT=0",
            "SOP_AI_ENABLED=false",
            "SESSION_COOKIE_SECURE=false",
            sep="\n",
            file=out,
        )
    LOGINS.write_text(json.dumps(people, ensure_ascii=False, indent=2))
    env, cmd = compose()
    for args in [
        ["build", "backend"],
        ["up", "--wait", "db"],
        [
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
        ["up", "--wait", "backend"],
    ]:
        subprocess.run(
            cmd + args,
            env=dict(env, SOP_ADMIN_EMAIL=people[0]["email"], SOP_ADMIN_PASSWORD=people[0]["password"]),
            check=True,
        )


def compose():
    settings = dict(line.split("=", 1) for line in ENV.read_text().splitlines())
    project = settings["COMPOSE_PROJECT_NAME"]
    if not project.startswith("atlantico46") or settings["MYSQL_DATABASE"] != "atlantico46":
        raise ValueError("Projeto de demonstração inválido.")
    return dict(os.environ, **settings, COMPOSE_PROFILES=""), [
        "docker",
        "compose",
        "-p",
        project,
        "--env-file",
        str(ENV),
        "-f",
        str(ROOT / "compose.yaml"),
    ]


def connect():
    env, cmd = compose()
    db = backup.run(cmd + ["ps", "-q", "db"], env=env).decode().strip()
    if backup.sql(db, "SELECT DATABASE()").strip() != "atlantico46":
        raise ValueError("Base inesperada.")
    url = "http://" + backup.run(cmd + ["port", "backend", "8080"], env=env).decode().strip()
    if url.endswith(":8080"):
        raise ValueError("Porta reservada.")
    return db, url, json.loads(LOGINS.read_text())


def login(url, a):
    c = APIClient(url)
    c.login(a["email"], a["password"])
    return c


# Cada família tem quatro apresentações e cinco marcas fictícias.
GROUPS = [
    (
        "Arroz agulha|Arroz carolino|Arroz integral|Esparguete|Massa fusilli|Farinha de trigo|Farinha de milho|Açúcar amarelo|Flocos de aveia|Lentilhas verdes",
        "250 g|500 g|1 kg|2 kg",
    ),
    (
        "Azeite virgem extra|Óleo de girassol|Vinagre de vinho|Leite meio-gordo|Bebida de aveia|Sumo de laranja|Néctar de pêssego|Água mineral|Chá gelado|Sumo de maçã",
        "250 ml|500 ml|750 ml|1 L",
    ),
    (
        "Bolachas de aveia|Tostas integrais|Cereais de milho|Amêndoa torrada|Nozes|Café moído|Chocolate de leite|Mel multifloral|Doce de morango|Manteiga de amendoim",
        "100 g|150 g|200 g|250 g",
    ),
    (
        "Grão cozido|Feijão encarnado|Milho doce|Polpa de tomate|Ervilhas|Cogumelos laminados|Azeitonas verdes|Pêssego em calda|Atum em azeite|Sardinhas em tomate",
        "120 g|200 g|400 g|800 g",
    ),
    (
        "Detergente da loiça|Detergente da roupa|Amaciador da roupa|Lava-tudo|Limpa-vidros|Sabonete líquido|Gel de banho|Champô suave|Desinfetante de superfícies|Lava-chão",
        "250 ml|500 ml|750 ml|1 L",
    ),
]
FIRST = 2021 * 12 + 11


def catalogue():
    products = []
    for group, (families, sizes) in enumerate(GROUPS):
        brands = (
            ["Lume", "Vale do Prado", "Ria Alta", "Casa do Souto", "Seara Nova"]
            if group != 4
            else ["Onda Clara", "Brisamar", "Puro Norte", "Azulina", "Vento Sul"]
        )
        for family in families.split("|"):
            for brand in brands:
                for size in sizes.split("|"):
                    products.append(
                        {
                            "codigo": f"AT-{len(products) + 1:04}",
                            "nome": f"{family} · {brand} · {size}",
                            "unidade": "un",
                        }
                    )
    return products


def setup():
    db, url, people = connect()
    admin = login(url, people[0])
    known = {u["email"] for u in admin.all(API + "utilizadores")}
    for a in people[1:]:
        if a["email"] not in known:
            invite = post(admin, "utilizadores", nome=a["nome"], email=a["email"], papeis=a["papeis"])
            post(
                APIClient(url),
                "auth/ativacao",
                token=invite["token"],
                password=a["password"],
                confirmacao=a["password"],
            )
    print("Equipa criada")
    existing = {x["codigo"] for x in admin.all(API + "produtos")}
    products = catalogue()
    for i, product in enumerate(products):
        if product["codigo"] not in existing:
            post(admin, "produtos", **product)
        if i % 200 == 199:
            print(i + 1, "produtos")
    backup.sql(
        db,
        "UPDATE utilizador SET nome='Leonor Matos' WHERE id=1; UPDATE utilizador SET criado_em='2021-11-01' + INTERVAL id HOUR; UPDATE produto SET criado_em='2021-11-10' + INTERVAL id MINUTE;",
    )
    with (DIR / "catalogo.csv").open("w", encoding="utf-8-sig") as file:
        w = csv.writer(file, delimiter=";")
        w.writerow(["id", "codigo", "nome", "unidade"])
        for p in admin.all(API + "produtos"):
            w.writerow([p[k] for k in ("id", "codigo", "nome", "unidade")])
    admin.logout()


def end(t):
    m = month(FIRST + t)
    return m + "-" + str(calendar.monthrange(*map(int, m.split("-")))[1])


def datasets():
    files = {
        "HISTORICO": ["produto;periodo;tipo;quantidade;unidade;disponivel_em"],
        "REALIZADOS": ["produto;periodo;quantidade;unidade;disponivel_em"],
        "OPERACIONAL": [
            (ROOT / "data/empresa/operacionais.csv").read_text(encoding="utf-8-sig").splitlines()[0]
        ],
        "PROMOCOES": ["produto;inicio;fim;descricao"],
        "CALENDARIO": ["periodo;dias_uteis;feriados;periodo_especial"],
    }
    rng = random.Random(46)
    for t in range(63):
        m = month(FIRST + t)
        days = int(end(t)[-2:])
        y, mo = map(int, m.split("-"))
        weekdays = sum(calendar.weekday(y, mo, d) < 5 for d in range(1, days + 1))
        season = {12: "Natal", 9: "Regresso às aulas", 7: "Campanha de verão", 11: "Feira de outono"}.get(
            mo, "Época regular"
        )
        files["CALENDARIO"].append(f"{m};{weekdays};0;{season}")
    for i, x in enumerate(catalogue()):
        code = x["codigo"]
        volume = rng.randint(120, 1650) if i % 5 else rng.randint(2000, 4500)
        for t in range(63):
            m = month(FIRST + t)
            promo = (t * 17 + i) % 61 == 0
            if promo:
                files["PROMOCOES"].append(f"{code};{m}-07;{m}-21;Destaque de quinzena")
            if t >= 60:
                continue
            factor = (
                1.45
                if (200 <= i < 400 and m[-2:] in ["06", "07", "08"])
                or (400 <= i < 600 and m[-2:] in ["11", "12"])
                else 1
            )
            q = round(
                volume
                * factor
                * (1 + t * ((i % 7) - 2) * 0.001)
                * rng.uniform(0.91, 1.09)
                * (1.35 if promo else 1)
            )
            if i % 37 == 0 and t % 4:
                q = 0
            stamp = end(t) + "T12:00:00Z"
            files["HISTORICO"].append(f"{code};{m};VENDAS;{q};un;{stamp}")
            if t < 25:
                continue
            stamp = month(FIRST + t + 1) + "-01T10:00:00Z"
            files["REALIZADOS"].append(f"{code};{m};{q};un;{stamp}")
            delay = rng.randrange(1, 9)
            missing = round(q * rng.uniform(0.09, 0.24)) if delay == 8 else round(q * rng.uniform(0, 0.05))
            days = int(end(t)[-2:]) if q else 0
            stock = 0 if delay == 8 else round(q * rng.uniform(0.15, 0.55))
            files["OPERACIONAL"].append(
                f"{code};{m};un;{q};{q - missing};{days};{min(days, 4) if delay == 8 else 0};{stock};{round(q * 0.4)};{missing};{delay};{stamp}"
            )
    return files


def imports():
    _db, url, people = connect()
    p = login(url, people[2])
    lots = {x["tipo"]: x["id"] for x in p.all(API + "lotes") if x["estado"] == "VALIDADO"}
    files = datasets()
    for kind, lines in files.items():
        if kind in lots:
            continue
        start = time.monotonic()
        lot = p.request(
            "POST",
            API + "lotes",
            upload=(kind, "atlantico-" + kind.lower() + ".csv", "\n".join(lines) + "\n"),
        )
        lots[kind] = lot["id"]
        print(kind, lot["totalLinhas"], round(time.monotonic() - start, 2))
    p.logout()


def checkpoint(name):
    path = DIR / (name + ".json")
    state = json.loads(path.read_text()) if path.exists() else {}

    def once(key, fn):
        if key not in state:
            if fn is None:
                raise RuntimeError(f"Falta o registo {key} em {name}.")
            state[key] = fn()
            path.with_suffix(".partial").write_text(json.dumps(state, ensure_ascii=False))
            path.with_suffix(".partial").replace(path)
        return state[key]

    return once


def plans():
    db, url, people = connect()
    staff = {}

    def actor(i):
        if i not in staff:
            staff[i] = login(url, people[i])
        return staff[i]

    lots = {x["tipo"]: x["id"] for x in actor(2).all(API + "lotes") if x["estado"] == "VALIDADO"}
    # O histórico único é uma reconstrução retrospetiva. A API filtra o período e a disponibilidade de cada linha.
    for kind in ("HISTORICO", "CALENDARIO", "PROMOCOES"):
        backup.sql(
            db,
            f"UPDATE lote SET importado_em='2023-12-30 10:00',disponivel_em='2023-12-30 10:00',validado_em='2023-12-30 10:05' WHERE id={int(lots[kind])};",
        )
    for kind in ("REALIZADOS", "OPERACIONAL"):
        backup.sql(
            db,
            f"UPDATE lote SET importado_em='2026-12-02 10:00',disponivel_em='2026-12-02 10:00',validado_em='2026-12-02 10:05' WHERE id={int(lots[kind])};",
        )

    def plan_month(t):
        start = time.monotonic()
        m = month(FIRST + t)
        once = checkpoint("plano-" + m)
        planner = actor(2 + t % 2)
        ets = t % 3 == 2
        params = (
            {"variante": "AAN", "historicoMeses": 24, "recurso": "SEM_RECURSO"}
            if ets
            else {"janela": 3 + t % 4, "multiplosPassos": "RECURSIVO"}
        )
        ex = once(
            "previsao",
            lambda: post(
                planner,
                "execucoes-previsao",
                loteHistoricoId=lots["HISTORICO"],
                loteCalendarioId=lots["CALENDARIO"],
                lotePromocoesId=lots["PROMOCOES"],
                tipoSerie="VENDAS",
                corteTemporal=end(t) + "T13:00:00Z",
                ultimoPeriodoTreino=m,
                horizonteMeses=3,
                metodo="ETS" if ets else "MEDIA_MOVEL",
                parametros=params,
            ),
        )
        if ex["estado"] != "CONCLUIDA" or ex["totalLinhas"] != 3000:
            raise ValueError(ex["estado"])
        variants = [
            (
                "BASE",
                "Distribuição regular",
                1,
                "Manter a procura prevista e rever a reserva comercial da referência em destaque.",
            ),
            (
                "OTIMISTA",
                "Expansão no retalho",
                1.06 + t % 5 * 0.01,
                "Abertura de pontos de venda e reforço de entregas em loja.",
            ),
            (
                "CONSERVADOR",
                "Reposição prudente",
                0.96 - t % 6 * 0.01,
                "Reduzir o volume devido ao adiamento de encomendas de grandes clientes.",
            ),
        ]
        for kind, name, factor, description in variants:
            once(
                kind,
                lambda kind=kind, name=name, factor=factor, description=description: post(
                    planner,
                    "cenarios",
                    execucaoId=ex["id"],
                    nome=f"{name} · {m}",
                    tipo=kind,
                    fator=f"{factor:.2f}",
                    pressupostos={"descricao": description},
                ),
            )
        rev = once("BASE", None)["revisao"]["id"]
        route = "revisoes/" + rev

        def adjustment():
            cell = planner.request("GET", API + route + f"/linhas?size=1&page={3 * (t * 13 + 1)}")["items"][0]
            return post(
                planner,
                route + "/ajustes",
                produtoId=cell["produtoId"],
                periodo=cell["periodo"],
                versaoEsperada=0,
                quantidade=str(round(float(cell["quantidadeFinal"]) * 1.04) + 25),
                justificacao="Reserva adicional para uma encomenda confirmada pela equipa comercial.",
            )

        once("ajuste", adjustment)
        once("submetido", lambda: post(planner, route + "/submissao", versaoEsperada=1))
        pid = once("aprovacao", lambda: post(actor(30 + t % 2), route + "/aprovacao", versaoEsperada=2))[
            "planoId"
        ]
        stamp = end(t)
        backup.sql(
            db,
            f"""
        UPDATE execucao_previsao SET criado_em='{stamp} 13:15',concluido_em='{stamp} 13:20' WHERE id={int(ex["id"])};
        UPDATE cenario SET criado_em='{stamp} 14:00' WHERE execucao_id={int(ex["id"])};
        UPDATE revisao_cenario SET criado_em='{stamp} 14:00',submetido_em=IF(submetido_em IS NULL,NULL,'{stamp} 15:00'),decidido_em=IF(decidido_em IS NULL,NULL,'{stamp} 16:00') WHERE execucao_id={int(ex["id"])};
        UPDATE evento_revisao e JOIN revisao_cenario r ON r.id=e.revisao_id SET e.ocorrido_em=TIMESTAMP('{stamp}',CASE e.tipo WHEN 'CRIACAO' THEN '14:00' WHEN 'SUBMISSAO' THEN '15:00' WHEN 'APROVACAO' THEN '16:00' ELSE '14:30' END) WHERE r.execucao_id={int(ex["id"])};
        UPDATE plano_publicado SET publicado_em='{stamp} 16:10' WHERE id={int(pid)};
        """,
        )
        if t < 59:
            once(
                "avaliacao",
                lambda: post(
                    planner,
                    "avaliacoes",
                    planoId=pid,
                    loteRealizadosId=lots["REALIZADOS"],
                    loteOperacionalId=lots["OPERACIONAL"],
                    periodoInicio=month(FIRST + t + 1),
                    periodoFim=month(FIRST + min(t + 3, 59)),
                    corteRealizados="2026-12-04T10:00:00Z",
                ),
            )
        print(m, pid, round(time.monotonic() - start, 2))

    for t in range(24, 60):
        plan_month(t)
    for a in staff.values():
        a.logout()


def meetings():
    _db, url, people = connect()
    staff = {}

    def meeting_month(t):
        m = month(FIRST + t)
        once = checkpoint("reuniao-" + m)
        if t >= 24:
            plan = DIR / f"plano-{m}.json"
            pid = json.loads(plan.read_text())["aprovacao"]["planoId"]
        else:
            pid = None
        owner = 2 + t % 12
        if not staff:
            staff[0] = login(url, people[5])
        api = staff[0]
        product = catalogue()[(t * 137) % 1000]
        area = ["Norte", "Centro", "Lisboa", "Alentejo", "Algarve"][t % 5]
        subject = ["Reposição em loja", "Revisão comercial", "Distribuição regional", "Gestão de campanhas"][
            t % 4
        ]
        body = {
            "titulo": f"{subject} · {area} · {m}",
            "dia": end(t),
            "hora": "17:00",
            "categoria": "REUNIAO",
            "responsavel": people[owner]["nome"],
            "notas": product["nome"],
            "concluido": False,
            "versao": 0,
            "planoId": pid,
            "ordem": f"Vendas, capacidade e reposição de {product['codigo']} na região {area}.",
        }

        def create():
            post(api, "agenda", **body)
            return next(
                x["id"]
                for x in api.request("GET", API + "agenda?dia=" + end(t))["tarefas"]
                if x["titulo"] == body["titulo"]
            )

        mid = once("id", create)
        route = "reunioes/" + mid

        def read():
            return api.request("GET", API + route)

        code = product["codigo"]
        actions = [
            (
                f"Reservar {50 + t * 3} unidades de {code} para a região {area}.",
                f"Confirmar a reserva de {code} junto do armazém.",
            ),
            (
                f"Antecipar a entrega de {code} em {1 + t % 4} dias.",
                f"Validar a nova data de entrega com o fornecedor de {code}.",
            ),
            (
                f"Reforçar a exposição de {code} em {2 + t % 8} lojas.",
                f"Recolher as vendas das lojas da região {area}.",
            ),
            (
                f"Rever o stock de segurança de {code} para {7 + t % 10} dias.",
                f"Conferir a cobertura de {code} após a reposição.",
            ),
            (
                f"Limitar a campanha de {code} a {5 + t % 6} dias.",
                f"Enviar o calendário da campanha de {code} às lojas.",
            ),
            (
                f"Agrupar os envios de {code} em {2 + t % 3} rotas.",
                f"Confirmar a capacidade de transporte para {area}.",
            ),
        ]

        def assign(j):
            decision, title = actions[(t + j * 2) % 6]

            def decide():
                post(api, route + "/decisoes", versao=read()["reuniao"]["versao"], texto=decision)
                return next(x["id"] for x in read()["decisoes"] if x["texto"] == decision)

            did = once("decisao" + str(j), decide)

            def task():
                post(
                    api,
                    route + "/tarefas",
                    versao=read()["reuniao"]["versao"],
                    titulo=title,
                    decisaoId=did,
                    responsavelId=str(3 + (t * 3 + j) % 28),
                    prazo=month(FIRST + t + 1) + f"-{5 + j * 5:02}",
                    prioridade=["ALTA", "NORMAL", "BAIXA"][j],
                )
                return next(x["id"] for x in read()["tarefas"] if x["titulo"] == title)

            tid = once("tarefa" + str(j), task)
            once(
                "estado" + str(j),
                lambda: api.request(
                    "PUT", API + route + "/tarefas/" + tid, {"versao": 0, "estado": "CONCLUIDA"}
                ),
            )

        for j in range(3):
            assign(j)
        body.update(concluido=True)
        once(
            "fim",
            lambda: api.request("PUT", API + "agenda/" + mid, dict(body, versao=read()["reuniao"]["versao"])),
        )
        print(m, mid)

    for t in range(60):
        meeting_month(t)
    for client in staff.values():
        client.logout()


def operations():
    """Dois ciclos completos, um já avaliado e outro para planeamento."""
    db, url, people = connect()
    p = login(url, people[3])

    def configure(t):
        m = month(FIRST + t)
        pid = checkpoint("plano-" + m)("aprovacao", None)["planoId"]
        mid = checkpoint("reuniao-" + m)("id", None)
        once = checkpoint("operacoes-" + m)
        lines = p.all(API + f"planos/{pid}/linhas")
        periods = sorted({x["periodo"] for x in lines})
        names = ["Mercearia seca", "Bebidas e óleos", "Pequeno-almoço", "Conservas", "Higiene e limpeza"]
        centers = [
            {"nome": n, "horas": {k: round((1000 + 120 * i) * (1 + 0.07 * j)) for j, k in enumerate(periods)}}
            for i, n in enumerate(names)
        ]
        prices = {}
        rates = {}
        saved = {x["produtoId"] for x in p.request("GET", API + "stocks/" + pid)}
        opening = dict(
            row.split()
            for row in backup.sql(
                db, f"SELECT produto_id,stock_fecho FROM resultado_operacional WHERE periodo='{m}-01'"
            ).splitlines()
        )
        for x in lines:
            if x["periodo"] != periods[0]:
                continue
            k = x["produtoId"]
            i = int(x["produto"][3:]) - 1
            g = i // 200
            cost = round((0.59 + g * 0.19 + (i % 4) * 0.36) * (1 + 0.08 * (i // 4 % 5)), 2)
            prices[k] = {
                "custo": cost,
                "preco": round(cost * (1.22 + i % 13 * 0.015), 2),
                "armazenagem": round(0.02 + g * 0.01, 2),
            }
            rates[k] = {"centro": g, "minutos": round(0.15 + g * 0.025 + i % 6 * 0.018, 3)}
            if k not in saved:
                p.request(
                    "PUT",
                    API + "stocks/" + pid,
                    {
                        "produtoId": k,
                        "inicio": periods[0],
                        "saldo": int(float(opening[k])),
                        "prazo": 3 + i % 12,
                        "reserva": 3 + i % 7,
                        "cobertura": 1 + i % 3,
                        "versao": 0,
                    },
                )
        once(
            "capacidade",
            lambda: p.request(
                "PUT",
                API + "capacidade/" + pid,
                {
                    "versao": 0,
                    "nome": "Turnos de distribuição",
                    "configuracao": {"centros": centers, "produtos": rates},
                },
            ),
        )
        once(
            "orcamento",
            lambda: p.request(
                "PUT",
                API + "financeiro/" + pid,
                {
                    "versao": 0,
                    "parametros": {
                        "fixos": 152000,
                        "limite": 3200000,
                        "encomenda": 8,
                        "suplemento": 14,
                        "produtos": prices,
                    },
                },
            ),
        )
        cid = once("ciclo", lambda: post(p, "ciclos", mes=m))["id"]
        path = "ciclos/" + cid
        once(
            "origem",
            lambda: p.request("PUT", API + path + "/origem", {"versao": 0, "planoId": pid, "reuniaoId": mid}),
        )
        snapshot = p.request("GET", API + path)
        if sum(x["feita"] for x in snapshot["etapas"]) != 7:
            raise ValueError("Ciclo incompleto")
        once("fecho", lambda: post(p, path + "/encerrar", versao=snapshot["ciclo"]["versao"]))
        print("Ciclo concluído", m, pid)

    for t in (56, 59):
        configure(t)
    measure(p)
    p.logout()


def measure(p):
    data = {}
    for path in [
        "produtos?size=20",
        "planos?size=10",
        "cenarios?size=20",
        "execucoes-previsao?size=20",
        "planos/36/linhas?size=200",
        "stocks/36",
        "financeiro/36",
        "abcxyz/36?meses=12",
    ]:
        samples = []
        for _ in range(10):
            start = time.monotonic()
            result = p.request("GET", API + path)
            samples.append(round((time.monotonic() - start) * 1000, 2))
        if not result:
            raise ValueError(path)
        data[path] = samples
    (DIR / "tempos.json").write_text(json.dumps(data))


def timeline():
    """Atribui datas de demonstração aos registos criados no projeto reservado."""
    db, _url, _people = connect()
    sql = """
    UPDATE compromisso SET atualizado_em=TIMESTAMP(dia,'18:00') WHERE categoria='REUNIAO';
    UPDATE decisao_reuniao d JOIN compromisso c ON c.id=d.reuniao_id SET d.criado_em=TIMESTAMP(c.dia,'17:05') + INTERVAL MOD(d.id-1,3) MINUTE;
    UPDATE tarefa_reuniao SET atualizado_em=TIMESTAMP(prazo,'10:00') - INTERVAL 1 DAY;
    UPDATE ciclo_mensal SET encerrado_em=TIMESTAMP(LAST_DAY(mes),'19:00') WHERE encerrado_em IS NOT NULL;
    UPDATE etapa_ciclo e JOIN ciclo_mensal c ON c.id=e.ciclo_id SET e.atualizado_em=TIMESTAMP(LAST_DAY(c.mes),'18:30');
    UPDATE capacidade_versao v JOIN capacidade_plano c ON c.id=v.simulacao_id JOIN plano_publicado p ON p.id=c.plano_id SET v.atualizado_em=p.publicado_em + INTERVAL 10 MINUTE;
    UPDATE atividade a JOIN produto p ON a.area='Produtos' AND a.referencia=p.id SET a.ocorrido_em=p.criado_em;
    UPDATE atividade a JOIN compromisso c ON a.area IN ('Calendário','Reuniões') AND a.referencia=c.id
    SET a.ocorrido_em=CASE WHEN a.acao='Compromisso criado' THEN TIMESTAMP(c.dia,'16:55')
        WHEN a.acao='Compromisso atualizado' THEN TIMESTAMP(c.dia,'18:00')
        WHEN a.acao='Estado da tarefa alterado' THEN (SELECT t.atualizado_em FROM tarefa_reuniao t WHERE t.id=CAST(SUBSTRING_INDEX(a.detalhe,'#',-1) AS UNSIGNED))
        ELSE TIMESTAMP(c.dia,'17:15') + INTERVAL MOD(a.id,30) SECOND END;
    UPDATE atividade a JOIN plano_publicado p ON a.area IN ('Stocks','Orçamento') AND a.referencia=p.id SET a.ocorrido_em=p.publicado_em + INTERVAL IF(a.area='Stocks',20,30) MINUTE;
    UPDATE atividade a JOIN ciclo_mensal c ON a.area='Ciclos' AND a.referencia=c.id SET a.ocorrido_em=IF(a.acao='Ciclo criado',TIMESTAMP(c.mes,'09:00'),c.encerrado_em);
    """
    for table, minutes in [("capacidade_plano", 10), ("politica_stock", 20), ("orcamento_plano", 30)]:
        sql += f"UPDATE {table} t JOIN plano_publicado p ON p.id=t.plano_id SET t.atualizado_em=p.publicado_em + INTERVAL {minutes} MINUTE;"
    backup.run(
        ["docker", "exec", "-i", db, "sh", "-c", backup.MYSQL + " --default-character-set=utf8mb4"],
        input=("START TRANSACTION;" + sql + "COMMIT;").encode(),
    )


def verify():
    db, url, _people = connect()
    targets = {
        "utilizador": 50,
        "produto": 1000,
        "observacao": 95000,
        "resultado_operacional": 35000,
        "calendario": 63,
        "promocao": 1033,
        "execucao_previsao": 36,
        "linha_previsao": 108000,
        "cenario": 108,
        "revisao_cenario": 108,
        "linha_cenario": 324000,
        "ajuste": 36,
        "plano_publicado": 36,
        "linha_plano": 108000,
        "avaliacao": 35,
        "avaliacao_celula": 102000,
        "compromisso": 60,
        "decisao_reuniao": 180,
        "tarefa_reuniao": 180,
        "ciclo_mensal": 2,
        "politica_stock": 2000,
        "orcamento_plano": 2,
        "capacidade_plano": 2,
    }
    for table, num in targets.items():
        actual = int(backup.sql(db, "SELECT COUNT(*) FROM " + table))
        if actual != num:
            raise ValueError((table, actual, num))
    checks = [
        ("produto", 1000, "SELECT COUNT(DISTINCT codigo) FROM produto WHERE ativo=1"),
        ("vendas", 60000, "SELECT COUNT(*) FROM observacao WHERE tipo='VENDAS'"),
        (
            "realizados",
            35000,
            """SELECT COUNT(*) FROM observacao v JOIN observacao r USING(produto_id,periodo)
         JOIN resultado_operacional o USING(produto_id,periodo) WHERE v.tipo='VENDAS' AND r.tipo='PROCURA_REALIZADA'
         AND v.quantidade=r.quantidade AND r.quantidade=o.unidades_solicitadas
         AND o.unidades_solicitadas=o.unidades_satisfeitas_no_prazo+o.unidades_perdidas""",
        ),
        (
            "planos",
            108000,
            """SELECT COUNT(*) FROM linha_plano l JOIN linha_cenario c USING(revisao_id,produto_id,periodo)
         JOIN revisao_cenario r ON r.id=l.revisao_id WHERE r.estado='APROVADA' AND c.quantidade_final=l.quantidade_aprovada""",
        ),
        (
            "tarefas",
            180,
            """SELECT COUNT(*) FROM tarefa_reuniao t JOIN decisao_reuniao d ON d.id=t.decisao_id
         AND d.reuniao_id=t.reuniao_id JOIN compromisso c ON c.id=d.reuniao_id WHERE t.prazo>=c.dia AND c.concluido=1""",
        ),
        (
            "stocks",
            2000,
            """SELECT COUNT(*) FROM politica_stock s JOIN resultado_operacional o ON o.produto_id=s.produto_id
         AND o.periodo=DATE_SUB(s.inicio, INTERVAL 1 MONTH) WHERE s.saldo=o.stock_fecho""",
        ),
        ("ciclos", 2, "SELECT COUNT(*) FROM ciclo_mensal WHERE encerrado_em IS NOT NULL"),
        ("lotes", 5, "SELECT COUNT(*) FROM lote WHERE estado='VALIDADO'"),
    ]
    for label, expected, query in checks:
        observed = int(backup.sql(db, query))
        if observed != expected:
            raise ValueError((label, observed, expected))
    import statistics

    measurements = json.loads((DIR / "tempos.json").read_text())
    summary = {
        k: {"amostras": len(v), "mediana_ms": round(statistics.median(v), 2), "maximo_ms": max(v)}
        for k, v in measurements.items()
    }
    (DIR / "resultado.json").write_text(
        json.dumps(
            {"tabelas": targets, "verificacoes": {k: v for k, v, q in checks}, "api": summary},
            indent=2,
            ensure_ascii=False,
        )
        + "\n"
    )
    print("Empresa validada em", url)


def main():
    import argparse

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=["criar", "verificar", "iniciar", "parar", "endereco"])
    action = parser.parse_args().action
    os.umask(0o077)
    if action == "criar":
        if ENV.exists() or LOGINS.exists() or any(DIR.glob("plano-*.json")):
            raise SystemExit("Já existe uma instalação de demonstração. Os dados foram preservados.")
        prepare()
        setup()
        imports()
        plans()
        meetings()
        operations()
        timeline()
        verify()
    elif action == "verificar":
        verify()
    elif action == "endereco":
        print(connect()[1])
    else:
        env, cmd = compose()
        subprocess.run(cmd + (["start", "--wait"] if action == "iniciar" else ["stop"]), env=env, check=True)
        if action == "iniciar":
            print(connect()[1])


if __name__ == "__main__":
    main()
