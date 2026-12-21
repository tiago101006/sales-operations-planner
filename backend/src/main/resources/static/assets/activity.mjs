import { esc, icon, role, empty } from './ui.mjs';

const zone = {timeZone:'Europe/Lisbon'};
const day = new Intl.DateTimeFormat('pt-PT',{...zone,day:'numeric',month:'long',year:'numeric'});
const time = new Intl.DateTimeFormat('pt-PT',{...zone,timeStyle:'medium',hourCycle:'h23'});
const sources = {
  Ciclos:['Ciclo','ciclos/'],
  'Importações':['Lote','lote/'], 'Previsões':['Previsão','previsao/'], Modelos:['Comparação','backtest/'],
  'Cenários':['Revisão','revisao/'], Planos:['Plano','plano/'], 'Monitorização':['Avaliação','avaliacao/'],
  'Análises':['Avaliação','analise/'], Capacidade:['Plano','capacidade/'], Stocks:['Plano','stocks/'],
  'Orçamento':['Plano','financeiro/'], 'Reuniões':['Reunião','calendario?reuniao='],
  Produtos:['Produto'], 'Calendário':['Compromisso'], Equipa:['Conta'], Conta:['Conta']
};
const labels = {PENDENTE:'Pendente',EM_CURSO:'Em curso',CONCLUIDA:'Concluída'};
const option = (value,title=value)=>`<option value="${esc(value)}">${esc(title)}</option>`;

function row(item) {
  const [type,route]=sources[item.area] || ['Registo'];
  const reference=type+' #'+item.referencia;
  const stamp=new Date(item.instante);
  const values=[['Antes',item.anterior],['Depois',item.novo]].filter(([,v])=>v!=null);
  return `<details class="activity-entry">
    <summary>
      <time datetime="${esc(item.instante)}">${time.format(stamp)}</time>
      <span class="activity-subject"><strong>${esc(item.acao)}</strong><small>${esc(reference)}</small></span>
      <span class="activity-area">${esc(item.area)}</span>
      <span class="activity-actor">${esc(item.autor)}</span>${icon('chevron',17)}
    </summary>
    <div class="activity-detail">
      <small>Registo ${esc(item.chave)} · Utilizador #${esc(item.autorId)}</small>
      ${item.detalhe?`<p>${esc(item.detalhe)}</p>`:''}
      ${values.length?`<dl>${values.map(([k,v])=>`<div><dt>${k}</dt><dd>${esc(Object.hasOwn(labels,v)?labels[v]:v)}</dd></div>`).join('')}</dl>`:''}
      ${route?`<a href="#/${route}${encodeURIComponent(item.referencia)}">Abrir registo de origem ${icon('arrow',14)}</a>`:''}
    </div>
  </details>`;
}

export function timeline(items) {
  let last='';
  return items.map(item=>{
    const current=day.format(new Date(item.instante));
    const header=last!==current?`<h3>${current}</h3>`:'';
    last=current;
    return header+row(item);
  }).join('');
}

export async function activityView(ctx,heading) {
  const {api,state}=ctx, admin=role(state.user,'ADMIN');
  const data=await api.get('/atividade');
  const html=`<div class="activity">
    ${heading('', 'Histórico de atividade',admin?'Atividade da equipa · Hora de Lisboa':'A minha atividade · Hora de Lisboa',
      '<button class="btn" data-reload>Atualizar</button><button class="btn primary" data-export>Exportar CSV</button>')}
    <form class="activity-filters">
      <label class="activity-search">Pesquisar<input type="search" name="q" maxlength="150" placeholder="Ação, referência ou texto"></label>
      ${admin?`<label>Utilizador<select name="autor">${option('','Toda a equipa')}${data.autores.map(u=>option(u.id,u.nome+' · #'+u.id)).join('')}</select></label>`:''}
      <label>Área<select name="area">${option('','Todas as áreas')}${data.areas.map(v=>option(v)).join('')}</select></label>
      <label>Ação<select name="acao">${option('','Todas as ações')}${data.acoes.map(v=>option(v)).join('')}</select></label>
      <label>Desde<input name="desde" type="date" min="1001-01-01" max="9998-12-31"></label>
      <label>Até<input name="ate" type="date" min="1001-01-01" max="9998-12-31"></label>
      <div class="actions"><button type="submit" class="btn primary">Pesquisar</button>
        <button type="button" class="btn link" data-clear>Limpar filtros</button></div>
    </form>
    <p class="form-error" role="alert"></p>
    <div class="activity-head"><h2>Atividade</h2><span role="status"></span></div>
    <div data-feed></div>
    <div class="activity-pages"><span></span><button class="btn small" data-prev>Anterior</button>
      <button class="btn small" data-next>Seguinte</button></div>
  </div>`;
  return {html,mount(main) {
    const root=main.querySelector('.activity'), find=s=>root.querySelector(s);
    const form=find('form'), message=find('[role=alert]'), feed=find('[data-feed]');
    let page=0, applied='', busy=false;
    function draw(result) {
      page=result.pagina;
      const pages=Math.ceil(result.total/result.tamanho);
      find('[role=status]').textContent=result.total+(result.total===1?' registo':' registos');
      feed.innerHTML=timeline(result.items)|| (applied
        ? empty('Sem registos para estes filtros','Experimenta outro intervalo de datas ou limpa os filtros.','','search')
        : empty('Ainda não há atividade','As alterações da equipa ficam registadas aqui.'));
      find('.activity-pages').hidden=pages<2;
      find('.activity-pages span').textContent='Página '+(page+1)+' de '+pages;
      find('[data-prev]').disabled=!page;
      find('[data-next]').disabled=page+1>=pages;
      find('[data-export]').disabled=!result.total;
    }
    function filters() {
      const query=new URLSearchParams();
      for (const [k,v] of new FormData(form)) if (v.trim()) query.set(k,v.trim());
      return query.toString();
    }
    async function run(destination,download=false) {
      if (busy || !form.reportValidity()) return;
      message.textContent='';
      if (form.elements.ate.value && form.elements.desde.value>form.elements.ate.value) {
        message.textContent='A data final deve ser igual ou posterior à inicial.';
        return;
      }
      const query=filters();
      if (query!==applied) destination=0;
      busy=true;
      root.setAttribute('aria-busy','true');
      try {
        if (download) {
          const response=await api.request('/atividade/exportacao.csv?'+query);
          await api.saveFile(response,'NexoPlan-atividade.csv');
        } else {
          const result=await api.get('/atividade?page='+destination+'&'+query);
          if (!root.isConnected) return;
          const changedPage=page!==destination;
          applied=query;
          draw(result);
          if (changedPage) find('.activity-head').scrollIntoView({block:'start'});
        }
      } catch(e) {message.textContent=e.message;}
      finally {busy=false;root.removeAttribute('aria-busy');}
    }
    form.onsubmit=e=>{e.preventDefault();e.stopPropagation();run(0);};
    find('[data-reload]').onclick=()=>run(page);
    find('[data-clear]').onclick=()=>{form.reset();run(0);};
    find('[data-prev]').onclick=()=>run(page-1);
    find('[data-next]').onclick=()=>run(page+1);
    find('[data-export]').onclick=()=>run(0,true);
    draw(data);
  }};
}
