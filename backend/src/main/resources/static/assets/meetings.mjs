import { formDraft } from './drafts.mjs';
import { esc, date, summaryPercent as pct, monthRange, icon } from './ui.mjs';
import { observedMetrics } from './executive.mjs';
import { buildAlerts } from './alerts.mjs';

const day = value => value.split('-').reverse().join('/');
const path = id => '#/calendario?reuniao='+encodeURIComponent(id);
const states = {PENDENTE:'Pendente',EM_CURSO:'Em curso',CONCLUIDA:'Concluída'};
const priorities = {ALTA:'Alta',NORMAL:'Normal',BAIXA:'Baixa'};
const option = (value,label,selected) => `<option value="${esc(value)}"${value===selected?' selected':''}>${esc(label)}</option>`;
const choices = (labels,selected) => Object.entries(labels).map(([v,label])=>option(v,label,selected)).join('');
const baseAgenda = 'Rever a procura prevista e a capacidade disponível.\nConfirmar os riscos de stock e os custos previstos.\nDefinir as decisões, os responsáveis e os prazos.';

export async function agendaFor(api,plan) {
  if (!plan) return baseAgenda;
  const {items:[a]} = await api.get('/avaliacoes?planoId='+plan+'&size=1');
  if (!a) return 'Plano #'+plan+' ainda sem avaliação. Confirmar a disponibilidade dos dados realizados.\n'+baseAgenda;
  const source='/avaliacoes/'+a.id;
  const [precision,operations]=await Promise.all([api.all(source+'/precisao'),a.loteOperacionalId?api.all(source+'/operacao'):[]]);
  const m=observedMetrics(a,precision,operations);
  const items=[`Plano #${plan} · Avaliação #${a.id} · ${monthRange(a.periodoInicio,a.periodoFim)}`];
  if (m.pairs) {
    const delta=m.approved-m.base;
    items.push(`Erro médio percentual absoluto (MAPE) de ${pct(m.approved)} no plano e ${pct(m.base)} na base. Diferença de ${delta>0?'+':''}${Number(delta.toFixed(2)).toLocaleString('pt-PT')} p.p.`);
  } else items.push('Sem dados suficientes para comparar o erro do plano com a previsão base.');
  if (m.products) items.push('Nível médio de serviço de '+pct(m.service)+'.');
  if (precision.length) items.push(`Alertas críticos: ${m.critical}. A requerer atenção: ${m.warnings}.`);
  const alerts=buildAlerts(a,precision,operations).filter(x=>x.level<3).sort((a,b)=>a.level-b.level || b.rate-a.rate);
  for (const alert of alerts.slice(0,5)) items.push(alert.produto+' · '+alert.reason+' '+alert.action);
  items.push('Confirmar as medidas a tomar, os responsáveis e os prazos.');
  return items.join('\n');
}

export function meetingFields() {
  return `<div class="form-span meeting-fields">
    <label>Plano publicado<select name="planoId"><option value="">Sem plano associado</option></select></label>
    <div class="meeting-row"><label for="meeting-agenda">Ordem de trabalhos</label>
      <button class="btn small link" type="button" data-generate>Gerar agenda</button></div>
    <textarea id="meeting-agenda" name="ordem" maxlength="6000" rows="5"></textarea>
    <small role="status"></small></div>`;
}

export function prepareEditor(form,api) {
  const box=form.querySelector('.meeting-fields'), message=box.querySelector('small');
  const {categoria,planoId,ordem}=form.elements;
  const generate=box.querySelector('button');
  let generation=0, automatic='', plans;
  async function fill() {
    if (ordem.value && ordem.value!==automatic && !confirm('Substituir a ordem de trabalhos que escreveste?')) return;
    const token=++generation;
    const before=ordem.value;
    message.textContent='A preparar a agenda…';
    generate.disabled=true;
    try {
      const result=await agendaFor(api,planoId.value);
      if (token!==generation) return;
      if (ordem.value===before) {
        ordem.value=automatic=result;
        ordem.dispatchEvent(new Event('input',{bubbles:true}));
      }
      message.textContent='';
    } catch {
      if (token===generation) message.textContent='Não foi possível gerar a agenda. Tenta novamente ou escreve os pontos a discutir.';
    } finally { if (token===generation) generate.disabled=false; }
  }
  generate.onclick=fill;
  planoId.onchange=()=>{
    if (ordem.value && ordem.value!==automatic) {
      generation++;
      generate.disabled=false;
      message.textContent='O plano mudou. Revê a ordem de trabalhos ou gera uma nova agenda.';
      return;
    }
    ordem.value='';
    fill();
  };
  categoria.onchange=()=>{ box.hidden=categoria.value!=='REUNIAO'; };
  return async item=>{
    const token=++generation;
    categoria.onchange();
    message.textContent='';
    generate.disabled=false;
    ordem.value=item?.ordem||baseAgenda;
    automatic=item?.ordem?'':baseAgenda;
    planoId.disabled=generate.disabled=true;
    try {
      plans ||= await api.all('/planos');
      if (token!==generation) return;
      planoId.innerHTML=option('','Sem plano associado')+plans.map(p=>option(String(p.id),
        'Plano #'+p.id+' · '+monthRange(p.periodoInicio,p.periodoFim),String(item?.planoId))).join('');
      planoId.disabled=generate.disabled=false;
    } catch {
      if (token===generation) message.textContent='Não foi possível carregar os planos. Volta a abrir o formulário.';
    }
  };
}

export function meetingHistory(root,api) {
  root.innerHTML=`<div class="meeting-row"><h2>Histórico de reuniões</h2>
    <input type="search" maxlength="150" aria-label="Pesquisar reuniões, decisões ou tarefas" placeholder="Reuniões, decisões ou tarefas"></div>
    <div data-results aria-live="polite"></div><div class="actions">
    <button class="btn small" data-prev>Anterior</button><button class="btn small" data-next>Seguinte</button></div>`;
  const search=root.querySelector('input'), results=root.querySelector('[data-results]');
  const prev=root.querySelector('[data-prev]'), next=root.querySelector('[data-next]');
  let page=0, generation=0, timer;
  async function draw() {
    const token=++generation;
    prev.disabled=next.disabled=true;
    try {
      const rows=await api.get('/reunioes?page='+page+'&q='+encodeURIComponent(search.value.trim()));
      if (token!==generation) return;
      results.innerHTML=rows.slice(0,10).map(r=>`<a class="meeting-summary" href="${path(r.id)}">
        <time>${day(r.dia)}</time><strong>${esc(r.titulo)}</strong><span>${r.concluido?'Concluída':'Em aberto'}</span>
        <span>Decisões · ${r.decisoes}</span><span class="${r.atrasadas?'cal-late':''}">Por concluir · ${r.abertas}${r.atrasadas?' ('+r.atrasadas+' em atraso)':''}</span>
        ${icon('arrow',16)}</a>`).join('') || '<p>Sem reuniões para mostrar.</p>';
      prev.disabled=!page;
      next.disabled=rows.length<=10;
      prev.parentElement.hidden=prev.disabled && next.disabled;
    } catch(e) { if (token===generation) results.textContent=e.message; }
  }
  prev.onclick=()=>{page--;draw();};
  next.onclick=()=>{page++;draw();};
  search.oninput=()=>{clearTimeout(timer);generation++;page=0;timer=setTimeout(draw,220);};
  return draw;
}

function meetingForms(m,team,decisions) {
  const close='<button type="button" class="btn" data-cancel>Cancelar</button>';
  return `<dialog class="cal-dialog" aria-labelledby="discussion-title">
    <div class="modal-head"><h2 id="discussion-title"></h2><button class="close" type="button" data-cancel aria-label="Fechar">×</button></div>
    <form data-form="decisoes">
      <label>Decisão<textarea name="texto" rows="4" required maxlength="1500" placeholder="O que ficou decidido?"></textarea></label>
      <p class="form-error" role="alert"></p>
      <div class="form-actions">${close}<button class="btn primary">Registar decisão</button></div>
    </form>
    <form data-form="tarefas">
      <div class="form-grid">
        <label class="form-span">Tarefa<input required name="titulo" maxlength="250" placeholder="Ex.: Confirmar o prazo com o fornecedor"></label>
        <label class="form-span">Decisão associada<select name="decisaoId">
          ${option('','Sem decisão associada')}${decisions.map(d=>option(d.id,'#'+d.id+' · '+d.texto.slice(0,100))).join('')}</select></label>
        <label class="form-span">Responsável<select required name="responsavelId">${option('','Escolher responsável')}
          ${team.map(u=>option(u.id,u.nome+' · #'+u.id)).join('')}</select></label>
        <label>Prioridade<select name="prioridade">${choices(priorities,'NORMAL')}</select></label>
        <label>Prazo<input required type="date" name="prazo" min="${m.dia}" max="9998-12-31"></label>
      </div>
      <p class="form-error" role="alert"></p>
      <div class="form-actions">${close}<button class="btn primary">Atribuir tarefa</button></div>
    </form>
  </dialog>`;
}

export async function meetingView(ctx,id,heading) {
  const api=ctx.api, write=ctx.writer(), url='/reunioes/'+encodeURIComponent(id);
  const {reuniao:m,decisoes,tarefas,hoje}=await api.get(url);
  const edit=write && !m.concluido;
  const team=edit?await api.get('/reunioes/equipa'):[];
  const agenda=m.ordem?.trim();
  const finished=tarefas.filter(t=>t.estado==='CONCLUIDA').length;
  function task(t) {
    const late=t.estado!=='CONCLUIDA' && t.prazo<hoje;
    const owner=String(ctx.state.user.id)===String(t.responsavelId);
    return `<article class="meeting-task">
      <div><small class="${late?'cal-late':''}">${late?'Em atraso · ':''}${day(t.prazo)} · ${esc(t.responsavel)}</small>
        <strong>${esc(t.titulo)}</strong><small>Prioridade ${priorities[t.prioridade].toLowerCase()}${t.decisaoId?' · Decisão #'+t.decisaoId:''}</small></div>
      ${write||owner?`<select data-progress="${t.id}" aria-label="Estado de ${esc(t.titulo)}">${choices(states,t.estado)}</select>`:
        `<span>${states[t.estado]}</span>`}</article>`;
  }
  const html=`<div class="meeting">
    ${heading(`Reunião S&amp;OP #${m.id}`,esc(m.titulo),day(m.dia)+(m.hora?' · '+esc(m.hora)+' (Lisboa)':'')+(m.responsavel?' · '+esc(m.responsavel):''),
      `<button class="btn" data-pdf>Exportar ata em PDF</button>${write?`<button class="btn primary" data-complete>${m.concluido?'Reabrir reunião':'Concluir reunião'}</button>`:''}`)}
    <div class="meeting-row"><a href="#/calendario?dia=${m.dia}&amp;reunioes=1">← Voltar ao calendário</a>
      <span>${m.concluido?'Reunião concluída':'Reunião em aberto'} · ${finished} de ${tarefas.length} tarefas concluídas</span></div>
    <p role="alert" class="form-error"></p>
    <div class="meeting-layout">
      <section class="meeting-agenda"><h2>Ordem de trabalhos</h2>
        ${m.planoId?`<a href="#/plano/${m.planoId}">Plano #${m.planoId} ${icon('arrow',15)}</a>`:''}
        ${agenda?`<ol>${agenda.split('\n').filter(line=>line.trim()).map(line=>'<li>'+esc(line)+'</li>').join('')}</ol>`:'<p>Sem pontos registados.</p>'}
        ${m.notas?'<h3>Notas</h3><p>'+esc(m.notas)+'</p>':''}</section>
      <div><section>
        <div class="meeting-row"><h2>Decisões</h2>${edit?'<button class="btn small" data-add="decisoes">Registar decisão</button>':''}</div>
        ${decisoes.map(d=>`<article><small>#${d.id} · ${esc(d.autor)} · ${date(d.criadoEm)}</small><p>${esc(d.texto)}</p></article>`).join('')||'<p>Sem decisões registadas.</p>'}
      </section>
      <section><div class="meeting-row"><h2>Tarefas</h2>${edit?'<button class="btn small" data-add="tarefas">Atribuir tarefa</button>':''}</div>
        ${tarefas.map(task).join('')||'<p>Sem tarefas atribuídas.</p>'}
      </section></div>
    </div>
    ${edit?meetingForms(m,team,decisoes):''}
  </div>`;
  return {html,mount(main) {
    const root=main.querySelector('.meeting'), dialog=root.querySelector('dialog'), error=root.querySelector('[role=alert]');
    let busy=false, draft;
    async function run(action,refresh=true) {
      if (busy) return;
      const message=dialog?.open?dialog.querySelector('form:not([hidden]) [role=alert]'):error;
      busy=true;
      message.textContent='';
      root.querySelectorAll('button,select').forEach(el=>el.disabled=true);
      try {
        await action();
        if (refresh && root.isConnected) {
          dialog?.close();
          ctx.refreshInbox?.();
          await ctx.refreshRevision();
        }
      } catch(e) {message.textContent=e.message;}
      finally {
        busy=false;
        root.querySelectorAll('button,select').forEach(el=>el.disabled=false);
      }
    }
    if (dialog) {
      dialog.oncancel=e=>{if (busy) e.preventDefault();};
      dialog.onclose=()=>{if(!dialog.open) draft?.close();};
    }
    root.onclick=e=>{
      const button=e.target.closest('button');
      if (!button || busy) return;
      const d=button.dataset;
      if ('cancel' in d) dialog.close();
      if (d.add) {
        dialog.querySelector('h2').textContent=button.textContent;
        for (const form of dialog.querySelectorAll('form')) form.hidden=form.dataset.form!==d.add;
        draft?.close();
        const active=dialog.querySelector('form:not([hidden])');
        active.reset();
        draft=formDraft(ctx,active,'ata/'+m.id+'/'+d.add,m.versao);
        dialog.showModal();
        dialog.querySelector('form:not([hidden]) :is(input,textarea)').focus();
      }
      if ('pdf' in d) run(async()=>{
        const response=await api.request(url+'/ata.pdf');
        await api.saveFile(response,'NexoPlan-ata-'+m.id+'.pdf');
      },false);
      if ('complete' in d) run(()=>api.send('/agenda/'+m.id,{titulo:m.titulo,dia:m.dia,hora:m.hora,
        categoria:'REUNIAO',responsavel:m.responsavel,notas:m.notas,concluido:!m.concluido,versao:m.versao,
        planoId:m.planoId,ordem:m.ordem},'PUT'));
    };
    root.onsubmit=e=>{
      e.preventDefault();
      e.stopPropagation();
      const values=Object.fromEntries(new FormData(e.target));
      if (values.decisaoId==='') values.decisaoId=null;
      const submitted=draft;
      run(async()=>{
        await api.send(url+'/'+e.target.dataset.form,{...values,versao:m.versao});
        submitted?.clear();
      });
    };
    root.onchange=e=>{
      const field=e.target;
      const t=tarefas.find(row=>row.id===field.dataset.progress);
      if (!t) return;
      const estado=field.value;
      field.value=t.estado;
      run(()=>api.send(url+'/tarefas/'+t.id,{estado,versao:t.versao},'PUT'));
    };
  }};
}
