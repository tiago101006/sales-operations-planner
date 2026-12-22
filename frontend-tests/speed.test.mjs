import test from 'node:test';
import assert from 'node:assert/strict';
import { Api } from '../backend/src/main/resources/static/assets/api.mjs';
import { createChartControls } from '../backend/src/main/resources/static/assets/chart-controls.mjs';

for (const count of [500, 2000]) {
  test('plano com ' + count + ' produtos mantém a ordem e limita a concorrência', async () => {
    const total = count * 12;
    let active = 0, peak = 0, calls = 0;
    const api = new Api(async path => {
      const params = new URL(path,'http://localhost').searchParams;
      const page = Number(params.get('page')), size = Number(params.get('size'));
      calls++;
      peak = Math.max(peak, ++active);
      // A primeira página de cada grupo responde depois das outras.
      await Promise.resolve();
      if (page % 3 === 1) await new Promise(resolve => setImmediate(resolve));
      active--;
      return Response.json({totalElements:total,totalPages:Math.ceil(total/size),
        items:Array.from({length:size}, (_,i)=>{
          const index = page*size+i;
          const produtoId = Math.floor(index/12)+1;
          return {index,produtoId,produto:'Produto '+produtoId,unidade:'un',
            periodo:'2026-'+String(index%12+1).padStart(2,'0')};
        })});
    });
    const path = '/planos/5/linhas';
    const rows = await api.all(path);
    assert.equal(rows.length,total);
    assert.ok(rows.every((r,i)=>r.index===i));
    assert.equal(peak,3);
    const charts = createChartControls({}, new URLSearchParams('produto='+count));
    const html = charts.render('overview/planos/5',rows,({points,first,control})=>{
      assert.equal(first.produtoId,count);
      assert.equal(points.length,12);
      return control;
    });
    assert.equal((html.match(/<option /g)||[]).length,count);
    rows.at(-1).index = -1;
    assert.equal((await api.all(path)).at(-1).index,total-1);
    assert.equal(calls,total/200+1);
    api.resetSession();
    await api.all(path);
    assert.equal(calls,total/100+1);
  });
}

test('partilha apenas leituras em curso, sem partilhar objetos ou tokens', async ()=>{
  let calls = 0;
  const api = new Api(async ()=>Response.json({id:++calls}));
  const [a,b] = await Promise.all([api.get('/produtos'),api.get('/produtos')]);
  assert.deepEqual(a,b);
  assert.notEqual(a,b);
  assert.equal((await api.get('/produtos')).id,2);
  await Promise.all([api.get('/auth/csrf'),api.get('/auth/csrf')]);
  assert.equal(calls,4);
});

test('pedidos recusados, gravações e mudanças de conta invalidam as linhas', async ()=>{
  let denied = false, calls = 0;
  const api = new Api(async url=>{
    if (url.endsWith('csrf')) return Response.json({headerName:'csrf',token:'test'});
    if (url.endsWith('ajustes')) return new Response(null,{status:204});
    calls++;
    return denied ? Response.json({}, {status:403}) : Response.json({items:[1],totalPages:2});
  });
  const read = ()=>api.all('/planos/1/linhas');
  await read();
  denied = true;
  await assert.rejects(read(),{status:403});
  denied = false;
  await read();
  await api.send('/ajustes',{});
  await read();
  assert.equal(calls,7);
  const old = read();
  api.resetSession();
  await assert.rejects(old,/sessão mudou/);
});

test('uma página em erro não deixa resultados parciais em cache', async ()=>{
  let count = 0;
  const api = new Api(async ()=>++count===2 ? Response.json({},{status:500}) : Response.json({items:[count],totalPages:2}));
  await assert.rejects(api.all('/planos/2/linhas'),{status:500});
  assert.deepEqual(await api.all('/planos/2/linhas'),[3,4]);
});
