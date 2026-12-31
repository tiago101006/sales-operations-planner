// Simulações isoladas sobre as quantidades publicadas de um único produto.
import { readFileSync } from 'node:fs';
import { simulate } from '../backend/src/main/resources/static/assets/simulator.mjs';

const rows = JSON.parse(readFileSync(0, 'utf8'));
const period = rows[0].periodo;
console.log(JSON.stringify({
  normal: simulate(rows),
  procura: simulate(rows, {demand: 20}),
  atraso: simulate(rows, {period, delay: 1}),
  combinado: simulate(rows, {period, demand: 20, delay: 1})
}));
