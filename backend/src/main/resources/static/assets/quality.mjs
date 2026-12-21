import { esc, empty, month, monthRange, quantity, button, nextLink, noProducts, bindProductReset } from './ui.mjs';
import { lineChart } from './monthly-chart.mjs';

const percent = n => (n < 100 && n >= 99.995 ? '>99,99' : n.toLocaleString('pt-PT',{maximumFractionDigits:2})) + '%';
const seriesName = key => key === 'VENDAS' ? 'Vendas' : 'Consumo';
const option = (id, name, selected) => `<option value="${esc(id)}" ${id===selected?'selected':''}>${esc(name)}</option>`;
const normalize = s => s.normalize('NFD').replace(/\p{M}/gu,'').trim().toLowerCase();
const count = (n,one,many) => n+' '+(n===1?one:many);
const filters = [
  ['Todos', () => true],
  ['Com lacunas', p => p.lacunas.length],
  ['Valores atípicos', p => p.atipicos.length],
  ['Histórico insuficiente', p => !p.ets || !p.mediaMovel]
];

function diagnosis(p, id) {
  const {codigo,nome,unidade} = p.produto;
  const notes = [];
  if (p.lacunas.length) notes.push(`<p><b>Meses sem registo</b> · ${p.lacunas.map(month).join(', ')}. Confirma os dados na origem. Só indica zero se não houve procura.</p>`);
  if (p.atipicos.length) notes.push(`<p><b>Valores a confirmar</b> · ${p.atipicos.map(a => month(a.periodo)+' ('+quantity(a.quantidade)+' '+esc(unidade)+')').join(', ')}. A mediana é de ${quantity(p.mediana)} ${esc(unidade)}. Verifica a unidade, eventuais erros de introdução e campanhas comerciais.</p>`);
  if (!p.mediaMovel) notes.push('<p>Completa os três últimos meses para usar a média móvel de três meses.</p>');
  if (!p.ets) notes.push('<p>Para usar o ETS, reúne pelo menos seis meses consecutivos e preenche as lacunas desde o início da série na janela de treino.</p>');
  if (!notes.length) notes.push('<p>Há dados suficientes para os dois métodos. Podes avançar para a comparação de modelos.</p>');
  if (p.registos<8) notes.push('<p>São necessários oito registos para detetar valores atípicos.</p>');
  const issues = [p.lacunas.length && count(p.lacunas.length,'lacuna','lacunas'), p.atipicos.length && count(p.atipicos.length,'valor atípico','valores atípicos'),
    !p.ets && (p.mediaMovel?'Sem histórico para ETS':'Histórico insuficiente')].filter(Boolean);
  return `<details class="quality-row">
    <summary><span><b>${esc(codigo)}</b><small>${esc(nome)} · ${esc(unidade)}</small></span>
      <span class="quality-score">${percent(p.indice)}</span>
      <span class="${issues.length?'quality-review':'quality-ok'}">${issues.join(' · ') || (p.registos<8?'Sem lacunas':'Sem alertas')}</span>
      <span>${p.mediaMovel?(p.ets?'Média móvel e ETS':'Média móvel'):'Nenhum dos dois'}</span>
    </summary>
    <div>${notes.join('')}<a href="#/lote/${id}?f_lotRows_busca=${encodeURIComponent(codigo)}">Consultar registos de ${esc(codigo)} →</a></div>
  </details>`;
}

function mountList(root, products, id) {
  const find = selector => root.querySelector(selector);
  const search = find('input[type=search]');
  const choices = find('[data-quality-filter]');
  let page = 0;
  function show() {
    const term = normalize(search.value);
    const rows = products.filter(p => filters[choices.selectedIndex][1](p) && normalize(p.produto.codigo+' '+p.produto.nome).includes(term));
    find('[data-quality-list]').innerHTML = rows.length ? rows.slice(page*10,page*10+10).map(p=>diagnosis(p,id)).join('') : products.length ? noProducts() : empty('Este histórico não tem produtos.');
    find('[role=status]').textContent = count(rows.length,'produto','produtos') + (rows.length>10 ? ` · Página ${page+1} de ${Math.ceil(rows.length/10)}` : '');
    find('[data-prev]').disabled = !page;
    find('[data-next]').disabled = (page+1)*10>=rows.length;
  }
  search.oninput = choices.onchange = () => { page=0; show(); };
  bindProductReset(find('[data-quality-list]'), search, () => { choices.value='0'; });
  for (const [selector,delta] of [['[data-prev]',-1],['[data-next]',1]]) {
    find(selector).onclick = () => { page+=delta; show(); search.focus({preventScroll:true}); search.scrollIntoView({block:'center'}); };
  }
  show();
}

export async function quality(ctx,id,params,heading,charts) {
  const lots = (await ctx.api.all('/lotes')).filter(l=>l.tipo==='HISTORICO' && l.estado==='VALIDADO');
  const lot = id ? lots.find(l=>l.id===id) : lots[0];
  const title = 'Qualidade dos dados';
  if (!lot) return heading('',title,'') +
    empty(id?'Histórico indisponível':'Ainda não há históricos validados',
      lots.length?'Escolhe outro histórico para analisar a qualidade dos dados.':'A análise usa dados mensais de vendas ou consumo.',
      lots.length?nextLink('qualidade','Ver históricos'):nextLink('importacoes',ctx.writer()?'Importar dados':'Ver importações'),'upload');
  const reports = await ctx.api.get('/lotes/'+encodeURIComponent(lot.id)+'/qualidade');
  const report = reports.find(r=>r.serie===params.get('serie')) || reports[0];
  if (!report) return heading('',title,'')+empty('Não há observações neste lote');
  const {serie,produtos,evolucao} = report;
  const last = evolucao.at(-1);
  const earlier = params.get('parte')==='inicio' && evolucao.length>12;
  const slice = earlier ? evolucao.slice(0,-12) : evolucao.slice(-12);
  const path = `#/qualidade/${lot.id}?serie=${serie}`;
  const actions = `<a class="btn" href="#/lote/${lot.id}">Ver lote</a>` +
    (ctx.writer() ? button('Corrigir lote','dialog',`data-kind="import" data-correction="${lot.id}"`) : '') +
    (ctx.writer() ? button('Gerar previsão','dialog',`data-kind="forecast" data-history="${lot.id}" data-series="${serie}" data-training="${last.periodo}"`,'primary') : '');
  const gaps = produtos.reduce((n,p)=>n+p.lacunas.length,0);
  const flags = produtos.reduce((n,p)=>n+p.atipicos.length,0);
  const ready = produtos.filter(p=>p.ets && p.mediaMovel).length;
  const trend = charts.render('quality', slice, ({ points }) => lineChart(
    points.map(m => m.periodo),
    [
      {name:'Cobertura (%)', values:points.map(m => Number(m.cobertura.toFixed(2)))},
      {name:'Qualidade (%)', values:points.map(m => Number(m.indice.toFixed(2)))}
    ],
    'Evolução da qualidade e da cobertura em percentagem', {percentage:true}
  ), {chooseProduct:false});
  const html = `<div class="quality">${heading('',title,'',actions)}
    <div class="quality-controls"><label>Histórico validado<select data-lot>${lots.map(l=>option(l.id,'#'+l.id+' · '+l.nomeFicheiro,lot.id)).join('')}</select></label>
    <label>Série<select data-series>${reports.map(r=>option(r.serie,seriesName(r.serie),serie)).join('')}</select></label></div>
    <div class="quality-overview"><section class="quality-summary">
      <h2>Índice de qualidade</h2><strong>${percent(last.indice)}</strong>
      <p>${count(produtos.length,'produto','produtos')} · ${monthRange(evolucao[0].periodo,last.periodo)}</p>
      <dl><div><dt>Registos mensais em falta</dt><dd>${gaps}</dd></div>
      <div><dt>Valores a confirmar</dt><dd>${flags}</dd></div>
      <div><dt>Com dados para os dois métodos</dt><dd>${ready} / ${produtos.length}</dd></div></dl>
    </section>
    <section class="quality-trend"><div><h2>Evolução mensal</h2>${evolucao.length>12?`<a href="${path}${earlier?'':'&parte=inicio'}">${earlier?'Meses seguintes →':'← Meses anteriores'}</a>`:''}</div>
    ${trend}
    </section></div>
    <details class="quality-help"><summary>Como se calcula o índice?</summary>
      <p>Por produto, os meses com registo valem até 60 pontos e a proporção de registos sem valores atípicos vale até 20. A média móvel exige os três últimos meses e o ETS exige pelo menos seis meses sem lacunas desde o primeiro registo na janela. Cada requisito cumprido vale 10 pontos.</p>
      <p>O índice é a média dos produtos. Mede a qualidade do histórico, não a precisão das previsões. Cada ponto usa os dados até esse mês dentro do período apresentado, até 24 meses. A cobertura mostra a percentagem de produtos já iniciados com registo nesse mês. Cada mês em falta conta uma vez por produto. Zero é um valor válido.</p>
      <p>Com oito ou mais registos, sinalizamos valores abaixo do primeiro quartil ou acima do terceiro por mais de 1,5 vezes a amplitude interquartil. Com menos registos não há penalização por valores atípicos. Confirma os avisos antes de importar uma versão corrigida.</p>
    </details>
    <section class="quality-products"><h2>Prioridades por produto</h2>
      <div class="quality-controls"><label>Pesquisar produto<input type="search" placeholder="Código ou nome"></label>
      <label>Diagnóstico<select data-quality-filter>${filters.map(([name],i)=>option(i,name,0)).join('')}</select></label></div>
      <div class="quality-head"><span>Produto</span><span>Índice ↑</span><span>Diagnóstico</span><span>Métodos com dados suficientes</span></div>
      <div data-quality-list></div><div class="actions"><span role="status"></span><button class="btn small" data-prev>Anterior</button><button class="btn small" data-next>Seguinte</button></div>
    </section></div>`;
  return {html,mount(main) {
    const root=main.querySelector('.quality');
    root.querySelector('[data-lot]').onchange=e=>location.hash='/qualidade/'+e.target.value+'?serie='+serie;
    root.querySelector('[data-series]').onchange=e=>location.hash='/qualidade/'+lot.id+'?serie='+e.target.value;
    mountList(root,produtos,lot.id);
  }};
}
