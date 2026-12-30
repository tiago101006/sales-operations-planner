"""Validação de S&OP em MySQL descartável, com os dados fictícios da empresa."""
import calendar
import csv
import statistics
from collections import Counter, defaultdict
from datetime import date, timedelta
from decimal import Decimal as D, ROUND_CEILING, ROUND_HALF_UP
import json
import subprocess
from pathlib import Path

from povoar_empresa import APIClient, populate_company
from verificar_empresa import verify_company
import testar_interface

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'tmp/indicadores-sop'
DATA = ROOT / 'data/empresa'


def collect(base, accounts, sql):
    OUT.mkdir(parents=True, exist_ok=True)
    report = populate_company(base, accounts, DATA, sql)
    api = APIClient(base)
    api.login(accounts[0]['email'], accounts[0]['password'])
    try:
        for cycle in report['ciclos']:
            plan = cycle['plano']['id']
            evaluation = cycle['avaliacao']['id']
            revision = cycle['cenarios']['BASE']['revisao']['id']
            cycle['lines'] = api.all(f'/api/v1/planos/{plan}/linhas')
            cycle['cells'] = api.all(f'/api/v1/avaliacoes/{evaluation}/celulas')
            cycle['abc'] = [api.request('GET', f'/api/v1/abcxyz/{plan}?meses={n}&simulacao=6')
                            for n in (6, 12)]
            for kind, key in [('planos', plan), ('avaliacoes', evaluation), ('revisoes', revision)]:
                pdf = api.request('GET', f'/api/v1/{kind}/{key}/relatorio.pdf?detalhe=true', raw=True)
                (OUT / f'{kind}-{plan}.pdf').write_bytes(pdf)
        audit = verify_company(sql, base, accounts, report)
        (OUT / 'dados.json').write_text(json.dumps([audit, report['ciclos']], ensure_ascii=False))
    finally:
        api.logout()


def check(where, actual, expected, tolerance=0):
    if actual == expected:
        return
    if tolerance and actual is not None and expected is not None:
        if abs(D(str(actual)) - D(str(expected))) <= D(str(tolerance)):
            return
    raise AssertionError(f'{where}: obtido {actual}, esperado {expected}')


def rounded(x, places=4):
    return x.quantize(D(1).scaleb(-places), rounding=ROUND_HALF_UP)


def cents(x):
    return int(rounded(x * 100, 0))


def inputs(cycle):
    lines = cycle['lines']
    keys = sorted({r['produtoId'] for r in lines}, key=int)
    months = sorted({r['periodo'] for r in lines})
    setup = {'centros': [{'nome': name, 'horas': dict(zip(months, hours, strict=True))}
                         for name, hours in [('A', [0, 100, 200]), ('B', [500, 300, 150])]],
             'produtos': {k: {'centro': i % 2, 'minutos': 1.25 + i % 4} for i, k in enumerate(keys)}}
    policies = {k: {'inicio': months[0], 'saldo': (i % 5)*500, 'prazo': 14, 'reserva': 7,
                    'cobertura': 2} for i, k in enumerate(keys)}
    budget = {'fixos': 500, 'suplemento': 12.35, 'encomenda': 5,
              'produtos': {k: {'preco': 10.15, 'custo': 6, 'armazenagem': 0.05} for k in keys}}
    changes = [{}, {'base': True}, {'volume': 13, 'price': -7, 'cost': 5}, {'volume': -100}]
    return dict(lines=lines, setup=setup, policies=policies, budget=budget, changes=changes,
                **{k: cycle[k] for k in ('avaliacao', 'precisao', 'operacao')})


def reference(case, result, index):
    change = case['changes'][index]
    actual = result['finance'][index]
    setup, budget = case['setup'], case['budget']
    groups = defaultdict(dict)
    loads = defaultdict(D)
    costs = defaultdict(Counter)
    rates = setup['produtos']

    def adjusted(value, field):
        return rounded(D(str(value)) * (100 + change.get(field, 0)) / 100)

    for row in case['lines']:
        key, period = row['produtoId'], row['periodo']
        qty = adjusted(row['quantidadeBase' if change.get('base') else 'quantidade'], 'volume')
        groups[key][period] = (qty, row['unidade'])
        loads[rates[key]['centro'], period] += qty * D(str(rates[key]['minutos']))

    items = {item['key']: item for item in actual['items']}
    for key, series in groups.items():
        rule, rate = case['policies'][key], budget['produtos'][key]
        stock = unassisted = D(rule['saldo'])
        contribution = 0
        periods = sorted(series)
        for i, period in enumerate(periods):
            demand, unit = series[period]
            first = date.fromisoformat(period + '-01')
            days = calendar.monthrange(first.year, first.month)[1]

            def up(x):
                return x.quantize(D(1 if unit == 'un' else '0.0001'), rounding=ROUND_CEILING)

            safety = up(demand * rule['reserva'] / days)
            target = safety + sum(series[p][0] for p in periods[i:i+rule['cobertura']])
            order = up(target-stock) if stock < safety+demand else D(0)
            unassisted -= demand
            indicators = dict(period=period, demand=demand, safety=safety,
                              point=safety+up(demand*rule['prazo']/days), order=order,
                              excess=max(0, stock-target), shortage=max(0, demand-stock),
                              balance=stock+order-demand, without=unassisted,
                              due=(first-timedelta(days=rule['prazo'])).isoformat() if order else None)
            stock = indicators['balance']
            if index == 0:
                for name, expected in indicators.items():
                    check(f'stock {key}/{period}/{name}', result['stocks'][key][i][name], expected, '1e-9')
            amounts = dict(sales=cents(demand*adjusted(rate['preco'], 'price')),
                           direct=cents(demand*adjusted(rate['custo'], 'cost')),
                           storage=cents(stock*D(str(rate['armazenagem']))),
                           orders=100*budget['encomenda'] if order else 0)
            costs[period].update(amounts)
            contribution += 2*amounts['sales'] - sum(amounts.values())
        check(f'contribuição {key}', items[key]['contribution'], contribution)

    totals = Counter()
    for i, period in enumerate(sorted(costs)):
        deficit = D(0)
        for j, center in enumerate(setup['centros']):
            available = center['horas'][period]
            minutes = loads[j, period]
            deficit += max(0, minutes-60*available)
            if index == 0:
                observed = result['centers'][j]['months'][i]
                usage = 100*minutes/(60*available) if available else (None if minutes else 0)
                for k, v in dict(period=period, required=minutes/60, balance=available-minutes/60,
                                 available=available, usage=usage).items():
                    check(f'centro {j}/{period}/{k}', observed[k], v, '1e-8')
        if index == 0:
            check(period, result['loads'][i]['shortage'], deficit/60, '1e-8')
        m = costs[period]
        m.update(fixed=100*budget['fixos'], extra=cents(deficit*D(str(budget['suplemento']))/60))
        m['cost'] = sum(m.values()) - m['sales']
        m['net'] = m['sales'] - m['cost']
        check(period, actual['months'][i], dict(m, period=period, covered=len(groups)))
        totals.update(m)
    check('totais', actual['totals'], dict(totals))
    check('margem', actual['margin'], 100*totals['net']/totals['sales'] if totals['sales'] else None, '1e-8')


def segmentation(cycle):
    history = {}
    for filename in ['historico_treino.csv', 'historico_atual.csv']:
        with (DATA / filename).open(encoding='utf-8-sig') as source:
            for row in csv.DictReader(source, delimiter=';'):
                if row['tipo'] == 'VENDAS' and row['periodo'] <= cycle['treino']:
                    history[row['produto'], row['periodo']] = D(row['quantidade'])
    quantities = defaultdict(D)
    for line in cycle['lines']:
        quantities[line['produto']] += D(line['quantidade'])
    total = sum(quantities.values())
    counts = Counter()
    for window, analysis in zip((6, 12), cycle['abc'], strict=True):
        check('valor do plano', D(str(analysis['total'])), total*6)
        check('catálogo ABC', sorted(x['codigo'] for x in analysis['produtos']), sorted(quantities))
        for item in analysis['produtos']:
            code = item['codigo']
            qty = quantities[code]
            prior = sum(q for q in quantities.values() if q > qty)
            abc = 'A' if prior*100 < total*80 else 'B' if prior*100 < total*95 else 'C'
            values = [history[k] for k in sorted(history) if k[0] == code][-window:]
            mean = statistics.mean(values)
            cv = statistics.pstdev(values)*100/mean if mean else None
            xyz = None if cv is None else 'X' if cv <= 10 else 'Y' if cv <= 25 else 'Z'
            for k, expected in dict(valor=qty*6, peso=rounded(100*qty/total, 6), quantidade=qty,
                                    registos=window, media=mean, cv=cv, abc=abc, xyz=xyz).items():
                check(f'{code}/{window}/{k}', item[k], expected, '1e-6' if k in ('cv', 'media') else '1e-8')
            counts[abc + (xyz or '?')] += 1
    return dict(counts)


def executive(cycle, metrics):
    pairs = [c for c in cycle['cells'] if c['elegivelPrecisao'] and D(c['quantidadeRealizada'])]
    check('pares MAPE', metrics['pairs'], len(pairs))
    for k, field in [('base', 'quantidadeBase'), ('approved', 'quantidadeAprovada')]:
        errors = [abs(D(c[field])/D(c['quantidadeRealizada']) - 1)*100 for c in pairs]
        check(k, metrics[k], statistics.mean(errors) if errors else None, '0.00005')
    service = [D(o['nivelServicoPercentagem']) for o in cycle['operacao']
               if o['nivelServicoPercentagem'] is not None]
    check('serviço', metrics['service'], statistics.mean(service) if service else None, '1e-8')
    check('produtos', metrics['products'], len(service))
    check('críticos', metrics['critical'], sum(D(o['ruturaPercentagem'] or 0) >= 10 for o in cycle['operacao']))
    warnings = sum(5 <= D(o['ruturaPercentagem'] or 0) < 10 for o in cycle['operacao'])
    for row in cycle['precisao']:
        m = row['metricas']
        warnings += int(D(m['mapeAprovado'] or 0) >= 20)
        warnings += int(D(m['maeAprovado'] or 0) > D(m['maeBase'] or 0))
    check('atenção', metrics['warnings'], warnings)


def validate(cycle):
    case = inputs(cycle)
    result = json.loads(subprocess.check_output(['node', str(ROOT/'scripts/indicadores.mjs')],
                                               input=json.dumps(case), text=True))
    for index in range(len(case['changes'])):
        reference(case, result, index)
    executive(cycle, result['metrics'])
    return dict(plano=cycle['plano']['id'], classes=segmentation(cycle), indicadores=result['metrics'],
                orcamento=result['finance'][0]['totals'], margem=result['finance'][0]['margin'])


def pdf_rows(cycle):
    plan = cycle['plano']['id']
    expected = {}
    cells = {(c['produto'], c['periodo']): c for c in cycle['cells']}
    for row in cycle['lines']:
        code, period = row['produto'], row['periodo']
        key = code, date.fromisoformat(period+'-01').strftime('%m/%Y')
        cell = cells[code, period]
        real = cell['quantidadeRealizada']
        expected[key] = (row['unidade'], D(row['quantidadeBase']), D(row['quantidade']),
                         D(real) if real else None, 'Sim' if cell['elegivelPrecisao'] else 'Não')
    check('linhas do plano', len(expected), 72)
    for kind in ['planos', 'revisoes', 'avaliacoes']:
        path = OUT / f'{kind}-{plan}.pdf'
        text = subprocess.check_output(['pdftotext', '-layout', path, '-'], text=True)
        seen = Counter()
        for line in text.splitlines():
            parts = line.split()
            if len(parts) < 5 or not parts[0].startswith('NX-'):
                continue
            key = tuple(parts[:2])
            values = tuple(None if n == 'n/d' else D(n.replace(',', '.')) for n in parts[3:5])
            observed = (parts[2], *values)
            if kind == 'avaliacoes':
                observed += (None if parts[5] == 'n/d' else D(parts[5].replace(',', '.')), parts[6])
            check(f'{path.name}/{key}', observed, expected[key][:len(observed)])
            seen[key] += 1
        check(path.name, seen, Counter(expected.keys()))
    return len(expected)*3


def analyse():
    audit, cycles = json.loads((OUT/'dados.json').read_text())
    check('verificação da empresa', audit['resultado'], 'APROVADO')
    check('planos', len(cycles), 4)
    check('CSV', audit['linhasCsvVerificadas'], 288)
    results = []
    for cycle in cycles:
        row = validate(cycle)
        row['linhasPdf'] = pdf_rows(cycle)
        row['cobertura'] = cycle['cobertura']['motivos']
        results.append(row)
    summary = dict(verificacoesEmpresa=audit['verificacoes'], linhasCsv=audit['linhasCsvVerificadas'],
                   planos=results)
    (OUT / 'resultados.json').write_text(json.dumps(summary, indent=2, ensure_ascii=False)+'\n')
    return summary


if __name__ == '__main__':
    testar_interface.main(company_seed=collect)
    print(json.dumps(analyse(), indent=2, ensure_ascii=False))
