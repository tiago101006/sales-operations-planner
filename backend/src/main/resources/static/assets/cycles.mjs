import { esc, icon, date, empty } from './ui.mjs';

const monthName = value => {
  const name=new Date(value+'-01T12:00Z').toLocaleDateString('pt-PT',{month:'long',year:'numeric',timeZone:'UTC'});
  return name[0].toUpperCase()+name.slice(1);
};
const day=value=>value.split('-').reverse().join('/');
const late=(s,today)=>!s.feita && s.prazo<today;
const option=(id,text,current)=>`<option value="${esc(id)}" ${id===current?'selected':''}>${esc(text)}</option>`;
const button=(key,text,style='')=>`<button type="button" class="btn ${style}" data-cycle="${key}">${text}</button>`;

function nextMonth(board) {
  const taken=new Set(board.ciclos.map(c=>c.mes));
  const month=new Date(board.hoje.slice(0,7)+'-01T12:00Z');
  while(taken.has(month.toISOString().slice(0,7))) month.setUTCMonth(month.getUTCMonth()+1);
  return month.toISOString().slice(0,7);
}

export function progress({etapas,hoje}) {
  const done=etapas.filter(s=>s.feita).length;
  const pending=etapas.filter(s=>!s.feita).sort((a,b)=>a.prazo.localeCompare(b.prazo));
  return {done,total:etapas.length,percent:etapas.length?Math.round(done*100/etapas.length):0,
    overdue:pending.filter(s=>late(s,hoje)).length,next:pending[0]};
}
const bar=p=>`<progress aria-label="Progresso do ciclo" max="${p.total}" value="${p.done}">${p.percent}%</progress>`;

export function cycleSummary(board, strategic=false) {
  const c=board.ciclo;
  if (!c) return '';
  const p=progress(board);
  if (strategic) return cycleCard(board,p);
  return `<a class="cycle-strip${c.encerradoEm?' is-closed':''}" href="#/ciclos/${c.id}">
    <strong>${icon('calendar',17)} Ciclo S&amp;OP · ${monthName(c.mes)}</strong>
    ${bar(p)}<b>${p.done} de ${p.total} etapas</b>
    <span class="${p.overdue?'cycle-late':''}">${c.encerradoEm?'Encerrado':p.overdue?p.overdue+' em atraso':
      p.next?esc(p.next.titulo)+' · '+day(p.next.prazo):'Pronto a encerrar'}</span>${icon('arrow',16)}</a>`;
}

function cycleCard({ciclo:c,etapas,hoje},p) {
  const heading=c.encerradoEm?'Ciclo <em>encerrado</em>':p.overdue
    ? (p.overdue===1?'1 etapa':p.overdue+' etapas')+' <em>em atraso</em>'
    : p.next?'Ciclo <em>em curso</em>':'Pronto a <em>encerrar</em>';
  const pending=etapas.filter(s=>!s.feita && (!p.overdue || late(s,hoje))).sort((a,b)=>a.prazo.localeCompare(b.prazo));
  const symbols=['upload','trend','factory','box','chart','people','check'];
  const tasks=pending.slice(0,4).map(s=>{
    const {path}=stageTarget(s,c);
    return `<li><a href="#/${esc(path)}">${icon(symbols[s.ordem-1],18)}
      <span>${esc(s.titulo)}${p.overdue?'':' <small>'+day(s.prazo)+'</small>'}</span>${icon('chevron',16)}</a></li>`;
  }).join('');
  return `<section class="cycle-strip cycle-card" aria-label="Ciclo mensal de S&amp;OP">
    <div><p>${icon('calendar',19)} ${monthName(c.mes)}</p>
      <h2>${heading}</h2>
      <div class="cycle-completion">${p.done} de ${p.total} etapas concluídas <b>${p.percent}%</b></div>${bar(p)}</div>
    ${tasks?`<ul aria-label="${p.overdue?'Etapas em atraso':'Próximas etapas'}">${tasks}</ul>`:''}
    <a class="btn" href="#/ciclos/${esc(c.id)}">Abrir ciclo de S&amp;OP ${icon('arrow',18)}</a></section>`;
}

function stageTarget(s,c) {
  const plan=c.planoId;
  const [route,label,reason]=[
    [c.loteId?'lote/'+c.loteId:'importacoes','Dados','Associa um histórico validado.'],
    [c.previsaoId?'previsao/'+c.previsaoId:'previsoes','Previsão','Associa uma previsão concluída.'],
    ['capacidade','Capacidade','Guarda uma simulação de capacidade.'],
    ['stocks','Stocks','Define as regras de todos os produtos.'],
    ['financeiro','Orçamento','Guarda o orçamento do plano.'],
    [c.reuniaoId?'calendario?reuniao='+c.reuniaoId:'calendario','Reunião','Associa uma reunião e conclui-a no calendário.'],
    [plan?'plano/'+plan:'cenarios',plan?'Plano':'Cenários','Associa um plano aprovado e publicado.']
  ][s.ordem-1];
  const operation=s.ordem>=3 && s.ordem<=5;
  const path=operation?(plan?route+'/'+plan:'planos'):route;
  return {path,label:operation&&!plan?'Planos':label,reason:operation&&!plan?'Associa um plano publicado.':reason};
}

function stage(s,c,today,editable) {
  const {path,label,reason}=stageTarget(s,c);
  const delayed=late(s,today);
  return `<li class="cycle-row ${s.feita?'is-done':''}">
    <span class="cycle-number">${s.feita?icon('check',17):'0'+s.ordem}</span>
    <div><h3>${esc(s.titulo)}</h3>
      ${!s.feita?`<small>${reason}</small>`:''}
      ${s.ordem===7 && s.feita && c.planoId && !c.encerradoEm?'<small>Plano associado já aprovado. O ciclo continua aberto.</small>':''}
      ${s.nota?`<p>${esc(s.nota)}</p>`:''}</div>
    <span>${esc(s.responsavel)}<small class="${delayed?'cycle-late':''}">${day(s.prazo)}${delayed?' · Em atraso':''}</small></span>
    <span class="cycle-state ${s.iniciada && !s.feita?'started':''}">${s.feita?'Concluída':s.iniciada?'Em curso':'Pendente'}</span>
    <div class="actions"><a class="btn link small" href="#/${path}">${label} ${icon('arrow',14)}</a>
    ${editable?button(s.ordem,'Editar<span class="cycle-sr"> '+esc(s.titulo)+'</span>','small'):''}</div></li>`;
}

function boardHtml(board,manager,user) {
  const {ciclo:c,ciclos,etapas,hoje}=board;
  if (!c) return empty('Ainda não há ciclos mensais',manager
    ? 'Usa «Novo ciclo» para distribuir as sete etapas pela equipa.'
    : 'O ciclo aparece aqui quando a equipa de planeamento o criar.', '', 'calendar');
  const p=progress(board);
  const closed=!!c.encerradoEm;
  const refs=[['Lote',c.loteId,'lote/'],['Previsão',c.previsaoId,'previsao/'],['Plano',c.planoId,'plano/'],['Reunião',c.reuniaoId,'calendario?reuniao=']].filter(([,id])=>id);
  return `<div class="cycle-tools">
    <label>Ciclo mensal<select data-month>${ciclos.map(x=>option(x.id,monthName(x.mes)+(x.encerradoEm?' · Encerrado':''),c.id)).join('')}</select></label>
    <div class="actions">${refs.map(([name,id,path])=>`<a href="#/${path}${id}">${name} #${id}</a>`).join('')}
    ${manager&&!closed?button('links','Associar registos'):''}</div></div>
    <section class="cycle-focus">
      <div><span>${closed?'Encerrado':'Progresso mensal'}</span><strong>${p.percent}%</strong></div>
      <div><b>${p.done} de ${p.total} etapas concluídas</b>${bar(p)}</div>
      <div><span>${p.overdue?p.overdue+' em atraso':closed?'Encerrado por '+esc(c.encerradoPor):'Próximo passo'}</span>
        <b>${p.next?esc(p.next.titulo):closed?date(c.encerradoEm):'Encerrar o ciclo'}</b>
        ${p.next?`<span>${esc(p.next.responsavel)} · ${day(p.next.prazo)}</span>`:''}</div>
      ${!closed&&!p.next&&manager?button('close','Encerrar ciclo'):''}
    </section>
    <div class="cycle-title"><h2>Etapas do ciclo</h2><a href="#/calendario?dia=${c.mes}-01">${icon('calendar',16)} Calendário</a></div>
    <ol class="cycle-steps">${etapas.map(s=>stage(s,c,hoje,!closed&&(manager||String(user.id)===s.responsavelId))).join('')}</ol>`;
}

function links(c,opts) {
  return `<div class="form-span origin-types" role="group" aria-label="Tipo de origem">
    ${['Todos','Planos','Previsões','Lotes'].map((label,i)=>`<button type="button" class="btn small" data-type="${i}" aria-pressed="${i===0}">${label}</button>`).join('')}
    </div>
    <label class="form-span">Pesquisar origem<input type="search" placeholder="Número, nome ou data" data-origin-search></label>
    <label class="form-span">Registo de origem<select name="origem"></select></label>
    <div class="form-span origin-preview" role="status"></div>
    <label class="form-span">Reunião executiva<select name="reuniaoId"><option value="">Sem reunião associada</option>
      ${opts.reunioes.map(x=>option(x.id,x.nome+(x.planoId?' · Plano #'+x.planoId:''),c.reuniaoId)).join('')}</select></label>`;
}

function mountOrigins(form,c,opts) {
  const sources=[['planoId','Plano',opts.planos],['previsaoId','Previsão',opts.previsoes],['loteId','Lote',opts.lotes]];
  const rows=sources.flatMap(([field,label,items],i)=>items.map(item=>({
    ...item, field, type:i+1, value:field+':'+item.id, text:label+' #'+item.id+' · '+item.nome
  })));
  const source=form.elements.origem, meeting=form.elements.reuniaoId;
  const buttons=form.querySelectorAll('[data-type]'), search=form.querySelector('[data-origin-search]');
  const preview=form.querySelector('.origin-preview');
  const normalise=s=>s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().trim();
  let selected=rows.find(item=>item.id===c[item.field]), type=0;
  function showSelection() {
    const plan=selected?.field==='planoId'?selected.id:null;
    const chain=[selected?.loteId && 'Lote #'+selected.loteId,
      selected?.previsaoId && 'Previsão #'+selected.previsaoId,plan && 'Plano #'+plan].filter(Boolean);
    preview.textContent=chain.join(' › ') || 'Sem registo associado';
    const note=document.createElement('small');
    note.textContent='Ao guardar, o progresso é recalculado. O ciclo permanece aberto.';
    preview.append(note);
    const linked=opts.reunioes.find(x=>x.id===meeting.value)?.planoId;
    meeting.setCustomValidity(linked && linked!==plan?'Escolhe uma reunião deste plano ou uma reunião sem plano.':'');
    if(linked && linked!==plan) {
      note.textContent='A reunião selecionada pertence a outro plano. Escolhe outra reunião ou remove a associação.';
    }
  }
  function filter() {
    const needle=normalise(search.value);
    const matches=rows.filter(item=>(!type||type===item.type) && normalise(item.text).includes(needle));
    // Filtering alone never changes or removes an existing association.
    const options=matches.map(item=>option(item.value,item.text,selected?.value)).join('');
    const current=selected&&!matches.includes(selected)?option(selected.value,'Atual · '+selected.text,selected.value):'';
    source.innerHTML='<option value="">Sem registo associado</option>'+current+options;
    const hint=form.querySelector('[data-origin-count]');
    hint.textContent=matches.length===1?'1 resultado':matches.length+' resultados';
  }
  search.insertAdjacentHTML('afterend','<small data-origin-count role="status"></small>');
  search.oninput=filter;
  search.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();source.focus();}};
  for(const button of buttons) button.onclick=()=>{
    type=Number(button.dataset.type);
    for(const item of buttons) item.setAttribute('aria-pressed',String(item===button));
    filter();
  };
  source.onchange=()=>{
    selected=rows.find(item=>item.value===source.value);
    showSelection();
  };
  meeting.onchange=showSelection;
  filter();
  showSelection();
}

function editor(step,manager,opts) {
  return `${manager?`<label>Responsável<select required name="responsavelId"><option value="">Escolher responsável</option>
      ${opts.equipa.map(x=>option(x.id,x.nome,step.responsavelId)).join('')}</select></label>
    <label>Prazo<input required type="date" name="prazo" value="${step.prazo}"></label>`:''}
    ${!step.feita?`<label class="form-span"><input type="checkbox" name="iniciada" ${step.iniciada?'checked':''}> Em curso</label>`:''}
    <label class="form-span">Nota da equipa<textarea name="nota" rows="3" maxlength="500">${esc(step.nota)}</textarea></label>
    <small class="form-span">A conclusão é automática e depende dos registos associados ao ciclo.</small>`;
}

export async function cycleView(ctx,heading,id) {
  const manager=ctx.writer();
  const board=await ctx.api.get('/ciclos'+(id?'/'+encodeURIComponent(id):''));
  const c=board.ciclo;
  const actions=`<button class="btn" data-action="refresh">${icon('refresh',15)} Atualizar</button>`+
    (manager?button('create',icon('plus',15)+' Novo ciclo','primary'):'');
  return {html:heading('','Ciclos S&amp;OP','',actions)+`<div class="cycles">
    ${boardHtml(board,manager,ctx.state.user)}<dialog aria-labelledby="cycle-caption"></dialog></div>`,
    mount(root) {
      const area=root.querySelector('.cycles'),dialog=area.querySelector('dialog');
      const select=area.querySelector('[data-month]');
      if(select) select.onchange=()=>{location.hash='#/ciclos/'+select.value;};
      root.querySelectorAll('[data-cycle]').forEach(btn=>btn.onclick=async()=>{
        const key=btn.dataset.cycle;
        const step=board.etapas.find(s=>String(s.ordem)===key);
        const title=step?.titulo||{links:'Associar registos',create:'Novo ciclo mensal',close:'Encerrar ciclo'}[key];
        dialog.innerHTML=`<div class="modal-head"><h2 id="cycle-caption">${esc(title)}</h2><button class="close" aria-label="Fechar">×</button></div><form><div class="form-grid">A carregar…</div><p role="alert"></p></form>`;
        dialog.querySelector('button').onclick=()=>dialog.close();
        dialog.showModal();
        const form=dialog.querySelector('form'),error=form.querySelector('p');
        try {
          const opts=manager&&(step||key==='links')?await ctx.api.get('/ciclos/opcoes'):null;
          if(!form.isConnected||!dialog.open)return;
          const fields=step?editor(step,manager,opts):key==='links'?links(c,opts):key==='create'?
            `<label class="form-span">Mês do ciclo<input type="month" required name="mes" pattern="[0-9]{4}-(0[1-9]|1[0-2])" value="${nextMonth(board)}"></label>
             <small class="form-span">As etapas ficam inicialmente a teu cargo, com prazos distribuídos pelo mês. Podes alterá-los em cada etapa.</small>`:
            `<p class="form-span">O ciclo de ${monthName(c.mes)} ficará disponível apenas para consulta. Esta ação é definitiva.</p>`;
          form.querySelector('.form-grid').innerHTML=fields;
          form.insertAdjacentHTML('beforeend',`<div class="form-actions"><button type="button" class="btn">Cancelar</button>
            <button type="submit" class="btn primary">${key==='create'?'Criar ciclo':key==='close'?'Encerrar ciclo':'Guardar'}</button></div>`);
          form.querySelector('.form-actions button').onclick=()=>dialog.close();
          if(key==='links') mountOrigins(form,c,opts);
          if(key!=='close') form.dataset.keySave='';
        } catch(e) {form.querySelector('.form-grid').textContent='';error.textContent=e.message;return;}
        form.onsubmit=async e=>{
          e.preventDefault();e.stopPropagation();
          if(form.inert)return;
          const v=Object.fromEntries(new FormData(form));
          let path='/ciclos', method='POST', body={versao:c?.versao};
          if(key==='create')body={mes:v.mes};
          else {
            path+='/'+c.id;
            if(key==='close')path+='/encerrar';
            else {
              method='PUT';
              if(step){
                path+='/etapas/'+step.ordem;
                Object.assign(body,{responsavelId:v.responsavelId||step.responsavelId,prazo:v.prazo||step.prazo,
                  iniciada:step.feita?step.iniciada:!!v.iniciada,nota:v.nota});
              } else {
                path+='/origem';
                const [field,value]=v.origem.split(':');
                if(field)body[field]=value;
                body.reuniaoId=v.reuniaoId||null;
              }
            }
          }
          form.inert=true;
          try {
            const created=await ctx.api.send(path,body,method);
            ctx.refreshInbox?.();
            if(!area.isConnected)return;
            dialog.close();
            if(created)location.hash='#/ciclos/'+created.id;
            else await ctx.refreshRevision();
          } catch(err){error.textContent=err.message;}
          finally{form.inert=false;}
        };
      });
    }};
}
