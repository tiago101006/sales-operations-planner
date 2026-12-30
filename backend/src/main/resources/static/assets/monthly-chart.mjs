import { chartScale, empty, esc, icon, monthName, quantity, tickFormatter } from './ui.mjs';

const hasValue = n => n != null && n !== '' && Number.isFinite(Number(n));
const format = new Intl.NumberFormat('pt-PT', { useGrouping: 'always', maximumFractionDigits: 2 });
function readout(value) {
  if (!hasValue(value)) return 'Indisponível';
  // Keep small, non-zero measurements distinct from zero.
  return Math.abs(value) < .01 && Number(value) !== 0 ? quantity(value) : format.format(value);
}
const dateLabel = period => monthName(period) + ' ' + period.slice(0, 4);

// Monotone cubic interpolation for equally spaced months. The two sides of each
// point share a tangent; a plateau or a change of direction makes it horizontal.
function curve(points) {
  const changes = points.slice(1).map(([, y], i) => y - points[i][1]);
  const slopes = points.map((_, i) => {
    if (!i) return changes[0];
    if (i === changes.length) return changes[i - 1];
    const a = changes[i - 1], b = changes[i];
    return a * b <= 0 ? 0 : 2 * a * b / (a + b);
  });
  let d = `M${points[0]}`;
  for (let i = 1; i < points.length; i++) {
    const [x0, y0] = points[i - 1], [x1, y1] = points[i];
    const dx = (x1 - x0) / 3;
    d += `C${x0 + dx},${y0 + slopes[i - 1] / 3} ${x1 - dx},${y1 - slopes[i] / 3} ${x1},${y1}`;
  }
  return d;
}

let plotId = 0;
// The paths stretch with the plot. The markers, labels and strokes keep their size in pixels.
function traces(values, index, x, y, shade, main) {
  const segments = [];
  let segment = [];
  const markers = values.map((value, i) => {
    if (!hasValue(value)) {
      segment = [];
      return '';
    }
    if (!segment.length) segments.push(segment);
    segment.push([x(i), y(value)]);
    const isolated = !hasValue(values[i - 1]) && !hasValue(values[i + 1]);
    const shape = index >= 2 ? '<circle r="3.7"/>' : '<rect x="-3.5" y="-3.5" width="7" height="7" rx="1.7"/>';
    return `<svg x="${x(i)}%" y="${y(value)}%" width="1" height="1" overflow="visible"
      class="trace-point${i === 0 ? ' current' : ''}${isolated ? ' isolated' : ''}" data-point="${i}">${shape}</svg>`;
  }).join('');
  const lines = segments.filter(points => points.length > 1).map(points => {
    const d = curve(points);
    const fill = main ? `<path fill="url(#${shade})" d="${d}L${points.at(-1)[0]},100L${points[0][0]},100Z"/>` : '';
    return fill + `<path class="trace" d="${d}" vector-effect="non-scaling-stroke"/>`;
  }).join('');
  return `<g class="trace-series line-${index}${main ? ' main-trace' : ''}" data-trace="${index}">
    <svg width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none">${lines}</svg>${markers}</g>`;
}

function plot(periods, series, values, primary, linked, id, percentage, axis) {
  const shade = 'chart-shade-' + id;
  const flat = values.every(n => n === values[0]);
  // Keep the frame of reference while dragging a simulation control.
  const scale = axis?.scale && values.every(n => n >= axis.scale.min && n <= axis.scale.max)
    ? axis.scale : chartScale(values, { intervals: 5.5, padding: flat ? .5 : .04 });
  if (axis) axis.scale = scale;
  if (percentage && scale.max > 100) {
    // Anchor the upper tick at 100 without flattening small changes in quality.
    const bottom = Math.max(0, 100 - Math.ceil((100-scale.min)/scale.step)*scale.step);
    scale.min = bottom;
    scale.max = 100;
    scale.step = (100-bottom)/5;
    scale.ticks = Array.from({length:6}, (_, i) => bottom + i*scale.step);
  }
  const { min, max, step, ticks } = scale;
  const tick = tickFormatter(step);
  const x = i => (i + .5) * 100 / periods.length;
  const y = v => (max - Number(v)) * 100 / (max - min);
  const months = periods.map((period, i) => {
    const label = [dateLabel(period), ...series.map(s => s.name + ' ' + quantity(s.values[i]))].join(', ');
    return `<button type="button" class="month-band${i === 0 ? ' selected' : ''}" data-result-month="${i}"
      aria-pressed="${i === 0}" tabindex="${i ? -1 : 0}" ${linked ? '' : 'data-chart-point'}>
      <span class="visually-hidden">${esc(label)}</span>
      <span aria-hidden="true">${monthName(period).slice(0, 3)}</span></button>`;
  }).join('');
  // Draw the dashed baseline on top so equality with the approved plan remains visible.
  return `<div class="month-plot">
    <div class="month-axis" aria-hidden="true">${ticks.slice().reverse().map(v => `<span>${tick.format(v)}</span>`).join('')}</div>
    <div class="month-canvas">
      <div class="month-bands" role="group" aria-label="Valores mensais. Usa as setas para mudar de mês, Home para o primeiro e End para o último.">${months}</div>
      <svg width="100%" height="100%" aria-hidden="true">
        <defs>
          <linearGradient id="${shade}" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="0" y2="100">
            <stop stop-color="var(--series${primary})" stop-opacity=".23"/>
            <stop offset="1" stop-color="var(--series${primary})" stop-opacity="0"/>
          </linearGradient>
        </defs>
        ${ticks.map(v => `<line x2="100%" y1="${y(v)}%" y2="${y(v)}%"/>`).join('')}
        <g class="chart-lines">
          ${series.map((s, i) => traces(s.values, i, x, y, shade, i === primary)).reverse().join('')}
        </g>
      </svg>
    </div>
  </div>`;
}

export function monthChart(points, unit) {
  const periods = points.map(p => p.periodo);
  const series = [
    { name: 'Previsão base', short: 'Base', values: points.map(p => p.quantidadeBase) },
    { name: 'Plano aprovado', short: 'Aprovado', values: points.map(p => p.quantidadeAprovada) },
    { name: 'Realizado', short: 'Realizado', values: points.map(p => p.quantidadeRealizada) },
  ];
  return lineChart(periods, series, 'Procura e plano', { linked: true, unit });
}

export function lineChart(periods, series, description = 'Quantidades por mês', {
  linked = false, unit, percentage = false, axis, primary = series.length - 1, overview,
} = {}) {
  const heading = linked
    ? `<h2>${esc(description)}${unit ? ` <small>em ${unit === 'un' ? 'unidades' : esc(unit)}</small>` : ''}</h2>`
    : '<span class="chart-scale-note">Escala vertical ajustada aos valores</span>';
  const values = series.flatMap(s => s.values).filter(hasValue).map(Number);
  if (!values.length) return heading + empty('Sem valores para representar', 'Consulta a cobertura e os motivos de exclusão.') +
    (overview ? overview.tools + overview.context + overview.action : '');
  const id = ++plotId;
  const keys = series.map((s, i) => {
    const available = s.values.some(hasValue);
    return `<button type="button" data-key-index="${i}" class="line-${i}" aria-pressed="${available}" ${available ? '' : 'disabled'}
      title="${available ? 'Ocultar ' + esc(s.name.toLowerCase()) : 'Sem dados neste período'}">
      <span><i class="line-${i}"></i><b>${esc(s.name)}</b>${s.short ? `<b class="short-name">${esc(s.short)}</b>` : ''}</span>
      <strong>${readout(s.values[0])}</strong>
    </button>`;
  }).join('');
  const step = (direction, label) => periods.length > 1
    ? `<button type="button" data-step="${direction}" aria-label="${label}">${icon('chevron', 17)}</button>` : '';
  const cursor = `<div class="month-cursor">${step(-1, 'Mês anterior')}<strong aria-live="polite" aria-atomic="true">${dateLabel(periods[0])}</strong>${step(1, 'Mês seguinte')}</div>`;
  const expand = linked ? `<button type="button" class="plot-size" title="Ampliar gráfico" aria-label="Ampliar gráfico">${icon('expand', 18)}</button>` : '';
  return `<div class="chart month-chart${linked ? '' : ' standalone-chart'}" role="group" aria-label="${esc(description)}" data-chart-model="${esc(JSON.stringify({ periods, series }))}">
    ${overview ? '' : `<div class="plot-title">${heading}${cursor}${expand}</div>`}
    <div class="legend month-keys" role="group" aria-label="Séries visíveis no gráfico">${keys}</div>${overview?.tools ?? ''}
    ${plot(periods, series, values, primary, linked, id, percentage, axis)}
    ${overview ? `<div class="chart-context">${overview.context}${cursor}${overview.action}</div>` : ''}
    ${linked ? '' : `<div class="chart-tooltip" id="chart-tooltip-${id}" role="tooltip" hidden>
      <span class="chart-tooltip-period"></span><div class="chart-tooltip-rows"></div>
    </div>`}
  </div>`;
}

function revealRow(row) {
  const scroller = row.closest('.monthly-scroll');
  const box = row.getBoundingClientRect(), bounds = scroller.getBoundingClientRect();
  const top = bounds.top + scroller.querySelector('thead').offsetHeight;
  if (box.top < top) scroller.scrollTop += box.top - top;
  else if (box.bottom > bounds.bottom) scroller.scrollTop += box.bottom - bounds.bottom;
}

export function mountMonthChart(root, view) {
  const chart = root.querySelector('.month-chart');
  if (!chart) return;
  if (!chart.closest('[data-chart-view]') && !view.drawn) {
    chart.querySelector('.month-canvas').classList.add('in-view');
    view.drawn = true;
  }
  const pair = chart.closest('.result-pair') || chart;
  const { periods, series } = JSON.parse(chart.dataset.chartModel);
  const bands = [...chart.querySelectorAll('.month-band')];
  const rows = pair.querySelectorAll('.monthly tbody tr');
  const keys = [...chart.querySelectorAll('[data-key-index]')];
  const cursor = chart.querySelector('.month-cursor strong');
  const prev = chart.querySelector('[data-step="-1"]'), next = chart.querySelector('[data-step="1"]');
  const markers = bands.map(() => []);
  chart.querySelectorAll('[data-point]').forEach(point => markers[Number(point.dataset.point)].push(point));
  let current = -1;
  function select(index, fromTable = false) {
    if (index === current || !bands[index]) return;
    const previous = current;
    current = index;
    view.period = periods[index];
    view.onSelect?.();
    cursor.textContent = dateLabel(periods[index]);
    if (prev) {
      prev.setAttribute('aria-disabled', String(index === 0));
      next.setAttribute('aria-disabled', String(index === periods.length - 1));
    }
    keys.forEach((key, i) => { key.querySelector('strong').textContent = readout(series[i].values[index]); });
    for (const i of new Set([Math.max(0, previous), index])) {
      const band = bands[i];
      const active = i === index;
      band.classList.toggle('selected', active);
      band.setAttribute('aria-pressed', String(active));
      band.tabIndex = active ? 0 : -1;
      rows[i]?.classList.toggle('selected', active);
      rows[i]?.querySelector('button').setAttribute('aria-pressed', String(active));
      for (const marker of markers[i]) marker.classList.toggle('current', active);
    }
    if (!fromTable && rows[index]) revealRow(rows[index]);
  }
  select(Math.max(0, periods.indexOf(view.period)));
  for (const type of ['pointermove', 'pointerdown', 'focusin', 'click']) {
    pair.addEventListener(type, event => {
      const target = event.target.closest('[data-result-month]');
      if (target) select(Number(target.dataset.resultMonth), target.matches('tr'));
    });
  }
  prev?.addEventListener('click', () => select(current - 1));
  next?.addEventListener('click', () => select(current + 1));
  chart.addEventListener('keydown', event => {
    if (!event.target.matches('.month-band')) return;
    const offsets = { ArrowRight: current + 1, ArrowLeft: current - 1, Home: 0, End: bands.length - 1 };
    if (!Object.hasOwn(offsets, event.key)) return;
    event.preventDefault();
    bands[offsets[event.key]]?.focus({ preventScroll: true });
  });
  const expand = chart.querySelector('.plot-size');
  function setWidth(wide) {
    view.wide = wide;
    pair.classList.toggle('wide', wide);
    expand.innerHTML = icon(wide ? 'collapse' : 'expand', 18);
    expand.title = wide ? 'Reduzir gráfico' : 'Ampliar gráfico';
    expand.setAttribute('aria-label', expand.title);
    if (!wide) revealRow(rows[current]);
  }
  if (expand && view.wide) setWidth(true);
  expand?.addEventListener('click', () => setWidth(!view.wide));

  // Keep the same scale while comparing lines and retain the selection across ranges.
  function updateKeys() {
    // A window can have no actuals even when the rest of the year does.
    if (keys.every((key, i) => key.disabled || view.hidden.has(i))) view.hidden.clear();
    const visible = keys.filter((key, i) => !key.disabled && !view.hidden.has(i));
    keys.forEach((key, i) => {
      if (key.disabled) return;
      const show = visible.includes(key);
      const last = visible.length === 1 && show;
      key.setAttribute('aria-pressed', String(show));
      key.setAttribute('aria-disabled', String(last));
      key.title = last ? 'Mantém pelo menos uma série visível' :
        (show ? 'Ocultar ' : 'Mostrar ') + series[i].name.toLowerCase();
      chart.querySelector(`[data-trace="${i}"]`).classList.toggle('hidden-trace', !show);
    });
  }
  keys.forEach((key, i) => key.addEventListener('click', () => {
    if (key.getAttribute('aria-disabled') === 'true') return;
    if (view.hidden.has(i)) view.hidden.delete(i);
    else view.hidden.add(i);
    updateKeys();
  }));
  updateKeys();
}
