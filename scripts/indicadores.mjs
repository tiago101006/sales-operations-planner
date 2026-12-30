// Adaptador sem fórmulas de referência. Executa os mesmos módulos que o navegador.
import {readFileSync} from 'node:fs';
import {capacity, workload} from '../backend/src/main/resources/static/assets/capacity.mjs';
import {forecastCosts, margin} from '../backend/src/main/resources/static/assets/finance.mjs';
import {projectStock} from '../backend/src/main/resources/static/assets/stocks.mjs';
import {observedMetrics} from '../backend/src/main/resources/static/assets/executive.mjs';

const {lines, setup, budget, policies, changes, avaliacao, precisao, operacao} =
  JSON.parse(readFileSync(0,'utf8'));
const rules = new Map(Object.entries(policies));
const stocks = Object.fromEntries([...rules].map(([key,policy]) =>
  [key, projectStock(lines.filter(row=>String(row.produtoId)===key),policy)]));
const finance = changes.map(change => {
  const result = forecastCosts(lines,budget,rules,setup,change);
  return {...result, margin:margin(result.totals)};
});
console.log(JSON.stringify({centers:capacity(lines,setup), loads:workload(lines,setup),
  stocks,finance,metrics:observedMetrics(avaliacao,precisao,operacao)}));
