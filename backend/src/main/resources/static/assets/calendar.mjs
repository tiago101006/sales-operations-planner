import { formDraft } from './drafts.mjs';
import { meetingFields, prepareEditor, meetingHistory, meetingView } from './meetings.mjs';
import { stockEvents } from './stocks.mjs';
import { esc, icon, empty } from './ui.mjs';

const manual = { REUNIAO:'Reunião', PRAZO:'Prazo', ENTREGA:'Entrega', CAMPANHA:'Campanha', REVISAO:'Revisão' };
const automatic = { CICLO:'Etapa do ciclo', TAREFA:'Tarefa S&OP', STOCK:'Encomenda sugerida', LOTE:'Importação', PREVISAO:'Previsão', CENARIO:'Cenário', DECISAO:'Aprovação ou devolução', PLANO:'Plano publicado', AVALIACAO:'Avaliação' };
const labels = { ...manual, ...automatic };
const routes = { CICLO:'ciclos', STOCK:'stocks', LOTE:'lote', PREVISAO:'previsao', CENARIO:'revisao', DECISAO:'revisao', PLANO:'plano', AVALIACAO:'avaliacao' };
const option = ([key,label]) => `<option value="${key}">${label}</option>`;
const iso = date => date.toISOString().slice(0,10);
const formats = new Map();
const format = (day, options) => {
  const key = JSON.stringify(options);
  if (!formats.has(key)) formats.set(key, new Intl.DateTimeFormat('pt-PT',{timeZone:'UTC',...options}));
  return formats.get(key).format(new Date(day + 'T12:00:00Z'));
};
const readable = day => format(day,{day:'numeric',month:'long',weekday:'long'});
const compact = day => format(day,{day:'numeric',month:'short'});
const fold = text => text.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'');
const task = item => Object.hasOwn(manual,item.categoria);

export function calendarDays(month) {
  const first = new Date(month + '-01T12:00:00Z');
  const start = (first.getUTCDay()+6)%7;
  const last = new Date(first);
  last.setUTCMonth(last.getUTCMonth()+1,0);
  return Array.from({length:Math.ceil((start+last.getUTCDate())/7)*7},(_,i) =>
    iso(new Date(first.getTime()+(i-start)*86400000)));
}
export function taskStatus(item, today) {
  if (item.concluido) return 'Concluído';
  if (item.dia < today) return 'Em atraso';
  return item.dia === today ? 'Hoje' : 'Agendado';
}
function editor() {
  return `<dialog class="cal-dialog" aria-labelledby="cal-title">
    <div class="modal-head"><h2 id="cal-title">Novo compromisso</h2><button class="close" type="button" aria-label="Fechar" data-close>×</button></div>
    <form><div class="form-grid">
      <label class="form-span">Título<input name="titulo" required maxlength="120" pattern=".*\\S.*" autofocus placeholder="Ex.: Rever a previsão do próximo trimestre"></label>
      <label>Data<input name="dia" required type="date" min="1001-01-01" max="9998-12-31"></label>
      <label>Hora de Lisboa (opcional)<input type="time" name="hora"></label>
      <label class="form-span">Tipo<select name="categoria">${Object.entries(manual).map(option).join('')}</select></label>
      <label class="form-span">Responsável<input name="responsavel" maxlength="100" placeholder="Nome ou equipa (opcional)"></label>
      ${meetingFields()}
      <label class="form-span">Notas<textarea name="notas" maxlength="1000" placeholder="Informação para a equipa"></textarea></label>
      <label class="form-span"><input type="checkbox" name="concluido"> Concluído</label>
    </div>
    <div class="form-error" role="alert"></div>
    <div class="form-actions"><button type="button" class="btn danger" data-delete>Eliminar</button>
    <button type="button" class="btn" data-close>Cancelar</button><button type="submit" class="btn primary">Guardar</button></div></form>
  </dialog>`;
}

export async function calendar(ctx, id, params, heading) {
  if (params.has('reuniao') && ctx.internal()) return meetingView(ctx,params.get('reuniao'),heading);
  const requested = params.get('dia');
  const suggestions=ctx.internal()?await stockEvents(ctx.api):[];
  const load = async day => {
    const data=await ctx.api.get('/agenda' + (day ? '?dia=' + encodeURIComponent(day) : ''));
    data.eventos.push(...suggestions);
    return data;
  };
  let data = await load(requested);
  let selected = requested || data.hoje;
  if (id) {
    const target = data.tarefas.find(t=>String(t.id) === id);
    if (target) {
      selected = target.dia;
      if (!selected.startsWith(data.mes)) data = await load(selected);
    }
  }
  const write = ctx.writer();
  const types = ctx.internal() ? labels : {PLANO:labels.PLANO,AVALIACAO:labels.AVALIACAO};
  const add = write ? `<button type="button" class="btn primary" data-new>${icon('plus',16)}Novo compromisso</button>` : '';
  const html = `<div class="cal">
    ${heading('', 'Calendário de planeamento', '', (ctx.internal() ? '<button class="btn" data-meetings aria-pressed="false">Reuniões S&amp;OP</button>' : '') + add)}
    <div class="cal-tools">
      <div class="cal-month"><button class="btn icon-button" data-shift="-1" aria-label="Mês anterior">${icon('chevron',17)}</button>
        <h2></h2><button class="btn icon-button" data-shift="1" aria-label="Mês seguinte">${icon('chevron',17)}</button>
        <button class="btn small" data-today>Hoje</button></div>
      <div class="cal-filters">
        <input type="search" aria-label="Pesquisar no calendário" placeholder="Pesquisar neste mês">
        <select aria-label="Tipo de evento"><option value="">Todos os tipos</option>${Object.entries(types).map(option).join('')}</select>
        <div class="cal-mode"><button aria-pressed="true" data-mode="month">Mês</button><button aria-pressed="false" data-mode="list">Lista</button></div>
      </div>
    </div>
    <p class="form-error" role="alert"></p>
    ${ctx.internal()?'<section class="meeting-history" hidden></section>':''}
    <div class="cal-layout"><section aria-label="Eventos do mês" class="cal-body"></section>
      <aside class="cal-side"></aside></div>
    ${write ? editor() : ''}
  </div>`;
  return {html,mount: main=>mount(main.querySelector('.cal'),ctx,data,selected,load,params.has('reunioes'))};
}

function mount(root,ctx,data,selected,load,showMeetings) {
  const find = s=>root.querySelector(s);
  const body = find('.cal-body'), aside = find('.cal-side');
  const search = find('input[type=search]'), filter = find('.cal-filters select');
  const dialog = find('dialog'), error = find('.cal-tools + p');
  const historyPanel=find('.meeting-history');
  const refreshHistory=historyPanel && meetingHistory(historyPanel,ctx.api);
  const prepare=dialog && prepareEditor(dialog.querySelector('form'),ctx.api);
  if (showMeetings && historyPanel) filter.value='REUNIAO';
  let list = false, busy = false, current;
  const events = () => [...data.tarefas,...data.eventos].filter(e=>e.dia.startsWith(data.mes)
    && (!filter.value || filter.value === e.categoria)
    && fold([e.titulo,e.responsavel,e.notas,labels[e.categoria]].join(' ')).includes(fold(search.value.trim())))
    .sort((a,b)=>a.dia.localeCompare(b.dia) || (a.hora||'').localeCompare(b.hora||''));

  function entry(e) {
    if (e.categoria==='TAREFA') return `<a class="cal-event" href="#/calendario?reuniao=${esc(e.id)}">
      <small>Tarefa S&amp;OP</small><strong>${esc(e.titulo)} ${icon('arrow',14)}</strong></a>`;
    if (!task(e)) return `<a class="cal-event" href="#/${routes[e.categoria]}/${esc(e.id)}">
      <small>${labels[e.categoria]}${e.hora?' · '+esc(e.hora):''}</small><strong>${esc(e.titulo)} ${icon('arrow',14)}</strong></a>`;
    const state = taskStatus(e,data.hoje);
    return `<article class="cal-event">
      <small>${labels[e.categoria]} · ${e.hora ? esc(e.hora)+' · ' : ''}<b class="${state === 'Em atraso' ? 'cal-late' : ''}">${state}</b></small>
      <strong>${esc(e.titulo)}</strong>${e.responsavel ? `<span>${esc(e.responsavel)}</span>` : ''}
      ${e.notas ? `<p>${esc(e.notas)}</p>` : ''}
      ${e.categoria==='REUNIAO'?`<a class="btn small" href="#/calendario?reuniao=${esc(e.id)}">Abrir reunião ${icon('arrow',14)}</a>`:''}
      ${dialog ? `<div class="actions"><button class="btn small" data-done="${esc(e.id)}">${e.concluido ? 'Reabrir' : 'Concluir'}</button>
        <button class="btn small link" data-edit="${esc(e.id)}">Editar</button></div>` : ''}</article>`;
  }
  function draw() {
    find('[data-meetings]')?.setAttribute('aria-pressed', String(filter.value === 'REUNIAO'));
    if (historyPanel) {
      const shown=filter.value==='REUNIAO';
      if (shown && historyPanel.hidden) refreshHistory();
      historyPanel.hidden=!shown;
    }
    const filtered = filter.value || search.value.trim();
    const clear = '<button type="button" class="btn small" data-clear-calendar>Limpar filtros</button>';
    const all = events();
    const groups = new Map();
    for (const e of all) {
      if (!groups.has(e.dia)) groups.set(e.dia,[]);
      groups.get(e.dia).push(e);
    }
    const title = format(selected,{month:'long',year:'numeric'});
    find('.cal-month h2').textContent = title[0].toUpperCase()+title.slice(1);
    root.querySelectorAll('[data-mode]').forEach(b=>b.setAttribute('aria-pressed',(b.dataset.mode==='list')===list));
    if (list) {
      body.innerHTML = [...groups].map(([d,items])=>`<section class="cal-list-day"><h3>${readable(d)}</h3><div>${items.map(entry).join('')}</div></section>`).join('')
        || (filtered ? empty('Sem eventos para estes filtros','',clear,'search')
          : empty('Sem eventos neste mês',dialog?'Usa «Novo compromisso» para agendar uma reunião ou uma tarefa.':'Escolhe outro mês para consultar a agenda.', '', 'calendar'));
    } else {
      body.innerHTML = `<div class="cal-grid">${['Seg','Ter','Qua','Qui','Sex','Sáb','Dom'].map(s=>`<span>${s}</span>`).join('')}
        ${calendarDays(data.mes).map(day=>{
          const items = groups.get(day)||[], outside = !day.startsWith(data.mes);
          return `<button class="cal-day ${outside?'outside':''}" data-day="${day}" aria-pressed="${day===selected}"
            ${day===data.hoje?'aria-current="date"':''}>
            <span class="visually-hidden">${readable(day)}${outside?'':', '+items.length+(items.length===1?' evento':' eventos')}</span>
            <b aria-hidden="true">${Number(day.slice(-2))}</b>${items.slice(0,2).map(e=>`<span class="cal-chip ${task(e)?e.concluido?'complete':'planned':'record'}" title="${esc(e.titulo)}">${esc(e.titulo)}</span>`).join('')}
            ${items.length>2 ? `<small>+${items.length-2}</small>` : ''}</button>`;
        }).join('')}</div><div class="cal-key"><span>Registo</span>${ctx.internal()?'<span>Compromisso</span><span>Concluído</span>':''}<small>Hora de Lisboa</small></div>`;
    }
    const pending = data.tarefas.filter(e=>!e.concluido && e.dia<=iso(new Date(Date.parse(data.hoje)+7*86400000)));
    const dayItems = groups.get(selected)||[];
    aside.innerHTML = (list ? `<h2>${all.length} ${all.length===1?'evento':'eventos'}</h2><p>${title}</p>` :
      `<div aria-live="polite"><small>${format(selected,{weekday:'long'})}</small><h2>${format(selected,{day:'numeric',month:'long'})}</h2>
      ${dayItems.map(entry).join('') || (filtered ? '<p>Sem eventos para este dia com os filtros atuais.</p>'+clear : '<p>Sem eventos para este dia.</p>')}</div>
      ${dialog ? '<button class="btn link" data-new>+ Adicionar neste dia</button>':''}`)
      + (pending.length ? `<section class="cal-pending"><h3>Prazos da equipa</h3><small>Em atraso e nos próximos 7 dias</small>
        ${pending.map(e=>`<button data-jump="${e.dia}"><b class="${e.dia<data.hoje?'cal-late':''}">${compact(e.dia)}</b>${esc(e.titulo)}</button>`).join('')}</section>` : '');
  }

  async function go(day, refresh=false) {
    if (busy) return;
    busy=true;
    error.textContent='';
    try {
      if (refresh || !day.startsWith(data.mes)) data=await load(day);
      if (!root.isConnected) return;
      selected=day;
      history.replaceState(history.state,'','#/calendario?dia='+day);
      draw();
    } catch(e) { error.textContent=e.message; }
    finally { busy=false; }
  }

  let draft;
  async function edit(item) {
    draft?.close();
    busy=true;
    current=item;
    const form=dialog.querySelector('form');
    form.reset();
    find('#cal-title').textContent=item?'Editar compromisso':'Novo compromisso';
    find('[data-delete]').hidden=!item;
    find('dialog [role=alert]').textContent='';
    form.elements.dia.value=selected;
    if (item) {
      for (const key of ['titulo','dia','hora','categoria','notas','responsavel']) form.elements[key].value=item[key];
      form.elements.concluido.checked=item.concluido;
    }
    try {
      await prepare(item);
      if(!root.isConnected) return;
      if(!item || item.categoria==='REUNIAO') {
        draft=formDraft(ctx,form,'agenda/'+(item?.id??'nova'),item?.versao,()=>form.elements.categoria.onchange());
      } else draft=null;
      dialog.showModal();
    } finally {busy=false;}
  }
  async function save(item,values,remove=false) {
    if (busy) return;
    const message=dialog.open ? find('dialog [role=alert]') : error;
    message.textContent='';
    busy=true;
    try {
      const path='/agenda'+(item?'/'+item.id:'')+(remove?'?versao='+item.versao:'');
      await ctx.api.send(path,remove ? null : {...values,versao:item?.versao??0},remove?'DELETE':item?'PUT':'POST');
      if (!root.isConnected) return;
      if (dialog.open) {draft?.clear();dialog.close();}
      ctx.refreshInbox?.();
      search.value=filter.value='';
      if (historyPanel) historyPanel.hidden=true;
      busy=false;
      await go(values.dia,true);
      if (!remove && values.categoria==='REUNIAO') {
        filter.value='REUNIAO';
        draw();
      }
    } catch(e) { message.textContent=e.message; }
    finally { busy=false; }
  }
  if (dialog) {
    dialog.querySelector('form').onsubmit=e=>{
      e.preventDefault();
      e.stopPropagation();
      const values=Object.fromEntries(new FormData(e.target));
      if (values.categoria==='REUNIAO') {
        if (e.target.elements.planoId.disabled || find('[data-generate]').disabled) {
          find('dialog [role=alert]').textContent='Aguarda até os dados do plano estarem disponíveis.';
          return;
        }
        values.planoId=values.planoId||null;
      } else {
        delete values.planoId;
        delete values.ordem;
      }
      values.concluido=!!values.concluido;
      values.hora=values.hora||null;
      save(current,values);
    };
    dialog.oncancel=e=>{ if(busy)e.preventDefault(); };
    dialog.onclose=()=>{if(!dialog.open) draft?.close();};
  }
  search.oninput=filter.onchange=draw;
  root.addEventListener('click',async e=>{
    const button=e.target.closest('button');
    if (!button || busy) return;
    const d=button.dataset;
    if ('clearCalendar' in d) {
      search.value=filter.value='';
      draw();
      search.focus();
      return;
    }
    if ('meetings' in d) {
      filter.value = filter.value === 'REUNIAO' ? '' : 'REUNIAO';
      draw();
    }
    if (d.mode) { list=d.mode==='list'; draw(); }
    if (d.shift) {
      const date=new Date(data.mes+'-01T12:00:00Z');
      date.setUTCMonth(date.getUTCMonth()+Number(d.shift));
      await go(iso(date));
    }
    if ('today' in d) await go(data.hoje);
    if (d.day || d.jump) {
      if (d.jump) { list=false; search.value=filter.value=''; }
      const day=d.day||d.jump;
      await go(day);
      find(`[data-day="${day}"]`)?.focus({preventScroll:true});
      if (matchMedia('(max-width:760px)').matches) aside.scrollIntoView({block:'nearest'});
    }
    if ('new' in d) edit(null);
    if ('close' in d) dialog.close();
    if ('delete' in d && confirm('Eliminar este compromisso da agenda da equipa?')) save(current,current,true);
    if (d.edit || d.done) {
      const item=data.tarefas.find(t=>String(t.id)===(d.edit||d.done));
      if (d.edit) edit(item);
      else {
        const {titulo,notas,responsavel,categoria,dia,hora,concluido}=item;
        save(item,{titulo,notas,responsavel,categoria,dia,hora,concluido:!concluido});
      }
    }
  });
  draw();
}
