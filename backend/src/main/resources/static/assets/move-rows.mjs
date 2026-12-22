export function moveRows(list,move) {
  const rows=()=>[...list.querySelectorAll('[data-row]')];
  let drag;
  function cancel(){
    if(!drag)return;
    for(const el of rows()) el.classList.remove('moving','before-row','after-row');
    drag=null;
  }
  list.onpointerdown=e=>{
    const grip=e.target.closest('.layout-grip');
    if(!grip || e.button!==0 || !e.isPrimary)return;
    const row=grip.closest('[data-row]');
    list.setPointerCapture(e.pointerId);
    drag={row,id:e.pointerId,to:row};
    row.classList.add('moving');
  };
  list.onpointermove=e=>{
    if(drag?.id!==e.pointerId)return;
    const items=rows(),box=list.getBoundingClientRect();
    if(e.clientY<box.top+28)list.scrollTop-=16;
    if(e.clientY>box.bottom-28)list.scrollTop+=16;
    const target=items.find(r=>e.clientY<r.getBoundingClientRect().bottom)||items.at(-1);
    drag.to=target;
    for(const r of items)r.classList.remove('before-row','after-row');
    if(target!==drag.row)target.classList.add(items.indexOf(target)<items.indexOf(drag.row)?'before-row':'after-row');
  };
  list.onpointerup=e=>{
    if(drag?.id!==e.pointerId)return;
    const {row,to}=drag;
    cancel();
    if(row!==to)move(row.dataset.row,to.dataset.row);
  };
  list.onlostpointercapture=list.onpointercancel=cancel;
}
