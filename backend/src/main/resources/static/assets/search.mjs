import { esc, icon, label, month, monthName, monthRange } from './ui.mjs';

const types = {
  produtos: ['Produtos', 'box', 'produtos'],
  planos: ['Planos', 'check', 'plano'],
  previsoes: ['Previsões', 'trend', 'previsao'],
  cenarios: ['Cenários', 'layers', 'cenario']
};
const prefixes = { produto:'produtos', plano:'planos', previsao:'previsoes', cenario:'cenarios' };
const synonyms = {
  produtos:'catálogo', importacoes:'dados csv lotes', planos:'aprovados publicados', previsoes:'previsão',
  financeiro:'orçamento custos preços', capacidade:'produção tempos', monitorizacao:'avaliações resultados',
  stocks:'inventário encomendas', backtests:'comparação de modelos', calendario:'reunião reuniões agenda tarefas',
  cenarios:'simular', conta:'perfil palavra-passe', atividade:'auditoria', abcxyz:'abc xyz'
};
const fold = text => text.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
const months = Array.from({length:12},(_,i) => fold(monthName('2000-'+String(i+1).padStart(2,'0'))));

function period(text) {
  const numeric = /^([1-9]|0[1-9]|1[0-2])\/(\d{4})$/.exec(text);
  if (numeric) return numeric[2]+'-'+numeric[1].padStart(2,'0');
  const named = /^([a-z]+)\.? (?:de )?(\d{4})$/.exec(fold(text));
  if (!named) return text;
  const index = months.findIndex(name => name === named[1] || name.slice(0,3) === named[1]);
  return index < 0 ? text : named[2]+'-'+String(index+1).padStart(2,'0');
}

export function searchQuery(input, scope = 'todos') {
  let text = input.trim().replace(/\s+/g,' ');
  const [first, ...rest] = text.split(' ');
  const word = fold(first);
  const prefix = Object.hasOwn(prefixes,word) ? prefixes[word] : Object.hasOwn(types,word) ? word : null;
  let type = scope;
  if (prefix && (type === 'todos' || type === prefix)) {
    type = prefix;
    text = rest.join(' ');
  }
  if (/^#\s*\d+$/.test(text)) text = text.replace(' ','');
  else if (type !== 'todos' && type !== 'produtos' && /^\d{1,3}$/.test(text)) text = '#' + text;
  if (type === 'todos' || type === 'planos' || type === 'previsoes') text = period(text);
  return { type, text };
}

export function searchPages(pages, input) {
  const words = fold(input.trim()).split(/\s+/);
  const shortcuts = ['produtos','previsoes','cenarios','planos','alertas','calendario'];
  return pages.filter(([key,title]) => {
    if (!input.trim()) return shortcuts.includes(key);
    const terms = fold(title+' '+key+' '+(synonyms[key] || ''));
    return words.every(word => terms.includes(word));
  }).map(([path,title,symbol]) => ({path,title,symbol}));
}

function record(type, row, byId) {
  const [,symbol,route] = types[type];
  const path = route + '/' + encodeURIComponent(row.id);
  switch (type) {
    case 'produtos':
      return { path,symbol,title:row.nome,detail:`${byId ? 'Produto #'+row.id+' · ' : ''}${row.codigo} · ${row.unidade}${row.ativo ? '' : ' · Arquivado'}` };
    case 'planos':
      return { path,symbol,title:'Plano #'+row.id,detail:monthRange(row.periodoInicio,row.periodoFim)+' · Revisão #'+row.revisaoId };
    case 'previsoes':
      return { path,symbol,title:`Previsão #${row.id} · ${label(row.metodo)}`,
        detail:`${row.tipoSerie === 'VENDAS' ? 'Vendas' : 'Consumo'} · Treino até ${month(row.ultimoPeriodoTreino)} · ${row.horizonteMeses} ${row.horizonteMeses === 1 ? 'mês' : 'meses'}` };
    case 'cenarios':
      return { path,symbol,title:row.nome,detail:`Cenário #${row.id} · ${label(row.tipo)} · Previsão #${row.execucaoId}` };
  }
}

export function searchButton() {
  const mac = /Mac|iPhone|iPad/.test(navigator.platform);
  const key = mac ? '⌘ K' : 'Ctrl K';
  return `<button type="button" class="search-trigger" aria-haspopup="dialog"
    aria-keyshortcuts="Control+k Meta+k" title="Pesquisa global (${key})">
    ${icon('search',19)}<span>Pesquisar</span><kbd aria-hidden="true">${key}</kbd><span class="visually-hidden">Pesquisa global</span></button>`;
}

export function mountSearch(trigger, { api, pages, prepare, open }) {
  const scopes = Object.keys(types).filter(type => pages.some(([key]) => key === type));
  const dialog = document.createElement('dialog');
  dialog.className = 'global-search';
  dialog.setAttribute('aria-label','Pesquisa global');
  dialog.innerHTML = `<div class="search-box">
    ${icon('search',23)}
    <input role="combobox" aria-label="Pesquisar na NexoPlan" aria-autocomplete="list" aria-expanded="true"
      aria-controls="search-results" placeholder="Pesquisar na NexoPlan" type="text" enterkeyhint="go"
      maxlength="160" spellcheck="false" autocomplete="off" autofocus>
    <button type="button" class="search-clear" hidden>Limpar</button>
    <button type="button" class="close" aria-label="Fechar pesquisa">×</button>
  </div>
  <div class="search-scopes" role="group" aria-label="Filtrar resultados">
    <button type="button" data-scope="todos">Tudo</button>
    ${scopes.map(type => `<button type="button" data-scope="${type}">${types[type][0]}</button>`).join('')}
  </div>
  <div class="visually-hidden" role="status" aria-live="polite"></div>
  <div id="search-results" role="listbox" aria-label="Resultados da pesquisa"></div>
  <div class="search-feedback" hidden></div>
  <footer><span><kbd>↑</kbd> <kbd>↓</kbd> Navegar</span><span><kbd>Enter</kbd> Abrir</span><span><kbd>Esc</kbd> Fechar</span></footer>`;
  document.body.append(dialog);
  const input = dialog.querySelector('input');
  const results = dialog.querySelector('[role=listbox]');
  const filters = dialog.querySelectorAll('[data-scope]');
  const clear = dialog.querySelector('.search-clear');
  const feedback = dialog.querySelector('.search-feedback');
  const live = dialog.querySelector('[role=status]');
  const events = new AbortController();
  const { signal } = events;
  let scope = 'todos', page = 0, items = [], active = -1;
  let request, timer, waitingForEnter = false;

  function cancel() {
    clearTimeout(timer);
    request?.abort();
    request = null;
    waitingForEnter = false;
  }
  function close() {
    cancel();
    dialog.close();
    input.value = '';
    items = [];
    results.replaceChildren();
    live.textContent = '';
  }
  function show() {
    if (dialog.open) { input.focus(); input.select(); return; }
    if (document.querySelector('dialog[open]')) return;
    prepare();
    scope = 'todos';
    page = 0;
    dialog.showModal();
    input.focus();
    refresh();
  }
  function highlight(index, scroll = false) {
    const current = results.querySelector('[aria-selected=true]');
    current?.setAttribute('aria-selected','false');
    const next = results.querySelector(`[data-index="${index}"]`);
    active = next ? index : -1;
    if (!next) return input.removeAttribute('aria-activedescendant');
    next.setAttribute('aria-selected','true');
    input.setAttribute('aria-activedescendant',next.id);
    if (scroll) next.scrollIntoView({block:'nearest'});
  }
  function choose(index) {
    const item = items[index];
    if (!item) return;
    if (item.path) {
      close();
      open(item.path);
    } else {
      scope = item.scope;
      page = item.page;
      input.focus();
      refresh();
    }
  }
  function message(text, retry = false) {
    feedback.hidden = !text;
    feedback.textContent = text;
    live.textContent = text;
    if (retry) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'btn small';
      button.textContent = 'Tentar novamente';
      button.onclick = () => { input.focus();refresh(); };
      feedback.append(button);
    }
  }
  function group(title, rows) {
    if (!rows.length) return '';
    return `<div class="search-group" role="group" aria-label="${esc(title)}">
      <div class="search-group-title" aria-hidden="true">${esc(title)}</div>
      ${rows.map(row => {
        const i = items.push(row) - 1;
        return `<div id="search-hit-${i}" role="option" aria-selected="false" data-index="${i}">
          ${icon(row.symbol,19)}<span><strong>${esc(row.title)}</strong>${row.detail ? `<small>${esc(row.detail)}</small>` : ''}</span>
          ${icon('arrow',17)}</div>`;
      }).join('')}</div>`;
  }

  function draw(shortcuts, data, {type,text}) {
    items = [];
    let html = group(input.value.trim() ? 'Páginas' : 'Acesso rápido', shortcuts);
    const byId = /^#\d+$/.test(text);
    const order = byId ? ['planos','previsoes','cenarios','produtos'] : scopes;
    for (const key of order) {
      const match = data[key];
      if (!match || !scopes.includes(key)) continue;
      const title = types[key][0];
      const rows = match.items.map(row => record(key,row,byId));
      if (match.mais) rows.push({scope:key, page:type === 'todos' ? 0 : page + 1,
        title:type === 'todos' ? 'Ver mais '+title.toLowerCase() : 'Página seguinte', symbol:'list'});
      if (page) rows.push({scope:key,page:page - 1,title:'Página anterior',symbol:'undo'});
      html += group(page ? title+' · Página '+(page+1) : title,rows);
    }
    results.innerHTML = html;
    results.scrollTop = 0;
    highlight(0);
    const count = items.filter(item => item.path).length;
    if (!items.length) message(text ? 'Sem resultados. Experimenta outro nome, código ou número.' : 'Não há registos nesta categoria.');
    else {
      message('');
      live.textContent = count === 1 ? '1 resultado' : count + ' resultados apresentados';
    }
  }

  function refresh(delay = 0) {
    cancel();
    clear.hidden = !input.value;
    for (const button of filters) button.setAttribute('aria-pressed',String(button.dataset.scope === scope));
    const query = searchQuery(input.value,scope);
    const shortcuts = scope === 'todos' && !page ? searchPages(pages,input.value) : [];
    const search = query.type === 'todos' ? Boolean(query.text) : scopes.includes(query.type);
    results.setAttribute('aria-busy',String(search));
    if (!search || shortcuts.length) draw(shortcuts,{},query);
    else {
      items = [];
      results.replaceChildren();
      highlight(-1);
      message('A pesquisar…');
    }
    if (!search) return;
    const controller = new AbortController();
    request = controller;
    timer = setTimeout(async () => {
      const params = new URLSearchParams({texto:query.text, tipo:query.type, page});
      try {
        const response = await api.request('/pesquisa?'+params,{signal:controller.signal});
        const data = await response.json();
        if (controller.signal.aborted) return;
        const selected = items[active]?.path;
        draw(shortcuts,data,query);
        if (selected) highlight(items.findIndex(item => item.path === selected));
        if (waitingForEnter) choose(active);
      } catch {
        if (!controller.signal.aborted) message('Não foi possível pesquisar os registos.',true);
      } finally {
        if (request === controller) {
          request = null;
          waitingForEnter = false;
          results.setAttribute('aria-busy','false');
        }
      }
    },delay);
  }

  trigger.addEventListener('click',show,{signal});
  // A form requested just before Ctrl+K may finish loading after the search opens.
  document.addEventListener('beforetoggle',event => {
    if (dialog.open && event.newState === 'open' && event.target !== dialog && event.target.matches('dialog')) close();
  },{capture:true,signal});
  document.addEventListener('keydown',event => {
    if (!trigger.hasAttribute('aria-keyshortcuts') || event.defaultPrevented ||
        !(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey || event.isComposing ||
        event.key.toLowerCase() !== 'k') return;
    event.preventDefault();
    if (!event.repeat) show();
  },{signal});
  window.addEventListener('hashchange',close,{signal});
  window.addEventListener('pagehide',close,{signal});
  dialog.addEventListener('cancel',event => { event.preventDefault(); close(); });
  dialog.addEventListener('click',event => {
    if (event.target === dialog) close();
  });
  dialog.querySelector('.close').onclick = close;
  clear.onclick = () => { input.value = ''; input.focus(); page = 0; refresh(); };
  for (const button of filters) button.onclick = () => {
    scope = button.dataset.scope;
    page = 0;
    input.focus();
    refresh();
  };
  input.oninput = () => { page = 0; refresh(170); };
  input.onkeydown = event => {
    if (event.isComposing) return;
    if (event.key === 'Enter') {
      event.preventDefault();
      if (active >= 0) choose(active);
      else if (request) waitingForEnter = true;
    } else if (items.length && ['ArrowDown','ArrowUp'].includes(event.key)) {
      event.preventDefault();
      highlight((active + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length,true);
    }
  };
  results.onpointermove = event => {
    const row = event.target.closest('[data-index]');
    if (event.pointerType === 'mouse' && row && Number(row.dataset.index) !== active) highlight(Number(row.dataset.index));
  };
  results.onclick = event => {
    const row = event.target.closest('[data-index]');
    if (row) choose(Number(row.dataset.index));
  };
  return {dispose() { events.abort();close();dialog.remove(); }};
}
