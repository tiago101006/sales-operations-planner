import {esc,icon} from './ui.mjs';
import {layouts,ordersByTable} from './table-controls.mjs';
import {moveRows} from './move-rows.mjs';

const path='/preferencias/tabelas';
const sizes=['10','25','50','100'];
const defaults=tabela=>({tabela,tamanho:'10',ordem:'',ocultas:[],colunas:[],filtros:[]});
const validOrder=(key,value)=>value && ordersByTable[key]?.includes(value.replace(/^-/,'')) ? value : '';
export function columnsFor(key,labels,prefs) {
  const fixed=new Set([layouts[key]?.[0]??0]);
  if(['lotRows','forecastLines','planLines'].includes(key))fixed.add(1);
  labels.forEach((label,i)=>{
    if(!label || label==='Ações' || label==='Comparar')fixed.add(i);
  });
  const all=labels.map((_,i)=>i), adjustable=all.filter(i=>!fixed.has(i));
  // Operational and historical imports share filters, but have different columns.
  const offset=key==='lotRows' && labels.length===7 ? 10 : 0;
  const order=[...new Set([...prefs.colunas.map(i=>i-offset),...adjustable])].filter(i=>adjustable.includes(i));
  const hidden=order.filter(i=>prefs.ocultas.includes(i+offset));
  let index=0;
  return {order,hidden,offset,sequence:all.map(i=>fixed.has(i)?i:order[index++])};
}

export async function loadTables(state,api,notify){
  if(state.tableSettings)return;
  const user=state.user;
  state.loadingTables??=api.get(path);
  try{
    const settings=await state.loadingTables;
    if(state.user!==user || state.tableSettings)return;
    state.tableSettings=settings;
    state.orders={};
    for(const [key,value] of Object.entries(settings)){
      state.orders[key]=validOrder(key,value.ordem);
    }
  }catch{
    if(state.user===user){
      delete state.loadingTables;
      notify('Não foi possível carregar as preferências das tabelas.','error');
    }
  }
}

export function tableSize(state,key,fallback=10){
  const value=state.tableSettings?.[key]?.tamanho;
  return sizes.includes(value)?Number(value):fallback;
}

// Serialise changes for the same table without blocking other tables.
async function persist(ctx,settings){
  const {state,api,notify}=ctx, key=settings.tabela, store=state.tableSettings;
  if(!store)return false;
  const queues=state.tableWrites??={};
  const previous=queues[key] || Promise.resolve();
  const write=previous.then(async()=>{
    if(state.tableSettings!==store)return false;
    try{
      await api.send(path,settings,'PUT');
      store[key]=settings;
      return true;
    }catch{
      if(state.tableSettings===store)notify('Não foi possível guardar as preferências da tabela. Tenta novamente.','error');
      return false;
    }
  });
  queues[key]=write;
  return write;
}

export async function saveSort(ctx,key,order){
  const {state}=ctx;
  const settings=state.tableSettings?.[key]||defaults(key);
  if(!state.tableSettings || await persist(ctx,{...settings,ordem:order})){
    (state.orders??={})[key]=order;
  }
}

function readFilters(form,key,order){
  const fields=new FormData(form);
  return {busca:String(fields.get(key==='products'?'q':'busca')||'').trim(),
    desde:fields.get('desde')||'',ate:fields.get('ate')||'',
    estado:fields.get('productStatus')||'',ordem:order};
}

function displayColumns(table,layout){
  if(!table)return;
  // A primeira apresentação já segue a ordem original.
  if (!layout.hidden.length && layout.sequence.every((value,i)=>value===i)
      && !table.querySelector('th[hidden],td[hidden]')) return;
  for(const row of table.rows){
    const cells=[...row.cells];
    if(cells.length!==layout.sequence.length)continue;
    for(const [position,i] of layout.sequence.entries()){
      const cell=cells[i];
      cell.hidden=layout.hidden.includes(i);
      if(row.cells[position]!==cell)row.insertBefore(cell,row.cells[position]);
    }
    const toggle=row.querySelector('.row-toggle');
    if(toggle)toggle.hidden=!row.querySelector('.list-extra:not([hidden])');
  }
  table.dispatchEvent(new Event('table-layout'));
}

export function personaliseTables(main,ctx){
  const {state,apply,notify}=ctx;
  if(!state.tableSettings)return;
  for(const form of main.querySelectorAll('form[data-search-key],#product-search')){
    const key=form.dataset.searchKey||'products';
    const panel=form.closest('.panel');
    if(!panel)continue;
    const table=panel.querySelector('.table-wrap table');
    const headers=table?[...table.tHead.rows[0].cells]:[];
    const labels=headers.map(h=>h.textContent.trim());
    const settings=state.tableSettings[key]||defaults(key);
    const layout=columnsFor(key,labels,settings);
    displayColumns(table,layout);
    const bar=document.createElement('div');
    bar.className='table-preferences';
    bar.dataset.preferences=key;
    const exact=ctx.exact && ['planLines','forecastLines'].includes(key);
    bar.innerHTML=`<div class="filter-pills"></div>
      <button type="button" class="btn small" data-save-filter>${icon('plus',15)}Guardar filtro</button>
      <button type="button" class="btn small" data-custom-table>${icon('tune',16)}Personalizar tabela</button>`;
    (form.closest('.catalogue-controls')||form).after(bar);
    const pills=bar.firstElementChild;
    const use=async filter=>{
      const order=validOrder(key,filter.ordem);
      if(order!==state.orders[key] && !await persist(ctx,{...settings,ordem:order}))return;
      if(!form.isConnected)return;
      state.orders[key]=order;
      apply(key,filter);
    };
    function drawPills(){
      const active=state.tableFilters[key]||{};
      pills.innerHTML=settings.filtros.map((f,i)=>{
        const matches=f.ordem===(state.orders[key]||'') && (key==='products'?
          f.busca===(state.search||'') && f.estado===(state.productStatus||'ativo'):
          ['busca','desde','ate'].every(k=>f[k]===(active[k]||'')));
        return `<span><button type="button" data-use="${i}" aria-pressed="${matches}">${esc(f.nome)}</button><button type="button" data-delete="${i}" aria-label="Eliminar filtro ${esc(f.nome)}">×</button></span>`;
      }).join('');
    }
    drawPills();
    if(key==='products' && state.productView==='gallery'){
      bar.querySelector('[data-custom-table]').hidden=true;
      bar.querySelector('[data-save-filter]').hidden=true;
      bar.hidden=!settings.filtros.length;
    }
    pills.onclick=async e=>{
      const button=e.target.closest('button');
      if(!button)return;
      if(button.dataset.use!==undefined)return use(settings.filtros[button.dataset.use]);
      const index=Number(button.dataset.delete);
      if(!confirm('Eliminar o filtro "' +settings.filtros[index].nome+ '"?'))return;
      const filtros=settings.filtros.filter((_,i)=>i!==index);
      if(await persist(ctx,{...settings,filtros})){
        settings.filtros=filtros;
        drawPills();
      }
    };
    bar.querySelector('[data-save-filter]').onclick=()=>{
      const filter=readFilters(form,key,state.orders[key]||'');
      if(!form.reportValidity())return;
      if(filter.desde && filter.ate && filter.desde>filter.ate)return notify('O mês inicial não pode ser posterior ao final.','error');
      if([filter.desde,filter.ate].some(m=>m && (!/^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(m)||m==='9999-12')))return notify('Indica um mês válido.','error');
      const dialog=popup(bar,'Guardar filtro');
      dialog.insertAdjacentHTML('beforeend',`<div class="filter-editor">
        <label>Nome do filtro<input required maxlength="60" placeholder="Ex. Produtos ativos"></label>
        <p role="status"></p><button type="button" class="btn primary">Guardar e aplicar</button></div>`);
      const input=dialog.querySelector('input'), save=dialog.querySelector('.primary');
      input.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();save.click();}};
      save.onclick=async()=>{
        const nome=input.value.trim(),status=dialog.querySelector('[role=status]');
        if(!nome){input.focus();status.textContent='Indica um nome.';return;}
        const same=f=>f.nome.toLocaleLowerCase('pt-PT')===nome.toLocaleLowerCase('pt-PT');
        if(settings.filtros.some(same) && !confirm('Substituir o filtro "' +nome+ '"?'))return;
        const filtros=[...settings.filtros.filter(f=>!same(f)),{...filter,nome}];
        if(filtros.length>30){status.textContent='Atingiste o limite de 30 filtros. Elimina um para continuar.';return;}
        save.disabled=true;
        if(await persist(ctx,{...settings,filtros})){
          settings.filtros=filtros;
          drawPills();
          if(dialog.open){dialog.close();apply(key,filter);}
        }else status.textContent='Não foi possível guardar. Tenta novamente.';
        save.disabled=false;
      };
      dialog.showModal();
      input.focus();
    };
    bar.querySelector('[data-custom-table]').onclick=()=>editor(bar,settings,labels,layout,exact,ctx);
  }
}

function popup(bar,title){
  const dialog=document.createElement('dialog');
  dialog.className='layout-dialog table-editor';
  dialog.setAttribute('aria-labelledby','table-editor-title');
  dialog.innerHTML=`<div class="modal-head"><h2 id="table-editor-title">${title}</h2><button type="button" class="close" aria-label="Fechar">×</button></div>`;
  bar.after(dialog);
  dialog.querySelector('.close').onclick=()=>dialog.close();
  dialog.onclose=()=>dialog.remove();
  return dialog;
}

function editor(bar,settings,labels,layout,exact,ctx){
  const key=settings.tabela, dialog=popup(bar,'Personalizar tabela');
  const draft=structuredClone(settings);
  let rows=layout.order.slice(),pending=0,dirty=false,closing=false,failed=false,reset=false;
  dialog.insertAdjacentHTML('beforeend',`<div class="table-size"><b>Registos por página</b>
    <div role="group" aria-label="Registos por página">${sizes.map(s=>`<button type="button" data-size="${s}">${s}</button>`).join('')}</div></div>
    <p class="layout-help">${rows.length?'Arrasta as colunas ou usa as setas. Desmarca as que queres ocultar.':'As opções de colunas aparecem quando a tabela tem registos.'}</p>
    <div class="layout-list"></div>
    <div class="layout-bottom"><button class="btn link small" data-reset>${icon('undo',16)}Repor predefinições</button>
    <span role="status"></span><button class="btn small" data-retry hidden>Tentar novamente</button><button class="btn primary">Concluir</button></div>`);
  const find=s=>dialog.querySelector(s),list=find('.layout-list'),status=find('[role=status]');
  function draw(){
    dialog.querySelectorAll('[data-size]').forEach(b=>b.setAttribute('aria-pressed',String(draft.tamanho===b.dataset.size)));
    list.innerHTML=rows.map((i,n)=>`<div class="layout-row" data-row="${i}">
      <span class="layout-grip" aria-hidden="true">${icon('grip',19)}</span>
      <label class="layout-choice"><input type="checkbox" value="${i}" ${draft.ocultas.includes(i)?'':'checked'}><span>${esc(labels[i])}</span></label>
      <button data-step="-1" aria-label="Subir ${esc(labels[i])}" ${n===0?'disabled':''}>${icon('arrow',17)}</button>
      <button data-step="1" aria-label="Descer ${esc(labels[i])}" ${n===rows.length-1?'disabled':''}>${icon('arrow',17)}</button></div>`).join('');
  }
  function close(){
    if(pending){closing=true;return;}
    if(failed && !confirm('Fechar sem guardar as últimas alterações?'))return;
    dialog.close();
    if(dirty && bar.isConnected){
      const saved=ctx.state.tableSettings[key];
      ctx.state.orders[key]=saved.ordem;
      ctx.state.pages[key]=0;
      if(reset || exact)ctx.apply(key,reset?{busca:'',estado:'ativo'}:ctx.state.tableFilters[key]||{});
      else ctx.refresh(key);
    }
  }
  async function save(){
    pending++;
    status.textContent='A guardar…';
    find('[data-retry]').hidden=true;
    const ok=await persist(ctx,structuredClone(draft));
    if(ok)dirty=true;
    if(--pending)return;
    failed=!ok;
    status.textContent=ok?'Guardado':'Não foi possível guardar.';
    find('[data-retry]').hidden=ok;
    if(closing && ok)close();
    closing=false;
  }
  function move(from,to,step){
    const dest=rows.indexOf(Number(to));
    if(dest<0)return;
    rows.splice(rows.indexOf(Number(from)),1);
    rows.splice(dest,0,Number(from));
    draft.colunas=rows.map(i=>i+layout.offset).concat(draft.colunas.filter(i=>!rows.includes(i-layout.offset)));
    draw();
    const row=find(`[data-row="${from}"]`);
    (row.querySelector(`[data-step="${step}"]:enabled`)||row.querySelector('input')).focus();
    save();
  }
  moveRows(list,move);
  list.onchange=e=>{
    const i=Number(e.target.value)+layout.offset;
    draft.ocultas=draft.ocultas.filter(n=>n!==i);
    if(!e.target.checked)draft.ocultas.push(i);
    save();
  };
  find('.close').onclick=close;
  dialog.oncancel=e=>{e.preventDefault();close();};
  find('.primary').onclick=close;
  find('[data-retry]').onclick=save;
  find('[data-reset]').onclick=()=>{
    Object.assign(draft,defaults(key),{filtros:settings.filtros});
    rows=columnsFor(key,labels,draft).order;
    reset=true;
    draw();save();
  };
  dialog.onclick=e=>{
    const b=e.target.closest('button');
    if(!b)return;
    if(b.dataset.size){
      draft.tamanho=b.dataset.size;
      draw();save();
    }else if(b.dataset.step){
      const from=Number(b.closest('[data-row]').dataset.row);
      move(from,rows[rows.indexOf(from)+Number(b.dataset.step)],b.dataset.step);
    }
  };
  draw();
  dialog.showModal();
}
