import {esc} from './ui.mjs';

const path='/preferencias/teclado';
const destinations={v:'visao',p:'produtos',i:'importacoes',c:'cenarios',a:'alertas'};
const createSelectors={
  visao:'[data-action=dialog][data-kind=import]',produtos:'[data-action=dialog][data-kind=product]',
  importacoes:'[data-action=dialog][data-kind=import]',previsoes:'[data-action=dialog][data-kind=forecast]',
  backtests:'[data-action=dialog][data-kind=backtest]',monitorizacao:'[data-action=dialog][data-kind=assessment]',
  equipa:'[data-action=dialog][data-kind=user]',calendario:'[data-new]',capacidade:'[data-new]',ciclos:'[data-cycle=create]'
};
for(const name of ['cenarios','cenario','revisao','previsao'])createSelectors[name]='[data-action=dialog][data-kind=scenario]';
const commands=['product','scenario','adjust','copy','import','forecast','backtest','assessment'];
const visible=el=>el && el.getClientRects().length && !el.closest('[hidden],[inert]') && !el.matches(':disabled');
const first=(root,selector)=>selector && [...root.querySelectorAll(selector)].find(visible);
const writing=el=>el.isContentEditable || el.closest('input,textarea,select,[role=combobox],[role=textbox],[role=searchbox],.plan-picker');

export function mountShortcuts({api,route,pages,prepare,go,notify,writer}){
  const events=new AbortController(), {signal}=events;
  const mac=/Mac|iPhone|iPad/.test(navigator.platform);
  const mod=mac?'⌘':'Ctrl';
  const main=document.querySelector('#conteudo');
  const menu=document.querySelector('[data-shortcuts]');
  const search=document.querySelector('.search-trigger');
  const links=Object.entries(destinations).flatMap(([key,name])=>{
    const item=pages.find(([page])=>page===name);
    return item?[[key,name,item[1]]]:[];
  });
  const sequence=document.createElement('div');
  sequence.className='key-sequence';
  sequence.hidden=true;
  sequence.setAttribute('role','status');
  const dialog=document.createElement('dialog');
  dialog.className='layout-dialog key-guide';
  dialog.setAttribute('aria-labelledby','key-title');
  document.body.append(sequence);
  let enabled=false,loaded=false,timer;
  const cancel=()=>{clearTimeout(timer);sequence.hidden=true;};
  const keycaps=keys=>keys.split(' ').map(k=>`<kbd>${esc(k)}</kbd>`).join('');
  const keyRow=(label,keys)=>`<div class="key-row"><span>${esc(label)}</span><span>${keycaps(keys)}</span></div>`;
  const create=()=>first(main,createSelectors[route().name]);
  const localSearch=()=>first(main,'input[type=search]');
  function help(){
    if(document.querySelector('dialog[open]'))return;
    const returnTo=menu.contains(document.activeElement)?document.querySelector('.account-link'):document.activeElement;
    const add=create();
    prepare();
    const actions=[keyRow('Pesquisar na NexoPlan',mod+' K'),keyRow('Focar a pesquisa da página','/')];
    if(writer)actions.push(keyRow(add?.textContent.trim()||'Novo registo, quando disponível','N'),
      keyRow('Guardar alterações',mod+' S'),keyRow('Confirmar um formulário compatível',mod+' Enter'));
    actions.push(keyRow('Fechar uma janela ou menu','Esc'),keyRow('Ver estes atalhos','?'));
    dialog.innerHTML=`<div class="modal-head"><h2 id="key-title">Atalhos de teclado</h2>
      <button type="button" class="close" aria-label="Fechar">×</button></div>
      <div class="key-body">
      ${!enabled?'<p>Os atalhos estão desativados. O Escape continua disponível.</p>':''}
      <div class="key-groups"><section><h3>Ações</h3>${actions.join('')}</section>
      <section><h3>Navegação</h3><p>Prime G e depois a letra da página.</p>
      ${links.map(([key,,label])=>keyRow(label,'G '+key.toUpperCase())).join('')}</section></div>
      </div><div class="layout-bottom"><a class="btn link small" href="#/conta">Preferências da conta</a>
      <button class="btn primary" type="button">Concluir</button></div>`;
    dialog.onclick=e=>{if(e.target===dialog || e.target.closest('button,a'))dialog.close();};
    dialog.onclose=()=>{
      if(dialog.open)return;
      dialog.remove();
      if(returnTo?.isConnected)returnTo.focus({preventScroll:true});
    };
    document.body.append(dialog);
    dialog.showModal();
  }
  function mark(el,key,aria=key){
    if(!el)return;
    el.setAttribute('aria-keyshortcuts',aria);
    el.dataset.keyHint=key;
  }
  function refresh(){
    document.querySelectorAll('[data-key-hint]').forEach(el=>{
      el.removeAttribute('aria-keyshortcuts');
      delete el.dataset.keyHint;
    });
    search.querySelector('kbd').hidden=!enabled;
    menu.querySelector('kbd').hidden=!enabled;
    search.title=enabled?'Pesquisa global ('+mod+' K)':'Pesquisa global';
    if(enabled)search.setAttribute('aria-keyshortcuts','Control+k Meta+k');
    else search.removeAttribute('aria-keyshortcuts');
    const toggle=main.querySelector('[data-enable-keys]');
    if(toggle){toggle.checked=enabled;toggle.disabled=!loaded;}
    if(!enabled)return;
    mark(create(),'N');
    mark(localSearch(),'/');
    mark(first(main,'[data-fin-save],[data-save],.stocks .sim-controls button.primary'),mod+' S','Control+s Meta+s');
    const submit=target('enter');
    if(submit && submit.closest('dialog'))mark(submit,mod+' Enter','Control+Enter Meta+Enter'+(target('s')?' Control+s Meta+s':''));
  }
  function target(key){
    const modal=document.querySelector('dialog[open]');
    if(!modal && document.activeElement?.closest('#account-photo-form'))return first(main,'#account-photo-form [type=submit]');
    if(!writer)return;
    if(modal){
      const command=modal.querySelector('#command-form');
      if(key==='s' && command && !['product','scenario','adjust','copy'].includes(command.dataset.kind))return;
      if(command && commands.includes(command.dataset.kind))return first(command,'button[type=submit]');
      return first(modal,'form[data-key-save] button[type=submit],.cal-dialog form button.primary');
    }
    return first(main,'[data-fin-save],[data-save],.stocks .sim-controls button.primary');
  }
  function keydown(e){
    if(!enabled || e.defaultPrevented || e.isComposing || e.keyCode===229 || e.altKey || e.ctrlKey && e.metaKey){
      cancel();return;
    }
    const key=e.key.toLowerCase(),pending=!sequence.hidden;
    cancel();
    if(e.ctrlKey || e.metaKey){
      if(e.shiftKey || !['s','enter'].includes(key))return;
      if(document.querySelector('.picker-options:popover-open') || e.target.closest('[role=combobox][aria-expanded=true]'))return;
      if(e.target.matches('input[type=search]') && !e.target.closest('dialog'))return;
      const button=target(key);
      if(!button)return;
      e.preventDefault();
      e.stopPropagation();
      if(!e.repeat && !button.closest('[aria-busy=true],[data-busy]'))button.click();
      return;
    }
    if(e.repeat || writing(e.target) || document.querySelector('dialog[open],.picker-options:popover-open') ||
      (e.shiftKey && key!=='?'))return;
    if(pending){
      const link=links.find(([letter])=>letter===key);
      if(link){e.preventDefault();prepare();go(link[1]);return;}
    }
    if(key==='g'){
      e.preventDefault();
      sequence.innerHTML=links.map(([k,,name])=>`<span>${keycaps(k.toUpperCase())} ${esc(name)}</span>`).join('');
      sequence.hidden=false;
      timer=setTimeout(cancel,1800);
    }else if(key==='?'){
      e.preventDefault();help();
    }else if(key==='n' || key==='/'){
      const el=key==='n'?create():localSearch();
      if(!el)return;
      e.preventDefault();
      prepare();
      if(key==='n')el.click();
      else {el.focus();el.select();}
    }
  }
  menu.addEventListener('click',help,{signal});
  main.addEventListener('change',async e=>{
    const toggle=e.target;
    if(!toggle.matches('[data-enable-keys]'))return;
    toggle.disabled=true;
    try{
      const data=await api.send(path,{ativos:toggle.checked},'PUT');
      if(signal.aborted)return;
      enabled=data.ativos;
      cancel();
      notify(enabled?'Atalhos ativados.':'Atalhos desativados.','success');
    }catch{
      if(!signal.aborted)notify('Não foi possível guardar a preferência de teclado.','error');
    }finally{if(!signal.aborted)refresh();}
  },{signal});
  document.addEventListener('keydown',keydown,{signal,capture:true});
  document.addEventListener('pointerdown',cancel,{signal,capture:true});
  document.addEventListener('focusin',cancel,{signal});
  document.addEventListener('toggle',e=>{if(e.target.matches('dialog'))refresh();},{signal,capture:true});
  window.addEventListener('blur',cancel,{signal});
  window.addEventListener('hashchange',()=>{cancel();dialog.close();},{signal});
  refresh();
  const ready=api.get(path).then(data=>{
    if(signal.aborted)return;
    enabled=data.ativos;
    loaded=true;
    refresh();
  }).catch(()=>{if(!signal.aborted)notify('Não foi possível carregar os atalhos. Atualiza a página para tentar novamente.','error');});
  return {ready,refresh,dispose(){events.abort();cancel();dialog.remove();sequence.remove();}};
}
