import { autoDraft, hasDraft } from './drafts.mjs';
import { workingPlan, planLabel } from './planning-context.mjs';
import {bulkBar,bulkNumber,mountBulk,pick} from "./bulk.mjs";
import { esc, empty, quantity, month, monthRange, summaryNumber as num, date, noPlan, noProducts, bindProductReset, nextLink } from './ui.mjs';
import { lineChart, mountMonthChart } from './monthly-chart.mjs';

const options = (values, selected) => values.map(([key,label]) =>
  `<option value="${esc(key)}" ${String(key)===String(selected)?'selected':''}>${esc(label)}</option>`).join('');
const hours = n => num(n) + ' h';
const pct = n => n == null ? 'Sem capacidade' : num(n)+'%';
const periodsOf = rows => [...new Set(rows.map(r=>r.periodo))].sort();
const number = (label, value, attrs, min=0) =>
  `<input aria-label="${esc(label)}" type="number" required min="${min}" max="1000000" step="0.0001" value="${value}" ${attrs}>`;

// Convert the plan and the time standards to fixed-point quantities before comparing loads.
const scaled = n => BigInt(Math.round(Number(n)*10000));
const scale = 60n * 10000n * 10000n;
function loads(rows, setup) {
  const periods = periodsOf(rows);
  const centers = setup.centros.map(c => ({
    name:c.nome, months:new Map(periods.map(m=>[m,{period:m,available:c.horas[m],load:0n,products:[]}]))
  }));
  for (const row of rows) {
    const rate=setup.produtos[row.produtoId];
    const m=centers[rate.centro].months.get(row.periodo);
    const [whole, fraction=''] = String(row.quantidade).split('.');
    const load=BigInt(whole+fraction.padEnd(4,'0')) * scaled(rate.minutos);
    m.load+=load;
    m.products.push({...row,required:Number(load)/Number(scale)});
  }
  return centers;
}

const spare = (available,load) => scaled(available)*600000n-load;

// Aggregate deficits before rounding the monthly supplement to cents.
export function overtimeCosts(rows, setup, hourlyCents) {
  const deficits = new Map();
  for (const center of loads(rows,setup)) {
    for (const {period,available,load} of center.months.values()) {
      const balance = spare(available,load);
      deficits.set(period,(deficits.get(period) ?? 0n) + (balance < 0n ? -balance : 0n));
    }
  }
  return Array.from(deficits, ([period, deficit]) =>
    ({period, cents:Number((deficit*BigInt(hourlyCents)+scale/2n)/scale)}));
}

export function capacity(rows, setup) {
  return loads(rows,setup).map(c=>{
    const months=[...c.months.values()].map(({period,available,load,products})=>{
      const required=Number(load)/Number(scale);
      const balance=Number(spare(available,load))/Number(scale);
      return {period,available,required,balance,usage:available ? 100*required/available : load ? null : 0,
        products:products.sort((a,b)=>b.required-a.required)};
    });
    const sum=fn=>months.reduce((total,m)=>total+fn(m),0);
    return {name:c.name,months,required:sum(m=>m.required),available:sum(m=>m.available),
      shortage:sum(m=>Math.max(0,-m.balance)),over:months.filter(m=>m.balance<0)};
  });
}

function center(periods, nome, value=160) {
  return {nome,horas:Object.fromEntries(periods.map(m=>[m,value]))};
}
export function example(rows) {
  return {centros:[center(periodsOf(rows),'Produção')],
    produtos:Object.fromEntries(rows.map(r=>[r.produtoId,{centro:0,minutos:1}]))};
}

export function workload(rows,setup) {
  const centers=capacity(rows,setup);
  return periodsOf(rows).map((period,i)=>{
    const total={period,available:0,required:0,shortage:0};
    for(const c of centers) {
      const m=c.months[i];
      total.available+=m.available;
      total.required+=m.required;
      total.shortage+=Math.max(0,-m.balance);
    }
    return total;
  });
}

function comparison(rows,current,name,other) {
  const a=workload(rows,current), b=workload(rows,other.configuracao);
  const sum=(list,key)=>list.reduce((s,m)=>s+m[key],0);
  const pair=(label,x,y)=>`<tr><th scope="row">${esc(label)}</th><td>${x}</td><td>${y}</td></tr>`;
  const count=list=>list.filter(m=>m.shortage>0).length;
  return `<table><thead><tr><th>Indicador</th><th>${esc(name)} (em edição)</th>
    <th>${esc(other.nome)} · v${other.versao}</th></tr></thead><tbody>
    ${pair('Horas úteis',hours(sum(a,'available')),hours(sum(b,'available')))}
    ${pair('Horas necessárias',hours(sum(a,'required')),hours(sum(b,'required')))}
    ${pair('Horas em falta',hours(sum(a,'shortage')),hours(sum(b,'shortage')))}
    ${pair('Meses em sobrecarga',count(a),count(b))}
    </tbody></table>
    <details><summary>Horas em falta por mês</summary><table><thead><tr><th>Mês</th><th>Em edição</th><th>Referência</th></tr></thead>
    <tbody>${a.map((m,i)=>pair(month(m.period),hours(m.shortage),hours(b[i].shortage))).join('')}</tbody></table></details>`;
}

export async function capacityView(ctx,id,heading) {
  const plans=await ctx.api.all('/planos');
  const plan = await workingPlan(ctx, plans, id);
  const title=heading('', 'Capacidade produtiva','',plan ? `<a class="btn" href="#/plano/${plan.id}">Ver plano</a>` : '');
  if (!plans.length) return title + noPlan(ctx,'As quantidades aprovadas permitem calcular as horas de produção necessárias.');
  if (!plan) return title + empty('Plano não encontrado','Escolhe outro plano publicado.',nextLink('capacidade','Escolher plano'),'plan');
  const path='/capacidade/'+plan.id;
  const [rows,snapshot,list]=await Promise.all([ctx.api.all('/planos/'+plan.id+'/linhas'),ctx.api.get(path),ctx.api.get(path+"?lista=true")]);
  if (!rows.length) return title+empty('O plano não tem quantidades.');
  const periods=periodsOf(rows);
  const products=[...new Map(rows.map(r=>[r.produtoId,r])).values()];
  const html=title+`<section class="capacity">
    <div class="sim-source"><label>Plano<select data-plan>${options(plans.map(p=>[p.id,planLabel(p)]),plan.id)}</select></label>
    <span>${monthRange(periods[0],periods.at(-1))} · ${products.length} ${products.length===1?'produto':'produtos'}</span>
    </div>
    <div class="cap-library">
      <label>Simulações guardadas<select data-saved></select></label>
      <label>Nome da simulação<input data-title maxlength="100" required ${ctx.writer()?'':'readonly'}></label>
      ${ctx.writer()?'<button class="btn" data-new>Nova simulação</button><button class="btn" data-copy>Duplicar</button>':''}
    </div>
    <div class="cap-tools">
      <details data-history><summary>Histórico de versões</summary><div data-versions></div></details>
      <details data-compare><summary>Comparar capacidades</summary>
        <label>Comparar com<select data-reference></select></label><div data-comparison></div>
      </details>
    </div>
    <div class="cap-actions"><button class="btn link" data-reset>Repor valores</button>
    ${ctx.writer()?'<button class="btn primary" data-save>Guardar capacidade</button>':''}</div>
    <p class="cap-state" role="status"></p><p class="info error" role="alert" hidden></p>
    <div class="cap-layout">
      <aside class="sim-controls">
        <h2>Centro de trabalho</h2>
        <label>Centro a analisar<select data-center></select></label>
        <label>Nome<input maxlength="80" required data-name></label>
        <div class="actions"><button class="btn small" data-add>Adicionar centro</button><button class="btn small" data-remove>Remover</button></div>
        <label>Horas úteis por mês${number('Horas úteis por mês',160,'data-hours')}</label>
        <button class="btn small" data-apply>Aplicar a todos os meses</button>
        <p>Desconta as paragens previstas. Podes ajustar cada mês na tabela.</p>
        <button class="btn" data-edit>Tempos por produto</button>
      </aside>
      <section class="cap-result">
        <h2>Carga de trabalho</h2>
        <div class="sim-metrics"></div>
        <div class="cap-chart"></div>
        <div class="cap-advice"></div>
      </section>
    </div>
    <section class="cap-section" data-month-editor><h2>Disponibilidade mensal</h2>
    <p>As quantidades aprovadas são produzidas no próprio mês, sem descontar stock. Abre um mês para ver a carga por produto.</p>
    ${bulkBar(bulkNumber('hours','Horas úteis',1000000,0.0001),'Aplicar aos meses','Selecionar todos os meses')}
    <div class="cap-cols cap-head"><span>Mês</span><span>Horas úteis</span><span>Necessárias</span><span>Ocupação</span><span>Saldo</span></div>
    <div data-months-list></div></section>
    <section class="cap-section"><h2>Capacidade por centro</h2><p data-overall hidden></p><div data-totals></div></section>
    <section class="cap-section" data-editor><h2>Tempos por produto</h2>
      <p>Indica quantos minutos são necessários por unidade de medida do produto. Cada produto usa um centro.</p>
      <div class="cap-filters">
        <label>Pesquisar produto<input type="search" data-search placeholder="Código do produto"></label>
        <label>Centro de trabalho<select data-filter-center></select></label>
        <label>Por página<select data-size><option>10</option><option>25</option><option>50</option></select></label>
      </div>
      <div class="cap-selection">
        <label><input type="checkbox" data-mark-page> Selecionar página</label>
        <button class="btn small link" data-mark-all></button>
        <button class="btn small link" data-unmark hidden>Limpar seleção</button>
      </div>
      <div class="cap-bulk" hidden>
        <b data-selected aria-live="polite"></b>
        <label>Centro<select data-bulk-center></select></label>
        <label>Minutos por unidade de medida<input type="number" min="0.0001" step="0.0001" max="1000000" placeholder="Manter tempos" data-bulk-rate></label>
        <button class="btn primary" data-apply-selection>Aplicar à seleção</button>
      </div>
      <div data-products></div>
      <div class="pagination"><span data-count role="status"></span>
        <div><button class="btn" data-prev>Anterior</button><button class="btn" data-next>Seguinte</button></div>
      </div>
    </section>
  </section>`;
  return {html,mount(main){mountCapacity(main.querySelector('.capacity'),ctx,plan,path,rows,products,periods,snapshot,list);}};
}

function mountCapacity(root,ctx,plan,path,rows,products,periods,snapshot,list) {
  const find=s=>root.querySelector(s);
  let setup, index=0, dirty=false, busy=false, local;
  ctx.edits?.watch(()=>dirty || find('[data-name]').value !== current().nome ||
    !!root.querySelector('[data-pending]'));
  root.addEventListener('input',e=>{
    if(e.target.matches('[data-period],[data-rate]')) e.target.toggleAttribute('data-pending',e.target.value!==e.target.defaultValue);
  });
  const state=find('[role=status]'), error=find('[role=alert]');
  const view={hidden:new Set()};
  const title=find('[data-title]'), saved=find('[data-saved]'), reference=find('[data-reference]');
  let other=null;
  const label=item=>item.nome+' · v'+item.versao+' · '+item.autor+' · '+date(item.atualizadoEm);
  function library() {
    const choices=list.map(s=>[s.id,label(s)]);
    saved.innerHTML=options(snapshot.id ? choices : [['','Por guardar'],...choices],snapshot.id||'');
    saved.disabled=!list.length;
    find('[data-history]').hidden=!snapshot.id;
    find('[data-history]').open=false;
    find('[data-versions]').replaceChildren();
    find('[data-compare]').hidden=!list.length;
    find('[data-compare]').open=false;
    reference.innerHTML=options([['','Escolhe uma simulação'],...choices],'');
    other=null;
    find('[data-comparison]').replaceChildren();
  }
  async function request(task) {
    if(busy) return;
    busy=true;
    root.inert=true;
    warn();
    try { await task(); }
    catch(e) { saved.value=snapshot.id||''; warn(e.message); }
    finally { root.inert=false; busy=false; message(); }
  }
  const discard=()=>!dirty || confirm('Continuar sem guardar as alterações atuais?');
  saved.onchange=()=>{
    if(!discard()) { saved.value=snapshot.id||''; return; }
    request(async()=>{
      const next=await ctx.api.get(path+'?simulacao='+saved.value);
      local?.close();
      snapshot=next;
      reset();
      watchDraft();
    });
  };
  function compare() {
    find('[data-comparison]').innerHTML=other ? comparison(rows,setup,title.value,other) : '';
  }
  reference.onchange=()=>request(async()=>{
    other=null;
    compare();
    reference.querySelector('[data-past]')?.remove();
    if(reference.value) other=await ctx.api.get(path+'?simulacao='+reference.value);
    compare();
  });
  find('[data-history]').ontoggle=async e=>{
    if(!e.target.open || !snapshot.id) return;
    const id=snapshot.id;
    const panel=find('[data-versions]');
    panel.textContent='A carregar…';
    try {
      const versions=await ctx.api.get(path+'?simulacao='+id+'&lista=true');
      if(id!==snapshot.id) return;
      panel.innerHTML=versions.map(v=>`<div class="cap-version"><span>${esc(label(v))}</span>
        <button class="btn small" data-vers="${v.versao}">Comparar</button>
        ${v.versao<snapshot.versao?'<button class="btn small" data-load="'+v.versao+'">Carregar versão</button>':''}</div>`).join('');
    } catch(err) { panel.textContent=err.message; }
  };
  find('[data-versions]').onclick=e=>{
    const {vers,load}=e.target.dataset;
    if(!(vers||load) || (load&&!discard())) return;
    request(async()=>{
      const v=await ctx.api.get(path+'?simulacao='+snapshot.id+'&versao='+(vers||load));
      if(load) {
        setup=v.configuracao;
        resetEditor();
        title.value=snapshot.nome;
        dirty=true;
        changeCenter(0);
        local?.change();
        find('[data-history]').open=false;
      } else {
        other=v;
        reference.querySelector('[data-past]')?.remove();
        const option=new Option(label(v),'past',false,true);
        option.dataset.past='';
        reference.add(option);
        reference.value='past';
        find('[data-compare]').open=true;
        compare();
      }
    });
  };
  title.oninput=()=>{ dirty=true; message(); compare(); };
  if(ctx.writer()) {
    function create(copy) {
      if(copy ? !validate() : !discard()) return;
      const name=copy ? 'Cópia de '+title.value : 'Nova simulação';
      local?.close();
      const copied=copy ? structuredClone(setup) : null;
      snapshot={id:0,nome:'Nova simulação',versao:0};
      reset();
      watchDraft();
      if(copied) {
        title.value=name.slice(0,100);
        setup=copied;
        controls();
      }
      dirty=true;
      message();
      local?.change();
      title.select();
    }
    find('[data-new]').onclick=()=>create(false);
    find('[data-copy]').onclick=()=>create(true);
  }
  function message() {
    const base=snapshot.configuracao ? 'Versão '+snapshot.versao+' · '+snapshot.autor+' · '+date(snapshot.atualizadoEm)+'.' :
      dirty ? 'Confirma os tempos de produção e a disponibilidade dos centros.' :
      'Simulação com valores de exemplo. Substitui as 160 horas mensais e o minuto por unidade pelos tempos reais.';
    state.textContent=(dirty && ctx.writer()?'Alterações por guardar. ':'')+base+(ctx.writer()?'':' Apenas podes simular alterações.');
    if (find('[data-save]')) find('[data-save]').disabled=busy || (!dirty && !!snapshot.configuracao);
  }
  function warn(text='') { error.hidden=!text; error.textContent=text; }
  const current=()=>setup.centros[index];
  const choices=()=>setup.centros.map((c,i)=>[i,c.nome]);
  const selected=new Set();
  const search=find('[data-search]'), filter=find('[data-filter-center]'), size=find('[data-size]');
  const check=find('[data-mark-page]'), all=find('[data-mark-all]');
  const bulkCenter=find('[data-bulk-center]'), bulkRate=find('[data-bulk-rate]');
  let page=1, matches=[], visible=[];
  function clearSelection() {
    selected.clear();
    bulkCenter.value='';
    bulkRate.value='';
  }
  function resetEditor() {
    clearSelection();
    page=1;
    search.value='';
    filter.value='';
  }
  function bulkState() {
    find('[data-apply-selection]').disabled=!bulkRate.value && !bulkCenter.value;
  }
  bulkCenter.onchange=bulkRate.oninput=bulkState;
  function selection() {
    bulkState();
    const marked=visible.filter(p=>selected.has(String(p.produtoId))).length;
    check.disabled=!visible.length;
    check.checked=marked>0 && marked===visible.length;
    check.indeterminate=marked>0 && marked<visible.length;
    all.hidden=matches.length<=visible.length || selected.size===matches.length;
    all.textContent='Selecionar os '+matches.length+' resultados';
    find('[data-unmark]').hidden=find('.cap-bulk').hidden=!selected.size;
    find('[data-selected]').textContent=selected.size===1?'1 selecionado':selected.size+' selecionados';
    if(!selected.size) clearSelection();
    root.querySelectorAll('[data-mark]').forEach(box=>box.checked=selected.has(box.dataset.mark));
  }
  function editProducts() {
    filter.innerHTML=options([['','Todos os centros'],...choices()],filter.value);
    bulkCenter.innerHTML=options([['','Manter centros'],...choices()],bulkCenter.value);
    const query=search.value.trim().toLowerCase();
    matches=products.filter(p=>p.produto.toLowerCase().includes(query) &&
      (filter.value==='' || setup.produtos[p.produtoId].centro===Number(filter.value)));
    const limit=Number(size.value), pages=Math.max(1,Math.ceil(matches.length/limit));
    page=Math.max(1,Math.min(page,pages));
    const start=(page-1)*limit;
    visible=matches.slice(start,start+limit);
    find('[data-count]').textContent=matches.length ?
      `${start+1} a ${start+visible.length} de ${matches.length} ${matches.length===1?'produto':'produtos'} · Página ${page} de ${pages}` : '0 produtos';
    find('[data-prev]').disabled=page===1;
    find('[data-next]').disabled=page===pages;
    find('[data-products]').innerHTML=visible.map(p=>{
      const rate=setup.produtos[p.produtoId];
      return `<div class="cap-product" data-product="${p.produtoId}"><label class="cap-mark"><input type="checkbox" data-mark="${p.produtoId}"><b>${esc(p.produto)}</b></label>
        <label>Centro<select data-assignment>${options(choices(),rate.centro)}</select></label>
        <label>Minutos por ${esc(p.unidade)}${number('Minutos por '+p.unidade+' de '+p.produto,rate.minutos,'data-rate',0.0001)}</label></div>`;
    }).join('') || noProducts();
    selection();
  }
  function changePage(next) {
    page=next;
    editProducts();
    find('[data-editor]').scrollIntoView({block:'start'});
  }
  find('[data-prev]').onclick=()=>changePage(page-1);
  find('[data-next]').onclick=()=>changePage(page+1);
  size.onchange=()=>changePage(1);
  search.oninput=filter.onchange=()=>{ clearSelection(); page=1; editProducts(); };
  bindProductReset(find('[data-products]'), search, () => { filter.value=''; });
  check.onchange=()=>{
    for(const p of visible) check.checked ? selected.add(String(p.produtoId)) : selected.delete(String(p.produtoId));
    selection();
  };
  all.onclick=()=>{ matches.forEach(p=>selected.add(String(p.produtoId))); selection(); };
  find('[data-unmark]').onclick=()=>{ clearSelection(); selection(); };
  find('[data-products]').addEventListener('change',({target})=>{
    if(!target.matches('[data-mark]')) return;
    if(target.checked) selected.add(target.dataset.mark);
    else selected.delete(target.dataset.mark);
    selection();
  });
  find('[data-apply-selection]').onclick=()=>{
    if(!selected.size || !bulkRate.reportValidity()) return;
    const center=bulkCenter.value;
    if(center==='' && !bulkRate.value) { bulkCenter.focus(); return; }
    const units=new Set(matches.filter(p=>selected.has(String(p.produtoId))).map(p=>p.unidade));
    const changes=[];
    if(center!=='') changes.push('Centro: '+setup.centros[center].nome);
    if(bulkRate.value) changes.push('Minutos por unidade de medida ('+[...units].join(', ')+'): '+num(bulkRate.valueAsNumber));
    if(!confirm('Aplicar alterações à seleção ('+selected.size+')?\n'+changes.join('\n'))) return;
    for(const id of selected) {
      const rate=setup.produtos[id];
      if(center!=='') rate.centro=Number(center);
      if(bulkRate.value) rate.minutos=bulkRate.valueAsNumber;
    }
    clearSelection();
    editProducts();
    changed();
  };
  const monthBulk=mountBulk(find('[data-month-editor]'),(months,values,description)=>{
    if(!confirm(`Alterar ${months.length} mês(es) em ${current().nome}?\n${description}`)) return;
    for(const m of months) current().horas[m]=values.hours;
    dirty=true;
    local?.change();
    controls();
    return 'Disponibilidade atualizada na simulação.';
  });
  function controls() {
    find('[data-center]').innerHTML=options(choices(),index);
    find('[data-name]').value=current().nome;
    find('[data-remove]').disabled=setup.centros.length===1;
    const values=Object.values(current().horas);
    find('[data-hours]').value=values.every(v=>v===values[0])?values[0]:'';
    find('[data-months-list]').innerHTML=periods.map((m,i)=>`<div class="cap-month">
      <div class="cap-cols"><div class="bulk-id">${pick(m,month(m))}<button class="btn small link" data-open="${i}" aria-expanded="false">${esc(month(m))}</button></div>
      ${number('Horas úteis em '+month(m),current().horas[m],`data-period="${m}"`)}<span></span><span></span><strong></strong></div>
      <div class="cap-breakdown" hidden></div></div>`).join('');
    monthBulk.reset();
    editProducts();
    draw();
  }
  function breakdown(el,m) {
    el.innerHTML=m.products.map(p=>`<div><b>${esc(p.produto)}</b><span>${quantity(p.quantidade)} ${esc(p.unidade)}</span><span>${hours(p.required)}</span></div>`).join('') || '<p>Sem produtos neste centro.</p>';
  }
  function draw() {
    const centers=capacity(rows,setup);
    const c=centers[index];
    find('.cap-result h2').textContent='Carga de trabalho · '+c.name;
    const overall=find('[data-overall]');
    overall.hidden=centers.length<2;
    const count=new Set(centers.flatMap(item=>item.over.map(m=>m.period))).size;
    overall.textContent=count ? 'Meses com sobrecarga em pelo menos um centro: '+count+' de '+periods.length+
      '. Total em falta: '+hours(centers.reduce((sum,item)=>sum+item.shortage,0))+'.' :
      'Todos os centros têm capacidade suficiente para cumprir o plano.';
    const metric=(title,text,style='')=>`<div class="${style}"><small>${title}</small><strong>${text}</strong></div>`;
    find('.sim-metrics').innerHTML=metric('Horas úteis',hours(c.available))+metric('Necessárias',hours(c.required))+
      metric('Em falta',hours(c.shortage),c.shortage?'sim-bad':'sim-good')+metric('Meses em sobrecarga',c.over.length+' / '+periods.length);
    const plot=find('.cap-chart');
    plot.innerHTML=lineChart(periods,[
      {name:'Disponíveis (h)',values:c.months.map(m=>m.available)},
      {name:'Necessárias (h)',values:c.months.map(m=>Number(m.required.toFixed(4)))}
    ],'Horas de produção');
    mountMonthChart(plot,view);
    const peak=c.over.reduce((worst,m)=>!worst || m.balance<worst.balance ? m : worst,null);
    const advice=peak ? `A maior falta de capacidade ocorre em ${month(peak.period)}. Reforça este centro em ${hours(-peak.balance)} ou revê as quantidades de ${esc(peak.products[0].produto)}, que exige ${hours(peak.products[0].required)}.` :
      c.required ? 'Este centro tem capacidade para cumprir o plano em todos os meses.' : 'Não há produção prevista para este centro.';
    find('.cap-advice').innerHTML=`<p class="info ${peak?'warn':''}">${advice}</p>`;
    root.querySelectorAll('.cap-month').forEach((el,i)=>{
      const m=c.months[i], cells=el.firstElementChild.children;
      cells[2].textContent=hours(m.required);
      cells[3].textContent=pct(m.usage);
      cells[4].textContent=(m.balance>0?'+':'')+hours(m.balance);
      el.classList.toggle('cap-over',m.balance<0);
      if(!el.lastElementChild.hidden) breakdown(el.lastElementChild,m);
    });
    find('[data-totals]').innerHTML=centers.map((item,i)=>`<button data-select="${i}" class="cap-total">
      <b>${esc(item.name)}</b><span>${hours(item.required)} de ${hours(item.available)}</span>
      <strong class="${item.shortage?'cap-over':''}">${item.shortage?hours(item.shortage)+' em falta':'Sem défice'}</strong></button>`).join('');
    compare();
    message();
  }
  function reset() {
    title.value=snapshot.nome;
    resetEditor();
    library();
    setup=structuredClone(snapshot.configuracao || example(rows));
    index=0;
    dirty=false;
    warn();
    controls();
  }
  function changeCenter(next) {
    index=next;
    view.hidden.clear();
    controls();
  }
  function changed() {
    local?.change();
    dirty=true;
    warn();
    draw();
  }
  function validate() {
    const invalid=find('input:invalid:not([data-hours],[data-bulk-rate],[data-patch])');
    if(invalid) { invalid.reportValidity(); return false; }
    const names=setup.centros.map(c=>c.nome.trim().toLowerCase());
    if(names.includes('') || new Set(names).size!==names.length) {
      warn('Escolhe nomes distintos para os centros de trabalho.');
      return false;
    }
    return true;
  }
  find('[data-plan]').onchange=e=>{
    ctx.edits.change('/capacidade/'+e.target.value,()=>{e.target.value=plan.id;});
  };
  find('[data-center]').onchange=e=>changeCenter(Number(e.target.value));
  find('[data-name]').onchange=e=>{
    current().nome=e.target.value.trim();
    find('[data-center]').innerHTML=options(choices(),index);
    editProducts();
    changed();
  };
  find('[data-apply]').onclick=()=>{
    const field=find('[data-hours]');
    if(!field.reportValidity()) return;
    for(const period of periods) current().horas[period]=field.valueAsNumber;
    dirty=true;
    local?.change();
    controls();
  };
  find('[data-add]').onclick=()=>{
    if(!validate()) return;
    let n=setup.centros.length+1;
    while(setup.centros.some(c=>c.nome==='Centro '+n)) n++;
    setup.centros.push(center(periods,'Centro '+n,0));
    dirty=true;
    local?.change();
    changeCenter(setup.centros.length-1);
    find('[data-name]').select();
  };
  find('[data-remove]').onclick=()=>{
    if(Object.values(setup.produtos).some(p=>p.centro===index)) {
      warn('Antes de remover este centro, transfere os produtos para outro em Tempos por produto.');
      return;
    }
    resetEditor();
    setup.centros.splice(index,1);
    for(const p of Object.values(setup.produtos)) if(p.centro>index) p.centro--;
    dirty=true;
    local?.change();
    warn();
    changeCenter(0);
  };

  find('[data-edit]').onclick=()=>find('[data-search]').focus();
  find('[data-reset]').onclick=()=>{if(!dirty || confirm('Descartar as alterações e repor os valores iniciais?')) {reset();local?.clear();}};
  root.addEventListener('change',e=>{
    const f=e.target;
    f.removeAttribute('data-pending');
    if(f.matches('[data-period],[data-rate]') && !f.checkValidity()) {
      f.reportValidity();
      f.value=f.dataset.period ? current().horas[f.dataset.period] : setup.produtos[f.closest('[data-product]').dataset.product].minutos;
      return;
    }
    if(f.dataset.period) {
      current().horas[f.dataset.period]=f.valueAsNumber;
      find('[data-hours]').value='';
    } else if(f.matches('[data-rate],[data-assignment]')) {
      const rate=setup.produtos[f.closest('[data-product]').dataset.product];
      if(f.matches('[data-rate]')) rate.minutos=f.valueAsNumber;
      else {
        rate.centro=Number(f.value);
        if(filter.value!=='') {
          selected.delete(f.closest('[data-product]').dataset.product);
          editProducts();
        }
      }
    } else return;
    changed();
  });
  root.addEventListener('click',e=>{
    const open=e.target.closest('[data-open]');
    if(open) {
      const el=open.closest('.cap-month').lastElementChild;
      el.hidden=!el.hidden;
      open.setAttribute('aria-expanded',String(!el.hidden));
      if(!el.hidden) breakdown(el,capacity(rows,setup)[index].months[Number(open.dataset.open)]);
    }
    const target=e.target.closest('[data-select]');
    if(target) {
      changeCenter(Number(target.dataset.select));
      find('[data-center]').focus();
    }
  });
  if(ctx.writer()) find('[data-save]').onclick=async()=>{
    if(busy || !validate()) return;
    if(!snapshot.configuracao && !confirm('Confirmaste os tempos por produto e as horas disponíveis? Estes valores vão ficar visíveis para a equipa.')) return;
    busy=true;
    warn();
    message();
    root.inert=true;
    try {
      snapshot=await ctx.api.send(path,{id:snapshot.id||null,nome:title.value.trim(),versao:snapshot.versao,configuracao:setup},'PUT');
      title.value=snapshot.nome;
      list=[snapshot,...list.filter(item=>item.id!==snapshot.id)];
      library();
      dirty=false;
      local?.clear();
      local?.close();
      watchDraft();
    } catch (e) { warn(e.message); }
    finally { root.inert=false; busy=false; message(); }
  };
  function watchDraft(){
    local=autoDraft(ctx,root,{
      scope:path+'/'+(snapshot.id||'nova'),version:snapshot.versao,anchor:find('.sim-source'),
      fields:'[data-title],[data-rate],[data-name],[data-period],[data-assignment]',
      read:()=>{
        const copy=structuredClone(setup);
        copy.centros[index].nome=find('[data-name]').value;
        for(const f of root.querySelectorAll('[data-pending]')){
          if(f.dataset.period) copy.centros[index].horas[f.dataset.period]=f.valueAsNumber;
          if(f.matches('[data-rate]')) copy.produtos[f.closest('[data-product]').dataset.product].minutos=f.valueAsNumber;
        }
        return {name:title.value,setup:copy};
      },
      valid:({name,setup:s})=>{
        const amount=n=>Number.isFinite(n) && n>=0 && n<=1e6;
        return typeof name==='string' && Array.isArray(s?.centros) && s.centros.length
          && s.centros.every(c=>typeof c.nome==='string' && periods.every(m=>amount(c.horas?.[m])))
          && products.every(p=>{
            const r=s.produtos?.[p.produtoId];
            return r && Number.isInteger(r.centro) && s.centros[r.centro] && amount(r.minutos) && r.minutos>0;
          });
      },
      apply:(data,edited)=>{
        title.value=data.name;
        setup=data.setup;
        dirty=edited;
        resetEditor();
        warn();
        changeCenter(0);
      }
    });
  }
  if(snapshot.id && !hasDraft(ctx,path+'/'+snapshot.id) && hasDraft(ctx,path+'/nova')){
    snapshot={id:0,nome:'Nova simulação',versao:0};
  }
  reset();
  watchDraft();
}
