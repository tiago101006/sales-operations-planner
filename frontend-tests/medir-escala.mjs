// Executado pelo ensaio isolado em scripts/medir_carga.py.
import {chromium} from 'playwright';
import {existsSync} from 'node:fs';
import assert from 'node:assert/strict';

const base = process.env.SOP_UI_BASE_URL;
const [plan, products] = process.argv.slice(2);
assert(/^http:\/\/127\.0\.0\.1:\d+$/.test(base) && new URL(base).port !== '8080');
const browser = await chromium.launch({executablePath:process.env.SOP_UI_CHROME_PATH ||
  (existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : undefined)});
try {
  const page = await browser.newPage({viewport:{width:1440,height:1000}});
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('response', r => {if(r.status()>=500) errors.push(r.status())});
  await page.goto(base);
  await page.getByLabel('Email',{exact:true}).fill('admin@ui.test');
  await page.getByLabel('Palavra-passe',{exact:true}).fill(process.env.SOP_UI_PASSWORD);
  await page.getByRole('button',{name:'Entrar',exact:true}).click();
  await page.waitForURL(/#\/visao$/);
  await page.goto(base+'/#/visao?plano='+plan);
  const ready = async () => {
    await page.locator('.dashboard-chart .chart svg, .dashboard-chart svg.chart').first().waitFor();
    await page.locator('.plan-picker[value="'+plan+'"]').waitFor();
    return page.evaluate(async () => {
      await document.fonts.ready;
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
      return performance.now();
    });
  };
  await ready();
  const overviewMs = [];
  for(let i=0;i<5;i++){
    await page.reload({waitUntil:'domcontentloaded'});
    overviewMs.push(await ready());
  }
  await page.goto(base+'/#/simulador/'+plan);
  const slider = page.locator('.simulation input[name="demand"]');
  await slider.waitFor();
  const simulationMs = await slider.evaluate(async (input, total) => {
    const samples=[];
    for (let i=0;i<11;i++) {
      const start=performance.now();
      input.value=String(5+i);
      input.dispatchEvent(new Event('input',{bubbles:true}));
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
      if(document.querySelectorAll('.sim-risk [data-risk]').length!==total) throw Error('Simulação incompleta');
      if(i) samples.push(performance.now()-start);
    }
    return samples;
  },Number(products));
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({products:Number(products),browser:browser.version(),overviewMs,simulationMs}));
} finally {
  await browser.close();
}
