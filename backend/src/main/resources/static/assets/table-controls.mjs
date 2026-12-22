import { compactTable } from './compact-tables.mjs';

// Columns supported by the paginated queries. A null entry is never sortable.
export const ordersByTable = {
  products: ['codigo', 'unidade', 'ativo'],
  lots: ['nome_ficheiro', 'tipo', 'total_linhas', 'estado', 'importado_em'],
  forecasts: ['id', 'metodo_pedido', 'ultimo_periodo_treino', 'horizonte_meses', 'previstos', 'estado'],
  backtests: ['id', 'lote_id', 'primeiro_corte', 'horizonte_meses', 'total', 'estado'],
  scenarios: [null, 'nome', 'tipo', 'revisoes', 'criado_em'],
  plans: ['id', 'cenario_id', 'publicado_em', 'total_linhas'],
  assessments: ['id', 'plano_id', 'periodo_inicio', 'corte_realizados', 'celulas'],
  team: ['id', 'nome', 'email', 'papeis', 'ativo'],
  planLines: ['codigo_produto', 'periodo', 'unidade', 'quantidade_base', 'quantidade_aprovada'],
};

// Principal field, then the field that should stay visible next to the action.
export const layouts = {
  products: [0, 2], lots: [0, 3], forecasts: [0, 5], backtests: [0, 5],
  team: [1, 4], scenarios: [1, 0], plans: [0, 2], assessments: [0, 2], revisions: [0, 2],
  revisionLines: [0, 3], backtestGroups: [0, 1],
};

function sortControls(wrap, headers, key, order) {
  const columns = ordersByTable[key];
  if (!columns) return;
  const mobile = document.createElement('select');
  mobile.className = 'mobile-sort';
  mobile.name = 'sortOrder';
  mobile.dataset.key = key;
  mobile.setAttribute('aria-label', 'Ordenar por');
  mobile.add(new Option('Ordenar por', ''));
  columns.forEach((column, i) => {
    const th = headers[i];
    if (!column || !th) return;
    const label = th.textContent.trim();
    const sort = document.createElement('button');
    sort.type = 'button';
    Object.assign(sort.dataset, { action: 'sort', key, column });
    sort.className = 'column-sort';
    sort.textContent = label;
    sort.title = order === '-' + column ? 'Repor ordem inicial' : 'Ordenar por ' + label.toLowerCase() + (order === column ? ' por ordem decrescente' : ' por ordem crescente');
    if (order === column || order === '-' + column) th.setAttribute('aria-sort', order === column ? 'ascending' : 'descending');
    th.replaceChildren(sort);
    mobile.add(new Option(label + ' ↑', column));
    mobile.add(new Option(label + ' ↓', '-' + column));
  });
  if (layouts[key]) {
    mobile.value = order || '';
    wrap.before(mobile);
  }
}

function listRow(row, labels, key, id) {
  const [main, visible] = layouts[key];
  const cells = [...row.cells];
  const title = cells[main], actions = cells.at(-1);
  const name = key === 'revisionLines' ? [...title.children].map(c => c.textContent.trim()).join(' · ')
    : (title.querySelector('.member-name-text, strong') || title).textContent.trim();
  title.classList.add('list-name');
  cells[visible].classList.add('list-status');
  actions.classList.add('list-actions');
  if (key === 'scenarios') cells[visible].querySelector('label').append(Object.assign(document.createElement('span'), { className: 'compare-text', textContent: 'Comparar' }));
  for (const button of actions.querySelectorAll('button, a')) {
    if (button.hasAttribute('aria-label')) continue;
    const kind = { forecasts: 'previsão ', assessments: 'avaliação ', backtests: 'simulação ' }[key] || '';
    button.setAttribute('aria-label', button.textContent.trim() + ' ' + kind + name);
  }
  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.className = 'row-toggle';
  toggle.textContent = 'Ver mais';
  toggle.setAttribute('aria-expanded', 'false');
  const extra = cells.filter((cell, index) => {
    if ([main, visible, cells.length - 1].includes(index)) return false;
    cell.classList.add('list-extra');
    cell.dataset.label = labels[index];
    cell.id = id + '-' + index;
    return true;
  });
  toggle.setAttribute('aria-controls', extra.map(cell => cell.id).join(' '));
  toggle.setAttribute('aria-label', 'Ver mais sobre ' + name);
  toggle.addEventListener('click', () => {
    const open = row.classList.toggle('expanded');
    toggle.setAttribute('aria-expanded', String(open));
    toggle.textContent = open ? 'Ver menos' : 'Ver mais';
    toggle.setAttribute('aria-label', toggle.textContent + ' sobre ' + name);
  });
  actions.append(toggle);
}

export function mountTables(main, orders, period) {
  const observers = [];
  for (const toggle of main.querySelectorAll('.date-toggle')) {
    toggle.addEventListener('click', () => {
      toggle.setAttribute('aria-expanded', String(toggle.getAttribute('aria-expanded') !== 'true'));
    });
  }
  main.querySelectorAll('.table-wrap, .monthly-scroll, .stock-table').forEach((wrap, index) => {
    // Linked tables are remounted with their chart on product/range changes.
    const chart = wrap.closest('[data-chart-view]');
    if (chart && chart !== main) return;
    const panel = wrap.closest('.panel');
    const key = panel?.querySelector('[data-search-key]')?.dataset.searchKey ||
      (panel?.querySelector('#product-search') ? 'products' : '');
    const table = wrap.querySelector('table');
    if (!table?.tHead) return;
    compactTable(wrap, key, observers);
    const headers = [...table.tHead.rows[0].cells];
    const labels = headers.map(h => h.textContent.trim());
    if (layouts[key]) {
      wrap.dataset.list = key;
      for (const row of table.tBodies[0].rows) listRow(row, labels, key, `list-${index}-${row.rowIndex}`);
    } else {
      if (!wrap.classList.contains('monthly-scroll')) wrap.classList.add('data-grid');
      const hint = document.createElement('p');
      hint.className = 'scroll-guide';
      hint.textContent = 'Desliza para ver as restantes colunas →';
      wrap.before(hint);
      const update = () => {
        const scrollable = wrap.scrollWidth > wrap.clientWidth + 1;
        hint.hidden = !scrollable;
        if (scrollable) {
          wrap.tabIndex = 0;
          wrap.setAttribute('role', 'region');
          wrap.setAttribute('aria-label', panel?.querySelector('h2')?.textContent || wrap.closest('.cap-section')?.querySelector('h2')?.textContent || wrap.closest('.month-detail')?.querySelector('h2')?.textContent || 'Dados da tabela');
        } else {
          wrap.removeAttribute('tabindex');
          wrap.removeAttribute('role');
          wrap.removeAttribute('aria-label');
        }
      };
      update();
      const observer = new ResizeObserver(update);
      observer.observe(wrap);
      observer.observe(table);
      observers.push(observer);
    }
    sortControls(wrap, headers, key, orders[key]);
  });
  if (period) {
    for (const cell of main.querySelectorAll('.table-wrap time[datetime]')) {
      if (cell.dateTime !== period) continue;
      cell.setAttribute('aria-current', 'date');
      cell.closest('tr').classList.add('selected-month');
    }
  }
  return () => observers.forEach(observer => observer.disconnect());
}
