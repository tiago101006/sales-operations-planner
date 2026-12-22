// One guard per mounted editor, including page changes made by browser history.
export function pendingEdits() {
  let edited, prompt, origin, entry;
  const dirty = () => edited?.() ?? false;
  function beforeUnload(event) {
    if (!dirty()) return;
    event.preventDefault();
    event.returnValue = true;
  }
  function clear() {
    window.removeEventListener('beforeunload', beforeUnload);
    edited = null;
    prompt?.close();
  }
  function watch(check) {
    edited = check;
    origin = location.href;
    entry = window.navigation?.currentEntry.key;
    window.addEventListener('beforeunload', beforeUnload);
  }
  async function allow() {
    if (!dirty()) return true;
    if (prompt) return false;
    const panel = document.createElement('dialog');
    prompt = panel;
    panel.className = 'leave-editor';
    panel.setAttribute('aria-labelledby','leave-title');
    panel.setAttribute('aria-describedby','leave-note');
    panel.innerHTML = `<div class="modal-head"><h2 id="leave-title">Alterações por guardar</h2></div>
      <div class="leave-body"><p id="leave-note">As alterações ainda não foram partilhadas. Só podes recuperar neste navegador o que ficou guardado em rascunho.</p>
      <div class="form-actions"><button type="button" class="btn" data-leave>Sair sem guardar</button>
      <button type="button" class="btn primary" autofocus>Continuar a editar</button></div></div>`;
    document.body.append(panel);
    const leave = await new Promise(resolve => {
      panel.querySelector('[data-leave]').onclick = () => resolve(true);
      panel.querySelector('.primary').onclick = () => resolve(false);
      panel.onclose = () => resolve(false);
      panel.showModal();
    });
    panel.close();
    prompt = null;
    panel.remove();
    if (!leave) return false;
    clear();
    return true;
  }
  // Ask before creating a history entry. Modified clicks open a separate tab.
  document.addEventListener('click', async event => {
    const link = event.target.closest('a[href^="#/"]');
    if (!link || event.defaultPrevented || event.button || event.metaKey || event.ctrlKey ||
        event.altKey || event.shiftKey || link.target || link.href === location.href || !dirty()) return;
    event.preventDefault();
    event.stopPropagation();
    // Replay the link so actions such as marking a notification as read still run.
    if (await allow() && link.isConnected) link.click();
  }, true);
  async function change(hash, restore) {
    if (dirty()) restore();
    if (await allow()) location.hash = hash;
  }
  async function acceptHistoryChange() {
    if (!dirty()) return true;
    if (location.href === origin || prompt) return false;
    if (await allow()) return true;
    if (!edited || location.href === origin) return false;
    // Keep the original entry (and its forward history) when a traversal is cancelled.
    if (entry && window.navigation.entries().some(item => item.key === entry)) {
      window.navigation.traverseTo(entry);
    } else {
      history.pushState(null, '', origin);
    }
    return false;
  }
  return {watch, clear, allow, change, acceptHistoryChange};
}
