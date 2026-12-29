import AxeBuilder from '@axe-core/playwright';
import { test, expect } from '@playwright/test';
import { readFile, mkdir } from 'node:fs/promises';
import { month as displayMonth, quantity as displayQuantity } from '../backend/src/main/resources/static/assets/ui.mjs';

const password = process.env.SOP_UI_PASSWORD;
const login = async (page, email, credential = password) => {
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Palavra-passe', { exact: true }).fill(credential);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.locator('.shell')).toBeVisible();
  await expect(page).toHaveURL(/#\/visao$/);
};
async function openSection(page,section) {
  const link=page.locator('#main-navigation [data-nav="'+section+'"]');
  if(!await link.isVisible()) await link.locator('xpath=ancestor::div[contains(@class,"nav-group")]').locator('.nav-trigger').click();
  await link.click();
}
const profileButton = page => page.getByRole('button', { name: 'Menu do perfil' });
const logout = async page => {
  await profileButton(page).click();
  await page.getByRole('button', { name: 'Terminar sessão' }).click();
  await expect(page.getByRole('heading', { name: 'Entrar na aplicação' })).toBeVisible();
};
const postResponse = (page, suffix) => page.waitForResponse(r => r.request().method() === 'POST' && new URL(r.url()).pathname === '/api/v1' + suffix);
const modal = page => page.getByRole('dialog');

test('percurso completo com APIs reais, auditoria, aprovação independente e monitorização', async ({ page, context }) => {
  const errors = [];page.on('pageerror', error => errors.push(error.message));
  const bell = page.locator('.inbox-toggle'), inbox = page.locator('#inbox-panel');
  await page.goto('/');
  await expect(bell).toHaveCount(0);
  await expect(page).toHaveTitle(/NexoPlan/);
  await test.step('login inválido e sessão correta', async () => {
    await page.getByLabel('Email', { exact: true }).fill('admin@ui.test');
    await page.getByLabel('Palavra-passe', { exact: true }).fill('password-errada');
    await page.getByRole('button', { name: 'Entrar', exact: true }).click();
    await expect(page.locator('#login-form .form-error')).toContainText('Credenciais inválidas');
    await expect(page.getByLabel('Palavra-passe', { exact: true })).toHaveValue('');
    await login(page, 'admin@ui.test');
    await expect(page.getByRole('heading', { name: 'Visão geral', exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Falta o histórico de vendas ou consumo', exact: true })).toBeVisible();
    const navigation = page.getByRole('navigation', { name: 'Navegação principal' });
    await expect(navigation.locator(':scope > *')).toHaveCount(5);
    await expect(navigation.locator('.nav-trigger')).toHaveText(['Dados','Planeamento','Operações','Resultados']);
    await expect(navigation.getByRole('link', { name: 'Visão geral', exact: true })).toHaveAttribute('aria-current', 'page');
    await expect(navigation.locator('[aria-current=page]')).toHaveCount(1);
    await expect(page.locator('.page-heading').getByRole('link', { name: 'Gerir equipa', exact: true })).toHaveCount(0);
    await expect(navigation.locator('[data-nav=equipa], [data-nav=calendario], [data-nav=backtests]')).toHaveCount(0);
    await profileButton(page).hover();
    await expect(page.locator('[data-nav=equipa]')).toBeVisible();
    await page.keyboard.press('Escape');
    await page.getByRole('link', {name:'Calendário', exact:true}).click();
    await page.getByRole('button', {name:'Reuniões S&OP'}).click();
    await expect(page.getByLabel('Tipo de evento')).toHaveValue('REUNIAO');
    await page.getByRole('button', {name:'Reuniões S&OP'}).click();
    await expect(page.getByLabel('Tipo de evento')).toHaveValue('');
  });
  await test.step('os menus abrem ao passar o rato e fecham ao sair', async () => {
    const trigger=page.locator('.nav-trigger').filter({hasText:'Operações'});
    const stocks=page.locator('[data-nav=stocks]');
    await trigger.hover();
    await expect(trigger).toHaveAttribute('aria-expanded','true');
    await stocks.hover();
    await expect(stocks).toBeVisible();
    await page.mouse.move(10,350);
    await expect(stocks).toBeHidden();
    await trigger.focus();
    await page.keyboard.press('Enter');
    await expect(stocks).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(stocks).toBeHidden();
  });
  await test.step('sem histórico ou plano, as páginas indicam o passo em falta', async () => {
    await page.goto('/#/previsoes');
    await expect(page.getByRole('heading',{name:'Falta o histórico de vendas ou consumo'})).toBeVisible();
    await expect(page.getByRole('button',{name:'Gerar previsão'})).toHaveCount(0);
    await page.locator('.empty a[href="#/importacoes"]').click();
    await expect(page.getByRole('button',{name:'Importar CSV',exact:true})).toBeVisible();
    await page.goto('/#/monitorizacao');
    await expect(page.locator('.empty a[href="#/cenarios"]')).toBeVisible();
    await expect(page.locator('[data-kind=assessment]')).toHaveCount(0);
  });
  await test.step('catálogo e texto não interpretado como HTML', async () => {
    await openSection(page,'produtos');
    await expect(page.getByRole('navigation', { name: 'Navegação principal' }).locator('[data-nav=produtos]')).toHaveAttribute('aria-current', 'page');
    await page.getByRole('button', { name: 'Novo produto', exact: true }).click();
    await modal(page).getByLabel('Código', { exact: true }).fill('UI_XSS');
    await modal(page).getByLabel('Nome do produto', { exact: true }).fill('<img src=x onerror="window.pwned=1">');
    await modal(page).getByRole('button', { name: 'Guardar produto', exact: true }).click();
    await expect(page.getByText('<img src=x onerror="window.pwned=1">', { exact: true })).toBeVisible();
    expect(await page.evaluate(() => window.pwned)).toBeUndefined();
    expect(await page.locator('img[onerror]').count()).toBe(0);
  });
  await test.step('a pesquisa global abre a ficha pelo código e trata nomes como texto', async () => {
    const search = page.getByRole('dialog',{name:'Pesquisa global'});
    const input = search.getByRole('combobox');
    await page.keyboard.press('Control+k');
    await expect(input).toBeFocused();
    await expect(search.getByRole('option',{selected:true})).toHaveText('Produtos');
    await input.press('ArrowDown');
    await expect(search.getByRole('option',{selected:true})).toHaveText('Previsões');
    await input.press('Escape');
    await expect(search).toBeHidden();
    await page.getByRole('button',{name:'Pesquisa global'}).click();
    await input.fill('ui_xss');
    await expect(search.getByRole('option',{selected:true})).toContainText('<img src=x');
    await expect(search.locator('img')).toHaveCount(0);
    await input.press('Enter');
    await expect(page).toHaveURL(/#\/produtos\/\d+$/);
    await expect(page.getByRole('region',{name:'Ficha do produto'})).toContainText('UI_XSS');
    expect(await page.evaluate(() => window.pwned)).toBeUndefined();
  });
  await test.step('criação de conta e consulta na área da equipa', async () => {
    await profileButton(page).click();
    await page.getByRole('link', { name: 'Equipa', exact: true }).click();
    await page.getByRole('button', { name: 'Criar utilizador', exact: true }).click();
    await modal(page).getByLabel('Nome', { exact: true }).fill('Planeador de ensaio');
    await modal(page).getByLabel('Email', { exact: true }).fill('planner@ui.test');
    await expect(modal(page).getByLabel('Palavra-passe inicial', { exact: true })).toHaveCount(0);
    const created = postResponse(page, '/utilizadores');
    await modal(page).getByRole('button', { name: 'Criar conta', exact: true }).click();
    const value = await (await created).json();
    await expect(modal(page).getByRole('heading', { name: 'Convite preparado' })).toBeVisible();
    const invitationLink = await modal(page).getByLabel('Endereço de ativação').inputValue();
    expect(invitationLink).toContain('#/ativar?token=');
    await modal(page).getByRole('button', { name: 'Concluir', exact: true }).click();
    await expect(page.getByRole('row').filter({ hasText: 'planner@ui.test' })).toContainText('Por ativar');
    const signedInPage = await context.newPage();
    await signedInPage.goto(invitationLink);
    await expect(signedInPage.getByRole('heading', { name: 'Já tens uma sessão iniciada' })).toBeVisible();
    await signedInPage.getByRole('link', { name: 'Voltar à aplicação' }).click();
    await expect(signedInPage.locator('.shell')).toBeVisible();
    await signedInPage.close();
    const employeeContext = await context.browser().newContext();
    const employeePage = await employeeContext.newPage();
    await employeePage.goto(invitationLink);
    await expect(employeePage.getByRole('heading', { name: 'Escolhe a tua palavra-passe' })).toBeVisible();
    expect(employeePage.url()).not.toContain(value.token);
    await employeePage.getByLabel('Nova palavra-passe', { exact: true }).fill(password);
    await employeePage.getByLabel('Confirmar palavra-passe', { exact: true }).fill(password);
    await employeePage.getByRole('button', { name: 'Ativar conta', exact: true }).click();
    await expect(employeePage.getByRole('heading', { name: 'Entrar na aplicação' })).toBeVisible();
    await employeeContext.close();
    await page.reload();
    const consult = page.getByRole('row').filter({ hasText: 'planner@ui.test' }).getByRole('button', { name: /^Consultar .+/ });
    await expect(modal(page)).toBeHidden();
    await consult.click();
    await expect(modal(page).getByRole('heading', { name: 'Planeador de ensaio' })).toBeVisible();
    await expect(modal(page).getByText('planner@ui.test', { exact: true })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(modal(page)).toBeHidden();
    await expect(consult).toBeFocused();
    const teamSearch = page.locator('[data-search-key="team"]');
    await teamSearch.getByLabel('Pesquisar nesta tabela').fill('planner@ui.test');
    await teamSearch.getByRole('button', { name: 'Pesquisar', exact: true }).click();
    const members = page.locator('.panel').filter({ has: page.getByRole('heading', { name: 'Membros da equipa', exact: true }) });
    await expect(members.locator('tbody tr')).toHaveCount(1);
    await expect(members).toContainText('Planeador de ensaio');
    await page.screenshot({ path: '../tmp/ui-preview/equipa-pesquisa.png', fullPage: true });
    await members.getByRole('button', { name: /^Consultar .+/ }).click();
    await modal(page).getByRole('button', { name: 'Desativar utilizador', exact: true }).click();
    await expect(modal(page).getByRole('heading', { name: 'Desativar utilizador', exact: true })).toBeVisible();
    await modal(page).getByRole('button', { name: 'Cancelar', exact: true }).click();
    await expect(members.getByText('Ativo', { exact: true })).toBeVisible();
    await members.getByRole('button', { name: /^Consultar .+/ }).click();
    await modal(page).getByRole('button', { name: 'Desativar utilizador', exact: true }).click();
    await modal(page).getByRole('button', { name: 'Desativar utilizador', exact: true }).click();
    await expect(modal(page)).toBeHidden();
    await expect(members.getByText('Inativo', { exact: true })).toBeVisible();
    await members.getByRole('button', { name: /^Consultar .+/ }).click();
    await expect(modal(page).getByText('Inativo', { exact: true })).toBeVisible();
    await modal(page).getByRole('button', { name: 'Reativar utilizador', exact: true }).click();
    await modal(page).getByRole('button', { name: 'Reativar utilizador', exact: true }).click();
    await expect(modal(page)).toBeHidden();
    await expect(members.getByText('Ativo', { exact: true })).toBeVisible();
    await logout(page);await login(page, 'planner@ui.test');
    await expect(page.getByRole('heading', { name: 'Espaço de planeamento', exact: true })).toBeVisible();
    expect(await page.getByRole('alert').count()).toBe(0);
    expect((await context.request.get('/api/v1/utilizadores/1')).status()).toBe(403);
    expect((await context.request.get('/api/v1/utilizadores?busca=admin')).status()).toBe(403);
    await openSection(page,'produtos');
    await expect(page.getByRole('heading', { name: 'Catálogo de produtos', exact: true })).toBeVisible();
    await page.reload();
    await expect(page).toHaveURL(/#\/produtos$/);
    await expect(page.getByRole('heading', { name: 'Catálogo de produtos', exact: true })).toBeVisible();
    await logout(page);await login(page, 'admin@ui.test');
  });
  let historyId, secondHistoryId, executionId, scenarioId, revisionId, planId;
  const longHistoryName = 'historico_de_vendas_da_equipa_com_um_nome_muito_comprido_para_verificar_a_apresentacao.csv';
  const longHistoryOrigin = 'Histórico secundário da direção comercial • <b>dados de ensaio</b>';
  await test.step('recuperação de filtros inválidos sem ficar preso na página', async () => {
    await page.goto('/#/importacoes?f_lots_desde=11');
    await expect(page.getByRole('alert')).toContainText('AAAA-MM');
    await page.getByRole('button', { name: 'Limpar filtros e voltar à lista', exact: true }).click();
    await expect(page.locator('[data-search-key="lots"]')).toBeVisible();
    await expect(page).toHaveURL(/#\/importacoes$/);
  });
  await test.step('importação rejeitada com diagnósticos e importação válida', async () => {
    await openSection(page,'importacoes');
    await page.getByRole('button', { name: 'Importar CSV', exact: true }).click();
    await modal(page).getByText('Consultar o formato esperado', { exact: true }).click();
    await expect(modal(page).getByText('Cabeçalho (primeira linha)', { exact: true })).toBeVisible();
    await expect(modal(page).locator('#csv-example')).toContainText(';VENDAS;');
    const widths = await modal(page).evaluate(el => ({ help: el.querySelector('.csv-help').getBoundingClientRect().width, grid: el.querySelector('.form-grid').getBoundingClientRect().width }));
    expect(widths.help).toBeGreaterThan(widths.grid * .95);
    const dataType = modal(page).getByLabel('Tipo de dados', { exact: true });
    await dataType.click();
    await expect(modal(page).locator('#field-options')).toBeVisible();
    await dataType.press('Escape');
    await expect(modal(page)).toBeVisible();
    await dataType.click();
    const operational = await dataType.locator('option[value=OPERACIONAL]').textContent();
    await modal(page).locator('#field-options').getByRole('option', {name:operational}).click();
    await expect(modal(page).locator('#csv-format')).toContainText('dias_com_procura_sem_stock');
    await page.screenshot({ path: '../tmp/ui-preview/formato-csv-desktop.png', fullPage: true });
    await page.setViewportSize({ width: 390, height: 844 });
    expect(await modal(page).evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    await page.screenshot({ path: '../tmp/ui-preview/formato-csv-mobile.png', fullPage: true });
    await page.setViewportSize({ width: 1440, height: 1000 });
    await modal(page).getByLabel('Tipo de dados', { exact: true }).selectOption('REALIZADOS');
    await expect(modal(page).locator('#csv-description')).toContainText('procura realizada');
    await modal(page).getByLabel('Tipo de dados', { exact: true }).selectOption('');
    await expect(modal(page).locator('.csv-help')).toBeHidden();
    await modal(page).getByLabel('Tipo de dados', { exact: true }).selectOption('HISTORICO');
    await modal(page).getByText('Consultar o formato esperado', { exact: true }).click();
    await modal(page).getByLabel('Origem', { exact: true }).fill('Ensaio no navegador');
    await modal(page).locator('input[type=file]').setInputFiles(process.env.SOP_UI_DUPLICATE);
    await modal(page).getByRole('button', { name: 'Importar e validar', exact: true }).click();
    await expect(modal(page).locator('.form-error')).toContainText('O lote contém erros');
    await modal(page).getByRole('link', { name: /Consultar os diagnósticos/ }).click();
    await expect(page.getByText('CHAVE_DUPLICADA', { exact: true })).toBeVisible();
    const technical = page.locator('.lot-technical');
    const checksum = technical.locator('code');
    await expect(checksum).toBeHidden();
    await technical.getByText('Detalhes técnicos').click();
    await expect(checksum).toHaveText(/^[0-9a-f]{64}$/i);
    const definition = technical.getByRole('tooltip', { includeHidden: true });
    await expect(definition).toBeHidden();
    await technical.getByRole('button', { name: 'O que significa SHA-256?' }).press('Enter');
    await expect(definition).toBeVisible();
    // Reproduce a pending focus scroll delivered after the help was positioned.
    await page.evaluate(() => document.dispatchEvent(new Event('scroll')));
    await expect(definition).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(definition).toBeHidden();
    await expect(technical.getByRole('button', { name: 'Copiar SHA-256' })).toBeVisible();
    await technical.getByText('Detalhes técnicos').click();
    await expect(checksum).toBeHidden();
    await expect(bell.locator('.inbox-count')).toHaveText('1');
    await bell.click();
    await expect(inbox.locator('a[data-type=IMPORTACAO]')).toHaveAttribute('href', new URL(page.url()).hash);
    await inbox.getByRole('button', { name: 'Por ler' }).click();
    await expect(inbox.locator('a[data-unread]')).toHaveCount(1);
    await inbox.getByRole('button', { name: 'Marcar todas como lidas' }).click();
    await expect(inbox).toContainText('Não tens notificações por ler.');
    await page.keyboard.press('Escape');
    await expect(bell).toBeFocused();
    await expect(inbox).toBeHidden();
    await expect(page.getByRole('button', { name: 'Gerar previsão', exact: true })).toHaveCount(0);
    await openSection(page,'importacoes');
    await page.getByRole('button', { name: 'Importar CSV', exact: true }).click();
    await modal(page).getByLabel('Origem', { exact: true }).fill('Histórico do ensaio');
    await modal(page).locator('input[type=file]').setInputFiles(process.env.SOP_UI_HISTORY);
    const response = postResponse(page, '/lotes');
    await modal(page).getByRole('button', { name: 'Importar e validar', exact: true }).click();
    historyId = (await (await response).json()).id;
    await expect(page).toHaveURL(new RegExp('#/lote/' + historyId + '$'));
    await expect(page.getByText('Validado', { exact: true })).toBeVisible();
    await page.getByRole('link', { name: 'Qualidade dos dados', exact: true }).click();
    const trend = page.locator('.quality-trend .month-canvas');
    await trend.scrollIntoViewIfNeeded();
    await expect(trend).toHaveClass(/in-view/);
    await expect(trend.locator('.chart-lines')).toHaveCSS('clip-path', 'none');
    await page.getByRole('link', { name: 'Ver lote', exact: true }).click();
    const lotSearch = page.locator('[data-search-key="lotRows"]');
    await lotSearch.getByLabel('Pesquisar nesta tabela').fill('Produto de ensaio');
    await lotSearch.getByLabel('Mês inicial').fill('2020-01');
    await lotSearch.getByLabel('Mês final').fill('2020-01');
    await lotSearch.getByRole('button', { name: 'Pesquisar', exact: true }).click();
    await expect(page.locator('[data-search-key="lotRows"] input[name=busca]')).toHaveValue('Produto de ensaio');
    await expect(page.getByRole('heading', { name: 'Nenhum resultado para estes filtros', exact: true })).toBeVisible();
    await page.reload();
    await expect(page.locator('[data-search-key="lotRows"] input[name=desde]')).toHaveValue('2020-01');
    await page.locator('[data-search-key="lotRows"]').getByRole('button', { name: 'Limpar filtros', exact: true }).click();
    await expect(page.locator('tbody tr')).toHaveCount(10);
    const next = page.getByRole('button', { name: 'Seguinte', exact: true });
    await next.scrollIntoViewIfNeeded();
    const scrollBefore = await page.evaluate(() => window.scrollY);
    expect(scrollBefore).toBeGreaterThan(0);
    await next.click();
    await expect(page.locator('.pagination')).toContainText('Página 2 de 3');
    expect(await page.evaluate(() => window.scrollY)).toBeCloseTo(scrollBefore, 0);
    await expect(page.locator('tbody tr')).toHaveCount(10);
    await page.getByRole('button', { name: 'Anterior', exact: true }).click();
    await expect(page.locator('.pagination')).toContainText('Página 1 de 3');
    await page.screenshot({ path: '../tmp/ui-preview/pesquisa-lote.png', fullPage: true });

  });
  await test.step('outro histórico com o mesmo conteúdo e identificação comprida', async () => {
    await openSection(page,'importacoes');
    await page.getByRole('button', { name: 'Importar CSV', exact: true }).click();
    await modal(page).getByLabel('Origem', { exact: true }).fill(longHistoryOrigin);
    await modal(page).locator('input[type=file]').setInputFiles({ name: longHistoryName, mimeType: 'text/csv', buffer: await readFile(process.env.SOP_UI_HISTORY) });
    const response = postResponse(page, '/lotes');
    await modal(page).getByRole('button', { name: 'Importar e validar', exact: true }).click();
    secondHistoryId = (await (await response).json()).id;
    await expect(page).toHaveURL(new RegExp('#/lote/' + secondHistoryId + '$'));
  });
  await test.step('continuar da importação para a previsão sem memorizar o número do lote', async () => {
    await page.getByRole('button', { name: 'Gerar previsão', exact: true }).click();
    await expect(modal(page).getByRole('combobox', { name: 'Histórico validado', exact: true })).toHaveValue(longHistoryName);
    await expect(modal(page).locator('[name=loteHistoricoId]')).toHaveValue(secondHistoryId);
    await expect(modal(page).locator('#history-details')).toContainText(longHistoryOrigin);
    await modal(page).getByRole('button', { name: 'Cancelar', exact: true }).click();
    // The shortcut uses the viewed lot, even when a newer import exists.
    await page.goto('/#/lote/' + historyId);
    await page.getByRole('button', { name: 'Gerar previsão', exact: true }).click();
    await expect(modal(page).locator('[name=loteHistoricoId]')).toHaveValue(historyId);
    await expect(modal(page).locator('#history-details')).toContainText('Histórico do ensaio');
    await modal(page).getByRole('button', { name: 'Cancelar', exact: true }).click();
  });
  await test.step('pesquisa e seleção diretas num único controlo, por rato e teclado', async () => {
    await openSection(page,'previsoes');
    await expect(page.locator('.empty [data-kind=forecast]')).toBeVisible();
    await expect(page.locator('.table-search')).toHaveCount(0);
    await page.getByRole('button', { name: 'Gerar previsão', exact: true }).click();
    const search = modal(page).getByRole('combobox', { name: 'Histórico validado', exact: true });
    const selected = modal(page).locator('[name=loteHistoricoId]');
    const results = modal(page).getByRole('listbox', { name: 'Históricos disponíveis' });
    await expect(modal(page).locator('select[name=loteHistoricoId]')).toHaveCount(0);
    await expect(search).toHaveValue('');
    await expect(selected).toHaveValue('');
    await expect(results.getByRole('option')).toHaveCount(2);
    await expect(results.locator('[aria-selected=true]')).toHaveCount(0);
    await expect(results.getByRole('option').first()).toContainText(longHistoryName);
    await expect(results.getByRole('option').first()).toContainText('Mais recente');
    await modal(page).getByRole('button', { name: 'Cancelar', exact: true }).click();
    await expect(modal(page)).toBeHidden();
    const reopen = page.getByRole('button', { name: 'Gerar previsão', exact: true });
    await expect(reopen).toBeFocused();
    await reopen.press('Enter');
    await expect(results).toContainText(longHistoryName);
    await expect(results).toContainText(longHistoryOrigin);
    expect(await results.locator('b').count()).toBe(0);
    await page.screenshot({ path: '../tmp/ui-preview/historico-picker-inicial.png' });
    await search.fill('DIRECAO COMERCIAL');
    await expect(results.getByRole('option')).toHaveCount(1);
    await expect(results).toContainText(longHistoryName);
    await expect(selected).toHaveValue('');
    // Search results are visible immediately, without opening a second selector.
    await results.getByRole('option').click();
    await expect(selected).toHaveValue(secondHistoryId);
    await expect(results).not.toBeVisible();
    await expect(modal(page).locator('#history-details')).toContainText(longHistoryName);
    await search.fill(longHistoryName.toUpperCase());
    await expect(results.getByRole('option')).toHaveCount(1);
    await search.press('Enter');
    await expect(search).toBeFocused();await expect(modal(page)).toBeVisible();
    await expect(selected).toHaveValue(secondHistoryId);
    await search.fill('sem correspondência');
    await expect(modal(page).getByRole('status')).toContainText('Nenhum histórico encontrado');
    await expect(selected).toHaveValue('');
    let executionRequests = 0;
    const countExecutions = request => { if (request.method() === 'POST' && new URL(request.url()).pathname === '/api/v1/execucoes-previsao') executionRequests++; };
    page.on('request', countExecutions);
    await modal(page).getByRole('button', { name: 'Gerar previsão', exact: true }).click();
    expect(await search.evaluate(el => el.validity.valid)).toBe(false);
    expect(executionRequests).toBe(0);page.off('request', countExecutions);
    await search.fill('');
    await expect(selected).toHaveValue('');
    await expect(results.getByRole('option')).toHaveCount(2);
    const firstOption = results.getByRole('option').first();
    await search.press('ArrowDown');
    await expect(search).toHaveAttribute('aria-activedescendant', await results.getByRole('option').nth(1).getAttribute('id'));
    await search.press('ArrowUp');
    await expect(search).toHaveAttribute('aria-activedescendant', await firstOption.getAttribute('id'));
    await search.press('Escape');
    await expect(results).not.toBeVisible();await expect(modal(page)).toBeVisible();
    await search.fill('#' + historyId);
    await expect(results.getByRole('option')).toHaveCount(1);
    await expect(results).toContainText('Histórico do ensaio');
    await page.screenshot({ path: '../tmp/ui-preview/historico-picker-desktop.png' });
    await search.press('Enter');
    await expect(selected).toHaveValue(historyId);
    await expect(results).not.toBeVisible();
    await search.fill(longHistoryName);
    await page.setViewportSize({ width: 390, height: 844 });
    expect(await modal(page).evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    expect(await results.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    await page.screenshot({ path: '../tmp/ui-preview/historico-picker-mobile.png' });
    await results.getByRole('option').click();
    await expect(selected).toHaveValue(secondHistoryId);
    await page.setViewportSize({ width: 1440, height: 1000 });
    await search.fill('#' + historyId);await search.press('Enter');
    const horizon = modal(page).getByLabel('Horizonte (meses)', { exact: true });
    await expect(horizon).toHaveValue('12');
    await horizon.fill('3');
    const response = postResponse(page, '/execucoes-previsao');
    await modal(page).getByRole('button', { name: 'Gerar previsão', exact: true }).click();
    const value = await (await response).json();expect(value.totalLinhas).toBe(3);expect(value.loteHistoricoId).toBe(historyId);executionId = value.id;
    await expect(page).toHaveURL(new RegExp('#/previsao/' + executionId + '$'));
    await expect(page.getByRole('heading', { name: 'Quantidades base', exact: true })).toBeVisible();
    await page.getByRole('link', { name: 'Visão geral', exact: true }).click();
    await expect(page.locator('.dashboard-chart .legend')).toContainText('Previsão base');
    await expect(page.locator('.dashboard-chart .legend')).not.toContainText('Plano aprovado');
    await expect(page.locator('.dashboard-chart')).toContainText(`Execução #${executionId}`);
  });
  await test.step('backtesting com sugestões e resultados por horizonte', async () => {
    await openSection(page,'previsoes');
    const sectionHelp = page.getByRole('button', { name: 'Sobre esta secção: Execuções de previsão' });
    const tip = page.locator('.panel-head > .term-definition').first();
    const tableTop = () => page.locator('.table-search').first().evaluate(el => el.getBoundingClientRect().top);
    await expect(sectionHelp).toBeVisible();
    const top = await tableTop();
    await expect(tip).toBeHidden();
    await sectionHelp.hover();
    await expect(tip).toBeVisible();
    await sectionHelp.click();
    await expect(tip).toBeVisible();
    await expect(tip).toContainText('histórico');
    expect(await tableTop()).toBe(top);
    await page.locator('h1').hover();
    await expect(tip).toBeHidden();
    expect(await tableTop()).toBe(top);
    await page.locator('.page-heading a[href="#/backtests"]').click();
    await expect(page.locator('[data-nav=previsoes]')).toHaveAttribute('aria-current','location');
    await page.getByRole('button', { name: 'Nova comparação', exact: true }).click();
    await expect(modal(page).getByRole('combobox', { name: 'Histórico validado', exact: true })).toHaveValue('');
    await expect(modal(page).getByLabel('Primeiro corte de treino', { exact: true })).toHaveValue('');
    await modal(page).getByRole('combobox', { name: 'Histórico validado', exact: true }).fill('Histórico do ensaio');
    await modal(page).getByRole('combobox', { name: 'Histórico validado', exact: true }).press('Enter');
    await expect(modal(page).getByLabel('Primeiro corte de treino', { exact: true })).not.toHaveValue('');
    await modal(page).getByRole('combobox', { name: 'Histórico validado', exact: true }).fill('nenhum lote');
    await expect(modal(page).getByLabel('Primeiro corte de treino', { exact: true })).toHaveValue('');
    await expect(modal(page).getByLabel('Último corte de treino', { exact: true })).toHaveValue('');
    await modal(page).getByRole('combobox', { name: 'Histórico validado', exact: true }).fill('#' + historyId);
    await modal(page).getByRole('combobox', { name: 'Histórico validado', exact: true }).press('Enter');
    await expect(modal(page).getByLabel('Primeiro corte de treino', { exact: true })).not.toHaveValue('');
    await expect(modal(page).locator('.form-error')).not.toBeVisible();
    const response = postResponse(page, '/backtests');
    await modal(page).getByRole('button', { name: 'Comparar modelos', exact: true }).click();
    const value = await (await response).json();expect(value.totalCelulas).toBeGreaterThan(0);
    await expect(page.getByRole('heading', { name: 'Média Móvel vs. ETS', exact: true })).toBeVisible();
    const groups = await (await context.request.get(`/api/v1/backtests/${value.id}/comparacao`)).json();
    const selected = groups.items[1];
    expect(selected.recomendacao.estado).toBe('RECOMENDADO');
    await expect(page.locator('#model-detail .model-fill')).toHaveCount(2);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator('[data-action=model-detail]').nth(1).click();
    await expect(page.locator('#model-detail')).toContainText('Horizonte de 2 meses');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.locator('[data-kind=model-forecast]').click();
    await expect(modal(page)).toContainText(selected.produto);
    await expect(modal(page).getByLabel('Último mês de treino')).toHaveValue(selected.ultimoMesDisponivel);
    await modal(page).getByRole('button', { name: 'Cancelar' }).click();
    await page.setViewportSize({ width: 1440, height: 1000 });
    const cellsBefore = await (await context.request.get(`/api/v1/backtests/${value.id}/celulas?size=200`)).json();
    const selectedMonth = cellsBefore.items[0].periodo;
    const cellSearch = page.locator('[data-search-key="backtestCells"]');
    await cellSearch.getByLabel('Pesquisar nesta tabela').fill('SKU_UI_ONE');
    await cellSearch.getByLabel('Mês inicial').fill(selectedMonth);
    await cellSearch.getByLabel('Mês final').fill(selectedMonth);
    await cellSearch.getByRole('button', { name: 'Pesquisar', exact: true }).click();
    const simulationPanel = page.locator('.panel').filter({ has: page.getByRole('heading', { name: 'Resultados por mês', exact: true }) });
    await expect(simulationPanel.locator('tbody tr')).toHaveCount(cellsBefore.items.filter(row => row.periodo === selectedMonth).length);
    await page.screenshot({ path: '../tmp/ui-preview/simulacao-pesquisa.png', fullPage: true });
    await expect(page.locator('#model-detail')).toContainText('Horizonte de 2 meses');
    await page.locator('[data-kind=model-forecast]').click();
    const created = postResponse(page, '/execucoes-previsao');
    await modal(page).getByRole('button', { name: 'Gerar previsão', exact: true }).click();
    const forecast = await (await created).json();
    expect(forecast).toMatchObject({ loteHistoricoId: historyId, tipoSerie: value.tipoSerie,
      horizonteMeses: selected.horizonte, metodo: selected.recomendacao.metodo, totalLinhas: 2,
      parametros: { produtoId: selected.produtoId } });
    await expect(page).toHaveURL(new RegExp('#/previsao/' + forecast.id + '$'));
    await page.goto(`/#/previsao/${executionId}`);
  });
  await test.step('cenário otimista, ajuste justificado e cópia com auditoria', async () => {
    const scenarioHelp = page.getByText('Cenário ou revisão: qual é a diferença?', { exact: true });
    await page.getByRole('link', { name: /Explorar cenários/ }).click();
    const newScenario = page.getByRole('button', { name: 'Novo cenário', exact: true });
    await expect(newScenario).toBeVisible();
    await expect(scenarioHelp).toHaveCount(0);
    await newScenario.click();
    await expect(modal(page).getByLabel('Fator', { exact: true })).toHaveValue('1.10');
    await modal(page).getByLabel('Tipo', { exact: true }).selectOption('CONSERVADOR');
    await expect(modal(page).getByLabel('Fator', { exact: true })).toHaveValue('0.90');
    await modal(page).getByLabel('Tipo', { exact: true }).selectOption('OTIMISTA');
    // Measure both boxes in one frame, including while the dialog is entering.
    await expect.poll(() => modal(page).locator('.form-grid').evaluate(grid =>
      Math.abs(grid.querySelector(':scope > .info').getBoundingClientRect().width
        - grid.getBoundingClientRect().width))).toBeLessThan(2);
    await page.screenshot({ path: '../tmp/ui-preview/cenario-formulario.png' });
    await modal(page).getByLabel('Nome', { exact: true }).fill('Otimista do navegador');
    await modal(page).getByLabel('Pressupostos').fill('Hipótese sintética de aumento de procura.');
    await modal(page).getByRole('button',{name:'Cancelar'}).click();
    await newScenario.click();
    await expect(modal(page).getByLabel('Nome', {exact:true})).toHaveValue('');
    await modal(page).getByRole('button',{name:'Recuperar rascunho'}).click();
    await expect(modal(page).getByLabel('Nome', {exact:true})).toHaveValue('Otimista do navegador');
    let response = postResponse(page, '/cenarios');
    await modal(page).getByRole('button', { name: 'Criar cenário', exact: true }).click();
    const created = await (await response).json();scenarioId = created.cenario.id;revisionId = created.revisao.id;
    await expect(page).toHaveURL(new RegExp('#/revisao/' + revisionId + '$'));
    await expect(page.locator('.page-heading .heading-reference')).toHaveText('Revisão #' + revisionId);
    await expect(page.locator('.page-heading .heading-context')).toContainText('1.ª versão deste cenário');
    await expect(page.locator('.detail-meta')).toContainText('1,10');
    await expect(scenarioHelp).toHaveCount(0);
    await page.getByRole('button', { name: 'Novo cenário', exact: true }).click();
    await expect(modal(page).locator('[data-recover]')).toBeHidden();
    await modal(page).getByLabel('Nome', { exact: true }).fill('Alternativa da mesma previsão');
    await modal(page).getByLabel('Fator', { exact: true }).fill('1.123456');
    await modal(page).getByLabel('Pressupostos').fill('Outra hipótese, distinta de uma revisão do cenário existente.');
    const alternativeResponse = postResponse(page, '/cenarios');
    await modal(page).getByRole('button', { name: 'Criar cenário', exact: true }).click();
    const alternative = await (await alternativeResponse).json();
    expect(alternative.cenario.execucaoId).toBe(executionId);
    expect(alternative.cenario.id).not.toBe(scenarioId);
    expect(alternative.revisao.fator).toBe('1.123456');
    await expect(page).toHaveURL(new RegExp('#/revisao/' + alternative.revisao.id + '$'));
    await expect(page.locator('.detail-meta')).toContainText('1,123456');
    await page.locator('[data-bulk-key]').first().check();
    await page.locator('[data-patch=percent]').fill('8');
    await page.locator('[data-reason]').fill('Proposta comercial');
    await page.reload();
    await page.locator('[data-recover]').click();
    await expect(page.locator('[data-bulk-key]:checked')).toHaveCount(1);
    await expect(page.locator('[data-patch=percent]')).toHaveValue('8');
    await expect(page.locator('[data-reason]')).toHaveValue('Proposta comercial');
    page.once('dialog',d=>d.accept());
    await page.locator('[data-discard]').click();
    await expect(page.locator('[data-bulk-key]:checked')).toHaveCount(0);
    await page.getByRole('button', { name: 'Criar nova revisão', exact: true }).click();
    await modal(page).getByLabel('Recalcular a partir da previsão base com outro fator').check();
    await expect(modal(page).getByLabel('Novo fator', { exact: true })).toHaveValue('1.123456');
    await modal(page).getByRole('button', { name: 'Cancelar', exact: true }).click();
    await page.goto('/#/revisao/' + revisionId);
    await page.getByRole('button', { name: /^Ajustar .+/ }).first().click();
    await modal(page).getByLabel('Nova quantidade final').fill('120,5');
    await modal(page).getByLabel('Justificação').fill(' ');
    await modal(page).getByRole('button', { name: 'Guardar ajuste', exact: true }).click();
    await expect(modal(page).locator('.form-error')).toBeVisible();
    await modal(page).getByLabel('Justificação').fill('Ensaio: campanha confirmada pela equipa.');
    response = postResponse(page, `/revisoes/${revisionId}/ajustes`);
    await modal(page).getByRole('button', { name: 'Guardar ajuste', exact: true }).click();
    const adjustment = await (await response).json();expect(adjustment.ajuste.valorNovo).toBe('120.5000');
    await expect(page.getByRole('dialog')).not.toBeVisible();
    await expect(page.getByText('Ensaio: campanha confirmada pela equipa.', { exact: true })).toHaveCount(2);
    const auditRow = page.getByRole('row').filter({ hasText: 'Ensaio: campanha confirmada pela equipa.' });
    await expect(auditRow.getByText('SKU_UI_ONE', { exact: true })).toBeVisible();
    const previousRevisionId = revisionId;
    await page.getByRole('button', { name: 'Criar nova revisão', exact: true }).click();
    response = postResponse(page, `/cenarios/${scenarioId}/revisoes`);
    await modal(page).getByRole('button', { name: 'Criar revisão', exact: true }).click();
    revisionId = (await (await response).json()).id;
    await expect(page).toHaveURL(new RegExp('#/revisao/' + revisionId + '$'));
    await expect(auditRow.getByRole('link', { name: /Herdado/ })).toBeVisible();
    await expect(auditRow.getByText('SKU_UI_ONE', { exact: true })).toBeVisible();
    await expect(page.locator('.page-heading .heading-reference')).toHaveText('Revisão #' + revisionId);
    await expect(page.locator('.page-heading .heading-context')).toContainText('2.ª versão deste cenário');
    await page.getByRole('link', { name: 'Histórico de revisões deste cenário', exact: true }).click();
    await expect(page).toHaveURL(new RegExp('#/cenario/' + scenarioId + '\\?revisaoId=' + revisionId + '$'));
    await expect(page.getByRole('heading', { name: 'Histórico de revisões', exact: true })).toBeVisible();
    await expect(scenarioHelp).toHaveCount(0);
    const latestRow = page.getByRole('row').filter({ has: page.getByText('Revisão #' + revisionId, { exact: true }) });
    await expect(latestRow).toContainText('2.ª versão deste cenário');
    await expect(page.getByRole('link', { name: 'Voltar ao cenário', exact: true })).toHaveAttribute('href', '#/revisao/' + revisionId);
    await page.screenshot({ path: '../tmp/ui-preview/historico-revisoes.png', fullPage: true });
    await page.getByRole('link', { name: 'Voltar ao cenário', exact: true }).click();
    await expect(page).toHaveURL(new RegExp('#/revisao/' + revisionId + '$'));
    // Going to history from an older revision must return to that same revision, including after reload.
    await page.goto('/#/revisao/' + previousRevisionId);
    await page.getByRole('link', { name: 'Histórico de revisões deste cenário', exact: true }).click();
    await page.reload();
    await expect(page.getByRole('link', { name: 'Voltar ao cenário', exact: true })).toHaveAttribute('href', '#/revisao/' + previousRevisionId);
    await page.getByRole('link', { name: 'Voltar ao cenário', exact: true }).click();
    await expect(page).toHaveURL(new RegExp('#/revisao/' + previousRevisionId + '$'));
    // A reference from a different scenario must not redirect the user away from the viewed scenario.
    await page.goto('/#/cenario/' + scenarioId + '?revisaoId=' + alternative.revisao.id);
    await expect(page.getByRole('link', { name: 'Voltar ao cenário', exact: true })).toHaveAttribute('href', '#/revisao/' + revisionId);
    await page.goto('/#/cenario/' + scenarioId);
    await page.getByRole('link', { name: 'Voltar ao cenário', exact: true }).click();
    await expect(page).toHaveURL(new RegExp('#/revisao/' + revisionId + '$'));
    await page.getByRole('button', { name: 'Enviar para aprovação', exact: true }).click();
    // Geometry assertions compare the settled layout, rather than two different
    // frames of the dialog's brief entrance transform.
    await modal(page).evaluate(async element => {
      await Promise.all(element.getAnimations().map(animation => animation.finished.catch(() => {})));
    });
    const confirmationGrid = await modal(page).locator('.form-grid').boundingBox();
    const confirmationBox = await modal(page).locator('.form-grid > .info').boundingBox();
    expect(Math.abs(confirmationBox.width - confirmationGrid.width)).toBeLessThan(2);
    await expect(modal(page).locator('.info')).toContainText('Otimista do navegador');
    await expect(modal(page).locator('.info')).toContainText('Revisão #' + revisionId + ' · 2.ª versão');
    await page.screenshot({ path: '../tmp/ui-preview/submissao-aprovacao.png' });
    await page.setViewportSize({ width: 390, height: 844 });
    expect(await modal(page).evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    await page.screenshot({ path: '../tmp/ui-preview/submissao-aprovacao-mobile.png' });
    await page.setViewportSize({ width: 1440, height: 1000 });
    await modal(page).getByRole('button', { name: 'Enviar para aprovação', exact: true }).click();
    await expect(page.getByText('A aguardar aprovação', { exact: true })).toBeVisible();
    expect(await page.getByRole('button', { name: /^Ajustar .+/ }).count()).toBe(0);
    expect(await page.getByRole('button', { name: 'Aprovar e publicar', exact: true }).count()).toBe(0);
  });
  await test.step('devolução independente e correção numa revisão nova', async () => {
    await logout(page);await login(page, 'approver@ui.test');
    await page.getByRole('link', { name: 'Visão geral', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Centro de aprovações', exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Revisões à espera de decisão', exact: true })).toBeVisible();
    await expect(page.locator(`a[href="#/revisao/${revisionId}"]`)).toBeVisible();
    await page.screenshot({ path: '../tmp/ui-preview/aprovador.png', fullPage: true });
    await bell.click();
    await expect(inbox.locator('[data-type=IMPORTACAO]')).toHaveCount(0);
    await inbox.locator(`a[data-type=APROVACAO][href="#/revisao/${revisionId}"]`).click();
    await expect(inbox).toBeHidden();
    await expect(bell.locator('.inbox-count')).toBeHidden();
    await expect(page.getByRole('button', { name: 'Aprovar e publicar', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Devolver', exact: true }).click();
    await modal(page).getByLabel('Motivo da devolução').fill('Ensaio: confirmar pressupostos antes de publicar.');
    await modal(page).getByRole('button', { name: 'Devolver a revisão', exact: true }).click();
    await expect(page.getByText('Devolvida', { exact: true })).toBeVisible();
    await logout(page);await login(page, 'admin@ui.test');
    await bell.click();
    await expect(inbox.locator('[data-type=IMPORTACAO]')).not.toHaveAttribute('data-unread');
    await inbox.locator(`a[data-type=DEVOLUCAO][href="#/revisao/${revisionId}"]`).click();
    await page.getByRole('button', { name: 'Criar nova revisão', exact: true }).click();
    const response = postResponse(page, `/cenarios/${scenarioId}/revisoes`);
    await modal(page).getByRole('button', { name: 'Criar revisão', exact: true }).click();revisionId = (await (await response).json()).id;
    await expect(page).toHaveURL(new RegExp('#/revisao/' + revisionId + '$'));
    await page.getByRole('button', { name: 'Enviar para aprovação', exact: true }).click();
    await modal(page).getByRole('button', { name: 'Enviar para aprovação', exact: true }).click();
    await expect(page.getByText('A aguardar aprovação', { exact: true })).toBeVisible();
    await logout(page);await login(page, 'approver@ui.test');
    await page.locator(`a[href="#/revisao/${revisionId}"]`).click();
    await page.getByRole('button', { name: 'Aprovar e publicar', exact: true }).click();
    const responseApproval = postResponse(page, `/revisoes/${revisionId}/aprovacao`);
    await modal(page).getByRole('button', { name: 'Aprovar e publicar', exact: true }).click();planId = (await (await responseApproval).json()).planoId;
    await expect(page).toHaveURL(new RegExp('#/plano/' + planId + '$'));
    await page.setViewportSize({ width: 320, height: 640 });
    await bell.click();
    await expect(inbox.locator('[data-type=PLANO]')).toHaveAttribute('href', '#/plano/' + planId);
    await expect(inbox.locator('[data-type=APROVACAO]')).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.keyboard.press('Escape');
    await page.setViewportSize({ width: 1440, height: 1000 });
  });
  await test.step('CSV publicado e avaliação com exclusões temporais', async () => {
    const download = page.waitForEvent('download');
    await page.getByRole('button', {name:'Exportar',exact:true}).click();
    await page.getByRole('button', { name: 'Descarregar CSV', exact: true }).click();
    const value = await download;expect(value.suggestedFilename()).toBe(`plano-${planId}.csv`);
    const csv = await readFile(await value.path(), 'utf8');expect(csv).toContain('quantidade_base;quantidade');expect(csv.trim().split(/\r?\n/)).toHaveLength(4);
    await logout(page);await login(page, 'admin@ui.test');
    await page.goto(`/#/plano/${planId}`);
    await page.locator('[popovertarget=plan-operations]').click();
    await page.locator('#plan-operations a').first().click();
    await expect(page.locator('[data-fin-plan]')).toHaveValue(String(planId));
    await expect(page.locator('[data-fin-months-note]')).toContainText('preços de exemplo');
    const fixedCosts=page.locator('[data-amount=fixos]');
    await fixedCosts.fill('711');
    await fixedCosts.blur();
    await page.locator('[data-nav=visao]').click();
    await page.getByRole('button',{name:'Continuar a editar'}).click();
    await expect(fixedCosts).toHaveValue('711');
    await page.goBack();
    await page.getByRole('button',{name:'Continuar a editar'}).click();
    await expect(page).toHaveURL(new RegExp('#/financeiro/'+planId+'$'));
    await expect(fixedCosts).toHaveValue('711');
    await page.setViewportSize({width:390,height:820});
    await expect(page.locator('.brief-row').first()).toContainText('Resultado');
    await expect(page.locator('[data-fin-months]')).toBeHidden();
    await page.getByRole('button',{name:'Tabela completa'}).click();
    await expect(page.locator('[data-fin-months]')).toBeVisible();
    await page.setViewportSize({width:1440,height:1000});
    await page.locator('.finance .page-heading a').click();
    await page.getByRole('button',{name:'Sair sem guardar'}).click();
    await expect(page).toHaveURL(new RegExp('#/plano/'+planId+'$'));
    const planLines = await (await context.request.get(`/api/v1/planos/${planId}/linhas`)).json();
    const lastPlanMonth = planLines.items.at(-1).periodo;
    const planSearch = page.locator('[data-search-key="planLines"]');
    await planSearch.getByLabel('Pesquisar nesta tabela').fill('Produto de ensaio');
    await planSearch.getByLabel('Mês inicial').fill(lastPlanMonth);
    await planSearch.getByLabel('Mês final').fill(lastPlanMonth);
    await planSearch.getByRole('button', { name: 'Pesquisar', exact: true }).click();
    await expect(page.locator('tbody tr')).toHaveCount(1);
    const fullExport = await (await context.request.get(`/api/v1/planos/${planId}/exportacao.csv`)).text();
    expect(fullExport.trim().split(/\r?\n/).length).toBe(planLines.items.length + 1);
    await page.locator('[data-search-key="planLines"]').getByRole('button', { name: 'Limpar filtros', exact: true }).click();
    await expect(page.locator('tbody tr')).toHaveCount(planLines.items.length);
    await page.getByRole('button', { name: 'Criar avaliação', exact: true }).click();
    await modal(page).getByLabel('Lote operacional', { exact: true }).selectOption({ index: 1 });
    await modal(page).getByRole('button', { name: 'Criar avaliação', exact: true }).click();
    await expect(page).toHaveURL(/#\/avaliacao\/\d+$/);
    await expect(page.getByText(/Não há meses comparáveis/)).toBeVisible();
    await expect(page.locator('.metric').filter({ hasText: 'MAE base / aprovado' })).toContainText('Indisponível');
    await expect(page.locator('.metric').filter({ hasText: 'Cobertura da precisão' })).toContainText('0%');
    await expect(page.locator('td:nth-child(4) .reason').filter({ hasText: 'Mês ainda não fechado' })).toHaveCount(2);
    await mkdir('../tmp/ui-preview', { recursive: true });
    await page.screenshot({ path: '../tmp/ui-preview/monitorizacao.png', fullPage: true });
  });
  await test.step('comparação de cenários e conflito sem repetição de ajuste', async () => {
    await page.goto(`/#/cenarios?execucaoId=${executionId}`);
    await page.getByRole('button', { name: 'Novo cenário', exact: true }).click();
    await modal(page).getByLabel('Nome', { exact: true }).fill('Conservador do navegador');
    await modal(page).getByLabel('Tipo', { exact: true }).selectOption('CONSERVADOR');
    await modal(page).getByLabel('Pressupostos').fill('Hipótese conservadora para o ensaio.');
    const created = postResponse(page, '/cenarios');await modal(page).getByRole('button', { name: 'Criar cenário', exact: true }).click();
    const conservative = (await (await created).json()).revisao;
    await expect(page).toHaveURL(new RegExp('#/revisao/' + conservative.id + '$'));
    await page.getByRole('button', { name: /^Ajustar .+/ }).first().click();
    await modal(page).getByLabel('Nova quantidade final').fill('40');await modal(page).getByLabel('Justificação').fill('Texto antigo, não deve sobrescrever o pedido concorrente.');
    const csrf = await (await context.request.get('/api/v1/auth/csrf')).json();
    const lines = await (await context.request.get(`/api/v1/revisoes/${conservative.id}/linhas`)).json();
    const direct = await context.request.post(`/api/v1/revisoes/${conservative.id}/ajustes`, { headers: { [csrf.headerName]: csrf.token }, data: { produtoId: lines.items[0].produtoId, periodo: lines.items[0].periodo, quantidade: '30', justificacao: 'Pedido concorrente do ensaio.', versaoEsperada: 0 } });expect(direct.status()).toBe(201);
    await modal(page).getByRole('button', { name: 'Guardar ajuste', exact: true }).click();
    await expect(modal(page).locator('.form-error')).toContainText('A revisão mudou para a versão 1');
    await modal(page).getByRole('button', { name: 'Atualizar os dados', exact: true }).click();
    const audit = await (await context.request.get(`/api/v1/revisoes/${conservative.id}/ajustes`)).json();expect(audit.totalElements).toBe(1);
    await page.goto(`/#/cenarios?execucaoId=${executionId}`);
    const checks = page.locator('[data-compare]');await checks.nth(0).check();await checks.nth(1).check();
    await page.getByRole('button', { name: 'Comparar selecionadas', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Comparação de cenários', exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Comparação de cenários', exact: true })).toBeFocused();
    await expect(page.locator('.comparison th').filter({ hasText: 'Conservador do navegador' })).toHaveCount(1);
    await expect(page.locator('.comparison th').filter({ hasText: 'Alternativa da mesma previsão' })).toHaveCount(1);
    await expect(page.locator('.legend')).toContainText('Conservador do navegador');
    await expect(page.locator('.legend')).toContainText('Alternativa da mesma previsão');
    await page.screenshot({ path: '../tmp/ui-preview/cenarios.png', fullPage: true });
  });
  await test.step('seletor compacto muda a previsão de origem e limpa comparações de outra previsão', async () => {
    await expect(page.getByRole('heading', { name: 'Base de planeamento', exact: true })).toHaveCount(0);
    const original = await (await context.request.get('/api/v1/execucoes-previsao/' + executionId)).json();
    const csrf = await (await context.request.get('/api/v1/auth/csrf')).json();
    const response = await context.request.post('/api/v1/execucoes-previsao', {
      headers: { [csrf.headerName]: csrf.token }, data: { loteHistoricoId: historyId, tipoSerie: 'VENDAS',
        corteTemporal: new Date().toISOString(), ultimoPeriodoTreino: original.ultimoPeriodoTreino,
        horizonteMeses: 12, metodo: 'MEDIA_MOVEL', parametros: { janela: 3, multiplosPassos: 'RECURSIVO' } }
    });
    expect(response.status()).toBe(201);
    const otherExecution = await response.json();
    await test.step('a previsão anual permite percorrer trimestres e semestres sem perder meses', async () => {
      const detail = await context.newPage();
      try {
        await detail.setViewportSize({ width: 390, height: 844 });
        await detail.goto('/#/previsao/' + otherExecution.id);
        const chart = detail.locator('.chart[data-chart-model]');
        const periods = () => chart.evaluate(el => JSON.parse(el.dataset.chartModel).periods);
        const full = await periods();
        expect(full).toHaveLength(12);
        expect(await chart.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
        await detail.getByRole('button', { name: '3 meses', exact: true }).click();
        const next = detail.getByRole('button', { name: 'Período seguinte' });
        for (const start of [0, 3, 6, 9]) {
          if (start) await next.click();
          expect(await periods()).toEqual(full.slice(start, start + 3));
        }
        await expect(next).toBeDisabled();
        await detail.getByRole('button', { name: '6 meses', exact: true }).click();
        expect(await periods()).toEqual(full.slice(6));
        await detail.getByRole('button', { name: 'Período anterior' }).click();
        expect(await periods()).toEqual(full.slice(0, 6));
        await detail.getByRole('button', { name: '12 meses', exact: true }).click();
        expect(await periods()).toEqual(full);
      } finally { await detail.close(); }
    });
    await page.reload();
    await page.locator('[data-compare]').nth(0).check();await page.locator('[data-compare]').nth(1).check();
    await page.getByRole('button', { name: 'Comparar selecionadas', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Comparação de cenários', exact: true })).toBeVisible();
    await page.getByLabel('Previsão de origem', { exact: true }).selectOption(otherExecution.id);
    await expect(page.getByRole('heading', { name: 'Cenários da previsão #' + otherExecution.id, exact: true })).toBeVisible();
    await expect(page.locator('[data-compare]')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Comparar selecionadas', exact: true })).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Ainda não há cenários para esta previsão' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Novo cenário', exact: true })).toHaveAttribute('data-execution', otherExecution.id);
    await expect(page.getByRole('link', { name: 'Ver previsão', exact: true })).toHaveAttribute('href', '#/previsao/' + otherExecution.id);
    await page.getByLabel('Previsão de origem', { exact: true }).selectOption(executionId);
    await expect(page.getByRole('heading', { name: 'Cenários da previsão #' + executionId, exact: true })).toBeVisible();
    await expect(page.locator('[data-compare]')).toHaveCount(3);
    await expect(page.locator('[data-compare]:checked')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Comparar selecionadas', exact: true })).toBeDisabled();
    await expect(page.getByRole('heading', { name: 'Comparação de cenários', exact: true })).toHaveCount(0);
    await page.screenshot({ path: '../tmp/ui-preview/cenarios-origem-compacta.png', fullPage: true });
    await page.setViewportSize({ width: 390, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
    await expect(page.getByLabel('Previsão de origem', { exact: true })).toBeVisible();
    await page.screenshot({ path: '../tmp/ui-preview/cenarios-origem-compacta-mobile.png', fullPage: true });
    await page.setViewportSize({ width: 1440, height: 1000 });
  });
  await test.step('vista geral e adaptação a ecrã pequeno', async () => {
    await page.getByRole('link', { name: 'Visão geral', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Planos recentes', exact: true })).toBeVisible();
    const dashboard = page.locator('.admin-dashboard');
    await expect(dashboard.locator(".executive")).toContainText("Última avaliação");
    await expect(dashboard.locator(".exec-metric")).toHaveCount(6);
    await expect(dashboard).toContainText('SKU_UI_ONE · un');
    await expect(dashboard.locator('.dashboard-chart .legend')).toContainText('Plano aprovado');
    const published = await (await context.request.get(`/api/v1/planos/${planId}/linhas`)).json();
    const picker = dashboard.getByLabel('Plano dos indicadores');
    const favorite = dashboard.locator('[data-action=favorite-plan]');
    await expect(picker).toContainText('Plano #' + planId);
    await picker.click();
    await expect(dashboard.getByRole('listbox').getByRole('option', {selected:true})).toContainText('Plano #' + planId);
    await picker.press('Escape');
    await expect(picker).toHaveAttribute('aria-expanded', 'false');
    await favorite.click();
    await expect(favorite).toHaveAttribute('aria-pressed', 'true');
    await page.reload();
    await expect(favorite).toHaveAttribute('aria-pressed', 'true');
    await picker.click();
    await expect(dashboard.getByRole('listbox').getByRole('option', {selected:true}).getByLabel('Favorito')).toBeVisible();
    await picker.press('Escape');
    await favorite.click();
    await expect(favorite).toHaveAttribute('aria-pressed', 'false');
    const chart = dashboard.locator('.dashboard-chart .chart');
    const months = chart.locator('[data-chart-point]');
    await expect(months).toHaveCount(published.items.length);
    for (const [i, line] of published.items.entries()) {
      // Each month's accessible name contains all the exact values, including coincident points.
      const approved = displayQuantity(line.quantidade);
      const baseline = displayQuantity(line.quantidadeBase);
      await expect(months.nth(i)).toHaveAccessibleName(new RegExp('Previsão base ' + baseline + ', Plano aprovado ' + approved + '$'));
    }
    const tooltip = chart.getByRole('tooltip');
    const lastMonth = months.last();
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await chart.scrollIntoViewIfNeeded();
    const curves = chart.locator('.chart-lines');
    await expect(curves).toHaveCSS('animation-name', 'reveal');
    await expect(curves).toHaveCSS('animation-duration', '1.4s');
    const baseKey = chart.locator('[data-key-index="0"]');
    await baseKey.click();
    await expect(chart.locator('[data-trace="0"]')).toHaveClass(/hidden-trace/);
    await lastMonth.hover();
    await expect(tooltip.locator('.chart-tooltip-series')).toHaveText(['Plano aprovado']);
    await baseKey.click();
    await expect(chart.locator('[data-trace="0"]')).not.toHaveClass(/hidden-trace/);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect(curves).toHaveCSS('animation-name', 'none');
    await page.emulateMedia({ reducedMotion: null });
    await lastMonth.hover();
    await expect(tooltip).toBeVisible();
    await expect(tooltip.locator('.chart-tooltip-series')).toHaveText(['Previsão base', 'Plano aprovado']);
    await expect(tooltip.locator('.chart-tooltip-period')).toHaveText(displayMonth(published.items.at(-1).periodo));
    await expect(tooltip.locator('[data-series="Plano aprovado"] .chart-tooltip-value')).toHaveText(displayQuantity(published.items.at(-1).quantidade));
    await expect(lastMonth).toHaveAttribute('aria-describedby', await tooltip.getAttribute('id'));
    const boundedTooltip = async chartLocator => chartLocator.evaluate(el => {
      const box = el.getBoundingClientRect(), tip = el.querySelector('.chart-tooltip').getBoundingClientRect();
      return tip.left >= box.left - 1 && tip.right <= box.right + 1 && tip.top >= box.top - 1 && tip.bottom <= box.bottom + 1;
    });
    expect(await boundedTooltip(chart)).toBe(true);
    // The empty plot area selects the nearest month horizontally, regardless of Y.
    const canvas = await chart.locator('.month-canvas').boundingBox();
    const positions = [.4, .8].map(x => ({ x: canvas.x + canvas.width * x, y: canvas.y + 12 }));
    await page.mouse.move(positions[0].x, positions[0].y);
    await expect(tooltip.locator('.chart-tooltip-period')).toHaveText(displayMonth(published.items[1].periodo));
    await expect(tooltip.locator('[data-series="Previsão base"] .chart-tooltip-value')).toHaveText(displayQuantity(published.items[1].quantidadeBase));
    await expect(tooltip.locator('[data-series="Plano aprovado"] .chart-tooltip-value')).toHaveText(displayQuantity(published.items[1].quantidade));
    await expect(months.nth(1)).toHaveAttribute('aria-pressed', 'true');
    await expect(chart.locator('.trace-point.current')).toHaveCount(2);
    await page.mouse.move(positions[1].x, positions[1].y);
    await expect(tooltip.locator('.chart-tooltip-period')).toHaveText(displayMonth(published.items.at(-1).periodo));
    await chart.screenshot({ path: '../tmp/ui-preview/grafico-tooltip.png' });
    await expect(tooltip).toBeVisible();
    await page.mouse.move(1400, 80);
    await expect(tooltip).toBeHidden();
    await expect(lastMonth).not.toHaveAttribute('aria-describedby', /.+/);
    const firstBasePoint = months.first();
    await firstBasePoint.focus();
    await expect(tooltip).toBeVisible();
    await expect(tooltip.locator('.chart-tooltip-series')).toHaveText(['Previsão base', 'Plano aprovado']);
    await expect(tooltip.locator('[data-series="Previsão base"] .chart-tooltip-value')).toHaveText(displayQuantity(published.items[0].quantidadeBase));
    await page.keyboard.press('Escape');
    await expect(tooltip).toBeHidden();
    await expect(firstBasePoint).toBeFocused();
    // A real touch context verifies tap support without changing the user's data or exposing session cookies.
    const touchContext = await context.browser().newContext({ storageState: await context.storageState(), hasTouch: true, viewport: { width: 390, height: 844 } });
    try {
      const touchPage = await touchContext.newPage();
      await touchPage.goto(page.url());
      const touchChart = touchPage.locator('.admin-dashboard .dashboard-chart .chart');
      await touchChart.locator('[data-chart-point]').first().tap();
      await expect(touchChart.getByRole('tooltip')).toBeVisible();
      await expect(touchChart.locator('[data-series="Previsão base"] .chart-tooltip-value')).toHaveText(displayQuantity(published.items[0].quantidadeBase));
      expect(await boundedTooltip(touchChart)).toBe(true);
      await touchPage.getByRole('heading', { name: 'Visão geral', exact: true }).tap();
      await expect(touchChart.getByRole('tooltip')).toBeHidden();
    } finally { await touchContext.close(); }
    await expect(page.locator('#notice')).not.toHaveClass(/visible/, { timeout: 8000 });
    await page.mouse.move(1400, 80);
    await page.screenshot({ path: '../tmp/ui-preview/visao-geral.png', fullPage: true });
    for (const width of [1920, 1024, 820]) {
      await page.setViewportSize({ width, height: 1000 });
      const nav = page.locator('#main-navigation');
      if (width === 820) {
        await expect(nav).toBeHidden();
        await page.getByRole('button', { name: 'Abrir navegação' }).click();
      }
      await expect(nav).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
      if (width === 1920) {
        const headingBounds = await page.locator('.page-heading').boundingBox();
        expect(headingBounds.x).toBeLessThan(80);
        expect(headingBounds.width).toBeGreaterThan(width - 160);
        const groups = await nav.locator(':scope > *').evaluateAll(nodes => nodes.map(node => ({ left: node.getBoundingClientRect().left, right: node.getBoundingClientRect().right })));
        expect(groups).toHaveLength(5);
        const gaps = groups.slice(1).map((group, i) => group.left - groups[i].right);
        expect(Math.min(...gaps)).toBeGreaterThan(12);
        expect(Math.max(...gaps) - Math.min(...gaps)).toBeLessThan(2);
      }
      await page.screenshot({ path: `../tmp/ui-preview/visao-geral-${width}.png`, fullPage: true });
      if (width === 820) await page.getByRole('button', { name: 'Fechar navegação' }).click();
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.getByRole('heading', { name: 'Visão geral', exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
    await page.screenshot({ path: '../tmp/ui-preview/mobile.png', fullPage: true });
    await page.setViewportSize({ width: 1440, height: 1000 });
  });
  await test.step('personalizar a Visão geral, voltar a carregar e repor', async () => {
    const open = () => page.locator('.layout-trigger').click();
    const panel = page.locator('.layout-dialog');
    const finish = async () => {
      await panel.getByRole('button', { name: 'Concluir', exact: true }).click();
      await expect(panel).toHaveCount(0);
      await page.reload();
      await expect(page.locator('.layout-trigger')).toBeVisible();
    };
    await open();
    await panel.locator('[data-row=route] [data-step="-1"]').press('Enter');
    await panel.locator('[data-choice=plans]').click();
    await panel.locator('[data-tab=metrics]').click();
    await panel.locator('[data-choice=service]').click();
    await panel.locator('[data-tab=links]').click();
    await panel.locator('[data-choice=alertas]').click();
    await finish();
    await expect(page.locator('.overview-links a')).toHaveAttribute('href', '#/alertas');
    await expect(page.locator('[data-block=plans]')).toBeHidden();
    await expect(page.locator('[data-indicator=service]')).toBeHidden();
    await expect(page.locator('.planning-route ~ .executive')).toBeVisible();
    await open();
    await panel.locator('[data-reset-layout]').click();
    await finish();
    await expect(page.locator('.overview-links')).toBeHidden();
    await expect(page.locator('[data-block=plans]')).toBeVisible();
    await expect(page.locator('[data-indicator=service]')).toBeVisible();
  });
  await test.step('painéis de planeador e comercial com ações adequadas ao papel', async () => {
    await logout(page);await login(page, 'planner@ui.test');
    await page.getByRole('link', { name: 'Visão geral', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Espaço de planeamento', exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Revisões em preparação', exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Revisões devolvidas', exact: true })).toBeVisible();
    expect(await page.getByRole('link', { name: 'Equipa', exact: true }).count()).toBe(0);
    await page.screenshot({ path: '../tmp/ui-preview/planeador.png', fullPage: true });
    await page.setViewportSize({ width: 390, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
    await expect(page.getByRole('heading', { name: 'Espaço de planeamento', exact: true })).toBeVisible();
    await page.screenshot({ path: '../tmp/ui-preview/planeador-mobile.png', fullPage: true });
    await page.setViewportSize({ width: 1440, height: 1000 });
    await logout(page);await login(page, 'commercial@ui.test');
    await page.getByRole('link', { name: 'Visão geral', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Acompanhamento comercial', exact: true })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Comparar cenários', exact: true })).toBeVisible();
    await openSection(page,'previsoes');
    await expect(page.getByRole('heading', { name: 'Execuções de previsão', exact: true })).toBeVisible();
    expect(await page.getByRole('button', { name: 'Gerar previsão', exact: true }).count()).toBe(0);
    await page.goto('/#/lote/' + historyId);
    await expect(page.getByRole('heading', { name: 'Registos validados', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Gerar previsão', exact: true })).toHaveCount(0);
  });
  await test.step('consumidor e expiração da sessão', async () => {
    await logout(page);await login(page, 'consumer@ui.test');
    await page.getByRole('link', { name: 'Visão geral', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Planos e resultados', exact: true })).toBeVisible();
    expect((await context.request.get('/api/v1/revisoes?estado=EM_REVISAO')).status()).toBe(403);
    expect(await page.locator('[data-nav=importacoes]').count()).toBe(0);
    expect(await page.getByRole('link', { name: 'Equipa', exact: true }).count()).toBe(0);
    await openSection(page,'planos');
    await expect(page.getByRole('heading', { name: 'Planos publicados', exact: true })).toBeVisible();
    await expect(page.getByText(`Plano #${planId}`, { exact: true })).toBeVisible();
    await page.keyboard.press('Meta+k');
    const search = page.getByRole('dialog',{name:'Pesquisa global'});
    await expect(search.locator('[data-scope]')).toHaveText(['Tudo','Produtos','Planos']);
    await search.getByRole('combobox').fill('plano '+planId);
    await search.getByRole('combobox').press('Enter');
    await expect(page).toHaveURL(new RegExp('#/plano/'+planId+'$'));
    await expect(page.getByRole('heading',{name:'Plano aprovado #'+planId,exact:true})).toBeVisible();
    await page.goto('/#/cenarios');await expect(page.getByRole('alert')).toContainText('O teu perfil não tem acesso');
    await context.clearCookies();await page.goto('/#/planos');
    await expect(page.getByRole('heading', { name: 'Entrar na aplicação' })).toBeVisible();
    expect(await page.locator('.shell').count()).toBe(0);
  });
  expect(errors).toEqual([]);
});

test('atalhos de teclado respeitam a escrita, as permissões e a preferência da conta',async({page})=>{
  await page.goto('/');
  await login(page,'admin@ui.test');
  const press=key=>page.keyboard.press(key);
  const help=page.getByRole('dialog',{name:'Atalhos de teclado'});
  await expect(page.locator('#conteudo h1')).toBeVisible();
  await press('?');
  await expect(help).toBeVisible();
  await expect(help).toContainText('Importações');
  await press('Escape');
  await press('g');await press('p');
  const search=page.locator('#product-search input[name=q]');
  await expect(search).toBeVisible();
  await press('/');
  await expect(search).toBeFocused();
  await page.keyboard.type('gn?/gi');
  await expect(search).toHaveValue('gn?/gi');
  await search.blur();
  await press('n');
  const form=page.locator('#command-form');
  await expect(form).toBeVisible();
  // Count valid submissions without creating any catalogue entries.
  await form.evaluate(el=>{
    el.dataset.calls='0';
    el.addEventListener('submit',e=>{
      e.preventDefault();e.stopPropagation();el.dataset.calls=String(Number(el.dataset.calls)+1);
    });
  });
  await press('Control+s');
  await expect(form).toHaveAttribute('data-calls','0');
  await form.locator('[name=codigo]').fill('TECLAS');
  await form.locator('[name=nome]').fill('Teste');
  await form.locator('[name=unidade]').fill('un');
  await press('Control+s');
  await press('Meta+Enter');
  await expect(form).toHaveAttribute('data-calls','2');
  await press('Escape');
  await expect(form).toHaveCount(0);
  await page.goto('/#/conta');
  const toggle=page.locator('[data-enable-keys]');
  await expect(toggle).toBeChecked();
  await toggle.uncheck();
  await expect(toggle).toBeEnabled();
  await page.reload();
  await expect(toggle).toBeEnabled();
  await expect(toggle).not.toBeChecked();
  await press('?');
  await expect(help).toBeHidden();
  await profileButton(page).click();
  await page.locator('[data-shortcuts]').click();
  await expect(help).toContainText('desativados');
  await press('Escape');
  await toggle.check();
  await expect(toggle).toBeEnabled();
  await logout(page);
  await login(page,'consumer@ui.test');
  await expect(page.locator('#conteudo h1')).toBeVisible();
  await press('?');
  await expect(help).toBeVisible();
  await expect(help).not.toContainText('Importações');
  await expect(help).not.toContainText('Cenários');
  await press('Escape');
  await press('g');await press('i');
  await expect(page).toHaveURL(/#\/visao$/);
});

test('um consumidor consulta a conta, gere a foto e altera a palavra-passe', async ({ page, context }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await login(page, 'consumer@ui.test');
  const account = profileButton(page);
  await account.click();
  await expect(page.locator('[data-nav=equipa]')).toHaveCount(0);
  await page.getByRole('link', { name: 'A minha conta', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'A minha conta', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Dados da conta', exact: true })).toBeVisible();
  await expect(page.getByText('consumer@ui.test', { exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  const photoEditor = page.locator('.profile-photo-editor');
  await expect(photoEditor).not.toHaveAttribute('open', '');
  await expect(page.getByLabel('Fotografia', { exact: true })).toBeHidden();
  await expect(page.getByLabel('Palavra-passe atual', { exact: true })).toHaveCount(0);
  await expect(account.locator('img')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Remover foto', exact: true })).toHaveCount(0);
  await photoEditor.locator('summary').click();

  const savePhoto = async (colour) => {
    const image = await page.evaluate(fill => {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 32;
      const drawing = canvas.getContext('2d');
      drawing.fillStyle = fill;
      drawing.fillRect(0, 0, canvas.width, canvas.height);
      return canvas.toDataURL('image/png').split(',')[1];
    }, colour);
    await page.getByLabel('Fotografia', { exact: true }).setInputFiles({
      name: 'perfil.png',
      mimeType: 'image/png',
      buffer: Buffer.from(image, 'base64'),
    });
    const uploaded = page.waitForResponse(response =>
      response.request().method() === 'PUT' && new URL(response.url()).pathname === '/api/v1/auth/foto');
    await page.getByRole('button', { name: 'Guardar foto', exact: true }).click();
    expect((await uploaded).status()).toBe(204);
    await expect(account.locator('img')).toBeVisible();
    await expect.poll(() => account.locator('img').evaluate(image => image.naturalWidth)).toBeGreaterThan(0);
    await expect(page.getByRole('button', { name: 'Remover foto', exact: true })).toBeVisible();
    const response = await context.request.get('/api/v1/auth/foto');
    expect(response.ok()).toBe(true);
    return response.body();
  };

  const originalPhoto = await savePhoto('#1e473d');
  const replacementPhoto = await savePhoto('#be7c53');
  expect(replacementPhoto.equals(originalPhoto)).toBe(false);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'A minha conta', exact: true })).toBeVisible();
  await expect(account.locator('img')).toBeVisible();
  const savedPhoto = await context.request.get('/api/v1/auth/foto');
  expect((await savedPhoto.body()).equals(replacementPhoto)).toBe(true);

  await photoEditor.locator('summary').click();
  await page.getByRole('button', { name: 'Remover foto', exact: true }).click();
  await modal(page).getByRole('button', { name: 'Confirmar remoção', exact: true }).click();
  await expect(account.locator('img')).toHaveCount(0);
  expect((await context.request.get('/api/v1/auth/foto')).status()).toBe(404);

  const newPassword = password + '-perfil';
  await page.getByRole('button', { name: 'Alterar palavra-passe', exact: true }).click();
  const currentPassword = page.getByLabel('Palavra-passe atual', { exact: true });
  await expect(page.locator('[data-action="begin-current-password"]')).toHaveCount(0);
  await expect(currentPassword).toBeEmpty();
  await expect(currentPassword).toHaveJSProperty('readOnly', true);
  await currentPassword.click();
  await expect(currentPassword).toHaveJSProperty('readOnly', false);
  await expect(currentPassword).toBeEmpty();
  await currentPassword.evaluate(input => {
    input.value = 'valor-injetado-sem-edicao';
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await expect(currentPassword).toBeEmpty();
  await currentPassword.pressSequentially('rascunho-a-descartar');
  await expect(currentPassword).toHaveValue('rascunho-a-descartar');
  expect(await currentPassword.evaluate(input => {
    const paste = new ClipboardEvent('paste', { bubbles: true, cancelable: true });
    const drop = new Event('drop', { bubbles: true, cancelable: true });
    return !input.dispatchEvent(paste) && !input.dispatchEvent(drop);
  })).toBe(true);
  await currentPassword.evaluate(input => {
    input.value += 'texto-colado';
    input.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertFromPaste' }));
  });
  await expect(currentPassword).toHaveValue('rascunho-a-descartar');
  // Pause in the click handler so the intermediate state is observable even on slow CI runners.
  const security = page.locator('.profile-security');
  await security.evaluate(section => section.addEventListener('click', () => {
    const [collapse] = section.getAnimations();
    const halfway = collapse.effect.getTiming().duration / 2;
    for (const animation of section.getAnimations({ subtree: true })) {
      animation.pause();
      animation.currentTime = halfway;
    }
  }, { once: true }));
  await page.getByRole('button', { name: 'Cancelar', exact: true }).click();
  await expect(currentPassword).toBeEmpty();
  await expect(page.locator('#account-password-form')).toHaveJSProperty('inert', true);
  await expect(page.getByRole('button', { name: 'Alterar palavra-passe', exact: true })).toBeFocused();
  const [expanded, middle, collapsed] = await security.evaluate(section => {
    const [collapse] = section.getAnimations();
    const [from, to] = collapse.effect.getKeyframes();
    const height = section.getBoundingClientRect().height;
    for (const animation of section.getAnimations({ subtree: true })) animation.finish();
    return [parseFloat(from.height), height, parseFloat(to.height)];
  });
  expect(expanded).toBeGreaterThan(middle);
  expect(middle).toBeGreaterThan(collapsed);
  await expect(currentPassword).toHaveCount(0);
  await page.getByRole('button', { name: 'Alterar palavra-passe', exact: true }).click();
  await expect(currentPassword).toBeEmpty();
  await page.getByLabel('Nova palavra-passe', { exact: true }).fill(newPassword);
  await page.getByLabel('Confirmar nova palavra-passe', { exact: true }).fill(newPassword);
  await page.getByRole('button', { name: 'Guardar nova palavra-passe', exact: true }).click();
  await expect(page.locator('#account-password-form .form-error')).toHaveText('Introduz a tua palavra-passe atual para continuar.');
  await currentPassword.click();
  await expect(currentPassword).toBeEmpty();
  await expect(currentPassword).toBeFocused();
  await currentPassword.pressSequentially(password);
  await page.getByRole('button', { name: 'Guardar nova palavra-passe', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Entrar na aplicação' })).toBeVisible();
  await login(page, 'consumer@ui.test', newPassword);
  await expect(page.getByRole('heading', { name: 'Planos e resultados', exact: true })).toBeVisible();
});

test('o guia dá as boas-vindas uma vez e pode repetir-se pelo perfil', async ({page}) => {
  await page.goto('/');
  await login(page,'admin@ui.test');
  const invite = page.getByRole('complementary',{name:'Boas-vindas'});
  const tour = page.getByRole('dialog',{name:'Guia da NexoPlan'});
  await invite.getByRole('button',{name:'Iniciar guia'}).click();
  await expect(tour).toContainText('Passo 1 de');
  await page.keyboard.press('ArrowRight');
  await expect(tour).toContainText('Catálogo de produtos');
  await tour.getByText('Anterior').click();
  await expect(tour).toContainText('Passo 1 de');
  await tour.getByText('Ignorar').click();
  await page.reload();
  await expect(page.locator('#conteudo h1')).toBeVisible();
  await expect(invite).toHaveCount(0);
  await page.setViewportSize({width:320,height:640});
  await profileButton(page).click();
  await page.getByRole('button',{name:'Guia da NexoPlan'}).click();
  const total = await tour.locator('progress').evaluate(el=>el.max);
  for (let i=1;i<total;i++) {
    await expect(page.locator('[data-guide-target]')).toBeInViewport();
    await tour.getByText('Seguinte').click();
  }
  await tour.getByText('Concluir').click();
  await expect(tour).toHaveCount(0);
  await expect(profileButton(page)).toBeFocused();
});

test('login móvel e navegação por teclado sem deslocação horizontal', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Entrar na aplicação' })).toBeVisible();
  await page.keyboard.press('Tab');await expect(page.getByRole('link', { name: 'Saltar para o conteúdo' })).toBeFocused();
  await page.keyboard.press('Enter');expect(page.url()).not.toContain('#conteudo');
  const theme = page.getByRole('button', { name: 'Modo escuro', exact: true });
  await expect(theme).toHaveAttribute('aria-pressed', 'false');
  await theme.click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(theme).toHaveAttribute('aria-pressed', 'true');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  await login(page, 'admin@ui.test');
  await expect(theme).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('heading', { name: 'Visão geral', exact: true })).toBeVisible();
  await page.setViewportSize({ width: 320, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  await expect(page.locator('.topbar .brand')).toHaveAccessibleName('NexoPlan');
  await page.getByRole('button',{name:'Pesquisa global'}).click();
  const filters = page.getByRole('group',{name:'Filtrar resultados'});
  await expect(filters.getByRole('button',{name:'Cenários'})).toBeVisible();
  expect(await filters.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  await page.getByRole('button',{name:'Fechar pesquisa'}).click();
  await expect(page.getByRole('button',{name:'Pesquisa global'})).toBeFocused();
  await page.locator('[data-action=toggle-nav]').click();
  const stocks = await page.locator('[data-nav=stocks]').boundingBox();
  const alerts = await page.locator('[data-nav=alertas]').boundingBox();
  expect(stocks.x + stocks.width).toBeLessThan(alerts.x);
  await page.locator('[data-action=toggle-nav]').click();
  await theme.click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  await page.setViewportSize({ width: 390, height: 844 });
  const navigation = page.getByRole('navigation', { name: 'Navegação principal' });
  const toggle = page.locator('[data-action=toggle-nav]');
  await expect(navigation).toBeHidden();
  await expect(toggle).toHaveAccessibleName('Abrir navegação');
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await toggle.click();
  await expect(navigation).toBeVisible();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(toggle).toHaveAccessibleName('Fechar navegação');
  await page.keyboard.press('Escape');
  await expect(navigation).toBeHidden();
  await expect(toggle).toBeFocused();
  await toggle.click();
  await openSection(page,'produtos');
  await expect(page).toHaveURL(/#\/produtos$/);
  await expect(navigation).toBeHidden();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await page.getByRole('button', { name: 'Novo produto', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeVisible();await page.keyboard.press('Escape');await expect(page.getByRole('dialog')).not.toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
});

test('fotos opcionais no catálogo e avatares de perfil na equipa', async ({ page, context }) => {
  const photo = async (name, color, product = false) => {
    const buffer = await page.evaluate(({ color, product }) => {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 96;
      const image = canvas.getContext('2d');
      image.fillStyle = '#ede9dc';
      image.fillRect(0, 0, 96, 96);
      image.fillStyle = color;
      if (product) {
        image.fillRect(39, 13, 18, 11);
        image.beginPath();
        image.roundRect(29, 24, 38, 57, 7);
        image.fill();
        image.fillStyle = '#faf7eb';
        image.fillRect(29, 46, 38, 17);
      } else {
        image.beginPath();
        image.arc(48, 33, 15, 0, 2 * Math.PI);
        image.ellipse(48, 72, 26, 22, 0, 0, 2 * Math.PI);
        image.fill();
      }
      return canvas.toDataURL('image/png').split(',')[1];
    }, { color, product });
    return { name, mimeType: 'image/png', buffer: Buffer.from(buffer, 'base64') };
  };
  const loaded = async image => {
    await expect(image).toBeVisible();
    await expect.poll(() => image.evaluate(el => el.naturalWidth)).toBeGreaterThan(0);
  };

  await page.goto('/');
  await login(page, 'admin@ui.test');
  await test.step('criação e edição de produtos com e sem foto', async () => {
    await openSection(page,'produtos');
    const search = page.locator('#product-search');
    const filterExamples = async () => {
      await search.getByLabel('Procurar no catálogo', { exact: true }).fill('UI_FOTO');
      await search.getByRole('button', { name: 'Pesquisar', exact: true }).click();
    };
    await filterExamples();
    const productForm = modal(page);
    const save = productForm.getByRole('button', { name: 'Guardar produto', exact: true });
    const photoField = productForm.getByLabel('Foto do produto', { exact: true });
    const row = code => page.getByRole('row').filter({ has: page.getByText(code, { exact: true }) });
    const create = async (code, name, file) => {
      await page.getByRole('button', { name: 'Novo produto', exact: true }).click();
      await productForm.getByLabel('Código', { exact: true }).fill(code);
      await productForm.getByLabel('Nome do produto', { exact: true }).fill(name);
      if (file) await photoField.setInputFiles(file);
      const created = postResponse(page, '/produtos');
      await save.click();
      const response = await created;
      expect(response.ok()).toBe(true);
      await expect(productForm).toBeHidden();
      await expect(row(code)).toBeVisible();
      return response.json();
    };
    const withoutPhoto = await create('UI_FOTO_ACESSORIO', 'Tampa de substituição');
    expect(withoutPhoto.temFoto).toBe(false);
    await expect(row(withoutPhoto.codigo).locator('.product-thumbnail svg')).toBeVisible();
    await expect(row(withoutPhoto.codigo).locator('.product-thumbnail img')).toHaveCount(0);

    const first = await photo('garrafa-verde.png', '#285a46', true);
    const replacement = await photo('garrafa-terracota.png', '#a6533d', true);
    const product = await create('UI_FOTO_GARRAFA', 'Garrafa térmica 500 ml', first);
    expect(product.temFoto).toBe(true);
    const picturePath = '/api/v1/produtos/' + product.id + '/foto';
    const productImage = row(product.codigo).locator('.product-thumbnail img');
    await expect(productImage).toHaveAttribute('src', new RegExp('^' + picturePath + '(?:[?]|$)'));
    await loaded(productImage);
    const original = await (await context.request.get(picturePath)).body();

    const edit = row(product.codigo).getByRole('button', { name: /^Editar .+/ });
    await edit.click();
    await loaded(productForm.locator('img[src^="' + picturePath + '"]'));
    await photoField.setInputFiles(replacement);
    await save.click();
    await expect(productForm).toBeHidden();
    const updated = await context.request.get(picturePath);
    expect(updated.ok()).toBe(true);
    expect((await updated.body()).equals(original)).toBe(false);
    await page.reload();
    await filterExamples();
    await loaded(productImage);
    await page.screenshot({ path: '../tmp/ui-preview/produtos-fotos.png', fullPage: true });

    await edit.click();
    await productForm.getByLabel('Remover foto ao guardar', { exact: true }).check();
    await save.click();
    await expect(productForm).toBeHidden();
    await expect(productImage).toHaveCount(0);
    await expect(row(product.codigo).locator('.product-thumbnail svg')).toBeVisible();
    expect((await context.request.get(picturePath)).status()).toBe(404);
  });

  await test.step('o administrador vê a foto de outro membro e as iniciais dos restantes', async () => {
    await logout(page);
    await login(page, 'approver@ui.test');
    await profileButton(page).click();
    await page.getByRole('link', { name: 'A minha conta', exact: true }).click();
    await page.locator('.profile-photo-editor > summary').click();
    await page.getByLabel('Fotografia', { exact: true }).setInputFiles(await photo('perfil.png', '#285a46'));
    const uploaded = page.waitForResponse(response =>
      response.request().method() === 'PUT' && new URL(response.url()).pathname === '/api/v1/auth/foto');
    await page.getByRole('button', { name: 'Guardar foto', exact: true }).click();
    expect((await uploaded).status()).toBe(204);
    const profile = await (await context.request.get('/api/v1/auth/me')).json();
    const stored = await (await context.request.get('/api/v1/auth/foto')).body();
    const picturePath = '/api/v1/utilizadores/' + profile.id + '/foto';
    expect((await context.request.get(picturePath)).status()).toBe(403);

    await logout(page);
    await login(page, 'admin@ui.test');
    await profileButton(page).click();
    await page.getByRole('link', { name: 'Equipa', exact: true }).click();
    const members = email => page.getByRole('row').filter({ hasText: email }).locator('.member-avatar');
    const profileImage = members('approver@ui.test').locator('img');
    await expect(profileImage).toHaveAttribute('src', new RegExp('^' + picturePath + '(?:[?]|$)'));
    await loaded(profileImage);
    const adminResponse = await context.request.get(picturePath);
    expect(adminResponse.ok()).toBe(true);
    expect((await adminResponse.body()).equals(stored)).toBe(true);
    const initials = members('commercial@ui.test');
    await expect(initials).toBeVisible();
    await expect(initials).toHaveText('C');
    await expect(initials.locator('img')).toHaveCount(0);
    await page.getByRole('row').filter({ hasText: 'approver@ui.test' }).getByRole('button', { name: /^Consultar .+/ }).click();
    const portrait = modal(page).locator('.member-portrait img');
    await loaded(portrait);
    expect((await portrait.boundingBox()).width).toBeGreaterThanOrEqual(104);
    await expect(modal(page).getByRole('heading', { name: profile.nome, exact: true })).toBeVisible();
    await page.keyboard.press('Escape');
    await page.getByRole('row').filter({ hasText: 'commercial@ui.test' }).getByRole('button', { name: /^Consultar .+/ }).click();
    await expect(modal(page).locator('.member-portrait')).toHaveText('C');
    await expect(modal(page).locator('.member-portrait img')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await page.screenshot({ path: '../tmp/ui-preview/equipa-avatares.png', fullPage: true });
  });
});

test('catálogo alterna entre lista e galeria mantendo a pesquisa', async ({ page, context }) => {
  await page.goto('/');
  await login(page, 'admin@ui.test');
  const csrf = await (await context.request.get('/api/v1/auth/csrf')).json();
  const photo = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 180;
    const drawing = canvas.getContext('2d');
    drawing.fillStyle = '#f6f1e5';
    drawing.fillRect(0, 0, 180, 180);
    drawing.fillStyle = '#2a6049';
    drawing.beginPath();
    drawing.roundRect(61, 46, 58, 102, 12);
    drawing.fill();
    drawing.fillRect(73, 29, 34, 19);
    drawing.fillStyle = '#e2d6b1';
    drawing.fillRect(61, 84, 58, 34);
    return canvas.toDataURL('image/png').split(',')[1];
  });
  for (let i = 1; i <= 14; i++) {
    const codigo = 'UI_VISTA_' + String(i).padStart(2, '0');
    const product = { codigo, nome: i === 1 ? 'Garrafa térmica 500 ml' : 'Artigo de ensaio ' + i, unidade: 'un' };
    const headers = { [csrf.headerName]: csrf.token };
    const response = i === 1
      ? await context.request.post('/api/v1/produtos', { headers, multipart: {
          produto: { name: 'produto.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(product)) },
          foto: { name: 'garrafa.png', mimeType: 'image/png', buffer: Buffer.from(photo, 'base64') }
        } })
      : await context.request.post('/api/v1/produtos', { headers, data: product });
    expect(response.status()).toBe(201);
  }

  await openSection(page,'produtos');
  const toolbar = page.locator('#product-search');
  const input = toolbar.getByRole('searchbox');
  const search = toolbar.getByRole('button', { name: 'Pesquisar', exact: true });
  const view = toolbar.getByRole('group', { name: 'Vista do catálogo' });
  const list = view.getByRole('button', { name: 'Lista', exact: true });
  const gallery = view.getByRole('button', { name: 'Galeria', exact: true });
  const cards = page.locator('.product-gallery > li');
  await expect(list).toHaveAttribute('aria-pressed', 'true');
  await input.fill('UI_VISTA');
  await gallery.press('Space');
  await expect(gallery).toHaveAttribute('aria-pressed', 'true');
  await expect(gallery).toBeFocused();
  await expect(input).toHaveValue('UI_VISTA');
  await expect(cards).toHaveCount(8);
  await expect(page.locator('.pagination')).toContainText('14 registos · Página 1 de 2');
  const bottle = cards.filter({ has: page.getByRole('heading', { name: 'Garrafa térmica 500 ml' }) });
  await expect.poll(() => bottle.locator('img').evaluate(img => img.naturalWidth)).toBeGreaterThan(0);
  await expect(cards.nth(1).getByText('Sem foto')).toBeVisible();
  await page.setViewportSize({ width: 1366, height: 768 });
  await expect(cards.first()).toBeInViewport({ ratio: 1 });
  await expect(cards.last()).toBeInViewport({ ratio: 1 });
  await expect(page.locator('.pagination')).toBeInViewport({ ratio: 1 });
  await expect.poll(() => cards.evaluateAll(items =>
    new Set(items.map(item => item.getBoundingClientRect().top)).size
  )).toBe(2);
  await page.screenshot({ path: '../tmp/ui-preview/produtos-galeria.png' });

  await page.getByRole('button', { name: 'Seguinte', exact: true }).click();
  await expect(cards).toHaveCount(6);
  await expect(page.locator('.pagination')).toContainText('Página 2 de 2');
  await expect(cards.first()).toContainText('UI_VISTA_09');
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  await list.click();
  await expect(list).toHaveAttribute('aria-pressed', 'true');
  await expect(input).toHaveValue('UI_VISTA');
  await expect(page.locator('tbody tr')).toHaveCount(10);
  await expect(page.locator('.pagination')).toContainText('Página 1 de 2');
  await test.step('guardar e recuperar colunas, tamanho, ordenação e filtro pessoal',async()=>{
    const edit=page.locator('[data-custom-table]');
    const dialog=page.locator('.table-editor');
    await page.locator('[data-column=codigo]').click();
    await expect(page.locator('th[aria-sort=ascending]')).toBeVisible();
    await edit.click();
    await dialog.locator('[data-size="25"]').click();
    await dialog.getByLabel('Subir Estado').press('Enter');
    await dialog.getByLabel('Unidade',{exact:true}).click();
    await dialog.getByText('Concluir').click();
    await expect(page.locator('tbody tr')).toHaveCount(14);
    await page.locator('[data-save-filter]').click();
    await dialog.getByLabel('Nome do filtro').fill('Artigos do teste');
    await dialog.getByText('Guardar e aplicar').click();
    await expect(page.locator('[data-use]')).toBeVisible();
    await page.reload();
    await page.locator('[data-use]').click();
    await expect(input).toHaveValue('UI_VISTA');
    await expect(page.locator('tbody tr')).toHaveCount(14);
    await expect(page.locator('th').nth(1)).toHaveText('Estado');
    await expect(page.locator('th').nth(2)).toBeHidden();
    await expect(page.locator('th[aria-sort=ascending]')).toBeVisible();
    page.once('dialog',d=>d.accept());
    await page.locator('[data-delete]').click();
    await expect(page.locator('[data-use]')).toHaveCount(0);
    await edit.click();
    await dialog.locator('[data-reset]').click();
    await dialog.getByText('Concluir').click();
    await expect(input).toHaveValue('');
    await expect(page.locator('th').nth(1)).toHaveText('Unidade');
    await input.fill('UI_VISTA');
  });
  await gallery.click();
  await bottle.getByRole('button', { name: 'Editar', exact: true }).click();
  await expect(modal(page).getByLabel('Código', { exact: true })).toHaveValue('UI_VISTA_01');
  await modal(page).getByRole('button', { name: 'Cancelar', exact: true }).click();
  await input.fill('UI_VISTA_SEM_RESULTADO');
  await search.click();
  await expect(page.getByRole('heading', { name: 'Nenhum produto encontrado' })).toBeVisible();

  await page.reload();
  await expect(gallery).toHaveAttribute('aria-pressed', 'true');
  await input.fill('UI_VISTA');
  await search.click();
  await expect(cards).toHaveCount(8);
  for (const [width, columns] of [[1440, 4], [1024, 3], [680, 2], [390, 1]]) {
    await page.setViewportSize({ width, height: 900 });
    await expect.poll(() => page.locator('.product-gallery').evaluate(el =>
      getComputedStyle(el).gridTemplateColumns.split(' ').length
    )).toBe(columns);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  await page.screenshot({ path: '../tmp/ui-preview/produtos-galeria-mobile.png' });

  await page.setViewportSize({ width: 1440, height: 900 });
  await logout(page);
  await login(page, 'commercial@ui.test');
  await openSection(page,'produtos');
  await expect(gallery).toHaveAttribute('aria-pressed', 'true');
  await expect(cards).toHaveCount(8);
  await expect(cards.getByRole('button', { name: 'Editar' })).toHaveCount(0);
});

test('administrador elimina produtos sem histórico e arquiva os que já foram usados', async ({ page, context }) => {
  await page.goto('/');
  await login(page, 'admin@ui.test');
  const csrf = await (await context.request.get('/api/v1/auth/csrf')).json();
  const headers = { [csrf.headerName]: csrf.token };
  const created = await context.request.post('/api/v1/produtos', {
    headers,
    data: { codigo: 'UI_DELETE_ONLY', nome: 'Produto temporário para eliminar', unidade: 'un' }
  });
  expect(created.status()).toBe(201);
  const unused = await created.json();
  const history = await context.request.post('/api/v1/lotes', {
    headers,
    multipart: {
      tipo: 'HISTORICO',
      origem: 'Ensaio de preservação do catálogo',
      ficheiro: {
        name: 'catalogo-historico.csv', mimeType: 'text/csv',
        buffer: Buffer.from('produto;periodo;tipo;quantidade;unidade;disponivel_em\nSKU_UI_ONE;2025-01;VENDAS;10;un;2025-02-01T00:00:00Z\n')
      }
    }
  });
  expect(history.status()).toBe(201);

  await openSection(page,'produtos');
  const toolbar = page.locator('#product-search');
  const query = toolbar.getByRole('searchbox');
  const search = toolbar.getByRole('button', { name: 'Pesquisar', exact: true });
  const status = toolbar.getByLabel('Estado', { exact: true });
  await expect(status).toHaveValue('ativo');
  await query.fill('UI_DELETE_ONLY');
  await search.click();
  await page.getByRole('row').filter({ hasText: 'UI_DELETE_ONLY' }).getByRole('button', { name: /^Editar .+/ }).click();
  await modal(page).getByRole('button', { name: 'Eliminar produto', exact: true }).click();
  await expect(modal(page).getByRole('heading', { name: 'Eliminar produto', exact: true })).toBeVisible();
  await expect(modal(page)).toContainText(unused.nome);
  const deletion = page.waitForResponse(response => response.request().method() === 'DELETE' && new URL(response.url()).pathname === '/api/v1/produtos/' + unused.id);
  await modal(page).getByRole('button', { name: 'Eliminar definitivamente', exact: true }).click();
  expect((await deletion).status()).toBe(204);
  await expect(modal(page)).not.toBeVisible();
  await expect(page.getByRole('heading', { name: 'Nenhum produto encontrado', exact: true })).toBeVisible();
  expect((await context.request.get('/api/v1/produtos/' + unused.id)).status()).toBe(404);

  await query.fill('SKU_UI_ONE');
  await search.click();
  await page.getByRole('row').filter({ hasText: 'SKU_UI_ONE' }).getByRole('button', { name: /^Editar .+/ }).click();
  await modal(page).getByRole('button', { name: 'Eliminar produto', exact: true }).click();
  const refusal = page.waitForResponse(response => response.request().method() === 'DELETE');
  await modal(page).getByRole('button', { name: 'Eliminar definitivamente', exact: true }).click();
  expect((await refusal).status()).toBe(409);
  await expect(modal(page).locator('.form-error')).toContainText('histórico');
  await modal(page).getByRole('button', { name: 'Arquivar produto', exact: true }).click();
  await expect(modal(page).getByRole('heading', { name: 'Arquivar produto', exact: true })).toBeVisible();
  const archived = page.waitForResponse(response => response.request().method() === 'PATCH' && new URL(response.url()).pathname.startsWith('/api/v1/produtos/'));
  await modal(page).getByRole('button', { name: 'Arquivar produto', exact: true }).click();
  expect((await archived).status()).toBe(200);
  await expect(modal(page)).not.toBeVisible();
  await expect(page.getByRole('heading', { name: 'Nenhum produto encontrado', exact: true })).toBeVisible();
  await status.click();
  await page.locator('#field-options').getByRole('option', {name:'Arquivados'}).click();
  await expect(page.getByRole('row').filter({ hasText: 'SKU_UI_ONE' })).toBeVisible();
  const listHeader = await page.locator('.catalogue-controls').boundingBox();
  await toolbar.getByRole('button', { name: 'Galeria', exact: true }).click();
  await expect(status).toHaveValue('inativo');
  const card = page.locator('.product-gallery > li').filter({ hasText: 'SKU_UI_ONE' });
  await expect(card).toBeVisible();
  const galleryHeader = await page.locator('.catalogue-controls').boundingBox();
  expect(galleryHeader.y).toBe(listHeader.y);
  expect(galleryHeader.height).toBe(listHeader.height);
  await expect(page.locator('.catalogue-controls .pagination')).toBeVisible();

  await card.getByRole('button', { name: 'Editar', exact: true }).click();
  await expect(modal(page).getByLabel('Produto ativo', { exact: true })).not.toBeChecked();
  await modal(page).getByLabel('Produto ativo', { exact: true }).check();
  await modal(page).getByRole('button', { name: 'Guardar produto', exact: true }).click();
  await expect(modal(page)).not.toBeVisible();
  await status.selectOption('ativo');
  await expect(card).toBeVisible();
});

test('tempos por produto paginam e alteram apenas a seleção entre páginas', async ({page})=>{
  await page.route('**/capacity-test', route=>route.fulfill({contentType:'text/html',body:'<main></main>'}));
  await page.goto('/capacity-test');
  await page.evaluate(async()=>{
    const {capacityView}=await import('/assets/capacity.mjs');
    const rows=Array.from({length:100},(_,i)=>({produtoId:i+1,produto:'NX-'+(i+1),periodo:'2025-01',unidade:'un',quantidade:'60'}));
    const api={all:path=>path==='/planos'?[{id:1,revisaoId:2}]:rows,
      get:path=>path.includes('?')?[]:{nome:'Inicial',versao:0}};
    const view=await capacityView({api,writer:()=>true},1,()=>'');
    const main=document.querySelector('main');
    main.innerHTML=view.html;
    view.mount(main);
  });
  const field=name=>page.locator('[data-'+name+']');
  await field('page-pick').check();
  await page.locator('[data-patch=hours]').fill('120');
  page.once('dialog',dialog=>dialog.accept());
  await field('apply-picks').click();
  await expect(field('period')).toHaveValue('120');
  await expect(field('product')).toHaveCount(10);
  await field('add').click();
  await field('mark-page').check();
  await field('next').click();
  await field('mark').first().check();
  await expect(field('selected')).toContainText('11 selecionados');
  await field('bulk-center').selectOption('1');
  await field('bulk-rate').fill('2');
  page.once('dialog',dialog=>dialog.accept());
  await field('apply-selection').click();
  await field('filter-center').selectOption('1');
  await expect(field('count')).toContainText('1 a 10 de 11');
  await field('size').selectOption('25');
  await expect(field('rate')).toHaveCount(11);
  await expect(field('rate').last()).toHaveValue('2');
  await field('filter-center').selectOption('');
  await field('size').selectOption('50');
  await expect(field('product')).toHaveCount(50);
  await field('search').fill('NX-100');
  await expect(field('rate')).toHaveValue('1');
  await field('rate').fill('3');
  await field('rate').blur();
  await field('search').clear();
  await field('next').click();
  await expect(field('rate').last()).toHaveValue('3');
  await field('mark-all').click();
  await expect(field('selected')).toContainText('100 selecionados');
});

test('a lista de stocks e o plano mensal mantêm-se independentes', async ({page})=>{
  await page.route('**/stock-test',route=>route.fulfill({contentType:'text/html',body:'<main></main>'}));
  await page.goto('/stock-test');
  await page.evaluate(async()=>{
    const {stockView}=await import('/assets/stocks.mjs');
    const rows=Array.from({length:24},(_,i)=>({produtoId:String(i+1),produto:'NX-'+(i+1),periodo:'2026-03',unidade:'un',quantidade:'60'}));
    const api={all:path=>path==='/planos'?[{id:'1',revisaoId:'2'}]:rows,get:async()=>[]};
    const view=await stockView({api,writer:()=>true},'1',new URLSearchParams(),(a,b,c,actions)=>actions);
    const main=document.querySelector('main');
    main.innerHTML=view.html;
    view.mount(main);
  });
  const monthly=page.locator('.cap-section .stock-table tbody tr');
  await expect(monthly).toBeVisible();
  await expect(monthly).toContainText('Risco de rutura');
  await page.locator('.stock-list summary').click();
  const inventory=page.locator('[data-inventory] tbody tr');
  await expect(inventory).toHaveCount(10);
  await page.locator('[data-find-stock]').fill('inexistente');
  await page.locator('[data-inventory] [data-reset-products]').click();
  await expect(page.locator('[data-find-stock]')).toBeFocused();
  await expect(inventory).toHaveCount(10);
  await page.locator('[data-find-stock]').fill('NX-24');
  await expect(inventory).toHaveCount(1);
  await page.locator('input[name=saldo]').fill('300');
  await expect(monthly).toContainText('Excesso');
  await expect(inventory).toContainText('NX-24');
});

test('planeamento financeiro separa simulação, orçamento e relatório mensal', async ({page})=>{
  await page.route('**/finance-test',route=>route.fulfill({contentType:'text/html',body:'<main></main>'}));
  await page.goto('/finance-test');
  await page.evaluate(async()=>{
    const {financeView}=await import('/assets/finance.mjs');
    const rows=Array.from({length:12},(_,i)=>({produtoId:String(i+1),produto:'NX-'+(i+1),periodo:'2026-03',unidade:'un',quantidade:'60',quantidadeBase:'50'}));
    const api={all:path=>path==='/planos'?[{id:'1',revisaoId:'2'}]:rows,get:async path=>path.startsWith('/stocks')?[]:{versao:0}};
    const view=await financeView({api,writer:()=>true},'1',(a,b,c,actions)=>actions);
    const main=document.querySelector('main');
    main.innerHTML=view.html;
    view.mount(main);
  });
  await page.locator('[data-page-pick]').check();
  await page.locator('[data-fin-next]').click();
  await page.locator('[data-bulk-key]').first().check();
  await page.locator('[data-patch=custo]').fill('0');
  await page.locator('[data-patch=preco]').fill('14.5');
  page.once('dialog',dialog=>dialog.accept());
  await page.locator('[data-apply-picks]').click();
  await expect(page.locator('[data-amount=custo]').first()).toHaveValue('0');
  await expect(page.locator('[data-amount=custo]').last()).toHaveValue('6');
  await expect(page.locator('[data-amount=armazenagem]').first()).toHaveValue('0.05');
  await page.locator('[data-fin-prev]').click();
  await expect(page.locator('[data-amount=preco]').first()).toHaveValue('14.5');
  const result=page.locator('[data-fin-compare] tbody tr');
  await expect(result).toHaveCount(2);
  for (const name of ['Quantidade vendida','Preço de venda','Custo unitário'])
    await expect(page.getByRole('slider',{name,exact:true})).toHaveAttribute('aria-valuetext','0%');
  await page.locator('[data-shift-cost=price]').press('ArrowRight');
  await expect(page.locator('[data-shift-cost=price]')).toHaveAttribute('aria-valuetext','1%');
  await expect(page.locator('[data-fin-months-note]')).toContainText('Simulação');
  await expect(result).toHaveCount(3);
  await page.locator('[data-fin-clear]').click();
  await expect(result).toHaveCount(2);
  await page.locator('[data-fin-next]').click();
  await expect(page.locator('[data-sku]')).toHaveCount(2);
  await page.locator('[data-amount=limite]').fill('1');
  await page.locator('[data-amount=limite]').blur();
  await expect(page.locator('[data-fin-advice]')).toContainText('Limite ultrapassado');
  await expect(page.locator('.fin-paper table')).toHaveCount(2);
});

test('reunião S&OP com decisão, tarefa, acompanhamento e ata', async ({page})=>{
  await page.goto('/');
  await login(page,'admin@ui.test');
  await page.getByRole('link',{name:'Calendário',exact:true}).click();
  await page.getByRole('button',{name:'Novo compromisso'}).click();
  const dialog=modal(page);
  await dialog.locator('[name=titulo]').fill('Revisão mensal de vendas');
  const date=await dialog.locator('[name=dia]').inputValue();
  const plan=dialog.locator('[name=planoId]');
  await expect(plan).toBeEnabled();
  if (await plan.locator('option').count()>1) {
    await plan.selectOption({index:1});
    await expect(dialog.locator('[name=ordem]')).toHaveValue(/Plano #/);
  }
  await dialog.getByRole('button',{name:'Guardar'}).click();
  await page.locator('.meeting-summary').filter({hasText:'Revisão mensal de vendas'}).click();
  await page.getByRole('button',{name:'Registar decisão'}).click();
  await dialog.locator('[name=texto]').fill('Rever a quantidade encomendada');
  await page.keyboard.press('Escape');
  await page.getByRole('button',{name:'Registar decisão'}).click();
  await dialog.getByRole('button',{name:'Recuperar rascunho'}).click();
  await expect(dialog.locator('[name=texto]')).toHaveValue('Rever a quantidade encomendada');
  await dialog.getByRole('button',{name:'Registar decisão'}).click();
  await expect(page.locator('.meeting article')).toContainText('Rever a quantidade encomendada');
  await page.getByRole('button',{name:'Atribuir tarefa'}).click();
  await dialog.locator('[name=titulo]').fill('Contactar fornecedor');
  await dialog.locator('[name=decisaoId]').selectOption({index:1});
  await dialog.locator('[name=responsavelId]').selectOption({index:1});
  await dialog.locator('[name=prazo]').fill(date);
  await dialog.getByRole('button',{name:'Atribuir tarefa'}).click();
  await expect(page.locator('.meeting-task')).toContainText('Contactar fornecedor');
  await page.getByRole('button',{name:'Concluir reunião'}).click();
  await expect(page.getByRole('button',{name:'Reabrir reunião'})).toBeVisible();
  await page.locator('[data-progress]').selectOption('CONCLUIDA');
  await expect(page.locator('.meeting')).toContainText('1 de 1 tarefas concluídas');
  const download=page.waitForEvent('download');
  await page.locator('[data-pdf]').click();
  expect((await download).suggestedFilename()).toMatch(/NexoPlan-ata-\d+.pdf/);
  await page.setViewportSize({width:360,height:800});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  await page.getByRole('link',{name:'Voltar ao calendário'}).click();
  await page.getByLabel('Pesquisar reuniões, decisões ou tarefas').fill('fornecedor');
  await expect(page.locator('.meeting-summary')).toContainText('Revisão mensal de vendas');
});

test('histórico da equipa permite pesquisar, consultar e exportar a atividade',async ({page})=>{
  await page.goto('/');
  await login(page,'admin@ui.test');
  await profileButton(page).hover();
  await page.getByRole('link',{name:'Histórico de atividade'}).click();
  const view=page.locator('.activity');
  await expect(view.locator('[name=autor]')).toBeVisible();
  await view.locator('[name=area]').selectOption('Conta');
  await view.locator('[name=q]').fill('Sessão iniciada');
  await view.getByRole('button',{name:'Pesquisar',exact:true}).click();
  const first=view.locator('.activity-entry').first();
  await expect(first).toContainText('Sessão iniciada');
  await first.locator('summary').click();
  await expect(first.locator('.activity-detail')).toContainText('Utilizador #');
  const download=page.waitForEvent('download');
  await view.locator('[data-export]').click();
  const csv=await readFile(await (await download).path(),'utf8');
  expect(csv).toContain('Sessão iniciada');
  expect(csv).not.toContain('Sessão terminada');
  expect(csv).not.toContain(password);
  await page.setViewportSize({width:360,height:800});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});

test('ciclo mensal liga o planeamento à visão geral', async ({page})=>{
  await page.goto('/');
  await login(page,'admin@ui.test');
  await page.getByRole('button',{name:'Planeamento',exact:true}).hover();
  await page.locator('[data-nav=ciclos]').click();
  await page.getByRole('button',{name:'Novo ciclo'}).click();
  const dialog=page.locator('.cycles dialog');
  await dialog.getByRole('button',{name:'Criar ciclo'}).click();
  await expect(page.locator('.cycle-row')).toHaveCount(7);
  await page.locator('.cycle-row').first().getByRole('button',{name:'Editar'}).click();
  await dialog.locator('[name=iniciada]').check();
  await dialog.locator('textarea').fill('Rever dados');
  await dialog.getByRole('button',{name:'Guardar'}).click();
  await expect(page.locator('.cycle-row').first()).toContainText('Rever dados');
  await page.getByRole('button',{name:'Associar registos'}).click();
  await expect(dialog.locator('select')).toHaveCount(2);
  await dialog.getByRole('button',{name:'Planos',exact:true}).click();
  await dialog.locator('[data-origin-search]').fill('sem correspondência');
  await expect(dialog.locator('[data-origin-count]')).toHaveText('0 resultados');
  await dialog.locator('[data-origin-search]').clear();
  await expect(dialog.locator('[name=origem]')).toHaveValue('');
  await dialog.getByRole('button',{name:'Cancelar'}).click();
  await page.setViewportSize({width:360,height:800});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  await page.goto('/#/visao');
  await expect(page.locator('.cycle-strip')).toContainText('0 de 7 etapas');
});

test('matriz ABC/XYZ filtra produtos e abre o stock da referência escolhida',async({page})=>{
  await page.goto('/');
  await login(page,'admin@ui.test');
  await page.route('**/api/v1/abcxyz',r=>r.fulfill({json:[{id:'4',inicio:'2025-01',fim:'2025-12',orcamento:true}]}));
  await page.route('**/api/v1/abcxyz/4?*',r=>r.fulfill({json:{
    versao:1,total:100,lote:'13',serie:'VENDAS',inicio:'2024-01',fim:'2024-12',
    produtos:[{id:'1',nome:'Café',codigo:'NX-01',abc:'A',xyz:'X',cv:8,registos:12,peso:80,quantidade:40,custo:2,valor:80},
    {id:'2',nome:'Leite',codigo:'NX-02',abc:'B',xyz:'Z',cv:40,registos:12,peso:20,quantidade:20,custo:1,valor:20}]
  }}));
  await openSection(page,'abcxyz');
  await expect(page.locator('.seg-cell')).toHaveCount(9);
  await page.locator('[data-group=BZ]').click();
  await expect(page.locator('.seg-product')).toHaveCount(1);
  await expect(page.locator('.seg-overview aside')).toContainText('Controlar a exposição');
  await page.locator('.seg-product summary').click();
  await expect(page.locator('.seg-product a')).toHaveAttribute('href','#/stocks/4?produto=2');
  await page.locator('.seg-title [data-filter=""]').click();
  await page.locator('.seg-filters input').fill('cafe');
  await expect(page.locator('.seg-product')).toContainText('NX-01');
  await page.setViewportSize({width:360,height:800});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});

test('rascunhos locais respeitam o utilizador, a versão e os outros separadores', async ({page,context})=>{
  await context.route('**/draft-test',r=>r.fulfill({contentType:'text/html',body:'<form><textarea name="texto">Inicial</textarea></form>'}));
  async function mount(p,id=1,version=1) {
    await p.goto('/draft-test');
    await p.evaluate(async ({id,version})=>{
      const {formDraft}=await import('/assets/drafts.mjs');
      window.editor=formDraft({state:{user:{id}}},document.querySelector('form'),'teste',version);
    },{id,version});
  }
  await mount(page);
  await page.locator('textarea').fill('Primeira edição');
  await mount(page,2);
  await expect(page.locator('.local-draft')).toBeHidden();
  await mount(page,1,2);
  await expect(page.locator('.local-draft')).toContainText('Os dados mudaram');
  await expect(page.locator('[data-recover]')).toBeHidden();
  await mount(page);
  await page.locator('[data-recover]').click();
  await expect(page.locator('textarea')).toHaveValue('Primeira edição');
  const second=await context.newPage();
  await mount(second);
  await second.locator('[data-recover]').click();
  await second.locator('textarea').fill('Segundo separador');
  await second.evaluate(()=>window.editor.flush());
  await page.locator('textarea').fill('Sem substituir');
  await expect(page.locator('.local-draft')).toContainText('noutro separador');
  await mount(page);
  await page.locator('[data-recover]').click();
  await expect(page.locator('textarea')).toHaveValue('Segundo separador');
  page.once('dialog',d=>d.accept());
  await page.locator('[data-discard]').click();
  await expect(page.locator('textarea')).toHaveValue('Inicial');
  await mount(page);
  await expect(page.locator('.local-draft')).toBeHidden();
  await page.evaluate(()=>{Storage.prototype.setItem=()=>{throw new Error('Sem espaço');};});
  await page.locator('textarea').fill('Proposta');
  await expect(page.locator('.local-draft')).toContainText('Não foi possível guardar');
  await expect(page.locator('textarea')).toHaveValue('Proposta');
});

test('acessibilidade no início de sessão, navegação e criação de produtos', async ({page}) => {
  const audit = async () => {
    const {violations} = await new AxeBuilder({page})
      .withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa'])
      .analyze();
    expect(violations.map(v => [v.id,v.nodes.map(n => n.target)])).toEqual([]);
  };
  await page.emulateMedia({reducedMotion:'reduce',colorScheme:'light'});
  await page.goto('/');
  const email = page.getByLabel('Email',{exact:true});
  await expect(email).toBeVisible();
  await audit();
  await email.fill('email-incompleto');
  await email.press('Enter');
  await expect(email).toHaveAttribute('aria-invalid','true');
  await expect(email).toHaveAccessibleDescription(/email válido/);
  await login(page,'admin@ui.test');
  await expect(page.locator('#conteudo h1')).toBeVisible();
  const data = page.locator('#main-navigation .nav-trigger').first();
  const products = page.locator('#main-navigation [data-nav=produtos]');
  await data.press('ArrowDown');
  await expect(products).toBeFocused();
  await page.keyboard.press('End');
  await expect(products).not.toBeFocused();
  await page.keyboard.press('Escape');
  await expect(data).toBeFocused();
  await data.press('ArrowDown');
  await page.keyboard.press('Enter');
  const create = page.getByRole('button',{name:'Novo produto',exact:true});
  await expect(create).toBeVisible();
  await audit();
  await page.emulateMedia({reducedMotion:'reduce',colorScheme:'dark'});
  await page.setViewportSize({width:320,height:640});
  await create.press('Enter');
  await expect(modal(page)).toBeVisible();
  await audit();
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await page.keyboard.press('Escape');
  await expect(create).toBeFocused();
});

test('catálogo com 2 000 produtos carrega apenas a página visível', async ({page}) => {
  const modules = new Set();
  page.on('request', request => {
    const path = new URL(request.url()).pathname;
    if (path.endsWith('.mjs')) modules.add(path);
  });
  await page.goto('/');
  await expect(page.locator('#login-form')).toBeVisible();
  expect(modules.has('/assets/views.mjs')).toBe(false);
  await login(page,'admin@ui.test');
  await expect(page.locator('#conteudo h1')).toBeVisible();
  expect(modules.has('/assets/calendar.mjs')).toBe(false);
  const pages = [];
  let release;
  const ready = new Promise(resolve => { release = resolve; });
  await page.route('**/api/v1/produtos?*',async route=>{
    const params = new URL(route.request().url()).searchParams;
    const size = Number(params.get('size')), index = Number(params.get('page'));
    pages.push(index);
    await ready;
    const items = Array.from({length:size}, (_,i)=>{
      const id = String(index*size+i+1);
      return {id,codigo:'PERF-'+id,nome:'Artigo '+id,unidade:'un',ativo:true};
    });
    await route.fulfill({json:{items,page:index,size,totalPages:Math.ceil(2000/size),totalElements:2000}});
  });
  await openSection(page,'produtos');
  try { await expect(page.locator('.page-loading')).toBeVisible(); }
  finally { release(); }
  await expect(page.locator('.photo-cell')).not.toHaveCount(0);
  const size = await page.locator('.photo-cell').count();
  expect(size).toBeLessThanOrEqual(100);
  await page.locator('[data-action=page][data-key=products]:enabled').last().click();
  await expect(page.locator('.photo-cell strong').first()).toHaveText('PERF-'+(size+1));
  await expect(page.locator('.photo-cell')).toHaveCount(size);
  expect(pages).toEqual([0,1]);
});

test('calendário e promoções acompanham a previsão e os ajustes do cenário', async ({page}) => {
  await page.goto('/');
  await login(page,'admin@ui.test');
  const dialog = modal(page);
  const month = new Date().toISOString().slice(0,7);
  async function upload(type,buffer) {
    await openSection(page,'importacoes');
    await page.getByRole('button',{name:'Importar CSV',exact:true}).click();
    await dialog.locator('select[name=tipo]').selectOption(type);
    await dialog.getByLabel('Origem',{exact:true}).fill('Contexto de ensaio');
    if (type !== 'HISTORICO') {
      const download = page.waitForEvent('download');
      await dialog.getByText('Descarregar exemplo CSV').click();
      const sample = await readFile(await (await download).path(),'utf8');
      expect(sample.split('\r\n')[0]).toBe(buffer.toString().split('\n')[0]);
    }
    await dialog.locator('input[type=file]').setInputFiles({name:type+'.csv',mimeType:'text/csv',buffer});
    const result = postResponse(page,'/lotes');
    await dialog.getByRole('button',{name:'Importar e validar'}).click();
    const response = await result;
    expect(response.status()).toBe(201);
    const {id} = await response.json();
    await expect(page).toHaveURL(new RegExp('#/lote/'+id+'$'));
    await expect(page.getByRole('heading',{name:'Registos validados'})).toBeVisible();
    return id;
  }
  const history = await upload('HISTORICO',await readFile(process.env.SOP_UI_HISTORY));
  const calendar = await upload('CALENDARIO',Buffer.from(`periodo;dias_uteis;feriados;periodo_especial\n${month};18;1;Época alta\n`));
  await expect(page.locator('tbody')).toContainText('Época alta');
  const campaign = await upload('PROMOCOES',Buffer.from(`produto;inicio;fim;descricao\nSKU_UI_ONE;${month}-01;${month}-15;Campanha <especial>\n`));
  await page.getByRole('button',{name:'Gerar previsão',exact:true}).click();
  await expect(dialog.locator('[name=lotePromocoesId]')).toHaveValue(campaign);
  await dialog.locator('[name=loteCalendarioId]').selectOption(calendar);
  const search = dialog.getByRole('combobox',{name:'Histórico validado'});
  await search.fill('#'+history);
  await search.press('Enter');
  await dialog.getByRole('button',{name:'Gerar previsão',exact:true}).click();
  const context = page.locator('section.panel').filter({hasText:'Calendário e promoções'});
  await expect(context).toContainText('Época alta');
  await expect(context).toContainText('Campanha <especial>');
  await page.getByRole('link',{name:/Explorar cenários/}).click();
  await page.locator('[data-kind=scenario]').first().click();
  await dialog.getByLabel('Nome',{exact:true}).fill('Ajustes de campanha');
  await dialog.getByLabel('Pressupostos',{exact:true}).fill('Época alta');
  await dialog.getByRole('button',{name:'Criar cenário'}).click();
  await expect(context).toContainText('Campanha <especial>');
});
