export const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const quantity = value => {
  if (value === null || value === undefined || value === '') return 'Indisponível';
  const [integer, decimal] = String(value).split('.');
  return integer.replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + (decimal ? ',' + decimal : '');
};
const brief = new Intl.NumberFormat('pt-PT', { maximumFractionDigits: 2 });
const precise = new Intl.NumberFormat('pt-PT', { maximumSignificantDigits: 2 });
export const summaryNumber = value => {
  if (value == null || value === '' || !Number.isFinite(Number(value))) return 'Indisponível';
  return (Math.abs(value) < .005 ? precise : brief).format(Number(value));
};
export const summaryPercent = value => value == null ? 'Indisponível' : summaryNumber(value) + '%';
export const percent = value => value == null ? 'Indisponível' : quantity(value) + '%';
// Only remove padding: a precise factor must never be rounded for display/editing.
export const factorValue = value => {
  if (value == null || value === '') return '';
  const [integer, fraction = ''] = String(value).split('.');
  return integer + '.' + fraction.replace(/0+$/, '').padEnd(2, '0');
};
export const revisionCaption = revision => `Revisão #${revision.id} · ${revision.numero}.ª versão`;
export const date = value => value ? new Intl.DateTimeFormat('pt-PT', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)) : 'Indisponível';
export const month = value => value ? new Intl.DateTimeFormat('pt-PT', { month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(value + '-01T00:00:00Z')) : 'Indisponível';
const monthNames = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
export const monthName = value => monthNames[Number(value.slice(5, 7)) - 1];
export function monthRange(from, to) {
  if (!from || !to) return 'Indisponível';
  if (from === to) return month(from);
  const short = value => monthName(value).slice(0, 3).toLowerCase();
  const start = from.slice(0, 4) === to.slice(0, 4) ? short(from) : short(from) + ' ' + from.slice(0, 4);
  return `${start} a ${short(to)} ${to.slice(0, 4)}`;
}
export const lastMonth = (now = new Date()) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1)).toISOString().slice(0, 7);
export const role = (user, ...roles) => !!user && roles.some(r => user.papeis.includes(r));
export const independent = (user, revision, adjustments) => revision.criadoPor !== user.id && !adjustments.some(a => a.autorId === user.id);
export const label = value => ({ RASCUNHO: 'Rascunho', EM_REVISAO: 'A aguardar aprovação', DEVOLVIDA: 'Devolvida', APROVADA: 'Aprovada',
  ATIVO: 'Ativo', INATIVO: 'Inativo', POR_ATIVAR: 'Por ativar',
  VALIDADO: 'Validado', REJEITADO: 'Rejeitado', CONCLUIDA: 'Concluída', CONCLUIDO: 'Concluído', EM_EXECUCAO: 'Em execução',
  HISTORICO: 'Histórico', REALIZADOS: 'Realizados', OPERACIONAL: 'Operacional', MEDIA_MOVEL: 'Média Móvel', ETS: 'ETS',
  BASE: 'Base', OTIMISTA: 'Otimista', CONSERVADOR: 'Conservador', PERSONALIZADO: 'Personalizado',
  CRIACAO: 'Criação', AJUSTE: 'Ajuste', SUBMISSAO: 'Submissão', APROVACAO: 'Aprovação', DEVOLUCAO: 'Devolução',
  PLANO_PUBLICADO_TARDIAMENTE: 'Plano publicado após o início do mês', PERIODO_NAO_FECHADO: 'Mês ainda não fechado', SEM_REALIZADO: 'Realizado em falta',
  REALIZADO_APOS_CORTE: 'Realizado conhecido após o corte', SEM_LOTE_OPERACIONAL: 'Sem lote operacional', SEM_REGISTO_OPERACIONAL: 'Sem registo operacional',
  OPERACIONAL_APOS_CORTE: 'Operacional conhecido após o corte', PREVISTO: 'Previsto', RECURSO: 'Método de recurso', INSUFICIENTE: 'Histórico insuficiente', ERRO: 'Erro',
  ADMIN: 'Administrador', PLANEADOR: 'Planeador', COMERCIAL: 'Comercial', APROVADOR: 'Aprovador', CONSUMIDOR: 'Consumidor' }[value] || value || 'Indisponível');
export function badge(value) {
  const tone = ['ATIVO', 'VALIDADO', 'CONCLUIDA', 'CONCLUIDO', 'APROVADA', 'PREVISTO'].includes(value) ? 'good' : ['INATIVO', 'REJEITADO', 'DEVOLVIDA', 'ERRO', 'FALHOU'].includes(value) ? 'bad' : ['POR_ATIVAR', 'EM_REVISAO', 'INSUFICIENTE', 'RECURSO'].includes(value) ? 'warn' : 'neutral';
  return `<span class="badge ${tone}"><span></span>${esc(label(value))}</span>`;
}
const paths = {
  search: '<circle cx="10.5" cy="10.5" r="7"/><path d="m16 16 5 5"/>',
  pdf: '<path d="M5 3h10l4 4v14H5zM14 3v5h5M12 10v7m-3-3 3 3 3-3"/>',
  bell: '<path d="M18 9a6 6 0 0 0-12 0c0 5-2.5 6-2.5 8h17C20.5 15 18 14 18 9ZM10 20a2.4 2.4 0 0 0 4 0M12 2v1"/>',
  undo: '<path d="m9 4-6 6 6 6M3 10h11a6 6 0 0 1 6 6v3"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6m0-10h.01"/>',
  home: '<path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z"/>',
  box: '<path d="m12 3 9 5-9 5-9-5 9-5Zm-9 5v10l9 5 9-5V8M12 13v10M7.5 5.5l9 5"/>',
  upload: '<path d="M12 16V3m-5 5 5-5 5 5M4 16v5h16v-5"/>',
  trend: '<path d="M3 20h18M4 16l5-6 5 3 7-9m-6 0h6v6"/>',
  layers: '<path d="m12 3 10 5-10 5L2 8l10-5Zm-10 9 10 5 10-5M2 16l10 5 10-5"/>',
  check: '<path d="M9 3H5v18h14V3h-4M9 2h6v4H9zM8 13l3 3 5-6"/>',
  chart: '<path d="M3 3v18h18M8 16V9m5 7V5m5 11v-5"/>',
  people: '<circle cx="9" cy="7" r="4"/><path d="M1 21v-3a8 8 0 0 1 16 0v3m0-18a4 4 0 0 1 0 8m4 10v-3a8 8 0 0 0-3-6"/>',
  expand: '<path d="M4 10V4h6m4 0h6v6m0 4v6h-6m-4 0H4v-6"/>',
  collapse: '<path d="M10 4v6H4m16 0h-6V4m0 16v-6h6M4 14h6v6"/>',
  chevron: '<path d="m9 6 6 6-6 6"/>',
  arrow: '<path d="M4 12h16m-6-6 6 6-6 6"/>',
  logout: '<path d="M9 3H3v18h6m5-4 5-5-5-5M8 12h12"/>',
  plus: '<path d="M12 4v16M4 12h16"/>',
  refresh: '<path d="M20 8a9 9 0 1 0 1 8M20 2v6h-6"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 11h18m-13 4h2m4 0h2"/>',
  list: '<path d="M8 5h12M8 12h12M8 19h12M4 5h.01M4 12h.01M4 19h.01"/>',
  grid: '<rect x="4" y="4" width="6" height="6" rx="1"/><rect x="14" y="4" width="6" height="6" rx="1"/><rect x="4" y="14" width="6" height="6" rx="1"/><rect x="14" y="14" width="6" height="6" rx="1"/>',
};
export const icon = (name, size = 20) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name] || paths.chart}</svg>`;
export function initials(name) {
  const words = name.trim().split(/\s+/);
  const first = [...words[0]][0] || '';
  const last = words.length > 1 ? [...words.at(-1)][0] : '';
  return (first + last).toLocaleUpperCase('pt-PT');
}

export function memberAvatar(user, { prominent = false } = {}) {
  const size = prominent ? 144 : 32;
  const photo = user.temFoto ? `<img src="/api/v1/utilizadores/${esc(encodeURIComponent(user.id))}/foto" alt="" width="${size}" height="${size}" loading="${prominent ? 'eager' : 'lazy'}">` : '';
  return `<span class="inline-photo member-avatar${prominent ? ' member-portrait' : ''}" data-inline-photo aria-hidden="true"><span>${esc(initials(user.nome))}</span>${photo}</span>`;
}

export function productThumbnail(product, { current = false, gallery = false } = {}) {
  const size = gallery ? 256 : 36;
  const photo = product?.temFoto ? `<img src="/api/v1/produtos/${esc(encodeURIComponent(product.id))}/foto" alt="${current ? 'Foto atual do produto' : ''}" width="${size}" height="${size}" ${current ? '' : 'loading="lazy"'}>` : '';
  const fallback = gallery ? `<span class="catalogue-photo-placeholder">${icon('box', 28)}<span>Sem foto</span></span>` : icon('box', 18);
  return `<span class="inline-photo product-thumbnail" data-inline-photo ${current || gallery ? '' : 'aria-hidden="true"'}>${fallback}${photo}</span>`;
}

export const button = (text, action, data = '', style = '') => `<button type="button" class="btn ${style}" data-action="${action}" ${data}>${text}</button>`;
export const pdfButton = (report, id, selection = '') => button(icon('pdf',16) + 'Exportar PDF', 'report-pdf',
  `data-report="${report}" data-id="${esc(id)}" ${selection}`);
let fieldId = 0;
export const field = (text, input, help = '') => {
  const id = 'field-' + (++fieldId);
  const control = input.replace(/^<(input|select|textarea)\b/, `<$1 id="${id}"${help ? ` aria-describedby="${id}-help"` : ''}`);
  return `<div class="field"><label for="${id}">${text}</label>${control}${help ? `<small id="${id}-help">${help}</small>` : ''}</div>`;
};
export const input = (name, type = 'text', value = '', attrs = '') => `<input name="${name}" type="${type}" value="${esc(value)}" ${attrs}>`;
export const select = (name, items, selected = '', required = true) => `<select name="${name}" ${required ? 'required' : ''}><option value="">${required ? 'Selecionar…' : 'Nenhum'}</option>${items.map(([id, text]) => `<option value="${esc(id)}" ${String(id) === String(selected) ? 'selected' : ''}>${esc(text)}</option>`).join('')}</select>`;
const definitions = {
  'SHA-256': 'Identifica o conteúdo do ficheiro. Se duas cópias tiverem códigos diferentes, o conteúdo mudou.',
  MAE: 'Erro médio absoluto. Indica, em unidades do produto, quanto a previsão se afasta em média da procura real.',
  MAPE: 'Erro percentual absoluto médio. Mede o erro em percentagem da procura real. Exclui os meses com procura zero.',
};
let helpId = 0;
function helpButton(label, description) {
  const id = 'help-' + ++helpId;
  return `<button type="button" class="term-help" aria-label="${esc(label)}" aria-describedby="${id}" popovertarget="${id}">${icon('info', 16)}</button><span class="term-definition" role="tooltip" id="${id}" popover>${esc(description)}</span>`;
}
export function termHelp(term) {
  return helpButton(`O que significa ${term}?`, definitions[term]);
}

export const empty = (title, detail = '') => `<div class="empty">${icon('layers', 30)}<h3>${esc(title)}</h3>${detail ? `<p>${esc(detail)}</p>` : ''}</div>`;
const numericHeaders = new Set(['Registos', 'Linhas', 'Células', 'Horizonte', 'Produtos previstos', 'Revisões guardadas', 'Ajustes locais', 'Fator', 'Quantidade', 'Quantidade aprovada', 'Previsão base', 'Base', 'Calculada', 'Final', 'Desvio', 'Pares / candidatos', 'Cobertura', 'MAE MM', 'MAE ETS', 'MAE base', 'MAE aprovado', 'MAPE base', 'MAPE aprovado', 'MAPE MM', 'MAPE ETS', 'Solicitadas / satisfeitas', 'Dias observados / sem stock', 'Stock / limite', 'Perdas', 'Realizado', 'Média Móvel', 'ETS', 'Base / aprovado', 'Serviço / rutura', 'Excesso / perdas']);
export const table = (headers, rows, title = 'Ainda não há registos', detail = '') => rows.length ? `<div class="table-wrap"><table><thead><tr>${headers.map(h => `<th scope="col"${numericHeaders.has(h) ? ' class="numeric"' : ''}>${h || '<span class="visually-hidden">Ações</span>'}</th>`).join('')}</tr></thead><tbody>${rows.map(row => `<tr>${row.map((cell, i) => `<td${numericHeaders.has(headers[i]) ? ' class="numeric"' : ''}>${cell ?? 'Indisponível'}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : empty(title, detail);
export const panel = (title, subtitle, content, actions = '', beforeFilters = '') => {
  const context = subtitle && subtitle.length <= 80 && !/[.!?]$/.test(subtitle);
  const help = subtitle && !context;
  const filters = [];
  content = content.replace(/<form class="table-search"[\s\S]*?<\/form>/g, form => { filters.push(form);return ''; });
  if (filters.some(form => /value="[^"<>]+"/.test(form)) && content.includes('class="empty"')) {
    content = content.replace(/<div class="empty">[\s\S]*?<\/div>/g, empty('Nenhum resultado para estes filtros', 'Altera a pesquisa ou usa Limpar filtros.'));
  }
  return `<section class="panel"><div class="panel-head"><div><h2>${title}</h2>${context ? `<p class="panel-caption">${subtitle}</p>` : ''}</div><div class="actions">${actions}</div>${help ? helpButton('Sobre esta secção: ' + title, subtitle) : ''}</div>${beforeFilters}${filters.join('')}${content}</section>`;
};
export const metric = (name, value, note, tone = '') => `<article class="metric ${tone}"><p>${esc(name)}</p><strong>${esc(value)}</strong><small>${esc(note)}</small></article>`;
const tableSearch = search => {
  if (!search) return '';
  const { key, values, months } = search;
  const hint = key === 'lots' ? 'N.º do lote, ficheiro ou origem' : key === 'team' ? 'Nome, email, perfil ou ID' : ['forecastLines', 'lotRows', 'revisionLines', 'planLines', 'comparison', 'backtestCells', 'backtestGroups', 'assessmentCells', 'diagnostics', 'audit'].includes(key) ? 'Código, produto ou texto' : 'Número, nome ou texto';
  const range = months ? `<button type="button" class="btn date-toggle" aria-expanded="${!!(values.desde || values.ate)}" aria-controls="dates-${esc(key)}">${icon('calendar', 16)} Período</button>
    <div id="dates-${esc(key)}" class="date-fields">
      ${field('Mês inicial', input('desde', 'month', values.desde || ''))}
      ${field('Mês final', input('ate', 'month', values.ate || ''))}
    </div>` : '';
  return `<form class="table-search" data-search-key="${esc(key)}">
    ${field('Pesquisar nesta tabela', input('busca', 'search', values.busca || '', `maxlength="160" placeholder="${esc(hint)}"`))}
    ${range}
    <button type="submit" class="btn">Pesquisar</button>
    ${button('Limpar filtros', 'clear-table-search', `data-key="${esc(key)}"`, 'link')}
    <span class="visually-hidden">Pesquisa em todas as páginas</span>
  </form>`;
};
export const pager = (data, key) => `${tableSearch(data.search)}<div class="pagination"><span>${esc(data.totalElements)} ${data.totalElements === 1 ? 'registo' : 'registos'} · Página ${data.page + 1} de ${Math.max(1, data.totalPages)}</span><div>${button('Anterior', 'page', `data-key="${key}" data-page="${data.page - 1}" ${data.page <= 0 ? 'disabled' : ''}`)}${button('Seguinte', 'page', `data-key="${key}" data-page="${data.page + 1}" ${data.page + 1 >= data.totalPages ? 'disabled' : ''}`)}</div></div>`;
export function chartScale(numbers, { intervals = 4, padding = .15 } = {}) {
  const low = Math.min(...numbers), high = Math.max(...numbers);
  const span = high - low || Math.max(Math.abs(high) * .02, 1);
  const margin = span * padding;
  let min = low - margin, max = high + margin;
  if (low >= 0) min = Math.max(0, min);
  const raw = (max - min) / intervals, power = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].find(n => n * power >= raw) * power;
  min = Math.floor(min / step) * step;max = Math.ceil(max / step) * step;
  return { min, max, step, ticks: Array.from({ length: Math.round((max - min) / step) + 1 }, (_, i) => min + i * step) };
}
export function tickFormatter(step) {
  return new Intl.NumberFormat('pt-PT', {
    useGrouping: 'always',
    maximumFractionDigits: Math.min(10, Math.max(0, 1 - Math.floor(Math.log10(step)))),
  });
}
