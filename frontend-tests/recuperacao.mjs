// Teste isolado do editor de rascunhos num processo Chromium descartável.
import {chromium, expect} from '@playwright/test';
import {existsSync} from 'node:fs';

const baseURL = process.argv[2];
if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(baseURL) || new URL(baseURL).port === '8080') {
  throw new Error('É necessária a instalação temporária.');
}
const browser = await chromium.launch({
  executablePath: process.env.SOP_UI_CHROME_PATH || (existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : undefined)
});
try {
  const context = await browser.newContext({baseURL});
  await context.route('**/draft-test', route => route.fulfill({
    contentType:'text/html', body:'<form><textarea name="texto">Inicial</textarea></form>'
  }));
  async function editor(id, version) {
    const page = await context.newPage();
    await page.goto('/draft-test');
    await page.evaluate(async ({id,version}) => {
      const {formDraft} = await import('/assets/drafts.mjs');
      formDraft({state:{user:{id}}},document.querySelector('form'),'ensaio',version);
    }, {id,version});
    return page;
  }
  const first = await editor(1,1);
  const proposal = 'Rever a quantidade encomendada';
  await first.locator('textarea').fill(proposal);
  await first.waitForFunction(() => Object.keys(localStorage).some(k => k.startsWith('nexoplan.draft.') && localStorage[k].includes('Rever a quantidade')));
  const session = await context.newCDPSession(first);
  const crashed = first.waitForEvent('crash',{timeout:10000});
  session.send('Page.crash').catch(()=>{});
  await crashed;
  await first.close();
  const other = await editor(2,1);
  await expect(other.locator('[data-recover]')).toBeHidden();
  await other.close();
  const stale = await editor(1,2);
  await expect(stale.locator('.local-draft')).toContainText('Os dados mudaram');
  await expect(stale.locator('[data-recover]')).toBeHidden();
  await stale.close();
  const recovered = await editor(1,1);
  await recovered.locator('[data-recover]').click();
  await expect(recovered.locator('textarea')).toHaveValue(proposal);
} finally {
  await browser.close();
}
