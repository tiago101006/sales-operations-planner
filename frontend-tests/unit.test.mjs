import test from 'node:test';
import { noticeLink, inboxButton } from '../backend/src/main/resources/static/assets/notifications.mjs';
import { modelDetail, forecastPreset } from '../backend/src/main/resources/static/assets/model-comparison.mjs';
import assert from 'node:assert/strict';
import {columnsFor,tableSize} from '../backend/src/main/resources/static/assets/table-preferences.mjs';

test('a disposição conserva as colunas essenciais e ignora índices repetidos ou desconhecidos',()=>{
  const layout=columnsFor('products',['Produto','Unidade','Estado','Ações'],
    {colunas:[2,2,0,9,3],ocultas:[0,1,3]});
  assert.deepEqual(layout.sequence,[0,2,1,3]);
  assert.deepEqual(layout.hidden,[1]);
  assert.equal(tableSize({tableSettings:{products:{tamanho:'25'}}},'products'),25);
  assert.equal(tableSize({tableSettings:{products:{tamanho:'999'}}},'products'),10);
});

test('as importações operacionais e históricas mantêm disposições distintas',()=>{
  const prefs={colunas:[14,3,2,12],ocultas:[3,14]};
  const history=columnsFor('lotRows',['Produto','Mês','Tipo','Quantidade','Unidade','Disponível'],prefs);
  const operations=columnsFor('lotRows',['Produto','Mês','Pedidos','Dias','Stock','Perdas','Disponível'],prefs);
  assert.deepEqual(history.sequence,[0,1,3,2,4,5]);
  assert.deepEqual(history.hidden,[3]);
  assert.deepEqual(operations.sequence,[0,1,4,2,3,5,6]);
  assert.deepEqual(operations.hidden,[4]);
});
import {normaliseLayout} from '../backend/src/main/resources/static/assets/overview.mjs';

test('a Visão geral limita os atalhos às páginas autorizadas e preserva a ordem', () => {
  const allowed=['planos','produtos','alertas','stocks','importacoes','previsoes','conta'];
  assert.deepEqual(normaliseLayout({
    ordem:['plans','plans','chart','outro'], ocultos:'plans',
    indicadoresOcultos:['service','service','foo'],
    atalhos:['equipa','alertas',...allowed]
  },allowed), {
    ordem:['plans','chart'], ocultos:[], indicadoresOcultos:['service'],
    atalhos:['alertas','planos','produtos','stocks','importacoes','previsoes']
  });
});
import { periodMetrics } from '../backend/src/main/resources/static/assets/period-metrics.mjs';
import { esc, quantity, percent, summaryNumber, summaryPercent, factorValue, independent, role, chartScale, lastMonth, monthRange, month, date, label, panel, pager, table } from '../backend/src/main/resources/static/assets/ui.mjs';
import { lineChart, monthChart } from '../backend/src/main/resources/static/assets/monthly-chart.mjs';
import { Api, ApiError } from '../backend/src/main/resources/static/assets/api.mjs';
import { createViews } from '../backend/src/main/resources/static/assets/views.mjs';
import { summarize } from './performance-stats.mjs';
import { searchPages, searchQuery } from '../backend/src/main/resources/static/assets/search.mjs';
import { guideSteps } from '../backend/src/main/resources/static/assets/guide.mjs';

test('o guia adapta os passos e as ações a cada perfil', () => {
  const steps = name => guideSteps({papeis:[name]});
  const titles = name => steps(name).map(s=>s.title);
  for (const name of ['ADMIN','PLANEADOR','COMERCIAL','APROVADOR','CONSUMIDOR']) {
    assert.ok(titles(name).includes('Pesquisa global'));
    assert.ok(titles(name).includes('Planos publicados'));
    assert.equal(titles(name).includes('Importar dados'), ['ADMIN','PLANEADOR'].includes(name));
    assert.equal(titles(name).includes('Comparar cenários'), name !== 'CONSUMIDOR');
  }
  assert.match(steps('APROVADOR')[0].text,/aprovar ou devolver/);
  assert.match(steps('ADMIN').at(-1).text,/gerir a equipa/);
  assert.doesNotMatch(steps('PLANEADOR').at(-1).text,/gerir a equipa/);
});

test('a pesquisa global distingue números, períodos e códigos de produto', () => {
  assert.deepEqual(searchQuery(' plano  5 '), {type:'planos',text:'#5'});
  assert.deepEqual(searchQuery('Previsão # 32'), {type:'previsoes',text:'#32'});
  assert.deepEqual(searchQuery('cenarios Distribuição'), {type:'cenarios',text:'Distribuição'});
  assert.deepEqual(searchQuery('produto 005'), {type:'produtos',text:'005'});
  assert.deepEqual(searchQuery('plano B','produtos'), {type:'produtos',text:'plano B'});
  assert.deepEqual(searchQuery('constructor'), {type:'todos',text:'constructor'});
  assert.deepEqual(searchQuery('planos 2026'), {type:'planos',text:'2026'});
  for (const date of ['3/2026','mar. 2026','Março de 2026','2026-03']) {
    assert.deepEqual(searchQuery(date,'planos'), {type:'planos',text:'2026-03'});
  }
});

test('a pesquisa nas páginas aceita sinónimos e respeita os acessos do perfil', () => {
  const pages = [['produtos','Produtos','box'],['planos','Planos publicados','check'],['calendario','Calendário','calendar']];
  const find = text => searchPages(pages,text).map(p=>p.path);
  assert.deepEqual(find(''), ['produtos','planos','calendario']);
  assert.deepEqual(find('reuniao'), ['calendario']);
  assert.deepEqual(find('PUBLICADOS planos'), ['planos']);
  assert.deepEqual(find('Catalogo'), ['produtos']);
  assert.deepEqual(find('orcamento'), []);
  assert.deepEqual(find('cenários'), []);
});

test('month ranges use Portuguese wording without repeating the year or a single month', () => {
  assert.equal(monthRange('2026-08', '2026-10'), 'ago a out 2026');
  assert.equal(monthRange('2026-12', '2027-01'), 'dez 2026 a jan 2027');
  assert.equal(monthRange('2026-10', '2026-10'), month('2026-10'));
});

test('missing dates, labels and table cells remain distinct from zero', () => {
  for (const value of [date(null), month(null), monthRange(null, '2026-10'), monthRange('2026-10', null), label(null)]) {
    assert.equal(value, 'Indisponível');
  }
  assert.match(table(['A', 'B'], [[0, null]]), /<td>0<\/td><td>Indisponível<\/td>/);
});

test('escapes text and attributes without interpreting user HTML', () => {
  assert.equal(esc('<img src="x" onerror=\'bad()\'>&'), '&lt;img src=&quot;x&quot; onerror=&#39;bad()&#39;&gt;&amp;');
  assert.equal(esc(null), '');
});
test('preserves all decimal digits and distinguishes missing quantities from zero', () => {
  assert.equal(quantity('99999999999999.9999'), '99 999 999 999 999,9999');
  assert.equal(quantity('0.0000'), '0,0000');assert.equal(quantity(null), 'Indisponível');
  assert.equal(percent(null), 'Indisponível');assert.equal(percent('0.0000'), '0,0000%');
});
test('separates approver permission from independence of revision and inherited adjustments', () => {
  const user = { id: '9', papeis: ['ADMIN', 'APROVADOR'] };
  assert.equal(role(user, 'APROVADOR'), true);assert.equal(role({ papeis: ['ADMIN'] }, 'APROVADOR'), false);
  assert.equal(independent(user, { criadoPor: '9' }, []), false);
  assert.equal(independent(user, { criadoPor: '1' }, [{ autorId: '9', herdado: true }]), false);
  assert.equal(independent(user, { criadoPor: '1' }, [{ autorId: '2' }]), true);
});
test('factor formatting removes padding while preserving every significant decimal', () => {
  assert.equal(factorValue('1.100000'), '1.10');assert.equal(factorValue('0.900000'), '0.90');
  assert.equal(factorValue('1'), '1.00');assert.equal(factorValue('1.123456'), '1.123456');
  assert.equal(factorValue('1.000001'), '1.000001');assert.equal(factorValue('999999.123450'), '999999.12345');
  assert.equal(quantity(factorValue('0.900000')), '0,90');assert.equal(factorValue(null), '');
});
test('uses UTC month boundaries, including the change of year', () => {
  assert.equal(lastMonth(new Date('2026-01-01T00:01:00Z')), '2025-12');
  assert.equal(lastMonth(new Date('2026-11-10T12:00:00Z')), '2026-10');
});
test('chart does not turn missing values into zero or join across gaps', () => {
  const html = lineChart(['2026-11', '2026-12', '2027-01'], [{ name: '<Realizado>', values: ['1.0000', null, '3.0000'] }]);
  assert.equal((html.match(/data-point=/g) || []).length, 2);
  assert.doesNotMatch(html, /<Realizado>|NaN|class="trace"/);
  assert.match(html, /&lt;Realizado&gt;/);
  assert.match(lineChart(['2026-11'], [{ name: 'Realizado', values: [null] }]), /Sem valores para representar/);
  const area = lineChart(['2026-11', '2026-12', '2027-01', '2027-02', '2027-03'],
    [{ name: 'Plano', values: ['1', '2', null, '3', '4'] }]);
  assert.equal((area.match(/<path fill="url/g) || []).length, 2);
  assert.equal((area.match(/class="trace"/g) || []).length, 2);
  assert.doesNotMatch(area, /NaN|Infinity|data-point="2"/);
});
test('API obtains a fresh CSRF token for each mutation and never retries a conflict', async () => {
  const calls = [];
  const api = new Api(async (url, options) => {
    calls.push({ url, options });
    if (url.endsWith('/csrf')) return Response.json({ headerName: 'X-CSRF-TOKEN', token: 'fresh-' + calls.length });
    return Response.json({ detail: 'Versão alterada.', currentVersion: 3 }, { status: 409 });
  });
  await assert.rejects(api.send('/revisoes/1/ajustes', { quantidade: '12345678901234.5678', versaoEsperada: 2 }), e => e instanceof ApiError && e.problem.currentVersion === 3);
  assert.equal(calls.length, 2);assert.equal(calls[1].options.headers['X-CSRF-TOKEN'], 'fresh-1');
  assert.equal(calls[1].options.credentials, 'same-origin');assert.match(calls[1].options.body, /12345678901234.5678/);
});
test('selectors retrieve later API pages and authentication expiry is propagated', async () => {
  const api = new Api(async url => Response.json(url.includes('page=0') ? { items: ['a'], totalPages: 2 } : { items: ['b'], totalPages: 2 }));
  assert.deepEqual(await api.all('/lotes?tipo=HISTORICO'), ['a', 'b']);
  let expired = 0;const other = new Api(async () => Response.json({}, { status: 401 }));other.onUnauthorized = () => expired++;
  await assert.rejects(other.get('/planos'), ApiError);assert.equal(expired, 1);
  await assert.rejects(other.send('/auth/login', {}), ApiError); // The public CSRF request is mocked as expired too.
});
test('network interruption reports an uncertain write without repeating the request', async () => {
  let calls = 0;
  const api = new Api(async url => { calls++;if (url.endsWith('/csrf')) return Response.json({ headerName: 'x-csrf', token: 't' });throw new Error('offline'); });
  await assert.rejects(api.send('/cenarios', {}), /pode ter sido guardado/);assert.equal(calls, 2);
});
test('performance summary keeps outliers and uses the 29th sorted value for p95 of 30 samples', () => {
  const values = [10000, ...Array.from({ length: 29 }, (_, i) => 29 - i)];
  const original = [...values], result = summarize(values);
  assert.equal(result.p95Ms, 29);assert.equal(result.medianMs, 15.5);
  assert.equal(result.maxMs, 10000);assert.equal(result.minMs, 1);
  assert.equal(result.meanMs, (10000 + 435) / 30);assert.deepEqual(values, original);
});
test('performance summary refuses missing, invalid or negative durations', () => {
  for (const values of [Array(29).fill(1), [NaN, ...Array(29).fill(1)], [Infinity, ...Array(29).fill(1)], [-1, ...Array(29).fill(1)]]) {
    assert.throws(() => summarize(values), /30 medições válidas/);
  }
});

test('chart scale fits all series with padding and handles constant, zero and negative values', () => {
  const range = chartScale([23.4382, 23.8311, 24.2239, 26.782, 26.2142, 26.6463]);
  assert.ok(range.min > 0 && range.min < 23.4382 && range.max > 26.782);
  assert.ok(range.max - range.min < 10);
  for (const values of [[0, 0], [24, 24], [-3, -1], [.00001, .00002]]) {
    const r = chartScale(values);
    assert.ok(r.max > r.min && r.min <= Math.min(...values) && r.max >= Math.max(...values));
    assert.ok(r.ticks.every(Number.isFinite));
  }
});

const chartModel = html => JSON.parse(html.match(/data-chart-model="([^"]+)"/)[1].replaceAll('&quot;', '"').replaceAll('&amp;', '&'));
function planningFixture(rows = Array.from({ length: 17 }, (_, product) => Array.from({ length: 12 }, (_, period) => ({
  produtoId: String(product + 1), produto: `Produto ${product + 1}`, unidade: 'un',
  periodo: `2026-${String(period + 1).padStart(2, '0')}`, horizonte: period + 1,
  quantidadeBase: `${product * 100 + period + 1}.1234`, quantidadeCalculada: `${product * 100 + period + 2}.5678`,
  quantidadeFinal: `${product * 100 + period + 3}.9012`, desvioPercentual: '1.0000',
}))).flat()) {
  const calls = [];
  const state = { pages: {}, tableFilters: {}, chartProducts: { 'forecast-9': '17', 'revision-11': '17' } };
  const revision = { id: '11', cenarioId: '7', execucaoId: '9', criadoPor: '1', numero: 1, versao: 1, estado: 'RASCUNHO', fator: '1.100000', pressupostos: { descricao: 'Hipótese preservada.' } };
  const api = new Api(async path => {
    const url = new URL(path, 'http://planning.test');calls.push(url);
    const resource = url.pathname.replace('/api/v1', '');
    if (resource === '/execucoes-previsao/9') return Response.json({ metodo: 'ETS', horizonteMeses: 12, estado: 'CONCLUIDA', loteHistoricoId: '1', tipoSerie: 'VENDAS', corteTemporal: '2026-01-01T00:00:00Z', ultimoPeriodoTreino: '2025-12', criadoEm: '2026-01-01T00:00:00Z' });
    if (resource === '/revisoes/11') return Response.json(revision);
    if (resource === '/cenarios/7') return Response.json({ id: '7', nome: 'Hipótese da equipa', tipo: 'OTIMISTA' });
    const page = Number(url.searchParams.get('page') || 0), size = Number(url.searchParams.get('size') || 10);
    const from = url.searchParams.get('desde'), to = url.searchParams.get('ate');
    const all = resource.endsWith('/linhas') ? rows.filter(row => (!from || row.periodo >= from) && (!to || row.periodo <= to)) : [];
    return Response.json({ items: all.slice(page * size, (page + 1) * size), page, totalElements: all.length, totalPages: Math.ceil(all.length / size) });
  });
  return { state, calls, rows, views: createViews({ api, state, writer: () => false, approver: () => false }) };
}

test('forecast chart keeps the selected product full horizon across table pages and month filters', async () => {
  const { state, calls, views } = planningFixture();
  const first = await views.previsao('9'), model = chartModel(first);
  assert.equal(model.periods.length, 12);
  assert.deepEqual([model.periods[0], model.periods.at(-1)], ['2026-01', '2026-12']);
  assert.deepEqual([model.series[0].values[0], model.series[0].values.at(-1)], ['1601.1234', '1612.1234']);
  assert.match(first, /<option value="17" selected>Produto 17 · un<\/option>/);
  assert.ok(calls.some(url => url.searchParams.get('size') === '200' && url.searchParams.get('page') === '1'));
  state.pages.forecastLines = 1;
  assert.deepEqual(chartModel(await views.previsao('9')), model);
  state.pages.forecastLines = 0;state.tableFilters.forecastLines = { desde: '2026-06', ate: '2026-07' };
  assert.deepEqual(chartModel(await views.previsao('9')), model);
});

test('revision chart stays complete while adjustment context follows the current table page', async () => {
  const { state, views } = planningFixture();
  const initial = await views.revisao('11'), model = chartModel(initial.html);
  assert.equal(model.periods.length, 12);assert.equal(model.series.length, 3);
  assert.equal(initial.context.revisionCells[0].produtoId, '1');
  state.pages.revisionLines = 20;
  const last = await views.revisao('11');
  assert.deepEqual(chartModel(last.html), model);
  assert.equal(last.context.revisionCells.length, 4);
  assert.equal(last.context.revisionCells[0].periodo, '2026-09');
  assert.equal(last.context.revisionCells[0].produtoId, '17');
  state.chartProducts['revision-11'] = 'missing';
  const fallback = chartModel((await views.revisao('11')).html);
  assert.equal(fallback.series[0].values[0], '1.1234');assert.equal(fallback.periods.length, 12);
});

test('empty forecast rows provide an empty state without an unusable product selector', async () => {
  const html = await planningFixture([]).views.previsao('9');
  assert.match(html, /Sem previsões disponíveis/);
  assert.ok(!html.includes('data-chart-selection'));
  assert.ok(!html.includes('data-chart-model'));
});

test('panel keeps source context before filters and existing header actions in place', () => {
  const filters = pager({ page: 0, totalPages: 1, totalElements: 1, search: { key: 'scenarios', values: {}, months: true } }, 'scenarios');
  const html = panel('Cenários', '', table(['Cenário'], [['Base']]) + filters, '<button>Atualizar</button>', '<div class="scenario-source">Previsão #9</div>');
  assert.ok(html.indexOf('<button>Atualizar</button>') < html.indexOf('scenario-source'));
  assert.ok(html.indexOf('scenario-source') < html.indexOf('class="table-search"'));
  assert.ok(html.indexOf('class="table-search"') < html.indexOf('class="table-wrap"'));
  assert.equal((html.match(/class="table-search"/g) || []).length, 1);
});

test('numeric table columns retain exact precision and preserve text column semantics', () => {
  const precise = quantity('99999999999999.9999');
  const html = table(['Produto', 'Base', 'Final', 'Estado'], [['Produto 1', precise, '<strong class="num">0,0000</strong>', 'Indisponível']]);
  assert.match(html, /<th scope="col">Produto<\/th><th scope="col" class="numeric">Base<\/th>/);
  assert.ok(html.includes(`<td class="numeric">${precise}</td>`));
  assert.match(html, /<td class="numeric"><strong class="num">0,0000<\/strong><\/td><td>Indisponível<\/td>/);
});

import { conclusion, monthGain, resultSummary } from '../backend/src/main/resources/static/assets/results.mjs';

test('describes the MAE change relative to the baseline without inventing a rate when the baseline is zero', () => {
  const change = (maeBase, maeAprovado, paresMae = 3) => conclusion({ paresMae, maeBase, maeAprovado });
  assert.match(change('42.3853', '27.8542'), /reduziu .*34,28%/);
  assert.match(change('10', '13'), /aumentou .*30%/);
  assert.match(change('6', '6'), /manteve-se/);
  assert.match(change('0', '0'), /manteve-se/);
  assert.match(change('0', '3.2'), /de zero para .*3,2/);
  assert.match(change('10', null), /não há dados/);
  assert.match(change('10', '0', 0), /não há dados/);
});

test('monthly gain measures the absolute error removed on a comparable month, including actual zero', () => {
  const example = { quantidadeBase: '921.7800', quantidadeAprovada: '954.0423', quantidadeRealizada: '1007', elegivelPrecisao: true };
  assert.equal(monthGain(example), 32.2623);
  assert.equal(monthGain({ ...example, quantidadeRealizada: '0' }), -32.2623);
  assert.equal(monthGain({ ...example, quantidadeRealizada: null }), null);
  assert.equal(monthGain({ ...example, elegivelPrecisao: false }), null);
});

test('the monthly comparison links chart bands to rows and only averages eligible months', () => {
  const product = { produtoId: 1, unidade: 'un', produto: 'A < B', metricas: { paresMae: 1, candidatos: 2, ganhoAjuste: 2, maeBase: 4, maeAprovado: 2 } };
  const cell = { periodo: '2026-12', quantidadeBase: 10, quantidadeAprovada: 12, quantidadeRealizada: 14, elegivelPrecisao: true };
  const html = resultSummary({planoId: 4, periodoInicio: '2026-12', periodoFim: '2027-01'}, 3, [product], product, [cell, { ...cell, periodo: '2027-01', quantidadeBase: 40, elegivelPrecisao: false }]);
  assert.match(html, /dez 2026 a jan 2027/);
  assert.match(html, /A &lt; B/);
  assert.equal((html.match(/data-result-month="1"/g) || []).length, 2);
  assert.match(html, /Média elegível<\/th>\s*<td>10,0000<\/td><td>12,0000<\/td><td>14,0000<\/td><td class="gain">\+2,0000/);
});

test('monthly gains distinguish improvements and losses from zero and missing data', () => {
  const cell = { periodo: '2026-10', quantidadeBase: 10, quantidadeAprovada: 12, elegivelPrecisao: true };
  for (const [actual, tone, value] of [[12, 'gain', '+2,0000'], [10, 'loss', '-2,0000'], [11, 'neutral', '0,0000'], [null, 'neutral', 'Indisponível']]) {
    const point = { ...cell, quantidadeRealizada: actual, elegivelPrecisao: actual !== null };
    const product = { produtoId: 1, unidade: 'un', produto: 'NX', metricas: { ganhoAjuste: monthGain(point) } };
    const html = resultSummary({planoId: 4}, 3, [product], product, [point]);
    const markup = `<td class="${tone}">${value}</td>`;
    assert.equal(html.split(markup).length - 1, actual === null ? 1 : 2);
  }
});

test('overview selects any product beyond the first page and keeps every published month', async () => {
  const { rows } = planningFixture();
  const state = { user: { papeis: ['ADMIN'] }, pages: {}, chartProducts: { 'overview/planos/3': '17' } };
  const api = new Api(async path => {
    const url = new URL(path, 'http://overview.test');
    const page = Number(url.searchParams.get('page') || 0);
    const size = Number(url.searchParams.get('size'));
    let items = [];
    if (url.pathname.endsWith('/planos')) items = [{ id: '3', publicadoEm: '2025-12-10', totalLinhas: rows.length }];
    if (url.pathname.endsWith('/planos/3/linhas')) items = rows.map(r => ({ ...r, quantidade: r.quantidadeFinal }));
    return Response.json({ items: items.slice(page * size, (page + 1) * size), page, totalElements: items.length, totalPages: Math.ceil(items.length / size) });
  });
  const views = createViews({ api, state, writer: () => true, internal: () => true });
  const html = await views.visao();
  assert.match(html, /<option value="17" selected>Produto 17 · un<\/option>/);
  assert.equal(chartModel(html).periods.length, 12);
  assert.equal(chartModel(html).series[1].values.at(-1), '1614.9012');
});

test('a range never extends the original forecast or truncates a custom horizon', async () => {
  const { chartWindow } = await import('../backend/src/main/resources/static/assets/chart-controls.mjs');
  const months = Array.from({ length: 10 }, (_, i) => i + 1);
  assert.deepEqual(chartWindow(months).sizes, [3, 6, 10]);
  assert.deepEqual(chartWindow(months, { size: 12 }).points, months);
  assert.deepEqual(chartWindow(months, { size: 3, start: 9 }).points, [8, 9, 10]);
  assert.deepEqual(chartWindow(months.slice(0, 3)).sizes, [3]);
  assert.deepEqual(chartWindow([]).points, []);
});

test('monthly chart, eligible averages and gain use the same selected months', async () => {
  const { createChartControls } = await import('../backend/src/main/resources/static/assets/chart-controls.mjs');
  const charts = createChartControls({ chartRanges: { 'assessment-4': { size: 3, start: 9 } } });
  const product = { produtoId: 1, unidade: 'un', produto: 'A', metricas: { paresMae: 11, candidatos: 12, ganhoAjuste: 99, maeBase: 4, maeAprovado: 2 } };
  const rows = Array.from({ length: 12 }, (_, i) => ({
    periodo: '2025-' + String(i + 1).padStart(2, '0'), quantidadeBase: 10, quantidadeAprovada: 14,
    quantidadeRealizada: i === 9 ? null : i === 10 ? 13 : 17, elegivelPrecisao: i !== 9,
  }));
  const html = resultSummary({planoId: 5, periodoInicio: '2025-01', periodoFim: '2025-12'}, 4, [product], product, rows, null, charts);
  const model = chartModel(html);
  assert.deepEqual(model.periods, ['2025-10', '2025-11', '2025-12']);
  assert.deepEqual(model.series[2].values, [null, 13, 17]);
  assert.equal((html.match(/<tr data-result-month/g) || []).length, 3);
  assert.match(html, /Média elegível<\/th>\s*<td>10,0000<\/td><td>14,0000<\/td><td>15,0000<\/td><td class="gain">\+3,0000/);
  assert.match(html, /11\/12 meses/);
});

test('monthly plot keeps gaps, isolated actuals and real zeros distinct', () => {
  const points = [0, null, 2, 5, null, 7].map((quantidadeRealizada, i) => ({
    periodo: '2025-0' + (i + 1), quantidadeBase: 8, quantidadeAprovada: 8, quantidadeRealizada,
  }));
  const html = monthChart(points, 'un');
  const actual = html.match(/data-trace="2">([\s\S]*?)<\/g>/)[1];
  assert.equal((actual.match(/data-point=/g) || []).length, 4);
  assert.equal((actual.match(/isolated/g) || []).length, 2);
  assert.equal((actual.match(/class="trace"/g) || []).length, 1);
  assert.match(html, /<span class="visually-hidden">[^<]*Realizado 0<\/span>/);
  assert.match(html, /<span class="visually-hidden">[^<]*Realizado Indisponível<\/span>/);
  assert.match(html, /data-result-month="0"\s+aria-pressed="true" tabindex="0"/);
  assert.match(html, /data-result-month="1"\s+aria-pressed="false" tabindex="-1"/);
});

test('monthly comparison handles one month, missing series and tiny values', () => {
  const html = monthChart([{ periodo: '2026-03', quantidadeBase: '0.0001', quantidadeAprovada: 0 }], 'kg');
  assert.match(html, /<strong>0,0001<\/strong>/);
  assert.match(html, /data-key-index="2"[^>]+aria-pressed="false" disabled/);
  assert.doesNotMatch(html, /data-step=|NaN|Infinity/);
  assert.match(monthChart([], 'kg'), /Sem valores/);
});

test('monthly curves meet each observation and stay within the two adjacent values', () => {
  const actuals = [0, 5, 5, 45, 2, 1, 0, 30, 30, 17, 0, 10];
  const html = monthChart(actuals.map((quantidadeRealizada, i) => ({
    periodo: '2025-' + String(i + 1).padStart(2, '0'), quantidadeRealizada,
  })), 'un');
  const path = html.match(/class="trace" d="M([^"]+)"/)[1];
  const [start, ...curves] = path.split('C');
  const markers = [...html.matchAll(/<svg x="([^"]+)%" y="([^"]+)%"/g)].map(m => [Number(m[1]), Number(m[2])]);
  assert.equal(curves.length, actuals.length - 1);
  assert.deepEqual(start.split(',').map(Number), markers[0]);
  for (const [i, curve] of curves.entries()) {
    const [x1, y1, x2, y2, x, y] = curve.split(/[, ]/).map(Number);
    const [x0, y0] = markers[i];
    assert.deepEqual([x, y], markers[i + 1]);
    assert.ok(x0 < x1 && x1 < x2 && x2 < x);
    for (const control of [y1, y2]) {
      assert.ok(control >= Math.min(y0, y) && control <= Math.max(y0, y));
    }
    if (i + 2 < actuals.length && (actuals[i + 1] - actuals[i]) * (actuals[i + 2] - actuals[i + 1]) <= 0) {
      assert.equal(y2, y);
    }
  }
});

test('one to six series use the same curves, a single shaded series and independent controls', () => {
  const periods = ['2025-01', '2025-02', '2025-03'];
  for (const count of [1, 2, 3, 4, 5, 6]) {
    const series = Array.from({ length: count }, (_, i) => ({ name: 'A & B ' + i, values: [10, 30 + i, 20] }));
    const html = lineChart(periods, series);
    assert.equal((html.match(/data-trace=/g) || []).length, count);
    assert.equal((html.match(/data-key-index=/g) || []).length, count);
    assert.equal((html.match(/class="trace" d="M[^"]*C[^"]*C/g) || []).length, count);
    assert.equal((html.match(/<path fill="url/g) || []).length, 1);
    assert.equal((html.match(/data-chart-point/g) || []).length, periods.length);
    assert.match(html, /A &amp; B 0/);
    assert.doesNotMatch(html, /undefined|NaN|Infinity/);
    assert.deepEqual(chartModel(html), { periods, series });
  }
});

test('a quarter can reverse the conclusion for the year without changing the annual figures', async () => {
  const { createChartControls } = await import('../backend/src/main/resources/static/assets/chart-controls.mjs');
  const chart = createChartControls({}, new URLSearchParams('produto=1&inicio=2025-01&meses=3'));
  const product = { produtoId: '1', unidade: 'un', produto: 'NX-001',
    metricas: { candidatos: 12, paresMae: 12, maeBase: '34.8376', maeAprovado: '37.4526' } };
  const rows = Array.from({ length: 12 }, (_, i) => ({
    ...product, periodo: '2025-' + String(i + 1).padStart(2, '0'),
    quantidadeBase: '135.6064', quantidadeAprovada: '116.4483', quantidadeRealizada: '100', elegivelPrecisao: true,
  }));
  const html = resultSummary({planoId: 5, periodoInicio: '2025-01', periodoFim: '2025-12'}, 4, [product], product, rows, [], chart);
  assert.match(html, /<h1[^>]*>O ajuste reduziu .*53,81%/);
  assert.match(html, /100% · 3\/3 meses/);
  assert.match(html, /Avaliação completa .*12\/12 meses elegíveis.*aumentou .*7,51%/);
  assert.equal(product.metricas.maeBase, '34.8376');
});

test('coverage and operational ratios only count eligible pairs, preserving zeros and unknowns', () => {
  const rows = [
    { elegivelPrecisao: true, quantidadeBase: '10', quantidadeAprovada: '8', quantidadeRealizada: '0',
      operacional: { unidadesSolicitadas: '100', unidadesSatisfeitasNoPrazo: '90', diasObservadosComProcura: 15, diasComProcuraSemStock: 3, excessoStock: '0', unidadesPerdidas: '1' } },
    { elegivelPrecisao: true, quantidadeBase: '10', quantidadeAprovada: '15', quantidadeRealizada: '20',
      operacional: { unidadesSolicitadas: '20', unidadesSatisfeitasNoPrazo: '0', diasObservadosComProcura: 5, diasComProcuraSemStock: 0, excessoStock: '12', unidadesPerdidas: '0' } },
    { elegivelPrecisao: false, quantidadeBase: '10', quantidadeAprovada: '15', quantidadeRealizada: '1',
      operacional: { unidadesSolicitadas: '300', diasComProcuraSemStock: 2 } },
  ];
  const { metrics: m, operation: o } = periodMetrics(rows);
  assert.equal(m.paresMae, 2);assert.equal(m.paresMape, 1);assert.equal(m.zerosExcluidosMape, 1);
  assert.equal(summaryPercent(m.coberturaPercentagem), '66,67%');
  assert.equal(m.maeBase, 10);assert.equal(m.maeAprovado, 6.5);assert.equal(m.mapeAprovado, 25);
  assert.equal(o.nivelServicoPercentagem, 75);assert.equal(o.ruturaPercentagem, 15);
  assert.equal(o.excessoStockMedio, 6);assert.equal(o.unidadesPerdidasTotal, 1);
  const empty = periodMetrics([{}]);
  assert.equal(empty.metrics.maeAprovado, null);assert.equal(empty.operation.unidadesPerdidasTotal, null);
  assert.equal(summaryNumber('0.0001'), '0,0001');assert.equal(summaryNumber('0.0000'), '0');
  assert.equal(summaryPercent(null), 'Indisponível');
});

test('symmetric errors in a filtered period have an exact zero gain', () => {
  const { metrics } = periodMetrics([{ elegivelPrecisao: true, quantidadeBase: '0.1000', quantidadeAprovada: '0.3000', quantidadeRealizada: '0.2000' }]);
  assert.equal(metrics.ganhoAjuste, 0);
  assert.match(conclusion(metrics), /manteve-se/);
});

test('model recommendation keeps the simulated settings and limits the forecast to one product', () => {
  const simulation = { loteHistoricoId: '4', tipoSerie: 'CONSUMO', parametros: { janelaMediaMovel: 5, historicoEtsMeses: 18 } };
  const group = { produtoId: '2', horizonte: 4, ultimoMesDisponivel: '2025-03', recomendacao: { metodo: 'ETS' } };
  const settings = { loteHistoricoId: '4', tipoSerie: 'CONSUMO', produtoId: '2', horizonteMeses: 4 };
  assert.deepEqual(forecastPreset(simulation, group), { ...settings, metodo: 'ETS', parametros: {
    historicoMeses: 18, variante: 'AAN', recurso: 'SEM_RECURSO' } });
  group.recomendacao.metodo = 'MEDIA_MOVEL';
  assert.deepEqual(forecastPreset(simulation, group), { ...settings, metodo: 'MEDIA_MOVEL',
    parametros: { janela: 5, multiplosPassos: 'RECURSIVO' } });
  assert.equal(forecastPreset(simulation, { ...group, ultimoMesDisponivel: null }), null);
});

test('comparison distinguishes a tie, partial coverage and missing data, including zero errors', () => {
  const group = { produto: '<test>', unidade: 'un', horizonte: 1, ultimoMesDisponivel: '2025-01',
    recomendacao: { estado: 'EMPATE', metodo: null, minimoPares: 3 },
    metricas: { candidatos: 4, paresComparaveis: 3, coberturaPercentagem: '75.0000', maeEts: '0.0000', maeMediaMovel: '0.0000' } };
  const tie = modelDetail(group, true);
  assert.match(tie, /Empate/);
  assert.match(tie, /Cobertura parcial/);
  assert.doesNotMatch(tie, /NaN|Infinity|model-forecast|<test>/);
  assert.equal(forecastPreset({}, group), null);
  group.recomendacao.estado = 'INSUFICIENTE';
  group.metricas = { candidatos: 4, paresComparaveis: 0, semPrevisaoEts: 4, coberturaPercentagem: '0.0000' };
  const missing = modelDetail(group, true);
  assert.match(missing, /Dados insuficientes/);
  assert.match(missing, /pelo menos 3/);
  assert.doesNotMatch(missing, /model-forecast|model-fill/);
  group.recomendacao = { estado: 'RECOMENDADO', metodo: 'ETS', reducaoMaePercentagem: '100.0000' };
  group.metricas = { candidatos: 4, paresComparaveis: 4, coberturaPercentagem: '100.0000', maeEts: '0.0000', maeMediaMovel: '3.0000' };
  assert.match(modelDetail(group, true), /Prever com ETS/);
  assert.doesNotMatch(modelDetail(group, false), /model-forecast/);
});

test('notifications open the source record and escape user-provided file and scenario names', () => {
  for (const [tipo, route] of Object.entries({ APROVACAO: 'revisao', DEVOLUCAO: 'revisao', PLANO: 'plano', ANALISE: 'analise', IMPORTACAO: 'lote' })) {
    const item = { tipo, referencia: '42', detalhe: '<img src=x>', chave: `${tipo}-42`, ocorridoEm: '2026-12-16T13:00:00Z' };
    const html = noticeLink(item);
    assert.ok(html.includes(`href="#/${route}/42"`));
    assert.ok(html.includes(`data-unread="${tipo}-42"`));
    assert.ok(html.includes('&lt;img src=x&gt;'));
    assert.doesNotMatch(html, /<img/);
    assert.doesNotMatch(noticeLink({ ...item, lida: true }), /data-unread|Por ler/);
  }
  assert.match(inboxButton(), /aria-expanded="false" aria-controls="inbox-panel"/);
});

import { buildAlerts, alertCenter } from '../backend/src/main/resources/static/assets/alerts.mjs';

test('alertas separam rutura, excesso, erro e agravamento mesmo com MAE base zero', () => {
  const product = { produtoId:'1', produto:'A', unidade:'un', metricas:{
    candidatos:3, paresMae:3, paresMape:2, mapeAprovado:'20', maeBase:'0', maeAprovado:'5' } };
  const ops = { produtoId:'1', paresRutura:2, ruturaPercentagem:'3', paresStock:2, excessoStockMedio:'2' };
  const alerts = buildAlerts({}, [product], [ops]);
  assert.deepEqual(alerts.map(a=>a.kind), ['shortage','excess','error','loss']);
  assert.ok(alerts.every(a=>a.reason && a.action && a.produto === 'A'));
});

test('sem dados não há ganhos fictícios e a melhoria exige três meses e 10%', () => {
  const kinds = metrics => buildAlerts({}, [{ metricas:{ candidatos:3, paresMae:3, maeBase:'10', ...metrics } }]).map(a=>a.kind);
  assert.deepEqual(kinds({paresMae:0, maeAprovado:null}), ['coverage']);
  assert.deepEqual(kinds({paresMae:2, maeAprovado:'0'}), ['coverage']);
  assert.deepEqual(kinds({maeAprovado:'9'}), ['gain']);
  assert.deepEqual(kinds({maeAprovado:'9.01', paresMape:0, mapeAprovado:null}), []);
  assert.deepEqual(kinds({maeBase:null, maeAprovado:'8'}), []);
});

test('centro usa a última avaliação por plano e permite consultar o histórico', async () => {
  const calls = [];
  const api = { all: async path => {
    if (path === '/avaliacoes') return ['3','2','1'].map(id=>({id, planoId:id==='2'?'2':'1', periodoInicio:'2025-01', periodoFim:'2025-12'}));
    calls.push(path);
    return [];
  }};
  await alertCenter(api, undefined, '');
  assert.deepEqual(calls, ['/avaliacoes/3/precisao','/avaliacoes/2/precisao']);
  calls.length = 0;
  await alertCenter(api, '1', '');
  assert.deepEqual(calls, ['/avaliacoes/1/precisao']);
  assert.match(await alertCenter({all:async()=>[]}, undefined, ''), /Ainda não há avaliações/);
});

test('prioridade da rutura distingue episódios pontuais, frequentes e críticos', () => {
  const product = {produtoId:'1', metricas:{paresMae:1, candidatos:1}};
  for (const [rate, level] of [[null,undefined],['0',undefined],['4.99',2],['5',1],['10',0]]) {
    const [alert] = buildAlerts({}, [product], [{produtoId:'1', paresRutura:1, ruturaPercentagem:rate}]);
    assert.equal(alert?.level, level);
  }
});

import { simulate, simulator } from '../backend/src/main/resources/static/assets/simulator.mjs';

const simulationRows = ['2025-12','2026-01','2026-02'].map(periodo =>
  ({ periodo, quantidade:'100.0000', produto:'A', produtoId:'1', unidade:'un' }));

test('a simulação neutra mantém as quantidades aprovadas', () => {
  const result = simulate(simulationRows);
  assert.equal(result.planned, 300);
  assert.equal(result.total, result.planned);
  assert.equal(result.made, result.planned);
  assert.equal(result.shortage, 0);
  assert.equal(result.first, undefined);
});

test('procura, produção e reserva inicial determinam o primeiro mês em falta', () => {
  const result = simulate(simulationRows, { demand:20, production:-10, days:15 });
  assert.equal(result.opening, 50);
  assert.equal(result.total, 360);
  assert.equal(result.made, 270);
  assert.equal(result.first.period, '2026-01');
  assert.equal(result.shortage, 40);
  assert.equal(result.balance, 0);
});

test('a entrega atrasada passa de ano e não apaga ruturas anteriores', () => {
  const result = simulate(simulationRows, { period:'2025-12', delay:1 });
  assert.deepEqual(result.months.map(m=>m.received), [0,200,100]);
  assert.equal(result.shortage,100);
  assert.equal(result.balance,100);
  assert.equal(result.pending,0);
  const late = simulate(simulationRows, { period:'2026-02', delay:1 });
  assert.equal(late.pending,100);
  assert.equal(late.balance,0);
  assert.equal(late.shortage,100);
});

test('arredonda a quatro casas e permite suspender toda a produção', () => {
  const result = simulate([{periodo:'2025-01',quantidade:'0.0005'}],{demand:10,production:-100});
  assert.equal(result.total,0.0006);
  assert.equal(result.made,0);
  assert.equal(result.shortage,0.0006);
});

test('o simulador respeita permissões e trata a falta de planos', async () => {
  const api = {all:async path=>path === '/planos' ? [{id:'1'}] : simulationRows};
  assert.doesNotMatch((await simulator(api,'1',false,'')).html,/Guardar cenário/);
  assert.match((await simulator(api,'1',true,'')).html,/Guardar cenário/);
  assert.match(await simulator({all:async()=>[]},undefined,false,''),/Ainda não há planos/);
});

import { calendar, calendarDays, taskStatus } from '../backend/src/main/resources/static/assets/calendar.mjs';

test('calendário apresenta semanas completas de segunda a domingo, incluindo anos bissextos', () => {
  const leap = calendarDays('2024-02');
  assert.equal(leap[0], '2024-01-29');
  assert.ok(leap.includes('2024-02-29'));
  assert.equal(leap.at(-1), '2024-03-03');
  assert.equal(calendarDays('2026-03').length, 42);
  assert.equal(calendarDays('2026-12').at(-1), '2027-01-03');
});

test('prazos usam o dia de Lisboa e deixam de estar em atraso após a conclusão', () => {
  const today='2026-12-17';
  assert.equal(taskStatus({dia:today},today),'Hoje');
  assert.equal(taskStatus({dia:'2026-12-16'},today),'Em atraso');
  assert.equal(taskStatus({dia:'2026-12-18'},today),'Agendado');
  assert.equal(taskStatus({dia:'2026-12-16',concluido:true},today),'Concluído');
  for(const tipo of ['PRAZO','ATRASO']) {
    const link=noticeLink({tipo,referencia:'18',detalhe:'<Teste>',ocorridoEm:'2026-12-17T10:00:00Z'});
    assert.match(link,/href="#\/calendario\/18"/);
    assert.match(link,/&lt;Teste&gt;/);
  }
});

test('calendário abre o mês do lembrete e limita os controlos ao perfil', async () => {
  const calls=[];
  const api={get:async path=>{
    calls.push(path);
    if(path==='/stocks') return [];
    return {hoje:'2026-12-29',mes:'2026-12',tarefas:[{id:'4',dia:'2027-01-02'}],eventos:[]};
  }};
  const page = write=>calendar({api,writer:()=>write,internal:()=>write},'4',new URLSearchParams(),(a,b,c,d)=>d);
  assert.match((await page(true)).html,/Novo compromisso/);
  assert.deepEqual(calls,['/stocks','/agenda','/agenda?dia=2027-01-02']);
  assert.doesNotMatch((await page(false)).html,/Novo compromisso|Reunião/);
});

test('PDF export scopes monitoring to the selected months and uses the existing analysis', async () => {
  const paths = [];
  const api = new Api(async path => {
    paths.push(path);
    return new Response('pdf', { headers: {
      'Content-Type': 'application/pdf', 'Content-Disposition': 'attachment; filename="Atlas-avaliacao-4.pdf"'
    } });
  });
  api.saveFile = (_, filename) => filename;
  const file = await api.downloadPdf('avaliacoes', 4, { detail: true, product: 104, start: '2025-01', end: '2025-03' });
  assert.equal(file, 'Atlas-avaliacao-4.pdf');
  await api.downloadPdf('analise', 4, { detail: false });
  assert.deepEqual(paths, [
    '/api/v1/avaliacoes/4/relatorio.pdf?detalhe=true&analise=false&produtoId=104&inicio=2025-01&fim=2025-03',
    '/api/v1/avaliacoes/4/relatorio.pdf?detalhe=false&analise=true'
  ]);
  const invalid = new Api(async () => Response.json({}));
  await assert.rejects(invalid.downloadPdf('planos', 5, { detail: false }), /gerar o PDF/);
});

test('quality uses only validated history and carries the series and last month into forecasting', async () => {
  const { quality } = await import('../backend/src/main/resources/static/assets/quality.mjs');
  const ctx = { writer: () => true, api: {
    all: async () => [
      {id:'9',tipo:'HISTORICO',estado:'REJEITADO'},
      {id:'8',tipo:'REALIZADOS',estado:'VALIDADO'},
      {id:'7',tipo:'HISTORICO',estado:'VALIDADO',nomeFicheiro:'<histórico>.csv'}
    ],
    get: async path => {
      assert.equal(path, '/lotes/7/qualidade');
      return ['VENDAS','CONSUMO'].map(serie=>({serie, produtos:[{lacunas:[],atipicos:[],ets:true,mediaMovel:true}],
        evolucao:[{periodo:'2025-11',indice:100,cobertura:100}]}));
    }
  }};
  const heading = (_, title, subtitle, actions) => title+actions;
  const { createChartControls } = await import('../backend/src/main/resources/static/assets/chart-controls.mjs');
  const charts = createChartControls();
  const { html } = await quality(ctx, undefined, new URLSearchParams('serie=CONSUMO'), heading, charts);
  assert.match(html, /data-chart-view="0"/);
  assert.match(html, /data-history="7" data-series="CONSUMO" data-training="2025-11"/);
  assert.match(html, /&lt;histórico&gt;/);
  assert.doesNotMatch(html, /<span>101<\/span>/);
  ctx.writer = () => false;
  const readOnly = await quality(ctx, '7', new URLSearchParams(), heading, charts);
  assert.doesNotMatch(readOnly.html, /Gerar previsão|Corrigir lote/);
  assert.match(await quality(ctx, '9', new URLSearchParams(), heading, charts), /Histórico indisponível/);
});

test('capacity converts mixed units to hours and does not pool spare months or centers', async () => {
  const {capacity, example}=await import('../backend/src/main/resources/static/assets/capacity.mjs');
  const rows=[
    {produtoId:'1',periodo:'2025-01',unidade:'kg',quantidade:'120.0000'},
    {produtoId:'2',periodo:'2025-01',unidade:'un',quantidade:'30.0000'},
    {produtoId:'1',periodo:'2025-02',unidade:'kg',quantidade:'0.0000'}
  ];
  const setup=example(rows);
  setup.centros[0].horas['2025-01']=3;
  setup.produtos['2'].minutos=4;
  const [base]=capacity(rows,setup);
  assert.equal(base.months[0].required,4);
  assert.equal(base.shortage,1);
  assert.equal(base.over.length,1);
  assert.equal(base.months[1].balance,160);
  setup.centros.push({nome:'B',horas:{'2025-01':0,'2025-02':0}});
  setup.produtos['2'].centro=1;
  const [a,b]=capacity(rows,setup);
  assert.equal(a.shortage,0);
  assert.equal(b.shortage,2);
  assert.equal(b.months[0].usage,null);
  assert.equal(b.months[1].usage,0);
});
test('capacity preserves exact equality with small decimal quantities and fractional minutes', async () => {
  const {capacity,example}=await import('../backend/src/main/resources/static/assets/capacity.mjs');
  const rows=[{produtoId:'1',periodo:'2026-03',quantidade:'0.1200'}];
  const setup=example(rows);
  setup.produtos['1'].minutos=0.05;
  setup.centros[0].horas['2026-03']=0.0001;
  const [result]=capacity(rows,setup);
  assert.equal(result.months[0].balance,0);
  assert.equal(result.months[0].usage,100);
});

test('capacity comparison keeps shortages even when another centre has spare hours', async () => {
  const {workload,example}=await import('../backend/src/main/resources/static/assets/capacity.mjs');
  const rows=[{produtoId:'7',periodo:'2026-03',quantidade:'120'}];
  const setup=example(rows);
  setup.centros[0].horas['2026-03']=1;
  setup.centros.push({nome:'Outro',horas:{'2026-03':10}});
  assert.deepEqual(workload(rows,setup),[{period:'2026-03',available:11,required:2,shortage:1}]);
});

test('stock usa dias de calendário, reserva, saldo inicial e prazos entre anos', async()=>{
  const {projectStock}=await import('../backend/src/main/resources/static/assets/stocks.mjs');
  const rows=['2026-01','2026-02','2026-03'].map(periodo=>({periodo,unidade:'un',quantidade:'310'}));
  const p={inicio:'2026-01',saldo:100,prazo:10,reserva:5,cobertura:1};
  const [a,b]=projectStock(rows,p);
  assert.deepEqual([a.due,a.safety,a.point,a.order,a.shortage,a.balance,a.without],['2025-12-22',50,150,260,210,50,-210]);
  assert.equal(b.safety,56);
  assert.equal(b.order,316);
  const two=projectStock(rows,{...p,cobertura:2,reserva:0});
  assert.equal(two[0].order,520);
  assert.equal(two[1].order,0);
  assert.equal(two[2].order,310);
});

test('stock limita a projeção a doze meses, sem criar procura fora do plano',async()=>{
  const {projectStock}=await import('../backend/src/main/resources/static/assets/stocks.mjs');
  const rows=Array.from({length:15},(_,i)=>({periodo:new Date(Date.UTC(2025,i,1)).toISOString().slice(0,7),quantidade:'0.3',unidade:'kg'}));
  const result=projectStock(rows,{inicio:'2025-02',saldo:0.9,prazo:0,reserva:0,cobertura:1});
  assert.equal(result.length,12);
  assert.equal(result[0].excess,0.6);
  assert.equal(result[2].order,0);
  assert.equal(result[3].order,0.3);
});

test('as encomendas guardadas abrem o produto correto no calendário e nos alertas',async()=>{
  const {stockAlerts,stockEvents}=await import('../backend/src/main/resources/static/assets/stocks.mjs');
  const policy={inicio:'2026-03',saldo:0,prazo:10,reserva:0,cobertura:1};
  const api={get:async()=>[{planoId:'42',produtoId:'7',produto:'A&B',unidade:'un',periodo:policy.inicio,quantidade:'10',politica:policy}]};
  const [event]=await stockEvents(api);
  assert.equal(event.dia,'2026-02-19');
  assert.equal(event.id,'42?produto=7');
  assert.match(await stockAlerts(api),/href="#\/stocks\/42\?produto=7".*A&amp;B.*Risco de rutura/);
  policy.saldo=30;
  assert.deepEqual(await stockEvents(api),[]);
  assert.match(await stockAlerts(api),/Excesso de 20 un/);
});

test('orçamento distingue custo das vendas, despesas de reposição e horas extra', async()=>{
  const {forecastCosts}=await import('../backend/src/main/resources/static/assets/finance.mjs');
  const rows=[{produtoId:'7',produto:'A',periodo:'2026-03',quantidade:'31.0000',quantidadeBase:'20',unidade:'un'}];
  const budget={fixos:20,limite:null,encomenda:5,suplemento:3,produtos:{7:{preco:10,custo:4,armazenagem:0.5}}};
  const policies=new Map([['7',{inicio:'2026-03',saldo:0,prazo:10,reserva:2,cobertura:1}]]);
  const capacity={centros:[{nome:'A',horas:{'2026-03':30}}],produtos:{7:{centro:0,minutos:60}}};
  const result=forecastCosts(rows,budget,policies,capacity);
  assert.deepEqual(result.totals,{sales:31000,direct:12400,storage:100,orders:500,extra:300,fixed:2000,cost:15300,net:15700});
  assert.equal(result.covered,1);
  assert.equal(result.items[0].contribution,18000);
  assert.equal(forecastCosts(rows,budget,policies,capacity,{base:true}).totals.extra,0);
  assert.equal(forecastCosts(rows,budget,policies,capacity,{volume:-100}).totals.net,-2000);
  assert.equal(rows[0].quantidade,'31.0000');
});

test('finanças arredondam ao cêntimo por produto e não duplicam os custos fixos', async()=>{
  const {forecastCosts}=await import('../backend/src/main/resources/static/assets/finance.mjs');
  const lines=[1,2].map(produtoId=>({produtoId,periodo:'2026-01',quantidade:'1.0000',unidade:'kg'}));
  const price={preco:1.005,custo:0.005,armazenagem:0};
  const inputs={fixos:1,produtos:{1:price,2:price}};
  const r=forecastCosts(lines,inputs);
  assert.equal(r.totals.sales,202);
  assert.equal(r.totals.cost,102);
  assert.equal(r.totals.net,100);
  assert.equal(forecastCosts(lines,inputs,new Map(),null,{price:100,cost:100}).totals.net,300);
});

test('indicadores ponderam o erro por pares e o serviço por produto, sem somar unidades diferentes', async () => {
  const { observedMetrics } = await import('../backend/src/main/resources/static/assets/executive.mjs');
  const precision = [1,3].map((n,i) => ({produtoId:i,metricas:{paresMape:n,paresMae:n,candidatos:n,mapeBase:30,mapeAprovado:i?10:20}}));
  const service = [0,100,null].map((rate,i) => ({produtoId:i,paresServico:i+1,nivelServicoPercentagem:rate,
    paresRutura:1,ruturaPercentagem:i?0:15}));
  const result = observedMetrics({},precision,service);
  assert.equal(result.approved,12.5);
  assert.equal(result.base,30);
  assert.equal(result.service,50);
  assert.equal(result.critical,1);
  assert.equal(observedMetrics({},[],[]).approved,null);
  assert.equal(observedMetrics({},[],[]).service,null);
});

test('um consumidor consulta apenas a avaliação do plano escolhido', async () => {
  const { executivePanel } = await import('../backend/src/main/resources/static/assets/executive.mjs');
  const calls = [], plans = [{id:'4'},{id:'3'}];
  const api = {get:async path=>{ calls.push(path);return {items:[]}; }};
  const html = await executivePanel(api,plans,plans[1],false);
  assert.deepEqual(calls,['/avaliacoes?planoId=3&size=1']);
  assert.match(html,/data-value="3" aria-selected="true"/);
  assert.match(html,/Ainda não há uma avaliação/);
  assert.doesNotMatch(html,/financeiro|stocks|capacidade/);
});

test('a projeção usa os valores guardados e mantém os restantes indicadores se falhar o orçamento', async () => {
  const { executivePanel } = await import('../backend/src/main/resources/static/assets/executive.mjs');
  const plan={id:'2'}, rows=[{produtoId:5,produto:'NX<1',unidade:'un',periodo:'2025-01',quantidade:'120',quantidadeBase:'100'}];
  const data = {
    '/avaliacoes?planoId=2&size=1':{items:[]},
    '/financeiro/2':{parametros:{fixos:20,encomenda:0,suplemento:0,produtos:{5:{preco:5,custo:2,armazenagem:0}}}},
    '/capacidade/2':{configuracao:{centros:[{nome:'A',horas:{'2025-01':1}}],produtos:{5:{centro:0,minutos:1}}}},
    '/stocks/2':[{produtoId:5,politica:{inicio:'2025-01',saldo:0,prazo:7,reserva:0,cobertura:1}}]
  };
  const render = () => executivePanel({get:async path=>{if (!data[path]) throw Error(path);return data[path];}},[plan],plan,true,rows);
  const html = await render();
  assert.match(html,/340,00/);
  assert.match(html,/1 h/);
  assert.match(html,/NX&lt;1/);
  assert.match(html,/stocks\/2\?produto=5/);
  delete data['/financeiro/2'];
  const fallback = await render();
  assert.match(fallback,/Dados indisponíveis/);
  assert.match(fallback,/1 h/);
  assert.doesNotMatch(fallback,/340,00/);
});

test('planos sem configurações mostram ajustes mensais sem inventar valores financeiros', async () => {
  const { executivePanel } = await import('../backend/src/main/resources/static/assets/executive.mjs');
  const plan={id:'8'};
  const api={get:async path=>path.startsWith('/avaliacoes')?{items:[]}:path.startsWith('/stocks')?[]:{}};
  const rows=[10,20,30].map((quantidade,i)=>({produtoId:1,quantidade,quantidadeBase:20,periodo:'2025-0'+(i+1)}));
  const html=await executivePanel(api,[plan],plan,true,rows);
  assert.match(html,/Acima da base[^]*?<strong>1<\/strong>/);
  assert.match(html,/Abaixo da base[^]*?<strong>1<\/strong>/);
  assert.match(html,/financeiro\/8/);
  assert.doesNotMatch(html,/Resultado previsto|€/);
});

test('a Visão geral respeita a ligação direta, o favorito, a última escolha e a ordem de publicação', async () => {
  const { selectOverviewPlan } = await import('../backend/src/main/resources/static/assets/executive.mjs');
  const plans = [{id:'3'}, {id:'5'}, {id:'4'}];
  const prefs = {favorito:'5', ultimo:'4'};
  assert.equal(selectOverviewPlan(plans,'3',prefs).id,'3');
  assert.equal(selectOverviewPlan(plans,null,prefs).id,'5');
  assert.equal(selectOverviewPlan(plans,'99',{...prefs,favorito:'98'}).id,'4');
  assert.equal(selectOverviewPlan(plans,null,{ultimo:'40'}).id,'3');
  assert.equal(selectOverviewPlan([],null,prefs),undefined);
});

test('a ordem de trabalhos distingue indicadores observados de um plano ainda sem avaliação', async () => {
  const {agendaFor}=await import('../backend/src/main/resources/static/assets/meetings.mjs');
  const none=await agendaFor({get:async()=>({items:[]})},'7');
  assert.match(none,/Plano #7 ainda sem avaliação/);
  assert.doesNotMatch(none,/MAPE|%/);
  const api={
    get:async()=>({items:[{id:'4',periodoInicio:'2025-01',periodoFim:'2025-12',loteOperacionalId:'2'}]}),
    all:async path=>path.endsWith('precisao')?
      [{produtoId:'1',produto:'ABC',metricas:{paresMae:10,candidatos:10,paresMape:10,mapeBase:25,mapeAprovado:12}}]:
      [{produtoId:'1',paresServico:10,nivelServicoPercentagem:94,paresRutura:10,ruturaPercentagem:14}]
  };
  const agenda=await agendaFor(api,'5');
  for(const term of ['Avaliação #4','12%','-13 p.p.','94%','Alertas críticos: 1','ABC']) assert.ok(agenda.includes(term),agenda);
});

test('avisos das reuniões e prazos levam à reunião certa',()=>{
  for (const tipo of ['PRAZO','ATRASO','URGENTE','TAREFA','VENCIDA']) {
    const link=noticeLink({tipo,referencia:'18',reuniaoId:'7',detalhe:'<urgente>'});
    assert.match(link,/href="#\/calendario\?reuniao=7"/);
    assert.ok(link.includes('&lt;urgente&gt;'));
  }
});

test('a atividade agrupa por dia de Lisboa e protege o texto dos registos', async()=>{
  const {timeline}=await import('../backend/src/main/resources/static/assets/activity.mjs');
  const item={area:'Cenários',acao:'Quantidade ajustada',referencia:'18',autor:'<Nome>',detalhe:'<script>',anterior:'0',novo:'25'};
  const html=timeline([{...item,instante:'2026-07-02T00:01:00Z'},{...item,instante:'2026-07-01T23:59:00Z'}]);
  assert.equal(html.match(/<h3>/g).length,1);
  assert.match(html,/&lt;Nome&gt;/);
  assert.match(html,/&lt;script&gt;/);
  assert.match(html,/href="#\/revisao\/18"/);
  assert.match(html,/<dd>0<\/dd>/);
});

import { progress } from '../backend/src/main/resources/static/assets/cycles.mjs';
test('o ciclo ordena prazos e exclui etapas concluídas dos atrasos',()=>{
  const etapas=[{prazo:'2027-01-03'},{prazo:'2027-01-01',feita:true},{prazo:'2027-01-02'}];
  assert.deepEqual(progress({etapas,hoje:'2027-01-03'}),{done:1,total:3,percent:33,overdue:1,next:etapas[2]});
});

import { subset } from '../backend/src/main/resources/static/assets/segmentation.mjs';
test('ABC/XYZ cruza prioridades, classes parciais e pesquisa sem acentos',()=>{
  const rows=[{codigo:'1',nome:'Água',abc:'A',xyz:'Y'},{codigo:'2',nome:'Sal',abc:'B',xyz:'Z'},
    {codigo:'3',nome:'Chá',abc:null,xyz:'Z'}];
  assert.deepEqual(subset(rows,'priority'),rows.slice(0,2));
  assert.deepEqual(subset(rows,'missing'),rows.slice(2));
  assert.deepEqual(subset(rows,'AY','agua'),[rows[0]]);
  assert.deepEqual(subset(rows,'Z'),rows.slice(1));
});

test('uma ligação explícita tem prioridade sobre o plano ativo e o favorito',async()=>{
  const {workingPlan,planLabel}=await import('../backend/src/main/resources/static/assets/planning-context.mjs');
  const plans=[{id:'3'},{id:'4'},{id:'5',periodoInicio:'2025-01',periodoFim:'2025-12'}];
  let warning, preferences=0;
  const ctx={state:{activePlan:'5'},api:{get:async()=>{preferences++;return {favorito:'4'};}},planUnavailable:p=>{warning=p.id;}};
  assert.equal((await workingPlan(ctx,plans,'3')).id,'3');
  assert.equal(planLabel(await workingPlan(ctx,plans)),'Plano #5 · jan a dez 2025');
  assert.equal(preferences,0);
  ctx.state.activePlan='999';
  assert.equal((await workingPlan(ctx,plans)).id,'4');
  assert.equal(warning,'4');
  await assert.rejects(workingPlan(ctx,plans,'123'),/não está disponível/);
  assert.equal(await workingPlan(ctx,[]),undefined);
});

test('o resumo de alertas distingue melhorias e trata o singular',async()=>{
  const {occurrenceCount}=await import('../backend/src/main/resources/static/assets/alerts.mjs');
  assert.equal(occurrenceCount([]),'0 alertas');
  assert.equal(occurrenceCount([{level:3}]),'1 melhoria');
  assert.equal(occurrenceCount([{level:0},{level:3}]),'1 alerta e 1 melhoria');
  assert.equal(occurrenceCount([{level:1},{level:2},{level:3},{level:3}]),'2 alertas e 2 melhorias');
});

function emptyViews({writer=true, lots=[], plans=0, tableFilters={}} = {}) {
  const calls=[];
  const api={get:async path=>{
    calls.push(path);
    const url=new URL(path,'http://localhost');
    const page=Number(url.searchParams.get('page'));
    const items=url.pathname==='/lotes' ? lots[page] || [] : [];
    return {page,items,totalPages:url.pathname==='/lotes'?lots.length:0,
      totalElements:url.pathname==='/planos'?plans:items.length};
  }};
  return {calls,views:createViews({api,state:{pages:{},tableFilters},writer:()=>writer,approver:()=>false})};
}

test('só um histórico validado permite iniciar a primeira previsão ou comparação',async()=>{
  const rejected={tipo:'HISTORICO',estado:'REJEITADO'};
  const missing=emptyViews({lots:[[rejected]]});
  assert.match(await missing.views.previsoes(),/Falta o histórico/);
  assert.match(await missing.views.backtests(),/Importar dados/);
  const ready=emptyViews({lots:[[rejected],[{tipo:'HISTORICO',estado:'VALIDADO'}]]});
  assert.match(await ready.views.previsoes(),/data-kind="forecast"/);
  assert.match(await ready.views.backtests(),/data-kind="backtest"/);
});

test('a primeira avaliação distingue a falta de plano da falta de procura realizada',async()=>{
  const start=emptyViews();
  assert.match(await start.views.monitorizacao(),/Ver cenários/);
  assert.equal(start.calls.length,2);
  assert.match(await emptyViews({plans:1}).views.monitorizacao(),/Faltam dados da procura real/);
  const ready=emptyViews({plans:1,lots:[[{tipo:'REALIZADOS',estado:'VALIDADO'}]]});
  assert.match(await ready.views.monitorizacao(),/data-kind="assessment"/);
});

test('os perfis de consulta não recebem ações de escrita nem pedidos de dados adicionais',async()=>{
  const {views,calls}=emptyViews({writer:false});
  for(const view of [views.previsoes,views.monitorizacao,views.importacoes,views.planos]){
    assert.doesNotMatch(await view(),/data-kind=|Importar dados|Ver cenários/);
  }
  assert.equal(calls.length,4);
});

test('uma pesquisa sem resultados mantém os filtros e dispensa a paginação',async()=>{
  const {views,calls}=emptyViews({tableFilters:{forecasts:{busca:'NX-404'}}});
  const html=await views.previsoes();
  assert.match(html,/Nenhum resultado para estes filtros/);
  assert.match(html,/clear-table-search/);
  assert.doesNotMatch(html,/Falta o histórico|class="pagination"/);
  assert.equal(calls.length,1);
});

test('o cartão estratégico separa os prazos do ciclo da seleção dos indicadores',async()=>{
  const {cycleSummary}=await import('../backend/src/main/resources/static/assets/cycles.mjs');
  const board={hoje:'2026-12-30',ciclo:{id:7,mes:'2026-12',planoId:12},etapas:[
    {ordem:4,titulo:'Stocks',prazo:'2026-12-17',feita:true},
    {ordem:3,titulo:'Capacidade',prazo:'2026-12-13',feita:false},
    {ordem:6,titulo:'Reunião',prazo:'2026-12-31',feita:false}
  ]};
  const html=cycleSummary(board,true);
  assert.match(html,/1 etapa <em>em atraso/);
  assert.match(html,/href="#\/capacidade\/12"/);
  assert.doesNotMatch(html,/Stocks|Reunião/);
  assert.match(html,/href="#\/ciclos\/7"/);
  board.etapas[1].feita=true;
  assert.match(cycleSummary(board,true),/Reunião .*31\/12\/2026/);
  board.etapas[2].feita=true;
  assert.match(cycleSummary(board,true),/Pronto a <em>encerrar/);
  board.ciclo.encerradoEm=board.hoje;
  assert.match(cycleSummary(board,true),/Ciclo <em>encerrado/);
  assert.equal(cycleSummary({},true),'');
});

test('a visão estratégica mantém o período da avaliação, o alerta e a projeção do plano',async()=>{
  const {executivePanel}=await import('../backend/src/main/resources/static/assets/executive.mjs');
  const plan={id:3,periodoInicio:'2025-01',periodoFim:'2025-12'};
  const api={
    get:async path=>path.startsWith('/avaliacoes')?{items:[{id:7,loteOperacionalId:8,periodoInicio:'2025-01',periodoFim:'2025-06'}]}:path.startsWith('/stocks')?[]:{},
    all:async path=>path.endsWith('/precisao')?[{produtoId:8,produto:'NX<1'}]:[{produtoId:8,paresRutura:2,ruturaPercentagem:14}]
  };
  const rows=[{produtoId:8,periodo:'2025-01',quantidade:5,quantidadeBase:3}];
  const html=await executivePanel(api,[plan],plan,true,rows,3,{strategic:true});
  assert.match(html,/assessment-period">Última avaliação #7/);
  assert.match(html,/href="#\/alertas\/7\?nivel=0"/);
  assert.match(html,/1 alerta crítico/);
  assert.match(html,/Rutura de stock · NX&lt;1/);
  assert.match(html,/Mais indicadores[^]*Acima da base[^]*financeiro\/3/);
  assert.match(html,/Sem pares comparáveis/);
  assert.match(html,/Sem dados de serviço/);
});

test('horas extra somam défices antes de arredondar meio cêntimo por mês',async()=>{
  const {forecastCosts}=await import('../backend/src/main/resources/static/assets/finance.mjs');
  const rows=[1,2].map(produtoId=>({produtoId,periodo:'2026-03',quantidade:'1.0000'}));
  const setup={centros:rows.map(()=>({horas:{'2026-03':0}})),
    produtos:{1:{centro:0,minutos:15},2:{centro:1,minutos:15}}};
  const rate={preco:1,custo:1};
  const budget={fixos:0,suplemento:2.01,produtos:{1:rate,2:rate}};
  assert.equal(forecastCosts(rows,budget,new Map(),setup).totals.extra,101);
});

test('a visão geral prefere procura positiva com ajuste e respeita a escolha manual', async () => {
  const { overviewProduct, createChartControls } = await import('../backend/src/main/resources/static/assets/chart-controls.mjs');
  const line = (produtoId, quantidadeBase, quantidade) => ({ produtoId, quantidadeBase, quantidade, periodo:'2026-12' });
  const rows = [line('1','0','0'), line('2','12.00','12'), line('3',0,8), line('4','9','11')];
  assert.equal(overviewProduct([]), undefined);
  assert.equal(overviewProduct(rows.slice(0,1)), '1');
  assert.equal(overviewProduct(rows.slice(0,2)), '2');
  assert.equal(overviewProduct(rows.slice(0,3)), '3');
  assert.equal(overviewProduct(rows), '4');
  assert.equal(overviewProduct([line('1',0),line('2',5)]), '2');
  assert.equal(overviewProduct([line('1',5),line('2',6,6),line('2',6,7)]), '2');
  const chart = createChartControls({}, new URLSearchParams('produto=1'));
  const html = chart.render('overview/planos/36', rows, view=>view.product, { defaultProduct: overviewProduct(rows) });
  assert.match(html, /value="1" selected/);
});
