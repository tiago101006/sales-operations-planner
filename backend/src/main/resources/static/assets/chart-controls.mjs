import { mountMonthChart } from './monthly-chart.mjs';
import { esc, field, icon, monthRange } from './ui.mjs';

// Keep the full horizon available, including forecasts of non-standard lengths.
export function chartWindow(rows, selection = {}) {
  const count = rows.length;
  const sizes = [3, 6, 12].filter(size => size < count);
  sizes.push(count);
  const size = sizes.includes(selection.size) ? selection.size : count;
  const start = Math.max(0, Math.min(selection.start || 0, count - size));
  return { sizes, size, start, count, points: rows.slice(start, start + size) };
}

function toolbar(view, products, key) {
  const { points, sizes, size, start, count } = view;
  if (!points.length) return '';
  const options = products.map(p => `<option value="${esc(p.produtoId)}"${p.produtoId === points[0].produtoId ? ' selected' : ''}>${esc(p.produto)} · ${esc(p.unidade)}</option>`).join('');
  const product = options ? field('Produto no gráfico', `<select name="chartProduct" data-chart-selection="${esc(key)}">${options}</select>`) : '';
  const range = monthRange(points[0].periodo, points.at(-1).periodo);
  const step = (direction, label, disabled) => `<button type="button" data-shift="${direction}" aria-label="${label}" ${disabled ? 'disabled' : ''}>${icon('arrow', 16)}</button>`;
  const dates = `<div class="chart-range">${size < count ? step(-1, 'Período anterior', !start) : icon('calendar', 16)}
    <span aria-live="polite">${esc(range)}</span>${size < count ? step(1, 'Período seguinte', start + size >= count) : ''}</div>`;
  const buttons = sizes.length > 1 ? `<div class="chart-sizes" role="group" aria-label="Meses no gráfico">${sizes.map(n =>
    `<button type="button" data-months="${n}" aria-pressed="${n === size}">${n} meses</button>`).join('')}</div>` : '';
  return `<div class="chart-toolbar">${product}${dates}${buttons}</div>`;
}

// Each rendered page owns its data. A change redraws just this chart and any linked rows.
export function createChartControls(state = {}) {
  const charts = [];
  function render(key, rows, draw, { chooseProduct = true } = {}) {
    const groups = new Map();
    for (const row of rows) {
      const id = chooseProduct ? String(row.produtoId) : '';
      if (!groups.has(id)) groups.set(id, []);
      groups.get(id).push(row);
    }
    const products = chooseProduct ? [...groups.values()].map(group => group[0]) : [];
    const chart = { key };
    chart.redraw = () => {
      const series = groups.get(String(state.chartProducts?.[key])) || groups.values().next().value || [];
      const view = chartWindow(series, state.chartRanges?.[key]);
      chart.view = view;
      return draw({ ...view, first: series[0], control: toolbar(view, products, key) });
    };
    const index = charts.push(chart) - 1;
    return `<div class="chart-view" data-chart-view="${index}">${chart.redraw()}</div>`;
  }
  function mount(container, beforeChange) {
    // Defer the reveal for charts below the fold. Each plot animates only once.
    const observer = typeof IntersectionObserver === 'function' ? new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.add('in-view');
        observer.unobserve(entry.target);
      }
    }) : null;
    for (const root of container.querySelectorAll('[data-chart-view]')) {
      const chart = charts[root.dataset.chartView];
      const { key, redraw } = chart;
      const selection = { hidden: new Set() };
      const mountPlot = () => {
        mountMonthChart(root, selection);
        const plot = root.querySelector('.month-canvas');
        if (!plot) return;
        if (observer) observer.observe(plot);
        else plot.classList.add('in-view');
      };
      mountPlot();
      const refresh = selector => {
        beforeChange();
        const previous = root.querySelector('.month-canvas');
        if (previous) observer?.unobserve(previous);
        root.innerHTML = redraw();
        mountPlot();
        const focus = root.querySelector(selector);
        (focus?.disabled ? root.querySelector('[data-shift]:enabled') : focus)?.focus({ preventScroll: true });
      };
      root.addEventListener('change', event => {
        if (!event.target.matches('[data-chart-selection]')) return;
        (state.chartProducts ||= {})[key] = event.target.value;
        refresh('[data-chart-selection]');
      });
      root.addEventListener('click', event => {
        const button = event.target.closest('button[data-months], button[data-shift]');
        if (!button || button.disabled || button.getAttribute('aria-pressed') === 'true') return;
        const { start, count } = chart.view;
        const size = Number(button.dataset.months || chart.view.size);
        const shift = Number(button.dataset.shift || 0);
        const offset = shift ? start + size * shift : Math.floor(start / size) * size;
        (state.chartRanges ||= {})[key] = { size, start: Math.max(0, Math.min(offset, count - size)) };
        refresh(shift ? `[data-shift="${shift}"]` : '[data-months][aria-pressed=true]');
      });
    }
    return () => observer?.disconnect();
  }
  return { render, mount };
}
