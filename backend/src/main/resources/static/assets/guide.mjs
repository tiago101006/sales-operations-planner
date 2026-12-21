import { esc, icon, role } from './ui.mjs';

export function guideSteps(user) {
  const writes = role(user,'ADMIN','PLANEADOR');
  const approves = role(user,'APROVADOR');
  const commercial = role(user,'COMERCIAL');
  const steps = [];
  function page(key,title,text) {
    steps.push({selector:`#main-navigation [data-nav="${key}"]`,title,text});
  }
  page('visao','Visão geral',approves && !role(user,'ADMIN')
    ? 'Começa pelas revisões que aguardam a tua decisão. Abre cada uma para comparar os ajustes antes de aprovar ou devolver.'
    : writes ? 'Aqui podes acompanhar os planos e perceber o que falta preparar para o próximo ciclo.'
    : 'Começa aqui para consultar os planos publicados e os resultados mais recentes.');
  if (writes) {
    page('produtos','Catálogo de produtos','Cria os produtos e define a unidade de medida de cada um. Usa o mesmo código nos ficheiros de vendas ou consumo.');
    page('importacoes','Importar dados','Importa o histórico em CSV. Se houver erros, abre o lote para saberes que registos tens de corrigir.');
    page('previsoes','Prever a procura','Escolhe um histórico validado e indica quantos meses queres prever. Podes comparar os modelos antes de gerar a previsão.');
  } else if (commercial) {
    page('previsoes','Previsões de procura','Consulta as previsões de vendas ou consumo e compara os modelos com os dados históricos.');
  } else if (!approves) {
    page('produtos','Catálogo de produtos','Procura um produto pelo nome ou pelo código para confirmar a unidade de medida usada nos planos.');
  }
  if (writes || commercial || approves) {
    page('cenarios','Comparar cenários',writes
      ? 'Cria um cenário a partir de uma previsão, ajusta as quantidades e envia a revisão para aprovação.'
      : 'Compara as alternativas e consulta os ajustes e as justificações de cada revisão.');
  }
  page('planos','Planos publicados','Abre um plano aprovado para consultar as quantidades previstas por produto e por mês.');
  if (writes) page('capacidade','Preparar as operações','Confirma se as horas disponíveis chegam para cumprir o plano. No mesmo menu tens os stocks e o orçamento.');
  page('monitorizacao','Acompanhar resultados','Compara o plano com a procura real para perceber em que meses os ajustes melhoraram a previsão.');
  steps.push(
    {selector:'.calendar-link',title:'Calendário',text:'Consulta as datas e as tarefas da equipa. No sino ao lado encontras as tuas notificações.'},
    {selector:'.search-trigger',title:'Pesquisa global',text:'Usa a lupa ou prime Ctrl + K (⌘ + K no Mac) para abrir uma página, procurar um produto ou encontrar um plano pelo número.'},
    {selector:'.account-link',title:'O teu perfil',text:`Aqui podes alterar os dados da tua conta${role(user,'ADMIN') ? ', gerir a equipa' : ''} e voltar a abrir este guia quando quiseres.`}
  );
  return steps;
}

const seen = new Set();

export function mountGuide(header,user,prepare) {
  const key = 'nexoplan.guide.v1.'+user.id;
  const profile = header.querySelector('.account-link');
  let dialog, target, originalScroll, originalFocus, observer, welcome;

  function invite(main) {
    if (seen.has(key)) return;
    try { if (localStorage.getItem(key)) return; } catch { /* Só nesta sessão. */ }
    const first = user.nome.trim().split(/\s+/)[0];
    welcome = document.createElement('aside');
    welcome.className = 'guide-invite';
    welcome.setAttribute('aria-label','Boas-vindas');
    welcome.innerHTML = `<div><strong>Olá, ${esc(first)}!</strong> Queres conhecer a NexoPlan?</div>
      <div><button type="button" class="btn link">Ignorar</button>
      <button type="button" class="btn primary">Iniciar guia ${icon('arrow',16)}</button></div>`;
    main.prepend(welcome);
    seen.add(key);
    try { localStorage.setItem(key,'1'); } catch { /* Só nesta sessão. */ }
    welcome.querySelector('.link').onclick = () => { welcome.remove(); main.focus({preventScroll:true}); };
    welcome.querySelector('.primary').onclick = start;
  }

  function finish() {
    if (!dialog) return;
    window.removeEventListener('resize',position);
    window.removeEventListener('hashchange',finish);
    window.removeEventListener('pagehide',finish);
    observer.disconnect();
    target?.removeAttribute('data-guide-target');
    dialog.close();
    dialog.remove();
    dialog = null;
    window.scrollTo({top:originalScroll,behavior:'instant'});
    if (originalFocus.isConnected) originalFocus.focus({preventScroll:true});
  }

  function position() {
    if (!dialog) return;
    const card = dialog.querySelector('.guide-card');
    const light = dialog.querySelector('.guide-light');
    const height = dialog.clientHeight, width = dialog.clientWidth;
    const rect = target.getBoundingClientRect();
    const available = height - card.scrollHeight - 32;
    if (rect.top < 4 || (rect.bottom > available && rect.top < height - available) || rect.bottom > height) {
      window.scrollBy({top:rect.top-10,behavior:'instant'});
    }
    const box = target.getBoundingClientRect();
    const below = height-box.bottom >= box.top;
    const space = (below ? height-box.bottom : box.top) - 30;
    card.style.maxHeight = Math.max(100,space)+'px';
    const left = Math.max(10,Math.min(width-card.offsetWidth-10,box.left+(box.width-card.offsetWidth)/2));
    card.style.left = left+'px';
    card.style.top = (below ? box.bottom+18 : box.top-card.offsetHeight-18)+'px';
    Object.assign(light.style,{left:box.left-3+'px',top:box.top-3+'px',width:box.width+6+'px',height:box.height+6+'px'});
  }

  function start() {
    if (dialog || document.querySelector('dialog[open]')) return;
    originalFocus = welcome?.isConnected && welcome.contains(document.activeElement) ? document.querySelector('#conteudo') : profile;
    welcome?.remove();
    originalScroll = window.scrollY;
    prepare();
    const steps = guideSteps(user).filter(step=>header.querySelector(step.selector));
    let index = 0;
    dialog = document.createElement('dialog');
    dialog.className = 'guide';
    dialog.setAttribute('aria-label','Guia da NexoPlan');
    dialog.setAttribute('aria-describedby','guide-step guide-text');
    dialog.innerHTML = `<div class="guide-light" aria-hidden="true"></div>
      <div class="guide-card">
        <div class="guide-top"><span id="guide-step"></span><button type="button" class="btn link">Ignorar</button></div>
        <progress aria-label="Progresso do guia" max="${steps.length}"></progress>
        <div id="guide-text" class="guide-copy" aria-live="polite" aria-atomic="true"></div>
        <div class="guide-actions"><button type="button" class="btn">Anterior</button>
        <button type="button" class="btn primary" autofocus></button></div>
      </div>`;
    document.body.append(dialog);
    const [skip,prev,next] = dialog.querySelectorAll('button');
    function show(i) {
      if (i < 0) return;
      if (i === steps.length) return finish();
      index = i;
      const step = steps[i];
      target?.removeAttribute('data-guide-target');
      target = header.querySelector(step.selector);
      target.setAttribute('data-guide-target','');
      dialog.querySelector('.guide-top span').textContent = `Passo ${i+1} de ${steps.length}`;
      dialog.querySelector('progress').value = i+1;
      dialog.querySelector('.guide-copy').innerHTML = `<h2>${esc(step.title)}</h2><p>${esc(step.text)}</p>`;
      prev.disabled = i === 0;
      next.textContent = i === steps.length-1 ? 'Concluir' : 'Seguinte';
      if (prev.disabled) next.focus({preventScroll:true});
      dialog.querySelector('.guide-card').scrollTop = 0;
      position();
    }
    skip.onclick = finish;
    prev.onclick = () => show(index-1);
    next.onclick = () => show(index+1);
    dialog.oncancel = event => { event.preventDefault(); finish(); };
    dialog.onkeydown = event => {
      if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
        event.preventDefault();
        show(index+(event.key==='ArrowRight' ? 1 : -1));
      }
    };
    observer = new ResizeObserver(position);
    observer.observe(header);
    observer.observe(dialog);
    window.addEventListener('resize',position);
    window.addEventListener('hashchange',finish);
    window.addEventListener('pagehide',finish);
    dialog.showModal();
    show(0);
  }
  header.querySelector('[data-guide-start]').onclick = start;
  return {invite,dispose:finish};
}
