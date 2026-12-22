import { autoDraft } from './drafts.mjs';
import { workingPlan, planLabel } from './planning-context.mjs';
import { esc, empty, month, monthRange, summaryNumber as num, icon, noPlan, nextLink } from './ui.mjs';
import { lineChart, mountMonthChart } from './monthly-chart.mjs';

const round = n => Math.round(n * 10000) / 10000;
// Use integer ten-thousandths before applying the percentage, as in the draft.
const scale = (base, change) => Math.round(Math.round(base * 10000) * (100 + change) / 100) / 10000;
const euro = new Intl.NumberFormat('pt-PT', { style: 'currency', currency: 'EUR' });
const signed = n => (n > 0 ? '+' : '') + num(n);

// Monthly deliveries arrive before demand. Unserved demand is lost, not backordered.
export function simulate(rows, { demand = 0, production = 0, delay = 0, period, days = 0 } = {}) {
  const opening = round(Number(rows[0].quantidade) * days / 30);
  let balance = opening, pending = 0, shortage = 0, total = 0, planned = 0, made = 0;
  const monthIndex = value => Number(value.slice(0, 4)) * 12 + Number(value.slice(5));
  const due = delay && period ? monthIndex(period) + delay : null;
  const months = rows.map(row => {
    const base = Number(row.quantidade);
    const needed = scale(base, demand);
    const output = scale(base, production);
    let received = output;
    if (delay && row.periodo === period) {
      pending = output;
      received = 0;
    } else if (pending && monthIndex(row.periodo) >= due) {
      received = round(received + pending);
      pending = 0;
    }
    const net = round(balance + received - needed);
    const missing = Math.max(0, -net);
    balance = Math.max(0, net);
    shortage += missing;
    planned += base;
    total += needed;
    made += output;
    return { period: row.periodo, base, needed, received, balance, missing };
  });
  return { ...rows[0], months, opening, pending, balance, shortage:round(shortage), planned:round(planned),
    total:round(total), made:round(made), first:months.find(m => m.missing > 0) };
}

const slider = (key, label, min, max) => `<label class="sim-slider">${label}<output data-value="${key}"></output>
  <input type="range" name="${key}" min="${min}" max="${max}" value="0" aria-label="${label}"></label>`;
const option = (value, label, selected = false) => `<option value="${esc(value)}" ${selected ? 'selected' : ''}>${esc(label)}</option>`;

export async function simulator(api, id, canSave, header, ctx = {api}) {
  const plans = await api.all('/planos');
  const plan = await workingPlan(ctx, plans, id);
  if (!plans.length) return header + noPlan(ctx,'Com um plano aprovado, podes testar alterações sem modificar o original.');
  if (!plan) return header + empty('Plano não encontrado','Escolhe outro plano publicado.',nextLink('simulador','Escolher plano'),'plan');
  const rows = await api.all('/planos/' + plan.id + '/linhas');
  if (!rows.length) return header + empty('Este plano não tem quantidades.');
  const grouped = new Map();
  for (const row of rows) {
    if (!grouped.has(row.produtoId)) grouped.set(row.produtoId, []);
    grouped.get(row.produtoId).push(row);
  }
  const products = [...grouped.values()].map(group => group.sort((a,b) => a.periodo.localeCompare(b.periodo)));
  const periods = [...new Set(rows.map(r => r.periodo))].sort();
  const html = header + `<section class="simulation">
    <div class="sim-source">
      <label>Plano de origem<select name="source">${plans.map(p => option(p.id, planLabel(p), p === plan)).join('')}</select></label>
      <span>${esc(monthRange(periods[0], periods.at(-1)))} · ${products.length} ${products.length === 1 ? 'produto' : 'produtos'}</span>
      <button type="button" class="btn link" data-reset>${icon('refresh',15)}Repor valores</button>
    </div>
    <div class="sim-layout">
      <aside class="sim-controls">
        <h2>Hipóteses</h2><p>Aplicam-se a todos os produtos.</p>
        ${slider('demand','Procura',-100,100)}
        ${slider('production','Produção',-100,100)}
        ${slider('days','Stock inicial',0,90)}
        ${slider('delay','Atraso do fornecedor',0,3)}
        <label>Entrega afetada<select name="period">${periods.map(p => option(p,month(p))).join('')}</select></label>
        <details><summary>Como funciona a simulação?</summary>
          <p>O plano define a procura e a produção de referência. O stock inicial equivale a dias da procura do primeiro mês, considerando 30 dias.</p>
          <p>O atraso transfere toda a entrega do mês escolhido. O stock passa para o mês seguinte. A procura por satisfazer conta como perdida.</p>
        </details>
      </aside>
      <div class="sim-analysis">
        <div class="sim-title"><h2>Impacto por produto</h2>
          <select aria-label="Produto" name="product">${products.map(([p],i) => option(i, p.produto + ' · ' + p.unidade)).join('')}</select>
        </div>
        <div class="sim-metrics" aria-live="polite"></div>
        <div class="sim-tabs" role="group" aria-label="Indicador do gráfico">
          <button type="button" aria-pressed="true">Procura</button><button type="button" aria-pressed="false">Entregas</button><button type="button" aria-pressed="false">Stock final</button>
        </div>
        <div class="sim-plot"></div>
        <div class="sim-advice"></div>
        <div class="sim-cost"><label>Custo de produção por unidade (€)<input type="number" min="0" max="999999999" step="0.0001" placeholder="Indica o custo" name="cost"></label><div></div></div>
      </div>
    </div>
    <section class="sim-risk"></section>
    ${canSave ? `<form class="sim-save"><h2>Guardar como cenário</h2>
      <p>O rascunho guarda a procura simulada de todos os produtos. A produção, o stock, o atraso e o custo do produto selecionado ficam nos pressupostos.</p>
      <div><label>Nome do cenário<input required maxlength="120" name="title" value="Simulação do plano #${esc(plan.id)}"></label>
      <button type="submit" class="btn primary">Guardar cenário</button></div><div class="form-error" role="alert"></div></form>` : ''}
  </section>`;
  return { html, mount: main => mountSimulator(main.querySelector('.simulation'), api, plan, products,ctx) };
}

function mountSimulator(root, api, plan, products,ctx) {
  const find = selector => root.querySelector(selector);
  const control = name => find(`[name="${name}"]`);
  const ranges = [...root.querySelectorAll('input[type=range]')];
  const tabs = [...root.querySelectorAll('.sim-tabs button')];
  const costs = new Map();
  const product = control('product'), cost = control('cost');
  const view = { hidden:new Set() };
  let settings, results, index = 0;
  const selected = () => results[Number(product.value)];

  function updateCosts() {
    const p = selected();
    const block = find('.sim-cost div');
    if (!cost.validity.valid || !cost.value) {
      block.textContent = cost.validity.valid ? 'Indica o custo deste produto para comparar os totais.' : 'Indica um custo válido, igual ou superior a zero.';
      return;
    }
    const original = p.planned * cost.valueAsNumber, next = p.made * cost.valueAsNumber;
    block.innerHTML = `Plano ${euro.format(original)} · Simulação ${euro.format(next)}<br>
      <strong>Variação ${next > original ? '+' : ''}${euro.format(next - original)}</strong>`;
  }
  function draw() {
    const p = selected(), unit = esc(p.unidade);
    const metric = (label, value, tone = '') => `<div class="${tone}"><small>${label}</small><strong>${num(value)} <small>${unit}</small></strong></div>`;
    find('.sim-metrics').innerHTML = metric('Procura do plano', p.planned) + metric('Procura simulada',p.total)
      + metric('Por satisfazer',p.shortage,p.shortage ? 'sim-bad' : 'sim-good') + metric('Stock final',p.balance);
    const plot = find('.sim-plot');
    plot.innerHTML = lineChart(p.months.map(m=>m.period), [
      {name:'Plano',values:p.months.map(m=>index === 2 ? p.opening : m.base)},
      {name:'Simulação',values:p.months.map(m=>m[['needed','received','balance'][index]])}
    ], tabs[index].textContent + ' · ' + p.produto, {axis:view});
    mountMonthChart(plot,view);
    const advice = p.first ? `Rutura em ${month(p.first.period)}. Para satisfazer toda a procura, antecipa ou acrescenta ${num(p.shortage)} ${unit} antes da primeira falta.`
      : p.balance > p.opening ? `Sobram ${num(p.balance - p.opening)} ${unit} além do stock inicial. Revê a produção dos últimos meses.`
      : p.balance < p.opening ? 'O stock inicial cobre a diferença. Confirma a reposição para o próximo período.' : 'A oferta cobre a procura sem consumir a reserva inicial.';
    find('.sim-advice').innerHTML = `<p class="info ${p.first ? 'warn' : ''}">${advice}${p.pending ? ` A entrega de ${num(p.pending)} ${unit} fica fora do período.` : ''}</p>`;
    updateCosts();
  }
  function calculate() {
    settings = { period:control('period').value };
    for (const input of ranges) {
      const n = settings[input.name] = input.valueAsNumber;
      const label = input.name === 'delay' ? n + (n === 1 ? ' mês' : ' meses') : input.name === 'days' ? n + (n === 1 ? ' dia' : ' dias') : signed(n) + '%';
      find(`[data-value="${input.name}"]`).textContent = label;
      input.setAttribute('aria-valuetext', label);
    }
    results = products.map(group => simulate(group,settings));
    const risks = results.map((p,i)=>({p,i})).filter(({p})=>p.first).sort((a,b)=>a.p.first.period.localeCompare(b.p.first.period));
    find('.sim-risk').innerHTML = `<h2>Risco de rutura <small>${risks.length} de ${products.length}</small></h2>` +
      (risks.length ? `<div>${risks.map(({p,i})=>`<button type="button" data-risk="${i}"><strong>${esc(p.produto)}</strong>${month(p.first.period)} · ${num(p.shortage)} ${esc(p.unidade)} em falta no total ${icon('arrow',14)}</button>`).join('')}</div>` : '<p>Sem ruturas previstas nestas condições.</p>');
    draw();
  }
  function changeProduct() {
    view.scale=null;
    cost.value = costs.get(product.value) || '';
    draw();
  }
  control('source').onchange = e => { location.hash = '/simulador/' + e.target.value; };
  product.onchange = changeProduct;
  for (const input of ranges) input.oninput = calculate;
  control('period').onchange = calculate;
  cost.oninput = () => { costs.set(product.value,cost.value); updateCosts(); };
  tabs.forEach((tab,i) => { tab.onclick = () => {
    index = i;
    view.scale=null;
    tabs.forEach(t=>t.setAttribute('aria-pressed',t === tab));
    draw();
  }; });
  find('.sim-risk').onclick = e => {
    const button = e.target.closest('[data-risk]');
    if (!button) return;
    product.value = button.dataset.risk;
    changeProduct();
    product.focus();
  };
  find('[data-reset]').onclick = () => {
    view.scale=null;
    ranges.forEach(input=>input.value = 0);
    control('period').selectedIndex = 0;
    costs.clear();
    cost.value = '';
    view.hidden.clear();
    if (control('title')) control('title').value=control('title').defaultValue;
    calculate();
    draft?.clear();
  };
  const form = find('.sim-save');
  if (form) form.onsubmit = async event => {
    event.preventDefault();
    event.stopPropagation();
    const button = form.querySelector('button'), error = form.querySelector('[role=alert]');
    if (button.disabled || !cost.reportValidity()) return;
    const name = control('title').value.trim();
    if (!name) { error.textContent = 'Indica o nome do cenário.'; return; }
    button.disabled = true;
    button.textContent = 'A guardar…';
    error.textContent = '';
    const p = selected();
    const description = `Plano #${plan.id}. Procura ${signed(settings.demand)}%, produção ${signed(settings.production)}%, stock inicial de ${settings.days} ${Number(settings.days) === 1 ? 'dia' : 'dias'}. `
      + (settings.delay ? `Entrega de ${month(settings.period)} com atraso de ${settings.delay} ${settings.delay === 1 ? 'mês' : 'meses'}.` : 'Sem atrasos.')
      + (cost.value ? ` Custo unitário de ${p.produto}: ${cost.value.replace('.', ',')} €.` : '');
    try {
      const result = await api.send('/cenarios',{ execucaoId:plan.execucaoId, planoOrigemId:plan.id, nome:name,
        tipo:'PERSONALIZADO', fator:((100 + settings.demand)/100).toFixed(2), pressupostos:{descricao:description} });
      draft?.clear();
      if (root.isConnected) location.hash = '/revisao/' + result.revisao.id;
    } catch (e) {
      error.textContent = e.message;
      button.disabled = false;
      button.textContent = 'Guardar cenário';
    }
  };
  calculate();
  const inputs=[...ranges,control('period'),control('title')].filter(Boolean);
  const draft=autoDraft(ctx,root,{
    scope:'simulador/'+plan.id,anchor:find('.sim-source'),fields:'[name]:not([name=source],[name=product])',
    read:()=>({
      fields:Object.fromEntries(inputs.map(f=>[f.name,f.value])),
      costs:Object.fromEntries([...costs].filter(([,v])=>v).map(([i,v])=>[products[i][0].produtoId,v])),
      product:products[product.value][0].produtoId
    }),
    valid:data=>data.fields && data.costs && products.some(([p])=>p.produtoId===data.product),
    apply:data=>{
      for(const f of inputs) f.value=data.fields[f.name]??f.defaultValue;
      costs.clear();
      products.forEach(([p],i)=>{
        if(p.produtoId===data.product) product.value=String(i);
        if(data.costs[p.produtoId]) costs.set(String(i),data.costs[p.produtoId]);
      });
      cost.value=costs.get(product.value)||'';
      view.scale=null;
      calculate();
    }
  });
}
