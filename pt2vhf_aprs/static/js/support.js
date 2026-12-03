/* v2.0.10: PT2VHF Support — contribuições voluntárias (Pix, Buy Me a Coffee, GitHub Sponsors).
 * Porte da tela do PT2VHF Mesh Analyzer v0.7.0. A tela só abre por clique do usuário: não há aviso
 * automático nem lembrete. Os meios vêm de /api/support/status, que só devolve o que passou pela
 * assinatura Ed25519. Tudo que chega do servidor entra na tela como texto puro (textContent).
 * Este arquivo só é servido ao próprio computador; pela rede local a tela não existe. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const t = (pt, vars) => (window.pt2vhfT ? window.pt2vhfT(pt, vars) : pt);
  if (!$('supportDialog')) return;

  const SUPPORT_HOSTS = { github_sponsors: ['github.com'], buy_me_a_coffee: ['buymeacoffee.com', 'www.buymeacoffee.com'] };
  const SUPPORT_SITE = 'https://www.pt2vhf.com';
  const SITE_HOSTS = ['www.pt2vhf.com'];
  const UNAVAILABLE = 'Contribuições temporariamente indisponíveis. As demais funcionalidades permanecem operacionais.';
  const LOCALES = { 'pt-BR': 'pt-BR', en: 'en-US', es: 'es-ES', fr: 'fr-FR', 'de-DE': 'de-DE', 'it-IT': 'it-IT',
    'ja-JP': 'ja-JP', 'pl-PL': 'pl-PL', 'nl-NL': 'nl-NL', 'zh-CN': 'zh-CN', 'th-TH': 'th-TH-u-ca-gregory' };
  let supportPix = null;
  let supportPoll = null;
  let supportTries = 0;
  let supportOpener = null;

  function supportMoney(value) {
    // Só exibição: o valor enviado ao backend é sempre o texto decimal original, nunca este número.
    const lang = window.pt2vhfLanguage ? window.pt2vhfLanguage() : 'en';
    try {
      return new Intl.NumberFormat(LOCALES[lang] || 'en-US', { style: 'currency', currency: 'BRL' }).format(Number(value));
    } catch (_) {
      return 'R$ ' + String(value);
    }
  }

  function safeUrl(hosts, url) {
    // Segunda conferência, além da do backend: https, sem usuário/porta/consulta e servidor exato.
    try {
      const u = new URL(url);
      return u.protocol === 'https:' && !u.username && !u.password && !u.port && !u.search && !u.hash
        && hosts.includes(u.hostname) && (u.href === url || u.href === url + '/') ? url : null;
    } catch (_) {
      return null;
    }
  }

  function supportSafeUrl(method, url) {
    return safeUrl(SUPPORT_HOSTS[method] || [], url);
  }

  async function request(url, body) {
    const options = body === undefined
      ? { cache: 'no-store' }
      : { method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json', 'X-PT2VHF-Support': '1' },
          body: JSON.stringify(body) };
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
      const response = await fetch(url, { ...options, signal: controller.signal });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || data.success === false) throw new Error(String(data.error || UNAVAILABLE));
      return data;
    } finally {
      clearTimeout(timer);
    }
  }

  const isOpen = () => !$('supportDialog').classList.contains('hidden');

  function renderSupport(s) {
    const pix = s.methods && s.methods.pix;
    const usable = s.available === true;
    $('supportStatus').textContent = s.state === 'loading' ? t('Verificando os meios de contribuição...') : (usable ? '' : t(UNAVAILABLE));
    $('supportPix').hidden = !(usable && pix && pix.enabled === true);
    if (!$('supportPix').hidden) {
      const box = $('supportAmounts');
      box.textContent = '';
      for (const amount of pix.amounts) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'btn secondary';
        b.dataset.amount = String(amount);
        b.textContent = supportMoney(amount);
        b.setAttribute('translate', 'no');
        b.setAttribute('aria-pressed', 'false');
        box.appendChild(b);
      }
      const free = document.createElement('button');
      free.type = 'button';
      free.className = 'btn secondary';
      free.dataset.free = '1';
      free.textContent = t('Valor livre');
      free.title = t('O valor é informado por você no aplicativo do banco');
      free.setAttribute('aria-pressed', 'false');
      box.appendChild(free);
      $('supportRange').textContent = t('Mínimo') + ' ' + supportMoney(pix.min_amount) + ' · ' + t('máximo') + ' ' + supportMoney(pix.max_amount);
    }
    let anyLink = false;
    for (const [id, method] of [['supportBmc', 'buy_me_a_coffee'], ['supportSponsors', 'github_sponsors']]) {
      const entry = s.methods && s.methods[method];
      const link = $(id);
      const url = usable && entry && entry.enabled === true ? supportSafeUrl(method, entry.url) : null;
      link.hidden = !url;
      if (url) {
        link.href = url;
        link.dataset.method = method;
        link.querySelector('small').textContent = new URL(url).hostname;
        anyLink = true;
      } else {
        link.removeAttribute('href');
        delete link.dataset.method;
      }
    }
    $('supportLinks').hidden = !anyLink;
  }

  function resetSupportPix() {
    supportPix = null;
    $('supportPixResult').hidden = true;
    $('supportPayload').value = '';
    $('supportCopyStatus').textContent = '';
    $('supportBeneficiary').textContent = '';
    $('supportAmountText').textContent = '';
    for (const b of $('supportAmounts').querySelectorAll('button')) b.setAttribute('aria-pressed', 'false');
  }

  async function loadSupport() {
    clearTimeout(supportPoll);
    let s;
    try {
      s = await request('/api/support/status');
    } catch (_) {
      s = { available: false, state: 'unavailable', methods: {} };
    }
    if (!isOpen()) return;
    if (s.state === 'loading' && supportTries++ < 25) {
      renderSupport(s);
      supportPoll = setTimeout(loadSupport, 800);
      return;
    }
    renderSupport(s.state === 'loading' ? { available: false, state: 'unavailable', methods: {} } : s);
  }

  function openSupport() {
    if (isOpen()) return;
    supportOpener = document.activeElement;
    supportTries = 0;
    resetSupportPix();
    $('supportCustom').value = '';
    renderSupport({ state: 'loading', available: false, methods: {} });
    $('supportDialog').classList.remove('hidden');
    $('supportClose').focus();
    loadSupport();
  }

  function closeSupport() {
    clearTimeout(supportPoll);
    $('supportDialog').classList.add('hidden');
    resetSupportPix();
    if (supportOpener && document.contains(supportOpener)) supportOpener.focus();
    supportOpener = null;
  }

  function drawSupportQr(rows) {
    const canvas = $('supportQr');
    const quiet = 4;
    const total = rows.length + quiet * 2;
    const scale = Math.max(2, Math.floor(480 / total));
    canvas.width = canvas.height = total * scale;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#000000';
    rows.forEach((row, r) => {
      for (let c = 0; c < row.length; c++) if (row[c] === '1') ctx.fillRect((c + quiet) * scale, (r + quiet) * scale, scale, scale);
    });
  }

  async function supportGenerate(amount, button) {
    // amount null = valor livre. O valor vai só para o backend local; nada é enviado ao site PT2VHF.
    resetSupportPix();
    if (amount === '') {
      $('supportStatus').textContent = t('Informe um valor.');
      $('supportCustom').focus();
      return;
    }
    try {
      const r = await request('/api/support/pix', { amount });
      if (!isOpen()) return;
      supportPix = r;
      $('supportStatus').textContent = '';
      if (button) button.setAttribute('aria-pressed', 'true');
      $('supportBeneficiary').textContent = String(r.merchant_name) + ' — ' + String(r.merchant_city);
      $('supportAmountText').textContent = r.amount ? supportMoney(r.amount) : t('Valor livre (informado por você no aplicativo do banco)');
      $('supportPayload').value = String(r.payload);
      drawSupportQr(r.qr);
      $('supportPixResult').hidden = false;
    } catch (e) {
      $('supportStatus').textContent = t(e.message || UNAVAILABLE);
    }
  }

  async function supportCopy() {
    if (!supportPix) return;
    // A cópia sai sempre do código recebido do backend, guardado em memória, não do campo da tela.
    const text = String(supportPix.payload);
    let copied = false;
    try {
      await navigator.clipboard.writeText(text);
      copied = true;
    } catch (_) {
      // Reserva para janelas sem a API de área de transferência: recoloca o código da memória no
      // campo antes de selecionar, para nunca copiar um texto alterado na tela.
      try {
        $('supportPayload').value = text;
        $('supportPayload').select();
        copied = document.execCommand('copy');
      } catch (__) {
        copied = false;
      }
    }
    $('supportCopyStatus').textContent = copied
      ? t('Código Pix copiado. Copiar não confirma o pagamento: conclua no aplicativo do seu banco.')
      : t('Não foi possível copiar. Selecione o código e copie manualmente.');
  }

  async function supportOpenLink(event) {
    // Quem abre é o backend, no navegador padrão do sistema: o pagamento nunca acontece dentro do app.
    event.preventDefault();
    event.stopPropagation();
    const method = event.currentTarget.dataset.method;
    if (!method) return;
    try {
      const r = await request('/api/support/open', { method });
      const url = supportSafeUrl(method, r.url);
      if (!r.opened && url) window.open(url, '_blank', 'noopener,noreferrer');
    } catch (e) {
      $('supportStatus').textContent = t(e.message || UNAVAILABLE);
    }
  }

  // Site: endereço fixo, conferido como os demais, com o servidor ao lado.
  const site = safeUrl(SITE_HOSTS, SUPPORT_SITE);
  if (site) {
    $('supportSite').href = site;
    $('supportSiteHost').textContent = '(' + new URL(site).hostname + ')';
  }

  const header = $('headerSupportButton');
  if (header) header.addEventListener('click', openSupport);
  for (const el of document.querySelectorAll('[data-open-support]')) el.addEventListener('click', openSupport);
  $('supportClose').addEventListener('click', closeSupport);
  $('supportDialog').addEventListener('mousedown', e => { if (e.target === $('supportDialog')) closeSupport(); });
  $('supportDialog').addEventListener('keydown', e => {
    if (e.key === 'Escape') { e.preventDefault(); closeSupport(); return; }
    if (e.key !== 'Tab') return;
    const items = [...$('supportDialog').querySelectorAll('button,a[href],input,textarea')].filter(x => x.offsetParent !== null);
    if (!items.length) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  });
  $('supportAmounts').addEventListener('click', e => {
    const b = e.target.closest('button');
    if (b) supportGenerate(b.dataset.free === '1' ? null : b.dataset.amount, b);
  });
  $('supportCustomGo').addEventListener('click', () => supportGenerate($('supportCustom').value.trim(), null));
  $('supportCustom').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); $('supportCustomGo').click(); } });
  $('supportCopy').addEventListener('click', supportCopy);
  for (const id of ['supportBmc', 'supportSponsors']) $(id).addEventListener('click', supportOpenLink);
})();
