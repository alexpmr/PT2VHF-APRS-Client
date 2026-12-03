// Tela "Apoie o projeto" no Chromium, contra o app real (ver tools/smoke_support_ui.py).
// Configuração assinada por chave DESCARTÁVEL; nenhuma requisição sai para a internet.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const OK = process.env.SUPPORT_OK_URL;
const OFFLINE = process.env.SUPPORT_OFFLINE_URL;
const LAN = process.env.SUPPORT_LAN_URL;
const SHOTS = process.env.SUPPORT_SHOTS;
const JSQR = process.env.JSQR_PATH;
const WARNING = 'Antes de confirmar o Pix, confira o nome e os dados do beneficiário apresentados pelo seu banco.';
const UNAVAILABLE = 'Contribuições temporariamente indisponíveis. As demais funcionalidades permanecem operacionais.';

function crc16(text) {
  // Implementação independente da do app, só para conferir o BR Code lido do QR.
  let crc = 0xffff;
  for (const byte of Buffer.from(text, 'ascii')) {
    crc ^= byte << 8;
    for (let i = 0; i < 8; i++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

async function openApp(browser, origin, opts = {}) {
  const context = await browser.newContext({ viewport: { width: 1366, height: 768 }, ...opts });
  const page = await context.newPage();
  const errors = [];
  const external = [];
  const support = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', request => { if (request.url().includes('/api/support/')) support.push(request); });
  await page.route('**/*', route => {
    const url = route.request().url();
    if (url.startsWith(origin + '/')) return route.continue();
    external.push(url);
    return route.abort();
  });
  await page.goto(origin);
  await page.waitForTimeout(1500);
  for (const id of ['officialSiteNoticeClose', 'whatsNewClose', 'onboardingSkip']) {
    const button = page.locator('#' + id);
    if (await button.isVisible()) await button.click();
  }
  const onboarding = page.locator('#onboardingModal');
  await onboarding.waitFor({ state: 'visible', timeout: 4000 }).catch(() => {});
  if (await onboarding.isVisible()) {
    await page.locator('#onboardingSkip').click();
    await onboarding.waitFor({ state: 'hidden' });
  }
  // A aba Configuração abre sozinha as sugestões de SSID logo depois (banco novo sem indicativo).
  await page.waitForTimeout(600);
  const ssidClose = page.locator('#ssidHelpModal .ssid-help-footer [data-ssid-help-close]');
  if (await ssidClose.isVisible()) await ssidClose.click();
  return { context, page, errors, external, support };
}

async function shot(page, name) {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: path.join(SHOTS, name + '.png') });
}

(async () => {
  assert.ok(OK && OFFLINE, 'Use tools/smoke_support_ui.py');
  const browser = await chromium.launch({ headless: true });
  try {
    // 1) Configuração válida.
    const app = await openApp(browser, OK, { permissions: ['clipboard-read', 'clipboard-write'] });
    const { page } = app;
    assert.equal(app.support.length, 0, 'nada é consultado antes de abrir a tela');
    const header = page.locator('#headerSupportButton');
    assert.ok(await header.isVisible(), 'botão ♥ no cabeçalho');
    assert.equal(await page.locator('[data-open-support]').count(), 2, 'Sobre e Ajuda');
    await header.click();
    const dialog = page.locator('#supportDialog');
    await dialog.waitFor({ state: 'visible' });
    await page.locator('#supportPix').waitFor({ state: 'visible' });
    assert.equal(app.support.filter(r => r.url().endsWith('/api/support/status')).length >= 1, true);
    const amounts = await page.locator('#supportAmounts button').allTextContents();
    assert.deepEqual(amounts.slice(0, 4).map(s => s.replace(/\s/g, ' ')), ['R$ 10,00', 'R$ 25,00', 'R$ 50,00', 'R$ 100,00']);
    assert.equal(amounts[4], 'Valor livre');
    assert.ok(await page.getByText(WARNING).isVisible(), 'aviso do beneficiário sempre visível');
    assert.equal(await page.locator('#supportBmc small').textContent(), 'buymeacoffee.com');
    assert.equal(await page.locator('#supportSponsors small').textContent(), 'github.com');
    assert.equal(await page.locator('#supportSiteHost').textContent(), '(www.pt2vhf.com)');
    await shot(page, '1-tela-pt');

    // Pix de R$ 25,00: QR desenhado no canvas, Pix Copia e Cola com o valor.
    await page.locator('#supportAmounts button', { hasText: 'R$ 25,00' }).click();
    await page.locator('#supportPixResult').waitFor({ state: 'visible' });
    const payload = await page.locator('#supportPayload').inputValue();
    assert.match(payload, /^000201.*540525\.00.*6304[0-9A-F]{4}$/);
    assert.equal(payload.slice(-4), crc16(payload.slice(0, -4)), 'CRC16 conferido de forma independente');
    assert.equal(await page.locator('#supportBeneficiary').textContent(), 'TESTE NAO USAR — BRASILIA');
    assert.equal(await page.locator('#supportAmounts button', { hasText: 'R$ 25,00' }).getAttribute('aria-pressed'), 'true');
    if (JSQR) {
      await page.addScriptTag({ path: JSQR });
      const decoded = await page.evaluate(() => {
        const c = document.getElementById('supportQr');
        const d = c.getContext('2d').getImageData(0, 0, c.width, c.height);
        const r = window.jsQR(d.data, c.width, c.height);
        return r && r.data;
      });
      assert.equal(decoded, payload, 'QR Code lido de volta é igual ao Pix Copia e Cola');
      console.log('QR Code decodificado com jsQR: igual ao Pix Copia e Cola');
    } else {
      console.log('AVISO: JSQR_PATH ausente; QR Code não decodificado nesta execução');
    }
    await shot(page, '2-pix-25');

    // Copiar usa o código em memória, mesmo se o campo for alterado.
    await page.evaluate(() => { document.getElementById('supportPayload').value = 'ADULTERADO'; });
    await page.locator('#supportCopy').click();
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), payload);
    assert.match(await page.locator('#supportCopyStatus').textContent(), /Copiar não confirma o pagamento/);

    // Valor livre: sem campo 54.
    await page.locator('#supportAmounts button', { hasText: 'Valor livre' }).click();
    await page.locator('#supportPixResult').waitFor({ state: 'visible' });
    const free = await page.locator('#supportPayload').inputValue();
    assert.ok(!/5303986540/.test(free) && free.includes('5303986' + '5802BR'), 'sem valor no código livre');

    // Outro valor: válido, fora da faixa e inválido.
    await page.locator('#supportCustom').fill('12,34');
    await page.locator('#supportCustomGo').click();
    await page.waitForFunction(() => document.getElementById('supportPayload').value.includes('540512.34'));
    for (const [typed, message] of [['0,50', 'Valor fora da faixa permitida.'], ['10000,01', 'Valor fora da faixa permitida.'],
      ['abc', 'Valor inválido.'], ['', 'Informe um valor.']]) {
      await page.locator('#supportCustom').fill(typed);
      await page.locator('#supportCustomGo').click();
      await page.waitForFunction(m => document.getElementById('supportStatus').textContent === m, message);
      assert.ok(await page.locator('#supportPixResult').isHidden(), typed);
    }

    // Links: o backend abre; a tela informa só o nome do meio.
    for (const id of ['supportSponsors', 'supportBmc']) {
      const reply = page.waitForResponse(r => r.url().endsWith('/api/support/open'));
      await page.locator('#' + id).click();
      const response = await reply;
      const sent = JSON.parse(response.request().postData());
      assert.deepEqual(Object.keys(sent), ['method']);
      assert.equal((await response.json()).opened, true);
    }

    // Escape fecha e devolve o foco ao botão do cabeçalho.
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'hidden' });
    assert.equal(await page.evaluate(() => document.activeElement.id), 'headerSupportButton');

    // Abertura pela aba Sobre e pela Ajuda.
    for (const tab of ['about', 'help']) {
      await page.locator(`.tab[data-tab="${tab}"]`).click();
      await page.locator(`#tab-${tab} [data-open-support]`).click();
      await dialog.waitFor({ state: 'visible' });
      await page.locator('#supportClose').click();
      await dialog.waitFor({ state: 'hidden' });
    }
    await page.locator('.tab[data-tab="map"]').click();

    // Idiomas: inglês e tailandês.
    for (const [language, label, warning] of [
      ['en', 'Support the project', "Before confirming the Pix, check the recipient's name and details shown by your bank."],
      ['th-TH', 'สนับสนุนโครงการ', 'ก่อนยืนยัน Pix โปรดตรวจสอบชื่อและข้อมูลผู้รับเงินที่ธนาคารของคุณแสดง']]) {
      await page.locator('#languageQuickCurrent').click();
      const saved = page.waitForResponse(r => r.url().endsWith('/api/config') && r.request().method() === 'POST');
      await page.locator(`.language-quick-option[data-language="${language}"]`).click();
      await saved;
      await page.waitForFunction(text => document.querySelector('#headerSupportButton .support-label').textContent === text, label);
      await header.click();
      await page.locator('#supportPix').waitFor({ state: 'visible' });
      assert.ok(await page.getByText(warning).isVisible(), language);
      await shot(page, '3-tela-' + language);
      await page.locator('#supportClose').click();
    }
    // Volta ao português para a próxima execução.
    await page.locator('#languageQuickCurrent').click();
    await page.locator('.language-quick-option[data-language="pt-BR"]').click();
    await page.waitForTimeout(500);

    // Tema claro e janela estreita.
    await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'light'));
    await header.click();
    await page.locator('#supportPix').waitFor({ state: 'visible' });
    await page.setViewportSize({ width: 380, height: 760 });
    const box = await page.locator('#supportDialog .support-box').boundingBox();
    assert.ok(box.width <= 380, 'cabe na janela estreita');
    await shot(page, '4-claro-estreito');
    await page.locator('#supportClose').click();

    assert.deepEqual(app.errors, []);
    assert.deepEqual(app.external.filter(u => /pt2vhf\.com|\/\/github\.com\/sponsors|buymeacoffee|qrserver|chart\.googleapis|analytics/i.test(u)), [],
      'nenhuma requisição externa ligada ao apoio');
    await app.context.close();

    // 2) Sem rede e sem cache: indisponível, sem meios.
    const off = await openApp(browser, OFFLINE);
    await off.page.locator('#headerSupportButton').click();
    await off.page.waitForFunction(m => document.getElementById('supportStatus').textContent === m, UNAVAILABLE);
    assert.ok(await off.page.locator('#supportPix').isHidden());
    assert.ok(await off.page.locator('#supportLinks').isHidden());
    await shot(off.page, '5-indisponivel');
    assert.deepEqual(off.errors, []);
    await off.context.close();

    // 2b) Configuração publicada no site, conferida pela chave de produção embutida.
    const PUBLISHED = process.env.SUPPORT_PUBLISHED_URL;
    if (PUBLISHED) {
      const pub = await openApp(browser, PUBLISHED);
      await pub.page.locator('#headerSupportButton').click();
      await pub.page.locator('#supportPix').waitFor({ state: 'visible' });
      const shown = { pix: await pub.page.locator('#supportPix').isVisible(), bmc: await pub.page.locator('#supportBmc').isVisible(),
        sponsors: await pub.page.locator('#supportSponsors').isVisible() };
      await pub.page.locator('#supportAmounts button').first().click();
      await pub.page.locator('#supportPixResult').waitFor({ state: 'visible' });
      await shot(pub.page, '6-configuracao-publicada');
      console.log('Configuração publicada (chave de produção): meios exibidos ' + JSON.stringify(shown));
      assert.ok(shown.pix || shown.bmc || shown.sponsors);
      assert.deepEqual(pub.errors, []);
      await pub.context.close();
    }

    // 3) Acesso por outro aparelho da rede: nada de apoio no HTML nem nas rotas.
    if (LAN) {
      const lan = await openApp(browser, LAN);
      assert.equal(await lan.page.locator('#headerSupportButton').count(), 0);
      assert.equal(await lan.page.locator('#supportDialog').count(), 0);
      assert.equal(await lan.page.locator('[data-open-support]').count(), 0);
      const status = await lan.page.evaluate(async () => (await fetch('/api/support/status')).status);
      assert.equal(status, 404);
      await lan.context.close();
      console.log('Acesso pela rede (' + LAN + '): sem tela de apoio, rota 404');
    } else {
      console.log('AVISO: sem endereço de rede local; acesso remoto não exercitado no navegador');
    }
    console.log('PASS: tela de apoio no Chromium (Pix, QR, copiar, links, foco, idiomas, tema claro, janela estreita, indisponível)');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exit(1); });
