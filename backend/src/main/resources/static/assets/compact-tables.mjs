import { esc, icon } from './ui.mjs';

// Each layout shares the values, formatting and ordering of the full table.
const finance = {title:0, main:8, preview:[1,7]};
const order = {title:0, main:6, preview:[1,5]};
const lot = {title:0, main:1, preview:[2,3]};
function compactRow(row, headings, layout, expanded) {
  const {title, main} = layout;
  const cells = [...row.cells];
  const visible = cells.map((_,i)=>i).filter(i=>i!==title && i!==main && !cells[i].hidden);
  const preview = layout===lot ? visible.slice(0,2) : layout.preview;
  const value = index => esc(cells[index].textContent.trim());
  const info = (index, detail = false) => {
    const link = cells[index].querySelector('a');
    const text = detail && link ? `<a href="${esc(link.getAttribute('href'))}">${value(index)}</a>` : value(index);
    return `<span><small>${esc(headings[index])}</small>${text}</span>`;
  };
  const rest = visible.filter(i=>!preview.includes(i));
  return `<details ${expanded?'open':''} class="brief-row ${row.classList.contains('fin-over')?'over-limit':''}">
    <summary><b>${value(title)}</b>${info(main)}${icon('chevron',16)}
    <span class="brief-pair">${preview.map(i=>info(i)).join('')}</span></summary>
    <div class="brief-pair">${rest.map(i=>info(i,true)).join('')}</div>
  </details>`;
}

export function compactTable(wrap, key, observers) {
  const layout = key === 'lotRows' ? lot : wrap.matches('[data-fin-months]') ? finance :
    wrap.matches('.stocks .cap-section .stock-table') ? order : null;
  if (!layout) return;
  const small = matchMedia('(max-width: 900px)');
  const panel = document.createElement('div');
  panel.className = 'table-preview';
  panel.innerHTML = `<button type="button" class="btn small" aria-pressed="false">Tabela completa</button><div></div>`;
  wrap.before(panel);
  const control = panel.firstElementChild, rows = panel.lastElementChild;
  const update = () => {
    const table = wrap.querySelector('table');
    if (!small.matches || !table) {
      rows.replaceChildren();
      return;
    }
    const headings = [...table.tHead.rows[0].cells].map(cell=>cell.textContent.trim());
    const expanded = [...rows.children].map(element=>element.open);
    rows.innerHTML = [...table.tBodies[0].rows].map((row,i)=>compactRow(row,headings,layout,expanded[i])).join('');
  };
  control.onclick = () => {
    const full = panel.classList.toggle('show-table');
    control.textContent = full ? 'Ver resumo' : 'Tabela completa';
    control.setAttribute('aria-pressed',String(full));
  };
  small.addEventListener('change', update);
  if(layout===lot)wrap.querySelector('table').addEventListener('table-layout',update);
  observers.push({disconnect:()=>small.removeEventListener('change', update)});
  if (layout !== lot) {
    const observer = new MutationObserver(update);
    observer.observe(wrap,{childList:true});
    observers.push(observer);
  }
  update();
}

export function sectionLinks(main, name) {
  const destinations = {
    financeiro:[['Resumo','.cap-layout'],['Meses','.fin-months'],['Produtos','[data-fin-search]'],['Orçamento','.fin-editor']],
    capacidade:[['Resumo','.cap-layout'],['Meses','[data-month-editor]'],['Produtos','[data-editor]'],['Edição','.cap-actions']],
    stocks:[['Produtos','.stock-list'],['Reposição','.cap-layout'],['Encomendas','.cap-section:last-of-type']],
    revisao:[['Resumo','.panel'],['Quantidades','[data-search-key=revisionLines]'],['Ajustes','[data-search-key=audit]'],['Histórico','.timeline']]
  }[name];
  if (!destinations) return;
  const targets = destinations.map(([label,selector])=>[label,main.querySelector(selector)]).filter(([,target])=>target);
  if (targets.length < 2) return;
  const bar = document.createElement('nav');
  bar.className = 'section-links';
  bar.setAttribute('aria-label','Nesta página');
  for (const [label,target] of targets) {
    const button = document.createElement('button');
    button.type = 'button';
    const save = target.querySelector('[data-save],[data-fin-save]');
    button.textContent = save ? 'Guardar' : label;
    button.onclick = () => {
      if (target.matches('details')) target.open = true;
      if (!target.matches('input')) target.tabIndex = -1;
      target.focus({preventScroll:true});
      target.scrollIntoView({block:'start',behavior:'instant'});
      if (save && !save.disabled) save.click();
    };
    target.classList.add('section-target');
    bar.append(button);
  }
  main.querySelector('.page-heading')?.after(bar);
}
