import { tableSize } from './table-preferences.mjs';
import { autoDraft } from './drafts.mjs';
import { nextLink } from './ui.mjs';
import { cycleView, cycleSummary } from './cycles.mjs';
import { executivePanel, selectOverviewPlan } from './executive.mjs';
import {bulkBar,bulkNumber,mountBulk,pick} from './bulk.mjs';
import { financeView } from './finance.mjs';
import { stockView, stockAlerts } from './stocks.mjs';
import { capacityView } from './capacity.mjs';
import { alertCenter } from './alerts.mjs';
import { modelPanel } from './model-comparison.mjs';
import { lineChart } from './monthly-chart.mjs';
import { createChartControls, overviewProduct } from './chart-controls.mjs';
import { resultSummary } from './results.mjs';
import { pdfButton, termHelp, summaryNumber, esc, quantity as q, factorValue, revisionCaption, percent, date, month, monthRange, label, badge, icon, button as b, field, select, input, table, panel, pager, empty, independent, role, memberAvatar, productThumbnail } from './ui.mjs';
import { renderInsightContent } from './insight.mjs';

const rowAction = (text, action, id) => b(text, action, `data-id="${esc(id)}"`, 'small');
const meta = values => `<div class="detail-meta">${values.map(([name, value]) => `<div><small>${name}</small><p>${value}</p></div>`).join('')}</div>`;
const info = (text, warn = false) => `<div class="info ${warn ? 'warn' : ''}">${text}</div>`;

export function createViews(ctx) {
  const { api, state, writer, charts = createChartControls(state) } = ctx;
  const noMonths = new Set(['products', 'diagnostics', 'lotRowsErrors', 'backtestGroups', 'team']);
  const filterParams = key => {
    const values = state.tableFilters?.[key] || {};
    const params = new URLSearchParams();
    for (const field of ['busca', 'desde', 'ate']) if (values[field]) params.set(field, values[field]);
    if (state.orders?.[key]) params.set('ordem', state.orders[key]);
    return params.toString();
  };
  const searchable = (data, key) => ({ ...data, search: key === 'products' ? null : { key, values: state.tableFilters?.[key] || {}, months: !noMonths.has(key) } });
  const page = async (key, path, size = tableSize(state,key)) => searchable(await api.get(`${path}${path.includes('?') ? '&' : '?'}size=${size}&page=${state.pages[key] || 0}&${filterParams(key)}`), key);
  async function detailLines(key, path, params) {
    if (params?.get('exato') !== '1') return page(key, path);
    const filters = state.tableFilters[key] || {};
    const valid = value => /^[1-9][0-9]{3}-(0[1-9]|1[0-2])$/.test(value) && value !== '9999-12';
    const period = params.get('mes');
    if (filters.busca && filters.busca.length <= 160 && valid(filters.desde) && valid(filters.ate) &&
        valid(period) && period >= filters.desde && period <= filters.ate) {
      // Keep all months on one page, including November and December.
      const result = await page(key, path + '?exato=true', 12);
      if (result.items.some(row => String(row.produtoId) === params.get('produto') && row.periodo === period)) return result;
    }
    delete state.tableFilters[key];
    state.pages[key] = 0;
    for (const field of ['busca', 'desde', 'ate']) params.delete(`f_${key}_${field}`);
    for (const field of ['produto', 'mes', 'inicio', 'meses', 'exato']) params.delete(field);
    return { ...await page(key, path), cleared: true };
  }
  const selectionNotice = lines => lines.cleared ? info('O produto ou o período da ligação não está disponível. O filtro foi removido.', true) : '';
  const heading = (reference, title, subtitle, actions = '', attributes = '') => `<div class="page-heading" ${attributes}><div><h1>${title}</h1>${reference ? `<p class="heading-reference">${reference}</p>` : ''}${subtitle ? `<p class="heading-context">${subtitle}</p>` : ''}</div><div class="actions">${actions}</div></div>`;
  const newButton = (text, kind, extra = '') => writer() ? b(icon('plus', 16) + text, 'dialog', `data-kind="${kind}" ${extra}`, 'primary') : '';
  const firstVisit = data => !data.totalElements && !data.items.length && !data.page &&
    !Object.values(data.search?.values || {}).some(Boolean);
  async function hasLot(type) {
    for (let page=0; ; page++) {
      const lots = await api.get(`/lotes?size=200&page=${page}`);
      if (lots.items.some(lot=>lot.tipo===type && lot.estado==='VALIDADO')) return true;
      if (page+1 >= (lots.totalPages ?? 1) || !lots.items.length) return false;
    }
  }
  async function forecastStart(compare = false) {
    const title = compare ? 'Ainda não há comparações' : 'Ainda não há previsões';
    if (!writer()) return empty(title, 'Os resultados ficam disponíveis quando a equipa de planeamento os gerar.', '', 'chart');
    if (!await hasLot('HISTORICO')) return empty('Falta o histórico de vendas ou consumo',
      'Importa um ficheiro CSV com os dados mensais por produto. Depois de validado, podes usá-lo para '+(compare?'comparar os modelos.':'prever a procura.'),
      nextLink('importacoes','Importar dados'),'upload');
    return compare ? empty(title,'Usa o histórico para comparar os erros da média móvel e do modelo ETS.',newButton('Nova comparação','backtest'),'chart')
      : empty(title,'Escolhe um histórico validado e indica quantos meses queres prever.',newButton('Gerar previsão','forecast'),'chart');
  }
  const back = (route, text) => `<a class="back" href="#/${route}">← ${text}</a>`;

  async function overview() {
    const view = role(state.user, 'ADMIN') ? adminOverview : ctx.approver() ? approvalOverview :
      writer() ? planningOverview : consultationOverview;
    const cycle = ctx.internal() ? api.get('/ciclos').then(board=>cycleSummary(board,view===adminOverview)).catch(()=>'') : '';
    return view(cycle);
  }

  const overviewDate = () => new Intl.DateTimeFormat('pt-PT', { day: 'numeric', month: 'long' }).format(new Date());
  const planningRoute = stages => `<nav class="planning-route" aria-label="Ciclo de planeamento">${stages.map(([route, name, count, unit], i) => `<a href="#/${route}"><span class="route-number">0${i + 1}</span><span class="route-label">${esc(name)}</span><span class="route-count"><strong>${esc(q(count))}</strong> ${esc(String(count) === '1' ? ({ lotes: 'lote', execuções: 'execução', hipóteses: 'hipótese', publicados: 'publicado' }[unit] || unit) : unit)}</span>${icon('arrow', 16)}</a>`).join('')}</nav>`;
  const workSummary = values => `<div class="work-summary">${values.map(([key, name, value, tone = '']) => `<div data-indicator="${key}" class="${tone}"><span>${esc(name)}</span><strong>${esc(q(value))}</strong></div>`).join('')}</div>`;
  const hero = (title, description, action, signal, signalLabel, tone = '') => `<section class="planning-hero ${tone}" aria-label="Em foco"><div class="hero-copy"><h2>${title}</h2><p>${description}</p><div class="actions">${action}</div></div><div class="hero-signal"><span class="hero-date">${icon('calendar', 15)} ${esc(overviewDate())}</span><strong>${esc(q(signal))}</strong><span>${esc(signalLabel)}</span></div></section>`;
  const planRows = plans => plans.items.length ? `<div class="work-list">${plans.items.map(p => `<a class="work-item" href="#/plano/${esc(p.id)}"><span class="work-symbol">${icon('check', 21)}</span><span class="work-copy"><strong>Plano #${esc(p.id)}</strong><small>Revisão #${esc(p.revisaoId)} · ${esc(date(p.publicadoEm))}</small></span><span class="work-meta">${esc(p.totalLinhas)} ${p.totalLinhas === 1 ? 'quantidade' : 'quantidades'}</span><span class="work-open">${icon('arrow', 18)}</span></a>`).join('')}</div>` : empty('Ainda não há planos publicados');
  const revisionRows = (data, decision = false) => data.items.length ? `<div class="work-list">${data.items.map(item => {
    const r = item.revisao;
    return `<a class="work-item" href="#/revisao/${esc(r.id)}"><span class="work-symbol ${r.estado === 'DEVOLVIDA' ? 'copper' : ''}">${icon(decision ? 'check' : 'layers', 21)}</span><span class="work-copy"><strong>${esc(item.cenarioNome)}</strong><small>${esc(revisionCaption(r))} · ${esc(item.autorNome)}</small></span><span class="work-meta">${badge(r.estado)}<small>${esc(date(decision ? r.submetidoEm : r.criadoEm))}</small></span><span class="work-open">${icon('arrow', 18)}</span></a>`;
  }).join('')}</div>` : empty(decision ? 'Sem revisões à espera de decisão' : 'Sem revisões neste estado');
  const overviewHelp = (summary, text) => `<details class="overview-disclosure"><summary>${summary}</summary><p>${text}</p></details>`;

  async function overviewSelection(plans) {
    if (!plans.items.length) return {options: []};
    const [options, preferences] = await Promise.all([
      plans.totalPages > 1 ? api.all('/planos') : plans.items,
      api.get('/planos/preferencias').catch(() => ({}))
    ]);
    const requested = state.overviewPlan || state.activePlan;
    const plan = selectOverviewPlan(options, requested, preferences);
    if (plan) {
      ctx.usePlan?.(plan.id);
      if (requested && String(plan.id) !== String(requested)) ctx.planUnavailable?.(plan);
    }
    return {options, plan, favorite: preferences.favorito};
  }

  async function overviewIndicators(plans) {
    const {options, plan, favorite} = await overviewSelection(plans);
    return executivePanel(api, options, plan, ctx.internal(), undefined, favorite);
  }

  const focusPanel = (symbol, caption, title, description, action) =>
    `<section class="planning-hero" aria-label="Em foco">
      <div class="hero-copy"><span>${icon(symbol,18)} ${esc(caption)}</span>
        <h2>${esc(title)}</h2><p>${esc(description)}</p></div>
      <div class="actions">${action}</div></section>`;

  async function approvalOverview(cycle) {
    const [pending, returned, approved, plans] = await Promise.all([
      page('pendingRevisions', '/revisoes?estado=EM_REVISAO'), api.get('/revisoes?estado=DEVOLVIDA&size=1'),
      api.get('/revisoes?estado=APROVADA&size=1'), api.get('/planos?size=5'),
    ]);
    const total = Number(pending.totalElements);
    const action = total
      ? b((total === 1 ? 'Ver 1 revisão pendente' : 'Ver ' + total + ' revisões pendentes') + icon('arrow',16), 'pending-queue')
      : '<a class="btn" href="#/planos">Consultar planos ' + icon('arrow',16) + '</a>';
    return `<div class="workbench role-dashboard">` + heading('', 'Centro de aprovações', '', b(icon('refresh', 15) + 'Atualizar fila', 'refresh')) + await cycle +
      focusPanel('check','Fila de aprovação',total ? (total===1?'1 revisão por decidir':q(total)+' revisões por decidir') : 'Fila em dia',
        total ? 'Começa pelas revisões mais antigas.' : 'Todas as revisões submetidas têm uma decisão.',action) +
      workSummary([['waiting','A aguardar aprovação', pending.totalElements], ['returned','Devolvidas', returned.totalElements, 'copper'], ['approved','Aprovadas', approved.totalElements], ['published','Planos publicados', plans.totalElements]]) +
      `<div class="overview-columns"><div data-block="pending" id="pending-queue" tabindex="-1">${panel('Revisões à espera de decisão', 'Mais antigas primeiro · toda a equipa', revisionRows(pending, true) + pager(pending, 'pendingRevisions'))}</div><aside data-block="plans">${panel('Planos recentes', '', planRows(plans), '<a class="btn link" href="#/planos">Ver todos →</a>')}${overviewHelp('O que posso aprovar?', 'Não podes decidir sobre revisões que criaste ou que incluam ajustes teus.')}</aside></div>` + await overviewIndicators(plans) + '</div>';
  }

  async function planningOverview(cycle) {
    const [drafts, returned, pending, plans, lots, forecasts, cases] = await Promise.all([
      page('draftRevisions', '/revisoes?estado=RASCUNHO'), page('returnedRevisions', '/revisoes?estado=DEVOLVIDA'),
      api.get('/revisoes?estado=EM_REVISAO&size=1'), api.get('/planos?size=1'), api.get('/lotes?size=1'),
      api.get('/execucoes-previsao?size=1'), api.get('/cenarios?size=1'),
    ]);
    const hasWork = drafts.totalElements || cases.totalElements;
    const ready = hasWork || forecasts.totalElements || (lots.totalElements && await hasLot('HISTORICO'));
    const [title, description, path, label] = returned.totalElements
      ? ['Revisões devolvidas', 'Consulta o motivo da devolução antes de corrigir os ajustes.', 'revisao/'+returned.items[0].revisao.id, 'Ver revisão']
      : drafts.totalElements
        ? ['Revisões em preparação', drafts.items[0].cenarioNome, 'revisao/'+drafts.items[0].revisao.id, 'Retomar revisão']
        : hasWork
          ? ['Cenários da equipa', 'Compara os ajustes antes de submeter uma revisão.', 'cenarios', 'Explorar cenários']
          : forecasts.totalElements
            ? ['Criar um cenário', 'Escolhe a previsão de origem.', 'previsoes', 'Ver previsões']
            : ready
              ? ['Primeira previsão', 'Escolhe um histórico de vendas ou consumo.', 'previsoes', 'Gerar previsões']
              : ['Histórico de vendas', 'Importa as vendas ou o consumo por produto e por mês.', 'importacoes', 'Importar dados'];
    const actions = ready ? '<a class="btn" href="#/importacoes">Importar dados</a><a class="btn primary" href="#/previsoes">Gerar previsões</a>' : nextLink('produtos','Abrir catálogo');
    return `<div class="workbench role-dashboard">` + heading('', 'Espaço de planeamento', '', actions) + await cycle +
      focusPanel('layers',q(drafts.totalElements)+(drafts.totalElements===1?' rascunho da equipa':' rascunhos da equipa'),title,description,nextLink(path,label)) +
      planningRoute([['importacoes', 'Dados', lots.totalElements, 'lotes'], ['previsoes', 'Previsão', forecasts.totalElements, 'execuções'], ['cenarios', 'Cenários', cases.totalElements, 'hipóteses'], ['planos', 'Plano', plans.totalElements, 'publicados']]) +
      `<div class="overview-columns"><div data-block="drafts">${panel('Revisões em preparação', 'Mais recentes primeiro · toda a equipa', revisionRows(drafts) + pager(drafts, 'draftRevisions'))}</div><aside data-block="returned">${panel('Revisões devolvidas', returned.totalElements ? 'A corrigir numa nova revisão' : '', revisionRows(returned) + pager(returned, 'returnedRevisions'))}${workSummary([['waiting','A aguardar aprovação', pending.totalElements], ['published','Planos publicados', plans.totalElements]])}${overviewHelp('Como continuo uma revisão devolvida?', 'Consulta o motivo da devolução e cria uma nova revisão com as correções.')}</aside></div>` + await overviewIndicators(plans) + '</div>';
  }

  async function consultationOverview(cycle) {
    const commercial = role(state.user, 'COMERCIAL');
    const [plans, assessments, forecasts, cases, products] = await Promise.all([
      api.get('/planos?size=5'), api.get('/avaliacoes?size=5'),
      commercial ? api.get('/execucoes-previsao?size=5') : null,
      commercial ? api.get('/cenarios?size=1') : null, commercial ? null : api.get('/produtos?size=1&ativo=true'),
    ]);
    const latestPlan = plans.items[0], lastResult=assessments.items[0];
    const highlight = !commercial && lastResult
      ? focusPanel('chart','Última avaliação','Plano #'+lastResult.planoId,monthRange(lastResult.periodoInicio,lastResult.periodoFim),nextLink('avaliacao/'+lastResult.id,'Consultar avaliação'))
      : focusPanel('trend','Último plano publicado',latestPlan?'Plano #'+latestPlan.id:'Sem plano publicado',
          latestPlan?monthRange(latestPlan.periodoInicio,latestPlan.periodoFim):'Os planos ficam disponíveis após a aprovação.',
          nextLink('monitorizacao','Acompanhar resultados'));
    const focus = commercial ? panel('Previsões recentes', '', forecasts.items.length ? `<div class="work-list">${forecasts.items.map(e => `<a class="work-item" href="#/previsao/${esc(e.id)}"><span class="work-symbol">${icon('trend', 21)}</span><span class="work-copy"><strong>${esc(label(e.metodo))} · #${esc(e.id)}</strong><small>${esc(e.horizonteMeses)} ${e.horizonteMeses === 1 ? 'mês' : 'meses'} · ${esc(month(e.ultimoPeriodoTreino))}</small></span><span class="work-meta">${badge(e.estado)}</span><span class="work-open">${icon('arrow', 18)}</span></a>`).join('')}</div>` : empty('Ainda não há previsões'), '<a class="btn link" href="#/backtests">Comparar modelos →</a>')
      : panel('Avaliações recentes', '', assessments.items.length ? `<div class="work-list">${assessments.items.map(a => `<a class="work-item" href="#/avaliacao/${esc(a.id)}"><span class="work-symbol">${icon('chart', 21)}</span><span class="work-copy"><strong>Avaliação #${esc(a.id)} · Plano #${esc(a.planoId)}</strong><small>${esc(monthRange(a.periodoInicio, a.periodoFim))}</small></span><span class="work-open">${icon('arrow', 18)}</span></a>`).join('')}</div>` : empty('Ainda não há avaliações'), '<a class="btn link" href="#/monitorizacao">Monitorização →</a>');
    return `<div class="workbench role-dashboard">` + heading('', commercial ? 'Acompanhamento comercial' : 'Planos e resultados', '', commercial ? '<a class="btn primary" href="#/cenarios">Comparar cenários</a>' : '<a class="btn primary" href="#/planos">Consultar planos</a>') + await cycle +
      highlight +
      workSummary(commercial ? [['forecasts','Previsões', forecasts.totalElements], ['scenarios','Cenários', cases.totalElements], ['published','Planos publicados', plans.totalElements], ['assessments','Avaliações', assessments.totalElements]] : [['catalogue','Produtos ativos', products.totalElements], ['published','Planos publicados', plans.totalElements], ['assessments','Avaliações', assessments.totalElements]]) +
      `<div class="overview-columns"><div data-block="plans">${panel('Planos recentes', '', planRows(plans), '<a class="btn link" href="#/planos">Ver todos →</a>')}</div><aside data-block="${commercial?'forecasts':'results'}">${focus}</aside></div>` + await overviewIndicators(plans) + '</div>';
  }

  async function adminOverview(cycle) {
    const [products, executions, cases, plans, lots] = await Promise.all([
      api.get('/produtos?size=1&ativo=true'), api.get('/execucoes-previsao?size=5'),
      api.get('/cenarios?size=1'), api.get('/planos?size=5'), api.get('/lotes?size=4'),
    ]);
    const {options: availablePlans, plan: latestPlan, favorite} = await overviewSelection(plans);
    const execution = executions.items.find(e => e.estado === 'CONCLUIDA' && e.totalLinhas > 0);
    let indicators = '';
    let chart = empty('Sem quantidades disponíveis','Consulta os dados do plano selecionado.', '', 'chart');
    if (!latestPlan && !execution) {
      chart = !products.totalElements
        ? empty('O teu planeamento começa aqui','Define o código e a unidade de medida do primeiro produto.',nextLink('produtos','Abrir catálogo'),'catalogue')
        : executions.totalElements
          ? empty('Ainda não há quantidades previstas','Consulta os diagnósticos da previsão para verificar os dados.',nextLink('previsoes','Ver previsões'),'chart')
          : await forecastStart();
    }
    let chartSubtitle = 'Previsão base e quantidades aprovadas', chartAction = '';
    if (latestPlan || execution) {
      const source = latestPlan ? `/planos/${latestPlan.id}` : `/execucoes-previsao/${execution.id}`;
      const lines = api.all(source + '/linhas');
      const [rows, summary] = await Promise.all([lines, executivePanel(api, availablePlans, latestPlan, true, lines, favorite, {strategic:true})]);
      indicators = summary;
      if (rows.length) {
        chartSubtitle = latestPlan ? 'Plano #' + esc(latestPlan.id) : 'Execução #' + esc(execution.id);
        chartAction = `<a class="btn link small" data-chart-detail="${latestPlan ? 'planLines' : 'forecastLines'}" href="#/${latestPlan ? 'plano/' + esc(latestPlan.id) : 'previsao/' + esc(execution.id)}">Ver detalhe ${icon('arrow', 14)}</a>`;
        chart = charts.render('overview' + source, rows, ({ first, points, product, dates, buttons }) => {
          const series = [{ name: 'Previsão base', values: points.map(l => l.quantidadeBase) }];
          if (latestPlan) series.push({ name: 'Plano aprovado', values: points.map(l => l.quantidade) });
          const overview = {
            tools: `<div class="chart-options"><span title="Escala vertical ajustada aos valores">Quantidade (${esc(first.unidade)})</span>${buttons}</div>`,
            context: `<span>${chartSubtitle}</span>${dates}`,
            action: chartAction
          };
          return `<div class="chart-toolbar"><h2>Da previsão ao plano</h2><div class="chart-product">${icon('box',17)}${product}</div></div>` +
            lineChart(points.map(l => l.periodo), series, `Previsão e planeamento de ${first.produto}, em ${first.unidade}`, {overview});
        }, { defaultProduct: overviewProduct(rows) });
      }
    }
    const catalogue = indicators ? `<a href="#/produtos">${esc(q(products.totalElements))} ${products.totalElements === 1 ? 'produto ativo' : 'produtos ativos'}</a>` : '';
    const cyclePanel = await cycle;
    const route = planningRoute([['importacoes', 'Dados', lots.totalElements, 'lotes'], ['previsoes', 'Previsão', executions.totalElements, 'execuções'], ['cenarios', 'Cenários', cases.totalElements, 'hipóteses'], ['planos', 'Plano', plans.totalElements, 'publicados']]);
    const chartPanel = chartAction ? `<section class="panel">${chart}</section>` : panel('Da previsão ao plano', chartSubtitle, chart);
    const strategic = cyclePanel && indicators;
    return `<div class="workbench admin-dashboard">` + heading('', 'Visão geral', '', newButton('Importar CSV','import')) + cyclePanel +
      (indicators ? indicators
        : hero('Da procura <em>à decisão.</em>', 'Acompanha as previsões e os planos da tua equipa.', executions.totalElements ? nextLink('cenarios','Explorar cenários') : nextLink('produtos','Ver produtos'), products.totalElements, products.totalElements === 1 ? 'produto ativo no catálogo' : 'produtos ativos no catálogo')) +
      (strategic ? '' : route) +
      `<div class="overview-columns"><div class="dashboard-chart" data-block="chart">${chartPanel}</div><aside data-block="plans">${panel('Planos recentes', '', planRows(plans), '<a class="btn link" href="#/planos">Ver todos →</a>')}</aside></div>` +
      (strategic ? route : '') +
      (indicators ? `<div class="overview-actions">${catalogue}<a href="#/cenarios">Explorar cenários ${icon('arrow',16)}</a></div>` : '') +
      `<details class="overview-disclosure overview-imports"><summary>Últimas importações <span>${esc(lots.totalElements)} ${lots.totalElements === 1 ? 'lote' : 'lotes'}</span></summary>${lots.items.length ? `<div class="work-list">${lots.items.map(l => `<a class="work-item" href="#/lote/${esc(l.id)}"><span class="work-symbol">${icon('upload', 20)}</span><span class="work-copy"><strong>${esc(l.nomeFicheiro)}</strong><small>${esc(label(l.tipo))} · ${esc(date(l.importadoEm))}</small></span><span class="work-meta">${badge(l.estado)}</span><span class="work-open">${icon('arrow', 18)}</span></a>`).join('')}</div>` : empty('Ainda não há importações')}</details></div>`;
  }

  async function products(id) {
    if (id) {
      const product = await api.get('/produtos/' + encodeURIComponent(id));
      const edit = writer() ? b('Editar produto','edit-product',`data-id="${esc(product.id)}"`,'primary') : '';
      return back('produtos','Voltar ao catálogo') +
        heading('Produto #'+esc(product.id),esc(product.nome),'',edit) +
        `<section class="catalogue-detail" aria-label="Ficha do produto">
          ${product.temFoto ? `<div class="product-card-image">${productThumbnail(product,{gallery:true})}</div>` : ''}
          ${meta([['Código',esc(product.codigo)],['Unidade',esc(product.unidade)],['Estado',badge(product.ativo ? 'ATIVO' : 'INATIVO')]])}
        </section>`;
    }
    const gallery = state.productView === 'gallery';
    const productStatus = state.productStatus || 'ativo';
    const params = new URLSearchParams();
    if (state.search) params.set('q', state.search);
    if (productStatus !== 'todos') params.set('ativo', String(productStatus === 'ativo'));
    const data = await page('products', '/produtos?' + params, gallery ? 8 : tableSize(state,'products'));
    const canEdit = writer();
    if (!data.items.length && !state.search && productStatus !== 'inativo' && !data.page) {
      const archived = productStatus === 'ativo' && (await api.get('/produtos?size=1&ativo=false')).totalElements;
      if (!archived) return heading('', 'Catálogo de produtos', '') + empty('Ainda não há produtos',
        canEdit ? 'Indica o código, o nome e a unidade de medida do primeiro produto.' : 'Os produtos aparecem aqui assim que a equipa os adicionar ao catálogo.',
        newButton('Novo produto','product'),'catalogue');
    }
    const status = product => badge(product.ativo ? 'ATIVO' : 'INATIVO');
    const edit = product => rowAction('Editar', 'edit-product', product.id);
    const toolbar = `<form id="product-search" class="toolbar catalogue-toolbar">
      <div class="catalogue-search">
        ${field('Procurar no catálogo', input('q', 'search', state.search || '', 'placeholder="Código ou nome do produto" maxlength="160"'))}
        <button class="btn" type="submit">Pesquisar</button>${state.search ? b('Limpar', 'clear-search') : ''}
      </div>
      <div class="catalogue-status">${field('Estado', `<select name="productStatus">${[['ativo', 'Ativos'], ['inativo', 'Arquivados'], ['todos', 'Todos']].map(([value, text]) => `<option value="${value}" ${value === productStatus ? 'selected' : ''}>${text}</option>`).join('')}</select>`)}</div>
      <div class="catalogue-view" role="group" aria-label="Vista do catálogo">
        ${b(icon('list', 16) + 'Lista', 'product-view', `data-view="list" aria-pressed="${!gallery}"`)}
        ${b(icon('grid', 16) + 'Galeria', 'product-view', `data-view="gallery" aria-pressed="${gallery}"`)}
      </div>
    </form>`;
    let results;
    if (!data.items.length) {
      results = empty(state.search ? 'Nenhum produto encontrado' : productStatus === 'inativo' ? 'Não há produtos arquivados' : 'Não há produtos ativos',
        '', b('Ver todos os produtos','reset-catalogue'),'search');
    } else if (gallery) {
      results = `<ul class="product-gallery" role="list" aria-label="Produtos">${data.items.map(product => `
        <li class="product-card">
          <div class="product-card-image">${productThumbnail(product, { gallery: true })}</div>
          <div class="product-card-content">
            <h3>${esc(product.nome)}</h3>
            <div class="product-card-footer">
              <p class="product-card-code">${esc(product.codigo)} <span aria-hidden="true">·</span> ${esc(product.unidade)}</p>
              <div class="product-card-actions">${status(product)}${canEdit ? edit(product) : ''}</div>
            </div>
          </div>
        </li>`).join('')}</ul>`;
    } else {
      results = table(['Código / produto', 'Unidade', 'Estado', ''], data.items.map(product => [
        `<div class="photo-cell">${productThumbnail(product)}<div class="photo-cell-text"><strong>${esc(product.codigo)}</strong><small>${esc(product.nome)}</small></div></div>`,
        esc(product.unidade), status(product), canEdit ? edit(product) : 'Consulta'
      ]));
    }
    const pagination = pager(data, 'products');
    const catalogue = `<section class="panel" aria-label="Produtos">
      <div class="catalogue-controls">${toolbar}${pagination}</div>
      ${results}
    </section>`;
    return heading('', 'Catálogo de produtos', '', newButton('Novo produto', 'product')) + catalogue;
  }

  async function imports() {
    const data = await page('lots', '/lotes');
    if (firstVisit(data)) return heading('', 'Importação de dados', '') + empty('Ainda não há importações',
      writer() ? 'Começa pelo histórico de vendas ou consumo. Os códigos do ficheiro CSV devem coincidir com os do catálogo.' : 'Aqui podes consultar os ficheiros importados pela equipa e os resultados da validação.',
      newButton('Importar CSV','import'),'upload');
    return heading('', 'Importação de dados', '', '<a class="btn" href="#/qualidade">Qualidade dos dados</a>' + newButton('Importar CSV', 'import')) +
      overviewHelp('Que dados posso importar?', 'Para fazer previsões, importa o histórico de vendas ou consumo. Podes associar um calendário e promoções para orientar os ajustes nos cenários.<br>Para avaliar planos, importa a procura real e os dados operacionais.') +
      panel('Lotes recebidos', 'O original e o histórico de cada importação são conservados.', table(['Ficheiro / origem', 'Tipo', 'Registos', 'Estado', 'Recebido', ''], data.items.map(l => [`<strong>${esc(l.nomeFicheiro)}</strong><small>#${esc(l.id)} · ${esc(l.origem)}</small>`, esc(label(l.tipo)), esc(l.totalLinhas), badge(l.estado), esc(date(l.importadoEm)), `<a class="btn small" href="#/lote/${esc(l.id)}">Detalhes</a>`])) + pager(data, 'lots'));
  }
  async function lot(id) {
    const lot = await api.get(`/lotes/${id}`);
    const rejected = lot.estado === 'REJEITADO';
    const types = { CALENDARIO: ['calendario','calendarRows'], PROMOCOES: ['promocoes','campaignRows'], OPERACIONAL: ['operacionais','lotRows'] };
    const [kind, key] = rejected ? ['erros','lotRowsErrors'] : types[lot.tipo] || ['observacoes','lotRows'];
    const data = await page(key, `/lotes/${id}/${kind}`);
    let rows, headers;
    if (rejected) { headers = ['Registo CSV', 'Campo', 'Diagnóstico']; rows = data.items.map(e => [esc(e.numeroLinha), esc(e.campo), `<strong>${esc(e.codigo)}</strong><small>${esc(e.mensagem)}</small>`]); }
    else if (kind === 'calendario') {
      headers = ['Mês', 'Dias úteis', 'Feriados', 'Período especial'];
      rows = data.items.map(r => [esc(month(r.periodo)),esc(r.diasUteis),esc(r.feriados),esc(r.periodoEspecial || 'Sem indicação')]);
    } else if (kind === 'promocoes') {
      const day = value => esc(value.split('-').reverse().join('/'));
      headers = ['Produto', 'Promoção', 'Início', 'Fim'];
      rows = data.items.map(r => [esc(r.produto),esc(r.descricao),day(r.inicio),day(r.fim)]);
    } else if (kind === 'operacionais') {
      headers = ['Produto', 'Mês', 'Solicitadas / satisfeitas', 'Dias observados / sem stock', 'Stock / limite', 'Perdas', 'Disponível'];
      rows = data.items.map(r => [esc(r.produto), esc(month(r.periodo)), `${q(r.valores.unidades_solicitadas)} / ${q(r.valores.unidades_satisfeitas_no_prazo)}`, `${q(r.valores.dias_observados_com_procura)} / ${q(r.valores.dias_com_procura_sem_stock)}`, `${q(r.valores.stock_fecho)} / ${q(r.valores.limite_stock)}`, q(r.valores.unidades_perdidas), esc(date(r.disponivelEm))]);
    } else { headers = ['Produto', 'Mês', 'Tipo', 'Quantidade', 'Unidade', 'Disponível']; rows = data.items.map(r => [esc(r.produto), esc(month(r.periodo)), esc(r.tipo), `<span class="num">${q(r.quantidade)}</span>`, esc(r.unidade), esc(date(r.disponivelEm))]); }
    const forecastAction = ['calendario','promocoes'].includes(kind)
      ? newButton('Gerar previsão', 'forecast', `data-context-lot="${esc(lot.id)}"`)
      : lot.tipo === 'HISTORICO' && lot.estado === 'VALIDADO' ? `<a class="btn" href="#/qualidade/${esc(lot.id)}">Qualidade dos dados</a>` + newButton('Gerar previsão', 'forecast', `data-history="${esc(lot.id)}"`) : '';
    return back('importacoes', 'Importações') + heading('Lote #' + esc(id), esc(lot.nomeFicheiro), 'Origem: ' + esc(lot.origem), badge(lot.estado) + forecastAction) +
      panel('Proveniência', '', meta([['Tipo', esc(label(lot.tipo))], ['Recebido', esc(date(lot.importadoEm))], ['Registos', esc(lot.totalLinhas)], ['Erros', esc(lot.totalErros)], ['Corrige lote', esc(lot.substituiLoteId || 'Não se aplica')]]) + `<details class="lot-technical">
        <summary>Detalhes técnicos</summary>
        <strong>SHA-256</strong>${termHelp('SHA-256')}
        <div class="lot-checksum">
          <code>${esc(lot.sha256)}</code>
          ${b('Copiar', 'copy-checksum', 'aria-label="Copiar SHA-256"', 'small')}
        </div>
      </details>`) +
      (rejected ? info('Corrige os erros e volta a importar o ficheiro.', true) : '') +
      panel(rejected ? 'Diagnósticos da importação' : 'Registos validados', '', table(headers, rows) + pager(data,key));
  }

  async function forecasts() {
    const data = await page('forecasts', '/execucoes-previsao');
    if (firstVisit(data)) return heading('', 'Previsões', '', '<a class="btn" href="#/backtests">Comparar modelos</a>') +
      panel('Execuções de previsão','',await forecastStart());
    return heading('', 'Previsões', '', newButton('Gerar previsão', 'forecast') + '<a class="btn" href="#/backtests">Comparar modelos</a>') +
      panel('Execuções de previsão', 'Abre uma previsão para consultar o histórico e os parâmetros usados.', table(['Execução', 'Método', 'Último mês de treino', 'Horizonte', 'Produtos previstos', 'Estado', ''], data.items.map(e => [`<strong>#${esc(e.id)}</strong><small>Lote #${esc(e.loteHistoricoId)} · ${esc(e.tipoSerie)}</small>`, esc(label(e.metodo)), esc(month(e.ultimoPeriodoTreino)), esc(e.horizonteMeses) + ' meses', esc(e.produtosPrevistos), badge(e.estado), `<a class="btn small" href="#/previsao/${esc(e.id)}">Consultar</a>`])) + pager(data, 'forecasts'));
  }
  async function planningContext(execution, source) {
    const { loteCalendarioId, lotePromocoesId } = source;
    if (!loteCalendarioId && !lotePromocoesId) return '';
    const data = await page('forecastContext', `/execucoes-previsao/${execution}/contexto`);
    const link = (id,name) => id ? `<a class="btn small" href="#/lote/${esc(id)}">${name} #${esc(id)}</a>` : '';
    const rows = data.items.map(row => [
      esc(month(row.periodo)), esc(row.produto || 'Todos os produtos'),
      row.produto ? 'Promoção' : esc(row.diasUteis) + ' dias úteis · ' + esc(row.feriados) + ' feriado' + (row.feriados === 1 ? '' : 's'),
      esc(row.descricao || 'Sem indicação')
    ]);
    return panel('Calendário e promoções', 'Os lotes dão contexto aos ajustes. A previsão base mantém os valores do modelo.',
      (rows.length ? table(['Mês','Produto','Contexto','Descrição'],rows) :
        empty('Sem registos para estes produtos e meses')) + pager(data,'forecastContext'),
      link(loteCalendarioId,'Calendário') + link(lotePromocoesId,'Promoções'));
  }

  async function forecast(id, params) {
    const [e, lines, diagnostics, chartRows] = await Promise.all([api.get(`/execucoes-previsao/${id}`), detailLines('forecastLines', `/execucoes-previsao/${id}/linhas`, params), page('diagnostics', `/execucoes-previsao/${id}/diagnosticos`),
      api.all(`/execucoes-previsao/${id}/linhas`)]);
    return back('previsoes', 'Previsões') + heading('Previsão #' + esc(id), esc(label(e.metodo)) + ' · ' + e.horizonteMeses + (e.horizonteMeses === 1 ? ' mês' : ' meses'), '', badge(e.estado) + (chartRows.length ? pdfButton('execucoes-previsao',id) : '') + `<a class="btn primary" href="#/cenarios?execucaoId=${esc(id)}">Explorar cenários ${icon('arrow', 16)}</a>`) +
      panel('Configuração da execução', '', meta([['Histórico', 'Lote #' + esc(e.loteHistoricoId)], ...(e.parametros?.produtoId ? [['Produto', esc(chartRows[0]?.produto || diagnostics.items[0]?.produto || '#' + e.parametros.produtoId)]] : []), ['Série', esc(e.tipoSerie)], ['Dados conhecidos até', esc(date(e.corteTemporal))], ['Último mês de treino', esc(month(e.ultimoPeriodoTreino))], ['Gerada', esc(date(e.criadoEm))]])) +
      charts.render('forecast-' + id, chartRows, ({ first, points, control }) =>
        panel('Procura prevista' + (first ? ' · ' + esc(first.produto) : ''), '', control + (first ? lineChart(points.map(p => p.periodo), [{ name: 'Previsão base', values: points.map(p => p.quantidadeBase) }]) : empty('Sem previsões disponíveis')))) +
      await planningContext(id,e) +
      selectionNotice(lines) + panel('Quantidades base', '', table(['Produto', 'Mês', 'Horizonte', 'Quantidade', 'Unidade'], lines.items.map(l => [esc(l.produto), `<time datetime="${esc(l.periodo)}">${esc(month(l.periodo))}</time>`, esc(l.horizonte), q(l.quantidadeBase), esc(l.unidade)])) + pager(lines, 'forecastLines')) +
      panel('Qualidade do cálculo', '', table(['Produto', 'Estado', 'Método aplicado', 'Diagnóstico'], diagnostics.items.map(d => [esc(d.produto), badge(d.estado), esc(d.metodoAplicado || 'Indisponível'), esc(d.diagnostico || 'Sem restrições assinaladas')])) + pager(diagnostics, 'diagnostics'));
  }

  async function backtests() {
    const data = await page('backtests', '/backtests');
    if (firstVisit(data)) return back('previsoes','Previsões') + heading('', 'Comparação de modelos','') + await forecastStart(true);
    return back('previsoes', 'Previsões') + heading('', 'Comparação de modelos', '', newButton('Nova comparação', 'backtest')) +
      panel('Simulações retrospetivas', 'Parâmetros estimados apenas com os dados anteriores a cada corte.', table(['Simulação', 'Histórico', 'Cortes', 'Horizonte', 'Células', 'Estado', ''], data.items.map(t => [`#${esc(t.id)}`, `Lote #${esc(t.loteHistoricoId)}`, `${esc(monthRange(t.primeiroCorte, t.ultimoCorte))}`, esc(t.horizonteMeses), esc(t.totalCelulas), badge(t.estado), `<a class="btn small" href="#/backtest/${esc(t.id)}">Comparar</a>`])) + pager(data, 'backtests'));
  }
  async function backtest(id) {
    const [t, comparison, cells] = await Promise.all([api.get(`/backtests/${id}`), page('backtestGroups', `/backtests/${id}/comparacao`), page('backtestCells', `/backtests/${id}/celulas`)]);
    const previous = state.modelComparison;
    const selected = (previous?.test.id === t.id && comparison.items.find(g =>
      g.produtoId === previous.selected?.produtoId && g.horizonte === previous.selected.horizonte)) || comparison.items[0];
    const html = back('backtests', 'Comparação de modelos') +
      heading(`Simulação #${esc(id)} · Lote #${esc(t.loteHistoricoId)} · ${esc(monthRange(t.primeiroCorte, t.ultimoCorte))}`, 'Precisão dos modelos',
        `Horizonte até ${t.horizonteMeses} ${t.horizonteMeses === 1 ? 'mês' : 'meses'} · Média Móvel de ${t.parametros.janelaMediaMovel} ${t.parametros.janelaMediaMovel === 1 ? 'mês' : 'meses'} · ETS até ${t.parametros.historicoEtsMeses} meses`, badge(t.estado)) +
      modelPanel(comparison, selected, writer()) +
      panel('Resultados por mês', '', table(['Produto', 'Corte', 'Mês previsto', 'Realizado', 'Média Móvel', 'ETS', 'Comparável'], cells.items.map(c => [esc(c.produto), esc(month(c.corte)), esc(month(c.periodo)), q(c.realizado), q(c.previsaoMediaMovel), q(c.previsaoEts), c.comparavel ? 'Sim' : 'Não'])) + pager(cells, 'backtestCells'));
    return { html, context: { modelComparison: { test: t, groups: comparison.items, selected } } };
  }

  async function simulatePlan(id) {
    const { simulator } = await import('./simulator.mjs');
    return simulator(api, id, writer(), back('cenarios', 'Cenários') + heading('', 'Simulador de cenários', ''), ctx);
  }
  async function scenarios(params) {
    const executions = (await api.all('/execucoes-previsao')).filter(e => e.estado === 'CONCLUIDA' && e.totalLinhas > 0);
    const id = params.get('execucaoId') || state.executionId || executions[0]?.id;
    if (state.executionId !== id) { state.compareIds = []; state.compareNames = {}; state.comparison = null; state.executionId = id; state.pages.scenarios = 0; }
    if (!id) return heading('', 'Cenários', '') + empty('Ainda não há previsões elegíveis',
      'Para criar um cenário é necessária uma previsão concluída com quantidades por produto.',nextLink('previsoes','Ver previsões'),'chart');
    const data = await page('scenarios', `/cenarios?execucaoId=${encodeURIComponent(id)}`);
    state.compareNames ||= {};
    for (const c of data.items) state.compareNames[c.ultimaRevisaoId] = c.nome;
    let result = '';
    if (state.comparison && state.compareIds.length >= 2) {
      const comparison = await api.get(`/comparacao-cenarios?revisaoIds=${state.compareIds.map(encodeURIComponent).join(',')}&porPeriodo=true&size=${tableSize(state,'comparison')}&page=${state.pages.comparison || 0}&${filterParams('comparison')}`);
      const revisions = await Promise.all(comparison.revisoes.map(async r => ({ ...r, cenarioNome: state.compareNames[r.id] || (await api.get(`/cenarios/${r.cenarioId}`)).nome })));
      const headers = ['Produto / mês', 'Previsão base', ...revisions.map(r => `${esc(r.cenarioNome)}<br><small>${esc(revisionCaption(r))}</small>`)];
      const first = comparison.produtos.items[0];
      result = panel('Comparação de cenários', 'Os desvios indicam a diferença face à previsão base.', (first ? charts.render('comparison-' + id, first.periodos, ({ points, control }) =>
        control + lineChart(points.map(p => p.periodo), [
          { name: 'Previsão base · ' + first.produto, values: points.map(p => p.quantidadeBase) },
          ...revisions.map((r, i) => ({ name: r.cenarioNome + ' · revisão #' + r.id, values: points.map(p => p.cenarios[i].quantidadeFinal) })),
        ], 'Comparação de cenários', { primary: 0 }), { chooseProduct: false }) : '') +
        `<div class="comparison">${table(headers, comparison.produtos.items.flatMap(p => p.periodos.map(period => [`<strong>${esc(p.produto)}</strong><small>${esc(month(period.periodo))} · ${esc(p.unidade)}</small>`, q(period.quantidadeBase), ...period.cenarios.map(c => `<strong class="num">${q(c.quantidadeFinal)}</strong><small>Desvio ${percent(c.desvioPercentual)}</small>`)])))}</div>` + pager(searchable(comparison.produtos, 'comparison'), 'comparison'));
    }
    const source = `<div class="scenario-source">${field('Previsão de origem', select('scenarioExecution', executions.map(e => [e.id, `#${e.id} · ${label(e.metodo)} · treino até ${e.ultimoPeriodoTreino}`]), id))}<a class="btn small" href="#/previsao/${esc(id)}">Ver previsão</a></div>`;
    if (firstVisit(data)) return heading('', 'Cenários', '', '<a class="btn" href="#/simulador">Simular plano</a>') +
      panel('Cenários da previsão #'+esc(id),'',empty('Ainda não há cenários para esta previsão',
        writer() ? 'Cria um cenário para ajustar as quantidades sem alterar a previsão original.' : 'Escolhe outra previsão para consultar os cenários da equipa.',
        newButton('Novo cenário','scenario',`data-execution="${esc(id)}"`),'chart'),'',source);
    const needsSecond = data.totalElements === 1 && !['busca', 'desde', 'ate'].some(k => state.tableFilters?.scenarios?.[k]);
    const guidance = needsSecond ? `<p class="comparison-tip">${writer() ? 'Cria um segundo cenário para comparar.' : 'A comparação exige pelo menos dois cenários para a mesma previsão.'}</p>` : '';
    return heading('', 'Cenários', '', '<a class="btn" href="#/simulador">Simular plano</a>' + newButton('Novo cenário', 'scenario', `data-execution="${esc(id)}"`)) +
      panel('Cenários da previsão #' + esc(id), 'Seleciona de 2 a 5 cenários. A comparação usa a última revisão de cada um.', table(['Comparar', 'Cenário', 'Tipo', 'Revisões guardadas', 'Criado', ''], data.items.map(c => [`<label class="compare-control"><input aria-label="Comparar última revisão de ${esc(c.nome)}" type="checkbox" data-compare="${esc(c.ultimaRevisaoId)}" ${state.compareIds.includes(c.ultimaRevisaoId) ? 'checked' : ''}></label>`, `<strong>${esc(c.nome)}</strong><small>Cenário #${esc(c.id)}</small>`, esc(label(c.tipo)), esc(c.numeroRevisoes), esc(date(c.criadoEm)), `<a class="btn small" href="#/revisao/${esc(c.ultimaRevisaoId)}">Ver cenário</a>`])) + pager(data, 'scenarios') + `<div class="panel-body">${guidance}<div class="actions">${state.compareIds.map(r => b(esc(state.compareNames[r] || 'Revisão #' + r) + ' ×', 'remove-compare', `data-id="${esc(r)}"`, 'small')).join('')}${needsSecond ? newButton('Criar segundo cenário', 'scenario', `data-execution="${esc(id)}"`) : b('Comparar selecionadas', 'compare', state.compareIds.length < 2 ? 'disabled' : '', 'primary')}</div></div>`, '', source) + result;
  }
  async function scenario(id, params) {
    const [c, revisions] = await Promise.all([api.get(`/cenarios/${id}`), page('revisions', `/cenarios/${id}/revisoes`)]);
    let returnId = c.ultimaRevisaoId;
    const requested = params?.get('revisaoId');
    if (requested && /^[1-9][0-9]{0,18}$/.test(requested)) {
      try {
        const source = revisions.items.find(r => r.id === requested) || await api.get(`/revisoes/${requested}`);
        if (source.cenarioId === c.id) returnId = source.id;
      } catch (error) { if (![400, 404].includes(error.status)) throw error; }
    }
    const actions = `<a class="btn primary" href="#/revisao/${esc(returnId)}">Voltar ao cenário</a>` + (writer() ? b('Novo cenário', 'dialog', `data-kind="scenario" data-execution="${esc(c.execucaoId)}"`) : '');
    return back(`cenarios?execucaoId=${c.execucaoId}`, 'Cenários da mesma previsão') + heading('Cenário #' + esc(id), esc(c.nome), `${esc(label(c.tipo))} · Previsão #${esc(c.execucaoId)} · ${c.numeroRevisoes} ${c.numeroRevisoes === 1 ? 'revisão guardada' : 'revisões guardadas'}`, actions) +
      panel('Histórico de revisões', '', table(['Revisão', 'Fator', 'Estado', 'Ajustes locais', 'Criada', ''], revisions.items.map(r => [`<strong>Revisão #${esc(r.id)}</strong><small>${r.numero}.ª versão deste cenário</small>`, q(factorValue(r.fator)), badge(r.estado), esc(r.totalAjustesLocais), esc(date(r.criadoEm)), `<a class="btn small" href="#/revisao/${esc(r.id)}">Abrir</a>`])) + pager(revisions, 'revisions'));
  }
  async function revision(id) {
    const path = `/revisoes/${id}`;
    const review = api.get(path);
    const [r, lines, adjustments, events, c, audit, chartRows] = await Promise.all([
      review, page('revisionLines', path + '/linhas'),
      api.all(path + '/ajustes?incluirHerdados=true'), page('events', path + '/eventos'),
      review.then(item => api.get('/cenarios/' + item.cenarioId)),
      page('audit', path + '/ajustes?incluirHerdados=true'), api.all(path + '/linhas')
    ]);
    const canDecide = ctx.approver() && independent(state.user, r, adjustments);
    const actions = pdfButton('revisoes',id) + (writer() ? b('Novo cenário', 'dialog', `data-kind="scenario" data-execution="${esc(r.execucaoId)}"`) + b('Criar nova revisão', 'dialog', 'data-kind="copy" title="Guardar outra versão deste mesmo cenário"') : '') + (writer() && r.estado === 'RASCUNHO' ? b('Enviar para aprovação', 'dialog', 'data-kind="submit"', 'primary') : '') +
      (canDecide && r.estado === 'EM_REVISAO' ? b('Devolver', 'dialog', 'data-kind="return"', 'danger') + b('Aprovar e publicar', 'dialog', 'data-kind="approve"', 'primary') : '');
    let note = writer() && r.estado !== 'RASCUNHO' ? info('Para alterar as quantidades, cria uma nova revisão.') : '';
    if (ctx.approver() && !canDecide && r.estado === 'EM_REVISAO') note += info('Outro aprovador terá de decidir porque criaste a revisão ou fizeste ajustes que ela inclui.', true);
    const editable=writer() && r.estado==='RASCUNHO' && lines.items.length>0;
    const toolbar=editable?bulkBar(bulkNumber('percent','Variação da quantidade (%)',1000,0.01,-100)+
      '<label>Justificação<input data-reason required maxlength="1000" placeholder="Motivo comum às linhas"></label>','Guardar ajustes'):'';
    function mount(main) {
      if(!editable) return;
      const panel=main.querySelector('.bulk-bar').closest('.panel');
      const bulk=mountBulk(panel,async(ids,values,description)=>{
        const justificacao=main.querySelector('[data-reason]').value.trim();
        if(!justificacao) throw new Error('Indica a justificação dos ajustes.');
        const factor=BigInt(Math.round((100+values.percent)*100));
        const linhas=ids.map(i=>{
          const {produtoId,periodo,quantidadeFinal}=lines.items[Number(i)];
          const [whole,fraction='']=String(quantidadeFinal).split('.');
          const n=(BigInt(whole+fraction.padEnd(4,'0'))*factor+5000n)/10000n;
          return {produtoId,periodo,quantidade:String(n/10000n)+'.'+String(n%10000n).padStart(4,'0')};
        });
        if(!values.percent) throw new Error('Escolhe uma variação diferente de zero.');
        if(!confirm(`Guardar ${linhas.length} ajuste(s) nesta revisão?\n${description}\n${justificacao}`)) return;
        await api.send(`/revisoes/${r.id}/ajustes/lote`,{versaoEsperada:r.versao,linhas,justificacao});
        draft?.clear();
        if(panel.isConnected) await ctx.refreshRevision();
      });
      // Only offer the same set of product/month pairs, even if the order changes.
      const keys=lines.items.map(l=>l.produtoId+'@'+l.periodo);
      const percent=panel.querySelector('[data-patch=percent]'), reason=panel.querySelector('[data-reason]');
      const draft=autoDraft(ctx,panel,{
        scope:'ajustes/'+r.id+'/'+[...keys].sort().join(','),version:r.versao,
        anchor:panel.querySelector('.panel-head'),fields:'[data-patch=percent],[data-reason],[data-page-pick],[data-bulk-key]',
        read:()=>({percent:percent.value,reason:reason.value,keys:percent.value||reason.value
          ? [...panel.querySelectorAll('[data-bulk-key]:checked')].map(box=>keys[box.dataset.bulkKey]) : []}),
        valid:data=>Array.isArray(data.keys) && data.keys.every(k=>keys.includes(k)),
        apply:data=>{
          percent.value=data.percent;
          reason.value=data.reason;
          bulk.restore(data.keys.map(k=>keys.indexOf(k)));
        }
      });
      panel.querySelector('[data-clear-picks]').addEventListener('click',()=>draft?.change());
    }
    return { mount, context: { revision: r, adjustments, revisionCells: lines.items, currentScenario: c }, html: back(`cenarios?execucaoId=${r.execucaoId}`, 'Cenários da mesma previsão') + heading('Revisão #' + esc(r.id), esc(c.nome), `Cenário #${esc(c.id)} · ${r.numero}.ª versão deste cenário · ${esc(label(c.tipo))}`, actions, `data-revision-id="${esc(r.id)}" data-revision-version="${esc(r.versao)}"`) + note +
      panel('Pressupostos desta revisão', '', meta([['Estado', badge(r.estado)], [r.pressupostos.planoOrigemId ? 'Fator sobre o plano' : 'Fator', q(factorValue(r.fator))], ['Previsão', '#' + esc(r.execucaoId)], ['Origem', r.revisaoOrigemId ? `<a href="#/revisao/${esc(r.revisaoOrigemId)}">Revisão #${esc(r.revisaoOrigemId)}</a>` : r.pressupostos.planoOrigemId ? `<a href="#/plano/${esc(r.pressupostos.planoOrigemId)}">Plano #${esc(r.pressupostos.planoOrigemId)}</a>` : 'Previsão base'], ['Enviada para aprovação', esc(date(r.submetidoEm))]]) + `<p class="detail-description">${esc(r.pressupostos.descricao)}</p><div class="panel-body"><a class="btn small" href="#/cenario/${esc(c.id)}?revisaoId=${esc(r.id)}">Histórico de revisões deste cenário</a></div>`) +
      await planningContext(r.execucaoId,r) +
      charts.render('revision-' + id, chartRows, ({ first, points, control }) =>
        panel('Evolução do cenário' + (first ? ' · ' + esc(first.produto) : ''), '', control + (first ? lineChart(points.map(p => p.periodo), [{ name: 'Base', values: points.map(p => p.quantidadeBase) }, { name: 'Calculada', values: points.map(p => p.quantidadeCalculada) }, { name: 'Final', values: points.map(p => p.quantidadeFinal) }]) : empty('Sem linhas')))) +
      panel('Quantidades por mês', '', toolbar + table(['Produto / mês', 'Base', 'Calculada', 'Final', 'Desvio', ''], lines.items.map((l, i) => [`${editable?pick(i,l.produto+' '+month(l.periodo)):''}<strong>${esc(l.produto)}</strong><small>${esc(month(l.periodo))} · ${esc(l.unidade)}</small>`, q(l.quantidadeBase), q(l.quantidadeCalculada), `<strong class="num">${q(l.quantidadeFinal)}</strong>`, percent(l.desvioPercentual), writer() && r.estado === 'RASCUNHO' ? b('Ajustar', 'adjust', `data-index="${i}"`, 'small') : '<span class="muted">Consulta</span>'])) + pager(lines, 'revisionLines')) +
      panel('Auditoria dos ajustes', 'Inclui os ajustes copiados de revisões anteriores.', table(['Produto / mês', 'Anterior → novo', 'Justificação', 'Autor', 'Origem'], audit.items.map(a => [`<strong>${esc(a.produto)}</strong><small>${esc(month(a.periodo))}</small>`, `<span class="num">${q(a.valorAnterior)} → ${q(a.valorNovo)}</span>`, esc(a.justificacao), esc(a.autorNome) + '<small>' + esc(date(a.ocorridoEm)) + '</small>', a.herdado ? `<a href="#/revisao/${esc(a.revisaoId)}">Herdado · #${esc(a.revisaoId)}</a>` : 'Esta revisão'])) + pager(audit, 'audit'), '', ) +
      panel('Linha temporal', '', (events.items.length ? `<div class="timeline">${events.items.map(e => `<div class="event"><i class="dot"></i><div><p><strong>${esc(label(e.tipo))}</strong> · ${esc(e.autorNome)}</p><small>${esc(e.motivo || '')}</small></div><time>${esc(date(e.ocorridoEm))}</time></div>`).join('')}</div>` : empty('Sem eventos')) + pager(events, 'events')) };
  }

  async function plans() {
    const data = await page('plans', '/planos');
    if (firstVisit(data)) return heading('', 'Planos publicados', '') + empty('Ainda não há planos publicados',
      writer() ? 'Envia uma revisão de cenário para aprovação. O plano fica disponível assim que a revisão for aprovada.' :
        'Os planos aparecem aqui assim que uma revisão de cenário for aprovada.',
      writer() ? nextLink('cenarios','Ver cenários') : ctx.approver() ? nextLink('visao','Ver revisões pendentes') : '', 'plan');
    return heading('', 'Planos publicados', '', ctx.internal() ? '<a class="btn" href="#/capacidade">Capacidade produtiva</a>' : '') +
      panel('Publicações', '', table(['Plano', 'Cenário / revisão', 'Publicação', 'Linhas', ''], data.items.map(p => [`<strong>Plano #${esc(p.id)}</strong>`, `Cenário #${esc(p.cenarioId)}<small>Revisão #${esc(p.revisaoId)}</small>`, esc(date(p.publicadoEm)), esc(p.totalLinhas), `<div class="actions"><a class="btn small" href="#/plano/${esc(p.id)}">Consultar</a>${rowAction('CSV', 'download', p.id)}</div>`])) + pager(data, 'plans'));
  }
  async function plan(id, params) {
    const [p, lines] = await Promise.all([api.get(`/planos/${id}`), detailLines('planLines', `/planos/${id}/linhas`, params)]);
    const menu = (key, text, items) => `<div class="plan-actions">
      <button type="button" class="btn" popovertarget="plan-${key}">${text} ${icon('chevron',15)}</button>
      <div id="plan-${key}" class="plan-choices" popover="auto">${items}</div></div>`;
    const operations = ctx.internal() ? menu('operations','Operações',
      `<a class="btn" href="#/financeiro/${esc(id)}">Orçamento</a>
       <a class="btn" href="#/stocks/${esc(id)}">Stocks</a>
       <a class="btn" href="#/capacidade/${esc(id)}">Capacidade produtiva</a>`) : '';
    const formats = menu('exports','Exportar',pdfButton('planos',id) + b('Descarregar CSV','download',`data-id="${esc(id)}"`));
    const simulate = ctx.internal() ? `<a class="btn" href="#/simulador/${esc(id)}">Simular plano</a>` : '';
    const assess = writer() ? b('Criar avaliação','dialog',`data-kind="assessment" data-plan="${esc(id)}"`,'primary') : '';
    return back('planos', 'Planos publicados') + heading('', 'Plano aprovado #' + esc(id), '', operations + formats + simulate + assess) +
      panel('Informação de aprovação', '', meta([['Revisão', '#' + esc(p.revisaoId)], ['Cenário', '#' + esc(p.cenarioId)], ['Aprovado por', 'Utilizador #' + esc(p.aprovadoPor)], ['Aprovação', esc(date(p.aprovadoEm))], ['Publicação', esc(date(p.publicadoEm))]])) +
      selectionNotice(lines) + panel('Quantidades publicadas', 'O CSV inclui todas as páginas.', table(['Produto', 'Mês', 'Unidade', 'Previsão base', 'Quantidade aprovada'], lines.items.map(l => [esc(l.produto), `<time datetime="${esc(l.periodo)}">${esc(month(l.periodo))}</time>`, esc(l.unidade), q(l.quantidadeBase), `<strong class="num">${q(l.quantidade)}</strong>`])) + pager(lines, 'planLines'));
  }

  async function alerts(id) {
    return alertCenter(api, id, back('monitorizacao', 'Monitorização') + heading('', 'Centro de alertas', '') + (ctx.internal() && !id ? await stockAlerts(api) : ''));
  }
  async function monitoring() {
    const data = await page('assessments', '/avaliacoes');
    if (firstVisit(data)) {
      const title = heading('', 'Monitorização', '', '<a class="btn" href="#/alertas">Centro de alertas</a>');
      if (!writer()) return title + empty('Ainda não há avaliações','Quando a equipa avaliar um plano, podes comparar as previsões com a procura real.',nextLink('planos','Ver planos'),'chart');
      if (!(await api.get('/planos?size=1')).totalElements) return title + empty('Ainda não há planos publicados',
        'A primeira avaliação exige um plano aprovado e dados da procura real.', nextLink('cenarios','Ver cenários'),'plan');
      if (!await hasLot('REALIZADOS')) return title + empty('Faltam dados da procura real',
        'Importa a procura realizada para os produtos e meses do plano que queres avaliar.',nextLink('importacoes','Importar dados'),'upload');
      return title + empty('Ainda não há avaliações','Seleciona o plano e o lote de procura realizada para medir o erro da previsão.',newButton('Nova avaliação','assessment'),'chart');
    }
    return heading('', 'Monitorização', '', '<a class="btn" href="#/alertas">Centro de alertas</a>' + newButton('Nova avaliação', 'assessment')) +
      panel('Avaliações guardadas', 'Se mudares os lotes ou a data de corte, a avaliação anterior fica guardada.', table(['Avaliação', 'Plano', 'Janela', 'Corte dos resultados', 'Células', ''], data.items.map(a => [`<strong>#${esc(a.id)}</strong><small>Realizados #${esc(a.loteRealizadosId)}</small>`, `<a href="#/plano/${esc(a.planoId)}">Plano #${esc(a.planoId)}</a>`, `${esc(monthRange(a.periodoInicio, a.periodoFim))}`, esc(date(a.corteRealizados)), esc(a.totalCelulas), `<div class="actions"><a href="#/alertas/${esc(a.id)}">Alertas</a><a class="btn small" href="#/avaliacao/${esc(a.id)}">Analisar</a></div>`])) + pager(data, 'assessments'));
  }
  async function assessment(id) {
    const path = `/avaliacoes/${id}`;
    // The assessment is immutable. Keep only the open assessment in memory.
    const cache = state.assessmentCache?.id === id ? state.assessmentCache : (state.assessmentCache = { id });
    const data = cache.data || Promise.all([api.get(path), api.all(path + '/precisao'),
      api.all(path + '/operacao'), api.all(path + '/celulas')]);
    const [snapshot, cells] = await Promise.all([data, page('assessmentCells', path + '/celulas')]);
    cache.data = snapshot;
    const [a, groups, operations, allCells] = snapshot;
    const context = (m, op) => `<details class="secondary-details result-context"><summary>Contexto da avaliação</summary>${meta([
      ['Realizados', 'Lote #' + esc(a.loteRealizadosId)],
      ['Operacionais', a.loteOperacionalId ? 'Lote #' + esc(a.loteOperacionalId) : 'Não selecionados'],
      ['Corte dos resultados', esc(date(a.corteRealizados))],
      ['Ganho do ajuste', summaryNumber(m?.ganhoAjuste)],
      ['Pares para MAPE', `${esc(m?.paresMape ?? 0)} · ${esc(m?.zerosExcluidosMape ?? 0)} ${Number(m?.zerosExcluidosMape) === 1 ? 'zero excluído' : 'zeros excluídos'}`],
      ['Serviço / rutura', `${esc(op?.paresServico ?? 0)} / ${esc(op?.paresRutura ?? 0)} pares conhecidos`],
      ['Stock / perdas', `${esc(op?.paresStock ?? 0)} / ${esc(op?.registosPerdas ?? 0)} registos conhecidos`],
    ])}
        <p>O ganho indica quanto diminuiu o erro absoluto nos meses comparáveis do produto selecionado.</p>
        <a class="back" href="#/monitorizacao">Voltar à monitorização</a></details>`;
    const horizon = selected => `<details class="secondary-details"><summary>Precisão por horizonte · avaliação completa</summary>${table(['Horizonte', 'Pares / candidatos', 'MAE base', 'MAE aprovado', 'MAPE base', 'MAPE aprovado', 'Cobertura'], (selected?.porHorizonte || []).map(h => [esc(h.horizonte) + ' meses', `${h.metricas.paresMae} / ${h.metricas.candidatos}`, q(h.metricas.maeBase), q(h.metricas.maeAprovado), percent(h.metricas.mapeBase), percent(h.metricas.mapeAprovado), percent(h.metricas.coberturaPercentagem)]))}</details>`;
    return resultSummary(a, id, groups, groups[0], allCells, operations, charts, context, horizon) +
      panel('Detalhe e cobertura', 'Inclui todos os produtos, mesmo nos meses excluídos do cálculo.', table(['Produto / mês', 'Base / aprovado', 'Realizado', 'Elegibilidade da precisão', 'Serviço / rutura', 'Excesso / perdas'], cells.items.map(c => [`<strong>${esc(c.produto)}</strong><small>${esc(month(c.periodo))} · ${esc(c.unidade)}</small>`, `${q(c.quantidadeBase)} / ${q(c.quantidadeAprovada)}`, q(c.quantidadeRealizada), c.elegivelPrecisao ? badge('VALIDADO').replace('Validado', 'Elegível') : `<span class="reason">${esc(label(c.motivoExclusao))}</span>`, c.operacional ? `${percent(c.operacional.nivelServicoPercentagem)} / ${percent(c.operacional.ruturaPercentagem)}` : `<span class="reason">${esc(label(c.motivoOperacional))}</span>`, c.operacional ? `${q(c.operacional.excessoStock)} / ${q(c.operacional.unidadesPerdidas)}` : 'Indisponível'])) + pager(cells, 'assessmentCells'), '', '<p class="result-scope">Todos os produtos · avaliação completa</p>');

  }

  async function intelligentAnalysis(id, params = new URLSearchParams()) {
    const query = new URLSearchParams();
    for (const key of ['produto', 'meses', 'inicio', 'mes']) {
      const value = params.get(key);
      if (/^(?:[0-9]{1,20}|[0-9]{4}-(?:0[1-9]|1[0-2]))$/.test(value || '')) query.set(key, value);
    }
    const insightOptions = { productId: query.get('produto'), period: query.get('mes'), suffix: query.size ? '?' + query : '' };
    const [assessment, report] = await Promise.all([api.get(`/avaliacoes/${encodeURIComponent(id)}`), api.get(`/avaliacoes/${encodeURIComponent(id)}/analise-inteligente`)]);
    return {
      context: { insightAssessment: assessment, insightReport: report, insightOptions },
      html: `<div class="insight-page">${back('avaliacao/' + esc(id + insightOptions.suffix), 'Voltar aos resultados do plano')}${heading('', 'Análise Inteligente', '', '<a class="btn" href="#/plano/' + esc(assessment.planoId) + '">Consultar plano #' + esc(assessment.planoId) + '</a>')}<p class="insight-introduction">Plano #${esc(assessment.planoId)} · avaliação #${esc(assessment.id)}. Todos os produtos e meses do plano.</p><p class="visually-hidden" data-insight-live role="status" aria-live="polite"></p><div data-insight-report>${renderInsightContent(assessment, report, insightOptions)}</div></div>`
    };
  }

  async function team() {
    const users = await page('team', '/utilizadores');
    const headers = ['ID', '<span class="member-name"><span class="member-name-text">Nome</span></span>', 'Email', 'Perfis', 'Estado', ''];
    const rows = users.items.map(u => [
      `<strong>#${esc(u.id)}</strong>`,
      `<div class="member-name">${memberAvatar(u)}<span class="member-name-text">${esc(u.nome)}</span></div>`,
      esc(u.email),
      esc(u.papeis.map(label).join(' · ')),
      badge(!u.ativo ? 'INATIVO' : u.passwordDefinida ? 'ATIVO' : 'POR_ATIVAR'),
      rowAction('Consultar', 'lookup-user', u.id)
    ]);
    return heading('', 'Equipa', '', b(icon('plus', 16) + 'Criar utilizador', 'dialog', 'data-kind="user"', 'primary')) +
      panel('Membros da equipa', '', table(headers, rows) + pager(users, 'team')) +
      `<details class="secondary-details">
        <summary>Responsabilidades por perfil</summary>
        <dl class="team-roles">
          <div><dt>Administrador</dt><dd>Gere contas, dados e planos. Para aprovar, precisa também do perfil de aprovador.</dd></div>
          <div><dt>Planeador</dt><dd>Importa dados, gera previsões, cria cenários e envia revisões para aprovação.</dd></div>
          <div><dt>Comercial</dt><dd>Consulta dados, cenários e resultados.</dd></div>
          <div><dt>Aprovador</dt><dd>Aprova ou devolve revisões em que não interveio.</dd></div>
          <div><dt>Consumidor</dt><dd>Consulta produtos, planos publicados e monitorização.</dd></div>
        </dl>
      </details>`;
  }

  return {
    visao: overview, produtos: products, importacoes: imports, lote: lot,
    previsoes: forecasts, previsao: forecast, backtests, backtest, simulador: simulatePlan,
    cenarios: scenarios, cenario: scenario, revisao: revision, planos: plans, plano: plan,
    financeiro: id => financeView(ctx,id,heading),
    stocks: (id,params) => stockView(ctx,id,params,heading),
    capacidade: id => capacityView(ctx,id,heading),
    ciclos: id => cycleView(ctx,heading,id),
    abcxyz: (id,params) => import('./segmentation.mjs').then(m => m.segmentation(ctx,heading,id,params)),
    atividade: () => import('./activity.mjs').then(m => m.activityView(ctx,heading)),
    qualidade: (id,params) => import('./quality.mjs').then(m => m.quality(ctx,id,params,heading,charts)),
    calendario: (id,params) => import('./calendar.mjs').then(m => m.calendar(ctx,id,params,heading)),
    monitorizacao: monitoring, alertas: alerts, avaliacao: assessment, analise: intelligentAnalysis, equipa: team
  };
}
