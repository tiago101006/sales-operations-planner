import { button, esc, icon, label, panel, pager, percent, quantity, summaryNumber, summaryPercent, table } from './ui.mjs';

const lead = n => n === 1 ? '1 mês' : `${n} meses`;
const verdict = r => r.metodo ? label(r.metodo) : r.estado === 'EMPATE' ? 'Empate' : 'Dados insuficientes';
const reduction = r => Number(r.reducaoMaePercentagem) < .01 ? 'menos de 0,01%' : summaryPercent(r.reducaoMaePercentagem);

export function forecastPreset(test, group) {
  const method = group.recomendacao.metodo;
  if (!method || !group.ultimoMesDisponivel) return null;
  const parameters = method === 'MEDIA_MOVEL'
    ? { janela: test.parametros.janelaMediaMovel, multiplosPassos: 'RECURSIVO' }
    : { variante: 'AAN', historicoMeses: test.parametros.historicoEtsMeses, recurso: 'SEM_RECURSO' };
  return {
    loteHistoricoId: test.loteHistoricoId, tipoSerie: test.tipoSerie, produtoId: group.produtoId,
    horizonteMeses: group.horizonte, metodo: method, parametros: parameters
  };
}

function errorChart(group) {
  const m = group.metricas;
  if (!m.paresComparaveis) {
    const missing = [['Realizado', m.realizadosEmFalta], ['Média Móvel', m.semPrevisaoMediaMovel], ['ETS', m.semPrevisaoEts]];
    return `<div class="model-bars"><h3>Dados em falta</h3>${missing.filter(([, count]) => count)
      .map(([name, count]) => `<p>${name} <strong>${count} de ${m.candidatos} meses</strong></p>`).join('')}
      <small>Consulta as células da simulação para identificar os meses em falta.</small></div>`;
  }
  const max = Math.max(Number(m.maeMediaMovel), Number(m.maeEts));
  const sameDisplay = summaryNumber(m.maeMediaMovel) === summaryNumber(m.maeEts);
  const bar = (name, value, series) => {
    const width = max ? Number(value) / max * 100 : 0;
    return `<div class="model-bar"><p>${name}<strong>${sameDisplay ? quantity(value) : summaryNumber(value)} ${esc(group.unidade)}</strong></p>
      <svg width="100%" height="12" aria-hidden="true"><rect width="100%" height="12" rx="4" fill="var(--line)"/>
      <rect class="model-fill" width="${width}%" height="12" rx="4" fill="var(--series${series})"/></svg></div>`;
  };
  return `<figure class="model-bars"><figcaption>Erro médio absoluto (MAE)</figcaption>
    ${bar('Média Móvel', m.maeMediaMovel, 0)}${bar('ETS', m.maeEts, 1)}
    <small>Quanto menor a barra, menor o erro. A escala começa em zero.</small></figure>`;
}

export function modelDetail(group, canWrite) {
  const { recomendacao: r, metricas: m } = group;
  const other = r.metodo === 'ETS' ? 'a Média Móvel' : 'o ETS';
  const explanation = r.metodo
    ? `Nos meses comparáveis, o erro médio absoluto foi <strong>${reduction(r)} menor</strong> do que com ${other}.`
    : r.estado === 'EMPATE' ? 'Os dois modelos tiveram o mesmo erro médio absoluto. Não há vantagem de um sobre o outro.'
      : `São necessários pelo menos ${r.minimoPares} meses com valores observados e previsões dos dois modelos. Experimenta um período de análise mais longo.`;
  const notes = [];
  if (m.paresComparaveis > 0 && m.paresComparaveis < m.candidatos) notes.push('Cobertura parcial. Os meses sem dados comuns ficaram de fora.');
  if (m.zerosExcluidosMape) notes.push(`O MAPE exclui os valores observados iguais a zero (${m.zerosExcluidosMape}).`);
  if (r.metodo && !group.ultimoMesDisponivel) notes.push('Não há um mês de treino fechado disponível.');
  return `<div class="model-verdict">
    <div class="model-kicker">${icon('box', 16)} ${esc(group.produto)} · Horizonte de ${lead(group.horizonte)}</div>
    <h3>${esc(verdict(r))}${r.metodo ? ' <em>com menor erro</em>' : ''}</h3>
    <p>${explanation}</p>
    ${canWrite && r.metodo && group.ultimoMesDisponivel ? button('Prever com ' + label(r.metodo) + icon('arrow', 16), 'dialog', 'data-kind="model-forecast"') : ''}
  </div>
  ${errorChart(group)}
  <div class="model-coverage"><span>${m.paresComparaveis} de ${m.candidatos} ${m.candidatos === 1 ? 'mês comparável' : 'meses comparáveis'} · ${summaryPercent(m.coberturaPercentagem)} de cobertura</span>
    ${notes.map(note => `<span>${note}</span>`).join('')}</div>`;
}

export function modelPanel(data, selected, canWrite) {
  const rows = data.items.map((g, index) => {
    const { metricas: m, recomendacao: r } = g;
    const tone = r.metodo ? 'good' : r.estado === 'EMPATE' ? '' : 'warn';
    return [
      `<strong>${esc(g.produto)}</strong><small>${lead(g.horizonte)} · ${esc(g.unidade)}</small>`,
      `<span class="badge ${tone}">${esc(verdict(r))}</span>${r.metodo ? `<small>Redução de ${reduction(r)}</small>` : ''}`,
      `${m.paresComparaveis} / ${m.candidatos}`, percent(m.coberturaPercentagem),
      quantity(m.maeMediaMovel), quantity(m.maeEts), percent(m.mapeMediaMovel), percent(m.mapeEts),
      button('Analisar', 'model-detail', `data-index="${index}" aria-controls="model-detail" aria-pressed="${selected === g}" aria-label="Analisar ${esc(g.produto)}, ${lead(g.horizonte)}"`, 'small')
    ];
  });
  const detail = selected ? `<section id="model-detail" aria-label="Comparação por produto e horizonte" tabindex="-1">${modelDetail(selected, canWrite)}</section>` : '';
  return panel('Média Móvel vs. ETS',
    'Comparamos o MAE dos dois modelos nos mesmos meses. A redução é calculada em relação ao maior MAE. O MAPE exclui valores observados iguais a zero. Os resultados históricos não garantem o desempenho futuro.',
    table(['Produto / horizonte', 'Menor MAE', 'Pares / candidatos', 'Cobertura', 'MAE MM', 'MAE ETS', 'MAPE MM', 'MAPE ETS', ''], rows) + pager(data, 'backtestGroups'), '', detail);
}
