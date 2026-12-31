import './validation.mjs';
import { mountOverview, loadOverview } from './overview.mjs';
import { closeDrafts, formDraft } from './drafts.mjs';
import { sectionLinks } from './compact-tables.mjs';
import { pendingEdits } from './pending-edits.mjs';
import { installPickers } from './picker.mjs';
import { Api, ApiError } from './api.mjs';
import { esc, date, month, quantity as q, factorValue, revisionCaption, label, badge, icon, button as b, field, input, select, role, lastMonth, independent, productThumbnail, memberAvatar } from './ui.mjs';
import { forecastPreset, modelDetail } from './model-comparison.mjs';
import { inboxButton, mountInbox } from './notifications.mjs';
import { searchButton, mountSearch } from './search.mjs';
import { mountShortcuts } from './shortcuts.mjs';
import { mountGuide } from './guide.mjs';
import { mountTables } from './table-controls.mjs';
import { loadTables, personaliseTables, saveSort } from './table-preferences.mjs';
import { createChartControls } from './chart-controls.mjs';
import { accountAvatar, accountPage, mountAccountPage, closePasswordEditor, requireCurrentPassword } from './profile.mjs';
import { themeButton } from './theme.mjs';
import { createMotionController, revealContent } from './motion.mjs';
import { startBusyFeedback } from './busy.mjs';
import { createDisclosureController } from './disclosure.mjs';
import { mountInsightPage } from './insight.mjs';

const wordmark = '<svg class="wordmark" width="96" height="40" viewBox="0 -2 96 40" aria-hidden="true"><use href="/assets/atlas.svg#atlas"/></svg>';
const brandLink = `<a class="brand" href="#/visao" aria-label="Atlas">${wordmark}</a>`;
const motion = createMotionController();
installPickers();
const disclosures = createDisclosureController({ shouldAnimate: motion.allowed });

// Keep definitions in the top layer so tables and disclosure animations cannot clip them.
let preview;
let helpAnchor;
document.addEventListener('beforetoggle', event => {
  const box = event.target;
  if (!box.matches('.term-definition')) return;
  if (event.newState === 'closed') {
    if (preview === box) preview = null;
    return;
  }
  const rect = box.previousElementSibling.getBoundingClientRect();
  helpAnchor = rect;
  const below = rect.bottom + 160 < window.innerHeight;
  box.style.left = Math.max(12, Math.min(rect.left, document.documentElement.clientWidth - 292)) + 'px';
  box.style.top = below ? rect.bottom + 'px' : 'auto';
  box.style.bottom = below ? 'auto' : window.innerHeight - rect.top + 'px';
}, true);
document.addEventListener('pointerover', event => {
  const trigger = event.target.closest('.term-help');
  if (event.pointerType !== 'mouse' || !trigger || trigger.contains(event.relatedTarget)) return;
  const box = trigger.popoverTargetElement;
  if (!box || box.matches(':popover-open')) return;
  box.showPopover();
  preview = box;
});
document.addEventListener('pointerout', event => {
  if (!preview) return;
  const next = event.relatedTarget;
  if (!preview.previousElementSibling?.contains(next)) preview.hidePopover();
});
document.addEventListener('click', event => {
  // Mouse clicks must never pin the preview. Keep native activation for touch and keyboard.
  const trigger = event.target.closest('.term-help');
  if (trigger && (event.pointerType === 'mouse' || (preview && trigger === preview.previousElementSibling))) {
    event.preventDefault();
  }
});
document.addEventListener('beforetoggle', event => {
  const panel = event.target;
  if (!panel.matches('.plan-choices') || event.newState !== 'open') return;
  const trigger = panel.previousElementSibling.getBoundingClientRect();
  const width = Math.min(232, document.documentElement.clientWidth - 24);
  panel.style.left = Math.max(12, Math.min(trigger.right - width, document.documentElement.clientWidth - width - 12)) + 'px';
  const below = trigger.bottom + 188 < window.innerHeight || trigger.top < 188;
  panel.style.top = below ? trigger.bottom + 6 + 'px' : 'auto';
  panel.style.bottom = below ? 'auto' : window.innerHeight - trigger.top + 6 + 'px';
}, true);
document.addEventListener('click', event => {
  event.target.closest('.plan-choices:popover-open')?.hidePopover();
}, true);
function closeTermHelp() {
  document.querySelector('.plan-choices:popover-open')?.hidePopover();
  document.querySelector('.term-definition:popover-open')?.hidePopover();
}
window.addEventListener('resize', closeTermHelp);
document.addEventListener('scroll', () => {
  document.querySelector('.plan-choices:popover-open')?.hidePopover();
  const box = document.querySelector('.term-definition:popover-open');
  if (!box) return;
  // Focus can scroll the page before activation, but dispatch scroll after opening.
  const rect = box.previousElementSibling.getBoundingClientRect();
  if (rect.top !== helpAnchor.top || rect.left !== helpAnchor.left) box.hidePopover();
}, true);

const api = new Api();
const edits = pendingEdits();
const root = document.querySelector('#app');
const modal = document.querySelector('#modal');
let photoRevision = 0;
const productViewPreference = 'nexoplan.catalogue.view';
const state = { user: null, pages: {}, compareIds: [], comparison: null, productView: 'list' };
try {
  if (localStorage.getItem(productViewPreference) === 'gallery') state.productView = 'gallery';
} catch { /* The catalogue still works when browser storage is unavailable. */ }
const writer = () => role(state.user, 'ADMIN', 'PLANEADOR');
const internal = () => role(state.user, 'ADMIN', 'PLANEADOR', 'COMERCIAL', 'APROVADOR');
const approver = () => role(state.user, 'APROVADOR');
let epoch = 0, dialogContext = null, noticeTimer;
let inbox, search, guide, shortcuts;
let disposeInsight = () => {};
let disposeCharts = () => {};
let activeChartPoint = null, touchedChartPoint = null;
function hideChartTooltip() {
  if (!activeChartPoint) return;
  const tip = activeChartPoint.closest('.chart')?.querySelector('.chart-tooltip');
  if (tip) tip.hidden = true;
  activeChartPoint.removeAttribute('aria-describedby');
  activeChartPoint = touchedChartPoint = null;
}
function showChartTooltip(point) {
  if (!point?.isConnected || activeChartPoint === point) return;
  hideChartTooltip();
  const chart = point.closest('.chart'), tooltip = chart.querySelector('.chart-tooltip');
  const model = JSON.parse(chart.dataset.chartModel);
  const index = Number(point.dataset.resultMonth);
  tooltip.querySelector('.chart-tooltip-period').textContent = month(model.periods[index]);
  const traces = chart.querySelectorAll('[data-key-index]');
  tooltip.querySelector('.chart-tooltip-rows').innerHTML = model.series.map((series, i) =>
    traces[i].getAttribute('aria-pressed') === 'false' && !traces[i].disabled ? '' :
    `<div class="chart-tooltip-row" data-series="${esc(series.name)}"><span class="chart-tooltip-series"><i class="line-${i}"></i><span>${esc(series.name)}</span></span><strong class="chart-tooltip-value">${esc(q(series.values[index]))}</strong></div>`
  ).join('');
  activeChartPoint = point;
  tooltip.hidden = false;
  point.setAttribute('aria-describedby', tooltip.id);
  // Place exact values beside the selected month, keeping its markers visible.
  const box = chart.getBoundingClientRect(), band = point.getBoundingClientRect();
  const x = band.left + band.width / 2 - box.left;
  const left = x < box.width / 2 ? x + 14 : x - tooltip.offsetWidth - 14;
  tooltip.style.left = Math.max(6, Math.min(box.width - tooltip.offsetWidth - 6, left)) + 'px';
  tooltip.style.top = Math.max(6, Math.min(band.top - box.top, box.height - tooltip.offsetHeight - 6)) + 'px';
}

const routes = [
  ['visao', 'Visão geral', 'home', () => true], ['produtos', 'Produtos', 'box', () => true],
  ['importacoes', 'Importações', 'upload', internal], ['qualidade', 'Qualidade', 'chart', internal], ['previsoes', 'Previsões', 'trend', internal],
  ['backtests', 'Comparar modelos', 'chart', internal], ['cenarios', 'Cenários', 'layers', internal],
  ['planos', 'Planos publicados', 'check', () => true], ['monitorizacao', 'Monitorização', 'chart', () => true],
  ['financeiro', 'Planeamento financeiro', 'chart', internal], ['stocks', 'Stocks e aprovisionamento', 'box', internal], ['capacidade', 'Capacidade', 'layers', internal], ['calendario', 'Calendário', 'calendar', () => true],
  ['alertas', 'Alertas', 'bell', () => true],
  ['equipa', 'Equipa', 'people', () => role(state.user, 'ADMIN')],
  ['abcxyz', 'Análise ABC/XYZ', 'chart', internal],
  ['ciclos', 'Ciclos S&OP', 'calendar', internal],
  ['atividade', 'Histórico de atividade', 'calendar', () => true],
  ['conta', 'A minha conta', 'people', () => true],
];
const aliases = { simulador: 'cenarios', lote: 'importacoes', previsao: 'previsoes', backtest: 'backtests', cenario: 'cenarios', revisao: 'cenarios', plano: 'planos', avaliacao: 'monitorizacao', analise: 'monitorizacao' };
const route = () => {
  const url = new URL(location.hash.slice(1) || '/visao', location.origin);
  const [name, id] = url.pathname.replace(/^\//, '').split('/');
  return { name: name || 'visao', id, params: url.searchParams };
};
const navigate = path => { if (location.hash === '#/' + path) render(); else location.hash = '#/' + path; };
function notify(text, tone = 'default') {
  const box = document.querySelector('#notice');
  box.classList.toggle('error', tone === 'error');
  box.classList.toggle('success', tone === 'success');
  box.toggleAttribute('data-motion-feedback', motion.allowed());
  box.querySelector('.notice-symbol').innerHTML = icon(tone === 'success' ? 'check' : 'info', 20);
  box.querySelector('.notice-message').textContent = text;
  box.querySelector('.notice-dismiss').innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="m6 6 12 12M6 18 18 6"/></svg>';
  box.classList.add('visible');
  clearTimeout(noticeTimer);
  motion.acknowledge(box);
  scheduleNoticeDismissal();
}
function scheduleNoticeDismissal() {
  const box = document.querySelector('#notice');
  if (box.matches(':hover') || box.contains(document.activeElement)) return;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => box.classList.remove('visible'), 6500);
}
const notice = document.querySelector('#notice');
notice.addEventListener('pointerenter', () => clearTimeout(noticeTimer));
notice.addEventListener('focusin', () => clearTimeout(noticeTimer));
notice.addEventListener('pointerleave', scheduleNoticeDismissal);
notice.addEventListener('focusout', () => queueMicrotask(scheduleNoticeDismissal));
notice.querySelector('.notice-dismiss').addEventListener('click', () => {
  clearTimeout(noticeTimer);
  notice.classList.remove('visible');
  document.querySelector('#conteudo')?.focus({ preventScroll: true });
});
let activationToken = '';
const activationRequested = () => /^#\/ativar(?:\?|$)/.test(location.hash);
function activationView(loggedIn = false) {
  const query = new URLSearchParams(location.hash.split('?')[1] || '');
  if (query.has('token')) {
    activationToken = query.get('token') || '';
    history.replaceState(null, '', '#/ativar');
  }
  document.title = 'Ativar conta • Atlas';
  const entry = root.querySelector('.login-entry');
  if (loggedIn) {
    entry.innerHTML = `<h1>Já tens uma sessão iniciada</h1>
      <p class="login-welcome">Termina sessão para ativar outra conta.</p>
      <p class="login-help">${b('Terminar sessão', 'logout', '', 'primary')}</p>
      <p class="login-help"><a href="/#/visao">Voltar à aplicação</a></p>`;
    entry.querySelector('a').addEventListener('click', event => {
      event.preventDefault();
      history.replaceState(null, '', '#/visao');
      location.reload();
    });
    return;
  }
  entry.innerHTML = `
    <h1>Escolhe a tua palavra-passe</h1>
    <p class="login-welcome">A tua palavra-passe é pessoal. Não a partilhes com o administrador.</p>
    ${activationToken ? `<form id="activation-form">
      ${field('Nova palavra-passe', input('password', 'password', '', 'required minlength="12" maxlength="72" autocomplete="new-password"'), 'Pelo menos 12 caracteres e até 72 bytes UTF-8.')}
      ${field('Confirmar palavra-passe', input('confirmacao', 'password', '', 'required minlength="12" maxlength="72" autocomplete="new-password"'))}
      <div class="form-error" role="alert"></div>
      <button type="submit" class="btn primary">Ativar conta ${icon('arrow', 19)}</button>
    </form>` : '<p class="login-help">Abre o convite que recebeste do administrador. Se já não o tiveres, pede um novo convite.</p>'}
    <p class="login-help"><a href="#/visao">Voltar ao início de sessão</a></p>`;
}
function showInvitation(invite) {
  const url = new URL('/', location.origin);url.hash = '/ativar?token=' + encodeURIComponent(invite.token);
  modal.innerHTML = `<div class="modal-head"><h2 id="modal-title">Convite preparado</h2><button type="button" class="close" data-action="close-dialog" aria-label="Fechar">×</button></div>
    <div class="invitation-content"><p>Envia este endereço em privado a <strong>${esc(invite.utilizador.nome)}</strong> para definir a palavra-passe.</p>
      ${field('Endereço de ativação', `<textarea name="invitationLink" rows="3" readonly spellcheck="false">${esc(url.href)}</textarea>`)}
      ${b('Copiar endereço', 'copy-invitation')}
      <div class="invitation-meta">
        <p>Válido até <strong>${esc(new Date(invite.expiraEm).toLocaleString('pt-PT'))}</strong>.</p>
        <small>Copia o endereço antes de fechar. Podes gerar outro na ficha do utilizador.</small>
      </div>
    </div>
    <div class="form-actions invitation-actions">${b('Concluir', 'close-dialog')}</div>`;
  openDialog();
  modal.querySelector('[name=invitationLink]').focus();
}
function logoutView(message = '', loggedIn = false) {
  api.resetSession();
  shortcuts?.dispose();shortcuts=null;
  guide?.dispose(); guide = null;
  search?.dispose();search = null;
  closeDrafts();
  edits.clear();
  inbox?.dispose();inbox = null;
  disposeTables();
  disposeInsight();disposeInsight = () => {};
  disposeCharts();disposeCharts = () => {};
  hideChartTooltip();
  document.title = 'Entrar • Atlas';
  const { productView } = state;
  epoch++;for (const key of Object.keys(state)) delete state[key];Object.assign(state, { user: null, pages: {}, compareIds: [], comparison: null, productView });
  closeDialog();
  root.innerHTML = `<main id="conteudo" class="login" tabindex="-1">
    <section class="login-panel" aria-labelledby="login-title">
      <div class="login-panel-header">${brandLink}${themeButton()}</div>
      <div class="login-entry">
        <h1 id="login-title">Entrar na aplicação</h1>
        <p class="login-welcome">Acede ao espaço de planeamento da tua equipa.</p>
        <form id="login-form">
          ${field('Email', input('email', 'email', '', 'required maxlength="254" autocomplete="username" placeholder="nome@empresa.pt"'))}
          ${field('Palavra-passe', input('password', 'password', '', 'required maxlength="200" autocomplete="current-password" placeholder="A tua palavra-passe"'))}
          <div class="form-error" role="alert">${esc(message)}</div>
          <button class="btn primary" type="submit">Entrar ${icon('arrow', 19)}</button>
        </form>
        <p class="login-help">Precisas de acesso?<br><span>Contacta o administrador da equipa.</span></p>
      </div>
      <div class="login-panel-footer"><span>Planeamento estratégico</span><span>S&amp;OP</span></div>
    </section>
    <section class="login-story" aria-labelledby="login-story-title">
      <div class="login-copy">
        <h2 id="login-story-title">Da procura<br><em>à decisão.</em></h2>
        <p>Compara previsões, ajusta cenários e acompanha os resultados da tua equipa.</p>
      </div>
      <svg class="login-art" viewBox="0 0 760 340" fill="none" aria-hidden="true">
        <g stroke="currentColor" opacity=".19"><path d="M0 50h760M0 125h760M0 200h760M0 275h760"/>
        <path stroke-dasharray="3 5" d="M130 0v340M380 0v340M630 0v340"/></g>
        <path class="trail" stroke="var(--dim-band)" opacity=".75" stroke-width="2.5" stroke-dasharray="8 8" d="M-5 178C120 178 140 40 263 125S451 264 542 172 703 155 765 88"/>
        <path class="trail" stroke="var(--amber)" stroke-width="4" d="M-5 265Q65 263 130 200T380 125Q448 73 519 114T630 169Q700 186 765 111"/>
        <path class="trail" stroke="var(--leaf)" stroke-width="5" d="M-5 286Q75 217 130 246T380 188C490 118 504 50 630 50H765"/>
        <g stroke="var(--band)" stroke-width="4"><g fill="var(--leaf)"><rect x="121" y="237" width="18" height="18"/><rect x="371" y="179" width="18" height="18"/><rect x="621" y="41" width="18" height="18"/></g><g fill="var(--amber)"><circle cx="130" cy="200" r="10"/><circle cx="380" cy="125" r="10"/><circle cx="630" cy="169" r="10"/></g></g>
      </svg>
    </section>
  </main>`;
  if (activationRequested()) activationView(loggedIn);
}
function shell() {
  const navLink = key => {
    const entry = routes.find(r => r[0] === key);
    if (!entry?.[3]()) return '';
    const content = `<span>${entry[1]}</span>`;
    return `<a class="nav-link" href="#/${entry[0]}" data-nav="${entry[0]}"><span class="nav-label">${content}</span><span class="nav-selection" aria-hidden="true">${content}</span></a>`;
  };
  const groups = [
    ['Dados', ['produtos', 'importacoes', 'qualidade']],
    ['Planeamento', ['previsoes', 'cenarios', 'planos', 'ciclos']],
    ['Operações', ['capacidade', 'stocks', 'abcxyz', 'financeiro']],
    ['Resultados', ['monitorizacao', 'alertas']]
  ];
  root.innerHTML = `<div class="shell">
    <header class="app-header">
      <div class="topbar">
        ${brandLink}
        <span class="workspace-label">Planeamento estratégico</span>
        <div class="account">
          ${searchButton()}
          ${themeButton({ compact: true })}
          <a class="btn icon-button calendar-link" href="#/calendario" data-nav="calendario" aria-label="Calendário" title="Calendário">${icon('calendar',18)}</a>
          ${inboxButton()}
          <div class="nav-group profile-menu">
            <button type="button" class="nav-trigger account-link" aria-expanded="false" aria-controls="profile-links">
              ${accountAvatar(state.user, photoRevision)}<span class="account-name">${esc(state.user.nome)}</span><span class="visually-hidden">Menu do perfil</span>${icon('chevron',14)}
            </button>
            <div class="nav-dropdown" id="profile-links">
              <a href="#/conta" data-nav="conta">A minha conta</a>
              <button type="button" data-guide-start>Guia da Atlas ${icon('arrow',16)}</button>
              <button type="button" data-shortcuts aria-haspopup="dialog">Atalhos de teclado <kbd aria-hidden="true">?</kbd></button>
              <a href="#/atividade" data-nav="atividade">Histórico de atividade</a>
              ${role(state.user, 'ADMIN') ? '<a href="#/equipa" data-nav="equipa">Equipa</a>' : ''}
              <button type="button" data-action="logout">Terminar sessão ${icon('logout',16)}</button>
            </div>
          </div>
          ${b('<span></span><span></span>', 'toggle-nav', 'aria-label="Abrir navegação" aria-controls="main-navigation" aria-expanded="false"', 'nav-toggle')}
        </div>
      </div>
      <div class="sidebar"><nav id="main-navigation" aria-label="Navegação principal">
        ${navLink('visao')}
        ${groups.map(([title, keys]) => {
          const links = keys.map(navLink).join('');
          if (!links || keys.filter(k=>routes.find(r=>r[0]===k)?.[3]()).length===1) return links;
          return `<div class="nav-group"><button class="nav-trigger" aria-expanded="false" aria-controls="group-${keys[0]}">${title} ${icon('chevron',14)}</button>
            <span class="nav-stage">${title}</span><div class="nav-dropdown" id="group-${keys[0]}">${links}</div></div>`;
        }).join('')}
      </nav></div>
    </header>
    <div class="workspace">
      <div class="location-bar" role="navigation" aria-label="Localização"><strong id="breadcrumb">Visão geral</strong></div>
      <main id="conteudo" class="content" tabindex="-1"></main>
      <footer class="app-footer"><span role="img" aria-label="Atlas">${wordmark}</span><span>Planeamento estratégico de vendas e operações</span></footer>
    </div>
  </div>`;
  root.querySelectorAll('.nav-group').forEach(group=>{
    const trigger=group.querySelector('.nav-trigger');
    let leaveTimer;
    group.addEventListener('pointerenter',event=>{
      if(event.pointerType!=='mouse' || !trigger.getClientRects().length) return;
      clearTimeout(leaveTimer);
      inbox?.close();
      closeGroups(trigger);
      trigger.setAttribute('aria-expanded','true');
    });
    group.addEventListener('pointerleave',event=>{
      if(event.pointerType!=='mouse') return;
      // Allow diagonal movement from the trigger to the wider list of links.
      leaveTimer=setTimeout(()=>{
        if(!group.querySelector(':focus-visible')) trigger.setAttribute('aria-expanded','false');
      },140);
    });
  });
  inbox?.dispose();
  inbox = mountInbox(root.querySelector('.inbox'), {
    api, userId: state.user.id, notify, closeMenu: () => setNavigation(false),
    resetSession: () => logoutView('A conta mudou. Volta a entrar para continuar.')
  });
  function prepareOverlay() {
    inbox.close();
    closeGroups();
    setNavigation(false);
    hideChartTooltip();
    if (HTMLElement.prototype.hidePopover) document.querySelectorAll(':popover-open').forEach(box => box.hidePopover());
  }
  guide = mountGuide(root.querySelector('.app-header'),state.user,prepareOverlay);
  search?.dispose();
  const pages=routes.filter(([, , , allowed]) => allowed());
  async function openPage(path) {
    const hash = '#/' + path;
    const user = state.user;
    if (location.hash !== hash) {
      if (!await edits.allow() || user !== state.user) return;
      location.hash = hash;
    }
    document.querySelector('#conteudo')?.focus({preventScroll:true});
    window.scrollTo({top:0,behavior:'instant'});
  }
  shortcuts?.dispose();
  shortcuts=mountShortcuts({api,route,pages,prepare:prepareOverlay,go:openPage,notify,writer:writer()});
  search=mountSearch(root.querySelector('.search-trigger'), {
    api,pages,prepare:prepareOverlay,open:openPage
  });
}
function updateAccountPhoto(hasPhoto) {
  state.user.temFoto = hasPhoto;
  photoRevision++;
  document.querySelectorAll('[data-account-avatar]').forEach(avatar => {
    avatar.outerHTML = accountAvatar(state.user, photoRevision, avatar.classList.contains('profile-avatar'));
  });
  const remove = document.querySelector('[data-action=remove-account-photo]');
  if (remove) remove.hidden = !hasPhoto;
}
document.addEventListener('error', event => {
  const image = event.target;
  if (image instanceof HTMLImageElement && (image.hasAttribute('data-profile-photo') || image.closest('[data-inline-photo]'))) {
    image.remove();
  }
}, true);
function setNavigation(open) {
  const sidebar = document.querySelector('.sidebar');
  const change = () => {
    sidebar?.toggleAttribute('data-motion-open', open && motion.allowed());
    sidebar?.classList.toggle('open', open);
    const toggle = document.querySelector('[data-action=toggle-nav]');
    if (toggle) { toggle.setAttribute('aria-expanded', String(open));toggle.setAttribute('aria-label', open ? 'Fechar navegação' : 'Abrir navegação'); }
  };
  if (sidebar && window.innerWidth <= 1000 && sidebar.classList.contains('open') !== open) {
    disclosures.change(document.querySelector('.app-header'), change);
  } else change();
}
let disposeTables = () => {};
function applyTableFilter(key,filter){
  state.pages[key]=0;
  if(key==='products'){
    state.search=filter.busca||'';
    state.productStatus=filter.estado||'ativo';
    return render();
  }
  const current=route();
  if(['planLines','forecastLines'].includes(key)){
    for(const field of ['produto','mes','inicio','meses','exato'])current.params.delete(field);
  }
  for(const field of ['busca','desde','ate']){
    const name=`f_${key}_${field}`;
    if(filter[field])current.params.set(name,filter[field]);
    else current.params.delete(name);
  }
  navigate(current.name+(current.id?'/'+current.id:'')+(current.params.size?'?'+current.params:''));
}

async function render({ pagination, preserveFocus, navigation } = {}) {
  closeDrafts();
  edits.clear();
  disposeTables();disposeTables = () => {};
  disposeInsight();disposeInsight = () => {};
  disposeCharts();disposeCharts = () => {};
  if (!state.user) return;
  if (!document.querySelector('.shell')) shell();
  const current = route(), active = aliases[current.name] || current.name;
  if (current.name !== 'analise') delete state.insightStartId;
  if (current.name !== 'backtest') delete state.modelComparison;
  if (current.name !== 'avaliacao') delete state.assessmentCache;
  state.overviewPlan = current.params.get('plano');
  const permission = routes.find(r => r[0] === active);
  state.tableFilters = {};
  for (const [name, value] of current.params) {
    const match = /^f_([A-Za-z]+)_(busca|desde|ate)$/.exec(name);
    if (match) (state.tableFilters[match[1]] ||= {})[match[2]] = value;
  }
  const main = document.querySelector('#conteudo');const version = ++epoch;
  hideChartTooltip();
  const previousNav = document.querySelector('.sidebar .nav-link.active');
  const section = active === 'backtests' ? 'previsoes' : active;
  document.querySelectorAll('[data-nav]').forEach(el => {
    el.classList.toggle('active', el.dataset.nav === section);
    if (el.dataset.nav === section) el.setAttribute('aria-current', section === active ? 'page' : 'location');
    else el.removeAttribute('aria-current');
  });
  motion.navigateSelection(previousNav, document.querySelector('.sidebar .nav-link.active'));
  document.querySelector('#breadcrumb').textContent = permission?.[1] || 'Página';
  document.title = `${permission?.[1] || 'Página'} • Atlas`;
  if (!pagination && !preserveFocus) {
    main.innerHTML = `<div class="page-loading" role="status">
      <span class="visually-hidden">A carregar os dados…</span>
      <div aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></div>
    </div>`;
  }
  try {
    const [{createViews}] = await Promise.all([import('./views.mjs'), loadTables(state,api,notify),shortcuts.ready]);
    if(version!==epoch || !state.user)return;
    const chartLink = current.params.has('exato');
    const charts = createChartControls(state, current.params);
    let chosenPlan, fallback;
    const views = createViews({ api, state, edits,
      usePlan: id => { chosenPlan = id; }, planUnavailable: plan => { fallback = plan; }, writer, internal, approver, charts, refreshRevision: () => render(), refreshInbox: inbox.refresh });
    if (!permission || (active !== 'conta' && !views[current.name])) throw new Error('Esta página não existe. Escolhe uma opção do menu.');
    if (!permission[3]()) throw new Error('O teu perfil não tem acesso a esta área. Consulta os planos publicados e a monitorização.');
    const layout = current.name === 'visao' ? loadOverview(api) : null;
    const html = active === 'conta'
      ? accountPage(state.user, photoRevision)
      : await views[current.name](current.name === 'cenarios' ? current.params : current.id, current.params);
    const preferences = await layout;
    if (version !== epoch || !state.user) return;
    if (current.name === 'plano') chosenPlan = current.id;
    if (chosenPlan) {
      state.activePlan = chosenPlan;
      if (!current.id && current.name !== 'visao') {
        history.replaceState(history.state, '', '#/' + current.name + '/' + chosenPlan + (current.params.size ? '?' + current.params : ''));
      }
      if (fallback) notify('O plano anterior já não está disponível. Foi aberto o plano #' + fallback.id + '.');
    }
    if (chartLink && !current.params.has('exato')) history.replaceState(history.state, '', '#/' + current.name + '/' + current.id + (current.params.size ? '?' + current.params : ''));
    const scrollTop = window.scrollY;
    const interaction = pagination || preserveFocus;
    const restoreFocus = interaction && document.activeElement === interaction.trigger;
    if (typeof html === 'string') {
      main.innerHTML = html;
    } else {
      Object.assign(state, html.context);
      main.innerHTML = html.html;
      html.mount?.(main);
    }
    if (current.name === 'visao') {
      mountOverview(main.querySelector('.workbench'),preferences,api,routes.filter(([path,,,allowed])=>path!=='visao' && allowed()));
      guide.invite(main);
    }
    const initTables = container => mountTables(container, state.orders || {}, current.params.get('mes'));
    sectionLinks(main,current.name);
    disposeTables = initTables(main);
    personaliseTables(main,{api,state,notify,apply:applyTableFilter,exact:current.params.has('exato'),
      refresh:key=>render({preserveFocus:{trigger:document.activeElement,selector:`[data-preferences="${key}"] [data-custom-table]`}})});
    disposeCharts = charts.mount(main, hideChartTooltip, initTables);
    shortcuts.refresh();
    const heading = main.querySelector('h1');
    if (heading) {
      heading.id ||= 'page-title';
      main.setAttribute('aria-labelledby', heading.id);
    } else main.removeAttribute('aria-labelledby');
    if (navigation && !modal.open && !main.contains(document.activeElement)
        && (document.activeElement === document.body || document.activeElement.closest('header,nav'))) {
      main.focus({preventScroll:true});
    }
    if (active === 'conta') mountAccountPage(main, { change: disclosures.change });
    if (current.name === 'analise') {
      const start = state.insightStartId === current.id;
      delete state.insightStartId;
      disposeInsight = mountInsightPage(main, { api, assessment: state.insightAssessment, initial: state.insightReport, ...state.insightOptions, start, onComplete: inbox.refresh, settleLayout: disclosures.finish });
    }
    if (interaction) {
      window.scrollTo({ top: scrollTop, behavior: 'instant' });
      if (restoreFocus && preserveFocus) {
        main.querySelector(preserveFocus.selector)?.focus({ preventScroll: true });
      } else if (restoreFocus && pagination) {
        const controls = [...main.querySelectorAll(`[data-action="page"][data-key="${CSS.escape(pagination.key)}"]`)];
        const sameDirection = controls.find(button => Number(button.dataset.page) === pagination.nextTarget);
        const focusTarget = sameDirection?.disabled ? controls.find(button => !button.disabled) : sameDirection;
        focusTarget?.focus({ preventScroll: true });
      }
    }
  } catch (error) {
    if (version === epoch && state.user) main.innerHTML = `<div class="info error" role="alert">${esc(error.message)}</div>${b('Tentar atualizar', 'refresh')}${Object.keys(state.tableFilters).length ? b('Limpar filtros e voltar à lista', 'reset-search') : ''}`;
  }
}
api.onUnauthorized = () => { if (state.user) logoutView('A sessão terminou. Volta a entrar para continuar.'); };
let dialogTrigger;
function openDialog() {
  if (modal.open) return;
  // Freeze the input method for this opening; clicks while editing must not replay it.
  modal.toggleAttribute('data-motion-open', motion.allowed());
  dialogTrigger = document.activeElement;
  modal.showModal();
}
function closeDialog() {
  dialogContext?.draft?.close();
  if (modal.open) modal.close();modal.innerHTML = '';dialogContext = null;
}
function formError(form, error) {
  const box = form.querySelector('.form-error');
  const text = error.status === 409 && error.problem?.currentVersion !== undefined
    ? `A revisão mudou para a versão ${error.problem.currentVersion}. Fecha este formulário e atualiza os dados antes de decidir novamente. As tuas alterações não foram reenviadas.` : error.message;
  box.textContent = text;
  if (error.status === 409 && error.problem?.currentVersion !== undefined) {
    const refresh = document.createElement('button');refresh.type = 'button';refresh.className = 'btn small';refresh.dataset.action = 'refresh-stale';refresh.textContent = 'Atualizar os dados';box.append(document.createElement('br'), refresh);
  }
  box.tabIndex = -1;
  box.focus({preventScroll:true});
  revealContent(box, { block: 'nearest', animate: motion.allowed() });
}
function formHtml(kind, title, content, submit, context = {}, submitStyle = 'primary', extraAction = '') {
  hideChartTooltip();
  dialogContext = { kind, ...context };
  modal.innerHTML = `<div class="modal-head"><h2 id="modal-title">${title}</h2><button class="close" type="button" data-action="close-dialog" aria-label="Fechar">×</button></div><form id="command-form" data-kind="${kind}"><div class="form-grid">${content}</div><div class="form-error" role="alert"></div><div class="form-actions">${extraAction}${b('Cancelar', 'close-dialog')}<button class="btn ${submitStyle}" type="submit">${submit}</button></div></form>`;
  modal.querySelectorAll('input[type=datetime-local]').forEach(input => input.dataset.initial = input.value);
  if (['scenario','copy','adjust'].includes(kind)) {
    const {execution,revision,cell}=context;
    const scope=[kind,execution ?? revision.id,cell?.produtoId,cell?.periodo].filter(v=>v!=null).join('/');
    dialogContext.draft=formDraft({state},modal.querySelector('form'),scope,revision?.versao,()=>{
      if(kind==='copy') {
        const enabled=modal.querySelector('[name=recalcular]').checked;
        modal.querySelector('#new-factor').classList.toggle('display-none',!enabled);
        modal.querySelector('[name=fator]').disabled=!enabled;
      }
    });
  }
  openDialog();
  modal.querySelector('input:not([type=hidden]),select,textarea,button[type=submit]')?.focus();
}
const textArea = (name, value = '', max = 2000, required = true) => `<textarea name="${name}" maxlength="${max}" ${required ? 'required' : ''}>${esc(value)}</textarea>`;
const decimalInput = (name, value, digits = 14, fraction = 4) => input(name, 'text', value, `required inputmode="decimal" pattern="[0-9]{1,${digits}}([.,][0-9]{1,${fraction}})?"`);
const decimal = value => value.trim().replace(',', '.');
const localNow = () => { const d = new Date();return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 19); };
const lotOptions = lots => lots.map(l => [l.id, `#${l.id} · ${l.nomeFicheiro} · ${l.totalLinhas} ${l.totalLinhas === 1 ? 'registo' : 'registos'}`]);
const searchText = value => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-PT').trim();
const historyInput = () => modal.querySelector('[name=historySearch]');
const historyId = () => modal.querySelector('[name=loteHistoricoId]');
const historyTitle = lot => lot.nomeFicheiro;
const historyDescription = lot => `<strong>${esc(lot.nomeFicheiro)}</strong><span>${esc(lot.origem || 'Sem origem')}</span><small>${esc(date(lot.importadoEm))} · ${esc(lot.totalLinhas)} ${lot.totalLinhas === 1 ? 'registo' : 'registos'} · Lote #${esc(lot.id)}${lot.id === dialogContext?.historyLots?.[0]?.id ? ' · Mais recente' : ''}</small>`;
function updateHistoryPicker() {
  if (!dialogContext?.historyLots) return;
  const input = historyInput(), query = historyId().value ? '' : searchText(input.value);
  const matches = dialogContext.historyLots.filter(l => /^#?\d+$/.test(query)
    ? l.id === query.replace(/^#/, '') : searchText(`${l.origem} ${l.nomeFicheiro}`).includes(query));
  Object.assign(dialogContext, { historyMatches: matches, historyActive: matches.length ? 0 : -1 });
  modal.querySelector('#history-results').innerHTML = matches.map((lot, index) =>
    `<div id="history-option-${index}" class="history-option" role="option" aria-selected="${lot.id === historyId().value}" data-history-id="${esc(lot.id)}">${historyDescription(lot)}</div>`).join('');
  modal.querySelector('#history-results').scrollTop = 0;
  modal.querySelector('#history-results').hidden = !matches.length;
  modal.querySelector('#history-details').hidden = true;
  input.setAttribute('aria-expanded', String(!!matches.length));
  modal.querySelector('#history-matches').textContent = matches.length
    ? `${matches.length} ${matches.length === 1 ? 'histórico disponível' : 'históricos disponíveis'} · Mais recentes primeiro. Escolhe pelo ficheiro ou pela origem.`
    : 'Nenhum histórico encontrado. Altera ou limpa a pesquisa.';
  highlightHistory();
}
function highlightHistory() {
  const index = dialogContext.historyActive;
  modal.querySelectorAll('.history-option').forEach((option, i) => option.classList.toggle('is-active', i === index));
  if (index >= 0) historyInput().setAttribute('aria-activedescendant', `history-option-${index}`);
  else historyInput().removeAttribute('aria-activedescendant');
}
function closeHistoryPicker() {
  const input = historyInput();if (!input) return;
  input.setAttribute('aria-expanded', 'false');input.removeAttribute('aria-activedescendant');
  modal.querySelector('#history-results').hidden = true;
  const lot = dialogContext.historyLots.find(l => l.id === historyId().value);
  const details = modal.querySelector('#history-details');
  details.hidden = !lot;details.innerHTML = lot ? historyDescription(lot) : '';
  modal.querySelector('#history-matches').textContent = lot ? `Lote #${lot.id} selecionado.` : 'Escolhe um resultado da pesquisa para continuar.';
}
function chooseHistory(id) {
  const lot = dialogContext.historyLots.find(l => l.id === id);if (!lot) return;
  historyId().value = lot.id;historyInput().value = historyTitle(lot);historyInput().setCustomValidity('');
  closeHistoryPicker();
  if (dialogContext.kind === 'backtest') suggestBacktest();
}
async function dialog(kind, data = {}) {
  const user = state.user;
  if (!user) return;
  if (['approve', 'return'].includes(kind)) {
    if (!approver() || !independent(user, state.revision, state.adjustments)) throw new Error('A decisão exige um aprovador independente.');
  } else if (['user', 'user-status', 'user-invite', 'delete-product', 'archive-product'].includes(kind) ? !role(user, 'ADMIN') : !writer()) throw new Error('O teu perfil não permite esta operação.');
  const r = state.revision;
  switch (kind) {
    case 'product': {
      const p = data.id ? await api.get('/produtos/' + encodeURIComponent(data.id)) : null;
      const photo = `<div class="product-photo-field form-span">
        ${productThumbnail(p, { current: true })}
        <div class="product-photo-controls">
          <div class="product-photo-header">
            <label for="product-photo">Foto do produto</label>
            <input id="product-photo" aria-label="Foto do produto" class="visually-hidden" name="foto" type="file" accept="image/jpeg,image/png" aria-describedby="photo-format">
            <label class="btn small" for="product-photo" aria-hidden="true">${icon('upload', 15)}${p?.temFoto ? 'Alterar foto' : 'Escolher foto'}</label>
          </div>
          <small id="photo-format">JPEG ou PNG até 2 MiB · Máx. 4096 × 4096 px</small>
          <span class="product-file-name" role="status"></span>
          ${p?.temFoto ? '<label class="product-photo-remove"><input name="removerFoto" type="checkbox">Remover foto ao guardar</label>' : ''}
        </div>
      </div>`;
      const remove = p && role(user, 'ADMIN') ? b('Eliminar produto', 'delete-product', `data-id="${esc(p.id)}"`, 'danger') : '';
      formHtml(kind, p ? 'Editar produto' : 'Novo produto',
        `<div class="product-name-row form-span">
          ${field('Nome do produto', input('nome', 'text', p?.nome || '', 'required maxlength="160"'))}
          ${p ? `<label class="product-active"><input name="ativo" type="checkbox" ${p.ativo ? 'checked' : ''}>Produto ativo</label>` : ''}
        </div>` +
        field('Código', input('codigo', 'text', p?.codigo || '', 'required maxlength="64" pattern="[A-Za-z0-9._\\-]+"')) +
        field('Unidade', input('unidade', 'text', p?.unidade || 'un', 'required maxlength="20" placeholder="un, kg ou L" aria-describedby="unit-hint"')) +
        '<small class="form-span" id="unit-hint">Depois de registares dados do produto, a unidade fica fixa.</small>' +
        photo, 'Guardar produto', { product: p }, 'primary', remove);
      break;
    }
    case 'delete-product': case 'archive-product': {
      const product = await api.get('/produtos/' + encodeURIComponent(data.id));
      const archive = kind === 'archive-product';
      const content = `<div class="form-span"><p><strong>${esc(product.nome)}</strong> · ${esc(product.codigo)}</p><p class="product-retire-help">${archive ? 'O produto sai do catálogo ativo. Podes continuar a consultar o histórico.' : 'A eliminação é definitiva e exige um produto sem histórico. Podes arquivar o produto para o retirar do catálogo ativo.'}</p>${!archive && product.ativo ? b('Arquivar produto', 'archive-product', `data-id="${esc(product.id)}"`) : ''}</div>`;
      formHtml(kind, archive ? 'Arquivar produto' : 'Eliminar produto', content, archive ? 'Arquivar produto' : 'Eliminar definitivamente', { product }, 'danger');
      break;
    }
    case 'import': {
      const lots = (await api.all('/lotes')).filter(l => l.estado === 'VALIDADO');
      formHtml(kind, 'Importar dados CSV', field('Tipo de dados', select('tipo', [['HISTORICO', 'Histórico de vendas / consumo'], ['CALENDARIO', 'Calendário'], ['PROMOCOES', 'Promoções'], ['REALIZADOS', 'Procura realizada'], ['OPERACIONAL', 'Resultados operacionais']], 'HISTORICO')) + field('Origem', input('origem', 'text', '', 'required maxlength="160" placeholder="Ex.: sistema de vendas"')) + field('Ficheiro CSV', '<input name="ficheiro" type="file" accept=".csv,text/csv" required>', 'UTF-8 · separador ; · até 10 MiB.') + field('Corrige um lote anterior', select('substituiLoteId', [], '', false), 'Opcional. Envia o ficheiro completo do mesmo tipo. O lote anterior fica guardado.') + `<div class="info csv-help"><details><summary>Consultar o formato esperado</summary><div class="csv-help-content"><p id="csv-description"></p><div class="csv-caption">Cabeçalho (primeira linha)</div><pre class="csv-snippet"><code id="csv-format"></code></pre><div class="csv-caption">Exemplo de uma linha de dados</div><pre class="csv-snippet"><code id="csv-example"></code></pre><p class="csv-note"></p></div></details><a class="btn small" id="csv-download" download>Descarregar exemplo CSV</a></div>`, 'Importar e validar', { lots });
      const previous = lots.find(l => l.id === data.correction);
      if (previous) modal.querySelector('[name=tipo]').value = previous.tipo;
      updateImportFormat();
      if (data.correction) modal.querySelector('[name=substituiLoteId]').value = data.correction;
      break;
    }
    case 'model-forecast': {
      const { test, selected } = state.modelComparison;
      const preset = forecastPreset(test, selected);
      if (!preset) throw new Error('Não há uma recomendação disponível para esta seleção.');
      const horizon = preset.horizonteMeses;
      const training = preset.metodo === 'ETS' ? `até ${preset.parametros.historicoMeses} meses de treino`
        : `janela de ${preset.parametros.janela} ${preset.parametros.janela === 1 ? 'mês' : 'meses'}`;
      const content = `<div class="info"><strong>${esc(selected.produto)} · ${label(preset.metodo)} · ${training}</strong>
        <p>Simulação #${esc(test.id)} · Lote #${esc(preset.loteHistoricoId)} · ${preset.tipoSerie === 'VENDAS' ? 'Vendas' : 'Consumo'}</p></div>
        <p class="form-span">A previsão abrange apenas este produto. O método recomendado para o ${horizon}.º mês será usado ${horizon === 1 ? 'nesse mês' : `nos ${horizon} meses da previsão`}.</p>` +
        field('Último mês de treino', input('ultimoPeriodoTreino', 'month', selected.ultimoMesDisponivel, `required max="${esc(selected.ultimoMesDisponivel)}"`), 'Último mês fechado com dados disponíveis no lote.') +
        field('Dados conhecidos até', input('corteTemporal', 'datetime-local', localNow(), 'required step="1"'), 'Hora local. Sem alteração, usa o momento do envio.');
      formHtml('forecast', 'Gerar previsão', content + planningFields(await api.all('/lotes')), 'Gerar previsão', { preset });
      break;
    }
    case 'forecast': case 'backtest': {
      const allLots = await api.all('/lotes');
      const lots = allLots.filter(l => l.tipo === 'HISTORICO' && l.estado === 'VALIDADO').sort((a, b) => Date.parse(b.importadoEm) - Date.parse(a.importadoEm));
      if (!lots.length) throw new Error('Importa primeiro um histórico validado.');
      const selectedLot = data.history ? lots.find(l => l.id === data.history) : null;
      if (data.history && !selectedLot) throw new Error('Este lote já não está disponível como histórico validado. Escolhe outro na página de previsões.');
      let content = `<div class="history-picker">${field('Histórico validado', input('historySearch', 'text', selectedLot ? historyTitle(selectedLot) : '', 'role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="history-results" aria-describedby="history-matches" placeholder="Escolhe um histórico recente ou pesquisa pelo ficheiro" autocomplete="off" required'))}<input type="hidden" name="loteHistoricoId" value="${esc(selectedLot?.id || '')}"><p id="history-matches" role="status"></p><div id="history-results" class="history-results" role="listbox" aria-label="Históricos disponíveis" hidden></div><div id="history-details" class="history-details" hidden></div></div>` + field('Série', select('tipoSerie', [['VENDAS', 'Vendas'], ['CONSUMO', 'Consumo']], data.series || 'VENDAS')) + field('Horizonte (meses)', input('horizonteMeses', 'number', kind === 'forecast' ? '12' : '3', 'required min="1" max="12"'));
      if (kind === 'forecast') content += field('Último mês de treino', input('ultimoPeriodoTreino', 'month', data.training || lastMonth(), 'required')) + field('Dados conhecidos até', input('corteTemporal', 'datetime-local', localNow(), 'required step="1"'), 'Hora local. Sem alteração, usa o momento do envio.') + field('Método', select('metodo', [['ETS', 'ETS com tendência aditiva'], ['MEDIA_MOVEL', 'Média Móvel recursiva']], 'ETS')) + `<div data-method="MEDIA_MOVEL">${field('Janela da média móvel', input('janela', 'number', '3', 'required min="1" max="36"'))}</div><div data-method="ETS">${field('Máximo de meses de treino ETS', input('historicoMeses', 'number', '24', 'required min="6" max="120"'))}</div><div data-method="ETS">${field('Recurso para séries curtas', select('recurso', [['SEM_RECURSO', 'Assinalar como insuficiente'], ['MEDIA_MOVEL', 'Usar Média Móvel (janela 3)']], 'SEM_RECURSO'))}</div>`;
      else content += field('Primeiro corte de treino', input('primeiroCorte', 'month', '', 'required')) + field('Último corte de treino', input('ultimoCorte', 'month', '', 'required')) + field('Janela da Média Móvel', input('janelaMediaMovel', 'number', '3', 'required min="1" max="36"')) + field('Máximo de meses ETS', input('historicoEtsMeses', 'number', '24', 'required min="6" max="120"')) + '<div class="info">Cada corte corresponde ao último mês de treino.</div>';
      if (kind === 'forecast') content += planningFields(allLots,data.contextLot);
      formHtml(kind, kind === 'forecast' ? 'Gerar previsão' : 'Comparar os modelos', content, kind === 'forecast' ? 'Gerar previsão' : 'Comparar modelos', { historyLots: lots });
      updateHistoryPicker();
      if (selectedLot) closeHistoryPicker();
      if (kind === 'forecast') updateMethod();else await suggestBacktest();break;
    }
    case 'scenario': {
      const execution = data.execution || state.executionId;
      formHtml(kind, 'Novo cenário', `<div class="info">Previsão de origem #${esc(execution)}</div><div class="form-span">` + field('Nome', input('nome', 'text', '', 'required maxlength="120" placeholder="Ex.: Campanha de inverno"')) + '</div>' + field('Tipo', select('tipo', [['OTIMISTA', 'Otimista'], ['CONSERVADOR', 'Conservador'], ['BASE', 'Base'], ['PERSONALIZADO', 'Personalizado']], 'OTIMISTA')) + field('Fator', decimalInput('fator', '1.10', 6, 6), '1,10 aumenta a previsão em 10% e 0,90 reduz em 10%. Até 6 casas decimais.') + field('Pressupostos', textArea('descricao'), 'O que justifica este cenário?'), 'Criar cenário', { execution });break;
    }
    case 'copy': formHtml(kind, 'Criar nova revisão', `<div class="info"><strong>${esc(state.currentScenario.nome)}</strong> · ${esc(revisionCaption(r))}<br>A versão anterior fica guardada. A cópia mantém os ajustes se o fator não mudar.</div><label class="check-group"><input name="recalcular" type="checkbox">Recalcular a partir ${r.pressupostos.planoOrigemId ? 'do plano #' + esc(r.pressupostos.planoOrigemId) : 'da previsão base'} com outro fator</label><div id="new-factor" class="display-none">${field('Novo fator', decimalInput('fator', factorValue(r.fator), 6, 6))}<p class="info warn">Um fator diferente recalcula as quantidades e deixa de herdar os ajustes anteriores.</p></div>${field('Pressupostos', textArea('descricao', r.pressupostos.descricao))}`, 'Criar revisão', { revision: r });modal.querySelector('[name=fator]').disabled = true;break;
    case 'adjust': {
      const cell = data.cell;
      formHtml(kind, 'Ajustar quantidade', `<div class="info"><strong>${esc(cell.produto)} · ${esc(cell.periodo)} · ${esc(cell.unidade)}</strong><br>Base: ${q(cell.quantidadeBase)} · Calculada: ${q(cell.quantidadeCalculada)} · Atual: ${q(cell.quantidadeFinal)}</div>` + field('Nova quantidade final', decimalInput('quantidade', cell.quantidadeFinal), 'Usa ponto ou vírgula e até quatro casas decimais.') + field('Justificação', textArea('justificacao', '', 1000), 'Indica o motivo de negócio desta alteração.'), 'Guardar ajuste', { revision: r, cell });break;
    }
    case 'submit': case 'return': case 'approve': {
      const title = kind === 'submit' ? 'Enviar para aprovação' : kind === 'return' ? 'Devolver a revisão' : 'Aprovar e publicar';
      const desc = kind === 'submit' ? 'Depois do envio, só podes alterar quantidades numa nova revisão. A decisão cabe a um aprovador independente.' : kind === 'return' ? 'O motivo fica registado. As correções exigem uma nova revisão.' : 'Ao aprovar, publicas as quantidades finais para consulta e exportação em CSV.';
      formHtml(kind, title, `<div class="info"><strong>${esc(state.currentScenario.nome)} · ${esc(revisionCaption(r))}</strong><br>${r.totalLinhas} quantidades previstas.<br>${desc}</div>` + (kind === 'return' ? field('Motivo da devolução', textArea('motivo', '', 1000)) : ''), title, { revision: r }, kind === 'return' ? 'danger' : 'primary');break;
    }
    case 'assessment': {
      const [plans, lots] = await Promise.all([api.all('/planos'), api.all('/lotes')]);
      if (!plans.length) throw new Error('Publica primeiro um plano.');
      const realized = lots.filter(l => l.tipo === 'REALIZADOS' && l.estado === 'VALIDADO');
      const ops = lots.filter(l => l.tipo === 'OPERACIONAL' && l.estado === 'VALIDADO');
      if (!realized.length) throw new Error('Importa primeiro um lote de realizados validado.');
      const id = data.plan || plans[0].id;
      formHtml(kind, 'Nova avaliação', field('Plano publicado', select('planoId', plans.map(p => [p.id, `Plano #${p.id} · revisão #${p.revisaoId}`]), id)) + field('Lote de realizados', select('loteRealizadosId', lotOptions(realized), realized[0].id)) + field('Lote operacional', select('loteOperacionalId', lotOptions(ops), '', false)) + field('Resultados conhecidos até', input('corteRealizados', 'datetime-local', localNow(), 'required step="1"'), 'Hora local. Por defeito, usa a hora de envio.') + field('Primeiro mês', input('periodoInicio', 'month', '', 'required')) + field('Último mês', input('periodoFim', 'month', '', 'required')) + '<div class="info">Só contam os meses fechados com previsão publicada a tempo e procura real conhecida.</div>', 'Criar avaliação');await suggestWindow(id);break;
    }
    case 'user-status': {
      const member = await api.get('/utilizadores/' + encodeURIComponent(data.id));
      if (member.id === user.id && member.ativo) throw new Error('Não podes desativar a tua própria conta.');
      const title = member.ativo ? 'Desativar utilizador' : 'Reativar utilizador';
      formHtml(kind, title, `<div class="info form-span"><strong>${esc(member.nome)}</strong><br>${esc(member.email)}<br><br>${member.ativo ? 'A conta perde o acesso, incluindo nas sessões abertas. O histórico de ajustes e aprovações fica guardado.' : 'A conta mantém a palavra-passe e os perfis. É preciso voltar a iniciar sessão.'}</div>`, title, { member }, member.ativo ? 'danger' : 'primary');
      break;
    }
    case 'user-invite': {
      const member = await api.get('/utilizadores/' + encodeURIComponent(data.id));
      formHtml(kind, 'Gerar novo convite', `<div class="info form-span">Vais gerar um novo convite para <strong>${esc(member.nome)}</strong>. Os convites anteriores deixam de funcionar. O novo convite é válido durante 24 horas.</div>`, 'Gerar convite', { member });break;
    }
    case 'user': formHtml(kind, 'Criar utilizador', field('Nome', input('nome', 'text', '', 'required maxlength="120" autocomplete="name"')) + field('Email', input('email', 'email', '', 'required maxlength="254" autocomplete="off"')) + `<div><label>Papéis atribuídos</label><div class="check-group">${['PLANEADOR', 'COMERCIAL', 'APROVADOR', 'CONSUMIDOR', 'ADMIN'].map(p => `<label><input name="papeis" type="checkbox" value="${p}" ${p === 'PLANEADOR' ? 'checked' : ''}>${label(p)}</label>`).join('')}</div></div><p class="info form-span">O utilizador define a palavra-passe através de um convite.</p>`, 'Criar conta');break;
    default: throw new Error('Operação desconhecida.');
  }
}
function planningFields(lots, selected = '') {
  const options = type => lots.filter(l => l.estado === 'VALIDADO' && l.tipo === type)
    .map(l => [l.id, '#' + l.id + ' · ' + l.nomeFicheiro]);
  const calendars = options('CALENDARIO'), campaigns = options('PROMOCOES');
  if (!calendars.length && !campaigns.length) return '';
  return '<div class="form-span"><strong>Contexto da previsão</strong><small>Opcional. Apoia os ajustes nos cenários sem alterar a previsão base.</small></div>' +
    (calendars.length ? field('Calendário', select('loteCalendarioId', calendars, selected, false)) : '') +
    (campaigns.length ? field('Promoções', select('lotePromocoesId', campaigns, selected, false)) : '');
}

function updateImportFormat() {
  const type = modal.querySelector('[name=tipo]').value;
  const old = modal.querySelector('[name=substituiLoteId]');
  old.innerHTML = '<option value="">Nenhum</option>' + dialogContext.lots.filter(l => l.tipo === type).map(l => `<option value="${esc(l.id)}">#${esc(l.id)} · ${esc(l.nomeFicheiro)}</option>`).join('');
  const formats = {
    CALENDARIO: {
      header: 'periodo;dias_uteis;feriados;periodo_especial',
      example: '2027-01;20;1;Saldos de inverno',
      description: 'Uma linha por mês. Indica os dias úteis sem contar os feriados.',
      note: 'Usa AAAA-MM. O nome do período especial é opcional.',
    },
    PROMOCOES: {
      header: 'produto;inicio;fim;descricao',
      example: 'NX-001;2027-01-05;2027-01-20;Saldos de inverno',
      description: 'Uma linha por produto e campanha. As datas de início e fim estão incluídas.',
      note: 'Usa datas AAAA-MM-DD e substitui NX-001 pelo código de um produto ativo.',
    },
    HISTORICO: {
      header: 'produto;periodo;tipo;quantidade;unidade;disponivel_em',
      example: 'SKU001;2026-10;VENDAS;24.0000;un;2026-11-01T00:00:00Z',
      description: 'Uma linha por produto, mês e tipo de série: VENDAS ou CONSUMO.',
    },
    REALIZADOS: {
      header: 'produto;periodo;quantidade;unidade;disponivel_em',
      example: 'SKU001;2026-10;24.0000;un;2026-11-01T00:00:00Z',
      description: 'Uma linha por produto e mês já fechado, com a procura realizada.',
    },
    OPERACIONAL: {
      header: 'produto;periodo;unidade;unidades_solicitadas;unidades_satisfeitas_no_prazo;dias_observados_com_procura;dias_com_procura_sem_stock;stock_fecho;limite_stock;unidades_perdidas;prazo_medio_dias;disponivel_em',
      example: 'SKU001;2026-10;un;100;90;20;2;30;10;1;2;2026-11-01T00:00:00Z',
      description: 'Uma linha por produto e mês, com os resultados de serviço e stock.',
    },
  };
  const format = formats[type];
  modal.querySelector('.csv-help').hidden = !format;
  if (!format) return;
  modal.querySelector('#csv-format').textContent = format.header;
  modal.querySelector('#csv-example').textContent = format.example;
  modal.querySelector('#csv-description').textContent = format.description;
  modal.querySelector('.csv-note').textContent = format.note || 'Usa códigos do catálogo, meses AAAA-MM, ponto decimal e datas em UTC (Z).';
  const download = modal.querySelector('#csv-download');
  download.href = 'data:text/csv;charset=utf-8,' + encodeURIComponent(format.header + '\r\n' + format.example + '\r\n');
  download.download = 'Atlas-' + type.toLowerCase() + '.csv';
}
function updateMethod(animate = false) {
  const method = modal.querySelector('[name=metodo]').value;
  const change = () => modal.querySelectorAll('[data-method]').forEach(el => { const hidden = el.dataset.method !== method;el.classList.toggle('display-none', hidden);el.querySelectorAll('input,select').forEach(input => input.disabled = hidden); });
  if (animate) disclosures.change(modal.querySelector('.form-grid'), change);
  else change();
}
let suggestionEpoch = 0;
async function suggestBacktest() {
  const form = modal.querySelector('form');if (!form) return;
  const version = ++suggestionEpoch, data = new FormData(form);
  if (!data.get('loteHistoricoId')) {
    form.elements.primeiroCorte.value = '';form.elements.ultimoCorte.value = '';
    form.querySelector('.form-error').textContent = '';return;
  }
  try {
    const result = await api.get('/backtests/sugestao?' + new URLSearchParams({ loteHistoricoId: data.get('loteHistoricoId'), tipoSerie: data.get('tipoSerie'), horizonteMeses: data.get('horizonteMeses') }));
    if (version === suggestionEpoch && form.isConnected) { form.elements.primeiroCorte.value = result.primeiroCorte;form.elements.ultimoCorte.value = result.ultimoCorte;form.querySelector('.form-error').textContent = ''; }
  } catch (error) { if (version === suggestionEpoch && form.isConnected) formError(form, error); }
}
async function suggestWindow(id) {
  const form = modal.querySelector('form');if (!form) return;
  const lines = await api.all(`/planos/${encodeURIComponent(id)}/linhas`);
  if (form.isConnected && form.elements.planoId.value === id && lines.length) { const periods = lines.map(l => l.periodo).sort();form.elements.periodoInicio.value = periods[0];form.elements.periodoFim.value = periods.at(-1); }
}
async function command(form, context) {
  const d = new FormData(form), kind = context.kind;
  const text = name => String(d.get(name) || '').trim();
  const instant = name => form.elements[name].dataset.initial === text(name) ? new Date().toISOString() : new Date(text(name)).toISOString();
  switch (kind) {
    case 'pdf': {
      await api.downloadPdf(context.report, context.id, { detail: text('content') === 'detail',
        product: text('scope') === 'selection' ? context.product : null, start: context.start, end: context.end });
      return { message: 'PDF preparado.' };
    }
    case 'delete-product': case 'archive-product': {
      const product = context.product;
      const path = '/produtos/' + encodeURIComponent(product.id);
      if (kind === 'delete-product') {
        await api.send(path + '?versaoEsperada=' + encodeURIComponent(product.versao), undefined, 'DELETE');
      } else {
        await api.send(path, { ativo: false, versaoEsperada: product.versao }, 'PATCH');
      }
      state.pages.products = 0;
      return { message: kind === 'delete-product' ? 'Produto eliminado.' : 'Produto arquivado.',
        route: kind === 'delete-product' && route().id ? 'produtos' : undefined };
    }
    case 'product': {
      const body = { codigo: text('codigo'), nome: text('nome'), unidade: text('unidade') };
      if (context.product) Object.assign(body, { ativo: d.has('ativo'), versaoEsperada: context.product.versao });
      const photo = d.get('foto');
      const path = context.product ? '/produtos/' + encodeURIComponent(context.product.id) : '/produtos';
      const method = context.product ? 'PATCH' : 'POST';
      if (context.product && d.has('removerFoto')) body.removerFoto = true;
      if (photo?.name) {
        if (photo.size === 0) throw new Error('A fotografia está vazia. Escolhe outro ficheiro.');
        if (photo.size > 2 * 1024 * 1024) throw new Error('A fotografia deve ter até 2 MiB.');
        const upload = new FormData();
        upload.set('produto', new Blob([JSON.stringify(body)], { type: 'application/json' }));
        upload.set('foto', photo);
        await api.send(path, upload, method);
      } else {
        await api.send(path, body, method);
      }
      return { message: 'Produto guardado.' };
    }
    case 'import': {
      const file = d.get('ficheiro');if (!file || !file.size) throw new Error('Seleciona um ficheiro CSV com conteúdo.');if (file.size > 10 * 1024 * 1024) throw new Error('O ficheiro excede 10 MiB.');
      const body = new FormData();body.set('ficheiro', file);body.set('tipo', text('tipo'));body.set('origem', text('origem'));body.set('versaoEsquema', 'v1');if (text('substituiLoteId')) body.set('substituiLoteId', text('substituiLoteId'));
      const lot = await api.send('/lotes', body);return { message: 'Ficheiro validado e registos importados.', route: 'lote/' + lot.id };
    }
    case 'forecast': {
      const settings = context.preset ?? {
        loteHistoricoId: text('loteHistoricoId'), tipoSerie: text('tipoSerie'),
        horizonteMeses: Number(text('horizonteMeses')), metodo: text('metodo'),
        parametros: text('metodo') === 'MEDIA_MOVEL'
          ? { janela: Number(text('janela')), multiplosPassos: 'RECURSIVO' }
          : { variante: 'AAN', historicoMeses: Number(text('historicoMeses')), recurso: text('recurso'),
            ...(text('recurso') === 'MEDIA_MOVEL' ? { janelaRecurso: 3 } : {}) }
      };
      const value = await api.send('/execucoes-previsao', { ...settings,
        ...(text('loteCalendarioId') ? { loteCalendarioId: text('loteCalendarioId') } : {}),
        ...(text('lotePromocoesId') ? { lotePromocoesId: text('lotePromocoesId') } : {}),
        corteTemporal: instant('corteTemporal'), ultimoPeriodoTreino: text('ultimoPeriodoTreino') });
      return { message: 'Execução de previsão concluída.', route: 'previsao/' + value.id };
    }
    case 'backtest': {
      const value = await api.send('/backtests', { loteHistoricoId: text('loteHistoricoId'), tipoSerie: text('tipoSerie'), primeiroCorte: text('primeiroCorte'), ultimoCorte: text('ultimoCorte'), horizonteMeses: Number(text('horizonteMeses')), janelaMediaMovel: Number(text('janelaMediaMovel')), historicoEtsMeses: Number(text('historicoEtsMeses')) });
      return { message: 'Comparação concluída.', route: 'backtest/' + value.id };
    }
    case 'scenario': {
      const value = await api.send('/cenarios', { execucaoId: context.execution, nome: text('nome'), tipo: text('tipo'), fator: decimal(text('fator')), pressupostos: { descricao: text('descricao') } });
      return { message: 'Cenário criado. Estás na primeira revisão, onde podes ajustar as quantidades.', route: 'revisao/' + value.revisao.id };
    }
    case 'copy': {
      const r = context.revision, body = { revisaoOrigemId: r.id, versaoOrigemEsperada: r.versao, pressupostos: { descricao: text('descricao') } };
      if (d.has('recalcular')) body.fator = decimal(text('fator'));
      const value = await api.send(`/cenarios/${r.cenarioId}/revisoes`, body);return { message: 'Nova revisão criada.', route: 'revisao/' + value.id };
    }
    case 'adjust': {
      const r = context.revision, c = context.cell;
      await api.send(`/revisoes/${r.id}/ajustes`, { produtoId: c.produtoId, periodo: c.periodo, quantidade: decimal(text('quantidade')), justificacao: text('justificacao'), versaoEsperada: r.versao });return { message: 'Ajuste e justificação guardados.' };
    }
    case 'submit': case 'return': case 'approve': {
      const r = context.revision, operation = { submit: 'submissao', return: 'devolucao', approve: 'aprovacao' }[kind];
      const value = await api.send(`/revisoes/${r.id}/${operation}`, { versaoEsperada: r.versao, ...(kind === 'return' ? { motivo: text('motivo') } : {}) });
      return { message: kind === 'submit' ? 'Revisão submetida e quantidades congeladas.' : kind === 'return' ? 'Revisão devolvida com motivo.' : 'Plano aprovado e publicado.', ...(kind === 'approve' ? { route: 'plano/' + value.planoId } : {}) };
    }
    case 'assessment': {
      const value = await api.send('/avaliacoes', { planoId: text('planoId'), loteRealizadosId: text('loteRealizadosId'), ...(text('loteOperacionalId') ? { loteOperacionalId: text('loteOperacionalId') } : {}), periodoInicio: text('periodoInicio'), periodoFim: text('periodoFim'), corteRealizados: instant('corteRealizados') });return { message: 'Avaliação criada com cobertura e exclusões.', route: 'avaliacao/' + value.id };
    }
    case 'account-photo-remove': {
      await api.send('/auth/foto', undefined, 'DELETE');
      return { message: 'Foto de perfil removida.', photoRemoved: true };
    }
    case 'user-status': {
      const member = context.member;
      await api.send(`/utilizadores/${encodeURIComponent(member.id)}/estado`, { ativo: !member.ativo, versaoEsperada: member.versao }, 'PATCH');
      return { message: member.ativo ? 'Conta desativada. O histórico foi preservado.' : 'Conta reativada. Já pode iniciar uma nova sessão.' };
    }
    case 'user-invite': {
      const invite = await api.send(`/utilizadores/${encodeURIComponent(context.member.id)}/convites`, { versaoEsperada: context.member.versao });
      return { message: 'Novo convite preparado.', invite };
    }
    case 'user': {
      const roles = d.getAll('papeis');if (!roles.length) throw new Error('Seleciona pelo menos um papel.');
      const invite = await api.send('/utilizadores', { nome: text('nome'), email: text('email'), papeis: roles });
      return { message: 'Conta criada. Entrega o convite ao funcionário.', invite };
    }
    default: throw new Error('Operação desconhecida.');
  }
}

document.addEventListener('submit', async event => {
  const form = event.target;if (!(form instanceof HTMLFormElement)) return;
  event.preventDefault();if (form.dataset.busy || !form.reportValidity()) return;
  if (form.dataset.searchKey) {
    const key = form.dataset.searchKey, values = new FormData(form), current = route();
    if (['planLines', 'forecastLines'].includes(key)) current.params.delete('exato');
    const from = String(values.get('desde') || ''), to = String(values.get('ate') || '');
    if ([from, to].some(value => value && (!/^[1-9][0-9]{3}-(0[1-9]|1[0-2])$/.test(value) || value === '9999-12'))) { notify('Indica um mês completo no formato AAAA-MM.');return; }
    if (from && to && from > to) { notify('O mês inicial não pode ser posterior ao final.');return; }
    for (const field of ['busca', 'desde', 'ate']) {
      const value = String(values.get(field) || '').trim();
      if (value) current.params.set(`f_${key}_${field}`, value);else current.params.delete(`f_${key}_${field}`);
    }
    state.pages[key] = 0;
    return navigate(current.name + (current.id ? '/' + current.id : '') + (current.params.toString() ? '?' + current.params : ''));
  }
  if (form.id === 'product-search') { state.search = String(new FormData(form).get('q') || '').trim();state.pages.products = 0;return render(); }
  const context = dialogContext;
  form.dataset.busy = 'true';form.setAttribute('aria-busy', 'true');
  // Build the request before disabling controls; disabled fields are omitted from FormData.
  const submission = form.id === 'login-form' ? new FormData(form) : null;
  const submit = form.querySelector('button[type=submit]');if (submit) submit.disabled = true;
  const busyLabels = { pdf: 'A gerar PDF…', import: 'A validar…', forecast: 'A prever…', backtest: 'A comparar…', approve: 'A publicar…', user: 'A criar…' };
  const busyLabel = form.id === 'login-form' ? 'A entrar…' : form.id === 'activation-form' ? 'A ativar…' : busyLabels[form.dataset.kind] || 'A guardar…';
  const finishBusyFeedback = startBusyFeedback(submit, { label: busyLabel });
  const removePhoto = form.querySelector('[data-action=remove-account-photo]');
  if (removePhoto) removePhoto.disabled = true;
  const cancelPassword = form.querySelector('[data-action=cancel-account-password]');
  if (cancelPassword) cancelPassword.disabled = true;
  try {
    if (form.id === 'activation-form') {
      const values = new FormData(form), password = String(values.get('password') || ''), confirmation = String(values.get('confirmacao') || '');
      if (password !== confirmation) throw new Error('As palavras-passe não coincidem.');
      if (new TextEncoder().encode(password).length > 72) throw new Error('A palavra-passe não pode exceder 72 bytes UTF-8.');
      await api.send('/auth/ativacao', { token: activationToken, password, confirmacao: confirmation });
      activationToken = '';form.reset();history.replaceState(null, '', '#/visao');logoutView();
      notify('Conta ativada. Já podes entrar com o teu email e a palavra-passe que escolheste.', 'success');
    } else if (form.id === 'login-form') {
      const user = await api.send('/auth/login', { email: String(submission.get('email') || '').trim(), password: submission.get('password') });
      form.reset();state.user = user;
      history.replaceState(null, '', '#/visao');
      shell();await render();
    } else if (form.id === 'account-photo-form') {
      const user = state.user;
      const photo = new FormData(form);
      if (photo.get('foto').size > 2 * 1024 * 1024) throw new Error('A fotografia deve ter até 2 MB.');
      await api.send('/auth/foto', photo, 'PUT');
      if (state.user !== user) return;
      updateAccountPhoto(true);
      form.reset();
      form.querySelector('.form-error').textContent = '';
      notify('Foto de perfil guardada.', 'success');
    } else if (form.id === 'account-password-form') {
      const user = state.user;
      const values = new FormData(form);
      const passwordAtual = requireCurrentPassword(form);
      const novaPassword = values.get('novaPassword');
      const confirmacao = values.get('confirmacao');
      if (novaPassword !== confirmacao) throw new Error('As palavras-passe não coincidem.');
      if (new TextEncoder().encode(novaPassword).length > 72) throw new Error('A nova palavra-passe não pode exceder 72 bytes UTF-8.');
      await api.send('/auth/password', { passwordAtual, novaPassword, confirmacao }, 'PATCH');
      form.reset();
      if (state.user !== user) return;
      history.replaceState(null, '', '#/visao');
      logoutView();
      notify('Palavra-passe alterada. Volta a entrar com a nova palavra-passe.', 'success');
    } else if (form.id === 'command-form') {
      const result = await command(form, context);
      context.draft?.clear();
      if (['approve', 'return', 'submit'].includes(context.kind)) inbox?.refresh();
      closeDialog();notify(result.message, 'success');
      if (context.kind === 'pdf') return;
      if (result.photoRemoved) updateAccountPhoto(false);
      else if (result.route) navigate(result.route);
      else await render();
      if (result.invite) showInvitation(result.invite);
    }
  } catch (error) {
    if (form.isConnected) {
      formError(form, error);
      if (error.problem?.loteId) {
        inbox?.refresh();
        const link = document.createElement('a');link.href = '#/lote/' + encodeURIComponent(error.problem.loteId);link.textContent = 'Consultar os diagnósticos do lote #' + error.problem.loteId;link.className = 'btn small';link.dataset.action = 'lot-errors';form.querySelector('.form-error').append(document.createElement('br'), link);
      }
    }
  } finally {
    finishBusyFeedback();
    delete form.dataset.busy;form.removeAttribute('aria-busy');if (submit) submit.disabled = false;
    if (removePhoto) removePhoto.disabled = false;
    if (cancelPassword) cancelPassword.disabled = false;
    if (form.id === 'login-form') form.querySelector('[name=password]').value = '';
  }
});
document.addEventListener('click', async event => {
  if (event.target.closest('.skip')) { event.preventDefault();revealContent(document.querySelector('#conteudo'), { focus: true, animate: event.detail !== 0 });return; }
  const target = event.target.closest('[data-action]');if (!target || target.disabled || target.hasAttribute('aria-busy')) return;
  const action = target.dataset.action;
  try {
    switch (action) {
      case 'pending-queue': {
        const queue = document.getElementById('pending-queue');
        queue.focus({preventScroll:true});
        queue.scrollIntoView({block:'start', behavior:motion.allowed()?'smooth':'instant'});
        break;
      }
      case 'favorite-plan': {
        const remove = target.getAttribute('aria-pressed') === 'true';
        const picker = target.closest('.exec-picker');
        const select = picker.querySelector('[name=overviewPlan]');
        select.disabled = true;
        target.setAttribute('aria-busy','true');
        try {
          const prefs = await api.send('/planos/preferencias', {
            acao: remove ? 'REMOVER' : 'FAVORITO', planoId: target.dataset.id
          }, 'PUT');
          if (!target.isConnected) break;
          for (const option of picker.querySelectorAll('[role=option]')) {
            option.querySelector('.plan-star').hidden = option.dataset.value !== String(prefs.favorito);
          }
          const active = target.dataset.id === prefs.favorito;
          target.setAttribute('aria-pressed',String(active));
          target.title = active ? 'Remover dos favoritos' : 'Definir como plano favorito';
          target.setAttribute('aria-label',target.title);
          notify(remove ? 'Favorito removido.' : 'Plano #' + target.dataset.id + ' definido como favorito.', 'success');
        } finally {
          select.disabled = false;
          target.removeAttribute('aria-busy');
        }
        break;
      }
      case 'toggle-nav': setNavigation(target.getAttribute('aria-expanded') !== 'true');break;
      case 'close-dialog': if (!modal.querySelector('[data-busy]')) closeDialog();break;
      case 'refresh': await render();break;
      case 'model-detail': {
        const comparison = state.modelComparison;
        comparison.selected = comparison.groups[Number(target.dataset.index)];
        const detail = document.querySelector('#model-detail');
        detail.innerHTML = modelDetail(comparison.selected, writer());
        document.querySelectorAll('[data-action=model-detail]').forEach(btn => btn.setAttribute('aria-pressed', String(btn === target)));
        revealContent(detail, { focus: true, animate: motion.allowed() });
        break;
      }
      case 'intelligent-analysis': {
        state.insightStartId = target.dataset.id;
        navigate('analise/' + encodeURIComponent(target.dataset.id) + (target.dataset.selection ? '?' + target.dataset.selection : ''));
        break;
      }
      case 'sort': {
        const { key, column } = target.dataset;
        const orders = state.orders ||= {};
        await saveSort({state,api,notify},key,orders[key] === column ? '-' + column : orders[key] === '-' + column ? '' : column);
        state.pages[key] = 0;
        await render({ preserveFocus: { trigger: target, selector: `[data-action=sort][data-key="${key}"][data-column="${column}"]` } });
        break;
      }
      case 'refresh-stale': closeDialog();await render();break;
      case 'lot-errors': closeDialog();break;
      case 'logout': if (!await edits.allow()) break;target.disabled = true;await api.send('/auth/logout', {});logoutView();break;
      case 'page': {
        const { key, page } = target.dataset;
        const currentPage = state.pages[key] || 0;
        const nextPage = Math.max(0, Number(page));
        state.pages[key] = nextPage;
        await render({ pagination: { key, trigger: target, nextTarget: nextPage + (nextPage - currentPage) } });
        break;
      }
      case 'dialog':
        target.setAttribute('aria-busy', 'true');
        try {
          await dialog(target.dataset.kind, { execution: target.dataset.execution, plan: target.dataset.plan, history: target.dataset.history, contextLot: target.dataset.contextLot, series: target.dataset.series, training: target.dataset.training, correction: target.dataset.correction });
          if (modal.open) dialogTrigger = target;
        } finally { target.removeAttribute('aria-busy'); }
        break;
      case 'edit-product': await dialog('product', { id: target.dataset.id });break;
      case 'delete-product': case 'archive-product': await dialog(action, { id: target.dataset.id });break;
      case 'product-view': {
        const view = target.dataset.view;
        if (state.productView === view) break;
        state.productView = view;
        state.search = target.form.elements.q.value.trim();
        state.pages.products = 0;
        try { localStorage.setItem(productViewPreference, view); } catch { /* Keep the choice for this visit. */ }
        await render({ preserveFocus: { trigger: target, selector: `[data-action="product-view"][data-view="${CSS.escape(view)}"]` } });
        break;
      }
      case 'adjust': await dialog('adjust', { cell: state.revisionCells[Number(target.dataset.index)] });break;
      case 'report-pdf': {
        const { report, id, product, code, start, end } = target.dataset;
        const scope = product ? field('Dados a incluir', select('scope', [
          ['selection', `${code} · ${month(start)} a ${month(end)}`], ['all','Avaliação completa']
        ],'selection')) : '';
        formHtml('pdf', 'Exportar PDF', `<div class="form-span pdf-options">
          ${scope}
          ${field('Conteúdo', select('content', [['summary','Resumo executivo'],['detail','Resumo e detalhe mensal por produto']], 'summary'))}
          <small>${report === 'analise' ? 'Inclui a análise inteligente da avaliação completa.' : product ? 'Os indicadores são calculados para o período escolhido.' : 'Inclui todos os produtos e meses, independentemente dos filtros da tabela.'}</small>
        </div>`, 'Descarregar PDF', { report, id, product, start, end });
        break;
      }
      case 'download': target.disabled = true;await api.download(target.dataset.id);notify('Ficheiro CSV pronto a descarregar.', 'success');break;
      case 'reset-search': {
        const current = route();
        for (const key of [...current.params.keys()]) if (/^f_/.test(key)) current.params.delete(key);
        state.pages = {};
        navigate(current.name + (current.id ? '/' + current.id : '') + (current.params.toString() ? '?' + current.params : ''));break;
      }
      case 'clear-table-search': {
        const current = route(), key = target.dataset.key;
        if (['planLines', 'forecastLines'].includes(key)) current.params.delete('exato');
        for (const field of ['busca', 'desde', 'ate']) current.params.delete(`f_${key}_${field}`);
        state.pages[key] = 0;navigate(current.name + (current.id ? '/' + current.id : '') + (current.params.toString() ? '?' + current.params : ''));break;
      }
      case 'remove-account-photo':
        formHtml('account-photo-remove', 'Remover foto', '<p class="info form-span">As tuas iniciais voltam a aparecer no avatar.</p>', 'Confirmar remoção', {}, 'danger');
        break;
      case 'copy-checksum': {
        const code = target.closest('.lot-checksum').querySelector('code');
        try {
          await navigator.clipboard.writeText(code.textContent);
          notify('Código SHA-256 copiado.', 'success');
        } catch {
          if (!code.isConnected) break;
          window.getSelection().selectAllChildren(code);
          notify('Selecionámos o código. Usa a opção Copiar do teu dispositivo.');
        }
        break;
      }
      case 'copy-invitation': {
        const input = modal.querySelector('[name=invitationLink]');
        try { await navigator.clipboard.writeText(input.value);notify('Endereço copiado.', 'success'); }
        catch { input.focus();input.select();notify('Selecionámos o endereço. Usa Ctrl+C para copiar.'); }
        break;
      }
      case 'user-invite': await dialog('user-invite', { id: target.dataset.id });break;
      case 'user-status': await dialog('user-status', { id: target.dataset.id });break;
      case 'lookup-user': {
        const version = epoch;
        target.disabled = true;
        const member = await api.get('/utilizadores/' + encodeURIComponent(target.dataset.id));
        if (version !== epoch || !target.isConnected || modal.open) break;
        modal.innerHTML = `<div class="modal-head member-profile-header">
          ${memberAvatar(member, { prominent: true })}
          <div class="member-profile-identity">
            <h2 id="modal-title">${esc(member.nome)}</h2>
            <p>${member.papeis.map(p => esc(label(p))).join(' · ')}</p>
            ${badge(!member.ativo ? 'INATIVO' : member.passwordDefinida ? 'ATIVO' : 'POR_ATIVAR')}
          </div>
          <button type="button" class="close" data-action="close-dialog" aria-label="Fechar">×</button>
        </div>
        <dl class="member-profile">
          <div><dt>ID</dt><dd>#${esc(member.id)}</dd></div>
          <div><dt>Email</dt><dd>${esc(member.email)}</dd></div>
        </dl>
        <div class="member-status-actions">${member.id === state.user.id ? '<p>Esta é a tua conta. A desativação exige outro administrador.</p>' : b(member.ativo ? 'Desativar utilizador' : 'Reativar utilizador', 'user-status', `data-id="${esc(member.id)}"`, member.ativo ? 'danger' : '')}${member.ativo && !member.passwordDefinida ? b('Gerar novo convite', 'user-invite', `data-id="${esc(member.id)}"`) : ''}</div>`;
        target.disabled = false;
        target.focus({ preventScroll: true });
        openDialog();
        break;
      }
      case 'reset-catalogue': state.productStatus = 'todos';state.search = '';state.pages.products = 0;await render();break;
      case 'clear-search': state.search = '';state.pages.products = 0;await render();break;
      case 'remove-compare': state.compareIds = state.compareIds.filter(id => id !== target.dataset.id);if (state.compareIds.length < 2) state.comparison = null;await render();break;
      case 'compare': {
        if (state.compareIds.length < 2) throw new Error('Seleciona pelo menos duas revisões.');
        state.comparison = true;state.pages.comparison = 0;
        await render();
        const title = document.querySelector('#conteudo .comparison')?.closest('.panel').querySelector('h2');
        if (title) {
          title.tabIndex = -1;
          revealContent(title, { focus: true, animate: motion.allowed() });
        }
        break;
      }
    }
  } catch (error) { notify(error.message, 'error'); }
  finally { if (target.isConnected) target.disabled = false; }
});
document.addEventListener('pointermove', event => {
  if (event.pointerType === 'touch') return;
  const point = event.target.closest('[data-chart-point]');
  if (point) showChartTooltip(point);
  else if (!document.activeElement?.matches('[data-chart-point]')) hideChartTooltip();
});
document.addEventListener('pointerout', event => {
  if (!activeChartPoint || touchedChartPoint || document.activeElement === activeChartPoint) return;
  if (!activeChartPoint.contains(event.relatedTarget)) hideChartTooltip();
});
document.addEventListener('pointerdown', event => {
  const point = event.target.closest('[data-chart-point]');
  if (!point) { hideChartTooltip();return; }
  showChartTooltip(point);
  if (event.pointerType === 'touch') touchedChartPoint = point;
});
document.addEventListener('focusin', event => {
  const point = event.target.closest('[data-chart-point]');
  if (point) showChartTooltip(point);
});
document.addEventListener('focusout', event => {
  if (event.target.matches('[data-chart-point]')) hideChartTooltip();
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && activeChartPoint) hideChartTooltip();
});
document.addEventListener('scroll', () => {
  // A deslocação automática pode terminar depois de o ponteiro já estar sobre o mês.
  if (activeChartPoint && document.activeElement !== activeChartPoint && !activeChartPoint.matches(':hover')) hideChartTooltip();
}, true);
window.addEventListener('resize', hideChartTooltip);
modal.addEventListener('focusin', event => {
  if (event.target.name === 'historySearch') updateHistoryPicker();
});
modal.addEventListener('focusout', event => {
  if (event.target.name === 'historySearch') closeHistoryPicker();
});
modal.addEventListener('mousedown', event => {
  // Blurring the history picker collapses the list and moves Cancel before click.
  const closingPicker = document.activeElement?.name === 'historySearch' && event.target.closest('[data-action="close-dialog"]');
  if (closingPicker || event.target.closest('[data-history-id]')) event.preventDefault();
});
modal.addEventListener('click', event => {
  const option = event.target.closest('[data-history-id]');
  if (option) chooseHistory(option.dataset.historyId);
  else if (event.target.name === 'historySearch') updateHistoryPicker();
});
modal.addEventListener('keydown', event => {
  if (event.target.name !== 'historySearch') return;
  const expanded = historyInput().getAttribute('aria-expanded') === 'true';
  if (['ArrowDown', 'ArrowUp'].includes(event.key)) {
    event.preventDefault();
    if (!expanded) updateHistoryPicker();
    else {
      const count = dialogContext.historyMatches.length;
      dialogContext.historyActive = (dialogContext.historyActive + (event.key === 'ArrowDown' ? 1 : count - 1)) % count;
      highlightHistory();
    }
    modal.querySelector('.history-option.is-active')?.scrollIntoView({ block: 'nearest' });
  } else if (event.key === 'Enter') {
    event.preventDefault();
    if (expanded) chooseHistory(dialogContext.historyMatches[dialogContext.historyActive]?.id);
    else updateHistoryPicker();
  } else if (event.key === 'Escape' && expanded) {
    event.preventDefault();event.stopPropagation();closeHistoryPicker();
  }
});
modal.addEventListener('input', event => {
  if (event.target.name !== 'historySearch') return;
  historyId().value = '';historyInput().setCustomValidity('Escolhe um histórico nos resultados da pesquisa.');
  updateHistoryPicker();
  if (dialogContext.kind === 'backtest') suggestBacktest();
});
document.addEventListener('change', async event => {
  const target = event.target;
  try {
    if (target.dataset.compare) {
      const id = target.dataset.compare;
      if (target.checked && state.compareIds.length >= 5) { target.checked = false;notify('A comparação aceita no máximo cinco revisões.');return; }
      state.compareIds = target.checked ? [...new Set([...state.compareIds, id])] : state.compareIds.filter(i => i !== id);
      state.comparison = null;await render({ preserveFocus: { trigger: target, selector: `[data-compare="${CSS.escape(id)}"]` } });return;
    }
    if (target.name === 'scenarioExecution') { state.pages.scenarios = 0;navigate('cenarios?execucaoId=' + encodeURIComponent(target.value));return; }
    if (target.name === 'productStatus') {
      state.productStatus = target.value;
      state.search = target.form.elements.q.value.trim();
      state.pages.products = 0;
      await render({ preserveFocus: { trigger: target, selector: '[name="productStatus"]' } });return;
    }
    if (target.name === 'overviewPlan') {
      const button = target.closest('.exec-picker').querySelector('[data-action=favorite-plan]');
      if (target.getAttribute('aria-busy') === 'true') return;
      const selected = target.value;
      target.setAttribute('aria-busy','true');
      button.disabled = true;
      try {
        await api.send('/planos/preferencias', {acao:'SELECIONAR', planoId:selected}, 'PUT');
      } catch {
        if (target.isConnected) notify('Não foi possível guardar a escolha do plano.', 'error');
      } finally {
        target.removeAttribute('aria-busy');
        button.disabled = false;
      }
      if (!target.isConnected || route().name !== 'visao') return;
      if (selected !== target.value) {
        target.dispatchEvent(new Event('change', {bubbles:true}));
        return;
      }
      history.replaceState(history.state, '', '#/visao?plano=' + encodeURIComponent(selected));
      await render({ preserveFocus: { trigger: target, selector: '[name=overviewPlan]' } });return;
    }
    if (target.name === 'sortOrder') {
      const key = target.dataset.key;
      await saveSort({state,api,notify},key,target.value);
      state.pages[key] = 0;
      await render({ preserveFocus: { trigger: target, selector: `[name=sortOrder][data-key="${key}"]` } });return;
    }
    if (!modal.contains(target)) return;
    if (dialogContext?.kind === 'product') {
      const { foto, removerFoto } = target.form?.elements || {};
      if (target === foto && foto.files.length && removerFoto) removerFoto.checked = false;
      if (target === removerFoto && removerFoto.checked) foto.value = '';
      if (target === foto || target === removerFoto)
        modal.querySelector('.product-file-name').textContent = foto.files[0]?.name || '';
    }
    if (target.name === 'tipo' && dialogContext?.kind === 'import') updateImportFormat();
    if (target.name === 'tipo' && dialogContext?.kind === 'scenario') modal.querySelector('[name=fator]').value = { BASE: '1.00', OTIMISTA: '1.10', CONSERVADOR: '0.90', PERSONALIZADO: '1.00' }[target.value] || '1.00';
    if (target.name === 'metodo') updateMethod(true);
    if (target.name === 'recalcular') disclosures.change(modal.querySelector('.form-grid'), () => { modal.querySelector('#new-factor').classList.toggle('display-none', !target.checked);modal.querySelector('[name=fator]').disabled = !target.checked; });
    if (dialogContext?.kind === 'backtest' && ['loteHistoricoId', 'tipoSerie', 'horizonteMeses'].includes(target.name)) await suggestBacktest();
    if (dialogContext?.kind === 'assessment' && target.name === 'planoId') await suggestWindow(target.value);
  } catch (error) { const form = modal.querySelector('form');if (form) formError(form, error);else notify(error.message, 'error'); }
});
modal.addEventListener('cancel', event => { if (modal.querySelector('[data-busy]')) event.preventDefault(); });
modal.addEventListener('close', () => {
  if (modal.open) return;
  dialogContext?.draft?.close();
  modal.innerHTML = '';dialogContext = null;
  if (dialogTrigger?.isConnected) dialogTrigger.focus({ preventScroll: true });
  dialogTrigger = null;
});
window.addEventListener('pagehide', () => { closePasswordEditor();disposeInsight(); });
window.addEventListener('pageshow', event => { closePasswordEditor();if (event.persisted && state.user && route().name === 'analise') render(); });
function closeGroups(except) {
  document.querySelectorAll('.nav-trigger[aria-expanded=true]').forEach(button=>{
    if(button!==except) button.setAttribute('aria-expanded','false');
  });
}
document.addEventListener('click',e=>{
  const button=e.target.closest('.nav-trigger');
  closeGroups(button);
  if(button) {
    const mouse=e.pointerType==='mouse' && e.detail>0;
    button.setAttribute('aria-expanded',String(mouse || button.getAttribute('aria-expanded')!=='true'));
  }
});
document.addEventListener('focusin',e=>closeGroups(e.target.closest('.nav-group')?.querySelector('.nav-trigger')));
document.addEventListener('keydown',e=>{
  const open=document.querySelector('.nav-trigger[aria-expanded=true]');
  if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || document.querySelector('dialog[open]')) return;
  if (e.key === 'Escape' && open) {
    closeGroups();
    open.focus();
    return;
  }
  const group = e.target.closest('.nav-group');
  if (!group || !['ArrowDown','ArrowUp','Home','End'].includes(e.key)) return;
  const trigger = group.querySelector('.nav-trigger');
  if (!trigger?.getClientRects().length || (trigger !== open && !e.key.startsWith('Arrow'))) return;
  closeGroups(trigger);
  trigger.setAttribute('aria-expanded','true');
  const links = [...group.querySelectorAll('.nav-dropdown a[href],.nav-dropdown button:enabled')]
    .filter(link => link.getClientRects().length);
  if (!links.length) return;
  e.preventDefault();
  const i = links.indexOf(e.target), n = links.length;
  const next = {Home:0, End:n-1, ArrowDown:(i+1)%n, ArrowUp:i<0?n-1:(i+n-1)%n};
  links[next[e.key]].focus();
});
window.addEventListener('hashchange', async () => { if (modal.querySelector('[data-busy]') || !await edits.acceptHistoryChange()) return;closeDialog();closeGroups();setNavigation(false);state.pages = {};if (activationRequested()) logoutView('', Boolean(state.user));else if (state.user) render({navigation:true});else { activationToken = '';logoutView(); } });
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && !modal.open && document.querySelector('.sidebar.open')) {
    setNavigation(false);document.querySelector('[data-action=toggle-nav]')?.focus();
  }
});
try { state.user = await api.get('/auth/me');if (activationRequested()) logoutView('', true);else { shell();await render(); } }
catch (error) { logoutView(error instanceof ApiError && error.status === 401 ? '' : error.message); }
