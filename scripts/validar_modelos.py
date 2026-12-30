"""Ensaio 4.1. Compara a API temporária com Decimal e Statsmodels, sem usar instalações existentes."""

import csv
import json
import math
from collections import defaultdict
from datetime import UTC, datetime
from decimal import ROUND_HALF_UP
from decimal import Decimal as D
from pathlib import Path

import statsmodels
from gerar_referencia_ets import fixture
from importar_demonstracao import load_dataset, populate
from testar_interface import main as isolated

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / 'data/empresa'
OUTPUT = ROOT / 'output/validacao-modelos'
HISTORY = 'historico_atual.csv'
API = '/api/v1'
ACTUAL_CUT = '2026-11-01T00:00:00Z'
HORIZONS = (1, 2, 3)


def month(start, delta):
    y, m = map(int, start.split('-'))
    yr, mo = divmod(y * 12 + m - 1 + delta, 12)
    return f'{yr:04d}-{mo + 1:02d}'


CUTS = tuple(month('2025-08', i) for i in range(12))


def check(ok, context):
    if not ok:
        raise AssertionError(context)


def equal(got, expected, context):
    if got != expected:
        raise AssertionError(f'{context}: obtido {got!r}, esperado {expected!r}')


def four(number):
    return number.quantize(D('0.0001'), rounding=ROUND_HALF_UP)


def moving(history):
    window = list(history[-3:])
    equal(len(window), 3, 'Janela da média móvel')
    for _ in HORIZONS:
        window.append(four(sum(window[-3:]) / 3))
    return window[3:]


def pages(request, path):
    rows = []
    page = 0
    while True:
        response = request('GET', f'{path}?size=200&page={page}')
        rows.extend(response['items'])
        page += 1
        if page >= response['totalPages']:
            equal(len(rows), response['totalElements'], path)
            return rows


def retrospective(request, lot, cuts):
    body = {
        'loteHistoricoId': lot,
        'tipoSerie': 'VENDAS',
        'primeiroCorte': cuts[0],
        'ultimoCorte': cuts[-1],
        'horizonteMeses': 3,
        'janelaMediaMovel': 3,
        'historicoEtsMeses': 24,
        'corteRealizados': ACTUAL_CUT,
    }
    run = request('POST', API + '/backtests', body)
    equal(run['estado'], 'CONCLUIDO', 'Estado do ensaio')
    path = API + '/backtests/' + run['id']
    cells = pages(request, path + '/celulas')
    equal(len(cells), run['totalCelulas'], 'Número de células')
    return run, cells, pages(request, path + '/comparacao')


def forecasts(request, lot):
    # A API operacional exige um corte posterior à importação. O mês final delimita o treino.
    # Neste histórico cada venda já estava disponível no fecho do respetivo mês.
    output = {}
    for cut in CUTS:
        for name, config in [
            ('MEDIA_MOVEL', {'janela': 3, 'multiplosPassos': 'RECURSIVO'}),
            ('ETS', {'variante': 'AAN', 'historicoMeses': 24, 'recurso': 'SEM_RECURSO'}),
        ]:
            body = {
                'loteHistoricoId': lot,
                'tipoSerie': 'VENDAS',
                'ultimoPeriodoTreino': cut,
                'corteTemporal': datetime.now(UTC).isoformat(timespec='milliseconds'),
                'horizonteMeses': 3,
                'metodo': name,
                'parametros': config,
            }
            path = API + '/execucoes-previsao'
            run = request('POST', path, body)
            equal(
                (run['estado'], run['produtosPrevistos'], run['totalLinhas']),
                ('CONCLUIDA', 24, 72),
                (name, cut),
            )
            for row in pages(request, f'{path}/{run["id"]}/linhas'):
                key = (row['produto'], cut, row['horizonte'], name)
                equal(row['periodo'], month(cut, row['horizonte']), key)
                check(key not in output, key)
                output[key] = row['quantidadeBase']
    return output


def controls(request):
    # Seis meses de treino até junho de 2026. None representa uma linha ausente.
    # As duas últimas colunas são as previsões que devem estar disponíveis.
    cases = [
        ('Constante', [20] * 6, [20] * 3, True, True),
        ('Crescimento linear', [10, 20, 30, 40, 50, 60], [70, 80, 90], True, True),
        ('Só zeros', [0] * 6, [0] * 3, True, True),
        ('Queda até zero', [100, 80, 60, 40, 20, 0], [0, 0, 1], True, True),
        ('Histórico curto', [None, 2, 3, 4, 5, 6], [7, 8, 9], True, False),
        ('Lacuna antiga', [1, None, 3, 4, 5, 6], [7, 8, 9], True, False),
        ('Lacuna recente', [1, 2, 3, 4, None, 6], [7, 8, 9], False, False),
        ('Entrada tardia', [1, 2, 3, 4, 5, 999], [7, 8, 9], False, False),
        ('Realizado em falta', [20] * 6, [None, 20, 20], True, True),
        ('Realizado tardio', [20] * 6, [20, 20, 20], True, True),
        ('Futuro alterado', [20] * 6, [9000, 0, 600], True, True),
        ('Zero no treino', [1, 2, 3, 4, 0, 6], [7, 0, 9], True, True),
    ]
    content = ['produto;periodo;tipo;quantidade;unidade;disponivel_em']
    for i, (name, history, actuals, *_) in enumerate(cases, 1):
        for j, value in enumerate(history + actuals):
            if value is None:
                continue
            period = month('2026-01', j)
            available = month(period, 1) + '-01T00:00:00Z'
            if name == 'Entrada tardia' and j == 5:
                available = '2026-07-01T00:00:01Z'
            if name == 'Realizado tardio' and j == 6:
                available = '2026-11-01T00:00:01Z'
            content.append(f'NX-{i:03};{period};VENDAS;{value};un;{available}')
    lot = request('POST', API + '/lotes', upload=('HISTORICO', '\n'.join(content) + '\n'))
    _, cells, groups = retrospective(request, lot['id'], ['2026-06'])
    equal((len(cells), len(groups)), (36, 36), 'Casos de controlo')
    results = []
    for i, (name, history, actuals, mm_ok, ets_ok) in enumerate(cases, 1):
        code = f'NX-{i:03}'
        rows = sorted((c for c in cells if c['produto'] == code), key=lambda c: c['horizonte'])
        equal([r['horizonte'] for r in rows], list(HORIZONS), name)
        expected_mm = moving(list(map(D, history[-3:]))) if mm_ok else [None] * 3
        expected_ets = fixture(name, list(map(float, history)))['forecast'] if ets_ok else [None] * 3
        if name == 'Realizado tardio':
            actuals[0] = None  # chegou um segundo depois da data de avaliação
        for j, cell in enumerate(rows):
            equal(cell['estadoMediaMovel'], 'PREVISTO' if mm_ok else 'INSUFICIENTE', name)
            equal(cell['estadoEts'], 'PREVISTO' if ets_ok else 'INSUFICIENTE', name)
            equal(cell['previsaoMediaMovel'], str(expected_mm[j]) if mm_ok else None, name)
            equal(cell['previsaoEts'], expected_ets[j], name)
            equal(cell['realizado'], None if actuals[j] is None else f'{actuals[j]:.4f}', name)
            if name in ('Constante', 'Futuro alterado'):
                equal((cell['previsaoMediaMovel'], cell['previsaoEts']), ('20.0000', '20.0000'), name)
            if name == 'Queda até zero':
                equal(cell['parametrosEts']['previsoesTruncadasEmZero'], 3, name)
        results.append(
            {
                'caso': name,
                'media_movel': rows[0]['estadoMediaMovel'],
                'ets': rows[0]['estadoEts'],
                'pares_mae': sum(r['comparavel'] for r in rows),
                'pares_mape': sum(r['elegivelMape'] for r in rows),
            }
        )
    validate_metrics(cells, groups)
    return results


def metrics(rows):
    complete = []
    absent = [0, 0, 0]
    for row in rows:
        triple = [row[k] for k in ('previsaoMediaMovel', 'previsaoEts', 'realizado')]
        for i, value in enumerate(triple):
            absent[i] += value is None
        equal(row['comparavel'], None not in triple, 'Par MAE')
        eligible = None not in triple and D(triple[2]) != 0
        equal(row['elegivelMape'], eligible, 'Par MAPE')
        if None not in triple:
            complete.append(tuple(map(D, triple)))
    mae = len(complete)
    mape = sum(y != 0 for _, _, y in complete)
    result = {
        'candidatos': len(rows),
        'paresComparaveis': mae,
        'paresMape': mape,
        'zerosExcluidosMape': mae - mape,
        'realizadosEmFalta': absent[2],
        'semPrevisaoMediaMovel': absent[0],
        'semPrevisaoEts': absent[1],
        'coberturaPercentagem': str(four(D(100) * mae / len(rows))),
    }
    for i, key in enumerate(('MediaMovel', 'Ets')):
        errors = [(abs(pair[i] - pair[2]), pair[2]) for pair in complete]
        absolute = sum(err for err, _ in errors)
        percentage = sum(err * 100 / y for err, y in errors if y)
        result['mae' + key] = str(four(absolute / mae)) if mae else None
        result['mape' + key] = str(four(percentage / mape)) if mape else None
    return result


def validate_metrics(cells, groups):
    by_key = defaultdict(list)
    for cell in cells:
        by_key[cell['produto'], cell['horizonte']].append(cell)
    for group in groups:
        key = (group['produto'], group['horizonte'])
        measured = metrics(by_key.pop(key))
        equal(group['metricas'], measured, key)
        decision = group['recomendacao']
        method, reduction = None, None
        state = 'INSUFICIENTE'
        if measured['paresComparaveis'] >= 3:
            mm, ets = D(measured['maeMediaMovel']), D(measured['maeEts'])
            state = 'EMPATE' if mm == ets else 'RECOMENDADO'
            if mm != ets:
                method = 'MEDIA_MOVEL' if mm < ets else 'ETS'
                reduction = str(four(abs(mm - ets) * 100 / max(mm, ets)))
        equal(
            decision,
            {'estado': state, 'metodo': method, 'reducaoMaePercentagem': reduction, 'minimoPares': 3},
            key,
        )
    check(not by_key, 'Grupos por conferir')


def validate_forecasts(cells, operational, catalog):
    observations = defaultdict(dict)
    with (DATA / HISTORY).open(encoding='utf-8', newline='') as f:
        for row in csv.DictReader(f, delimiter=';'):
            if row['tipo'] != 'VENDAS':
                continue
            code, period = row['produto'], row['periodo']
            equal(row['unidade'], catalog[code]['unidade'], code)
            check(period not in observations[code], (code, period))
            check(row['disponivel_em'] <= month(period, 1) + '-01T00:00:00Z', 'Disponibilidade')
            observations[code][period] = D(row['quantidade'])
    equal(set(observations), set(catalog), 'Referências')
    index = {(r['produto'], r['corte'], r['horizonte']): r for r in cells}
    equal(len(index), len(cells), 'Células únicas')
    detail, fits = [], []
    for code, series in sorted(observations.items()):
        equal(sorted(series), [month('2024-11', i) for i in range(24)], code)
        for cut in CUTS:
            train = [series[m] for m in sorted(series) if m <= cut][-24:]
            mm = moving(train)
            # O Statsmodels pesquisa os 81 pares sem consultar os parâmetros da API.
            reference = fixture(code, list(map(float, train)))
            for h in HORIZONS:
                key = (code, cut, h)
                row = index.pop(key)
                target = month(cut, h)
                equal(row['periodo'], target, key)
                equal(row['unidade'], catalog[code]['unidade'], key)
                equal(row['instanteCorte'], month(cut, 1) + '-01T00:00:00Z', key)
                equal(row['realizado'], str(series[target]), key)
                equal((row['estadoMediaMovel'], row['estadoEts']), ('PREVISTO', 'PREVISTO'), key)
                params = row['parametrosEts']
                equal(
                    (params['inicioTreino'], params['fimTreino'], params['numeroObservacoes']),
                    ('2024-11', cut, len(train)),
                    key,
                )
                for java, ref in [
                    ('alpha', 'alpha'),
                    ('beta', 'beta'),
                    ('nivelFinal', 'level'),
                    ('tendenciaFinal', 'trend'),
                    ('sseTreino', 'sse'),
                ]:
                    check(
                        math.isclose(params[java], reference[ref], rel_tol=1e-9, abs_tol=1e-8),
                        (key, java, params[java], reference[ref]),
                    )
                equal(params['previsoesTruncadasEmZero'], sum(v < 0 for v in reference['rawForecast']), key)
                for method, field, expected in [
                    ('MEDIA_MOVEL', 'previsaoMediaMovel', str(mm[h - 1])),
                    ('ETS', 'previsaoEts', reference['forecast'][h - 1]),
                ]:
                    equal(row[field], expected, (key, method, 'retrospetiva'))
                    equal(operational.pop((*key, method)), expected, (key, method, 'operacional'))
                detail.append(
                    {
                        'produto': code,
                        'padrao': catalog[code]['padrao'],
                        'unidade': row['unidade'],
                        'corte': cut,
                        'horizonte': h,
                        'mes': target,
                        'vendas': row['realizado'],
                        'mm_java': row['previsaoMediaMovel'],
                        'mm_python': str(mm[h - 1]),
                        'ets_java': row['previsaoEts'],
                        'ets_python': reference['forecast'][h - 1],
                        'entra_mape': 'Sim' if row['elegivelMape'] else 'Não',
                    }
                )
            fits.append(
                {
                    'produto': code,
                    'corte': cut,
                    'meses': len(train),
                    'alpha': params['alpha'],
                    'beta': params['beta'],
                    'sse_java': params['sseTreino'],
                    'sse_python': reference['sse'],
                    'truncadas': params['previsoesTruncadasEmZero'],
                }
            )
    check(not index and not operational, 'Previsões inesperadas')
    return detail, fits


def summary(catalog, groups):
    for group in groups:
        m = group['metricas']
        product, h = group['produto'], group['horizonte']
        yield {
            'produto': product,
            'padrao': catalog[product]['padrao'],
            'unidade': group['unidade'],
            'horizonte': h,
            'pares_mae': m['paresComparaveis'],
            'pares_mape': m['paresMape'],
            'zeros': m['zerosExcluidosMape'],
            'mae_mm': m['maeMediaMovel'],
            'mae_ets': m['maeEts'],
            'mape_mm': m['mapeMediaMovel'],
            'mape_ets': m['mapeEts'],
            'menor_mae': group['recomendacao']['metodo'] or group['recomendacao']['estado'],
        }


def report_by_unit(cells):
    for h in HORIZONS:
        for unit in ('un', 'kg', 'L'):
            part = [r for r in cells if r['unidade'] == unit and r['horizonte'] == h]
            m = metrics(part)
            yield {
                'unidade': unit,
                'horizonte': h,
                'pares_mae': m['paresComparaveis'],
                'pares_mape': m['paresMape'],
                'mae_mm': m['maeMediaMovel'],
                'mae_ets': m['maeEts'],
                'mape_mm': m['mapeMediaMovel'],
                'mape_ets': m['mapeEts'],
            }


def export_csv(name, rows):
    # Separador e vírgula decimal para abrir no Excel com as definições de Portugal.
    def local(value):
        if value is None:
            return ''
        try:
            D(str(value))
        except ArithmeticError:
            return value
        return str(value).replace('.', ',')

    with (OUTPUT / name).open('w', encoding='utf-8-sig', newline='') as f:
        writer = csv.DictWriter(f, fieldnames=rows[0], delimiter=';', lineterminator='\n')
        writer.writeheader()
        writer.writerows({k: local(v) for k, v in row.items()} for row in rows)


def validate(request):
    equal(statsmodels.__version__, '0.15.0', 'Versão de referência do Statsmodels')
    manifest, _ = load_dataset(DATA)
    catalog = {item['codigo']: item for item in manifest['catalogo']}
    equal(len(catalog), 24, 'Produtos')
    lot = populate(request, DATA)['lotes'][HISTORY]
    run, cells, groups = retrospective(request, lot, CUTS)
    equal(run['loteSha256'], manifest['sha256'][HISTORY], 'Histórico importado')
    equal((len(cells), len(groups)), (864, 72), 'População')
    validate_metrics(cells, groups)
    _, second_cells, second_groups = retrospective(request, lot, CUTS)
    check(second_cells == cells and second_groups == groups, 'A repetição produziu valores diferentes')
    live = forecasts(request, lot)
    equal(len(live), 1728, 'Previsões operacionais')
    detail, fits = validate_forecasts(cells, live, catalog)
    checks = controls(request)
    scores = list(summary(catalog, groups))
    out = {
        'sintetico': True,
        'serie': 'VENDAS',
        'ficheiro': HISTORY,
        'sha256': run['loteSha256'],
        'statsmodels': statsmodels.__version__,
        'inicio': CUTS[0],
        'fim': CUTS[-1],
        'cortes': len(CUTS),
        'corte_realizados': ACTUAL_CUT,
        'janela_mm': 3,
        'limite_ets': 24,
        'horizontes': list(HORIZONS),
        'motores': [run[k] for k in ('versaoMediaMovel', 'versaoEts', 'versaoCalculo')],
        'produtos': len(catalog),
        'previsoes_conferidas': 2 * len(detail),
        'ajustes_ets': len(fits),
        'previsoes_ets_truncadas': sum(f['truncadas'] for f in fits),
        'repeticao_identica': True,
        'produto_mes_distintos': len({(c['produto'], c['periodo']) for c in cells}),
        'pares_mae': sum(r['pares_mae'] for r in scores),
        'pares_mape': sum(r['pares_mape'] for r in scores),
        'zeros': sum(r['zeros'] for r in scores),
        'grupos': len(scores),
        'controlos': len(checks),
        'menor_mae': {m: sum(r['menor_mae'] == m for r in scores) for m in ['MEDIA_MOVEL', 'ETS', 'EMPATE']},
    }
    OUTPUT.mkdir(parents=True, exist_ok=True)
    for name, items in [
        ('previsoes', detail),
        ('ajustes-ets', fits),
        ('metricas', scores),
        ('por-unidade', list(report_by_unit(cells))),
        ('controlos', checks),
    ]:
        export_csv(name + '.csv', items)
    (OUTPUT / 'resumo.json').write_text(
        json.dumps(out, indent=2, ensure_ascii=False) + '\n', encoding='utf-8'
    )
    print(
        f'{out["previsoes_conferidas"]} previsões verificadas, {len(scores)} grupos e {len(checks)} controlos.'
    )


if __name__ == '__main__':
    isolated(validation_seed=validate)
