import { autoDraft } from './drafts.mjs';
import { workingPlan, planLabel } from './planning-context.mjs';
import {bulkBar,bulkNumber,mountBulk,pick} from "./bulk.mjs";
import {esc, month, monthRange, empty, quantity, noPlan, noProducts, bindProductReset, nextLink } from './ui.mjs';
import {lineChart,mountMonthChart} from './monthly-chart.mjs';

const day=86400000;
const date=s=>s.split('-').reverse().join('/');
const q=n=>quantity(Number(n.toFixed(4)));
const option=(id,text)=>`<option value="${esc(id)}">${esc(text)}</option>`;
const link=s=>`stocks/${s.planoId}?produto=${s.produtoId}`;
const defaults={saldo:0,prazo:14,reserva:7,cobertura:1,versao:0};

// Quantities are held in ten-thousandths. Receipts precede consumption in each month.
export function projectStock(lines,p) {
  const window=lines.filter(l=>l.periodo>=p.inicio).sort((a,b)=>a.periodo.localeCompare(b.periodo)).slice(0,12);
  const demands=window.map(l=>Math.round(Number(l.quantidade)*10000));
  let balance=Math.round(p.saldo*10000), without=balance;
  const result=[];
  for(const [i,l] of window.entries()) {
    const start=new Date(l.periodo+'-01T00:00:00Z');
    const next=new Date(start);
    next.setUTCMonth(next.getUTCMonth()+1);
    const days=(next-start)/day;
    const demand=demands[i];
    const step=l.unidade.toLowerCase()==='un'?10000:1;
    const up=n=>Math.ceil(n/step)*step;
    const safety=up(demand*p.reserva/days);
    const point=safety+up(demand*p.prazo/days);
    const target=demands.slice(i,i+p.cobertura).reduce((a,b)=>a+b,0)+safety;
    const before=balance-demand;
    const order=before<safety ? up(target-balance) : 0;
    const excess=Math.max(0,balance-target);
    balance=before+order;
    without-=demand;
    result.push({period:l.periodo,demand:demand/10000,safety:safety/10000,point:point/10000,
      balance:balance/10000,without:without/10000,order:order/10000,shortage:Math.max(0,-before)/10000,
      excess:excess/10000,due:order ? new Date(+start-p.prazo*day).toISOString().slice(0,10):null});
  }
  return result;
}

async function savedStocks(api) {
  const groups=new Map();
  for(const row of await api.get('/stocks')) {
    const key=link(row);
    if(!groups.has(key)) groups.set(key,[]);
    groups.get(key).push(row);
  }
  return [...groups.values()].map(lines=>({...lines[0],months:projectStock(lines,lines[0].politica)}));
}

export async function stockEvents(api) {
  return (await savedStocks(api)).flatMap(s=>s.months.filter(m=>m.order).map(m=>({
    categoria:'STOCK',dia:m.due,hora:'',id:link(s).slice(7),
    titulo:`Encomendar ${q(m.order)} ${s.unidade} de ${s.produto} · Plano #${s.planoId}`
  })));
}

export async function stockAlerts(api) {
  const alerts=[];
  for(const s of await savedStocks(api)) {
    const risk=s.months.find(m=>m.shortage);
    const high=s.months.find(m=>m.excess);
    const note=[risk && `Risco de rutura em ${month(risk.period)} sem reposição. Encomendar até ${date(risk.due)}.`,
      high && `Excesso de ${q(high.excess)} ${s.unidade} em ${month(high.period)}.`].filter(Boolean).join(' ');
    if(note) alerts.push(`<a class="stock-alert" href="#/${link(s)}"><b>${esc(s.produto)} · Plano #${s.planoId}</b> ${esc(note)}</a>`);
  }
  return alerts.length?`<details class="stock-notices"><summary>Stocks · ${alerts.length} com alertas</summary>${alerts.join('')}</details>`:'';
}

export async function stockView(ctx,id,params,heading) {
  const plans=await ctx.api.all('/planos');
  const plan = await workingPlan(ctx, plans, id);
  const title=heading('', 'Stocks e aprovisionamento','',plan?`<a class="btn" href="#/plano/${plan.id}">Ver plano</a>
    <a class="btn" href="#/abcxyz/${plan.id}">Análise ABC/XYZ</a>
    <button class="btn" data-print-stock>Imprimir / PDF</button>`:'');
  if (!plans.length) return title + noPlan(ctx,'As quantidades do plano servem de base ao cálculo das necessidades de aprovisionamento.');
  if (!plan) return title + empty('Plano não encontrado','Escolhe outro plano publicado.',nextLink('stocks','Escolher plano'),'plan');
  const path='/stocks/'+plan.id;
  const [lines,saved]=await Promise.all([ctx.api.all('/planos/'+plan.id+'/linhas'),ctx.api.get(path)]);
  const products=new Map(), policies=new Map(saved.map(s=>[String(s.produtoId),s.politica]));
  for(const row of lines) {
    const key=String(row.produtoId);
    if(!products.has(key)) products.set(key,[]);
    products.get(key).push(row);
  }
  if(!products.size) return empty('Este plano não tem produtos.');
  const key=params.get('produto')||products.keys().next().value;
  const rows=products.get(key);
  if(!rows) return empty('Este produto não pertence ao plano.');
  const {produto,unidade}=rows[0];
  const unit=esc(unidade);
  const field=(name,label,max,step=1)=>`<label>${label}<input type="number" name="${name}" min="0" max="${max}" step="${step}" required></label>`;
  const html=`<section class="stocks">${title}
    <div class="sim-source">
      <label>Plano<select data-plan>${plans.map(p=>option(p.id,planLabel(p))).join('')}</select></label>
      <label>Produto<select data-product>${[...products].map(([k,[p]])=>option(k,p.produto+' · '+p.unidade+(policies.has(k)?' · Guardado':''))).join('')}</select></label>
      <span data-state role="status"></span>
    </div>
    <details class="stock-list"><summary></summary>
      <label>Pesquisar por código<input type="search" data-find-stock placeholder="Código do produto"></label>
      ${ctx.writer()?bulkBar(bulkNumber('prazo','Prazo do fornecedor (dias)',365)+bulkNumber('reserva','Reserva (dias)',365)+
        '<label>Cobertura<select data-patch="cobertura"><option value="">Manter</option><option value="1">1 mês</option><option value="2">2 meses</option><option value="3">3 meses</option></select></label>',
        'Guardar regras','Selecionar nesta página os produtos com stock guardado'):''}
      <div class="stock-table" data-inventory></div>
      <div class="pagination"><span role="status"></span><div><button class="btn" data-prev-stock>Anterior</button><button class="btn" data-next-stock>Seguinte</button></div></div>
    </details>
    <div class="cap-layout">
      <form class="sim-controls">
        <h2>Reposição de stock</h2>
        <label>Mês de referência<select name="inicio">${rows.map(l=>option(l.periodo,month(l.periodo))).join('')}</select></label>
        ${field('saldo','Stock no início do mês ('+unit+')',1000000000,0.0001)}
        ${field('prazo','Prazo do fornecedor (dias)',365)}
        ${field('reserva','Stock de segurança (dias)',365)}
        <label>Estratégia<select name="cobertura">${[1,2,3].map(n=>option(n,n===1?'Reposição mensal':'Cobrir '+n+' meses')).join('')}</select></label>
        <div class="actions">${ctx.writer()?'<button class="btn primary">Guardar</button>':''}<button type="button" class="btn" data-restore>Repor valores</button></div>
        <span data-stock-edit></span><p data-error role="alert"></p>
      </form>
      <section class="cap-result">
        <h2 data-period></h2>
        <p data-caption></p>
        <div class="sim-metrics"></div>
        <div data-chart></div>
        <p data-advice class="info"></p>
      </section>
    </div>
    <section class="cap-section"><h2>Comparar estratégias</h2><div class="stock-options"></div></section>
    <section class="cap-section"><h2>Plano de encomendas · ${esc(produto)} (${unit})</h2>
      <p>As entregas estão previstas para o primeiro dia de cada mês. As datas são sugestões. Não são enviadas encomendas aos fornecedores.</p>
      <div class="stock-table"></div>
    </section>
    <details class="stock-help"><summary>Como são calculadas as sugestões?</summary>
      <p>Usamos a quantidade aprovada de cada mês como procura e dividimo-la pelos dias do mês. A reserva cobre os dias de segurança. O ponto de encomenda soma a reserva à procura durante o prazo do fornecedor.</p>
      <p>Se o saldo previsto ficar abaixo da reserva, a sugestão cobre a procura dos meses escolhidos e a reserva do mês atual. O excesso é o saldo inicial acima desse objetivo. No gráfico, o stock sem reposição desce até zero. A procura por satisfazer aparece separadamente.</p>
      <p>A projeção abrange até 12 meses do plano. As datas de encomenda descontam dias de calendário. Confirma a disponibilidade do fornecedor, sobretudo se a data já passou.</p>
    </details>
  </section>`;
  return {html,mount(main){
    const root=main.querySelector('.stocks'), find=s=>root.querySelector(s);
    const form=find('form'), status=find('[data-state]'), error=find('[data-error]');
    const planSelect=find('[data-plan]'), productSelect=find('[data-product]');
    planSelect.value=plan.id;
    productSelect.value=key;
    let stored=policies.get(key),dirty=false;
    ctx.edits?.watch(()=>dirty);
    const chartState={hidden:new Set()};
    function switchTo(hash) {
      ctx.edits.change(hash,()=>{planSelect.value=plan.id; productSelect.value=key;});
    }
    planSelect.onchange=()=>switchTo('/stocks/'+planSelect.value);
    productSelect.onchange=()=>switchTo('/stocks/'+plan.id+'?produto='+productSelect.value);
    let page=0;
    const bulk=ctx.writer()?mountBulk(find('.stock-list'),async(ids,changes,description)=>{
      if(dirty && ids.includes(key)) throw new Error('Guarda ou repõe a simulação em curso antes de alterar as regras deste produto.');
      if(!confirm(`Guardar as regras de ${ids.length} produto(s)?\n${description}\nOs saldos e meses de referência mantêm-se. As sugestões no calendário e nos alertas serão atualizadas.`)) return;
      const versoes=Object.fromEntries(ids.map(k=>[k,policies.get(k).versao]));
      await ctx.api.send(path+'/regras',{versoes,...changes},'PUT');
      for(const k of ids) policies.set(k,{...policies.get(k),...changes,versao:Number(versoes[k])+1});
      if(ids.includes(key)) {stored=policies.get(key);reset();draft?.clear(stored.versao);}
      inventory();
      return 'Regras guardadas para '+ids.length+' produto(s).';
    }):null;
    function inventory() {
      find('.stock-list summary').textContent=`Stock por produto · ${policies.size} de ${products.size} com dados guardados`;
      const term=find('[data-find-stock]').value.toLowerCase().trim();
      const items=[...products].filter(([,lines])=>lines[0].produto.toLowerCase().includes(term));
      const start=page*10;
      find('[data-inventory]').innerHTML=items.length?`<table><thead><tr><th>Produto</th><th>Referência</th><th>Stock inicial</th><th>Próxima encomenda</th><th>Encomendar até</th><th></th></tr></thead>
        <tbody>${items.slice(start,start+10).map(([k,lines])=>{
          const policy=policies.get(k), item=lines[0];
          const order=policy && projectStock(lines,policy).find(m=>m.order);
          return `<tr><th>${policy&&bulk?pick(k,item.produto):''}${esc(item.produto)}</th><td>${policy?month(policy.inicio):'Por indicar'}</td>
            <td>${policy?q(policy.saldo)+' '+esc(item.unidade):''}</td><td>${order?q(order.order)+' '+esc(item.unidade):''}</td>
            <td>${order?date(order.due):''}</td><td><button class="btn small" data-stock-id="${esc(k)}" ${k===key?'disabled':''}>${k===key?'Em consulta':'Abrir'}</button></td></tr>`;
        }).join('')}</tbody></table>`:noProducts();
      bulk?.update(items.filter(([k])=>policies.has(k)).map(([k])=>k));
      find('.stock-list .pagination [role=status]').textContent=items.length?`${start+1} a ${Math.min(start+10,items.length)} de ${items.length}`:'';
      find('[data-prev-stock]').disabled=page===0;
      find('[data-next-stock]').disabled=start+10>=items.length;
    }
    find('[data-find-stock]').oninput=()=>{bulk?.reset();page=0;inventory();};
    bindProductReset(find('[data-inventory]'), find('[data-find-stock]'));
    find('[data-prev-stock]').onclick=()=>{page--;inventory();};
    find('[data-next-stock]').onclick=()=>{page++;inventory();};
    find('[data-inventory]').onclick=e=>{
      if(e.target.dataset.stockId) switchTo('/stocks/'+plan.id+'?produto='+e.target.dataset.stockId);
    };
    inventory();
    function values() {
      const fields=form.elements;
      return {inicio:fields.inicio.value,saldo:fields.saldo.valueAsNumber,prazo:fields.prazo.valueAsNumber,
        reserva:fields.reserva.valueAsNumber,cobertura:Number(fields.cobertura.value),produtoId:key,versao:stored?.versao||0};
    }
    function reset() {
      const data=stored||{...defaults,inicio:rows[0].periodo};
      for(const field of form.querySelectorAll('[name]')) field.value=data[field.name];
      dirty=false;
      draw();
    }
    function draw() {
      error.textContent='';
      find('[data-stock-edit]').textContent=dirty && ctx.writer()?'Alterações por guardar':'';
      status.textContent=dirty?(ctx.writer()?'Simulação por guardar':'Simulação local'):stored?'Guardado · versão '+stored.versao:'Exemplo · indica o stock inicial';
      if(!form.checkValidity()) {error.textContent='Corrige os valores para atualizar os resultados.';return;}
      const p=values(), months=projectStock(rows,p), first=months[0];
      const next=months.find(m=>m.order), risk=months.find(m=>m.shortage), high=months.find(m=>m.excess);
      find('[data-period]').textContent=produto+' · '+monthRange(first.period,months.at(-1).period);
      find('[data-caption]').textContent=`${dirty||!stored?'Simulação · ':''}Plano #${plan.id} · ${q(p.saldo)} ${unidade} no início · Prazo de ${p.prazo} dias · Reserva de ${p.reserva} dias · Reposição para ${p.cobertura===1?'1 mês':p.cobertura+' meses'}`;
      const metric=(name,value)=>`<div><small>${name}</small><strong>${value}</strong></div>`;
      find('.sim-metrics').innerHTML=metric('Reserva inicial',q(first.safety))+metric('Ponto de encomenda inicial',q(first.point))+
        metric('Próxima encomenda',next?q(next.order):'0')+metric('Encomendar até',next?date(next.due):'Sem pedido');
      const chart=find('[data-chart]');
      const same=months.every(m=>m.balance===m.safety);
      chart.innerHTML=lineChart(months.map(m=>m.period),[
        {name:same?'Reposição = segurança':'Com reposição',values:months.map(m=>m.balance)},
        {name:'Sem reposição',values:months.map(m=>Math.max(0,m.without))},
        ...(same?[]:[{name:'Segurança',values:months.map(m=>m.safety)}])
      ],'Stock no final do mês',{primary:0});
      mountMonthChart(chart,chartState);
      const advice=find('[data-advice]');
      advice.classList.toggle('warn',!!(risk||high));
      const last=months.at(-1);
      const overdue=next && next.due<new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Lisbon'});
      advice.textContent=[
        risk ? `Sem a entrega de ${month(risk.period)}, faltam ${q(risk.shortage)} ${unidade} nesse mês.` : 'Sem ruturas previstas com as entregas sugeridas.',
        last.without<0 && `Sem qualquer reposição, ficariam ${q(-last.without)} ${unidade} por satisfazer até ${month(last.period)}.`,
        high && `Excesso de ${q(high.excess)} ${unidade} em ${month(high.period)}.`,
        overdue && (last.period<new Date().toISOString().slice(0,7)?'Simulação histórica. As datas já passaram.':'O primeiro prazo já passou. Confirma se a entrega ainda é possível.')
      ].filter(Boolean).join(' ');
      find('.stock-options').innerHTML=[1,2,3].map(n=>{
        const sim=projectStock(rows,{...p,cobertura:n});
        const orders=sim.filter(m=>m.order);
        const mean=sim.reduce((sum,m)=>sum+m.balance,0)/sim.length;
        return `<button aria-pressed="${n===p.cobertura}" data-policy="${n}">
          <b>${n===1?'Mensal':'Cobrir '+n+' meses'}</b>
          <strong>${orders.length} ${orders.length===1?'encomenda':'encomendas'}</strong>
          <span>Stock médio final · ${q(mean)} ${unit}</span></button>`;
      }).join('');
      find('.cap-section .stock-table').innerHTML=`<table><thead><tr><th>Mês</th><th>Procura</th><th>Reserva</th><th>Ponto de encomenda</th><th>Encomendar até</th><th>Receber</th><th>Saldo final</th><th>Sem entrega</th></tr></thead>
        <tbody>${months.map(m=>`<tr><th>${month(m.period)}</th><td>${q(m.demand)}</td><td>${q(m.safety)}</td><td>${q(m.point)}</td>
          <td>${m.due?(stored&&!dirty?`<a href="#/calendario?dia=${m.due}">${date(m.due)}</a>`:date(m.due)):'Sem pedido'}</td>
          <td><b>${q(m.order)}</b></td><td>${q(m.balance)}</td><td>${m.shortage?'Risco de rutura':m.excess?'Excesso de '+q(m.excess):m.order?'Repor reserva':'Normal'}</td></tr>`).join('')}</tbody></table>`;
    }
    form.oninput=()=>{dirty=true;draw();};
    find('.stock-options').onclick=e=>{
      const button=e.target.closest('[data-policy]');
      if(!button) return;
      form.elements.cobertura.value=button.dataset.policy;
      draft?.change();
      dirty=true;
      draw();
      find('[data-policy][aria-pressed=true]').focus({preventScroll:true});
    };
    find('[data-restore]').onclick=()=>{reset();draft?.clear();};
    find('[data-print-stock]').onclick=()=>{ if(form.reportValidity()) window.print(); };
    form.onsubmit=async e=>{
      e.preventDefault();
      if(!ctx.writer()||root.inert) return;
      const p=values();
      if(!stored && !confirm('Confirmaste o stock inicial e os prazos? As sugestões vão aparecer no calendário e nos alertas da equipa.')) return;
      root.inert=true;
      try {
        const versao=await ctx.api.send(path,p,'PUT');
        stored={...p,versao};
        draft?.clear(versao);
        policies.set(key,stored);
        inventory();
        productSelect.selectedOptions[0].textContent=produto+' · '+unidade+' · Guardado';
        dirty=false;
        draw();
      } catch(err) { error.textContent=err.message; }
      finally {root.inert=false;}
    };
    reset();
    const draft=autoDraft(ctx,root,{
      scope:path+'/'+key,version:stored?.versao??0,anchor:find('.sim-source'),fields:'form [name]',
      read:()=>Object.fromEntries(new FormData(form)),
      valid:data=>[...form.querySelectorAll('select')].every(f=>[...f.options].some(o=>o.value===data[f.name])),
      apply:(data,edited)=>{
        for(const f of form.querySelectorAll('[name]')) f.value=data[f.name];
        dirty=edited;
        draw();
      }
    });
  }};
}
