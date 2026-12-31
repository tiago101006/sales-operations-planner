import {moveRows} from './move-rows.mjs';
import {esc,icon} from './ui.mjs';

const path='/preferencias/visao';
const titles={
  links:'Atalhos',cycle:'Ciclo mensal de S&OP',focus:'Em foco',executive:'Indicadores executivos',
  route:'Ciclo de planeamento',summary:'Resumo',plans:'Planos recentes',chart:'Da previsão ao plano',
  pending:'Revisões à espera de decisão',drafts:'Revisões em preparação',returned:'Revisões devolvidas',
  forecasts:'Previsões recentes',results:'Avaliações recentes',imports:'Últimas importações'
};
const indicators=['error','service','critical','products','above','below','income','hours','risk',
  'waiting','returned','approved','published','forecasts','scenarios','assessments','catalogue'];
const defaults=()=>({ordem:[],ocultos:[],indicadoresOcultos:[],atalhos:[]});
const unique=(values,allowed)=>[...new Set((Array.isArray(values)?values:[]).filter(key=>allowed.includes(key)))];
export function normaliseLayout(raw,available) {
  const keys=Object.keys(titles);
  return {
    ordem:unique(raw?.ordem,keys),ocultos:unique(raw?.ocultos,keys),
    indicadoresOcultos:unique(raw?.indicadoresOcultos,indicators),
    atalhos:unique(raw?.atalhos,available).slice(0,6)
  };
}
export async function loadOverview(api) {
  try {return await api.get(path);} catch {return null;}
}

function dashboard(root,routes) {
  const shortcuts=document.createElement('nav');
  shortcuts.className='overview-links';
  shortcuts.setAttribute('aria-label','Atalhos pessoais');
  const heading=root.querySelector('.page-heading');
  heading.after(shortcuts);
  const columns=root.querySelector('.overview-columns');
  const pair=[...columns.children];
  columns.replaceWith(...pair);
  const nodes=new Map();
  const classes={'cycle-strip':'cycle','planning-hero':'focus',executive:'executive','planning-route':'route',
    'work-summary':'summary','overview-imports':'imports','overview-links':'links'};
  for(const node of root.children) {
    const key=node.dataset.block || classes[[...node.classList].find(name=>Object.hasOwn(classes,name))];
    if(key) nodes.set(key,node);
  }
  const metrics=[...root.querySelectorAll('[data-indicator]')];
  const strategy=document.createElement('div');
  strategy.className='strategy';
  const main=document.createElement('div');
  main.className='strategy-main';
  const cycle=nodes.get('cycle'), executive=nodes.get('executive'), chart=nodes.get('chart');
  const sequence=[...nodes.keys()];
  if(cycle?.classList.contains('is-closed')) sequence.push(...sequence.splice(sequence.indexOf('cycle'),1));
  const order=prefs=>unique([...prefs.ordem,...sequence],sequence);
  const briefing=document.createElement('div');
  briefing.className='role-briefing';
  const visible=(prefs,key)=>!prefs.ocultos.includes(key) && (key!=='links'||prefs.atalhos.length);
  function paint(prefs) {
    shortcuts.innerHTML=prefs.atalhos.map(key=>{
      const [,label,symbol]=routes.get(key);
      return `<a href="#/${key}">${icon(symbol,16)}${esc(label)}</a>`;
    }).join('');
    for(const metric of metrics) metric.hidden=prefs.indicadoresOcultos.includes(metric.dataset.indicator);
    for(const group of root.querySelectorAll('.work-summary')){
      // Keep at least one value in a visible summary.
      if(!group.querySelector('[data-indicator]:not([hidden])')){
        const first=group.firstElementChild;
        first.hidden=false;
        prefs.indicadoresOcultos=prefs.indicadoresOcultos.filter(k=>k!==first.dataset.indicator);
      }
    }
    for(const grid of root.querySelectorAll('.exec-grid')) {
      const shown=[...grid.children].filter(el=>!el.hidden);
      grid.parentElement.hidden=!shown.length;
      grid.dataset.count=shown.length;
    }
    const sequence=order(prefs);
    if (!sequence.some(key=>visible(prefs,key))) prefs.ocultos=prefs.ocultos.filter(k=>k!==sequence.find(x=>x!=='links'));
    for(const [key,node] of nodes) node.hidden=!visible(prefs,key);
    const queue=root.querySelector('[data-action=pending-queue]');
    if(queue) queue.hidden=nodes.get('pending').hidden;
    // Keep two neighbouring panels side by side. Independent panels take the full width.
    const shown=sequence.filter(key=>visible(prefs,key)).map(key=>nodes.get(key));
    let after=heading;
    strategy.remove();
    briefing.remove();
    columns.remove();
    for(const node of pair) node.classList.remove('overview-wide');
    for(const node of nodes.values()) if(node.hidden)root.append(node);
    for(let i=0;i<shown.length;i++){
      let row=shown[i];
      // Only group adjacent blocks. A saved order or a hidden block takes precedence.
      if(row===cycle && chart && shown[i+1]===executive && shown[i+2]===chart){
        main.replaceChildren(executive,chart);
        strategy.replaceChildren(cycle,main);
        row=strategy;
        i+=2;
      } else if(root.classList.contains('role-dashboard') && row===nodes.get('focus') &&
                shown[i+1]?.matches('.work-summary,.planning-route')){
        briefing.replaceChildren(row,shown[++i]);
        row=briefing;
      } else if(pair.includes(row) && pair.includes(shown[i+1])){
        columns.replaceChildren(row,shown[++i]);
        columns.classList.toggle('overview-reversed',row===pair[1]);
        row=columns;
      } else if(pair.includes(row)){
        row.classList.add('overview-wide');
      }
      after.after(row);
      after=row;
    }
  }
  return {heading,order,metrics,visible,paint};
}

export function mountOverview(root,raw,api,allowed) {
  const routes=new Map(allowed.map(route=>[route[0],route]));
  for(const form of root.querySelectorAll('.role-dashboard .table-search')){
    const filters=document.createElement('details');
    filters.className='overview-filters';
    filters.open=form.dataset.filtered==='true';
    const summary=document.createElement('summary');
    summary.innerHTML=icon('tune',16)+(filters.open?'Filtros ativos':'Pesquisar e filtrar');
    form.before(filters);
    filters.append(summary,form);
  }
  const view=dashboard(root,routes);
  let prefs=normaliseLayout(raw,[...routes.keys()]);
  view.paint(prefs);
  const trigger=document.createElement('button');
  trigger.type='button';
  trigger.className='btn layout-trigger';
  trigger.setAttribute('aria-haspopup','dialog');
  trigger.innerHTML=icon('tune',17)+'Personalizar';
  view.heading.querySelector('.actions').prepend(trigger);
  trigger.onclick=async()=>{
    if(raw===null){
      trigger.disabled=true;
      raw=await loadOverview(api);
      trigger.disabled=false;
      if(!root.isConnected)return;
      if(raw===null){
        trigger.textContent='Tentar carregar preferências';
        return;
      }
      trigger.innerHTML=icon('tune',17)+'Personalizar';
      prefs=normaliseLayout(raw,[...routes.keys()]);
      view.paint(prefs);
    }
    edit();
  };

  function edit(){
    const panel=document.createElement('dialog');
    panel.className='layout-dialog';
    panel.setAttribute('aria-labelledby','layout-title');
    panel.innerHTML=`<div class="modal-head"><h2 id="layout-title">Personalizar a Visão geral</h2>
      <button class="close" aria-label="Fechar" data-done>×</button></div>
      <div class="layout-tabs" role="group" aria-label="Opções de personalização">
        <button data-tab="sections">Secções</button><button data-tab="metrics">Indicadores</button><button data-tab="links">Atalhos</button>
      </div>
      <p class="layout-help"></p>
      <div class="layout-list"></div>
      <div class="layout-bottom"><button class="btn link small" data-reset-layout>${icon('undo',16)}Repor predefinições</button>
      <span role="status"></span><button class="btn small" data-retry hidden>Tentar novamente</button>
      <button class="btn primary" data-done>Concluir</button></div>`;
    root.append(panel);
    const find=s=>panel.querySelector(s), list=find('.layout-list'), status=find('[role=status]');
    let tab='sections',saving=false,queued=false,failed=false;
    let saved=structuredClone(prefs),closing=false;
    const row=(id,label,checked,disabled=false,symbol='')=>`<label class="layout-choice">
      <input type="checkbox" data-choice="${id}" ${checked?'checked':''} ${disabled?'disabled':''}>
      ${symbol?icon(symbol,17):''}<span>${esc(label)}</span></label>`;
    function draw(){
      panel.querySelectorAll('[data-tab]').forEach(btn=>btn.setAttribute('aria-pressed',String(btn.dataset.tab===tab)));
      const order=view.order(prefs);
      const active=order.filter(key=>view.visible(prefs,key));
      const help=find('.layout-help');
      if(tab==='sections'){
        help.textContent='Arrasta as secções ou usa as setas. Desmarca as que queres ocultar.';
        list.innerHTML=order.map((key,i)=>{
          const label=titles[key], checked=!!view.visible(prefs,key);
          const empty=key==='links' && !prefs.atalhos.length;
          return `<div class="layout-row" data-row="${key}">
            <span class="layout-grip" aria-hidden="true">${icon('grip',19)}</span>
            ${row(key,label,checked,empty || (checked && active.length===1))}
            ${empty?'<button class="btn link small" data-configure>Escolher atalhos</button>':''}
            <button data-step="-1" aria-label="Subir ${label}" ${i===0?'disabled':''}>${icon('arrow',17)}</button>
            <button data-step="1" aria-label="Descer ${label}" ${i===order.length-1?'disabled':''}>${icon('arrow',17)}</button></div>`;
        }).join('');
      } else if(tab==='metrics'){
        help.textContent=view.metrics.length?'Escolhe os indicadores que queres acompanhar. A escolha mantém-se ao mudar de plano.':'Ainda não há indicadores disponíveis.';
        list.innerHTML=view.metrics.map(m=>{
          const summary=m.closest('.work-summary');
          const last=summary && !m.hidden && summary.querySelectorAll('[data-indicator]:not([hidden])').length===1;
          return row(m.dataset.indicator,m.querySelector('span').textContent.trim(),!m.hidden,last);
        }).join('');
      } else {
        help.textContent=`Escolhe até seis páginas, pela ordem em que as queres ver. Selecionadas · ${prefs.atalhos.length}/6`;
        list.innerHTML=[...routes.values()].map(([key,title,symbol])=>{
          const checked=prefs.atalhos.includes(key);
          return row(key,title,checked,!checked && prefs.atalhos.length>=6,symbol);
        }).join('');
      }
    }
    async function save(){
      queued=true;
      if(saving)return;
      saving=true;
      failed=false;
      find('[data-retry]').hidden=true;
      status.textContent='A guardar…';
      try {
        while(queued){
          queued=false;
          const snapshot=structuredClone(prefs);
          await api.send(path,snapshot,'PUT');
          saved=snapshot;
        }
        status.textContent='Guardado';
      } catch {
        failed=true;
        status.textContent='Não foi possível guardar.';
        find('[data-retry]').hidden=false;
      } finally {
        saving=false;
        if(closing && !failed)panel.close();
        closing=false;
      }
    }
    function update(focus){
      const offset=list.scrollTop;
      view.paint(prefs);
      draw();
      list.scrollTop=offset;
      if(focus){
        const el=list.querySelector(focus);
        (el?.disabled?el.closest('[data-row]')?.querySelector('[data-step]:enabled')||find('[data-tab][aria-pressed=true]'):el)?.focus({preventScroll:true});
      }
      save();
    }
    function move(key,target,step){
      const rows=[...list.children], old=new Map(rows.map(r=>[r.dataset.row,r.getBoundingClientRect().top]));
      const order=view.order(prefs);
      const to=order.indexOf(target);
      if(to<0)return;
      order.splice(order.indexOf(key),1);
      order.splice(to,0,key);
      prefs.ordem=order.concat(prefs.ordem.filter(k=>!order.includes(k)));
      update(`[data-row="${key}"] ${step?'[data-step="'+step+'"]':'input'}`);
      for(const row of list.children){
        const dy=old.get(row.dataset.row)-row.getBoundingClientRect().top;
        if(dy && !matchMedia('(prefers-reduced-motion: reduce)').matches)
          row.animate([{transform:'translateY('+dy+'px)'},{transform:'translateY(0)'}],{duration:190,easing:'ease-out'});
      }
      list.querySelector(`[data-row="${key}"]`).scrollIntoView({block:'nearest'});
    }
    moveRows(list,move);
    list.onchange=e=>{
      const key=e.target.dataset.choice;
      if(!key)return;
      const field=tab==='links'?'atalhos':tab==='metrics'?'indicadoresOcultos':'ocultos';
      prefs[field]=prefs[field].filter(k=>k!==key);
      if(e.target.checked===(field==='atalhos'))prefs[field].push(key);
      if(tab==='links' && e.target.checked)prefs.ocultos=prefs.ocultos.filter(k=>k!=='links');
      if(tab==='metrics' && e.target.checked){
        const metric=view.metrics.find(m=>m.dataset.indicator===key);
        const section=metric.closest('[data-block]')?.dataset.block || (metric.closest('.work-summary')?'summary':'executive');
        prefs.ocultos=prefs.ocultos.filter(k=>k!==section);
      }
      update(`[data-choice="${key}"]`);
    };
    function close(){
      if(saving){closing=true;return;}
      if(failed){
        if(!confirm('Fechar sem guardar as últimas alterações?'))return;
        prefs=saved;
        view.paint(prefs);
      }
      panel.close();
    }
    panel.oncancel=e=>{e.preventDefault();close();};
    panel.onclose=()=>{panel.remove();trigger.focus({preventScroll:true});};
    panel.onclick=e=>{
      const button=e.target.closest('button');
      if(!button)return;
      const d=button.dataset;
      if(d.tab || 'configure' in d){
        tab=d.tab||'links';
        draw();
        list.scrollTop=0;
        if(!d.tab)find('[data-tab="links"]').focus();
      } else if(d.step){
        const key=button.closest('[data-row]').dataset.row,order=view.order(prefs);
        move(key,order[order.indexOf(key)+Number(d.step)],d.step);
      } else if('resetLayout' in d){
        prefs=defaults();
        update();
      } else if('retry' in d)save();
      else if('done' in d)close();
    };
    draw();
    panel.showModal();
  }
}
