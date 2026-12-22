import {esc} from './ui.mjs';

export const pick=(key,label)=>`<input type="checkbox" data-bulk-key="${esc(key)}" aria-label="Selecionar ${esc(label)}">`;

export const bulkNumber=(key,label,max,step=1,min=0)=>`<label>${label}<input type="number" min="${min}" max="${max}" step="${step}" data-patch="${key}" placeholder="Manter"></label>`;

export function bulkBar(fields, action='Aplicar à seleção', select='Selecionar página') {
  return `<div class="bulk-bar">
    <div class="bulk-choice"><label><input type="checkbox" data-page-pick> ${select}</label>
      <button type="button" class="btn small link" data-pick-results hidden></button>
      <button type="button" class="btn small link" data-clear-picks hidden>Limpar seleção</button>
    </div>
    <div class="bulk-fields" hidden><b aria-live="polite"></b>${fields}
      <button type="button" class="btn primary" data-apply-picks>${action}</button></div>
    <div role="status" class="bulk-status"></div></div>`;
}

// Keep selection independent of the current page. Call reset when the filter changes.
export function mountBulk(root,apply) {
  const bar=root.querySelector('.bulk-bar');
  const get=selector=>bar.querySelector(selector);
  const page=get('[data-page-pick]'), all=get('[data-pick-results]'), clear=get('[data-clear-picks]');
  const fields=get('.bulk-fields'), button=get('[data-apply-picks]'), status=get('.bulk-status');
  const inputs=[...fields.querySelectorAll('[data-patch]')];
  let matches=[], selected=new Set();
  const boxes=()=>[...root.querySelectorAll('[data-bulk-key]')];
  const enable=()=>button.disabled=!inputs.some(i=>i.value.trim());
  function draw() {
    const visible=boxes();
    for(const box of visible) box.checked=selected.has(box.dataset.bulkKey);
    const count=visible.filter(box=>box.checked).length;
    page.disabled=!visible.length;
    page.checked=count>0 && count===visible.length;
    page.indeterminate=count>0 && !page.checked;
    all.hidden=matches.length<=visible.length || selected.size===matches.length;
    all.textContent='Selecionar os '+matches.length+' resultados';
    fields.hidden=clear.hidden=!selected.size;
    fields.querySelector('b').textContent='Seleção: '+selected.size;
    if(!selected.size) fields.querySelectorAll('input,select,textarea').forEach(field=>field.value='');
    enable();
  }
  function reset() {
    selected.clear();
    status.textContent='';
    draw();
  }
  page.onchange=()=>{
    for(const box of boxes()) page.checked?selected.add(box.dataset.bulkKey):selected.delete(box.dataset.bulkKey);
    draw();
  };
  all.onclick=()=>{selected=new Set(matches);draw();};
  clear.onclick=reset;
  root.addEventListener('change',({target})=>{
    if(!target.matches('[data-bulk-key]')) return;
    if(target.checked) selected.add(target.dataset.bulkKey);
    else selected.delete(target.dataset.bulkKey);
    status.textContent='';
    draw();
  });
  fields.oninput=enable;
  button.onclick=async()=>{
    if(!selected.size||root.inert) return;
    for(const field of fields.querySelectorAll('input,select,textarea')) if(!field.reportValidity()) return;
    const edits=inputs.filter(i=>i.value!=='');
    if(!edits.length) return;
    const values=Object.fromEntries(edits.map(i=>[i.dataset.patch,Number(i.value)]));
    const description=edits.map(i=>i.labels[0].firstChild.textContent+': '+(i.selectedOptions?.[0]?.textContent??i.value.replace('.',','))).join('\n');
    root.inert=true;
    try {
      const result=await apply([...selected],values,description);
      if(result) {reset();status.textContent=result;}
    } catch(e) {status.textContent=e.message;}
    finally {root.inert=false;}
  };
  return {
    reset,
    update(keys=[]) {matches=keys.map(String);draw();},
    restore(keys) {selected=new Set(keys.map(String));draw();}
  };
}
