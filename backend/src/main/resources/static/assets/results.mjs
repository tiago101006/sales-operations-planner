import { esc, quantity as q, percent, month, lineChart, button, icon, empty } from './ui.mjs';

const names = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
const shortMonth = date => names[Number(date.slice(5, 7)) - 1].slice(0, 3).toLowerCase();
function windowLabel(from, to) {
  if (!from || !to) return '—';
  if (from === to) return month(from);
  const sameYear = from.slice(0, 4) === to.slice(0, 4);
  return shortMonth(from) + (sameYear ? '–' : ' ' + from.slice(0, 4) + ' – ') + shortMonth(to) + ' ' + to.slice(0, 4);
}
const formatPct = n => new Intl.NumberFormat('pt-PT', { maximumFractionDigits: 2 }).format(n) + '%';
const fixed = n => n == null ? '—' : q(n.toFixed(4));
const signed = n => n == null ? '—' : (n > 0 ? '+' : '') + fixed(n);
const known = n => n !== null && n !== undefined && n !== '' && Number.isFinite(Number(n));

export function conclusion(m) {
  if (!Number(m?.paresMae) || !known(m.maeBase) || !known(m.maeAprovado))
    return 'Ainda não há dados para comparar a precisão.';
  const base = Number(m.maeBase), delta = base - Number(m.maeAprovado);
  if (!delta) return 'O erro médio absoluto <em>manteve-se.</em>';
  if (!base) return `O erro médio absoluto passou de zero para <em>${q(m.maeAprovado)}.</em>`;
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
  return `<tr class="metric"><th scope="row">${name}<span class="visually-hidden"> base / aprovado</span>${unit ? ` <small>(${esc(unit)})</small>` : ''}</th>${cell(base)}${cell(approved)}</tr>`;
}

function resultsHeader(a, id, groups, selected) {
  const m = selected?.metricas;
  const options = groups.map(g => `<option value="${esc(g.produtoId)}" ${selected === g ? 'selected' : ''}>${esc(g.produto)} · ${esc(g.unidade)}</option>`).join('');
  const coverage = m && known(m.coberturaPercentagem) ? formatPct(Number(m.coberturaPercentagem)) : 'Indisponível';
  return `<header class="result-ribbon">
    <div><h1>${conclusion(m)}</h1>
      <div class="result-controls">
        <a href="#/plano/${esc(a.planoId)}">Plano #${esc(a.planoId)}</a>
        <a href="#/monitorizacao" title="Voltar à monitorização">Avaliação #${esc(id)}</a>
        <span>${icon('calendar', 17)} ${esc(windowLabel(a.periodoInicio, a.periodoFim))}</span>
        ${options ? `<label>${icon('box',17)}<select name="monitorProduct" aria-label="Produto / unidade">${options}</select></label>` : ''}
      </div>
    </div>
    ${m ? `<div class="precision">
      <table><thead><tr><th>Precisão</th><th>Base</th><th>Aprovado</th></tr></thead>
      <tbody>${precisionRow('MAE', m.maeBase, m.maeAprovado, q, selected.unidade)}
      ${precisionRow('MAPE', m.mapeBase, m.mapeAprovado, percent)}</tbody></table>
      <div class="coverage metric">${icon('check',17)} <span>Cobertura<span class="visually-hidden"> da precisão</span></span>
        <b>${coverage} · ${esc(m.paresMae)}/${esc(m.candidatos)} meses</b>
        <span class="visually-hidden">${percent(m.coberturaPercentagem)}</span>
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
  // Só comparar médias calculadas com a mesma cobertura. O ganho agregado vem da avaliação.
  const comparable = points.filter(p => monthGain(p) != null);
  const mean = name => comparable.length ? fixed(comparable.reduce((s,p) => s + Number(p[name]), 0) / comparable.length) : '—';
  const rows = points.map((p, i) => {
    const name = names[Number(p.periodo.slice(5,7)) - 1];
    return `<tr data-result-month="${i}" class="${i === 0 ? 'selected' : ''}">
      <th scope="row"><button type="button" aria-pressed="${i === 0}" aria-label="${esc(month(p.periodo))}">${name}</button></th>
      <td>${q(p.quantidadeBase)}</td><td>${q(p.quantidadeAprovada)}</td><td>${q(p.quantidadeRealizada)}</td>
      ${gainCell(monthGain(p))}
    </tr>`;
  }).join('');
  return `<div class="monthly-scroll"><table class="monthly">
    <thead><tr><th>Mês</th><th>Base</th><th>Aprovado</th><th>Realizado</th><th>Ganho</th></tr></thead><tbody>${rows}</tbody>
    ${comparable.length ? `<tfoot><tr><th>${comparable.length === points.length ? 'Média' : 'Média elegível'}</th>
      <td>${mean('quantidadeBase')}</td><td>${mean('quantidadeAprovada')}</td><td>${mean('quantidadeRealizada')}</td>${gainCell(known(m?.ganhoAjuste) ? Number(m.ganhoAjuste) : null)}</tr></tfoot>` : ''}
  </table></div>`;
}

export function resultSummary(a, id, groups, selected, points, op) {
  const m = selected?.metricas;
  const plot = lineChart(points.map(p => p.periodo), [
    { name: 'Base', values: points.map(p => p.quantidadeBase) },
    { name: 'Aprovado', values: points.map(p => p.quantidadeAprovada) },
    { name: 'Realizado', values: points.map(p => p.quantidadeRealizada) },
  ], 'Procura e plano por mês', { monthly: true });
  const ai = '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><path d="M10 3q1 8 9 9-8 1-9 9-1-8-9-9 8-1 9-9ZM19 1v6m-3-3h6m-2 13v4m-2-2h4"/></svg>';
  const statistic = (name, value, units = false) => `<div><dt>${name}</dt><dd>${value}${units && value !== 'Indisponível' ? ` <small>${esc(selected?.unidade)}</small>` : ''}</dd></div>`;
  const lost = op?.unidadesPerdidasTotal;
  return `${resultsHeader(a, id, groups, selected)}
    ${!Number(m?.paresMae) ? '<div class="info warn">Sem pares elegíveis para medir a precisão. Consulta o detalhe para ver se o mês já fechou, se o plano foi publicado a tempo e se há dados realizados.</div>' : ''}
    <div class="result-pair">
      <section class="result-plot"><h2>Procura e plano</h2>${plot}</section>
      <section class="month-detail">
        <div class="month-title"><h2>Detalhe mensal <small>em ${selected?.unidade === 'un' ? 'unidades' : esc(selected?.unidade)}</small></h2>
          ${button(ai + 'Análise Inteligente', 'intelligent-analysis', `data-id="${esc(id)}"`, 'primary')}</div>
        ${monthly(points, m)}
      </section>
    </div>
    <section class="operation"><h2>Operação</h2><dl>
      ${statistic('Nível de serviço', percent(op?.nivelServicoPercentagem))}
      ${statistic('Rutura', percent(op?.ruturaPercentagem))}
      ${statistic('Excesso médio', q(op?.excessoStockMedio), true)}
      ${statistic('Perdas', q(lost == null ? null : String(lost).replace(/\.0+$/, '')), true)}
    </dl></section>`;
}

export function selectResultMonth(target, index) {
  const pair = target.closest('.result-pair');
  if (!pair || pair.dataset.month === String(index)) return;
  pair.dataset.month = index;
  pair.querySelectorAll('[data-result-month]').forEach(node => {
    const active = Number(node.dataset.resultMonth) === index;
    node.classList.toggle('selected', active);
    node.querySelector('button')?.setAttribute('aria-pressed', String(active));
  });
}
