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

// Prefer a visible adjustment, without changing the order of the product selector.
export function overviewProduct(rows) {
  let adjusted, positive;
  for (const row of rows) {
    const base = Number(row.quantidadeBase);
    const approved = Number(row.quantidade);
    if (!(base > 0 || approved > 0)) continue;
    positive ??= row.produtoId;
    if (row.quantidadeBase == null || row.quantidade == null || base === approved) continue;
    if (base > 0 && approved > 0) return row.produtoId;
    adjusted ??= row.produtoId;
  }
  return adjusted ?? positive ?? rows[0]?.produtoId;
}

function toolbar(view, products, key, reuseSelector) {
  const { points, sizes, size, start, count } = view;
  if (!points.length) return {control:''};
  const options = products.map(p => `<option value="${esc(p.produtoId)}"${p.produtoId === points[0].produtoId ? ' selected' : ''}>${esc(p.produto)} · ${esc(p.unidade)}</option>`).join('');
  const product = options || reuseSelector ? field('Produto no gráfico', `<select name="chartProduct" data-chart-selection="${esc(key)}">${options}</select>`) : '';
  const range = monthRange(points[0].periodo, points.at(-1).periodo);
  const step = (direction, label, disabled) => `<button type="button" data-shift="${direction}" aria-label="${label}" ${disabled ? 'disabled' : ''}>${icon('arrow', 16)}</button>`;
  const dates = `<div class="chart-range">${size < count ? step(-1, 'Período anterior', !start) : icon('calendar', 16)}
    <span aria-live="polite">${esc(range)}</span>${size < count ? step(1, 'Período seguinte', start + size >= count) : ''}</div>`;
  const buttons = sizes.length > 1 ? `<div class="chart-sizes" role="group" aria-label="Meses no gráfico">${sizes.map(n =>
    `<button type="button" data-months="${n}" aria-pressed="${n === size}">${n} meses</button>`).join('')}</div>` : '';
  return {product,dates,buttons,control:`<div class="chart-toolbar">${product}${dates}${buttons}</div>`};
}

// Each rendered page owns its data. A change redraws just this chart and any linked rows.
export function createChartControls(state = {}, params = new URLSearchParams()) {
  const charts = [];
  function render(key, rows, draw, { chooseProduct = true, defaultProduct } = {}) {
    const groups = new Map();
    for (const row of rows) {
      const id = chooseProduct ? String(row.produtoId) : '';
      if (!groups.has(id)) groups.set(id, []);
      groups.get(id).push(row);
    }
    const monitor = chooseProduct === 'monitor';
    const linked = monitor || key.startsWith('overview/') || key.startsWith('forecast-');
    const products = chooseProduct && !monitor ? [...groups.values()].map(group => group[0]) : [];
    const chart = { key, linked, plan: key.startsWith('overview/planos/') ? key.split('/').at(-1) : null };
    let product = linked && params.has('produto') ? params.get('produto') : state.chartProducts?.[key] ?? defaultProduct;
    let range = linked && params.has('meses') ? null : state.chartRanges?.[key];
    chart.redraw = (reuseSelector = false) => {
      const series = groups.get(String(product)) || groups.values().next().value || [];
      if (!range) range = {
        size: Number(params.get('meses')),
        start: Math.max(0, series.findIndex(p => p.periodo === params.get('inicio'))),
      };
      const view = chartWindow(series, range);
      chart.view = view;
      const invalid = linked && params.has('produto') && product && !groups.has(String(product));
      return (invalid ? '<p class="info warn">Este produto não está disponível. A mostrar o primeiro da lista.</p>' : '') +
        draw({ ...view, first: series[0], ...toolbar(view, reuseSelector ? [] : products, key, reuseSelector) });
    };
    chart.changeProduct = value => {
      product = value;
      if (!linked) (state.chartProducts ||= {})[key] = value;
    };
    chart.changeRange = value => {
      range = value;
      if (!linked) (state.chartRanges ||= {})[key] = value;
    };
    const index = charts.push(chart) - 1;
    return `<div class="chart-view" data-chart-view="${index}">${chart.redraw()}</div>`;
  }
  function mount(container, beforeChange, mountContent) {
    const cleanups = [];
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
      const { redraw } = chart;
      const selection = { hidden: new Set(), period: chart.linked ? params.get('mes') : null };
      const sync = persist => {
        const { points, size } = chart.view;
        const first = points[0];
        if (!chart.linked || !first) return;
        const query = new URLSearchParams({ produto: first.produtoId, meses: size, inicio: first.periodo, mes: selection.period || first.periodo });
        const link = (root.closest('.dashboard-chart') || root).querySelector('[data-chart-detail]');
        if (link) {
          const prefix = 'f_' + link.dataset.chartDetail + '_';
          const filters = new URLSearchParams(query);
          filters.set(prefix + 'busca', first.produto);
          filters.set('exato', '1');
          filters.set(prefix + 'desde', first.periodo);
          filters.set(prefix + 'ate', points.at(-1).periodo);
          link.hash = link.hash.split('?')[0] + '?' + filters;
        }
        const analysis = root.querySelector('[data-action="intelligent-analysis"]');
        if (analysis) analysis.dataset.selection = query;
        if (!persist) return;
        if (chart.plan) query.set('plano', chart.plan);
        const [route, search] = location.hash.split('?');
        const next = new URLSearchParams(search);
        for (const [name, value] of query) next.set(name, value);
        history.replaceState(history.state, '', (route || '#/visao') + '?' + next);
      };
      let disposeContent;
      cleanups.push(() => disposeContent?.());
      const mountPlot = (changed = false) => {
        disposeContent = mountContent?.(root);
        selection.onSelect = null;
        mountMonthChart(root, selection);
        sync(changed);
        selection.onSelect = () => sync(true);
        const plot = root.querySelector('.month-canvas');
        if (!plot) return;
        if (changed) plot.classList.add('in-view', 'updated');
        else if (observer) observer.observe(plot);
        else plot.classList.add('in-view');
      };
      mountPlot();
      const refresh = selector => {
        beforeChange();
        const previous = root.querySelector('.month-canvas');
        if (previous) observer?.unobserve(previous);
        disposeContent?.();
        // Manter as opções já criadas, mesmo em catálogos com milhares de produtos.
        const picker = root.querySelector('[data-chart-selection]');
        root.innerHTML = redraw(Boolean(picker));
        if (picker) {
          const replacement = root.querySelector('[data-chart-selection]');
          replacement.id = picker.id;
          replacement.closest('.field').querySelector('label').htmlFor = picker.id;
          replacement.replaceWith(picker);
        }
        mountPlot(true);
        const focus = root.querySelector(selector);
        (focus?.disabled ? root.querySelector('[data-shift]:enabled') : focus)?.focus({ preventScroll: true });
      };
      root.addEventListener('change', event => {
        const selector = '[data-chart-selection], [name=monitorProduct]';
        if (!event.target.matches(selector)) return;
        chart.changeProduct(event.target.value);
        refresh(selector);
      });
      root.addEventListener('click', event => {
        const button = event.target.closest('button[data-months], button[data-shift]');
        if (!button || button.disabled || button.getAttribute('aria-pressed') === 'true') return;
        const { start, count } = chart.view;
        const size = Number(button.dataset.months || chart.view.size);
        const shift = Number(button.dataset.shift || 0);
        const offset = shift ? start + size * shift : Math.floor(start / size) * size;
        chart.changeRange({ size, start: Math.max(0, Math.min(offset, count - size)) });
        refresh(shift ? `[data-shift="${shift}"]` : '[data-months][aria-pressed=true]');
      });
    }
    return () => {
      observer?.disconnect();
      cleanups.forEach(cleanup => cleanup());
    };
  }
  return { render, mount };
}
