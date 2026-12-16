// Display metrics for a subset of the immutable monthly cells. The complete
// assessment always uses the persisted API results. Match CommonMetrics and
// MonitoringMetrics: zeros count for MAE, ratios use paired totals.
const known = value => value !== null && value !== undefined && value !== '' && Number.isFinite(Number(value));
const sum = (rows, get) => rows.reduce((total, row) => total + get(row), 0);
const mean = (rows, get) => rows.length ? sum(rows, get) / rows.length : null;
const ratio = (a, b) => b ? Math.round(1000000 * a / b) / 10000 : null;
// Quantities have four decimal places. Compare in scaled units so symmetric
// errors (e.g. 0.1 and 0.3 against 0.2) produce an exact tie.
const units = value => Math.round(Number(value) * 10000);

export function periodMetrics(points) {
  const valid = points.filter(p => p.elegivelPrecisao &&
    [p.quantidadeBase, p.quantidadeAprovada, p.quantidadeRealizada].every(known));
  const nonZero = valid.filter(p => Number(p.quantidadeRealizada) !== 0);
  const error = (row, key) => Math.abs(units(row[key]) - units(row.quantidadeRealizada));
  const mae = key => valid.length ? Math.round(mean(valid, p => error(p, key))) / 10000 : null;
  const mape = key => ratio(sum(nonZero, p => error(p, key) / Math.abs(units(p.quantidadeRealizada))), nonZero.length);
  const maeBase = mae('quantidadeBase'), maeAprovado = mae('quantidadeAprovada');
  const metrics = {
    candidatos: points.length, paresMae: valid.length, paresMape: nonZero.length,
    zerosExcluidosMape: valid.length - nonZero.length,
    coberturaPercentagem: ratio(valid.length, points.length), maeBase, maeAprovado,
    mapeBase: mape('quantidadeBase'), mapeAprovado: mape('quantidadeAprovada'),
    ganhoAjuste: valid.length ? (units(maeBase) - units(maeAprovado)) / 10000 : null,
  };
  const ops = points.map(p => p.operacional).filter(Boolean);
  const withData = (...keys) => ops.filter(row => keys.every(k => known(row[k])));
  const total = (rows, key) => sum(rows, row => units(row[key]));
  const service = withData('unidadesSolicitadas', 'unidadesSatisfeitasNoPrazo');
  const shortage = withData('diasObservadosComProcura', 'diasComProcuraSemStock');
  const stock = withData('excessoStock'), loss = withData('unidadesPerdidas');
  const operation = {
    nivelServicoPercentagem: ratio(total(service, 'unidadesSatisfeitasNoPrazo'), total(service, 'unidadesSolicitadas')),
    ruturaPercentagem: ratio(total(shortage, 'diasComProcuraSemStock'), total(shortage, 'diasObservadosComProcura')),
    excessoStockMedio: stock.length ? Math.round(total(stock, 'excessoStock') / stock.length) / 10000 : null,
    unidadesPerdidasTotal: loss.length ? total(loss, 'unidadesPerdidas') / 10000 : null,
    paresServico: service.length, paresRutura: shortage.length, paresStock: stock.length, registosPerdas: loss.length,
  };
  return { metrics, operation };
}
