import { latestAlertSummary } from './alerts.mjs';
import { date, esc, icon } from './ui.mjs';

const types = {
  CICLO: ['calendar','Etapa atribuída','Ciclo','ciclos'],
  CICLOPRAZO: ['calendar','Etapa a concluir nos próximos 7 dias','Ciclo','ciclos'],
  CICLOATRASO: ['calendar','Etapa em atraso','Ciclo','ciclos'],
  TAREFA: ['calendar','Tarefa atribuída','Tarefa','calendario'],
  URGENTE: ['calendar','Tarefa a concluir nos próximos 7 dias','Tarefa','calendario'],
  VENCIDA: ['calendar','Tarefa em atraso','Tarefa','calendario'],
  PRAZO: ['calendar', 'Compromisso nos próximos dias', 'Agenda', 'calendario'],
  ATRASO: ['calendar', 'Compromisso em atraso', 'Agenda', 'calendario'],
  APROVACAO: ['layers', 'Aguarda a tua aprovação', 'Revisão', 'revisao'],
  DEVOLUCAO: ['undo', 'Devolvida para correção', 'Revisão', 'revisao'],
  PLANO: ['check', 'Novo plano publicado', 'Plano', 'plano'],
  ANALISE: ['chart', 'Análise Inteligente concluída', 'Avaliação', 'analise'],
  IMPORTACAO: ['upload', 'Importação com erros', 'Lote', 'lote'],
};

export function inboxButton() {
  return `<div class="inbox">
    <button type="button" class="btn icon-button inbox-toggle" aria-label="Notificações" title="Notificações" aria-expanded="false" aria-controls="inbox-panel">
      ${icon('bell', 20)}<span class="inbox-count" aria-hidden="true" hidden></span>
    </button>
    <section id="inbox-panel" aria-label="Centro de notificações" hidden>
      <div class="inbox-head"><h2>Notificações</h2><button class="close" type="button" aria-label="Fechar notificações" data-close>×</button></div>
      <div class="inbox-tools">
        <button type="button" data-filter="all" aria-pressed="true">Todas</button>
        <button type="button" data-filter="unread" aria-pressed="false">Por ler</button>
        <button type="button" data-read-all hidden>Marcar todas como lidas</button>
      </div>
      <p class="inbox-status" role="status"></p>
      <div class="inbox-list"></div>
      <div class="inbox-pages" hidden>
        <button type="button" class="btn small" data-step="-1">Anterior</button>
        <span></span><button type="button" class="btn small" data-step="1">Seguinte</button>
      </div>
      <a class="inbox-alerts" href="#/alertas">Centro de alertas →<small></small></a>
    </section>
  </div>`;
}

export function noticeLink(item) {
  const meeting = item.reuniaoId && ['PRAZO','ATRASO'].includes(item.tipo);
  const [symbol, title, source, route] = meeting
    ? ['calendar', item.tipo==='PRAZO'?'Reunião S&amp;OP nos próximos dias':'Reunião S&amp;OP por concluir','Reunião','calendario']
    : types[item.tipo];
  const path = item.reuniaoId ? 'calendario?reuniao='+encodeURIComponent(item.reuniaoId) : route+'/'+encodeURIComponent(item.referencia);
  return `<a class="inbox-item" href="#/${path}" data-type="${item.tipo}" ${item.lida ? '' : `data-unread="${esc(item.chave)}"`}>
    <span class="inbox-symbol">${icon(symbol, 19)}</span>
    <span class="inbox-copy"><strong>${title}</strong>
      <span>${source} #${esc(item.referencia)} · ${esc(item.detalhe)}</span>
      <time datetime="${esc(item.ocorridoEm)}">${esc(date(item.ocorridoEm))}</time>
    </span>
    ${item.lida ? icon('chevron', 15) : '<span class="inbox-dot"><span class="visually-hidden">Por ler</span></span>'}
  </a>`;
}

export function mountInbox(host, { api, userId, notify, closeMenu, resetSession }) {
  const toggle = host.querySelector('.inbox-toggle'), count = host.querySelector('.inbox-count');
  const panel = host.querySelector('#inbox-panel'), list = host.querySelector('.inbox-list');
  const status = host.querySelector('.inbox-status'), all = host.querySelector('[data-read-all]');
  const pages = host.querySelector('.inbox-pages');
  const listeners = new AbortController();
  const { signal } = listeners;
  let unread = false, page = 0, version = 0, lastCheck = 0, activeAt = Date.now(), saving = false;

  function close(focus = false) {
    if (panel.hidden) return;
    panel.hidden = true;
    toggle.setAttribute('aria-expanded', 'false');
    list.replaceChildren();
    pages.hidden = true;
    if (focus) toggle.focus({ preventScroll: true });
  }
  function showCount(total) {
    count.textContent = total > 99 ? '99+' : String(total);
    count.hidden = !total;
    toggle.setAttribute('aria-label', total ? `Notificações, ${total} por ler` : 'Notificações');
    all.hidden = !total;
  }
  async function refresh() {
    if (signal.aborted) return;
    const request = ++version, summary = panel.hidden;
    lastCheck = Date.now();
    if (!summary) {
      status.textContent = 'A atualizar…';
      list.replaceChildren();
      pages.hidden = true;
      host.querySelectorAll('[data-filter]').forEach(btn =>
        btn.setAttribute('aria-pressed', String((btn.dataset.filter === 'unread') === unread)));
    }
    try {
      const result = await api.get(summary ? '/notificacoes?resumo=true' : `/notificacoes?page=${page}&naoLidas=${unread}`);
      if (request !== version || signal.aborted) return;
      if (result.utilizadorId !== userId) { resetSession();return; }
      showCount(result.naoLidas);
      if (panel.hidden || summary) return;
      if (!result.items.length && page) { page = 0;return refresh(); }
      status.textContent = result.items.length ? '' : unread ? 'Não tens notificações por ler.' : 'Ainda não tens notificações.';
      list.innerHTML = result.items.map(noticeLink).join('');
      list.scrollTop = 0;
      pages.hidden = !page && !result.mais;
      pages.querySelector('span').textContent = `Página ${page + 1}`;
      pages.querySelector('[data-step="-1"]').disabled = !page;
      pages.querySelector('[data-step="1"]').disabled = !result.mais;
    } catch {
      if (request !== version || signal.aborted) return;
      if (!panel.hidden) status.innerHTML = 'Não foi possível carregar as notificações. <button type="button" class="btn small" data-retry>Tentar novamente</button>';
    }
  }
  async function mark(key) {
    if (saving && !key) return;
    if (!key) { saving = true;all.disabled = true; }
    try {
      await api.send('/notificacoes/leituras', { utilizadorId: userId, ...(key ? { chave: key } : { todas: true }) });
      if (signal.aborted) return;
      if (!key) {
        page = 0;
        if (!panel.hidden) panel.querySelector('[aria-pressed=true]').focus();
      }
      await refresh();
    } catch {
      if (!signal.aborted) notify('Não foi possível guardar a leitura. Volta a tentar.', 'error');
    } finally {
      if (!key) { saving = false;all.disabled = false; }
    }
  }
  host.addEventListener('click', event => {
    const target = event.target.closest('button,a');
    if (!target) return;
    if (target === toggle) {
      if (!panel.hidden) { close();return; }
      closeMenu();
      const opening = version + 1;
      const preview = panel.querySelector('.inbox-alerts small');
      preview.textContent = '';
      // The inbox stays usable if the optional monitoring summary is unavailable.
      latestAlertSummary(api).then(text => {
        if (!signal.aborted && !panel.hidden && opening === version) preview.textContent = text;
      }).catch(() => {});
      page = 0;unread = false;
      panel.hidden = false;
      toggle.setAttribute('aria-expanded', 'true');
      refresh();
    } else if (target.hasAttribute('data-close')) close(true);
    else if (target === all) mark();
    else if (target.dataset.filter) {
      page = 0;unread = target.dataset.filter === 'unread';refresh();
    } else if (target.dataset.step || target.hasAttribute('data-retry')) {
      page += Number(target.dataset.step || 0);
      panel.querySelector('[aria-pressed=true]').focus();
      refresh();
    } else if (target.matches('a')) {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      close(true);
      if (target.dataset.unread) mark(target.dataset.unread);
      location.hash = target.hash;
    }
  }, { signal });
  for (const type of ['pointerdown', 'focusin']) {
    document.addEventListener(type, e => { if (!host.contains(e.target)) close(); }, { signal });
  }
  host.addEventListener('keydown', e => { if (e.key === 'Escape') close(true); }, { signal });
  window.addEventListener('hashchange', () => close(), { signal });

  // Refresh during use only. An idle tab must not keep the session alive.
  function check() {
    if (!document.hidden && panel.hidden && Date.now() - lastCheck >= 30000) refresh();
  }
  function activity() { activeAt = Date.now();check(); }
  for (const type of ['pointerdown', 'keydown', 'scroll']) {
    document.addEventListener(type, activity, { signal, passive: true });
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) close();else activity();
  }, { signal });
  const timer = setInterval(() => { if (Date.now() - activeAt < 60000) check(); }, 30000);
  refresh();
  return { refresh, close, dispose() { clearInterval(timer);listeners.abort(); } };
}
