// Only explicitly registered editors can store data. Never serialise the whole page.
const editors = new Set();
const lifetime = 14 * 86400000;
const prefix = 'nexoplan.draft.v1.';
const flush = () => editors.forEach(editor => editor.flush());
export function closeDrafts() {
  for (const editor of editors) editor.close();
}
if (typeof window !== 'undefined') {
  // Remove expired drafts even if their editors are never opened again.
  try {
    for (const key of Object.keys(localStorage)) if (key.startsWith(prefix)) readRecord(key);
  } catch { /* Editors show a warning if storage is unavailable. */ }
  window.addEventListener('pagehide', flush);
  document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });
}

function readRecord(key) {
  const raw = localStorage.getItem(key);
  if (!raw) return null;
  try {
    const record = JSON.parse(raw);
    if (Number.isFinite(record.time) && Date.now()-record.time < lifetime && record.data) return record;
  } catch { /* Invalid or obsolete local data. */ }
  localStorage.removeItem(key);
  return null;
}

function storageKey(ctx, scope) {
  const user = ctx.state?.user;
  return user?.id != null && scope ? prefix+encodeURIComponent(user.id)+':'+scope : null;
}
export function hasDraft(ctx, scope) {
  const key = storageKey(ctx,scope);
  try { return !!key && !!readRecord(key); } catch { return false; }
}

export function autoDraft(ctx, root, {scope, version=0, read, apply, fields, anchor, valid=()=>true}) {
  const key = storageKey(ctx,scope);
  if (!key) return;
  const bar = document.createElement('div');
  bar.className = 'local-draft';
  bar.hidden = true;
  bar.innerHTML = `<span role="status" aria-live="polite"></span>
    <button type="button" class="btn small" data-recover>Recuperar rascunho</button>
    <button type="button" class="btn small link" data-discard>Descartar rascunho</button>`;
  if (anchor) anchor.after(bar);
  else root.prepend(bar);
  const status = bar.querySelector('span'), recover = bar.querySelector('[data-recover]'), discard = bar.querySelector('[data-discard]');
  const events = new AbortController();
  let original = JSON.stringify(read()), record, waiting=false, timer, pending=false, closed=false;
  function show(text, offer=false, removable=false, warning=false) {
    bar.hidden = !text;
    status.textContent = text;
    recover.hidden = !offer;
    discard.hidden = !removable;
    bar.classList.toggle('draft-warning',warning);
  }
  function failed() {
    show('Alterações por guardar. Não foi possível guardar o rascunho neste navegador.',false,false,true);
  }
  function saved() {
    show('Rascunho guardado neste navegador · '+new Date(record.time).toLocaleTimeString('pt-PT',{hour:'2-digit',minute:'2-digit'}),false,true);
  }
  function isValid(data) {
    try { return !!valid(data); } catch { return false; }
  }
  function load() {
    record = readRecord(key);
    waiting = !!record;
    if (!record) return show('');
    if (String(record.version)!==String(version) || !isValid(record.data)) {
      show('Os dados mudaram. Este rascunho já não pode ser aplicado.',false,true,true);
      return;
    }
    const when = new Date(record.time).toLocaleString('pt-PT',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});
    show('Tens um rascunho neste navegador de '+when+'.',true,true);
  }
  function sameRecord() {
    if (readRecord(key)?.id === record?.id) return true;
    show('O rascunho mudou noutro separador. Atualiza a página antes de continuar.',false,false,true);
    waiting=true;
    return false;
  }
  function cancel() {
    clearTimeout(timer);
    pending=false;
  }
  function write() {
    if (!pending || closed || waiting) return;
    cancel();
    try {
      if (!sameRecord()) return;
      const data = read();
      if (JSON.stringify(data)===original) {
        if (record) localStorage.removeItem(key);
        record=null;
        return show('');
      }
      if (!isValid(data)) return show('Alterações por guardar. Verifica os campos assinalados.',false,!!record,true);
      const next = {time:Date.now(),id:crypto.getRandomValues(new Uint32Array(4)).join('-'),version,data};
      localStorage.setItem(key,JSON.stringify(next));
      record=next;
      saved();
    } catch { failed(); }
  }
  function change() {
    if (closed) return;
    if (waiting) {
      if (discard.hidden) return;
      status.textContent='Alterações por guardar. Resolve primeiro o rascunho anterior.';
      return;
    }
    clearTimeout(timer);
    pending=true;
    show('A guardar…',false,!!record);
    timer=setTimeout(write,500);
  }
  function clear(nextVersion=version) {
    cancel();
    version=nextVersion;
    original=JSON.stringify(read());
    try {
      if (!sameRecord()) return;
      localStorage.removeItem(key);
      record=null;
      waiting=false;
      show('');
    } catch { failed(); }
  }
  recover.onclick=()=>{
    try {
      if (!sameRecord()) return;
      if (JSON.stringify(read())!==original && !confirm('Substituir as alterações atuais pelo rascunho?')) return;
      apply(structuredClone(record.data),true);
      waiting=false;
      saved();
    } catch { show('Não foi possível recuperar o rascunho.',false,true,true); }
  };
  discard.onclick=()=>{
    if (!confirm('Descartar este rascunho do navegador?')) return;
    if (!waiting) apply(JSON.parse(original),false);
    waiting=false;
    change();
    write();
  };
  for (const type of ['input','change']) root.addEventListener(type,e=>{
    if (e.target.matches(fields)) change();
  },{signal:events.signal});
  const editor = {change, clear, flush:write, close(){
    write();
    closed=true;
    events.abort();
    bar.remove();
    editors.delete(editor);
  }};
  editors.add(editor);
  try { load(); } catch { failed(); }
  return editor;
}

export function formDraft(ctx,form,scope,version,afterApply) {
  const controls = [...form.querySelectorAll('textarea[name],select[name],input[name]:not([type=password],[type=file],[type=hidden])')];
  return autoDraft(ctx,form,{scope,version,fields:'textarea[name],select[name],input[name]',
    read:()=>Object.fromEntries(controls.map(f=>[f.name,f.type==='checkbox'?f.checked:f.value])),
    valid:data=>controls.every(f=>Object.hasOwn(data,f.name) && (f.tagName!=='SELECT'||[...f.options].some(o=>o.value===data[f.name]))),
    apply:data=>{
      for (const f of controls) {
        if (f.type==='checkbox') f.checked=data[f.name];
        else f.value=data[f.name];
      }
      afterApply?.();
    }
  });
}
