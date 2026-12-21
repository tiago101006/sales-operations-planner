import { workingPlan } from './planning-context.mjs';
import { esc, icon, empty, monthRange, noPlan, noProducts, bindProductReset } from './ui.mjs';

const guidance={
  AX:['Proteger a disponibilidade','Revê o ponto de encomenda com frequência. Usa o consumo médio durante o prazo de entrega para planear reposições regulares.'],
  AY:['Antecipar oscilações','Revê os picos de procura e ajusta a reserva antes de campanhas ou períodos sazonais.'],
  AZ:['Rever antes de encomendar','Confirma os pedidos com a equipa comercial e negocia entregas faseadas para reduzir o risco de excesso.'],
  BX:['Regularizar as entregas','Define uma cadência de reposição e confirma se o stock cobre o prazo do fornecedor.'],
  BY:['Ajustar a cobertura','Compara a procura recente com o plano antes de rever a cobertura do mês seguinte.'],
  BZ:['Controlar a exposição','Revê os prazos dos fornecedores e avalia encomendas mais pequenas perante variações acentuadas.'],
  CX:['Simplificar a reposição','Agrupa encomendas de consumo regular e verifica se o custo de armazenagem compensa a poupança no transporte.'],
  CY:['Rever por período','Acompanha os desvios mensais e ajusta os lotes quando o padrão de consumo mudar.'],
  CZ:['Evitar acumulações','Verifica se o produto é crítico para a operação. Se o prazo o permitir, pondera encomendar apenas perante pedidos confirmados.']
};
const groups=Object.keys(guidance);
const euro=new Intl.NumberFormat('pt-PT',{style:'currency',currency:'EUR'});
const number=new Intl.NumberFormat('pt-PT',{maximumFractionDigits:4});
const pct=n=>n==null?'Sem dados':n.toLocaleString('pt-PT',{maximumFractionDigits:2})+'%';
const fold=v=>v.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().trim();
const count=n=>n===1?'1 produto':n+' produtos';
const code=p=>p.abc&&p.xyz?p.abc+p.xyz:'';
const priority=p=>p.abc==='A'||code(p)==='BZ';
const option=(id,label,selected)=>`<option value="${esc(id)}" ${id===selected?'selected':''}>${esc(label)}</option>`;

export function subset(products,key,term='') {
  const match=fold(term);
  return products.filter(p=>(!key || (key==='priority'?priority(p):key==='missing'?!code(p):
    [p.abc,p.xyz,code(p)].includes(key))) && (!match||fold(p.codigo+' '+p.nome).includes(match)));
}

function matrix(products) {
  const cells=groups.map(key=>{
    const rows=subset(products,key);
    const weight=rows.reduce((sum,p)=>sum+p.peso,0);
    return `<button type="button" class="seg-cell" data-group="${key}" aria-pressed="false"
      aria-label="${key} · ${count(rows.length)} · ${pct(weight)} do valor">
      <b>${key}</b><strong>${rows.length}</strong><small>${pct(weight)}</small></button>`;
  });
  return `<div class="seg-matrix" role="group" aria-label="Filtrar por classe ABC/XYZ">
    <span></span>${['Estável','Variável','Irregular'].map((l,i)=>`<span>${'XYZ'[i]}<small>${l}</small></span>`).join('')}
    ${['Alto','Médio','Baixo'].map((l,i)=>`<span>${'ABC'[i]}<small>${l}</small></span>`+cells.slice(i*3,i*3+3).join('')).join('')}</div>`;
}

function product(p,id,months) {
  const key=code(p);
  const reason=[!p.abc?'Sem base económica para a classificação ABC.':'',
    p.registos<months?`Histórico disponível em ${p.registos} de ${months} meses.`:p.media===0?'Procura média nula.':''].filter(Boolean).join(' ');
  return `<details class="seg-product">
    <summary><span><b>${esc(p.codigo)}</b><small>${esc(p.nome)}</small></span>
    <b class="seg-class">${key||p.abc||p.xyz||'Sem classe'}</b>
    <span>${p.valor==null?'Sem custo':euro.format(p.valor)}<small>${p.peso==null?'':pct(p.peso)+' do valor'}</small></span>
    <span>${pct(p.cv)}<small>Variação</small></span>
    <span>${priority(p)?'<b class="seg-important">Prioritário</b>':key?'Regular':p.xyz?'Sem ABC':'Sem XYZ'}</span>${icon('chevron',16)}</summary>
    <div><p>${number.format(p.quantidade)} ${esc(p.unidade)} no plano${p.custo==null?'':' · Custo direto de '+number.format(p.custo)+' € por '+esc(p.unidade)}
    ${p.media==null?'':' · Média mensal de '+number.format(p.media)+' '+esc(p.unidade)}</p>
    <p>${reason||guidance[key]?.[1]||''}</p>
    <a href="#/stocks/${id}?produto=${p.id}">Ver stock de ${esc(p.codigo)} ${icon('arrow',15)}</a></div>
  </details>`;
}

function focus(rows,key,id) {
  const [title,advice]=guidance[key]||['Produtos prioritários','Dá prioridade aos produtos A pelo seu peso económico e aos BZ pela irregularidade da procura.'];
  const top=(key?rows:rows.filter(priority)).slice(0,3);
  return `<small>${key?'Classe '+key:'Acompanhamento'}</small><h2>${title}</h2><p>${advice}</p>
    ${top.map(p=>`<a href="#/stocks/${id}?produto=${p.id}"><span>${esc(p.codigo)} · ${code(p)||p.abc}</span>
      <b>${euro.format(p.valor)} ${icon('arrow',14)}</b></a>`).join('')}
    ${top.length?'':`<p>${key?'Não há produtos nesta classe.':'Ainda não há produtos prioritários.'}</p>`}`;
}

export async function segmentation(ctx,heading,id,params) {
  const plans=await ctx.api.get('/abcxyz');
  if (!plans.length) return heading('','Análise ABC/XYZ','') + noPlan(ctx,'A análise ABC/XYZ classifica os produtos de um plano publicado.');
  const plan = await workingPlan(ctx, plans, id);
  if(!plan)return heading('','Análise ABC/XYZ','')+'<a href="#/abcxyz">Escolher outro plano</a>';
  id=plan.id;
  const months=params.get('meses')==='6'?6:12;
  const url='/abcxyz/'+id+'?meses='+months;
  const estimate=!plan.orcamento && params.get('simulacao');
  const data=await ctx.api.get(url+(estimate?'&simulacao='+encodeURIComponent(estimate):''));
  const simulation=estimate&&!data.versao;
  const economic=Number(data.total)>0;
  const warning=!data.versao?`<form class="seg-notice">
    <div><b>${simulation?'Simulação · '+number.format(Number(estimate))+' € por unidade de medida':'Plano sem orçamento'}</b>
      <p>${simulation?'O custo é igual para todos. Para comparar unidades diferentes, usa os custos de cada produto.':
        'Para testar a matriz, indica um custo comum a todos os produtos.'}
      <a href="#/financeiro/${id}">Definir custos no orçamento</a></p></div>
    <label>Custo de teste (€)<input type="number" step="0.0001" min="0.0001" max="999999999.9999" required value="${simulation?esc(Number(estimate)):'6'}"></label>
    <button class="btn primary" type="submit">Simular</button>
    ${simulation?`<a href="#${url}">Sair da simulação</a>`:''}</form>`:
    economic?'':`<p class="seg-notice">O custo direto total é zero. <a href="#/financeiro/${id}">Rever orçamento</a></p>`;
  const rows=data.produtos, missing=subset(rows,'missing').length;
  const controls=`<a class="btn" href="#/financeiro/${id}">Orçamento</a><a class="btn primary" href="#/stocks/${id}">Stocks e aprovisionamento ${icon('arrow',15)}</a>`;
  const html=heading('','Análise ABC/XYZ','',controls)+`<section class="segmentation">
    <div class="seg-controls">
      <label>Plano publicado<select data-seg-plan>${plans.map(p=>option(p.id,'Plano #'+p.id+' · '+monthRange(p.inicio,p.fim)+(p.orcamento?'':' · Sem orçamento'),id)).join('')}</select></label>
      <label>Histórico de ${data.serie==='VENDAS'?'vendas':'consumo'}<select data-history>${[12,6].map(m=>option(m,m+' meses',months)).join('')}</select></label>
      <span>${monthRange(data.inicio,data.fim)} · <a href="#/lote/${data.lote}">Lote #${data.lote}</a></span>
    </div>
    ${warning}
    ${economic?`<div class="seg-overview">
      <section><h2>Matriz de produtos${simulation?' · Simulação':''}</h2><p>${count(rows.length-missing)} na matriz · ${euro.format(data.total)} de custo direto ${simulation?'simulado':'no plano'}</p>
        ${matrix(rows)}<small>Cada célula mostra o número de produtos e o peso no custo total.</small></section>
      <aside aria-live="polite"></aside>
    </div>`:`<section class="seg-only"><h2>Variação da procura</h2><div class="actions">
      ${['Estável','Variável','Irregular'].map((name,i)=>`<button class="btn" data-group="${'XYZ'[i]}">${'XYZ'[i]} · ${name} · ${subset(rows,'XYZ'[i]).length}</button>`).join('')}
      <span>${rows.filter(p=>!p.xyz).length} sem classe XYZ</span></div></section>`}
    ${rows.every(p=>!p.xyz)?'<p>Sem histórico completo com média positiva neste período. Experimenta outro período ou plano.</p>':''}
    <details class="seg-help"><summary>Como são atribuídas as classes?</summary>
      <p>ABC · Multiplicamos a quantidade aprovada pelo custo direto unitário do orçamento e ordenamos os produtos por valor decrescente. A abrange os primeiros 80% do valor, B segue até 95% e C inclui o restante. Cada produto que ultrapassa um limite fica na classe em que começou. Os empates mantêm-se juntos.</p>
      <p>XYZ · Dividimos o desvio padrão da procura mensal pela média. X corresponde a uma variação até 10%, Y a mais de 10% e até 25%, Z a mais de 25%. A variação descreve o histórico e não mede o erro da previsão.</p>
      <p>Usamos apenas os dados disponíveis à data de corte da previsão. Sem todos os meses ou com média nula, o produto fica sem XYZ. Só entram na matriz os produtos com as duas classificações.</p>
    </details>
    <div class="seg-title"><h2>Produtos do plano</h2><div class="actions">
      ${economic?`<button class="btn small" data-filter="priority">Prioritários · ${subset(rows,'priority').length}</button>`:''}
      ${economic&&missing?`<button class="btn small" data-filter="missing">Classificação incompleta · ${missing}</button>`:''}
      <button class="btn link small" data-filter="">Limpar filtros</button></div></div>
    <div class="seg-filters"><label>Pesquisar produto<input type="search" placeholder="Código ou nome"></label>
      <label>Classificação<select data-class>${[['','Todos'],...(economic?[['priority','Prioritários']]:[]),['missing','Classificação incompleta'],
        ...(economic?['A','B','C','X','Y','Z',...groups]:['X','Y','Z']).map(k=>[k,'Classe '+k])].map(([k,l])=>option(k,l,'')).join('')}</select></label></div>
    <div data-rows></div>
    <div class="seg-pages"><span role="status"></span><button class="btn small" data-prev>Anterior</button><button class="btn small" data-next>Seguinte</button></div>
  </section>`;
  return {html,mount(root) {
    const area=root.querySelector('.segmentation'), find=s=>area.querySelector(s);
    const query=find('input[type=search]'), filter=find('[data-class]'), source=find('[data-seg-plan]'), history=find('[data-history]');
    let page=0;
    const form=find('form');
    if(form)form.onsubmit=e=>{
      e.preventDefault();e.stopPropagation();
      location.hash='#'+url+'&simulacao='+form.querySelector('input').valueAsNumber.toFixed(4);
    };
    source.onchange=()=>{location.hash='#/abcxyz/'+source.value+'?meses='+history.value;};
    history.onchange=()=>{location.hash='#/abcxyz/'+id+'?meses='+history.value+(simulation?'&simulacao='+estimate:'');};
    function draw() {
      const key=filter.value;
      const products=subset(rows,key,query.value);
      const pages=Math.ceil(products.length/10);
      find('[data-rows]').innerHTML=products.slice(page*10,page*10+10).map(p=>product(p,id,months)).join('')|| (rows.length ? noProducts() : empty('Sem produtos para analisar.'));
      find('[role=status]').textContent=count(products.length)+(pages>1?' · Página '+(page+1)+' de '+pages:'');
      find('[data-prev]').disabled=!page;
      find('[data-next]').disabled=page+1>=pages;
    }
    function choose(key) {
      filter.value=key;
      area.querySelectorAll('[data-group],[data-filter]').forEach(btn=>btn.setAttribute('aria-pressed',String(!!key && key===(btn.dataset.group||btn.dataset.filter))));
      const selected=groups.includes(key)?key:'';
      if(economic)find('aside').innerHTML=focus(selected?subset(rows,selected):rows,selected,id);
      page=0;
      draw();
    }
    area.querySelectorAll('[data-group],[data-filter]').forEach(btn=>btn.onclick=()=>{
      const key=btn.dataset.group||btn.dataset.filter;
      if(!key)query.value='';
      choose(key===filter.value?'':key);
    });
    filter.onchange=()=>choose(filter.value);
    query.oninput=()=>{page=0;draw();};
    bindProductReset(find('[data-rows]'), query, () => { filter.value='';filter.dispatchEvent(new Event('change')); });
    find('[data-prev]').onclick=()=>{page--;draw();};
    find('[data-next]').onclick=()=>{page++;draw();};
    choose('');
  }};
}
