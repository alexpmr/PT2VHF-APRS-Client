/* v2.0.10: PT2VHF Support — contribuições voluntárias (Pix, Buy Me a Coffee, GitHub Sponsors).
 * Porte da tela do PT2VHF Mesh Analyzer, alinhado à v0.7.1: o Pix mostra só a chave (com "Copiar chave
 * Pix") e o beneficiário esperado; não há valores nem código de pagamento gerado. A tela só abre por
 * clique do usuário: não há aviso automático nem lembrete. Os meios vêm de /api/support/status, que só
 * devolve o que passou pela assinatura Ed25519. Tudo que chega do servidor entra na tela como texto puro
 * (textContent). Este arquivo só é servido ao próprio computador; pela rede local a tela não existe. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const t = (pt, vars) => (window.pt2vhfT ? window.pt2vhfT(pt, vars) : pt);
  if (!$('supportDialog')) return;

  const SUPPORT_HOSTS = { github_sponsors: ['github.com'], buy_me_a_coffee: ['buymeacoffee.com', 'www.buymeacoffee.com'] };
  const SUPPORT_SITE = 'https://www.pt2vhf.com';
  const SITE_HOSTS = ['www.pt2vhf.com'];
  const UNAVAILABLE = 'Contribuições temporariamente indisponíveis. As demais funcionalidades permanecem operacionais.';
  let supportKey = '';
  let supportPoll = null;
  let supportTries = 0;
  let supportOpener = null;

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
    // A chave vem só da configuração assinada; sem chave válida, o bloco Pix não aparece.
    supportKey = usable && pix && pix.enabled === true && typeof pix.key === 'string' ? pix.key : '';
    $('supportPix').hidden = !supportKey;
    $('supportPixKey').textContent = supportKey;
    $('supportBeneficiary').textContent = supportKey ? String(pix.merchant_name) + ' — ' + String(pix.merchant_city) : '';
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

  function resetSupportCopy() {
    $('supportCopyStatus').textContent = '';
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
    resetSupportCopy();
    renderSupport({ state: 'loading', available: false, methods: {} });
    $('supportDialog').classList.remove('hidden');
    $('supportClose').focus();
    loadSupport();
  }

  function closeSupport() {
    clearTimeout(supportPoll);
    $('supportDialog').classList.add('hidden');
    resetSupportCopy();
    if (supportOpener && document.contains(supportOpener)) supportOpener.focus();
    supportOpener = null;
  }

  async function supportCopy() {
    if (!supportKey) return;
    // A cópia sai sempre da chave recebida do backend, guardada em memória, não do texto da tela.
    const shown = $('supportPixKey');
    if (shown.textContent !== supportKey) shown.textContent = supportKey;
    let copied = false;
    try {
      await navigator.clipboard.writeText(supportKey);
      copied = true;
    } catch (_) {
      // Reserva para janelas sem a API de área de transferência: seleciona a chave (já recolocada
      // a partir da memória) e copia.
      try {
        const range = document.createRange();
        range.selectNodeContents(shown);
        const selection = window.getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
        copied = document.execCommand('copy');
      } catch (__) {
        copied = false;
      }
    }
    $('supportCopyStatus').textContent = copied
      ? t('Chave Pix copiada. Cole no aplicativo do seu banco, na opção Pix.')
      : t('Não foi possível copiar. Selecione a chave e copie manualmente.');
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

  // Site: endereço fixo, conferido como os demais.
  const site = safeUrl(SITE_HOSTS, SUPPORT_SITE);
  if (site) $('supportSite').href = site;

  const header = $('headerSupportButton');
  if (header) header.addEventListener('click', openSupport);
  for (const el of document.querySelectorAll('[data-open-support]')) el.addEventListener('click', openSupport);
  $('supportClose').addEventListener('click', closeSupport);
  $('supportDialog').addEventListener('mousedown', e => { if (e.target === $('supportDialog')) closeSupport(); });
  $('supportDialog').addEventListener('keydown', e => {
    if (e.key === 'Escape') { e.preventDefault(); closeSupport(); return; }
    if (e.key !== 'Tab') return;
    const items = [...$('supportDialog').querySelectorAll('button,a[href]')].filter(x => x.offsetParent !== null);
    if (!items.length) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  });
  $('supportCopy').addEventListener('click', supportCopy);
  for (const id of ['supportBmc', 'supportSponsors']) $(id).addEventListener('click', supportOpenLink);
})();
