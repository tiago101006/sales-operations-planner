"""Ambientes locais e independentes para as tarefas U01 a U03 da NexoPlan."""
import argparse
import fcntl
import hashlib
import http.cookiejar
import json
import os
from datetime import datetime, timezone
from decimal import Decimal
from pathlib import Path
import secrets
import subprocess
import time
import urllib.error
import urllib.request

ROOT = Path(__file__).resolve().parents[1]
WORK = ROOT / 'tmp/usabilidade/sessoes'
CODES = ['PILOTO'] + [f'P{i:02}' for i in range(1, 6)]
LABEL = 'nexoplan.usabilidade'
HISTORY = ROOT / 'data/exemplos/historico_sku001_valido.csv'
COMPANY = 'Orla Norte • Distribuição alimentar (fictícia)'
PRODUCTS = ['Arroz agulha 1 kg', 'Massa espiral 500 g', 'Feijão encarnado 400 g',
            'Leite meio-gordo 1 L', 'Azeite virgem 750 ml', 'Café moído 250 g']
ADMIN = 'moderador@orlanorte.test'


def dataset():
    rows = HISTORY.read_text(encoding='utf-8').splitlines()
    history = rows.copy()
    for i, volume in enumerate([42, 35, 83, 28, 54], 2):
        for j, row in enumerate(rows[1:]):
            _, month, kind, _, unit, available = row.split(';')
            seasonal = 8 if month[-2:] in ('11', '12') else 0
            units = volume + j // 6 + (i * j + j // 3) % 7 + seasonal
            history.append(f'SKU{i:03};{month};{kind};{units};{unit};{available}')
    return {
        'HISTORICO': '\n'.join(history) + '\n',
        'CALENDARIO': ('periodo;dias_uteis;feriados;periodo_especial\n'
                       '2026-11;21;1;Campanha de outono\n2026-12;20;3;Natal\n2027-01;20;1;Ano Novo\n'),
        'PROMOCOES': ('produto;inicio;fim;descricao\n'
                      'SKU001;2026-11-09;2026-11-22;Folheto de outono\n'
                      'SKU006;2026-12-01;2026-12-24;Cabazes de Natal\n')
    }


def dataset_digest():
    return hashlib.sha256(json.dumps([PRODUCTS, dataset()], ensure_ascii=False).encode()).hexdigest()


class Api:
    def __init__(self, port):
        self.base = f'http://127.0.0.1:{port}/api/v1'
        self.client = urllib.request.build_opener(urllib.request.ProxyHandler({}),
                                                 urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))

    def call(self, path, data=None, upload=None):
        headers = {}
        body = None
        if data is not None or upload:
            csrf = self.call('/auth/csrf')
            headers[csrf['headerName']] = csrf['token']
            if upload:
                kind, content = upload
                boundary = secrets.token_hex(16)
                headers['Content-Type'] = 'multipart/form-data; boundary=' + boundary
                body = (f'--{boundary}\r\nContent-Disposition: form-data; name="tipo"\r\n\r\n{kind}\r\n'
                        f'--{boundary}\r\nContent-Disposition: form-data; name="origem"\r\n\r\n{COMPANY}\r\n'
                        f'--{boundary}\r\nContent-Disposition: form-data; name="ficheiro"; filename="orla-{kind.lower()}.csv"\r\n'
                        f'Content-Type: text/csv\r\n\r\n{content}\r\n--{boundary}--\r\n').encode()
            else:
                headers['Content-Type'] = 'application/json'
                body = json.dumps(data).encode()
        try:
            with self.client.open(urllib.request.Request(self.base + path, body, headers), timeout=60) as response:
                raw = response.read()
                return json.loads(raw) if raw else None
        except urllib.error.HTTPError as error:
            raise RuntimeError(f'{path} devolveu HTTP {error.code}.') from None


def seed(port, code, admin_password, password):
    admin = Api(port).call
    admin('/auth/login', {'email': ADMIN, 'password': admin_password})
    email = code.lower() + '@orlanorte.test'
    invitation = admin('/utilizadores', {'nome': code, 'email': email, 'papeis': ['PLANEADOR']})
    planner = Api(port).call
    planner('/auth/ativacao', {'token': invitation['token'], 'password': password, 'confirmacao': password})
    for i, name in enumerate(PRODUCTS, 1):
        admin('/produtos', {'codigo': f'SKU{i:03}', 'nome': name, 'unidade': 'un'})
    lots = {}
    for kind, content in dataset().items():
        lot = admin('/lotes', upload=(kind, content))
        if lot['estado'] != 'VALIDADO':
            raise RuntimeError(f'Lote {kind} recusado.')
        lots[kind] = lot['id']
    forecast = admin('/execucoes-previsao', {
        'loteHistoricoId': lots['HISTORICO'], 'loteCalendarioId': lots['CALENDARIO'],
        'lotePromocoesId': lots['PROMOCOES'], 'tipoSerie': 'VENDAS',
        'corteTemporal': datetime.now(timezone.utc).isoformat(timespec='milliseconds'),
        'ultimoPeriodoTreino': '2026-10', 'horizonteMeses': 3, 'metodo': 'MEDIA_MOVEL',
        'parametros': {'janela': 3, 'multiplosPassos': 'RECURSIVO'}})
    if forecast['totalLinhas'] != len(PRODUCTS) * 3 or forecast['produtosErro']:
        raise RuntimeError('Previsão incompleta.')
    ids = []
    for name, factor in [('Otimista', '1.10'), ('Conservador', '0.90')]:
        case = admin('/cenarios', {'execucaoId': forecast['id'], 'nome': 'UT-' + name,
                     'tipo': name.upper(), 'fator': factor,
                     'pressupostos': {'descricao': 'Variação de 10% face à previsão base. Ensaio de ' + COMPANY}})
        revision = case['revisao']
        if revision['estado'] != 'RASCUNHO' or revision['totalAjustesLocais']:
            raise RuntimeError('O cenário inicial já tem alterações.')
        ids.append(str(revision['id']))
    admin('/auth/logout', {})
    user = planner('/auth/login', {'email': email, 'password': password})
    if user['papeis'] != ['PLANEADOR']:
        raise RuntimeError('Perfil inesperado.')
    check = planner('/comparacao-cenarios?revisaoIds=' + ','.join(ids) + '&size=10')
    first = check['produtos']['items'][0]['periodos'][0]
    values = {str(c['revisaoId']): Decimal(c['quantidadeFinal']) for c in first['cenarios']}
    if not values[ids[1]] < Decimal(first['quantidadeBase']) < values[ids[0]] < 30:
        raise RuntimeError('As quantidades iniciais não correspondem ao guião.')
    planner('/auth/logout', {})
    return {'execucao': forecast['id'], 'revisoes': ids, 'primeiroMes': first, 'lotes': lots}


def docker(*args, env=None, timeout=160):
    result = subprocess.run(['docker', *args], env=env, capture_output=True, text=True, timeout=timeout)
    if result.returncode:
        raise RuntimeError(f'Docker ({args[0]}): {result.stderr.strip()[:240]}')
    return result.stdout.strip()


def wait_ready(name):
    for _ in range(110):
        state = docker('inspect', '--format', '{{.State.Status}} {{.State.Health.Status}}', name)
        if state == 'running healthy':
            return
        if not state.startswith('running '):
            break
        time.sleep(1)
    raise RuntimeError(f'{name} não ficou disponível.')


def names(code):
    base = 'nexoplan-ut-' + code.lower()
    return base, base + '-db', base + '-web'


def resources(code):
    network, db, web = names(code)
    containers = docker('ps', '-a', '--format', '{{.Names}}').splitlines()
    networks = docker('network', 'ls', '--format', '{{.Name}}').splitlines()
    found = []
    for name in (web, db, network):
        is_net = name == network
        if name not in (networks if is_net else containers):
            continue
        field = '.Labels' if is_net else '.Config.Labels'
        owner = docker('inspect', '--type', 'network' if is_net else 'container',
                       '--format', '{{index ' + field + ' "' + LABEL + '"}}', name)
        if owner != code:
            raise RuntimeError(f'O recurso {name} não pertence ao ensaio.')
        found.append(name)
    return found


def provision(code, port, image, mysql, admin_password):
    network, db, web = names(code)
    label = ['--label', LABEL + '=' + code]
    env = dict(os.environ, MYSQL_PASSWORD=secrets.token_urlsafe(28),
               MYSQL_ROOT_PASSWORD=secrets.token_urlsafe(28), SOP_ADMIN_PASSWORD=admin_password)
    docker('network', 'create', *label, network)
    common = [*label, '--network', network, '-e', 'MYSQL_DATABASE=ensaio',
              '-e', 'MYSQL_USER=ensaio', '-e', 'MYSQL_PASSWORD']
    health = ['--health-interval=2s', '--health-timeout=3s', '--health-retries=50']
    docker('run', '-d', '--name', db, *common, '-e', 'MYSQL_ROOT_PASSWORD', *health,
           '--health-cmd', 'MYSQL_PWD="$MYSQL_PASSWORD" mysql -h127.0.0.1 -uensaio ensaio -e "SELECT 1"',
           mysql, '--innodb-buffer-pool-size=32M', '--performance-schema=OFF', env=env)
    wait_ready(db)
    app = [*common, '-e', 'MYSQL_HOST=' + db, '-e', 'MYSQL_PORT=3306', '-e', 'SPRING_CONFIG_IMPORT=',
           '-e', 'JAVA_TOOL_OPTIONS=-Xmx384m', '-e', 'IMPORT_STORAGE_PATH=/app/imports',
           '--read-only', '--cap-drop=ALL', '--security-opt=no-new-privileges',
           '--tmpfs', '/tmp:rw,noexec,nosuid,size=128m,mode=1777']
    docker('run', '--rm', *app, '-e', 'SPRING_PROFILES_ACTIVE=bootstrap-admin',
           '-e', 'SPRING_MAIN_WEB_APPLICATION_TYPE=none', '-e', 'SOP_ADMIN_EMAIL=' + ADMIN,
           '-e', 'SOP_ADMIN_PASSWORD', image, env=env)
    docker('run', '-d', '--name', web, *app, '--volume', '/app/imports', *health,
           '--health-cmd', 'curl -fsS http://127.0.0.1:8080/actuator/health',
           '-p', f'127.0.0.1:{port}:8080', image, env=env)
    wait_ready(web)


def port_for(code):
    return 8180 + CODES.index(code)


def write_private(path, text):
    temporary = path.with_name(path.name + '.' + secrets.token_hex(6))
    with temporary.open('x', encoding='utf-8') as output:
        os.fchmod(output.fileno(), 0o600)
        output.write(text)
    temporary.replace(path)


TASKS = ('U01', 'U02', 'U03')


def write_cards(code, execution):
    folder = WORK / code
    if folder.is_symlink() or not str(execution).isdecimal():
        raise ValueError('Referência da sessão inválida.')
    cards = (ROOT / 'docs/usabilidade/guiao-participante.md').read_text(encoding='utf-8')
    fields = {'codigo': code, 'url': f'http://127.0.0.1:{port_for(code)}',
              'ficheiro': HISTORY.name, 'execucao': '#' + str(execution)}
    for key, value in fields.items():
        cards = cards.replace('{{' + key + '}}', value)
    intro, *parts = cards.split('\n## ')
    if tuple(part.split()[0] for part in parts) != TASKS or '{{' in cards:
        raise ValueError('Confirma os campos e a ordem dos três cartões.')
    for task, part in zip(TASKS, parts):
        write_private(folder / (task + '.md'), intro + '\n## ' + part.rstrip() + '\n')
    write_private(folder / 'tarefas.md', cards)


def prepare_files(code, image, mysql, admin_password):
    folder = WORK / code
    folder.mkdir(mode=0o700, exist_ok=True)
    if folder.is_symlink():
        raise ValueError('A pasta da sessão tem de ser local.')
    port = port_for(code)
    password = secrets.token_urlsafe(15)
    report = seed(port, code, admin_password, password)
    url = f'http://127.0.0.1:{port}'
    csv = folder / HISTORY.name
    write_private(csv, HISTORY.read_text())
    write_cards(code, report['execucao'])
    write_private(folder / 'acesso.txt', f'{url}\n{code.lower()}@orlanorte.test\n{password}\n')
    report.update(dados=dataset_digest(), codigo=code, url=url, empresa=COMPANY, imagem=image, mysql=mysql,
                  criado=datetime.now(timezone.utc).isoformat())
    write_private(folder / 'referencia.json', json.dumps(report, ensure_ascii=False, indent=2) + '\n')


def stop(code):
    _, db, web = names(code)
    docker('stop', web)
    docker('stop', db)


def remove(code):
    existing = resources(code)
    network, db, web = names(code)
    if (WORK / code).is_symlink():
        raise ValueError('Pasta de sessão inválida.')
    for name in (web, db):
        if name in existing:
            docker('rm', '-fv', name)
    if network in existing:
        docker('network', 'rm', network)
    for filename in ['referencia.json', 'acesso.txt', 'tarefas.md', HISTORY.name, *(t + '.md' for t in TASKS)]:
        (WORK / code / filename).unlink(missing_ok=True)


def session(action, code, images=None):
    if code not in CODES:
        raise ValueError('Código de sessão inválido.')
    with (WORK / (code + '.lock')).open('a') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        folder = WORK / code
        reference = folder / 'referencia.json'
        if action == 'cartoes':
            report = json.loads(reference.read_text())
            if report['codigo'] != code or report['dados'] != dataset_digest():
                raise ValueError(f'{code} não corresponde aos dados de referência.')
            write_cards(code, report['execucao'])
            print(code, '• Cartões atualizados.')
            return
        existing = resources(code)
        _, db, web = names(code)
        ready = len(existing) == 3 and reference.is_file() and (folder / 'acesso.txt').is_file()
        if action == 'eliminar':
            remove(code)
            print(code, '• Ambiente removido.')
            return
        if action == 'estado':
            status = 'por preparar'
            if ready:
                status = docker('inspect', '--format', '{{.State.Status}}', web)
                status = {'running': 'em execução', 'exited': 'parada'}.get(status, status)
            elif existing or reference.exists():
                status = 'incompleta'
            print(code, '•', status, '•', port_for(code))
            return
        if action == 'preparar' and ready:
            print(code, '• Cópia existente preservada.')
            return
        if action in ('preparar', 'repor'):
            if action == 'repor':
                info = json.loads(reference.read_text())
                if info['codigo'] != code or info.get('dados') != dataset_digest():
                    raise ValueError('Os dados de referência mudaram. Cópia preservada.')
                images = (info['imagem'], info['mysql'])
                for image in images:
                    if docker('image', 'inspect', '--format', '{{.Id}}', image) != image:
                        raise ValueError('A imagem de referência não está disponível.')
                remove(code)
            elif existing or reference.exists():
                raise RuntimeError(f'{code} está incompleta. Verifica a cópia antes de a eliminar.')
            if not images:
                raise RuntimeError('O estado da cópia mudou. Repete a preparação.')
            print(code, '• A preparar a cópia isolada...', flush=True)
            for image in images:
                docker('image', 'tag', image, 'nexoplan-ut:ref-' + image[7:19])
            admin_password = secrets.token_urlsafe(28)
            try:
                provision(code, port_for(code), *images, admin_password)
                prepare_files(code, *images, admin_password)
                if code != 'PILOTO':
                    stop(code)
            except (Exception, KeyboardInterrupt):
                remove(code)
                raise
            print(code, '• Preparado. Acesso privado em', folder / 'acesso.txt', flush=True)
            return
        if not ready:
            raise RuntimeError('Prepara primeiro a cópia de ensaio.')
        if action == 'parar':
            stop(code)
            print(code, '• Sessão parada. Dados conservados.')
        elif action == 'iniciar':
            for container in (db, web):
                docker('start', container)
                wait_ready(container)
            print(f'{code} • http://127.0.0.1:{port_for(code)} •', folder / 'acesso.txt')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('acao', choices=['preparar', 'cartoes', 'estado', 'iniciar', 'parar', 'repor', 'eliminar'])
    parser.add_argument('codigo', choices=CODES + ['todos'])
    parser.add_argument('--confirmar', action='store_true', help='Descartar os dados da sessão indicada')
    args = parser.parse_args()
    if args.codigo == 'todos' and args.acao not in ('preparar', 'cartoes', 'estado'):
        parser.error('Escolhe uma sessão de cada vez.')
    if args.acao in ('repor', 'eliminar') and not args.confirmar:
        parser.error('A operação apaga os dados da cópia selecionada. Acrescenta --confirmar.')
    os.umask(0o077)
    WORK.mkdir(parents=True, exist_ok=True)
    images = None
    codes = CODES if args.codigo == 'todos' else [args.codigo]
    if args.acao == 'preparar' and any(len(resources(code)) != 3 for code in codes):
        docker('build', '-q', '-t', 'nexoplan-ut:local', str(ROOT / 'backend'), timeout=1200)
        if not docker('image', 'ls', '-q', 'mysql:8.4'):
            docker('pull', 'mysql:8.4', timeout=600)
        images = tuple(docker('image', 'inspect', '--format', '{{.Id}}', image)
                       for image in ('nexoplan-ut:local', 'mysql:8.4'))
    for code in codes:
        session(args.acao, code, images)


if __name__ == '__main__':
    try:
        main()
    except (RuntimeError, ValueError, OSError, subprocess.TimeoutExpired) as error:
        raise SystemExit(str(error)) from None
