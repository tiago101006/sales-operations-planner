import { esc, empty, monthRange, summaryNumber as num, summaryPercent as pct, nextLink } from './ui.mjs';

const limits = { critical: 10, warning: 5, mape: 20, improvement: 10, sample: 3 };
const levels = ['Crítico', 'Atenção', 'A acompanhar', 'Melhoria'];
const kinds = {
  shortage: [0, 'Risco de rutura', 'Confirma o stock disponível e o prazo de reposição.'],
  error: [1, 'Erro de previsão elevado', 'Compara os modelos e revê os meses com maiores desvios.'],
  loss: [1, 'Ajuste desfavorável', 'Revê os ajustes antes de os repetires no próximo plano.'],
  excess: [2, 'Excesso de stock', 'Verifica as encomendas em aberto antes de voltar a comprar.'],
  coverage: [2, 'Dados insuficientes', 'Confirma os realizados e a data de corte antes de repetir a avaliação.'],
  gain: [3, 'Melhoria da previsão', 'Identifica os ajustes que vale a pena manter no próximo ciclo.'],
};
const known = v => v != null && v !== '' && Number.isFinite(Number(v));

export function buildAlerts(assessment, groups, operations = []) {
  const stock = new Map(operations.map(o => [String(o.produtoId), o]));
  const alerts = [];
  for (const product of groups) {
    const { produtoId, produto, unidade, metricas: m } = product;
    const op = stock.get(String(produtoId));
    function add(kind, reason, action = kinds[kind][2], level = kinds[kind][0], rate = 0) {
      alerts.push({ assessment, produtoId, produto, kind, level, rate, reason, action });
    }
    if (op?.paresRutura > 0 && Number(op.ruturaPercentagem) > 0) {
      const rate = Number(op.ruturaPercentagem);
      add('shortage', `Faltou stock em ${pct(op.ruturaPercentagem)} dos dias com procura observados.`,
        undefined, rate >= limits.critical ? 0 : rate >= limits.warning ? 1 : 2, rate);
    }
    if (op?.paresStock > 0 && Number(op.excessoStockMedio) > 0)
      add('excess', `Excesso médio de ${num(op.excessoStockMedio)} ${unidade} face ao limite definido.`);
    if (!m || !Number(m.paresMae) || m.paresMae < m.candidatos) {
      const reasons = [[m?.periodosNaoFechados, 'meses por fechar'], [m?.planosTardios, 'publicação tardia'],
        [m?.realizadosAposCorte, 'realizados após o corte'], [m?.emFalta, 'realizados em falta']]
        .filter(([n]) => n > 0).map(([, text]) => text);
      add('coverage', `Meses comparáveis: ${m?.paresMae ?? 0} de ${m?.candidatos ?? '?'}${reasons.length ? ' (' + reasons.join(', ') + ')' : ''}.`,
        m?.planosTardios && m.planosTardios === m.candidatos ? 'Escolhe um plano publicado antes do início do período.' : undefined);
      if (!m?.paresMae) continue;
    }
    if (m.paresMape > 0 && Number(m.mapeAprovado) >= limits.mape)
      add('error', `O erro percentual absoluto médio (MAPE) do plano foi de ${pct(m.mapeAprovado)}.`);
    if (!known(m.maeBase) || !known(m.maeAprovado)) continue;
    const base = Number(m.maeBase), approved = Number(m.maeAprovado);
    if (approved > base)
      add('loss', `O ajuste aumentou o erro médio absoluto (MAE) em ${num(approved - base)} ${unidade}.`);
    if (base > 0 && m.paresMae >= limits.sample && approved <= base * (1 - limits.improvement / 100))
      add('gain', `O ajuste reduziu o erro médio absoluto (MAE) em ${pct((base - approved) * 100 / base)}.`);
  }
  return alerts;
}

async function evaluate(api, a) {
  const path = '/avaliacoes/' + a.id;
  const [precision, operations] = await Promise.all([
    api.all(path + '/precisao'), a.loteOperacionalId ? api.all(path + '/operacao') : [],
  ]);
  const measured = new Set(operations.filter(o => o.paresRutura && o.paresStock).map(o => o.produtoId));
  return { alerts: buildAlerts(a, precision, operations),
    incomplete: !precision.length || precision.some(p => !measured.has(p.produtoId)) };
}

export async function latestAlertSummary(api) {
  const { items: [latest] } = await api.get('/avaliacoes?size=1&page=0');
  if (!latest) return '';
  const { alerts } = await evaluate(api, latest);
  const urgent = alerts.filter(a => a.level === 0).length;
  return `Avaliação #${latest.id} · ${occurrenceCount(alerts)}${urgent ? ' (' + urgent + (urgent === 1 ? ' crítico)' : ' críticos)') : ''}`;
}

export function occurrenceCount(items) {
  const good = items.filter(item => item.level === 3).length;
  const problems = items.length - good;
  const count = problems === 1 ? '1 alerta' : problems + ' alertas';
  const gains = good === 1 ? '1 melhoria' : good + ' melhorias';
  return good ? (problems ? count + ' e ' + gains : gains) : count;
}

function row(item) {
  const { assessment: a, produto, produtoId, kind, reason, action, level } = item;
  const query = new URLSearchParams({ produto: produtoId, meses: '0' });
  return `<article class="alert-row">
    <div><span class="badge ${['bad','warn','neutral','good'][level]}">${levels[level]}</span><h3>${kinds[kind][1]}</h3></div>
    <div><strong>${esc(produto)} · Plano #${esc(a.planoId)}</strong><small>${esc(monthRange(a.periodoInicio, a.periodoFim))} · Avaliação #${esc(a.id)}</small></div>
    <div><p>${esc(reason)}</p><p>${esc(action)}</p></div>
    <a class="btn small" href="#/avaliacao/${esc(a.id)}?${esc(query)}" aria-label="Ver resultados de ${esc(produto)} na avaliação ${esc(a.id)}">Ver resultados</a>
  </article>`;
}

export async function alertCenter(api, id, header) {
  const all = await api.all('/avaliacoes');
  if (!all.length) return header + empty('Ainda não há avaliações', 'Os alertas de desempenho aparecem depois de comparar o plano com a procura real.',nextLink('monitorizacao','Abrir monitorização'),'chart');
  // The API returns the most recently created assessments first.
  const latest = new Map();
  for (const a of all) if (!latest.has(a.planoId)) latest.set(a.planoId, a);
  const scope = id ? all.filter(a => String(a.id) === id) : [...latest.values()];
  if (!scope.length) return header + empty('Avaliação não encontrada','',nextLink('alertas','Ver todos os alertas'));
  const reports = [];
  for (let i = 0; i < scope.length; i += 3)
    reports.push(...await Promise.all(scope.slice(i, i + 3).map(a => evaluate(api, a))));
  const alerts = reports.flatMap(r => r.alerts).sort((a,b) => a.level - b.level || b.rate - a.rate);
  const html = header + `<section class="alert-center">
    <div class="alert-filters">
      <label>Avaliação<select data-scope><option value="">Última de cada plano</option>${all.map(a =>
        `<option value="${esc(a.id)}" ${String(a.id) === id ? 'selected' : ''}>Plano #${esc(a.planoId)} · Avaliação #${esc(a.id)} · ${esc(monthRange(a.periodoInicio, a.periodoFim))}</option>`).join('')}</select></label>
      <label>Tipo<select data-kind-filter><option value="">Todos os tipos</option>${Object.entries(kinds).map(([k,v]) => `<option value="${k}">${v[1]}</option>`).join('')}</select></label>
      <label>Produto<input type="search" placeholder="Código do produto"></label>
    </div>
    <div class="alert-levels" role="group" aria-label="Prioridade">${['Todos','Críticos','Atenção','A acompanhar','Melhorias'].map((label,i) =>
      `<button type="button" aria-pressed="${!i}">${label}<strong></strong></button>`).join('')}</div>
    ${reports.some(r => r.incomplete) ? '<p class="alert-note">Há produtos sem dados para avaliar a rutura ou o excesso de stock.</p>' : ''}
    <div class="alert-tools"><span role="status"></span><button type="button" class="btn link small" data-reset-alerts hidden>Limpar filtros</button><details><summary>Critérios dos alertas</summary>
      <p>A rutura é crítica a partir de ${limits.critical}% dos dias com procura sem stock. A partir de ${limits.warning}% exige atenção. Abaixo desse valor fica em acompanhamento se tiver ocorrido. O excesso considera os valores acima do limite de stock. Ambos refletem o período avaliado.</p>
      <p>Um MAPE aprovado de pelo menos ${limits.mape}% indica erro elevado. Qualquer aumento do MAE indica um ajuste desfavorável. Uma redução de pelo menos ${limits.improvement}% em ${limits.sample} ou mais meses comparáveis conta como melhoria.</p>
      <p>A cobertura é insuficiente se faltar pelo menos um mês para comparar o plano com a procura real.</p>
    </details></div>
    <h2 class="visually-hidden">Lista de alertas</h2>
    <div data-list></div>
    <div class="alert-pages"><button class="btn small" type="button">Anterior</button><span></span><button class="btn small" type="button">Seguinte</button></div>
  </section>`;
  return { html, mount: main => mountAlerts(main.querySelector('.alert-center'), alerts) };
}

function mountAlerts(root, alerts) {
  const find = selector => root.querySelector(selector);
  const buttons = [...root.querySelectorAll('.alert-levels button')];
  const type = find('[data-kind-filter]'), search = find('input');
  const pages = find('.alert-pages'), [prev, next] = pages.querySelectorAll('button');
  const [path, query] = location.hash.split('?');
  const params = new URLSearchParams(query);
  const index = Number(params.get('nivel') ?? -1);
  let level = Number.isInteger(index) && index >= 0 && index < levels.length ? index : -1;
  if (Object.hasOwn(kinds, params.get('tipo'))) type.value = params.get('tipo');
  search.value = params.get('busca') || '';
  const reset = find('[data-reset-alerts]');
  const saved = history.state?.alertPosition;
  find('[data-list]').addEventListener('click', event => {
    const link = event.target.closest('a');
    if (!link) return;
    history.replaceState({...history.state, alertPosition:{
      y:window.scrollY, row:[...root.querySelectorAll('[data-list] a')].indexOf(link)
    }}, '');
  });
  const size = 10;
  function show(page = 0) {
    const code = search.value.trim().toLowerCase();
    const matches = alerts.filter(a => (!type.value || a.kind === type.value) && a.produto.toLowerCase().includes(code));
    buttons.forEach((b,i) => {
      b.setAttribute('aria-pressed', level === i - 1);
      b.querySelector('strong').textContent = i ? matches.filter(a => a.level === i - 1).length : matches.length;
    });
    const filtered = matches.filter(a => level < 0 || a.level === level);
    const total = filtered.length;
    page = Math.max(0,Math.min(Math.ceil(total / size)-1, page));
    find('[role=status]').textContent = occurrenceCount(filtered);
    reset.hidden = !type.value && !search.value && level === -1;
    const fields = {nivel:level === -1 ? '' : String(level), tipo:type.value, busca:search.value, pagina:page ? page+1 : ''};
    for (const [key,value] of Object.entries(fields)) {
      if (value) params.set(key,value);
      else params.delete(key);
    }
    history.replaceState({...history.state, alertPosition:null}, '',path+(params.size?'?'+params:''));

    find('[data-list]').innerHTML = total ? filtered.slice(page * size, (page + 1) * size).map(row).join('')
      : !reset.hidden ? empty('Sem alertas para estes filtros','Limpa os filtros para ver todos os alertas.','','search')
      : empty('Sem alertas nos dados disponíveis','Nenhum dos indicadores avaliados gerou um alerta.','','chart');
    pages.hidden = total <= size;
    prev.disabled = page === 0;
    next.disabled = (page + 1) * size >= total;
    pages.querySelector('span').textContent = `Página ${page + 1} de ${Math.ceil(total / size)}`;
    function move(delta) {
      show(page + delta);
      find('[data-list] a').focus();
    }
    prev.onclick = () => move(-1);
    next.onclick = () => move(1);
  }
  find('[data-scope]').onchange = e => { location.hash = '/alertas' + (e.target.value ? '/' + e.target.value : ''); };
  buttons.forEach((b,i) => { b.onclick = () => { level = i - 1; show(); }; });
  search.oninput = type.onchange = () => show();
  reset.onclick = () => {
    type.value = search.value = '';
    level = -1;
    show();
    buttons[0].focus();
  };
  show((Number.parseInt(params.get('pagina'),10) || 1)-1);
  if (saved) requestAnimationFrame(() => {
    if (!root.isConnected) return;
    root.querySelectorAll('[data-list] a')[saved.row]?.focus({preventScroll:true});
    window.scrollTo({top:saved.y,behavior:'instant'});
  });
}
