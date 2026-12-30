import { autoDraft } from './drafts.mjs';
import { workingPlan, planLabel } from './planning-context.mjs';
import {bulkBar,bulkNumber,mountBulk,pick} from "./bulk.mjs";
import {esc,empty,date,month,monthRange,summaryNumber, noPlan, noProducts, bindProductReset, nextLink } from './ui.mjs';
import {lineChart,mountMonthChart} from './monthly-chart.mjs';
import {overtimeCosts} from './capacity.mjs';
import {projectStock} from './stocks.mjs';

const currency=new Intl.NumberFormat('pt-PT',{style:'currency',currency:'EUR'});
const money=cents=>currency.format(cents/100);
const pct=n=>n==null?'Sem vendas':summaryNumber(n)+'%';
const columns=['sales','direct','storage','orders','extra','fixed','cost','net'];
const labels=['Vendas','Produtos','Armazenagem','Encomendas','Horas extra','Fixos','Custo total','Resultado'];
const blank=()=>Object.fromEntries(columns.map(key=>[key,0]));
const cents=value=>Math.round(value*100);
const scale=value=>BigInt(Math.round(Number(value)*10000));
const percent=(value,change)=>(value*BigInt(100+change)+50n)/100n;
// Round each product/month once to cents, including half-cent values.
const amount=(qty,price)=>Number((qty*price+500000n)/1000000n);
export const margin=m=>m.sales?100*m.net/m.sales:null;
const total=(list,key)=>list.reduce((sum,row)=>sum+row[key],0);

export function forecastCosts(rows,budget,policies=new Map(),capacity=null,changes={}) {
  const monthly=new Map(), groups=new Map(), items=[];
  const adjusted=rows.map(row=>{
    const period=row.periodo, key=String(row.produtoId);
    if(!monthly.has(period)) monthly.set(period,{period,...blank(),fixed:cents(budget.fixos),covered:0});
    const qty=percent(scale(changes.base?row.quantidadeBase:row.quantidade),changes.volume??0);
    const line={...row,quantidade:(Number(qty)/10000).toFixed(4)};
    if(!groups.has(key)) groups.set(key,[]);
    groups.get(key).push(line);
    return line;
  });
  const months=[...monthly.values()].sort((a,b)=>a.period.localeCompare(b.period));
  for(const [key,lines] of groups) {
    const rate=budget.produtos[key], policy=policies.get(key);
    const price=percent(scale(rate.preco),changes.price??0);
    const cost=percent(scale(rate.custo),changes.cost??0);
    const stock=new Map(policy?projectStock(lines,policy).map(m=>[m.period,m]):[]);
    const item={key,code:lines[0].produto,unit:lines[0].unidade,sales:0,direct:0,storage:0,orders:0};
    for(const line of lines) {
      const m=monthly.get(line.periodo), s=stock.get(line.periodo);
      const qty=scale(line.quantidade);
      const values={sales:amount(qty,price),direct:amount(qty,cost),
        storage:s?amount(scale(s.balance),scale(rate.armazenagem)):0,
        orders:s?.order?cents(budget.encomenda):0};
      if(s) m.covered++;
      for(const [k,value] of Object.entries(values)) {m[k]+=value;item[k]+=value;}
    }
    item.contribution=item.sales-item.direct-item.storage-item.orders;
    items.push(item);
  }
  if(capacity) for(const entry of overtimeCosts(adjusted,capacity,cents(budget.suplemento))) {
    monthly.get(entry.period).extra=entry.cents;
  }
  for(const m of months) {
    m.cost=m.fixed+m.direct+m.storage+m.orders+m.extra;
    m.net=m.sales-m.cost;
    if(!Number.isSafeInteger(m.cost)||!Number.isSafeInteger(m.sales)) throw new RangeError('Montantes demasiado elevados.');
  }
  const totals=Object.fromEntries(columns.map(k=>[k,total(months,k)]));
  if(!Object.values(totals).every(Number.isSafeInteger)) throw new RangeError('Totais demasiado elevados.');
  return {months,totals,items,covered:total(months,'covered')};
}

const field=(key,label,value,step='0.01',optional=false)=>`<label>${label}<input type="number" data-amount="${key}" min="0" max="1000000000" step="${step}" value="${value??''}" ${optional?'placeholder="Sem limite"':'required'}></label>`;
const slider=(key,label)=>`<div class="sim-slider"><label for="shift-${key}">${label}</label><output for="shift-${key}">0%</output><input id="shift-${key}" type="range" aria-valuetext="0%" min="-100" max="100" step="1" value="0" data-shift-cost="${key}"></div>`;
const table=(headers,body)=>`<table><thead><tr>${headers.map(x=>`<th>${x}</th>`).join('')}</tr></thead><tbody>${body}</tbody></table>`;
const row=(label,cells,style='')=>`<tr class="${style}"><th>${esc(label)}</th>${cells.map(x=>`<td>${esc(x)}</td>`).join('')}</tr>`;

export async function financeView(ctx,id,heading) {
  const plans=await ctx.api.all('/planos');
  const plan = await workingPlan(ctx, plans, id);
  const title=heading('','Planeamento financeiro','',plan?`<a class="btn" href="#/plano/${plan.id}">Ver plano</a>
    <button class="btn" data-fin-csv>Descarregar CSV</button><button class="btn" data-fin-print>Imprimir / PDF</button>`:'');
  if (!plans.length) return title + noPlan(ctx,'O orçamento usa as quantidades aprovadas para estimar os custos e as receitas.');
  if (!plan) return title + empty('Plano não encontrado','Escolhe outro plano publicado.',nextLink('financeiro','Escolher plano'),'plan');
  const path='/financeiro/'+plan.id;
  const [lines,snapshot,stocks,capacity]=await Promise.all([ctx.api.all('/planos/'+plan.id+'/linhas'),ctx.api.get(path),
    ctx.api.get('/stocks/'+plan.id),ctx.api.get('/capacidade/'+plan.id)]);
  if(!lines.length) return empty('Este plano não tem produtos.');
  const products=[...new Map(lines.map(l=>[String(l.produtoId),l])).values()];
  const example={fixos:500,limite:null,encomenda:5,suplemento:0,
    produtos:Object.fromEntries(products.map(p=>[p.produtoId,{preco:10,custo:6,armazenagem:0.05}]))};
  const data=snapshot.parametros||example;
  const html=`<section class="finance">${title}
    <div class="sim-source">
      <label>Plano<select data-fin-plan>${plans.map(p=>`<option value="${p.id}" ${p.id===plan.id?'selected':''}>${esc(planLabel(p))}</option>`).join('')}</select></label>
      <span data-fin-state role="status"></span>
      <button class="btn" data-fin-edit>Editar preços e custos</button>
    </div>
    <p class="info error" role="alert" hidden></p>
    <div class="cap-layout">
      <aside class="sim-controls">
        <h2>Simular alterações</h2>
        <p>Variações face ao plano aprovado. Os preços e custos guardados mantêm-se.</p>
        ${slider('volume','Quantidade vendida')}${slider('price','Preço de venda')}${slider('cost','Custo unitário')}
        <button class="btn" data-fin-clear>Repor simulação</button>
      </aside>
      <section class="cap-result">
        <h2 data-fin-title></h2>
        <p data-fin-note></p>
        <div class="sim-metrics"></div>
        <div data-fin-chart></div>
        <p class="info" data-fin-advice></p>
      </section>
    </div>
    <section class="cap-section"><h2>Comparar resultados</h2>
      <p data-fin-source></p><div class="stock-table" data-fin-compare></div>
      <p data-fin-coverage></p>
      <div class="actions"><a href="#/stocks/${plan.id}">Stocks e aprovisionamento</a><a href="#/capacidade/${plan.id}">Capacidade produtiva</a></div>
    </section>
    <section class="cap-section fin-months"><h2>Custos e resultados mensais</h2>
      <p data-fin-months-note></p><div class="stock-table" data-fin-months></div><div class="fin-paper"></div>
    </section>
    <section class="cap-section fin-editor">
      <div class="sim-title"><h2>Orçamento e preços</h2><div class="actions"><span data-edit-state></span>
        <button class="btn" data-fin-undo>Repor valores</button>
        ${ctx.writer()?'<button class="btn primary" data-fin-save>Guardar orçamento</button>':''}</div></div>
      <p>Valores em euros sem IVA. Os custos fixos são mensais e abrangem todo o plano.</p>
      <div class="fin-fields">
        ${field('fixos','Custos fixos mensais',data.fixos)}
        ${field('limite','Limite de custos por mês',data.limite,'0.01',true)}
        ${field('encomenda','Encargo por encomenda',data.encomenda)}
        ${field('suplemento','Suplemento por hora extra',data.suplemento)}
      </div>
      <p data-fin-feedback role="status"></p>
      <h3>Preços e custos por produto</h3>
      <p>Indica o preço, o custo direto e o custo mensal de armazenagem por unidade de medida. A contribuição exclui os custos fixos e as horas extra.</p>
      <label>Pesquisar produto<input type="search" data-fin-search placeholder="Código do produto"></label>
      ${bulkBar(bulkNumber('preco','Preço de venda (€)',1e9,0.0001)+bulkNumber('custo','Custo direto (€)',1e9,0.0001)+bulkNumber('armazenagem','Armazenagem (€)',1e9,0.0001))}
      <div data-fin-items></div>
      <div class="pagination"><span></span><div><button class="btn" data-fin-prev>Anterior</button><button class="btn" data-fin-next>Seguinte</button></div></div>
    </section>
    <details class="stock-help"><summary>Como são calculados os resultados?</summary>
      <p>Pressupõe-se que toda a quantidade prevista é vendida no próprio mês. O custo direto inclui a aquisição ou produção e a mão de obra normal. As compras de reposição não voltam a entrar como despesa.</p>
      <p>A armazenagem incide sobre o saldo final projetado. O encargo de encomenda é aplicado uma vez por produto e mês com reposição. Só entram os meses cobertos por políticas de stock guardadas.</p>
      <p>O suplemento por hora aplica-se apenas às horas em falta na última simulação de capacidade guardada, sem compensar centros ou meses. A margem corresponde ao resultado estimado dividido pelas vendas. Não inclui impostos nem encargos financeiros.</p>
    </details>
  </section>`;
  return {html,mount(main){mountFinance(main.querySelector('.finance'),ctx,path,plan,lines,products,example,snapshot,stocks,capacity);}};
}

function mountFinance(root,ctx,path,plan,lines,products,example,snapshot,stocks,capacity) {
  const find=s=>root.querySelector(s), items=find('[data-fin-items]'), editor=find('.fin-editor');
  const policies=new Map(stocks.map(s=>[String(s.produtoId),s.politica]));
  const shifts=[...root.querySelectorAll('[data-shift-cost]')];
  const search=find('[data-fin-search]'), feedback=find('[data-fin-feedback]'), save=find('[data-fin-save]');
  const chart={hidden:new Set()};
  let budget=structuredClone(snapshot.parametros||example),dirty=false,page=0,current,approved,base;
  ctx.edits?.watch(()=>dirty || !!editor.querySelector('[data-pending]'));
  editor.addEventListener('input',e=>{
    if(e.target.matches('[data-amount]')) e.target.toggleAttribute('data-pending',e.target.value!==e.target.defaultValue);
  });
  const report=text=>{feedback.textContent=text;};
  const bulk=mountBulk(editor,(ids,values,description)=>{
    const selected=new Set(ids);
    const units=new Set(products.filter(p=>selected.has(String(p.produtoId))).map(p=>p.unidade));
    if(!confirm(`Aplicar a ${ids.length} produto(s) (${[...units].join(', ')})?\n${description}\nOs restantes valores mantêm-se.`)) return;
    for(const id of ids) Object.assign(budget.produtos[id],values);
    dirty=true;
    draft?.change();
    report('');
    showProducts();
    calculate();
    return `${ids.length} produto(s) atualizado(s). ${ctx.writer()?'Guarda o orçamento para partilhar os valores.':'Alterações apenas nesta simulação.'}`;
  });
  function showProducts() {
    const matches=products.filter(p=>p.produto.toLowerCase().includes(search.value.trim().toLowerCase()));
    const start=page*10;
    items.innerHTML=matches.slice(start,start+10).map(p=>{
      const rate=budget.produtos[p.produtoId];
      return `<div class="fin-item" data-sku="${esc(p.produtoId)}">
        <label class="bulk-id">${pick(p.produtoId,p.produto)}${esc(p.produto)} · ${esc(p.unidade)}</label>
        ${field('preco','Preço de venda',rate.preco,'0.0001')}
        ${field('custo','Custo direto',rate.custo,'0.0001')}
        ${field('armazenagem','Armazenagem',rate.armazenagem,'0.0001')}
        <div>Contribuição<strong></strong></div></div>`;
    }).join('')||noProducts();
    bulk.update(matches.map(p=>p.produtoId));
    find('.pagination span').textContent=matches.length?`${start+1} a ${Math.min(start+10,matches.length)} de ${matches.length}`:'0 produtos';
    find('[data-fin-prev]').disabled=!page;
    find('[data-fin-next]').disabled=start+10>=matches.length;
    contribution();
  }
  function contribution() {
    if(!current) return;
    const values=new Map(current.items.map(i=>[i.key,i.contribution]));
    items.querySelectorAll('[data-sku]').forEach(el=>{
      const n=values.get(el.dataset.sku);
      el.querySelector('strong').textContent=money(n);
      el.classList.toggle('sim-bad',n<0);
    });
  }
  function shiftsValue() {
    return Object.fromEntries(shifts.map(input=>[input.dataset.shiftCost,Number(input.value)]));
  }
  function priceSource() {
    if(!snapshot.parametros) return dirty?'Preços de exemplo em edição · por guardar':'Estimativa com preços de exemplo';
    return dirty?'Orçamento em edição · por guardar':'Orçamento guardado · versão '+snapshot.versao;
  }
  function calculate(refresh=true) {
    const changes=shiftsValue();
    const calc=options=>forecastCosts(lines,budget,policies,capacity.configuracao,options);
    const simulation=Object.values(changes).some(Boolean);
    const error=find('[role=alert]');
    try {
      if(refresh || !base || !approved) {
        base=calc({base:true});
        approved=calc({});
      }
      current=simulation?calc(changes):approved;
      error.hidden=true;
    } catch(e) {
      current=approved=base=null;
      error.hidden=false;
      error.textContent=e.message;
      report(e.message);
      return;
    }
    const {months,totals:t}=current;
    const period=monthRange(months[0].period,months.at(-1).period);
    const source=priceSource();
    find('[data-edit-state]').textContent=dirty?'Alterações por guardar':'';
    find('[data-fin-source]').textContent=source;
    root.classList.toggle('fin-provisional',dirty || !snapshot.parametros);
    find('[data-fin-state]').textContent=snapshot.parametros && !dirty
      ? source+' · '+snapshot.autor+' · '+date(snapshot.atualizadoEm) : source;
    if(save) save.disabled=!dirty && !!snapshot.parametros;
    const title=simulation?'Simulação':snapshot.parametros && !dirty?'Previsão financeira':'Estimativa financeira';
    find('[data-fin-title]').textContent=title+' · '+period;
    const note=`Plano #${plan.id} · EUR sem IVA · ${source}`+(simulation?` · Quantidades ${changes.volume}% / Preços ${changes.price}% / Custos unitários ${changes.cost}%`:'');
    find('[data-fin-note]').textContent=note;
    const metric=(label,value,style='')=>`<div class="${style}"><small>${label}</small><strong>${value}</strong></div>`;
    find('.sim-metrics').innerHTML=metric('Vendas previstas',money(t.sales))+metric('Custos totais',money(t.cost))+
      metric('Resultado estimado',money(t.net),t.net<0?'sim-bad':'sim-good')+metric('Margem',pct(margin(t)));
    const plot=find('[data-fin-chart]');
    if(refresh || !simulation) chart.scale=null;
    plot.innerHTML=lineChart(months.map(m=>m.period),[
      {name:'Vendas',values:months.map(m=>m.sales/100)},
      {name:'Custos',values:months.map(m=>m.cost/100)},
      {name:'Resultado',values:months.map(m=>m.net/100)}
    ],'Previsão mensal em euros',{axis:chart});
    mountMonthChart(plot,chart);
    const limit=budget.limite==null?null:cents(budget.limite);
    const over=months.filter(m=>limit!=null && m.cost>limit);
    const worst=months.reduce((a,b)=>a.net<b.net?a:b);
    const advice=find('[data-fin-advice]');
    advice.classList.toggle('warn',!!over.length||worst.net<0);
    const comparison=simulation?approved:base;
    const diff=t.net-comparison.totals.net;
    advice.textContent=[
      diff===0?'Resultado igual ao '+(simulation?'do plano aprovado.':'da previsão base.'):
        `${money(Math.abs(diff))} ${diff>0?'acima':'abaixo'} ${simulation?'do resultado do plano aprovado':'do resultado da previsão base'}.`,
      worst.net<0 && `Maior prejuízo em ${month(worst.period)} (${money(-worst.net)}).`,
      limit!=null && (over.length?`Limite ultrapassado em ${over.length} de ${months.length} meses. Excesso acumulado de ${money(total(over,'cost')-over.length*limit)}.`:'Todos os meses dentro do orçamento.')
    ].filter(Boolean).join(' ');
    const summary=(name,{totals:m})=>row(name,[money(m.sales),money(m.cost),money(m.net),pct(margin(m))]);
    find('[data-fin-compare]').innerHTML=table(['Referência','Vendas','Custos','Resultado','Margem'],
      summary('Previsão base',base)+summary('Quantidades aprovadas',approved)+(simulation?summary('Simulação',current):''));
    const coverage=`Armazenagem e encomendas com dados para ${current.covered} de ${lines.length} combinações de produto e mês. ${capacity.configuracao?
      'Capacidade utilizada: '+capacity.nome+' (versão '+capacity.versao+').':'Sem capacidade guardada. Horas extra excluídas.'}`;
    find('[data-fin-coverage]').textContent=coverage;
    if(current.covered<lines.length || !capacity.configuracao) {
      advice.textContent+=' Estimativa parcial. Consulta a cobertura dos custos abaixo.';
    }
    find('[data-fin-months-note]').textContent=source+(simulation?' · Simulação':'')+' · Plano #'+plan.id+' · '+period+(limit==null?'':' · Limite mensal de '+money(limit));
    find('[data-fin-months]').innerHTML=table(['Mês',...labels],months.map(m=>row(month(m.period),columns.map(k=>money(m[k])),over.includes(m)?'fin-over':'')).join('')+
      row('Total',columns.map(k=>money(t[k])),'fin-total'));
    const printTable=keys=>{
      const amounts=m=>keys.map(k=>money(m[k]));
      return table(['Mês',...keys.map(k=>labels[columns.indexOf(k)])],
        months.map(m=>row(month(m.period),amounts(m),over.includes(m)?'fin-over':'')).join('')+
        row('Total',amounts(t),'fin-total'));
    };
    find('.fin-paper').innerHTML=printTable(['sales','cost','net'])+
      '<h2>Composição dos custos</h2>'+printTable(['direct','storage','orders','extra','fixed']);
    contribution();
  }
  function valid() {
    if(frame) refreshSimulation();
    const invalid=editor.querySelector('[data-amount]:invalid');
    if(invalid) {invalid.reportValidity();return false;}
    return !!current;
  }
  editor.addEventListener('change',e=>{
    const f=e.target, key=f.dataset.amount;
    if(!key) return;
    e.target.removeAttribute('data-pending');
    const sku=f.closest('[data-sku]')?.dataset.sku;
    const dest=sku?budget.produtos[sku]:budget;
    if(!f.checkValidity()) {
      f.value=dest[key]??'';
      report('Valor inválido. Foi mantido o valor anterior.');
      return;
    }
    dest[key]=f.value===''?null:f.valueAsNumber;
    dirty=true;
    report('Alterações aplicadas à estimativa. '+(ctx.writer()?'Guarda o orçamento para as partilhar.':'Apenas podes simular.'));
    calculate();
  });
  search.oninput=()=>{bulk.reset();page=0;showProducts();};
  bindProductReset(items, search);
  find('[data-fin-prev]').onclick=()=>{page--;showProducts();search.focus();};
  find('[data-fin-next]').onclick=()=>{page++;showProducts();search.focus();};
  find('[data-fin-edit]').onclick=()=>find('[data-amount=fixos]').focus();
  function updateShift(slider) {
    const text=slider.value+'%';
    slider.previousElementSibling.textContent=text;
    slider.setAttribute('aria-valuetext',text);
  }
  let frame;
  function refreshSimulation() {
    cancelAnimationFrame(frame);
    frame=null;
    calculate(false);
  }
  for(const slider of shifts) {
    slider.oninput=()=>{
      updateShift(slider);
      if(!frame) frame=requestAnimationFrame(refreshSimulation);
    };
    slider.onchange=()=>{if(frame) refreshSimulation();};
  }
  find('[data-fin-clear]').onclick=()=>{
    for(const slider of shifts) {slider.value=0;updateShift(slider);}
    refreshSimulation();
    draft?.change();
  };
  find('[data-fin-plan]').onchange=e=>{
    ctx.edits.change('/financeiro/'+e.target.value,()=>{e.target.value=plan.id;});
  };
  find('[data-fin-undo]').onclick=()=>{
    if(dirty && !confirm('Descartar as alterações ao orçamento?')) return;
    bulk.reset();
    budget=structuredClone(snapshot.parametros||example);
    root.querySelectorAll('.fin-fields input').forEach(f=>{
      f.value=budget[f.dataset.amount]??'';
      f.removeAttribute('data-pending');
    });
    dirty=false;
    report('');
    draft?.clear();
    showProducts();
    calculate();
  };
  if(save) save.onclick=async()=>{
    if(!valid()||root.inert) return;
    if(!confirm('Guardar os preços e custos dos '+products.length+' produtos e os encargos gerais? Confirma que substituíste os valores de exemplo. As variações dos controlos de simulação não ficam guardadas.')) return;
    root.inert=true;
    try {
      snapshot=await ctx.api.send(path,{versao:snapshot.versao,parametros:budget},'PUT');
      dirty=false;
      draft?.clear(snapshot.versao);
      calculate();
      bulk.reset();
      report('Orçamento guardado.');
    } catch(e) {report(e.message);}
    finally {root.inert=false;}
  };
  find('[data-fin-print]').onclick=()=>{if(valid()) window.print();};
  find('[data-fin-csv]').onclick=()=>{
    if(!valid()) return;
    const data=[['Plano','Orçamento','Moeda','Mês',...labels,'Limite mensal','Variação da quantidade (%)','Variação do preço (%)','Variação do custo unitário (%)'],
      ...current.months.map(m=>[plan.id,priceSource()+(Object.values(shiftsValue()).some(Boolean)?' · Simulação':''),'EUR',m.period,...columns.map(k=>(m[k]/100).toFixed(2).replace('.',',')),
        budget.limite==null?'':String(budget.limite).replace('.',','),...Object.values(shiftsValue())])];
    const csv=data.map(line=>line.join(';')).join('\r\n');
    ctx.api.saveFile(new Response('\ufeff'+csv,{headers:{'Content-Type':'text/csv;charset=utf-8'}}),'NexoPlan-financeiro-'+plan.id+'.csv');
  };
  showProducts();
  calculate();
  const draft=autoDraft(ctx,root,{
    scope:path,version:snapshot.versao,anchor:find('.sim-source'),fields:'[data-amount],[data-shift-cost]',
    read:()=>{
      // A focused field may not have emitted change yet.
      const copy=structuredClone(budget);
      for(const field of editor.querySelectorAll('[data-amount][data-pending]')){
        const sku=field.closest('[data-sku]')?.dataset.sku;
        (sku?copy.produtos[sku]:copy)[field.dataset.amount]=field.value==='' && !field.required ? null : field.valueAsNumber;
      }
      return {budget:copy,shifts:shiftsValue()};
    },
    valid:({budget:b,shifts:s})=>{
      const amount=n=>Number.isFinite(n) && n>=0 && n<=1e9;
      return b && s && [b.fixos,b.encomenda,b.suplemento,b.limite??0].every(amount)
        && products.every(p=>{
          const row=b.produtos?.[p.produtoId];
          return row && [row.preco,row.custo,row.armazenagem].every(amount);
        });
    },
    apply:(data,edited)=>{
      budget=data.budget;
      dirty=edited && JSON.stringify(budget)!==JSON.stringify(snapshot.parametros||example);
      bulk.reset();
      for(const f of root.querySelectorAll('.fin-fields input')){
        f.value=budget[f.dataset.amount]??'';
        f.removeAttribute('data-pending');
      }
      for(const f of shifts){f.value=data.shifts[f.dataset.shiftCost];updateShift(f);}
      report('');
      showProducts();
      calculate();
    }
  });
}
