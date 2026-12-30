import { esc, icon, month, monthRange, summaryNumber as num, summaryPercent as pct } from './ui.mjs';
import { forecastCosts } from './finance.mjs';
import { workload } from './capacity.mjs';
import { projectStock } from './stocks.mjs';
import { buildAlerts } from './alerts.mjs';

const euros = new Intl.NumberFormat('pt-PT', { style: 'currency', currency: 'EUR' });
const money = cents => euros.format(cents / 100);
const count = (n, one, many) => n + ' ' + (n === 1 ? one : many);
const link = (path, title) => `<a href="#/${esc(path)}">${esc(title)} ${icon('arrow',15)}</a>`;
const metric = (key, path, title, value, note, warning = false) =>
  `<a href="#/${esc(path)}" data-indicator="${key}" class="exec-metric${warning ? ' exec-warning' : ''}">
    <span>${esc(title)} ${icon('arrow',14)}</span><strong${value == null ? ' class="exec-empty"' : ''}>${esc(value ?? 'Sem dados')}</strong>
    <small>${esc(note)}</small></a>`;

// Keep the plan and the last assessment separate: their time windows may differ.
export function observedMetrics(assessment, precision, operations, alerts = buildAlerts(assessment, precision, operations)) {
  let pairs = 0, base = 0, approved = 0;
  for (const {metricas: m} of precision) {
    if (!m?.paresMape || m.mapeBase == null || m.mapeAprovado == null) continue;
    pairs += m.paresMape;
    base += m.paresMape * Number(m.mapeBase);
    approved += m.paresMape * Number(m.mapeAprovado);
  }
  // Average service rates per product so litres and units are never added together.
  const rates = operations.filter(o => o.paresServico && o.nivelServicoPercentagem != null);
  const service = rates.reduce((sum,o) => sum + Number(o.nivelServicoPercentagem), 0);
  return { pairs, base: pairs ? base/pairs : null, approved: pairs ? approved/pairs : null,
    service: rates.length ? service/rates.length : null, products: rates.length,
    critical: alerts.filter(a => a.level === 0).length, warnings: alerts.filter(a => a.level === 1).length };
}

function alertStrip(path, metrics, first, available) {
  const {critical,warnings}=metrics;
  const title=!available?'Sem produtos avaliados':critical?count(critical,'alerta crítico','alertas críticos'):'Sem alertas críticos';
  const detail=critical && first?.produto ? 'Rutura de stock · '+first.produto : warnings?count(warnings,'aviso','avisos'):'';
  return `<a class="exec-metric alert-strip${critical?' urgent':''}" data-indicator="critical" href="#/${esc(path)}${critical?'?nivel=0':''}">
    <span class="visually-hidden">Alertas críticos</span>${icon(critical?'warning':'info',19)}
    <b>${title}</b>${detail?`<span>${esc(detail)}</span>`:''}
    <b>${critical===1?'Ver alerta':'Ver alertas'} ${icon('arrow',17)}</b></a>`;
}

async function observed(api, plan, strategic) {
  const id=plan.id;
  const {items:[a]} = await api.get('/avaliacoes?planoId=' + id + '&size=1');
  if (!a) return {html: notice('Ainda não há uma avaliação deste plano.', 'monitorizacao', 'Abrir monitorização')};
  const source = '/avaliacoes/' + a.id;
  const [precision, operations] = await Promise.all([api.all(source + '/precisao'),
    a.loteOperacionalId ? api.all(source + '/operacao') : []]);
  const items = buildAlerts(a,precision,operations);
  const m = observedMetrics(a, precision, operations,items);
  const detail = 'avaliacao/' + a.id, alerts = 'alertas/' + a.id;
  if (strategic) {
    const samePeriod=a.periodoInicio===plan.periodoInicio && a.periodoFim===plan.periodoFim;
    const caption=`Última avaliação #${esc(a.id)} · ${esc(monthRange(a.periodoInicio,a.periodoFim))}`;
    const first=items.find(item=>item.level===0);
    return {
      html:`<div><h3 class="${samePeriod?'visually-hidden':'assessment-period'}">${caption}</h3><div class="exec-grid">`+
        metric('error',detail,'Erro do plano (MAPE)',m.pairs?pct(m.approved):null,
          m.pairs?'Base de '+pct(m.base)+'\n'+count(m.pairs,'par válido','pares válidos'):'Sem pares comparáveis',m.approved>m.base)+
        metric('service',detail,'Serviço médio',m.products?pct(m.service):null,
          m.products?count(m.products,'produto\navaliado','produtos\navaliados'):'Sem dados de serviço')+
        '</div></div>'+alertStrip(alerts,m,first,precision.length),
      context:`<footer>${link(detail,'Última avaliação #'+a.id)} ${link(alerts,'Todos os alertas · '+count(m.warnings,'aviso','avisos'))}</footer>`
    };
  }
  return { critical: m.critical, alerts, html:
    `<h3>Última avaliação #${esc(a.id)} <span>${esc(monthRange(a.periodoInicio,a.periodoFim))}</span></h3>
    <div class="exec-grid">` +
    metric('error', detail, 'Erro do plano (MAPE)', m.pairs ? pct(m.approved) : null,
      m.pairs ? 'Base ' + pct(m.base) + ' · ' + count(m.pairs,'par','pares') : 'Sem pares comparáveis', m.approved > m.base) +
    metric('service', detail, 'Serviço médio', m.products ? pct(m.service) : null,
      m.products ? count(m.products,'produto','produtos') : 'Sem dados de serviço') +
    metric('critical', alerts, 'Alertas críticos', precision.length ? m.critical : null,
      !precision.length ? 'Sem produtos avaliados' : 'Atenção · ' + m.warnings, m.critical > 0) + '</div>' };
}

const notice = (text, path, action) => `<div class="exec-notice"><p>${esc(text)}</p>${link(path,action)}</div>`;

function projected(id, rows, snapshots) {
  const groups = new Map(), periods = [...new Set(rows.map(r => r.periodo))].sort();
  for (const row of rows) {
    const key = String(row.produtoId);
    if (!groups.has(key)) groups.set(key,[]);
    groups.get(key).push(row);
  }
  const [finance, capacity, stocks] = snapshots;
  const budget = finance.value?.parametros, setup = capacity.value?.configuracao;
  const policies = new Map((stocks.value || []).map(s => [String(s.produtoId),s.politica]));
  const risks = [];
  let covered = 0;
  for (const [key,lines] of groups) {
    if (!policies.has(key)) continue;
    const months = projectStock(lines,policies.get(key));
    if (months.length) covered++;
    const risk = months.find(m => m.shortage > 0);
    if (risk) risks.push({...risk,key,product:lines[0].produto});
  }
  risks.sort((a,b) => a.due.localeCompare(b.due));
  const loads = setup ? workload(rows,setup) : [];
  const overload = loads.filter(m => m.shortage > 0);
  const hours = overload.reduce((sum,m) => sum + m.shortage,0);
  let costs;
  if (budget && capacity.status === 'fulfilled' && stocks.status === 'fulfilled') {
    try { costs = forecastCosts(rows,budget,policies,setup); }
    catch (error) { if (!(error instanceof RangeError)) throw error; }
  }
  const totals = costs?.totals;
  const partial = costs && (!setup || costs.covered < rows.length);
  const over = costs?.months.filter(m => budget.limite != null && m.cost > Math.round(budget.limite*100)) || [];
  const failure = 'Dados indisponíveis';
  const fin = 'financeiro/'+id, cap = 'capacidade/'+id, stock = 'stocks/'+id;
  let priority;
  if (risks.length) {
    const first = risks[0];
    priority = [first.product + ' · Risco de rutura em ' + month(first.period) + '. Encomenda até ' +
      first.due.split('-').reverse().join('/') + '.',stock+'?produto='+first.key,'Ver reposição'];
  } else if (overload.length) priority = ['Faltam ' + num(overload[0].shortage) + ' h em ' + month(overload[0].period) + '.',cap,'Rever capacidade'];
  else if (over.length) priority = ['O custo previsto excede o limite em ' + count(over.length,'mês','meses') + '.',fin,'Rever orçamento'];
  else if (totals?.net < 0) priority = ['Os custos previstos superam as vendas.',fin,'Rever orçamento'];
  if (!budget && !setup && !covered && snapshots.every(s => s.status === 'fulfilled')) {
    const plan = 'plano/'+id;
    const higher = rows.filter(r => Number(r.quantidade) > Number(r.quantidadeBase)).length;
    const lower = rows.filter(r => Number(r.quantidade) < Number(r.quantidadeBase)).length;
    return {
      html: `<h3>Plano aprovado <span>${esc(monthRange(periods[0],periods.at(-1)))}</span></h3><div class="exec-grid">` +
        metric('products', plan, 'Produtos', groups.size, count(periods.length,'mês','meses')) +
        metric('above', plan, 'Acima da base', higher, 'Quantidades mensais') +
        metric('below', plan, 'Abaixo da base', lower, 'Quantidades mensais') + '</div>',
      setupLinks: [link(fin,'Orçamento'), link(cap,'Capacidade'), link(stock,'Stocks')].join(' ')
    };
  }
  const html = `<h3>Projeção do plano <span>${esc(monthRange(periods[0],periods.at(-1)))}</span></h3><div class="exec-grid">` +
    metric('income', fin, 'Resultado previsto', totals ? money(totals.net) : null,
      totals ? (partial ? 'Custos parciais · ' : '') + (totals.sales ? 'Margem ' + pct(100*totals.net/totals.sales) : 'Sem vendas')
        : finance.status === 'rejected' || budget ? failure : 'Sem orçamento guardado', totals?.net < 0) +
    metric('hours', cap, 'Horas em falta', setup ? num(hours)+' h' : null,
      setup ? overload.length ? count(overload.length,'mês com défice','meses com défice') : 'Sem sobrecarga' : capacity.status === 'rejected' ? failure : 'Sem capacidade guardada', hours > 0) +
    metric('risk', stock, 'Risco de rutura', covered ? count(risks.length,'produto','produtos') : null,
      stocks.status === 'rejected' ? failure : covered ? 'Sem reposição · ' + covered + '/' + groups.size : 'Sem stocks configurados', risks.length > 0) + '</div>';
  const adjustments = rows.filter(r => Number(r.quantidade) !== Number(r.quantidadeBase)).length;
  const scope = count(groups.size,'produto','produtos') + ' · ' + adjustments + ' de ' + rows.length + ' quantidades ajustadas';
  return {html,priority,totals,scope};
}

export { selectOverviewPlan } from './planning-context.mjs';

function planPicker(plans, plan, favorite) {
  const active = String(plan.id) === String(favorite);
  const title = active ? 'Remover dos favoritos' : 'Definir como plano favorito';
  const star = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" aria-hidden="true">
        <path d="M12 2 15 8.5 22 9.3 16.8 14.3 18.2 21.5 12 18 5.8 21.5 7.2 14.3 2 9.3 9 8.5Z"/>
      </svg>`;
  const caption = p => `<span>Plano #${esc(p.id)}</span>${p.periodoInicio && p.periodoFim
    ? `<span class="plan-period">${esc(monthRange(p.periodoInicio,p.periodoFim))}</span>` : ''}`;
  const options = plans.map((p,i) => `
    <div role="option" id="overview-plan-${i}" data-value="${esc(p.id)}" aria-selected="${p === plan}">
      ${caption(p)}
      <span class="plan-star" role="img" aria-label="Favorito" ${String(p.id) === String(favorite) ? '' : 'hidden'}>${star}</span>
      <svg class="plan-check" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 4 4 10-10"/></svg>
    </div>`).join('');
  return `<div class="exec-picker">
    <button type="button" class="plan-picker" role="combobox" name="overviewPlan" value="${esc(plan.id)}"
      aria-label="Plano dos indicadores" aria-expanded="false" aria-controls="overview-plans">
      ${caption(plan)}${icon('chevron',17)}
    </button>
    <div id="overview-plans" class="picker-options plan-options" popover="auto" role="listbox" aria-label="Planos publicados">${options}</div>
    <button type="button" data-action="favorite-plan" data-id="${esc(plan.id)}" aria-pressed="${active}" aria-label="${title}" title="${title}">
      ${star}
    </button>
  </div>`;
}

export async function executivePanel(api, plans, plan, internal, lines, favorite, {strategic=false}={}) {
  if (!plan) return '';
  const id = plan.id;
  const measured = observed(api,plan,strategic).catch(() => ({html:notice('Não foi possível consultar a avaliação.', 'monitorizacao','Abrir monitorização')}));
  const projection = internal ? Promise.all([
    lines ?? api.all('/planos/'+id+'/linhas'),
    Promise.allSettled(['financeiro','capacidade','stocks'].map(key => api.get('/'+key+'/'+id)))
  ]).then(([rows,snapshots]) => projected(id,rows,snapshots))
    .catch(() => ({html:notice('Não foi possível calcular a projeção.', 'plano/'+id,'Ver plano')})) : null;
  const [actual, future] = await Promise.all([measured,projection]);
  const picker = planPicker(plans,plan,favorite);
  const priority = future?.priority ?? (actual.critical ? ['Há alertas críticos na última avaliação.',actual.alerts,'Consultar alertas'] : null);
  const totals=future?.totals ? `<span>Vendas previstas <b>${money(future.totals.sales)}</b> · Custos <b>${money(future.totals.cost)}</b></span>` : future?.setupLinks ? '<span>Por configurar · ' + future.setupLinks + '</span>' : esc(future?.scope ?? '');
  if (strategic && future) {
    const more=`<div>${future.html}</div>${totals?'<footer>'+totals+'</footer>':''}${actual.context || ''}`;
    return `<section class="executive strategic-metrics" aria-label="Indicadores executivos">
      <header><h2 class="visually-hidden">Indicadores executivos</h2>${picker}${link('plano/'+id,'Ver plano')}</header>
      ${actual.html}
      ${priority?`<p class="plan-risk">${esc(priority[0])} ${link(priority[1],priority[2])}</p>`:''}
      ${actual.context?`<details class="plan-breakdown"><summary>Mais indicadores</summary>${more}</details>`:more}
    </section>`;
  }
  return `<section class="executive" aria-label="Indicadores executivos">
    <header><h2>Indicadores executivos</h2>${picker}${link('plano/'+id,'Ver plano')}</header>
    <div class="exec-body">${future ? '<div>'+future.html+'</div>' : ''}<div>${actual.html}</div></div>
    ${priority || future?.scope || future?.setupLinks ? `<footer>${priority ? `<span>${esc(priority[0])} ${link(priority[1],priority[2])}</span>` : ''}
      ${totals}</footer>` : ''}
  </section>`;
}
