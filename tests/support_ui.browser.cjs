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
const WARNING = 'Antes de confirmar o Pix, confira o nome e os dados do beneficiário apresentados pelo seu banco.';
const UNAVAILABLE = 'Contribuições temporariamente indisponíveis. As demais funcionalidades permanecem operacionais.';

const TEST_KEY = 'teste-nao-usar@example.invalid';
const COPIED = 'Chave Pix copiada. Cole no aplicativo do seu banco, na opção Pix.';

async function checkLayout(page, label) {
  // Marca Pix: 180 px (mínimo 145), proporcional, fundo branco, sozinha na linha, título abaixo.
  const mark = await page.evaluate(() => {
    const img = document.getElementById('supportPixMark');
    const r = img.getBoundingClientRect();
    const title = document.getElementById('supportPixTitle').getBoundingClientRect();
    const cs = getComputedStyle(img);
    return { w: r.width, h: r.height, nw: img.naturalWidth, nh: img.naturalHeight, complete: img.complete,
      bg: cs.backgroundColor, shadow: cs.boxShadow, filter: cs.filter, titleBelow: title.top >= r.bottom };
  });
  assert.ok(mark.complete && mark.nw === 360 && mark.nh === 160, label + ': imagem da marca carregada');
  assert.ok(mark.w >= 145 && mark.w <= 180, label + ': largura da marca ' + mark.w);
  assert.ok(Math.abs(mark.w / mark.h - 360 / 160) < 0.02, label + ': proporção mantida');
  assert.equal(mark.bg, 'rgb(255, 255, 255)', label + ': fundo branco');
  assert.equal(mark.shadow, 'none');
  assert.equal(mark.filter, 'none');
  assert.ok(mark.titleBelow, label + ': título abaixo da marca');
  const stripe = await page.evaluate(() => getComputedStyle(document.getElementById('supportPix')).borderLeftColor);
  assert.equal(stripe, 'rgb(119, 182, 168)', label + ': faixa Verde Pix');
  // Sem rolagem horizontal na tela de apoio: a caixa cabe na janela e nada dentro dela passa da largura.
  // (A página do app por trás tem largura mínima própria em janelas muito estreitas; isso é anterior a esta tela.)
  const overflow = await page.evaluate(() => {
    const overlay = document.getElementById('supportDialog');
    const box = overlay.querySelector('.support-box');
    const r = box.getBoundingClientRect();
    const wide = [...box.querySelectorAll('*')].filter(el => el.getBoundingClientRect().right > r.right + 0.5).map(el => el.id || el.className);
    return { box: box.scrollWidth - box.clientWidth, overlay: overlay.scrollWidth - overlay.clientWidth,
      left: r.left, right: window.innerWidth - r.right, wide };
  });
  assert.ok(overflow.box <= 0 && overflow.overlay <= 0 && overflow.left >= 0 && overflow.right >= 0 && !overflow.wide.length,
    label + ': sem rolagem horizontal ' + JSON.stringify(overflow));
  assert.equal(await page.locator('#supportPix button').count(), 1, label + ': um só botão no bloco Pix');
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
    // Pix: só a chave (texto), o botão de copiar, o beneficiário e o aviso.
    assert.equal(await page.locator('#supportPixKey').textContent(), TEST_KEY);
    assert.equal(await page.locator('#supportPixTitle').textContent(), 'Chave Pix');
    assert.equal(await page.locator('#supportCopy').textContent(), 'Copiar chave Pix');
    assert.equal(await page.locator('#supportBeneficiary').textContent(), 'TESTE NAO USAR — BRASILIA');
    assert.ok(await page.getByText(WARNING).isVisible(), 'aviso do beneficiário sempre visível');
    for (const gone of ['#supportAmounts', '#supportCustom', '#supportQr', '#supportPayload', '#supportDialog canvas',
      '#supportDialog input', '#supportDialog textarea']) {
      assert.equal(await page.locator(gone).count(), 0, gone);
    }
    assert.equal(await page.locator('#supportPixKey').evaluate(el => el.children.length), 0, 'chave só como texto');
    assert.equal(await page.locator('#supportBmc small').textContent(), 'buymeacoffee.com');
    assert.equal(await page.locator('#supportSponsors small').textContent(), 'github.com');
    assert.equal(await page.locator('#supportLinks h3').textContent(), 'Outras formas de contribuir');
    const sideBySide = await page.evaluate(() => {
      const a = document.getElementById('supportBmc').getBoundingClientRect();
      const b = document.getElementById('supportSponsors').getBoundingClientRect();
      return Math.abs(a.top - b.top) < 2 && b.left > a.right;
    });
    assert.ok(sideBySide, 'Buy Me a Coffee e GitHub Sponsors lado a lado');
    await checkLayout(page, 'tema escuro 1366');
    await shot(page, '1-tela-pt-escuro');

    // Copiar usa a chave recebida, mesmo se o texto da tela for alterado.
    await page.evaluate(() => { document.getElementById('supportPixKey').textContent = 'golpe@example.invalid'; });
    await page.locator('#supportCopy').click();
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), TEST_KEY);
    assert.equal(await page.locator('#supportCopyStatus').textContent(), COPIED);
    assert.equal(await page.locator('#supportPixKey').textContent(), TEST_KEY, 'texto da tela restaurado');
    await shot(page, '2-chave-copiada');
    assert.equal(app.support.filter(r => r.url().includes('/api/support/pix')).length, 0, 'nenhuma geração de código');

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

    // Tema claro (largo e estreito) e tema escuro estreito.
    for (const [theme, width] of [['light', 1366], ['light', 380], ['dark', 380], ['light', 320]]) {
      await page.setViewportSize({ width, height: width < 400 ? 760 : 768 });
      await page.evaluate(t => document.documentElement.setAttribute('data-theme', t), theme);
      if (await dialog.isHidden()) {
        // Em janela estreita o botão do cabeçalho pode ficar fora da tela: abre pela Ajuda.
        await page.evaluate(() => document.getElementById('headerSupportButton').click());
      }
      await page.locator('#supportPix').waitFor({ state: 'visible' });
      const box = await page.locator('#supportDialog .support-box').boundingBox();
      assert.ok(box.width <= width, theme + ' ' + width + ': cabe na janela');
      await checkLayout(page, theme + ' ' + width);
      await shot(page, '4-' + theme + '-' + width);
    }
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
      // A chave mostrada é a da configuração assinada; não é impressa aqui.
      const published = await pub.page.evaluate(async () => (await (await fetch('/api/support/status')).json()).methods.pix);
      assert.equal(await pub.page.locator('#supportPixKey').textContent(), published.key);
      assert.equal(await pub.page.locator('#supportBeneficiary').textContent(), published.merchant_name + ' — ' + published.merchant_city);
      await checkLayout(pub.page, 'configuração publicada');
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
    console.log('PASS: tela de apoio no Chromium (chave Pix, copiar, marca Pix, links, foco, idiomas, temas claro e escuro, 1366/380/320 px, indisponível)');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exit(1); });
