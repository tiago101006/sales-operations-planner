import { buildAlerts } from './alerts.mjs';
import { monthChart } from './monthly-chart.mjs';
import { createChartControls } from './chart-controls.mjs';
import { periodMetrics } from './period-metrics.mjs';
import { pdfButton, termHelp, summaryNumber, summaryPercent, esc, quantity as q, month, monthName, monthRange, button, icon, empty } from './ui.mjs';

const formatPct = n => new Intl.NumberFormat('pt-PT', { maximumFractionDigits: 2 }).format(n) + '%';
const fixed = n => q(n?.toFixed(4));
const signed = n => (n > 0 ? '+' : '') + fixed(n);
const known = n => n !== null && n !== undefined && n !== '' && Number.isFinite(Number(n));

export function conclusion(m) {
  if (!Number(m?.paresMae) || !known(m.maeBase) || !known(m.maeAprovado))
    return 'Ainda não há dados para comparar a precisão.';
  const base = Number(m.maeBase), delta = base - Number(m.maeAprovado);
  if (!delta) return 'O erro médio absoluto <em>manteve-se.</em>';
  if (!base) return `O erro médio absoluto passou de zero para <em>${summaryNumber(m.maeAprovado)}.</em>`;
  const rate = 100 * Math.abs(delta) / base;
  const amount = rate < .005 ? 'menos de 0,01%' : formatPct(rate);
  return `O ajuste ${delta > 0 ? 'reduziu' : 'aumentou'} o erro médio absoluto em <em>${amount}.</em>`;
}

function precisionRow(name, base, approved, fmt, unit = null) {
  const max = Math.max(Number(base), Number(approved));
  const cell = v => {
    const ratio = known(base) && known(approved) && max > 0 ? Math.round(1000 * Number(v) / max) : 0;
    return `<td>${fmt(v)}<svg height="3" viewBox="0 0 1000 3" preserveAspectRatio="none" aria-hidden="true"><rect x="${1000-ratio}" width="${ratio}" height="3" fill="currentColor"/></svg></td>`;
  };
  return `<tr class="metric"><th scope="row">${name}<span class="visually-hidden"> base / aprovado</span>${unit ? ` <small>(${esc(unit)})</small>` : ''}${termHelp(name)}</th>${cell(base)}${cell(approved)}</tr>`;
}

function resultsHeader(a, id, groups, selected, m, range, alertCount) {
  const options = groups.map(g => `<option value="${esc(g.produtoId)}" ${selected === g ? 'selected' : ''}>${esc(g.produto)} · ${esc(g.unidade)}</option>`).join('');
  const coverage = m && known(m.coberturaPercentagem) ? formatPct(Number(m.coberturaPercentagem)) : 'Indisponível';
  return `<header class="result-ribbon">
    <div><div class="result-scope" id="assessment-scope">${selected ? esc(selected.produto)+' · ' : ''}${esc(range)}</div>
      <h1 aria-live="polite" aria-describedby="assessment-scope">${conclusion(m)}</h1>
      <div class="result-controls">
        <a data-chart-detail="planLines" href="#/plano/${esc(a.planoId)}">Plano #${esc(a.planoId)}</a>
        <a href="#/monitorizacao" title="Voltar à monitorização">Avaliação #${esc(id)}</a>
        <a href="#/alertas/${esc(id)}" title="Todos os produtos da avaliação">Alertas · ${alertCount}</a>
        ${options ? `<label>${icon('box',17)}<select name="monitorProduct" aria-label="Produto / unidade">${options}</select></label>` : ''}
      </div>
    </div>
    ${m ? `<div class="precision">
      <table><thead><tr><th>Precisão</th><th>Base</th><th>Aprovado</th></tr></thead>
      <tbody>${precisionRow('MAE', m.maeBase, m.maeAprovado, summaryNumber, selected.unidade)}
      ${precisionRow('MAPE', m.mapeBase, m.mapeAprovado, summaryPercent)}</tbody></table>
      <div class="coverage metric">${icon('check',17)} <span>Cobertura<span class="visually-hidden"> da precisão</span></span>
        <b>${coverage} · ${esc(m.paresMae)}/${esc(m.candidatos)} meses</b>
      </div>
    </div>` : ''}
  </header>`;
}

export function monthGain(point) {
  const { quantidadeBase: base, quantidadeAprovada: approved, quantidadeRealizada: actual } = point;
  if (!point.elegivelPrecisao || ![base, approved, actual].every(known)) return null;
  return Math.round((Math.abs(base - actual) - Math.abs(approved - actual)) * 10000) / 10000;
}

function gainCell(gain) {
  const tone = gain > 0 ? 'gain' : gain < 0 ? 'loss' : 'neutral';
  return `<td class="${tone}">${signed(gain)}</td>`;
}

function monthly(points, m) {
  if (!points.length) return empty('Sem meses disponíveis');
  const comparable = points.filter(p => monthGain(p) != null);
  const mean = name => comparable.length ? fixed(comparable.reduce((s,p) => s + Number(p[name]), 0) / comparable.length) : 'Indisponível';
  const gain = m?.ganhoAjuste;
  const rows = points.map((p, i) => {
    const name = monthName(p.periodo);
    return `<tr data-result-month="${i}" class="${i === 0 ? 'selected' : ''}">
      <th scope="row"><button type="button" aria-pressed="${i === 0}" aria-label="${esc(name)} ${p.periodo.slice(0,4)}">${name}</button></th>
      <td>${q(p.quantidadeBase)}</td><td>${q(p.quantidadeAprovada)}</td><td>${q(p.quantidadeRealizada)}</td>
      ${gainCell(monthGain(p))}
    </tr>`;
  }).join('');
  return `<div class="monthly-scroll"><table class="monthly">
    <thead><tr><th>Mês</th><th>Base</th><th>Aprovado</th><th>Realizado</th><th>Ganho</th></tr></thead><tbody>${rows}</tbody>
    ${comparable.length ? `<tfoot><tr><th>${comparable.length === points.length ? 'Média' : 'Média elegível'}</th>
      <td>${mean('quantidadeBase')}</td><td>${mean('quantidadeAprovada')}</td><td>${mean('quantidadeRealizada')}</td>${gainCell(known(gain) ? Number(gain) : null)}</tr></tfoot>` : ''}
  </table></div>`;
}

export function resultSummary(a, id, groups, initial, rows, operations, charts = createChartControls(), context = () => '', horizon = () => '') {
  const ai = '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><path d="M10 3q1 8 9 9-8 1-9 9-1-8-9-9 8-1 9-9ZM19 1v6m-3-3h6m-2 13v4m-2-2h4"/></svg>';
  const statistic = (selected, name, value, units = false) => `<div><dt>${name}</dt><dd>${value}${units && value !== 'Indisponível' ? ` <small>${esc(selected?.unidade)}</small>` : ''}</dd></div>`;
  const alertCount = buildAlerts(a, groups, Array.isArray(operations) ? operations : operations ? [operations] : []).filter(item => item.level !== 3).length;
  const fullRange = monthRange(a.periodoInicio, a.periodoFim);
  return charts.render('assessment-' + id, rows, ({ first, points, control, count, size }) => {
    const selected = groups.find(g => String(g.produtoId) === String(first?.produtoId)) || initial;
    const operation = Array.isArray(operations) ? operations.find(o => o.produtoId === selected?.produtoId) : operations;
    const full = selected?.metricas;
    const partial = size < count;
    const { metrics: m, operation: op } = partial ? periodMetrics(points) : { metrics: full, operation };
    const range = partial ? monthRange(points[0].periodo, points.at(-1).periodo) : fullRange;
    return `${resultsHeader(a, id, groups, selected, m, range, alertCount)}
      ${!Number(m?.paresMae) ? '<div class="info warn">Não há meses comparáveis. Consulta os motivos em «Detalhe e cobertura».</div>' : ''}
      ${count > 3 ? `<div class="result-period">${control}${partial && full ? `<p class="full-period"><strong>Avaliação completa · ${esc(fullRange)}</strong> · ${esc(full.paresMae)}/${esc(full.candidatos)} meses elegíveis. ${conclusion(full)}</p>` : ''}</div>` : ''}
      <div class="result-pair">
        <section class="result-plot">${monthChart(points, selected?.unidade)}</section>
        <section class="month-detail">
          <div class="month-title"><h2>Detalhe mensal <small>em ${selected?.unidade === 'un' ? 'unidades' : esc(selected?.unidade)}</small></h2>
            <div class="actions">${pdfButton('avaliacoes', id, points.length ? `data-product="${esc(selected.produtoId)}" data-code="${esc(selected.produto)}" data-start="${esc(points[0].periodo)}" data-end="${esc(points.at(-1).periodo)}"` : '')}
            ${button(ai + 'Análise Inteligente', 'intelligent-analysis', `data-id="${esc(id)}"`, 'primary')}</div></div>
          ${monthly(points, m, size < count)}
        </section>
      </div>
    <section class="operation"><h2>Operação</h2><dl>
      ${statistic(selected, 'Nível de serviço', summaryPercent(op?.nivelServicoPercentagem))}
      ${statistic(selected, 'Rutura', summaryPercent(op?.ruturaPercentagem))}
      ${statistic(selected, 'Excesso médio', summaryNumber(op?.excessoStockMedio), true)}
      ${statistic(selected, 'Perdas', summaryNumber(op?.unidadesPerdidasTotal), true)}
    </dl></section>
    ${context(m, op)}
    ${horizon(selected)}`;
  }, { chooseProduct: 'monitor', defaultProduct: initial?.produtoId });
}
