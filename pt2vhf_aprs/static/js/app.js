(() => {
  'use strict';

  const state = {
    activeTab: 'map',
    map: null,
    baseLayer: null,
    baseLayerType: 'osm',
    baseLayerErrorCount: 0,
    baseLayerErrorWindowStartedAt: 0,
    baseLayerFallbackBusy: false,
    mapLoadBusy: false,
    mapLoadLastAt: 0,
    mapLoadQueued: false,
    mapPeriodHours: Number(localStorage.getItem('pt2vhf_map_period_hours') || 0),
    stationsEnabled: localStorage.getItem('pt2vhf_map_item_stations') !== '0',
    digisEnabled: localStorage.getItem('pt2vhf_map_item_digis') !== '0',
    igatesEnabled: localStorage.getItem('pt2vhf_map_item_igates') !== '0',
    objectsEnabled: localStorage.getItem('pt2vhf_map_item_objects') !== '0',
    tracklogEnabled: localStorage.getItem('pt2vhf_map_item_tracklogs') !== '0',
    rfLinksEnabled: localStorage.getItem('pt2vhf_map_item_rf') !== '0',
    mobileLinksEnabled: localStorage.getItem('pt2vhf_map_item_mobile_rf') !== '0',
    // A antiga opção "Cobertura RF" (v142) usava outra chave; ligada lá, segue ligada.
    rfCoverageEnabled: localStorage.getItem('pt2vhf_map_item_rf_coverage') === '1' ||
      (localStorage.getItem('pt2vhf_map_item_rf_coverage') === null && localStorage.getItem('pt2vhf_rf_coverage_enabled') === '1'),
    rfCoverageLayer: null,
    igateLinksEnabled: localStorage.getItem('pt2vhf_map_item_igate') !== '0',
    packetsEnabled: localStorage.getItem('pt2vhf_map_item_packets') !== '0',
    mapViewFilters: (() => {
      try {
        const parsed = JSON.parse(localStorage.getItem('pt2vhf_map_view_filters_v2') || '{}');
        return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
      } catch (_) { return {}; }
    })(),
    mapViewExpanded: (() => {
      try {
        const parsed = JSON.parse(localStorage.getItem('pt2vhf_map_view_expanded') || '[]');
        return new Set(Array.isArray(parsed) ? parsed.map(String) : []);
      } catch (_) { return new Set(); }
    })(),
    mapViewTreeSignature: '',
    // Contagens das camadas do menu Ver (undefined = ainda não carregado).
    mapLayerCounts: {},
    mapKnownCallsigns: new Set(),
    mapVisibleCallsigns: new Set(),
    systemMetricsBusy: false,
    mapConfig: {
      map_type: 'osm',
      track_color: '#3ba6ff',
      track_width: 2,
      topology_rf_color: '#ffff00',
      topology_rf_temporary_color: '#00d9ef',
      topology_rf_temporary_width: 3,
      topology_rf_mobile_color: '#ff8c3b',
      topology_rf_mobile_width: 3,
      topology_rf_mobile_ttl_hours: 3,
      topology_igate_color: '#ffff00',
      topology_width: 1,
      map_brightness: 100,
      map_zoom_step: 0.10,
      weather_radar_opacity: 55,
      elevation_threshold: 1000,
      elevation_slider_max: 3000,
      elevation_opacity: 55,
      elevation_color: '#e0ac3e'
    },
    weatherRadarEnabled: localStorage.getItem('pt2vhf_weather_radar_enabled') === '1',
    weatherRadarLayer: null,
    weatherRadarFrameTime: 0,
    weatherRadarLastRefresh: 0,
    weatherRadarRefreshBusy: false,
    weatherRadarRefreshTimer: null,
    elevationEnabled: localStorage.getItem('pt2vhf_elevation_enabled') === '1',
    elevationLayer: null,
    elevationLayerClass: null,
    elevationControl: null,
    elevationRedrawRaf: null,
    markers: new Map(),
    objectMarkers: new Map(),
    trackLines: new Map(),
    trackFollowCallsign: '',
    trackFollowLastKey: '',
    trackFollowStation: null,
    trackFollowPanel: null,
    trackFollowPanelTimer: null,
    topologyLines: new Map(),
    topologyEnabled: localStorage.getItem('pt2vhf_map_item_rf') !== '0'
      || localStorage.getItem('pt2vhf_map_item_igate') !== '0'
      || localStorage.getItem('pt2vhf_map_item_mobile_rf') !== '0',
    topologyHours: Number(localStorage.getItem('pt2vhf_topology_hours') || 0),
    topologyLoadBusy: false,
    topologyLoadQueued: false,
    topologyEdges: [],
    rfRouteAnalysis: null,
    rfRouteSelectedIndex: -1,
    rfRouteNodeMarkers: new Map(),
    rfRouteCandidateTimer: null,
    rfRouteOriginTimer: null,
    rfRouteOriginsController: null,
    rfRouteOriginGeneration: 0,
    rfRouteOriginCache: new Map(),
    topologyStatsLastGood: null,
    topologyStatsGeneration: 0,
    rfRouteRecordsGeneration: 0,
    rfRouteRecordsJobId: '',
    rfRouteRecordsJobHours: null,
    rfRouteRecordsJobMetric: 'direct',
    rfRouteRecordsLastGood: new Map(),
    rfRouteRecordsMetric: (() => {
      try { return localStorage.getItem('pt2vhf.rfRecordsMetric') === 'path' ? 'path' : 'direct'; } catch (_) { return 'direct'; }
    })(),
    rfRouteExclusiveNodes: null,
    rfRouteRecords: [],
    rfPossibleRoutes: null,
    rfRoutePanelPosition: null,
    rfRoutePanelDragBound: false,
    mapLegendElement: null,
    mapLegendCollapsed: localStorage.getItem('pt2vhf_map_legend_collapsed') === '1',
    trafficReplayLayers: new Set(),
    queryTraceLayers: new Set(),
    queryPollers: new Map(),
    queryLastByStation: new Map(),
    timelineReplayActive: false,
    trafficEvents: [],
    trafficIndex: 0,
    trafficPlaying: false,
    trafficAnimationEnabled: true,
    trafficOverview: null,
    trafficHasMore: false,
    trafficChunkLastId: 0,
    trafficMode: 'history',
    trafficSpeed: [0.5, 1, 2, 5].includes(Number(localStorage.getItem('pt2vhf_traffic_speed'))) ? Number(localStorage.getItem('pt2vhf_traffic_speed')) : 1,
    trafficTimer: null,
    lastTrafficPacketId: 0,
    trafficPollBusy: false,
    lastActivitySoundAt: 0,
    activityAudioContext: null,
    lastRxCount: 0,
    lastTxCount: 0,
    lastTncRxBytes: 0,
    lastTncTxBytes: 0,
    trafficIndicatorBaseline: false,
    trafficIndicatorTimers: { tx: null, rx: null },
    replayBounds: null,
    replayWindowStart: null,
    replayWindowEnd: null,
    replaySeeking: false,
    favoriteCallsigns: new Set(),
    userLocationMarker: null,
    userLocationAccuracy: null,
    messages: [],
    stations: [],
    stationCatalog: [],
    stationDisplayOrder: [],
    stationQuickSelectedCallsign: '',
    stationLastQuickMessage: localStorage.getItem('pt2vhf_station_last_quick_message') || '',
    stationExcludeNonMessageable: localStorage.getItem('pt2vhf_station_exclude_nonmessageable') !== '0',
    logs: [],
    sort: {
      messages: { key: 'timestamp', dir: 'asc', type: 'text' },
      stations: { key: 'last_heard', dir: 'desc', type: 'text' },
      logs: { key: 'timestamp', dir: 'desc', type: 'text' }
    },
    connected: false,
    connectionWanted: false,
    connectionActionBusy: false,
    symbolTable: '/',
    configLoaded: false,
    myMessagesOnly: false,
    unreadMessagesOnly: false,
    hideTelemetryMessages: true,
    showNormalMessages: true,
    showBulletinMessages: true,
    showGroupMessages: true,
    showTelemetryMessages: false,
    groupMessages: false,
    selectedConversation: '',
    ownCallsign: '',
    messageAlertBaselineReady: false,
    lastAlertedMessageId: 0,
    currentAlertMessage: null,
    soundOnPersonalMessage: true,
    soundOnStationActivity: true,
    highlightStationActivity: true,
    messagePopupSeconds: 5,
    language: 'en',  // v2.0.7: substituído no boot pelo idioma que o servidor já mandou no HTML
    configSection: 'aprs',
    currentConfig: null,
    autoLocationInProgress: false,
    lastConnectionErrorShown: '',
    localInterfaceAnnounced: false,
    clientStatsShowApps: localStorage.getItem('pt2vhf_stats_show_apps') !== '0',
    clientStatsShowDevices: localStorage.getItem('pt2vhf_stats_show_devices') !== '0',
    clientStatsShowUnknown: localStorage.getItem('pt2vhf_stats_show_unknown') !== '0',
    clientVersionStats: null,
    conversationSort: localStorage.getItem('pt2vhf_conversation_sort') === 'desc' ? 'desc' : 'asc',
    conversationSortKey: localStorage.getItem('pt2vhf_conversation_sort_key') === 'date' ? 'date' : 'sender',
    configDirty: false,
    configTransitionBusy: false,
    configLoading: false,
    configBaseline: '',
    configEditGeneration: 0,
    configLoadGeneration: 0,
    configTouchedFields: new Set(),
    configManagedFields: new Set(),
    pendingTab: '',
    updateInfo: null,
    updateDownloading: false,
    updateSilent: false,
    updateHeaderLabel: null,
    updateProgressTimer: null,
    autoUpdateTimer: null,
    versionCheckInProgress: false,
    updateCheckTimer: null,
    updateSchedulerReady: false,
    messageSending: false,
    scheduledMessages: [],
    recipientGroups: [],
    scheduledPanelOpen: false,
    mapHistoryOpen: localStorage.getItem('pt2vhf_map_history_open') === '1',
  };

  const BRAZIL_PREFIXES = ['PP','PQ','PR','PS','PT','PU','PV','PW','PX','PY','ZV','ZW','ZX','ZY','ZZ'];
  const BRAZIL_FILTER = 'p/' + BRAZIL_PREFIXES.join('/');
  const RAINVIEWER_MAPS_URL = 'https://api.rainviewer.com/public/weather-maps.json';
  const WEATHER_RADAR_REFRESH_MS = 300000;

  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => [...document.querySelectorAll(sel)];

  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>'"]/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[ch]));
  }

  const EXTRA_I18N = window.PT2VHF_I18N || {};

  const SUPPORTED_LANGUAGES = ['pt-BR', 'en', 'es', 'fr', 'de-DE', 'it-IT', 'ja-JP', 'pl-PL', 'nl-NL', 'zh-CN', 'th-TH'];

  function normalizeLanguage(value) {
    const raw = String(value || '').trim();
    const aliases = {
      de: 'de-DE', it: 'it-IT', ja: 'ja-JP', pl: 'pl-PL', nl: 'nl-NL',
      zh: 'zh-CN', 'zh-Hans': 'zh-CN', 'zh-SG': 'zh-CN',
      th: 'th-TH', th_TH: 'th-TH'
    };
    const normalized = aliases[raw] || raw;
    return SUPPORTED_LANGUAGES.includes(normalized) ? normalized : 'en';
  }

  function translatedText(pt, en) {
    if (state.language === 'en') return en || pt;
    if (state.language !== 'pt-BR') {
      // Extended locales must never silently fall back to English. A missing
      // translation remains detectable by the audit and falls back to the
      // Portuguese source only as a production safety net.
      // v2.0.5: sem tradução no idioma, mostra o inglês; português só como último recurso.
      return EXTRA_I18N[state.language]?.[pt] || en || englishFallback(pt) || pt;
    }
    return pt;
  }

  function englishFallback(pt) {
    const key = String(pt ?? '').trim();
    if (!key) return '';
    if (EXTRA_I18N.en?.[key]) return EXTRA_I18N.en[key];
    try { return EN_TEXT.get(key) || ''; } catch (_) { return ''; }
  }

  function ui(pt, en) {
    return translatedText(pt, en);
  }

  // v2.0.5: texto com valores. O catálogo usa o modelo com {nome} como chave, então a
  // tradução vale para qualquer valor (antes o texto montado caía no português/inglês).
  function uiFmt(pt, en, vars = {}) {
    return translatedText(pt, en).replace(/\{(\w+)\}/g, (match, name) => (name in vars ? String(vars[name]) : match));
  }

  function currentLocale() {
    return ({
      'pt-BR':'pt-BR', en:'en-US', es:'es-ES', fr:'fr-FR',
      'de-DE':'de-DE', 'it-IT':'it-IT', 'ja-JP':'ja-JP',
      'pl-PL':'pl-PL', 'nl-NL':'nl-NL', 'zh-CN':'zh-CN', 'th-TH':'th-TH-u-ca-gregory'
    })[state.language] || 'en-US';
  }

  function fmtDate(value) {
    if (!value) return '';
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return value;
    return d.toLocaleString(currentLocale(), { day:'2-digit', month:'2-digit', year:'numeric', hour:'2-digit', minute:'2-digit', second:'2-digit' });
  }

  function fmtNum(value, digits = 1, suffix = '') {
    if (value === null || value === undefined || value === '') return '';
    const n = Number(value);
    return Number.isFinite(n) ? `${n.toLocaleString(currentLocale(), {maximumFractionDigits: digits})}${suffix}` : '';
  }

  // v1.15.7: unidades imperiais só na exibição (relato KD4E). Banco, API e pacotes
  // APRS continuam métricos; a altitude do formulário é convertida no próprio campo.
  const KM_TO_MI = 0.621371, M_TO_FT = 3.28084;
  function imperialUnits() {
    const select = document.getElementById('appUnits');
    const value = select ? select.value : state.currentConfig?.units;
    return value === 'imperial';
  }
  function fmtDistKm(km, digits = 1) {
    if (km === null || km === undefined || km === '' || !Number.isFinite(Number(km))) return '';
    return imperialUnits() ? fmtNum(Number(km) * KM_TO_MI, digits, ' mi') : fmtNum(km, digits, ' km');
  }
  function fmtSpeedKmh(kmh, digits = 1) {
    if (kmh === null || kmh === undefined || kmh === '' || !Number.isFinite(Number(kmh))) return '';
    return imperialUnits() ? fmtNum(Number(kmh) * KM_TO_MI, digits, ' mph') : fmtNum(kmh, digits, ' km/h');
  }
  function fmtAltM(m, digits = 1) {
    if (m === null || m === undefined || m === '' || !Number.isFinite(Number(m))) return '';
    return imperialUnits() ? fmtNum(Number(m) * M_TO_FT, 0, ' ft') : fmtNum(m, digits, ' m');
  }

  async function api(url, options = {}) {
    const requestOptions = { ...options };
    const timeoutMs = Number(requestOptions.timeoutMs ?? 10000);
    delete requestOptions.timeoutMs;
    let timeoutId = null;
    let timedOut = false;
    // v1.15.1: o limite de tempo vale também quando quem chama passa o próprio signal (antes era
    // ignorado e a consulta de topologia RF podia ficar "Consultando…" por horas).
    const external = requestOptions.signal || null;
    if (Number.isFinite(timeoutMs) && timeoutMs > 0) {
      const controller = new AbortController();
      if (external) {
        if (external.aborted) controller.abort();
        else external.addEventListener('abort', () => controller.abort(), { once: true });
      }
      requestOptions.signal = controller.signal;
      timeoutId = setTimeout(() => { timedOut = true; controller.abort(); }, timeoutMs);
    }
    try {
      const response = await fetch(url, requestOptions);
      let data = null;
      const ct = response.headers.get('content-type') || '';
      if (ct.includes('application/json')) data = await response.json();
      if (!response.ok) throw new Error(data?.error || `Erro HTTP ${response.status}`);
      return data;
    } catch (err) {
      if (err?.name === 'AbortError' && external?.aborted && !timedOut) throw err;
      if (err?.name === 'AbortError') {
        const seconds = Math.max(1, Math.round(timeoutMs / 1000));
        throw new Error(ui(
          `O backend local não respondeu em ${seconds} segundos (${url}).`,
          `The local backend did not respond within ${seconds} seconds (${url}).`
        ));
      }
      throw err;
    } finally {
      if (timeoutId) clearTimeout(timeoutId);
    }
  }

  async function refreshVersionStatus(force = false) {
    if (state.versionCheckInProgress) return;
    const el = $('#versionStatus');
    const textEl = $('#versionStatusText');
    if (!el || !textEl) return;
    if (!force && state.configLoaded && !state.currentConfig?.check_updates_on_start) {
      el.classList.remove('checking', 'latest', 'update', 'error', 'ahead');
      textEl.textContent = ui('Verificação manual', 'Manual check');
      el.title = ui('Clique para verificar atualizações.', 'Click to check for updates.');
      return;
    }

    state.versionCheckInProgress = true;
    el.classList.remove('latest', 'update', 'error', 'ahead');
    el.classList.add('checking');
    textEl.textContent = ui('Verificando versão…', 'Checking version…');

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 45000);
    state.updateInfo = null;
    try {
      const data = await api(`/api/update-status${force ? '?force=1' : ''}`, { signal: controller.signal });
      state.updateInfo = data;
      reportLastUpdateApply(data.last_apply);
      el.classList.remove('checking');

      const current = data.current_version ? `v${data.current_version}` : ui('versão atual', 'current version');
      const latest = data.latest_version ? `v${data.latest_version}` : '';

      if (data.status === 'update_available') {
        el.classList.add('update');
        textEl.textContent = ui(`Versão ${data.latest_version} disponível`, `Version ${data.latest_version} available`);
        el.title = ui(`Instalada ${current}. Clique para baixar e instalar ${latest}.`, `Installed ${current}. Click to download and install ${latest}.`);
        // v2.0.9: verificação automática instala sozinha (padrão SDR Tool); a manual mostra a janela.
        if (force) maybePromptUpdate(data);
        else handleAvailableUpdate(data);
      } else if (data.status === 'latest') {
        el.classList.add('latest');
        textEl.textContent = ui('Atualizada', 'Up to date');
        el.title = ui(`${current} é a versão mais recente publicada.`, `${current} is the latest published version.`);
      } else if (data.status === 'unavailable_platform') {
        el.classList.add('ahead');
        textEl.textContent = ui('Instalador indisponível', 'Installer unavailable');
        el.title = data.error || ui('Não existe pacote compatível publicado no site.', 'No compatible package has been published on the site.');
      } else if (data.status === 'unpublished') {
        el.classList.add('ahead');
        textEl.textContent = ui('Publicação pendente', 'Release pending');
        el.title = ui('Ainda não há instalador publicado no site PT2VHF.', 'No installer published on the PT2VHF website.');
      } else if (data.status === 'ahead') {
        el.classList.add('ahead');
        textEl.textContent = ui(`Versão ${current}`, `Build ${current}`);
        el.title = latest ? ui(`Versão > ${latest}`, `Build > ${latest}`) : ui('Versão de desenvolvimento.', 'Development build.');
      } else {
        throw new Error(data.error || ui('Falha temporária na verificação.', 'Temporary update check failure.'));
      }
      updateUpdateSettingsUi();
      syncHeaderUpdateButton();
    } catch (err) {
      console.warn('Falha ao verificar nova versão:', err);
      el.classList.remove('checking');
      el.classList.add('error');
      const current = state.updateInfo?.current_version ? `v${state.updateInfo.current_version}` : '';
      textEl.textContent = current
        ? `${current} · ${ui('verificação indisponível', 'check unavailable')}`
        : ui('Falha temporária na verificação', 'Temporary check failure');
      const detail = state.updateInfo?.error || err?.message || ui('Erro não identificado', 'Unknown error');
      const code = state.updateInfo?.error_code;
      const diagnostic = [code ? `[${code}]` : '', detail].filter(Boolean).join(' ');
      el.title = ui(`Verificação falhou: ${diagnostic}. Clique para tentar novamente.`, `Update check failed: ${diagnostic}. Click to retry.`);
      const status = $('#updateSettingsStatus');
      if (status) status.textContent = ui(`Falha na verificação: ${diagnostic}`, `Update check failed: ${diagnostic}`);
    } finally {
      clearTimeout(timeout);
      state.versionCheckInProgress = false;
    }
  }

  // #103: o helper do Setup só registra sucesso quando a instância relançada
  // confirma a versão alvo; avisa uma única vez quando isso não acontece.
  function reportLastUpdateApply(result) {
    if (!result || result.status === 'ok') return;
    const key = `pt2vhf.updateApplyReported.${result.recorded_at || result.target || ''}`;
    try { if (localStorage.getItem(key)) return; localStorage.setItem(key, '1'); } catch (_) {}
    const target = result.target ? `v${result.target}` : '';
    const message = result.status === 'version_mismatch'
      ? ui(`A instalação de ${target} terminou, mas o programa em execução continua na v${result.found || result.running_version}. Execute o instalador manualmente; detalhes em update_apply.log e installer_setup.log.`,
           `Installing ${target} finished, but the running program is still v${result.found || result.running_version}. Run the installer manually; details in update_apply.log and installer_setup.log.`)
      : ui(`A instalação de ${target} não pôde ser confirmada após reiniciar. Verifique a versão exibida; detalhes em update_apply.log.`,
           `Installing ${target} could not be confirmed after restart. Check the displayed version; details in update_apply.log.`);
    setUpdateProgress(message, 'error');
    toast(message, 'error');
  }

  function setUpdateProgress(message = '', type = '') {
    const progress = $('#updateDownloadProgress');
    if (!progress) return;
    const text = String(message || '').trim();
    progress.textContent = text;
    progress.classList.remove('hidden', 'working', 'success', 'error');
    if (!text) {
      progress.classList.add('hidden');
      return;
    }
    if (type) progress.classList.add(type);
  }

  // v1.14.52: ao detectar versão nova, pergunta uma vez se deseja atualizar.
  // "Depois" adia a mesma versão por 24 h; uma versão mais nova pergunta de novo.
  const UPDATE_PROMPT_SNOOZE_MS = 24 * 60 * 60 * 1000;
  function maybePromptUpdate(data) {
    if (!data || data.status !== 'update_available' || state.updateDownloading) return;
    if (state.updatePromptedVersion === data.latest_version) return;
    const key = `pt2vhf.updatePromptSnooze.${data.latest_version}`;
    try {
      const snoozedAt = Number(localStorage.getItem(key) || 0);
      if (snoozedAt && Date.now() - snoozedAt < UPDATE_PROMPT_SNOOZE_MS) return;
    } catch (_) {}
    // Não sobrepõe outro aviso aberto (ex.: "Aplicativo atualizado").
    if (document.querySelector('.message-alert-overlay:not(.hidden), .official-site-notice:not(.hidden)')) {
      setTimeout(() => maybePromptUpdate(state.updateInfo), 5000);
      return;
    }
    state.updatePromptedVersion = data.latest_version;
    showUpdateModal({ prompt: true });
  }

  // v2.0.9: OTA igual ao do PT2VHF SDR Tool. Com "Instalar versão nova automaticamente" (padrão),
  // a versão nova é baixada, conferida (tamanho e SHA-256) e instalada sozinha assim que o programa
  // fica livre; o botão do cabeçalho mostra o andamento em %. Falha na mesma versão só tenta de novo
  // depois de 6 h. Desligado, volta a perguntar "Deseja atualizar agora?" (adiável por 24 h).
  const AUTO_UPDATE_RETRY_FAIL_MS = 6 * 60 * 60 * 1000;
  const AUTO_UPDATE_BUSY_RETRY_MS = 60 * 1000;
  function autoInstallEnabled() {
    const value = state.currentConfig?.auto_install_updates;
    if (value === undefined || value === null || value === '') return true;
    return value === true || Number(value) === 1;
  }
  function autoUpdateFailedRecently(version) {
    try {
      const at = Number(localStorage.getItem(`pt2vhf.autoUpdateFailed.${version}`) || 0);
      return !!at && Date.now() - at < AUTO_UPDATE_RETRY_FAIL_MS;
    } catch (_) { return false; }
  }
  function updateBusyReason() {
    if (!$('#officialSiteNotice')?.classList.contains('hidden')) return ui('tela de abertura', 'splash screen');
    if (document.querySelector('.message-alert-overlay:not(.hidden), .modal:not(.hidden)')) return ui('janela aberta', 'dialog open');
    if (document.documentElement.classList.contains('is-processing')) return ui('operação em andamento', 'operation in progress');
    if (state.configDirty) return ui('Configuração com alterações não salvas', 'unsaved Configuration changes');
    return '';
  }
  function setHeaderUpdateLabel(text = '', title = '') {
    state.updateHeaderLabel = text ? { text, title } : null;
    syncHeaderUpdateButton();
  }
  function handleAvailableUpdate(data) {
    if (!data || data.status !== 'update_available') return;
    if (autoInstallEnabled() && data.asset_ready && data.install_supported) tryAutoInstallUpdate();
    else maybePromptUpdate(data);
  }
  function tryAutoInstallUpdate() {
    clearTimeout(state.autoUpdateTimer);
    state.autoUpdateTimer = null;
    const data = state.updateInfo;
    if (!data || data.status !== 'update_available' || state.updateDownloading || !autoInstallEnabled()) return;
    if (autoUpdateFailedRecently(data.latest_version)) {
      setHeaderUpdateLabel(
        ui('Falha ao atualizar · tentar novamente', 'Update failed · try again'),
        ui('A instalação automática falhou há pouco; clique para tentar de novo.', 'Automatic installation failed recently; click to try again.')
      );
      return;
    }
    const busy = updateBusyReason();
    if (busy) {
      setHeaderUpdateLabel(
        uiFmt('Versão {version} · instala ao ficar livre', 'Version {version} · installs when idle', { version: data.latest_version }),
        uiFmt('Atualização automática adiada: {reason}', 'Automatic update postponed: {reason}', { reason: busy })
      );
      state.autoUpdateTimer = setTimeout(tryAutoInstallUpdate, AUTO_UPDATE_BUSY_RETRY_MS);
      return;
    }
    void installLatestUpdate({ silent: true });
  }
  function startUpdateProgressPolling(version) {
    stopUpdateProgressPolling();
    const poll = async () => {
      try {
        const p = await api('/api/update/progress');
        const pct = Math.min(99, Math.max(0, Number(p?.percent) || 0));
        const bar = $('#updateProgressBar');
        if (bar && pct > 0) bar.value = pct;
        if (state.updateSilent) {
          setHeaderUpdateLabel(
            uiFmt('Atualizando para {version}… {pct}%', 'Updating to {version}… {pct}%', { version, pct }),
            ui('Baixando e conferindo a versão nova de www.pt2vhf.com. O programa reinicia sozinho.', 'Downloading and verifying the new version from www.pt2vhf.com. The program restarts by itself.')
          );
        }
      } catch (_) {}
    };
    void poll();
    state.updateProgressTimer = setInterval(poll, 800);
  }
  function stopUpdateProgressPolling() {
    if (state.updateProgressTimer) clearInterval(state.updateProgressTimer);
    state.updateProgressTimer = null;
  }

  function showUpdateModal({ prompt = false } = {}) {
    const data = state.updateInfo;
    if (!data || data.status !== 'update_available') return;
    state.updateModalPrompted = prompt;
    $('#updateModalTitle').textContent = ui(`Nova versão v${data.latest_version} disponível`, `New version v${data.latest_version} available`);
    const ready = !!data.asset_ready && !!data.install_supported;
    $('#updateModalSummary').textContent = ready
      ? ui(
          `Instalada v${data.current_version}. O pacote ${data.asset_name} será baixado, validado e instalado automaticamente.`,
          `Installed v${data.current_version}. Package ${data.asset_name} will be downloaded, verified and installed automatically.`
        )
      : ui(
          data.error || 'A instalação automática não está disponível nesta execução. Use a página da Release.',
          data.error || 'Automatic installation is not available in this build. Use the Release page.'
        );
    if (prompt) {
      $('#updateModalSummary').textContent = ui('Deseja atualizar agora? ', 'Do you want to update now? ') +
        $('#updateModalSummary').textContent;
    }
    $('#updateReleaseNotes').textContent = String(data.release_notes || ui('Sem notas de versão.', 'No release notes.'));
    const installButton = $('#updateInstallNow');
    if (installButton) installButton.disabled = !ready || state.updateDownloading;
    const closeButton = $('#updateModalClose');
    const releaseButton = $('#updateOpenRelease');
    if (closeButton) closeButton.disabled = !!state.updateDownloading;
    if (releaseButton) releaseButton.disabled = !!state.updateDownloading;
    if (!state.updateDownloading) {
      setUpdateProgress();
      const bar = $('#updateProgressBar');
      if (bar) {
        bar.classList.add('hidden');
        bar.removeAttribute('value');
      }
    }
    $('#updateModal').classList.remove('hidden');
  }

  async function refreshPendingUpdateStatus() {
    const status = $('#updateSettingsStatus');
    if (!status) return;
    if (state.updateInfo?.status === 'update_available') {
      const ready = !!state.updateInfo.asset_ready && !!state.updateInfo.install_supported;
      status.textContent = ready
        ? ui(
            `Nova versão v${state.updateInfo.latest_version} disponível para instalação automática.`,
            `New version v${state.updateInfo.latest_version} is ready for automatic installation.`
          )
        : ui(
            state.updateInfo.error || `Nova versão v${state.updateInfo.latest_version} disponível; pacote automático indisponível.`,
            state.updateInfo.error || `New version v${state.updateInfo.latest_version} is available; automatic package unavailable.`
          );
    } else if (state.updateInfo?.status === 'latest') {
      status.textContent = ui('Você está usando a última versão.', 'You are using the latest version.');
    } else if (!state.versionCheckInProgress) {
      status.textContent = ui('Aguardando próxima verificação.', 'Waiting for the next check.');
    }
  }

  function updateUpdateSettingsUi() {
    const btn = $('#openLatestReleaseButton');
    if (btn) {
      const ready = state.updateInfo?.status === 'update_available' && state.updateInfo?.asset_ready && state.updateInfo?.install_supported;
      btn.classList.toggle('hidden', !ready);
      btn.disabled = !!state.updateDownloading;
    }
    refreshPendingUpdateStatus();
  }

  function updateCheckMinutes() {
    const value = Number(state.currentConfig?.update_check_minutes ?? 15);
    return Math.min(1440, Math.max(5, Number.isFinite(value) ? Math.round(value) : 15));
  }

  function updateCheckIntervalMs() {
    return updateCheckMinutes() * 60 * 1000;
  }

  function rescheduleUpdateChecks() {
    if (!state.updateSchedulerReady) return;
    if (state.updateCheckTimer) {
      clearTimeout(state.updateCheckTimer);
      state.updateCheckTimer = null;
    }
    if (!state.currentConfig?.check_updates_on_start) return;

    const run = async () => {
      state.updateCheckTimer = null;
      try {
        if (state.currentConfig?.check_updates_on_start) await refreshVersionStatus(false);
      } catch (err) {
        console.warn('Verificação automática de atualização:', err);
      } finally {
        if (state.updateSchedulerReady && state.currentConfig?.check_updates_on_start) {
          state.updateCheckTimer = setTimeout(run, updateCheckIntervalMs());
        }
      }
    };

    state.updateCheckTimer = setTimeout(run, updateCheckIntervalMs());
  }

  function openLatestRelease() {
    const url = state.updateInfo?.release_url;
    if (!url) return;
    const nativeApi = window.pywebview?.api;
    if (nativeApi?.open_external) nativeApi.open_external(url);
    else window.open(url, '_blank', 'noopener');
  }

  function openKmlExportModal() {
    const modal = $('#kmlExportModal');
    const period = $('#kmlExportPeriod');
    if (period) period.value = String(topologyPeriodValue(state.mapPeriodHours));
    if ($('#kmlExportStatus')) $('#kmlExportStatus').textContent = '';
    modal?.classList.remove('hidden');
  }

  async function saveKmlContent(filename, content) {
    const nativeSave = window.pywebview?.api?.save_text_file;
    if (nativeSave) {
      const result = await nativeSave(filename, content);
      if (result?.cancelled) return { cancelled: true };
      if (!result?.saved) {
        throw new Error(result?.error || ui('Não foi possível salvar o arquivo KML.', 'Could not save the KML file.'));
      }
      return { saved: true, path: String(result.path || filename), native: true };
    }

    if (typeof window.showSaveFilePicker === 'function') {
      try {
        const handle = await window.showSaveFilePicker({
          suggestedName: filename,
          types: [{
            description: 'KML',
            accept: { 'application/vnd.google-earth.kml+xml': ['.kml'] },
          }],
          excludeAcceptAllOption: false,
        });
        const writable = await handle.createWritable();
        await writable.write(new Blob([content], { type: 'application/vnd.google-earth.kml+xml;charset=utf-8' }));
        await writable.close();
        return { saved: true, path: handle.name || filename, native: false };
      } catch (err) {
        if (err?.name === 'AbortError') return { cancelled: true };
        throw err;
      }
    }

    const proceed = window.confirm(ui(
      'Este navegador não permite escolher a pasta diretamente. Se continuar, o arquivo será enviado ao gerenciador de downloads do navegador. Deseja continuar?',
      'This browser cannot choose the folder directly. If you continue, the file will be sent to the browser download manager. Continue?'
    ));
    if (!proceed) return { cancelled: true };

    const blob = new Blob([content], { type: 'application/vnd.google-earth.kml+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    return { saved: true, path: ui('pasta de downloads do navegador', 'browser downloads folder'), browserFallback: true };
  }

  async function saveJsonContent(filename, content) {
    const nativeSave = window.pywebview?.api?.save_text_file;
    if (nativeSave) {
      const result = await nativeSave(filename, content);
      if (result?.cancelled) return { cancelled: true };
      if (!result?.saved) throw new Error(result?.error || ui('Não foi possível salvar o diagnóstico JSON.', 'Could not save the JSON diagnostic.'));
      return { saved: true, path: String(result.path || filename), native: true };
    }

    if (typeof window.showSaveFilePicker === 'function') {
      try {
        const handle = await window.showSaveFilePicker({
          suggestedName: filename,
          types: [{ description: 'JSON', accept: { 'application/json': ['.json'] } }],
          excludeAcceptAllOption: false,
        });
        const writable = await handle.createWritable();
        await writable.write(new Blob([content], { type: 'application/json;charset=utf-8' }));
        await writable.close();
        return { saved: true, path: handle.name || filename, native: false };
      } catch (err) {
        if (err?.name === 'AbortError') return { cancelled: true };
        throw err;
      }
    }

    const blob = new Blob([content], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    return { saved: true, path: ui('pasta de downloads do navegador', 'browser downloads folder'), browserFallback: true };
  }

  async function exportTopologyJson() {
    const choice = window.prompt(ui(
      'Exportar diagnóstico JSON:\n1 = período atual\n2 = diagnóstico completo\n\nDigite 1 ou 2.',
      'Export JSON diagnostic:\n1 = current period\n2 = full diagnostic\n\nEnter 1 or 2.'
    ), '2');
    if (choice === null) return;
    const full = String(choice).trim() === '2';
    const processingToken = showProcessing(
      ui('Gerando diagnóstico JSON…', 'Generating JSON diagnostic…'),
      full
        ? ui('Coletando todo o histórico disponível de topologia.', 'Collecting all available topology history.')
        : ui('Coletando os dados do período atual do mapa.', 'Collecting data for the current map period.'),
      { blocking: false, delayMs: 320 }
    );

    try {
      const params = new URLSearchParams({
        hours: String(topologyPeriodValue(state.mapPeriodHours)),
        full: full ? '1' : '0',
      });
      const response = await fetch('/api/export/topology-json?' + params.toString());
      if (!response.ok) {
        let message = 'Erro HTTP ' + response.status;
        try {
          const data = await response.json();
          if (data?.error) message = data.error;
        } catch (_) {}
        throw new Error(message);
      }

      const data = await response.json();
      data.frontend_state = {
        map_period_hours: topologyPeriodValue(state.mapPeriodHours),
        layers: {
          stations: !!state.stationsEnabled,
          digipeaters: !!state.digisEnabled,
          igates: !!state.igatesEnabled,
          objects: !!state.objectsEnabled,
          tracklogs: !!state.tracklogEnabled,
          rf_links: !!state.rfLinksEnabled,
          igate_links: !!state.igateLinksEnabled,
          packets: !!state.packetsEnabled,
        },
        view_filters: { ...(state.mapViewFilters || {}) },
        route_focus_nodes: state.rfRouteExclusiveNodes ? [...state.rfRouteExclusiveNodes] : [],
      };

      const disposition = String(response.headers.get('content-disposition') || '');
      const match = disposition.match(/filename="?([^";]+)"?/i);
      const fallback = 'PT2VHF_APRS_Diagnostico_' + new Date().toISOString().replace(/[-:T]/g, '').slice(0, 15) + '.json';
      const filename = match?.[1] || fallback;
      const content = JSON.stringify(data, null, 2);
      const result = await saveJsonContent(filename, content);
      if (result?.cancelled) return;
      toast(
        result?.path
          ? ui('Diagnóstico JSON salvo em: ' + result.path, 'JSON diagnostic saved to: ' + result.path)
          : ui('Diagnóstico JSON salvo.', 'JSON diagnostic saved.'),
        'ok'
      );
    } catch (err) {
      toast(String(err?.message || err), 'error');
    } finally {
      hideProcessing(processingToken);
    }
  }

  async function exportKml() {
    const selected = {
      stations: !!$('#kmlStations')?.checked,
      positions: !!$('#kmlPositions')?.checked,
      tracklogs: !!$('#kmlTracklogs')?.checked,
      topology: !!$('#kmlTopology')?.checked,
    };
    if (!Object.values(selected).some(Boolean)) {
      const message = ui('Selecione pelo menos uma camada para exportar.', 'Select at least one layer to export.');
      if ($('#kmlExportStatus')) $('#kmlExportStatus').textContent = message;
      toast(message, 'error');
      return;
    }

    const button = $('#kmlExportConfirm');
    const cancel = $('#kmlExportCancel');
    const status = $('#kmlExportStatus');
    if (button) button.disabled = true;
    if (cancel) cancel.disabled = true;
    if (status) status.textContent = ui('Gerando arquivo KML…', 'Generating KML file…');

    const params = new URLSearchParams({
      stations: selected.stations ? '1' : '0',
      positions: selected.positions ? '1' : '0',
      tracklogs: selected.tracklogs ? '1' : '0',
      topology: selected.topology ? '1' : '0',
      hours: String(topologyPeriodValue($('#kmlExportPeriod')?.value || 0)),
    });

    const processingToken = showProcessing(
      ui('Gerando arquivo KML...', 'Generating KML file...'),
      ui('Coletando as camadas selecionadas e preparando a exportação.', 'Collecting selected layers and preparing the export.')
    );
    try {
      const response = await fetch(`/api/export/kml?${params.toString()}`);
      if (!response.ok) {
        let message = `Erro HTTP ${response.status}`;
        try {
          const data = await response.json();
          if (data?.error) message = data.error;
        } catch (_) {}
        throw new Error(message);
      }

      const disposition = String(response.headers.get('content-disposition') || '');
      const filenameMatch = disposition.match(/filename="?([^";]+)"?/i);
      const filename = filenameMatch?.[1] || `PT2VHF_APRS_Client_${new Date().toISOString().replace(/[-:T]/g, '').slice(0, 15)}.kml`;
      const content = await response.text();

      if (status) status.textContent = ui('Escolha onde deseja salvar o arquivo…', 'Choose where to save the file…');
      const result = await saveKmlContent(filename, content);
      if (result?.cancelled) {
        if (status) status.textContent = ui('Exportação cancelada.', 'Export cancelled.');
        return;
      }

      const savedMessage = result?.path
        ? ui(`KML salvo em: ${result.path}`, `KML saved to: ${result.path}`)
        : ui('KML salvo com sucesso.', 'KML saved successfully.');
      if (status) status.textContent = savedMessage;
      toast(savedMessage, 'ok');
      setTimeout(() => $('#kmlExportModal')?.classList.add('hidden'), 900);
    } catch (err) {
      const message = String(err?.message || err);
      if (status) status.textContent = message;
      toast(message, 'error');
    } finally {
      hideProcessing(processingToken);
      if (button) button.disabled = false;
      if (cancel) cancel.disabled = false;
    }
  }

  $('#topologyJsonExportButton')?.addEventListener('click', () => void exportTopologyJson());
  $('#kmlExportButton')?.addEventListener('click', openKmlExportModal);
  $('#kmlExportCancel')?.addEventListener('click', () => $('#kmlExportModal')?.classList.add('hidden'));
  $('#kmlExportConfirm')?.addEventListener('click', () => void exportKml());

  async function installLatestUpdate({ silent = false } = {}) {
    let data = state.updateInfo;
    if (!data || data.status !== 'update_available') {
      await refreshVersionStatus(true);
      data = state.updateInfo;
      if (!data || data.status !== 'update_available') {
        toast(ui('Nenhuma atualização disponível no momento.', 'No update is currently available.'), 'error');
        return;
      }
    }
    if (state.updateDownloading) {
      showUpdateModal();
      return;
    }
    if (!data.asset_ready || !data.install_supported) {
      showUpdateModal();
      const message = ui(
        data.error || 'A instalação automática não está disponível para este pacote.',
        data.error || 'Automatic installation is not available for this package.'
      );
      setUpdateProgress(message, 'error');
      toast(message, 'error');
      return;
    }

    const progressBar = $('#updateProgressBar');
    const installButton = $('#updateInstallNow');
    const settingsInstallButton = $('#openLatestReleaseButton');
    const closeButton = $('#updateModalClose');
    const releaseButton = $('#updateOpenRelease');

    // Feedback visual antes mesmo da chamada HTTP: o clique nunca pode parecer inerte.
    state.updateDownloading = true;
    state.updateSilent = silent;
    if (!silent) setHeaderUpdateLabel();
    if (progressBar) progressBar.max = 100;
    if (installButton) {
      installButton.disabled = true;
      installButton.textContent = ui('Preparando…', 'Preparing…');
    }
    if (settingsInstallButton) {
      settingsInstallButton.disabled = true;
      settingsInstallButton.textContent = ui('Preparando atualização…', 'Preparing update…');
    }
    updateUpdateSettingsUi();
    if (closeButton) closeButton.disabled = true;
    if (releaseButton) releaseButton.disabled = true;
    if (progressBar) {
      progressBar.classList.remove('hidden');
      progressBar.removeAttribute('value');
    }
    setUpdateProgress(ui(
      `Preparando o download de ${data.asset_name}…`,
      `Preparing download of ${data.asset_name}…`
    ), 'working');
    if (!silent) $('#updateModal')?.classList.remove('hidden');
    startUpdateProgressPolling(data.latest_version);
    // Dá ao navegador uma oportunidade de pintar o estado "Preparando" antes do request longo.
    await new Promise(resolve => setTimeout(resolve, 0));
    setUpdateProgress(ui(
      `Baixando, validando e preparando ${data.asset_name}… Não feche a aplicação.`,
      `Downloading, validating and preparing ${data.asset_name}… Do not close the application.`
    ), 'working');
    console.info('PT2VHF updater: instalação solicitada', data.asset_name, data.latest_version);

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 180000);
    try {
      const result = await api('/api/update/install', { method:'POST', signal:controller.signal });
      stopUpdateProgressPolling();
      if (progressBar) progressBar.value = 100;
      setHeaderUpdateLabel(
        uiFmt('Instalando {version}… o programa vai reiniciar', 'Installing {version}… the program will restart', { version: result.version || data.latest_version })
      );
      setUpdateProgress(String(result.message || ui(
        'Atualização pronta. O instalador auxiliar foi confirmado e a aplicação será reiniciada…',
        'Update ready. The updater helper was confirmed and the application will restart…'
      )), 'success');
      toast(ui(
        `v${result.version} validada. O instalador foi iniciado e a aplicação será reiniciada.`,
        `v${result.version} verified. The installer was started and the application will restart.`
      ), 'ok');
    } catch (err) {
      console.error('PT2VHF updater: falha ao baixar/instalar', err);
      const detail = String(err?.message || err || ui('Falha desconhecida na atualização.', 'Unknown update failure.'));
      const message = ui(
        `Não foi possível concluir a atualização automática.\n\nDetalhes: ${detail}`,
        `Automatic update could not be completed.\n\nDetails: ${detail}`
      );
      stopUpdateProgressPolling();
      setUpdateProgress(message, 'error');
      toast(detail, 'error');
      state.updateDownloading = false;
      if (silent) {
        try { localStorage.setItem(`pt2vhf.autoUpdateFailed.${data.latest_version}`, String(Date.now())); } catch (_) {}
        setHeaderUpdateLabel(
          ui('Falha ao atualizar · tentar novamente', 'Update failed · try again'),
          detail
        );
      } else {
        setHeaderUpdateLabel();
      }
      if (progressBar) {
        progressBar.classList.add('hidden');
        progressBar.removeAttribute('value');
      }
      if (installButton) {
        installButton.disabled = false;
        installButton.textContent = ui('Baixar e instalar', 'Download and install');
      }
      if (settingsInstallButton) {
        settingsInstallButton.disabled = false;
        settingsInstallButton.textContent = ui('Baixar e instalar nova versão', 'Download and install new version');
      }
      if (closeButton) closeButton.disabled = false;
      if (releaseButton) releaseButton.disabled = false;
      updateUpdateSettingsUi();
    } finally {
      clearTimeout(timeout);
    }
  }

  $('#versionStatus')?.addEventListener('click', e => {
    e.preventDefault();
    if (state.updateInfo?.status === 'update_available') showUpdateModal();
    else refreshVersionStatus(true);
  });
  $('#updateModalClose')?.addEventListener('click', () => {
    if (state.updateDownloading) {
      toast(ui('A atualização está em andamento. Aguarde a conclusão.', 'The update is in progress. Please wait for it to finish.'), 'error');
      return;
    }
    if (state.updateModalPrompted && state.updateInfo?.latest_version) {
      try { localStorage.setItem(`pt2vhf.updatePromptSnooze.${state.updateInfo.latest_version}`, String(Date.now())); } catch (_) {}
    }
    $('#updateModal')?.classList.add('hidden');
  });
  // v2.0.7 (pedido do Alex): o botão do cabeçalho volta ao estilo antigo — verde "Última versão" quando
  // está na mais nova, âmbar com a versão nova disponível; nos outros casos, "Verificar versão".
  function syncHeaderUpdateButton() {
    const button = $('#headerCheckUpdateButton');
    if (!button || button.disabled) return;
    const info = state.updateInfo || {};
    button.classList.remove('is-latest', 'is-update');
    if (state.updateHeaderLabel && info.status === 'update_available') {
      button.classList.add('is-update');
      button.textContent = state.updateHeaderLabel.text;
      button.title = state.updateHeaderLabel.title || ui('Clique para ver e instalar a versão nova.', 'Click to see and install the new version.');
    } else if (info.status === 'update_available' && info.latest_version) {
      button.classList.add('is-update');
      button.textContent = uiFmt('Versão {version} disponível', 'Version {version} available', { version: info.latest_version });
      button.title = ui('Clique para ver e instalar a versão nova.', 'Click to see and install the new version.');
    } else if (info.status === 'latest') {
      button.classList.add('is-latest');
      button.textContent = ui('Última versão', 'Latest version');
      button.title = ui('Você está na versão mais recente.', 'You are on the latest version.');
    } else {
      button.textContent = ui('Verificar versão', 'Check version');
      button.title = ui('Verificar se há versão nova', 'Check for a new version');
    }
  }
  document.addEventListener('pt2vhf-language-changed', () => syncHeaderUpdateButton());

  async function checkUpdatesNow(button = null) {
    if (button) { button.disabled = true; button.classList.remove('is-latest', 'is-update'); button.textContent = ui('Verificando…', 'Checking…'); }
    try {
      await refreshVersionStatus(true);
    } finally {
      if (button) { button.disabled = false; syncHeaderUpdateButton(); }
    }
    if (state.updateInfo?.status === 'update_available') showUpdateModal();
    else if (state.updateInfo?.status === 'latest') toast(ui('Verificação concluída: última versão.', 'Check complete: latest version.'), 'ok');
    else if (!state.updateInfo || state.updateInfo.error) toast(ui('Falha temporária na verificação', 'Temporary check failure'), 'error');
  }
  $('#checkUpdatesNowButton')?.addEventListener('click', () => void checkUpdatesNow());
  // v2.0.6: botão "Verificar versão" no cabeçalho, à esquerda de "Enviar Beacon".
  $('#headerCheckUpdateButton')?.addEventListener('click', event => void checkUpdatesNow(event.currentTarget));
  $('#updateInstallNow')?.addEventListener('click', () => void installLatestUpdate());
  $('#updateOpenRelease')?.addEventListener('click', openLatestRelease);
  $('#openLatestReleaseButton')?.addEventListener('click', () => void installLatestUpdate());

  async function showWhatsNewAfterUpdate() {
    try {
      const info = await api('/api/current-version-info');
      const version = String(info.version || '').trim();
      if (!version) return;
      const key = 'pt2vhf_last_seen_version';
      const previous = String(localStorage.getItem(key) || '').trim();

      // Primeira instalação: apenas registra a versão. Em instalações já
      // configuradas, ausência da chave indica atualização a partir de uma
      // versão anterior que ainda não possuía este recurso.
      if (!previous && !info.existing_install) {
        localStorage.setItem(key, version);
        return;
      }
      if (previous === version) return;

      const list = $('#whatsNewList');
      const title = $('#whatsNewTitle');
      const summary = $('#whatsNewSummary');
      if (!list || !title || !summary) return;

      title.textContent = uiFmt('PT2VHF APRS Client atualizado para v{version}', 'PT2VHF APRS Client updated to v{version}', { version });
      summary.textContent = previous
        ? uiFmt('Atualização concluída: v{previous} → v{version}. Principais novidades:', "Update complete: v{previous} → v{version}. What's new:", { previous, version })
        : uiFmt('Atualização concluída para v{version}. Principais novidades:', "Updated to v{version}. What's new:", { version });
      list.innerHTML = (info.items || []).map(item => `<li>${escapeHtml(item)}</li>`).join('');
      void showVersionAnnounceNotice();
      const closeLabels = { pt:'Fechar', en:'Close', es:'Cerrar', fr:'Fermer', de:'Schließen',
                            it:'Chiudi', ja:'閉じる', pl:'Zamknij', nl:'Sluiten', zh:'关闭', th:'ปิด' };
      const close = $('#whatsNewClose');
      if (close) close.textContent = closeLabels[String(document.documentElement.lang || 'pt').slice(0, 2).toLowerCase()] || closeLabels.en;
      // Um aviso por vez: espera o "Downloads no site oficial" ser fechado.
      while ($('#officialSiteNotice') && !$('#officialSiteNotice').classList.contains('hidden')) {
        await new Promise(resolve => setTimeout(resolve, 500));
      }
      $('#whatsNewModal')?.classList.remove('hidden');
      $('#whatsNewModal')?.setAttribute('data-version', version);
    } catch (err) {
      console.warn('Não foi possível carregar as novidades da versão:', err);
    }
  }

  // v1.14.59: avisa o anúncio automático da versão. v1.15.3: só informa; o
  // aviso tem apenas "Fechar" e desligar fica em Automações.
  async function showVersionAnnounceNotice() {
    const box = $('#whatsNewAnnounce');
    if (!box) return;
    box.classList.add('hidden');
    try {
      const info = await api('/api/automations/version-announce');
      if (!info.pending) return;
      $('#whatsNewAnnounceText').textContent = uiFmt(
        'Em cerca de {minutes} minutos, com o APRS-IS verificado, será enviado uma vez o anúncio: “{text}”.',
        'In about {minutes} minutes, with APRS-IS verified, this announcement will be sent once: “{text}”.',
        { minutes: Math.round((info.delay_seconds || 120) / 60), text: (info.lines || []).join(' ') });
      box.classList.remove('hidden');
    } catch (_) { /* aviso opcional */ }
  }

  // v1.14.62: aviso uma vez por abertura do aplicativo. v1.15.8: mesmo anúncio do PT2VHF Sat Tool,
  // convidando a conhecer as demais ferramentas PT2VHF (título, texto, botão Fechar).
  const OFFICIAL_SITE_NOTICE = {
    pt: ['Feito por radioamadores, para radioamadores', 'Obrigado por usar o PT2VHF APRS Client! Conheça também as outras aplicações gratuitas desenvolvidas para a comunidade: Sat Tool, Prop Tool, Mesh Analyzer, Prog Tool, QSL Manager, APRS Client for Android e mais.', 'Fechar'],
    en: ['Made by radio amateurs, for radio amateurs', 'Thank you for using PT2VHF APRS Client! Check out our other free applications made for the community: Sat Tool, Prop Tool, Mesh Analyzer, Prog Tool, QSL Manager, APRS Client for Android and more.', 'Close'],
    es: ['Hecho por radioaficionados, para radioaficionados', '¡Gracias por usar PT2VHF APRS Client! Conozca también las otras aplicaciones gratuitas desarrolladas para la comunidad: Sat Tool, Prop Tool, Mesh Analyzer, Prog Tool, QSL Manager, APRS Client for Android y más.', 'Cerrar'],
    fr: ['Fait par des radioamateurs, pour les radioamateurs', 'Merci d’utiliser PT2VHF APRS Client ! Découvrez aussi les autres applications gratuites développées pour la communauté : Sat Tool, Prop Tool, Mesh Analyzer, Prog Tool, QSL Manager, APRS Client for Android et plus encore.', 'Fermer'],
    de: ['Von Funkamateuren für Funkamateure', 'Danke, dass Sie PT2VHF APRS Client verwenden! Entdecken Sie auch die anderen kostenlosen Anwendungen für die Community: Sat Tool, Prop Tool, Mesh Analyzer, Prog Tool, QSL Manager, APRS Client for Android und mehr.', 'Schließen'],
    it: ['Fatto da radioamatori, per radioamatori', 'Grazie per usare PT2VHF APRS Client! Scopri anche le altre applicazioni gratuite sviluppate per la comunità: Sat Tool, Prop Tool, Mesh Analyzer, Prog Tool, QSL Manager, APRS Client for Android e altro.', 'Chiudi'],
    ja: ['アマチュア無線家による、アマチュア無線家のために', 'PT2VHF APRS Client をご利用いただきありがとうございます。コミュニティ向けのほかの無料アプリもご覧ください：Sat Tool, Prop Tool, Mesh Analyzer, Prog Tool, QSL Manager, APRS Client for Android など。', '閉じる'],
    pl: ['Stworzone przez krótkofalowców dla krótkofalowców', 'Dziękujemy za korzystanie z PT2VHF APRS Client! Poznaj też inne darmowe aplikacje dla społeczności: Sat Tool, Prop Tool, Mesh Analyzer, Prog Tool, QSL Manager, APRS Client for Android i inne.', 'Zamknij'],
    nl: ['Gemaakt door zendamateurs, voor zendamateurs', 'Bedankt voor het gebruik van PT2VHF APRS Client! Bekijk ook onze andere gratis toepassingen voor de gemeenschap: Sat Tool, Prop Tool, Mesh Analyzer, Prog Tool, QSL Manager, APRS Client for Android en meer.', 'Sluiten'],
    zh: ['由业余无线电爱好者打造，为业余无线电爱好者服务', '感谢使用 PT2VHF APRS Client！也欢迎了解我们为社区开发的其他免费应用：Sat Tool, Prop Tool, Mesh Analyzer, Prog Tool, QSL Manager, APRS Client for Android 等。', '关闭'],
    th: ['สร้างโดยนักวิทยุสมัครเล่น เพื่อนักวิทยุสมัครเล่น', 'ขอบคุณที่ใช้ PT2VHF APRS Client! ลองดูแอปฟรีอื่น ๆ ที่เราสร้างเพื่อชุมชนด้วย: Sat Tool, Prop Tool, Mesh Analyzer, Prog Tool, QSL Manager, APRS Client for Android และอื่น ๆ', 'ปิด'],
  };
  // v1.15.10: splash como o do PT2VHF Sat Tool v1.7.2: banner "Powered by www.PT2VHF.com" clicável,
  // link e Fechar embaixo, contagem regressiva (⏱ 10 s) com barra laranja e fechamento automático.
  // Sem o arquivo do banner, volta ao título e texto acima.
  const OFFICIAL_SITE_NOTICE_SECONDS = 10;
  let officialSiteNoticeShown = false;
  let officialSiteNoticeTimer = null;
  function hideOfficialSiteNotice() {
    clearInterval(officialSiteNoticeTimer);
    officialSiteNoticeTimer = null;
    $('#officialSiteNotice')?.classList.add('hidden');
  }
  function showOfficialSiteNoticeFallback() {
    $('#officialSiteNoticeBanner')?.classList.add('hidden');
    $('#officialSiteNoticeFallback')?.classList.remove('hidden');
  }
  function showOfficialSiteNotice() {
    const box = $('#officialSiteNotice');
    if (!box || officialSiteNoticeShown) return;
    if (document.querySelector('.message-alert-overlay:not(.hidden)')) { setTimeout(showOfficialSiteNotice, 2000); return; }
    officialSiteNoticeShown = true;
    const lang = String(document.documentElement.lang || 'pt').slice(0, 2).toLowerCase();
    const [title, body, close] = OFFICIAL_SITE_NOTICE[lang] || OFFICIAL_SITE_NOTICE.en;
    $('#officialSiteNoticeTitle').textContent = title;
    $('#officialSiteNoticeText').textContent = body;
    $('#officialSiteNoticeClose').textContent = close;
    const img = $('#officialSiteNoticeBanner img');
    if (img && img.complete && !img.naturalWidth) showOfficialSiteNoticeFallback();
    let left = OFFICIAL_SITE_NOTICE_SECONDS;
    const tick = () => {
      const label = $('#officialSiteNoticeCountdown');
      const bar = $('#officialSiteNoticeBar');
      if (label) label.textContent = `\u23f1 ${left} s`;
      if (bar) bar.style.width = `${(left / OFFICIAL_SITE_NOTICE_SECONDS) * 100}%`;
      if (left <= 0) { hideOfficialSiteNotice(); return; }
      left -= 1;
    };
    tick();
    box.classList.remove('hidden');
    officialSiteNoticeTimer = setInterval(tick, 1000);
    $('#officialSiteNoticeClose').focus();
  }
  $('#officialSiteNoticeBanner img')?.addEventListener('error', showOfficialSiteNoticeFallback);
  $('#officialSiteNoticeClose')?.addEventListener('click', hideOfficialSiteNotice);
  // Splash integrado: camada dentro da janela principal (sem janela própria). Fecha com Esc em
  // qualquer lugar ou com um clique no fundo escurecido, fora do banner.
  $('#officialSiteNotice')?.addEventListener('click', event => {
    if (event.target === event.currentTarget) hideOfficialSiteNotice();
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !$('#officialSiteNotice')?.classList.contains('hidden')) hideOfficialSiteNotice();
  });
  setTimeout(showOfficialSiteNotice, 1500);

  $('#whatsNewClose')?.addEventListener('click', () => {
    const modal = $('#whatsNewModal');
    const version = String(modal?.getAttribute('data-version') || '').trim();
    if (version) localStorage.setItem('pt2vhf_last_seen_version', version);
    modal?.classList.add('hidden');
  });

  let toastTimer = null;
  function toast(message, type = '') {
    const el = $('#toast');
    el.textContent = message;
    el.className = `toast ${type}`.trim();
    el.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.add('hidden'), 4200);
  }

  const processingOperations = new Map();
  let processingSequence = 0;
  const PROCESSING_SHOW_DELAY_MS = 320;

  function renderProcessingOverlay() {
    const overlay = $('#globalProcessingOverlay');
    if (!overlay) return;
    const entries = [...processingOperations.values()].filter(entry => entry.visible);
    const active = entries.length > 0;
    overlay.classList.toggle('hidden', !active);
    document.documentElement.classList.toggle('is-processing', active);
    document.body?.setAttribute('aria-busy', active ? 'true' : 'false');
    if (!active) {
      overlay.classList.remove('nonblocking');
      $('#globalProcessingCancel')?.classList.add('hidden');
      return;
    }
    const current = entries[entries.length - 1];
    const blocking = entries.some(entry => entry.blocking !== false);
    overlay.classList.toggle('nonblocking', !blocking);
    const title = $('#globalProcessingTitle');
    const message = $('#globalProcessingMessage');
    if (title) title.textContent = current.title || ui('Processando...', 'Processing...');
    if (message) message.textContent = current.message || ui(
      'Aguarde enquanto a operação é concluída.',
      'Please wait while the operation completes.'
    );
    const cancelControl = $('#globalProcessingCancel');
    if (cancelControl) cancelControl.classList.toggle('hidden', !current.cancelable);
    renderProcessingElapsed(current);
    const progressWrap = $('#globalProcessingProgress');
    const progressBar = $('#globalProcessingProgressBar');
    const progressText = $('#globalProcessingProgressText');
    const percent = Number(current.progress);
    const hasProgress = Number.isFinite(percent);
    progressWrap?.classList.toggle('hidden', !hasProgress);
    progressWrap?.setAttribute('aria-hidden', hasProgress ? 'false' : 'true');
    if (hasProgress) {
      const bounded = Math.max(0, Math.min(100, percent));
      if (progressBar) progressBar.style.width = bounded.toFixed(1) + '%';
      if (progressText) progressText.textContent = Math.round(bounded) + '%';
    }
  }

  const PROCESSING_SLOW_MS = 90000;
  let processingElapsedTimer = null;
  function currentProcessingEntry() {
    const entries = [...processingOperations.entries()].filter(([, entry]) => entry.visible);
    return entries.length ? entries[entries.length - 1] : null;
  }
  function renderProcessingElapsed(current) {
    const el = $('#globalProcessingElapsed');
    if (!el) return;
    const elapsed = current ? Date.now() - Number(current.started || Date.now()) : 0;
    if (!current || elapsed < 5000) { el.textContent = ''; el.classList.add('hidden'); }
    else {
      const total = Math.round(elapsed / 1000), min = Math.floor(total / 60), sec = total % 60;
      const clock = min ? `${min} min ${String(sec).padStart(2, '0')} s` : `${sec} s`;
      el.textContent = elapsed >= PROCESSING_SLOW_MS
        ? ui(`${clock} — está demorando mais que o normal. Use × para cancelar.`, `${clock} — taking longer than usual. Use × to cancel.`)
        : ui(`${clock} decorridos`, `${clock} elapsed`);
      el.classList.toggle('slow', elapsed >= PROCESSING_SLOW_MS);
      el.classList.remove('hidden');
      if (elapsed >= PROCESSING_SLOW_MS && !current.slowReported) {
        current.slowReported = true;
        reportClientEvent('processing_slow', { title: current.title, seconds: total });
      }
    }
    if (current && !processingElapsedTimer) {
      processingElapsedTimer = setInterval(() => {
        const entry = currentProcessingEntry();
        if (!entry) { clearInterval(processingElapsedTimer); processingElapsedTimer = null; renderProcessingElapsed(null); return; }
        renderProcessingElapsed(entry[1]);
      }, 1000);
    }
  }
  function cancelCurrentProcessing() {
    const found = currentProcessingEntry();
    if (!found) return;
    const [token, entry] = found;
    reportClientEvent('processing_cancelled', { title: entry.title, seconds: Math.round((Date.now() - entry.started) / 1000) });
    if (entry.onCancel) {
      try { entry.onCancel(); } catch (err) { console.warn('cancel:', err); }
    }
    hideProcessing(token);
    toast(ui('Processamento cancelado.', 'Processing cancelled.'));
  }

  function showProcessing(title = '', message = '', options = {}) {
    processingSequence += 1;
    const token = 'processing-' + processingSequence;
    const entry = {
      title: title || ui('Processando...', 'Processing...'),
      message: message || ui('Aguarde enquanto a operação é concluída.', 'Please wait while the operation completes.'),
      blocking: options?.blocking !== false,
      progress: Number.isFinite(Number(options?.progress)) ? Number(options.progress) : null,
      // v1.15.1: todo aviso de processamento pode ser cancelado (botão ×); onCancel interrompe a operação.
      cancelable: options?.cancelable !== false,
      onCancel: typeof options?.onCancel === 'function' ? options.onCancel : null,
      started: Date.now(),
      visible: false,
      timer: null,
    };
    processingOperations.set(token, entry);
    const delayMs = options?.immediate === true
      ? 0
      : Math.max(0, Number(options?.delayMs ?? PROCESSING_SHOW_DELAY_MS));
    entry.timer = setTimeout(() => {
      const current = processingOperations.get(token);
      if (!current) return;
      current.visible = true;
      current.timer = null;
      renderProcessingOverlay();
    }, delayMs);
    return token;
  }

  function updateProcessing(token, title = '', message = '', progress = undefined) {
    const current = processingOperations.get(token);
    if (!current) return;
    if (title) current.title = title;
    if (message) current.message = message;
    if (progress !== undefined) {
      const value = Number(progress);
      current.progress = Number.isFinite(value) ? Math.max(0, Math.min(100, value)) : null;
    }
    renderProcessingOverlay();
  }

  function hideProcessing(token) {
    if (token) {
      const current = processingOperations.get(token);
      if (current?.timer) clearTimeout(current.timer);
      processingOperations.delete(token);
    } else {
      for (const current of processingOperations.values()) {
        if (current?.timer) clearTimeout(current.timer);
      }
      processingOperations.clear();
    }
    renderProcessingOverlay();
  }

  async function withProcessing(title, message, operation, options = {}) {
    const token = showProcessing(title, message, options);
    try {
      return await operation(token);
    } finally {
      hideProcessing(token);
    }
  }

  // v2.0.7: tradução para os módulos novos (db_backup.js, notifications.js, onboarding.js, gps.js):
  // texto em português como chave, catálogo do idioma, inglês como reserva.
  window.pt2vhfT = (pt, vars = null) => {
    let out = translatedText(pt, englishFallback(pt));
    if (vars) for (const [key, value] of Object.entries(vars)) out = out.split(`{${key}}`).join(String(value));
    return out;
  };
  window.pt2vhfLanguage = () => state.language;
  window.pt2vhfStationHelpers = {
    calculateAprsPasscode: value => calculateAprsPasscode(value),
    isValidAmateurCallsign: value => isValidAmateurCallsign(value),
    maidenheadDecode: value => maidenheadDecode(value),
    maidenheadEncode: (lat, lon, chars = 6) => maidenheadEncode(lat, lon, chars),
    reloadConfig: () => loadConfig({ force: true }),
  };
  window.pt2vhfShowProcessing = showProcessing;
  window.pt2vhfUpdateProcessing = updateProcessing;
  window.pt2vhfHideProcessing = hideProcessing;
  window.pt2vhfWithProcessing = withProcessing;

  function debounce(fn, delay = 300) {
    let timer;
    return (...args) => {
      clearTimeout(timer);
      timer = setTimeout(() => fn(...args), delay);
    };
  }

  const symbolRows = ['!"#$%&\'()*+,-./0', '123456789:;<=>?@', 'ABCDEFGHIJKLMNOP', 'QRSTUVWXYZ[\\]^_`', 'abcdefghijklmnop', 'qrstuvwxyz{|}~'];
  const spriteBase = 'https://raw.githubusercontent.com/OK-DMR/aprs-symbols/master/';

  function symbolAddress(symbol) {
    for (let row = 0; row < symbolRows.length; row++) {
      const col = symbolRows[row].indexOf(symbol);
      if (col >= 0) return { row, col };
    }
    return null;
  }

  function aprsSymbolHtml(table, symbol, size = 24) {
    const addr = symbolAddress(symbol || '>');
    if (!addr) return `<span class="aprs-fallback">${escapeHtml((table || '/') + (symbol || '?'))}</span>`;
    const isPrimary = table === '/';
    const baseTable = isPrimary ? 0 : 1;
    const overlay = (!isPrimary && table !== '\\') ? table : '';
    const scale = size / 24;
    const style = [
      `width:${size}px`, `height:${size}px`,
      `background-image:url('${spriteBase}aprs-symbols-24-${baseTable}.png')`,
      `background-size:${384 * scale}px ${144 * scale}px`,
      `background-position:${-addr.col * size}px ${-addr.row * size}px`
    ].join(';');
    return `<span class="aprs-symbol-stack" style="position:relative;display:inline-block;width:${size}px;height:${size}px">` +
      `<span class="aprs-symbol" style="${style}"></span>` +
      (overlay ? `<span style="position:absolute;inset:0;display:grid;place-items:center;font:bold ${Math.max(9, size*.42)}px sans-serif;color:#fff;text-shadow:0 1px 2px #000">${escapeHtml(overlay)}</span>` : '') +
      `</span>`;
  }

  document.addEventListener('click', e => {
    const shortcut = e.target.closest('[data-help-tab]');
    if (!shortcut) return;
    const target = shortcut.dataset.helpTab;
    const tab = $('.tab[data-tab="' + target + '"]');
    if (tab) tab.click();
  });

  function setupExternalLinksForEmbeddedWindow() {
    document.addEventListener('click', event => {
      const link = event.target.closest('a[href]');
      if (!link) return;

      const href = link.getAttribute('href') || '';
      if (!href || href.startsWith('#') || href.startsWith('/') || href.startsWith('./') || href.startsWith('../')) return;

      let target;
      try {
        target = new URL(href, window.location.href);
      } catch (_) {
        return;
      }

      const isExternal = ['http:', 'https:', 'mailto:'].includes(target.protocol)
        && (target.protocol === 'mailto:' || target.origin !== window.location.origin);
      if (!isExternal) return;

      const nativeApi = window.pywebview?.api;
      if (nativeApi?.open_external) {
        event.preventDefault();
        nativeApi.open_external(target.href);
      }
    });
  }

  function currentAppVersion() {
    return String($('.app-version')?.textContent || '').trim().replace(/^v/i, '') || '1.7.1';
  }

  function aboutCopy() {
    const version = currentAppVersion();
    const copies = {
      'pt-BR': {
        title: 'Sobre',
        subtitle: 'Sobre o projeto, o autor e como contribuir com sugestões.',
        author: 'Criado por Alex, PT2VHF, radioamador e idealizador do PT2VHF APRS Client.',
        project: 'O PT2VHF APRS Client é um cliente APRS moderno e multiplataforma para mapa, mensagens, estatísticas e análise da rede.',
        aprsTitle: 'O que é APRS?',
        aprs: 'APRS (Automatic Packet Reporting System) é um sistema digital do radioamadorismo usado para compartilhar em tempo real posição, mensagens, telemetria, dados meteorológicos e outras informações, tanto por rádio (RF) quanto pela rede APRS-IS.',
        contactTitle: 'Contato / Sugestões / Dúvidas / Melhorias',
        contact: 'Sugestões, dúvidas, relatos de problemas e ideias de melhoria são bem-vindos.',
        contributorsTitle: 'Agradecimentos / Colaboradores',
        contributors: 'Um agradecimento especial aos radioamadores que contribuem com sugestões, testes, validações e ajustes que ajudam na evolução contínua do PT2VHF APRS Client.',
        promoteTitle: 'Divulgue o projeto na rede APRS',
        promote: 'Você pode enviar manualmente um Announcement APRS para divulgar o cliente. A mensagem poderá ser revisada antes do envio.',
        promoteButton: 'Divulgar PT2VHF APRS Client na rede APRS',
        eyebrow: 'Divulgação APRS',
        modalTitle: 'Enviar anúncio do PT2VHF APRS Client',
        modalDescription: 'Revise a mensagem abaixo. O anúncio será transmitido uma única vez usando o seu indicativo corrente como remetente.',
        messageLabel: 'Mensagem do Announcement',
        send: 'Confirmar e enviar',
        cancel: 'Cancelar',
        confirm: 'Enviar este Announcement APRS agora? O remetente será o seu indicativo corrente.',
        sent: 'Announcement do PT2VHF APRS Client enviado.',
        download: `PT2VHF APRS Client v${version} - Download: www.PT2VHF.com`,
      },
      en: {
        title: 'About',
        subtitle: 'About the project, its author and how to contribute suggestions.',
        author: 'Created by Alex, PT2VHF, amateur radio operator and creator of PT2VHF APRS Client.',
        project: 'PT2VHF APRS Client is a modern cross-platform APRS client for maps, messaging, statistics and network analysis.',
        aprsTitle: 'What is APRS?',
        aprs: 'APRS (Automatic Packet Reporting System) is a digital amateur-radio system used to share position, messages, telemetry, weather data and other information in real time, both over radio (RF) and through the APRS-IS network.',
        contactTitle: 'Contact / Suggestions / Questions / Improvements',
        contact: 'Suggestions, questions, bug reports and improvement ideas are welcome.',
        contributorsTitle: 'Acknowledgements / Contributors',
        contributors: 'Special thanks to the amateur radio operators who contribute suggestions, testing, validation and adjustments that help PT2VHF APRS Client evolve continuously.',
        promoteTitle: 'Promote the project on the APRS network',
        promote: 'You can manually send an APRS Announcement to promote the client. The message can be reviewed before sending.',
        promoteButton: 'Promote PT2VHF APRS Client on APRS',
        eyebrow: 'APRS promotion',
        modalTitle: 'Send PT2VHF APRS Client announcement',
        modalDescription: 'Review the message below. The announcement will be sent once using your current callsign as sender.',
        messageLabel: 'Announcement message',
        send: 'Confirm and send',
        cancel: 'Cancel',
        confirm: 'Send this APRS Announcement now? Your current callsign will be used as sender.',
        sent: 'PT2VHF APRS Client Announcement sent.',
        download: `PT2VHF APRS Client v${version} - Download: www.PT2VHF.com`,
      },
      es: {
        title: 'Acerca de',
        subtitle: 'Sobre el proyecto, su autor y cómo aportar sugerencias.',
        author: 'Creado por Alex, PT2VHF, radioaficionado e impulsor de PT2VHF APRS Client.',
        project: 'PT2VHF APRS Client es un cliente APRS moderno y multiplataforma para mapas, mensajes, estadísticas y análisis de la red.',
        aprsTitle: '¿Qué es APRS?',
        aprs: 'APRS (Automatic Packet Reporting System) es un sistema digital de radioafición utilizado para compartir en tiempo real posición, mensajes, telemetría, datos meteorológicos y otra información, tanto por radio (RF) como a través de la red APRS-IS.',
        contactTitle: 'Contacto / Sugerencias / Dudas / Mejoras',
        contact: 'Son bienvenidas las sugerencias, dudas, informes de problemas e ideas de mejora.',
        contributorsTitle: 'Agradecimientos / Colaboradores',
        contributors: 'Un agradecimiento especial a los radioaficionados que contribuyen con sugerencias, pruebas, validaciones y ajustes que ayudan a la evolución continua de PT2VHF APRS Client.',
        promoteTitle: 'Divulgar el proyecto en la red APRS',
        promote: 'Puede enviar manualmente un Announcement APRS para divulgar el cliente. El mensaje puede revisarse antes del envío.',
        promoteButton: 'Divulgar PT2VHF APRS Client en APRS',
        eyebrow: 'Divulgación APRS',
        modalTitle: 'Enviar anuncio de PT2VHF APRS Client',
        modalDescription: 'Revise el mensaje. El anuncio se transmitirá una sola vez usando su indicativo actual como remitente.',
        messageLabel: 'Mensaje del Announcement',
        send: 'Confirmar y enviar',
        cancel: 'Cancelar',
        confirm: '¿Enviar este Announcement APRS ahora? Se usará su indicativo actual como remitente.',
        sent: 'Announcement de PT2VHF APRS Client enviado.',
        download: `PT2VHF APRS Client v${version} - Descarga: www.PT2VHF.com`,
      },
      fr: {
        title: 'À propos',
        subtitle: 'À propos du projet, de son auteur et des suggestions.',
        author: 'Créé par Alex, PT2VHF, radioamateur et créateur de PT2VHF APRS Client.',
        project: 'PT2VHF APRS Client est un client APRS moderne et multiplateforme pour la carte, les messages, les statistiques et l’analyse du réseau.',
        aprsTitle: 'Qu’est-ce que l’APRS ?',
        aprs: 'L’APRS (Automatic Packet Reporting System) est un système numérique de radioamateur permettant de partager en temps réel la position, des messages, de la télémétrie, des données météo et d’autres informations, par radio (RF) comme via le réseau APRS-IS.',
        contactTitle: 'Contact / Suggestions / Questions / Améliorations',
        contact: 'Les suggestions, questions, signalements de problèmes et idées d’amélioration sont les bienvenus.',
        contributorsTitle: 'Remerciements / Contributeurs',
        contributors: 'Un grand merci aux radioamateurs qui contribuent par leurs suggestions, tests, validations et ajustements à l’évolution continue de PT2VHF APRS Client.',
        promoteTitle: 'Promouvoir le projet sur le réseau APRS',
        promote: 'Vous pouvez envoyer manuellement une annonce APRS pour promouvoir le client. Le message peut être vérifié avant l’envoi.',
        promoteButton: 'Promouvoir PT2VHF APRS Client sur APRS',
        eyebrow: 'Promotion APRS',
        modalTitle: 'Envoyer une annonce PT2VHF APRS Client',
        modalDescription: 'Vérifiez le message. L’annonce sera transmise une seule fois avec votre indicatif actuel comme expéditeur.',
        messageLabel: 'Message de l’annonce',
        send: 'Confirmer et envoyer',
        cancel: 'Annuler',
        confirm: 'Envoyer cette annonce APRS maintenant ? Votre indicatif actuel sera utilisé comme expéditeur.',
        sent: 'Annonce PT2VHF APRS Client envoyée.',
        download: `PT2VHF APRS Client v${version} - Téléchargement: www.PT2VHF.com`,
      },
      'de-DE': {
        title: 'Über',
        subtitle: 'Über das Projekt, den Autor und Möglichkeiten, Vorschläge beizutragen.',
        author: 'Erstellt von Alex, PT2VHF, Funkamateur und Initiator des PT2VHF APRS Client.',
        project: 'PT2VHF APRS Client ist ein moderner plattformübergreifender APRS-Client für Karte, Nachrichten, Statistiken und Netzwerkanalyse.',
        aprsTitle: 'Was ist APRS?',
        aprs: 'APRS (Automatic Packet Reporting System) ist ein digitales Amateurfunksystem zum Echtzeit-Austausch von Positionen, Nachrichten, Telemetrie, Wetterdaten und weiteren Informationen über Funk (RF) und das APRS-IS-Netz.',
        contactTitle: 'Kontakt / Vorschläge / Fragen / Verbesserungen',
        contact: 'Vorschläge, Fragen, Fehlerberichte und Verbesserungsideen sind willkommen.',
        contributorsTitle: 'Danksagungen / Mitwirkende',
        contributors: 'Besonderer Dank gilt den Funkamateuren, die mit Vorschlägen, Tests, Validierungen und Anpassungen zur kontinuierlichen Weiterentwicklung des PT2VHF APRS Client beitragen.',
        promoteTitle: 'Projekt im APRS-Netz bekannt machen',
        promote: 'Sie können manuell eine APRS-Ankündigung senden, um den Client bekannt zu machen. Die Nachricht kann vor dem Senden geprüft werden.',
        promoteButton: 'PT2VHF APRS Client im APRS-Netz bekannt machen',
        eyebrow: 'APRS-Ankündigung',
        modalTitle: 'PT2VHF APRS Client-Ankündigung senden',
        modalDescription: 'Prüfen Sie die Nachricht. Die Ankündigung wird einmalig mit Ihrem aktuellen Rufzeichen als Absender gesendet.',
        messageLabel: 'Ankündigungsnachricht',
        send: 'Bestätigen und senden',
        cancel: 'Abbrechen',
        confirm: 'Diese APRS-Ankündigung jetzt senden? Ihr aktuelles Rufzeichen wird als Absender verwendet.',
        sent: 'PT2VHF APRS Client-Ankündigung gesendet.',
        download: `PT2VHF APRS Client v${version} - Download: www.PT2VHF.com`,
      },
      'it-IT': {
        title: 'Informazioni',
        subtitle: 'Informazioni sul progetto, sull’autore e su come contribuire con suggerimenti.',
        author: 'Creato da Alex, PT2VHF, radioamatore e ideatore di PT2VHF APRS Client.',
        project: 'PT2VHF APRS Client è un moderno client APRS multipiattaforma per mappe, messaggi, statistiche e analisi della rete.',
        aprsTitle: 'Che cos’è APRS?',
        aprs: 'APRS (Automatic Packet Reporting System) è un sistema digitale radioamatoriale usato per condividere in tempo reale posizione, messaggi, telemetria, dati meteorologici e altre informazioni, via radio (RF) e tramite la rete APRS-IS.',
        contactTitle: 'Contatti / Suggerimenti / Domande / Miglioramenti',
        contact: 'Suggerimenti, domande, segnalazioni di problemi e idee di miglioramento sono benvenuti.',
        contributorsTitle: 'Ringraziamenti / Collaboratori',
        contributors: 'Un ringraziamento speciale ai radioamatori che contribuiscono con suggerimenti, test, validazioni e modifiche che aiutano l’evoluzione continua di PT2VHF APRS Client.',
        promoteTitle: 'Promuovi il progetto sulla rete APRS',
        promote: 'Puoi inviare manualmente un Announcement APRS per promuovere il client. Il messaggio può essere verificato prima dell’invio.',
        promoteButton: 'Promuovi PT2VHF APRS Client su APRS',
        eyebrow: 'Promozione APRS',
        modalTitle: 'Invia annuncio PT2VHF APRS Client',
        modalDescription: 'Controlla il messaggio. L’annuncio verrà trasmesso una sola volta usando il tuo nominativo attuale come mittente.',
        messageLabel: 'Messaggio dell’annuncio',
        send: 'Conferma e invia',
        cancel: 'Annulla',
        confirm: 'Inviare ora questo Announcement APRS? Verrà usato il tuo nominativo attuale come mittente.',
        sent: 'Announcement di PT2VHF APRS Client inviato.',
        download: `PT2VHF APRS Client v${version} - Download: www.PT2VHF.com`,
      },
      'ja-JP': {
        title: 'このアプリについて',
        subtitle: 'プロジェクト、作者、および提案で貢献する方法について。',
        author: 'PT2VHF APRS Client は、アマチュア無線家 Alex（PT2VHF）が企画・開発しています。',
        project: 'PT2VHF APRS Client は、地図、メッセージ、統計、ネットワーク解析に対応した最新のクロスプラットフォーム APRS クライアントです。',
        aprsTitle: 'APRS とは？',
        aprs: 'APRS（Automatic Packet Reporting System）は、位置、メッセージ、テレメトリ、気象データなどを無線（RF）および APRS-IS ネットワークでリアルタイム共有するアマチュア無線のデジタルシステムです。',
        contactTitle: '連絡先 / 提案 / 質問 / 改善',
        contact: '提案、質問、不具合報告、改善案を歓迎します。',
        contributorsTitle: '謝辞 / 協力者',
        contributors: '提案、テスト、検証、調整を通じて PT2VHF APRS Client の継続的な改善に協力してくださるアマチュア無線家の皆様に感謝します。',
        promoteTitle: 'APRS ネットワークでプロジェクトを紹介',
        promote: 'クライアントを紹介する APRS Announcement を手動送信できます。送信前に内容を確認できます。',
        promoteButton: 'APRS で PT2VHF APRS Client を紹介',
        eyebrow: 'APRS 紹介',
        modalTitle: 'PT2VHF APRS Client のアナウンスを送信',
        modalDescription: '以下のメッセージを確認してください。現在のコールサインを送信元として一度だけ送信されます。',
        messageLabel: 'Announcement メッセージ',
        send: '確認して送信',
        cancel: 'キャンセル',
        confirm: 'この APRS Announcement を今すぐ送信しますか？現在のコールサインが送信元として使用されます。',
        sent: 'PT2VHF APRS Client の Announcement を送信しました。',
        download: `PT2VHF APRS Client v${version} - Download: www.PT2VHF.com`,
      },
      'pl-PL': {
        title: 'O programie',
        subtitle: 'Informacje o projekcie, autorze i sposobach przekazywania sugestii.',
        author: 'Utworzony przez Alexa, PT2VHF, krótkofalowca i pomysłodawcę PT2VHF APRS Client.',
        project: 'PT2VHF APRS Client to nowoczesny, wieloplatformowy klient APRS do map, wiadomości, statystyk i analizy sieci.',
        aprsTitle: 'Czym jest APRS?',
        aprs: 'APRS (Automatic Packet Reporting System) to cyfrowy system krótkofalarski do udostępniania w czasie rzeczywistym pozycji, wiadomości, telemetrii, danych pogodowych i innych informacji przez radio (RF) oraz sieć APRS-IS.',
        contactTitle: 'Kontakt / Sugestie / Pytania / Ulepszenia',
        contact: 'Sugestie, pytania, zgłoszenia błędów i pomysły ulepszeń są mile widziane.',
        contributorsTitle: 'Podziękowania / Współtwórcy',
        contributors: 'Szczególne podziękowania dla krótkofalowców, którzy poprzez sugestie, testy, walidację i poprawki wspierają ciągły rozwój PT2VHF APRS Client.',
        promoteTitle: 'Promuj projekt w sieci APRS',
        promote: 'Możesz ręcznie wysłać ogłoszenie APRS promujące klienta. Wiadomość można sprawdzić przed wysłaniem.',
        promoteButton: 'Promuj PT2VHF APRS Client w APRS',
        eyebrow: 'Promocja APRS',
        modalTitle: 'Wyślij ogłoszenie PT2VHF APRS Client',
        modalDescription: 'Sprawdź wiadomość. Ogłoszenie zostanie wysłane jeden raz z użyciem bieżącego znaku wywoławczego jako nadawcy.',
        messageLabel: 'Treść ogłoszenia',
        send: 'Potwierdź i wyślij',
        cancel: 'Anuluj',
        confirm: 'Wysłać teraz to ogłoszenie APRS? Bieżący znak wywoławczy zostanie użyty jako nadawca.',
        sent: 'Ogłoszenie PT2VHF APRS Client zostało wysłane.',
        download: `PT2VHF APRS Client v${version} - Pobierz: www.PT2VHF.com`,
      },
      'nl-NL': {
        title: 'Over',
        subtitle: 'Over het project, de auteur en hoe u met suggesties kunt bijdragen.',
        author: 'Gemaakt door Alex, PT2VHF, radioamateur en initiatiefnemer van PT2VHF APRS Client.',
        project: 'PT2VHF APRS Client is een moderne platformonafhankelijke APRS-client voor kaarten, berichten, statistieken en netwerkanalyse.',
        aprsTitle: 'Wat is APRS?',
        aprs: 'APRS (Automatic Packet Reporting System) is een digitaal radioamateursysteem om positie, berichten, telemetrie, weergegevens en andere informatie in realtime te delen via radio (RF) en het APRS-IS-netwerk.',
        contactTitle: 'Contact / Suggesties / Vragen / Verbeteringen',
        contact: 'Suggesties, vragen, probleemmeldingen en ideeën voor verbeteringen zijn welkom.',
        contributorsTitle: 'Dankwoord / Bijdragers',
        contributors: 'Speciale dank aan de radioamateurs die met suggesties, tests, validaties en aanpassingen bijdragen aan de voortdurende ontwikkeling van PT2VHF APRS Client.',
        promoteTitle: 'Promoot het project op het APRS-netwerk',
        promote: 'U kunt handmatig een APRS Announcement verzenden om de client te promoten. Het bericht kan voor verzending worden gecontroleerd.',
        promoteButton: 'Promoot PT2VHF APRS Client op APRS',
        eyebrow: 'APRS-promotie',
        modalTitle: 'PT2VHF APRS Client-aankondiging verzenden',
        modalDescription: 'Controleer het bericht. De aankondiging wordt één keer verzonden met uw huidige roepnaam als afzender.',
        messageLabel: 'Aankondigingsbericht',
        send: 'Bevestigen en verzenden',
        cancel: 'Annuleren',
        confirm: 'Deze APRS Announcement nu verzenden? Uw huidige roepnaam wordt als afzender gebruikt.',
        sent: 'PT2VHF APRS Client Announcement verzonden.',
        download: `PT2VHF APRS Client v${version} - Download: www.PT2VHF.com`,
      },
      'zh-CN': {
        title: '关于',
        subtitle: '关于项目、作者以及如何提供建议。',
        author: '由业余无线电爱好者 Alex（PT2VHF）创建并发起 PT2VHF APRS Client。',
        project: 'PT2VHF APRS Client 是一款现代跨平台 APRS 客户端，提供地图、消息、统计和网络分析功能。',
        aprsTitle: '什么是 APRS？',
        aprs: 'APRS（Automatic Packet Reporting System）是一种业余无线电数字系统，用于通过无线电（RF）和 APRS-IS 网络实时共享位置、消息、遥测、气象数据及其他信息。',
        contactTitle: '联系 / 建议 / 问题 / 改进',
        contact: '欢迎提供建议、问题、故障报告和改进想法。',
        contributorsTitle: '致谢 / 贡献者',
        contributors: '特别感谢通过建议、测试、验证和调整帮助 PT2VHF APRS Client 持续改进的业余无线电爱好者。',
        promoteTitle: '在 APRS 网络中推广项目',
        promote: '您可以手动发送 APRS Announcement 来推广客户端。发送前可以检查消息内容。',
        promoteButton: '在 APRS 中推广 PT2VHF APRS Client',
        eyebrow: 'APRS 推广',
        modalTitle: '发送 PT2VHF APRS Client 公告',
        modalDescription: '请检查下面的消息。公告将仅发送一次，并使用您当前的呼号作为发送方。',
        messageLabel: '公告消息',
        send: '确认并发送',
        cancel: '取消',
        confirm: '现在发送此 APRS Announcement 吗？将使用您当前的呼号作为发送方。',
        sent: 'PT2VHF APRS Client Announcement 已发送。',
        download: `PT2VHF APRS Client v${version} - 下载: www.PT2VHF.com`,
      },
      'th-TH': {
        title: 'เกี่ยวกับ',
        subtitle: 'เกี่ยวกับโครงการ ผู้พัฒนา และวิธีส่งข้อเสนอแนะ',
        author: 'PT2VHF APRS Client สร้างและริเริ่มโดย Alex (PT2VHF) นักวิทยุสมัครเล่น',
        project: 'PT2VHF APRS Client เป็นไคลเอนต์ APRS สมัยใหม่ที่ใช้ได้หลายแพลตฟอร์ม มีแผนที่ ข้อความ สถิติ และการวิเคราะห์เครือข่าย',
        aprsTitle: 'APRS คืออะไร?',
        aprs: 'APRS (Automatic Packet Reporting System) เป็นระบบดิจิทัลของวิทยุสมัครเล่นสำหรับแบ่งปันตำแหน่ง ข้อความ เทเลเมทรี ข้อมูลสภาพอากาศ และข้อมูลอื่น ๆ แบบเรียลไทม์ ผ่านวิทยุ (RF) และเครือข่าย APRS-IS',
        contactTitle: 'ติดต่อ / ข้อเสนอแนะ / ปัญหา / การปรับปรุง',
        contact: 'ยินดีรับข้อเสนอแนะ คำถาม การรายงานปัญหา และไอเดียการปรับปรุง',
        contributorsTitle: 'ขอบคุณ / ผู้ร่วมพัฒนา',
        contributors: 'ขอขอบคุณเป็นพิเศษนักวิทยุสมัครเล่นที่ช่วยให้ PT2VHF APRS Client พัฒนาอย่างต่อเนื่อง ด้วยข้อเสนอแนะ การทดสอบ การตรวจสอบ และการปรับแต่ง',
        promoteTitle: 'ประชาสัมพันธ์โครงการบนเครือข่าย APRS',
        promote: 'คุณสามารถส่ง APRS Announcement ด้วยตนเองเพื่อประชาสัมพันธ์ไคลเอนต์ ตรวจสอบข้อความได้ก่อนส่ง',
        promoteButton: 'ประชาสัมพันธ์ PT2VHF APRS Client บน APRS',
        eyebrow: 'ประชาสัมพันธ์ APRS',
        modalTitle: 'ส่งประกาศ PT2VHF APRS Client',
        modalDescription: 'ตรวจสอบข้อความด้านล่าง ประกาศจะถูกส่งหนึ่งครั้ง โดยใช้สัญญาณเรียกขานปัจจุบันของคุณเป็นผู้ส่ง',
        messageLabel: 'ข้อความประกาศ',
        send: 'ยืนยันและส่ง',
        cancel: 'ยกเลิก',
        confirm: 'ส่ง APRS Announcement นี้ตอนนี้หรือไม่? จะใช้สัญญาณเรียกขานปัจจุบันของคุณเป็นผู้ส่ง',
        sent: 'ส่ง PT2VHF APRS Client Announcement แล้ว',
        download: `PT2VHF APRS Client v${version} - Download: www.PT2VHF.com`,
      },
    };
    return copies[state.language] || copies['pt-BR'];
  }

  function promotionPacketPreview(text = '') {
    const source = normalizedCall(state.ownCallsign) || 'NOCALL';
    return `${source}>APZVHF,TCPIP*::BLNA     :${String(text || '').slice(0, 67)}`;
  }

  function updatePromotionPreview() {
    const input = $('#promotionMessageText');
    if (!input) return;
    const text = String(input.value || '').slice(0, 67);
    $('#promotionCharCount').textContent = `${text.length} / 67`;
    $('#promotionPacketPreview').textContent = promotionPacketPreview(text);
  }

  function renderAbout() {
    const copy = aboutCopy();
    if ($('#aboutTitle')) $('#aboutTitle').textContent = copy.title;
    if ($('#aboutSubtitle')) $('#aboutSubtitle').textContent = copy.subtitle;
    if ($('#aboutAuthorText')) $('#aboutAuthorText').textContent = copy.author;
    if ($('#aboutProjectText')) $('#aboutProjectText').textContent = copy.project;
    if ($('#aboutAprsTitle')) $('#aboutAprsTitle').textContent = copy.aprsTitle;
    if ($('#aboutAprsText')) $('#aboutAprsText').textContent = copy.aprs;
    if ($('#aboutContactTitle')) $('#aboutContactTitle').textContent = copy.contactTitle;
    if ($('#aboutContactText')) $('#aboutContactText').textContent = copy.contact;
    if ($('#aboutContributorsTitle')) $('#aboutContributorsTitle').textContent = copy.contributorsTitle;
    if ($('#aboutContributorsText')) $('#aboutContributorsText').textContent = copy.contributors;
    if ($('#aboutPromoteTitle')) $('#aboutPromoteTitle').textContent = copy.promoteTitle;
    if ($('#aboutPromoteText')) $('#aboutPromoteText').textContent = copy.promote;
    if ($('#aboutPromoteButton')) $('#aboutPromoteButton').textContent = copy.promoteButton;
    if ($('#promotionModal') && !$('#promotionModal').classList.contains('hidden')) {
      $('#promotionEyebrow').textContent = copy.eyebrow;
      $('#promotionModalTitle').textContent = copy.modalTitle;
      $('#promotionModalDescription').textContent = copy.modalDescription;
      $('#promotionMessageLabel').textContent = copy.messageLabel;
      $('#promotionSendButton').textContent = copy.send;
      $('#promotionCancelButton').textContent = copy.cancel;
      const input = $('#promotionMessageText');
      if (input && !input.dataset.userEdited) input.value = copy.download;
      updatePromotionPreview();
    }
  }

  function openPromotionModal() {
    const copy = aboutCopy();
    $('#promotionEyebrow').textContent = copy.eyebrow;
    $('#promotionModalTitle').textContent = copy.modalTitle;
    $('#promotionModalDescription').textContent = copy.modalDescription;
    $('#promotionMessageLabel').textContent = copy.messageLabel;
    $('#promotionSendButton').textContent = copy.send;
    $('#promotionCancelButton').textContent = copy.cancel;
    const input = $('#promotionMessageText');
    if (input) {
      input.dataset.userEdited = '';
      input.value = copy.download.slice(0, 67);
    }
    updatePromotionPreview();
    $('#promotionModal')?.classList.remove('hidden');
  }

  $('#aboutPromoteButton')?.addEventListener('click', openPromotionModal);
  $('#promotionCancelButton')?.addEventListener('click', () => $('#promotionModal')?.classList.add('hidden'));
  $('#promotionMessageText')?.addEventListener('input', event => {
    event.target.dataset.userEdited = '1';
    updatePromotionPreview();
  });
  $('#promotionSendButton')?.addEventListener('click', async () => {
    const copy = aboutCopy();
    const message = String($('#promotionMessageText')?.value || '').trim().slice(0, 67);
    if (!message) {
      toast(ui('Informe o texto do anúncio.', 'Enter the announcement text.'), 'error');
      return;
    }
    if (!window.confirm(copy.confirm)) return;
    const button = $('#promotionSendButton');
    if (button) button.disabled = true;
    try {
      await api('/api/messages/send', {
        method: 'POST',
        headers: {'Content-Type':'application/json'},
        body: JSON.stringify({ type:'announcement', bulletin_id:'A', message })
      });
      $('#promotionModal')?.classList.add('hidden');
      toast(copy.sent, 'ok');
      void loadMessages({ scrollToNewest:true });
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      if (button) button.disabled = false;
    }
  });

  function syncMapContextBar() {
    const visible = state.activeTab === 'map';
    $('#mapContextBar')?.classList.toggle('hidden', !visible);
    document.body.classList.toggle('map-context-visible', visible);
    const panel = $('.map-traffic-panel');
    const button = $('#mapHistoryToggle');
    if (panel) panel.classList.toggle('hidden', !visible || !state.mapHistoryOpen);
    if (button) {
      button.classList.toggle('active-filter', state.mapHistoryOpen);
      button.setAttribute('aria-expanded', state.mapHistoryOpen ? 'true' : 'false');
      button.textContent = ui('Histórico', 'History');
    }
  }

  function stationConfigurationComplete(cfg = state.currentConfig) {
    const callsign = String(cfg?.callsign || '').trim().toUpperCase();
    const hasValue = value => value !== null && value !== undefined && String(value).trim() !== '';
    const finiteValue = value => hasValue(value) && Number.isFinite(Number(value));
    return isValidAmateurCallsign(callsign)
      && finiteValue(cfg?.latitude)
      && finiteValue(cfg?.longitude)
      && finiteValue(cfg?.altitude);
  }

  function focusInitialConfigurationIfNeeded() {
    if (stationConfigurationComplete()) return false;
    activateTab('config');
    showConfigSection('aprs');
    setTimeout(() => {
      const field = $('#callsignInput');
      field?.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
      field?.focus?.();
    }, 80);
    return true;
  }

  function activateTab(tab) {
    state.activeTab = tab;
    document.body.classList.toggle('analysis-page-active', tab === 'analysis');
    $$('.tab[data-tab]').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
    $$('.tab-panel').forEach(p => p.classList.toggle('active', p.id === `tab-${tab}`));
    syncMapContextBar();
    if (tab === 'map') {
      setTimeout(() => state.map?.invalidateSize(), 30);
      void loadMapData();
      void pollTrafficEvents();
    }
    if (tab === 'messages') {
      $('.tab[data-tab="messages"]')?.classList.remove('has-unread');
      loadMessages({ scrollToNewest: true });
      void loadScheduledMessages();
    }
    if (tab === 'stations') loadStations({ scrollToNewest: true });
    if (tab === 'log') loadLog(true);
    if (tab === 'analysis') refreshTopologyAnalysis();
    if (tab === 'config') loadConfig();
    if (tab === 'about') renderAbout();
  }

  $('#mapHistoryToggle')?.addEventListener('click', () => {
    state.mapHistoryOpen = !state.mapHistoryOpen;
    localStorage.setItem('pt2vhf_map_history_open', state.mapHistoryOpen ? '1' : '0');
    syncMapContextBar();
    setTimeout(() => state.map?.invalidateSize(), 30);
  });

  function tabSetup() {
    // v1.15.0: o botão Ferramentas fica no menu, mas abre um painel em vez de trocar de aba.
    $$('.tab[data-tab]').forEach(btn => btn.addEventListener('click', () => {
      const tab = btn.dataset.tab;
      if (tab === state.activeTab) return;
      if (state.activeTab === 'config' && tab !== 'config') markConfigDirty();
      if (state.activeTab === 'config' && tab !== 'config' && state.configDirty) {
        state.pendingTab = tab;
        pendingConfigFeedback();
        $('#unsavedConfigModal')?.classList.remove('hidden');
        return;
      }
      activateTab(tab);
    }));
  }

  const MAP_PROVIDERS = {
    osm: {
      label: 'OpenStreetMap',
      url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
      options: { maxZoom: 19, attribution: '&copy; OpenStreetMap contributors' },
      filter: ''
    },
    topo: {
      label: 'OpenTopoMap',
      url: 'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png',
      options: { maxZoom: 17, attribution: 'Map data &copy; OpenStreetMap contributors | Map style &copy; OpenTopoMap (CC-BY-SA)' },
      filter: ''
    },
    light: {
      label: 'Claro',
      url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
      options: { maxZoom: 19, attribution: '&copy; OpenStreetMap contributors' },
      filter: 'grayscale(14%) saturate(72%) brightness(112%) contrast(92%)'
    },
    dark: {
      label: 'Escuro',
      url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
      options: { maxZoom: 19, attribution: '&copy; OpenStreetMap contributors' },
      filter: 'invert(92%) hue-rotate(180deg) saturate(75%) brightness(72%) contrast(94%)'
    },
    cyclosm: {
      label: 'CyclOSM',
      url: 'https://{s}.tile-cyclosm.openstreetmap.fr/cyclosm/{z}/{x}/{y}.png',
      options: { maxZoom: 20, subdomains: 'abc', attribution: '&copy; OpenStreetMap contributors | Map style &copy; CyclOSM' },
      filter: ''
    },
    humanitarian: {
      label: 'Humanitário / HOT',
      url: 'https://{s}.tile.openstreetmap.fr/hot/{z}/{x}/{y}.png',
      options: { maxZoom: 19, subdomains: 'abc', attribution: '&copy; OpenStreetMap contributors | Tiles courtesy of Humanitarian OpenStreetMap Team' },
      filter: ''
    },
    osmde: {
      label: 'OSM.DE',
      url: 'https://tile.openstreetmap.de/{z}/{x}/{y}.png',
      options: { maxZoom: 19, attribution: '&copy; OpenStreetMap contributors | OpenStreetMap Deutschland' },
      filter: ''
    },
    opnv: {
      label: 'ÖPNVKarte',
      url: 'https://tile.memomaps.de/tilegen/{z}/{x}/{y}.png',
      options: { maxZoom: 18, attribution: '&copy; OpenStreetMap contributors | ÖPNVKarte' },
      filter: ''
    },
    satellite: {
      label: 'Satélite',
      url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      options: { maxZoom: 19, attribution: 'Tiles &copy; Esri — Source: Esri, Maxar, Earthstar Geographics, and the GIS User Community' },
      filter: ''
    }
  };

  const MAP_TYPES = Object.freeze(Object.keys(MAP_PROVIDERS));

  function baseMapFilter(provider) {
    const visual = String(provider?.filter || '').trim();
    const brightness = `brightness(${Number(state.mapConfig.map_brightness || 100)}%)`;
    return visual ? `${visual} ${brightness}` : brightness;
  }

  // Erros de JavaScript e resumo do mapa vão para o diagnostics.log, para
  // comparar máquinas (ex.: WebView2 do Windows 10 x Windows 11).
  let clientEventsSent = 0;
  function reportClientEvent(kind, details = {}) {
    if (clientEventsSent >= 25) return;
    clientEventsSent += 1;
    try {
      fetch('/api/diagnostics/client-event', {
        method: 'POST',
        headers: {'Content-Type':'application/json'},
        body: JSON.stringify({ kind, details })
      }).catch(() => {});
    } catch (_) {}
  }
  window.addEventListener('error', event => {
    reportClientEvent('js_error', {
      message: String(event.message || ''), source: String(event.filename || ''),
      line: Number(event.lineno || 0), column: Number(event.colno || 0),
      stack: String(event.error?.stack || '').slice(0, 400),
    });
  });
  window.addEventListener('unhandledrejection', event => {
    const reason = event.reason;
    reportClientEvent('js_error', {
      message: 'unhandledrejection: ' + String(reason?.message || reason || ''),
      stack: String(reason?.stack || '').slice(0, 400),
    });
  });

  function reportMapRender() {
    let canvas2d = false;
    try { canvas2d = !!document.createElement('canvas').getContext('2d'); } catch (_) {}
    const interactionCanvas = state.map?.getPane('pt2vhfInteractionPane')?.querySelector('canvas');
    reportClientEvent('map_render', {
      user_agent: navigator.userAgent,
      origin: location.origin,
      device_pixel_ratio: Number(window.devicePixelRatio || 1),
      canvas_2d: canvas2d,
      interaction_canvas: interactionCanvas ? `${interactionCanvas.width}x${interactionCanvas.height}` : 'none',
      period_hours: Number(state.mapPeriodHours || 0),
      tracklog_enabled: !!state.tracklogEnabled,
      rf_links_enabled: !!state.rfLinksEnabled,
      mobile_links_enabled: !!state.mobileLinksEnabled,
      igate_links_enabled: !!state.igateLinksEnabled,
      packets_enabled: !!state.packetsEnabled,
      topology_edges_api: state.topologyEdges?.length ?? -1,
      topology_lines_drawn: state.topologyLines.size,
      track_lines_drawn: state.trackLines.size,
      count_tracklogs: state.mapLayerCounts.tracklogs ?? -1,
      count_rf: state.mapLayerCounts.rf ?? -1,
      count_mobile: state.mapLayerCounts.mobile ?? -1,
      count_igate: state.mapLayerCounts.igate ?? -1,
    });
  }

  function reportMapProviderFailure(type, detail = '') {
    try {
      fetch('/api/diagnostics/map-provider-error', {
        method: 'POST',
        headers: {'Content-Type':'application/json'},
        body: JSON.stringify({ provider: type, detail: String(detail || 'tile_error').slice(0, 240) })
      }).catch(() => {});
    } catch (_) {}
  }

  function applyBaseMap(type, { persist = false, notifyFallback = false } = {}) {
    if (!state.map) return;
    const selected = MAP_PROVIDERS[type] ? type : 'osm';
    const provider = MAP_PROVIDERS[selected];
    state.baseLayerType = selected;
    state.baseLayerErrorCount = 0;
    state.baseLayerErrorWindowStartedAt = Date.now();
    state.baseLayerFallbackBusy = false;

    if (state.baseLayer) state.map.removeLayer(state.baseLayer);
    const layer = L.tileLayer(provider.url, provider.options);
    state.baseLayer = layer;
    layer.on('tileerror', event => {
      if (state.baseLayer !== layer || selected === 'osm' || state.baseLayerFallbackBusy) return;
      const now = Date.now();
      if (now - state.baseLayerErrorWindowStartedAt > 8000) {
        state.baseLayerErrorWindowStartedAt = now;
        state.baseLayerErrorCount = 0;
      }
      state.baseLayerErrorCount += 1;
      if (state.baseLayerErrorCount < 3) return;
      state.baseLayerFallbackBusy = true;
      reportMapProviderFailure(selected, event?.tile?.src || 'tile_error');
      state.mapConfig.map_type = 'osm';
      try { localStorage.setItem('pt2vhf_map_type_quick', 'osm'); } catch (_) {}
      const quick = $('#mapTypeQuick');
      if (quick) quick.value = 'osm';
      const formType = $('#configForm')?.elements.namedItem('map_type');
      if (formType) formType.value = 'osm';
      toast(ui(
        `O mapa ${provider.label} não respondeu. O cliente voltou automaticamente para OpenStreetMap.`,
        `${provider.label} did not respond. The client automatically switched back to OpenStreetMap.`
      ), 'error');
      setTimeout(() => applyBaseMap('osm', { persist: true }), 0);
    });
    layer.addTo(state.map);
    layer.bringToBack();

    const tilePane = state.map.getPane('tilePane');
    if (tilePane) tilePane.style.filter = baseMapFilter(provider);

    state.mapConfig.map_type = selected;
    const quick = $('#mapTypeQuick');
    if (quick) quick.value = selected;
    const formType = $('#configForm')?.elements.namedItem('map_type');
    if (formType && formType.value !== selected) formType.value = selected;
    if (persist) {
      try { localStorage.setItem('pt2vhf_map_type_quick', selected); } catch (_) {}
    }
    if (notifyFallback && selected === 'osm') {
      toast(ui('Mapa alterado para OpenStreetMap.', 'Map switched to OpenStreetMap.'), 'ok');
    }
  }

  const FONT_FAMILIES = {
    system: 'Inter, system-ui, -apple-system, Segoe UI, Roboto, "PT2VHF Thai", sans-serif',
    segoe: '"Segoe UI", Arial, "PT2VHF Thai", sans-serif',
    arial: 'Arial, "PT2VHF Thai", sans-serif',
    verdana: 'Verdana, "PT2VHF Thai", sans-serif',
    tahoma: 'Tahoma, "PT2VHF Thai", sans-serif',
    consolas: 'Consolas, "Courier New", "PT2VHF Thai", monospace'
  };

  function applyAppearancePreferences(cfg = {}) {
    const root = document.documentElement;
    const theme = cfg.app_theme === 'light' ? 'light' : 'dark';
    root.dataset.theme = theme;
    const messagesFamily = FONT_FAMILIES[cfg.messages_font_family] || FONT_FAMILIES.system;
    const stationsFamily = FONT_FAMILIES[cfg.stations_font_family] || FONT_FAMILIES.system;
    const logsFamily = FONT_FAMILIES[cfg.logs_font_family] || FONT_FAMILIES.consolas;
    const statisticsSize = Math.min(20, Math.max(11, Number(cfg.statistics_font_size || 13)));
    const messagesSize = Math.min(20, Math.max(10, Number(cfg.messages_font_size || 12)));
    const stationsSize = Math.min(20, Math.max(10, Number(cfg.stations_font_size || 12)));
    const logsSize = Math.min(20, Math.max(10, Number(cfg.logs_font_size || 12)));
    const messagesLine = Math.min(2, Math.max(1, Number(cfg.messages_line_height || 1.35)));
    const stationsLine = Math.min(2, Math.max(1, Number(cfg.stations_line_height || 1.25)));
    const logsLine = Math.min(2, Math.max(1, Number(cfg.logs_line_height || 1.30)));

    root.style.setProperty('--messages-font-family', messagesFamily);
    root.style.setProperty('--messages-font-size', `${messagesSize}px`);
    root.style.setProperty('--messages-font-weight', cfg.messages_font_weight === 'bold' ? '700' : '400');
    root.style.setProperty('--messages-line-height', String(messagesLine));
    root.style.setProperty('--stations-font-family', stationsFamily);
    root.style.setProperty('--stations-font-size', `${stationsSize}px`);
    root.style.setProperty('--stations-font-weight', cfg.stations_font_weight === 'bold' ? '700' : '400');
    root.style.setProperty('--stations-line-height', String(stationsLine));
    root.style.setProperty('--logs-font-family', logsFamily);
    root.style.setProperty('--logs-font-size', `${logsSize}px`);
    root.style.setProperty('--logs-font-weight', cfg.logs_font_weight === 'bold' ? '700' : '400');
    root.style.setProperty('--logs-line-height', String(logsLine));
    root.style.setProperty('--statistics-font-size', `${statisticsSize}px`);
  }

  function normalizeMapZoomStep(value) {
    const requested = Number(value);
    const allowed = [0.05, 0.10, 0.25, 0.50, 1.00];
    return allowed.includes(requested) ? requested : 0.10;
  }

  function mapZoomOptions(value) {
    const step = normalizeMapZoomStep(value);
    return {
      step,
      wheelPxPerZoomLevel: Math.max(60, Math.min(600, Math.round(30 / step))),
      wheelDebounceTime: 20
    };
  }

  function applyMapZoomPreferences(value) {
    const options = mapZoomOptions(value);
    state.mapConfig.map_zoom_step = options.step;
    if (state.map) {
      state.map.options.zoomSnap = options.step;
      state.map.options.zoomDelta = options.step;
      state.map.options.wheelPxPerZoomLevel = options.wheelPxPerZoomLevel;
      state.map.options.wheelDebounceTime = options.wheelDebounceTime;
    }
    const input = $('#configForm')?.elements.namedItem('map_zoom_step');
    if (input && Number(input.value) !== options.step) input.value = options.step.toFixed(2);
    return options;
  }

  function applyMapPreferences(cfg = {}) {
    state.mapConfig = {
      map_type: localStorage.getItem('pt2vhf_map_type_quick') || cfg.map_type || state.mapConfig.map_type || 'osm',
      track_color: cfg.track_color || state.mapConfig.track_color || '#3ba6ff',
      track_width: Number(cfg.track_width || state.mapConfig.track_width || 2),
      topology_rf_color: cfg.topology_rf_color || state.mapConfig.topology_rf_color || '#ffff00',
      topology_rf_temporary_color: cfg.topology_rf_temporary_color || state.mapConfig.topology_rf_temporary_color || '#00d9ef',
      topology_rf_temporary_width: Number(cfg.topology_rf_temporary_width || state.mapConfig.topology_rf_temporary_width || 3),
      topology_rf_mobile_color: cfg.topology_rf_mobile_color || state.mapConfig.topology_rf_mobile_color || '#ff8c3b',
      topology_rf_mobile_width: Number(cfg.topology_rf_mobile_width || state.mapConfig.topology_rf_mobile_width || 3),
      topology_rf_mobile_ttl_hours: Number(cfg.topology_rf_mobile_ttl_hours ?? state.mapConfig.topology_rf_mobile_ttl_hours ?? 3),
      topology_igate_color: cfg.topology_igate_color || state.mapConfig.topology_igate_color || '#ffff00',
      topology_width: Number(cfg.topology_width || state.mapConfig.topology_width || 1),
      map_brightness: Number(cfg.map_brightness || state.mapConfig.map_brightness || 100),
      map_zoom_step: normalizeMapZoomStep(cfg.map_zoom_step ?? state.mapConfig.map_zoom_step ?? 0.10),
      weather_radar_opacity: Math.min(100, Math.max(10, Number(cfg.weather_radar_opacity || state.mapConfig.weather_radar_opacity || 55))),
      elevation_threshold: Math.max(0, Math.round(Number(cfg.elevation_threshold ?? state.mapConfig.elevation_threshold ?? 1000))),
      elevation_slider_max: Math.min(9000, Math.max(100, Math.round(Number(cfg.elevation_slider_max ?? state.mapConfig.elevation_slider_max ?? 3000)))),
      elevation_opacity: Math.min(100, Math.max(10, Math.round(Number(cfg.elevation_opacity ?? state.mapConfig.elevation_opacity ?? 55)))),
      elevation_color: /^#[0-9a-f]{6}$/i.test(String(cfg.elevation_color || '')) ? String(cfg.elevation_color).toLowerCase()
        : (state.mapConfig.elevation_color || '#e0ac3e')
    };
    state.mapConfig.elevation_threshold = Math.min(state.mapConfig.elevation_threshold, state.mapConfig.elevation_slider_max);
    applyMapZoomPreferences(state.mapConfig.map_zoom_step);

    if (state.map) {
      applyBaseMap(state.mapConfig.map_type);

      for (const line of state.trackLines.values()) {
        line.setStyle({
          color: state.mapConfig.track_color,
          weight: state.mapConfig.track_width,
          opacity: .78
        });
      }

      const quickType = $('#mapTypeQuick');
      if (quickType) quickType.value = state.mapConfig.map_type;
      if (state.weatherRadarLayer) {
        state.weatherRadarLayer.setOpacity(state.mapConfig.weather_radar_opacity / 100);
      }
      if (state.elevationLayer) redrawElevationTiles();
      syncElevationControls();
      const radarToggle = $('#weatherRadarToggle');
      if (radarToggle) radarToggle.checked = !!state.weatherRadarEnabled;
      const elevationToggle = $('#elevationToggle');
      if (elevationToggle) elevationToggle.checked = !!state.elevationEnabled;
      state.topologyEnabled = !!(state.rfLinksEnabled || state.mobileLinksEnabled || state.igateLinksEnabled);
      if (state.topologyEnabled) loadTopology();
      updateMapLegend();
    }
  }

  async function waitForLeaflet(timeoutMs = 10000) {
    const started = Date.now();
    while (typeof L === 'undefined' && Date.now() - started < timeoutMs) {
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    return typeof L !== 'undefined';
  }

  async function initMap() {
    if (!(await waitForLeaflet())) {
      $('#map').innerHTML = '<div style="padding:30px">O mapa não pôde ser carregado, mas as demais abas continuam disponíveis. Consulte o diagnostics.log.</div>';
      reportClientEvent('js_error', { message: 'Leaflet não carregou', user_agent: navigator.userAgent });
      return;
    }
    let saved = { latitude: -14.2350, longitude: -51.9253, zoom: 4 };
    let cfg = {};
    try {
      [saved, cfg] = await Promise.all([api('/api/map-state'), api('/api/config')]);
    } catch (_) {}
    const zoomOptions = mapZoomOptions(cfg.map_zoom_step ?? 0.10);
    state.map = L.map('map', {
      preferCanvas: true,
      zoomSnap: zoomOptions.step,
      zoomDelta: zoomOptions.step,
      wheelPxPerZoomLevel: zoomOptions.wheelPxPerZoomLevel,
      wheelDebounceTime: zoomOptions.wheelDebounceTime
    }).setView([saved.latitude, saved.longitude], Number(saved.zoom));
    window.map = state.map;
    window.pt2vhfMainMap = state.map;
    installPopupViewRestore(state.map);
    window.dispatchEvent(new CustomEvent('pt2vhf:main-map-ready', {detail:{map:state.map}}));

    const elevationPane = state.map.createPane('pt2vhfElevationPane');
    elevationPane.classList.add('pt2vhf-elevation-pane');
    elevationPane.style.zIndex = '230';
    elevationPane.style.pointerEvents = 'none';

    const weatherPane = state.map.createPane('pt2vhfWeatherPane');
    weatherPane.classList.add('pt2vhf-weather-pane');
    weatherPane.style.zIndex = '300';
    weatherPane.style.pointerEvents = 'none';

    const visualPane = state.map.createPane('pt2vhfVisualPane');
    visualPane.classList.add('pt2vhf-visual-pane');
    visualPane.style.zIndex = '450';
    visualPane.style.pointerEvents = 'none';

    const interactionPane = state.map.createPane('pt2vhfInteractionPane');
    interactionPane.classList.add('pt2vhf-interaction-pane');
    interactionPane.style.zIndex = '475';
    interactionPane.style.pointerEvents = 'auto';

    const markerPane = state.map.createPane('pt2vhfMarkerPane');
    markerPane.classList.add('pt2vhf-marker-pane');
    markerPane.style.zIndex = '650';
    markerPane.style.pointerEvents = 'auto';

    applyMapPreferences(cfg);
    addBrowserLocationControl(state.map);
    // Resumo do que foi desenhado, após as primeiras cargas de mapa e topologia.
    setTimeout(reportMapRender, 20000);
    addMapControls();
    addMapLegendControl(state.map);
    state.map.on('moveend', debounce(saveMapState, 400));
    state.map.on('dragstart', () => {
      if (state.trackFollowCallsign) clearTrackFollow();
    });
    state.map.on('zoomend', () => {
      if (!state.trackFollowCallsign) return;
      let centered = false;
      for (const [call, line] of state.trackLines) {
        if (normalizedCall(call) !== state.trackFollowCallsign) continue;
        centered = centerFollowedTrack(call, line._pt2vhfTrackRows || [], { force: true, animate: false });
        break;
      }
      if (!centered) centerFollowedTrack(state.trackFollowCallsign, [], { force: true, animate: false });
    });

    if (!window._pt2vhfMapViewportSyncBound) {
      window._pt2vhfMapViewportSyncBound = true;
      const syncViewport = debounce(() => {
        if (state.activeTab !== 'map' || !state.map) return;
        state.map.invalidateSize({ animate: false });
        void loadMapData();
      }, 120);
      window.addEventListener('resize', syncViewport);
      window.addEventListener('orientationchange', syncViewport);
    }

    requestAnimationFrame(() => state.map?.invalidateSize({ animate: false }));
    await loadMapData();
    if (state.elevationEnabled) setElevationEnabled(true, { persist: false });
    if (state.weatherRadarEnabled) void setWeatherRadarEnabled(true, { force: true, quiet: true });
  }

  function addBrowserLocationControl(map) {
    const LocationControl = L.Control.extend({
      options: { position: 'topleft' },
      onAdd() {
        const wrapper = L.DomUtil.create('div', 'leaflet-control leaflet-bar');
        const button = L.DomUtil.create('button', 'location-control', wrapper);
        button.type = 'button';
        button.title = 'Centralizar na minha localização';
        button.setAttribute('aria-label', 'Centralizar na minha localização');
        button.textContent = '◎';

        L.DomEvent.disableClickPropagation(wrapper);
        L.DomEvent.on(button, 'click', (event) => {
          L.DomEvent.stop(event);
          locateBrowser(button);
        });
        return wrapper;
      }
    });
    new LocationControl().addTo(map);
  }

  function weatherRadarStatus(text, isError = false) {
    const node = $('#weatherRadarStatus');
    if (!node) return;
    node.textContent = text || ui('Radar de chuva atual', 'Current rain radar');
    node.classList.toggle('error', !!isError);
  }

  function clearWeatherRadarRefreshTimer() {
    if (state.weatherRadarRefreshTimer) {
      clearInterval(state.weatherRadarRefreshTimer);
      state.weatherRadarRefreshTimer = null;
    }
  }

  function scheduleWeatherRadarRefresh() {
    clearWeatherRadarRefreshTimer();
    if (!state.weatherRadarEnabled) return;
    state.weatherRadarRefreshTimer = setInterval(() => {
      if (state.weatherRadarEnabled && state.map) void refreshWeatherRadar(false, true);
    }, WEATHER_RADAR_REFRESH_MS);
  }

  function removeWeatherRadarLayer() {
    if (state.weatherRadarLayer && state.map) {
      try { state.map.removeLayer(state.weatherRadarLayer); } catch (_) {}
    }
    state.weatherRadarLayer = null;
    state.weatherRadarFrameTime = 0;
  }

  async function refreshWeatherRadar(force = false, quiet = false) {
    if (!state.map || !state.weatherRadarEnabled || state.weatherRadarRefreshBusy) return false;
    const now = Date.now();
    if (!force && state.weatherRadarLayer && now - state.weatherRadarLastRefresh < WEATHER_RADAR_REFRESH_MS) return true;
    state.weatherRadarRefreshBusy = true;
    weatherRadarStatus(ui('Atualizando radar…', 'Updating radar…'));
    try {
      const response = await fetch(RAINVIEWER_MAPS_URL, { cache: 'no-store' });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();
      const frames = Array.isArray(data?.radar?.past) ? data.radar.past : [];
      const frame = frames.length ? frames[frames.length - 1] : null;
      const host = String(data?.host || '').replace(/\/+$/, '');
      const framePath = String(frame?.path || '');
      if (!host || !framePath) throw new Error(ui('nenhum quadro de radar disponível', 'no radar frame available'));

      const tileUrl = `${host}${framePath}/256/{z}/{x}/{y}/2/1_1.png`;
      const nextLayer = L.tileLayer(tileUrl, {
        pane: 'pt2vhfWeatherPane',
        opacity: state.mapConfig.weather_radar_opacity / 100,
        maxNativeZoom: 7,
        maxZoom: 19,
        tileSize: 256,
        updateWhenIdle: true,
        attribution: 'Weather radar © RainViewer'
      });
      nextLayer.addTo(state.map);
      if (state.weatherRadarLayer) {
        try { state.map.removeLayer(state.weatherRadarLayer); } catch (_) {}
      }
      state.weatherRadarLayer = nextLayer;
      state.weatherRadarFrameTime = Number(frame.time || 0);
      state.weatherRadarLastRefresh = Date.now();
      const frameLabel = state.weatherRadarFrameTime
        ? new Date(state.weatherRadarFrameTime * 1000).toLocaleString(currentLocale(), { hour:'2-digit', minute:'2-digit' })
        : '';
      weatherRadarStatus(frameLabel
        ? `${ui('Radar de chuva', 'Rain radar')} · ${frameLabel}`
        : ui('Radar de chuva atual', 'Current rain radar'));
      return true;
    } catch (err) {
      weatherRadarStatus(ui('Radar indisponível no momento', 'Radar temporarily unavailable'), true);
      if (!quiet) toast(`${ui('Radar de clima indisponível', 'Weather radar unavailable')}: ${err.message}`, 'error');
      return false;
    } finally {
      state.weatherRadarRefreshBusy = false;
    }
  }

  async function setWeatherRadarEnabled(enabled, options = {}) {
    state.weatherRadarEnabled = !!enabled;
    try { localStorage.setItem('pt2vhf_weather_radar_enabled', state.weatherRadarEnabled ? '1' : '0'); } catch (_) {}
    const toggle = $('#weatherRadarToggle');
    if (toggle) toggle.checked = state.weatherRadarEnabled;
    if (!state.weatherRadarEnabled) {
      clearWeatherRadarRefreshTimer();
      removeWeatherRadarLayer();
      weatherRadarStatus(ui('Radar de chuva desativado', 'Rain radar disabled'));
      return true;
    }
    const ok = await refreshWeatherRadar(!!options.force, !!options.quiet);
    scheduleWeatherRadarRefresh();
    return ok;
  }

  function simpleLayerStatus(selector, text, isError = false) {
    const node = $(selector);
    if (!node) return;
    node.textContent = text;
    node.classList.toggle('error', !!isError);
  }

  function elevationMetersText(value) {
    return `${Math.round(Number(value) || 0).toLocaleString(currentLocale())} m`;
  }

  function elevationStatusText() {
    return `${ui('Ativado', 'Enabled')} · ≥ ${elevationMetersText(state.mapConfig.elevation_threshold)}`;
  }

  function elevationGridFromTerrarium(canvas) {
    const raw = canvas?._pt2vhfElevationRaw;
    if (!raw) return null;
    if (canvas._pt2vhfElevationMeters?.length === 256 * 256) {
      return canvas._pt2vhfElevationMeters;
    }
    const grid = new Float32Array(256 * 256);
    for (let pixel = 0, offset = 0; pixel < grid.length; pixel += 1, offset += 4) {
      grid[pixel] = (raw[offset] * 256 + raw[offset + 1] + raw[offset + 2] / 256) - 32768;
    }
    canvas._pt2vhfElevationMeters = grid;
    return grid;
  }

  function elevationHillshadeFactor(grid, x, y) {
    const left = grid[y * 256 + Math.max(0, x - 1)];
    const right = grid[y * 256 + Math.min(255, x + 1)];
    const up = grid[Math.max(0, y - 1) * 256 + x];
    const down = grid[Math.min(255, y + 1) * 256 + x];
    const dzdx = (right - left) * 0.5;
    const dzdy = (down - up) * 0.5;

    // Normal aproximada da superfície e luz vindo de noroeste.
    // A escala suaviza diferenças abruptas do DEM e evita sombreado excessivo.
    const terrainScale = 120;
    let nx = -dzdx / terrainScale;
    let ny = -dzdy / terrainScale;
    let nz = 1;
    const normalLength = Math.hypot(nx, ny, nz) || 1;
    nx /= normalLength;
    ny /= normalLength;
    nz /= normalLength;

    const lx = -0.55;
    const ly = -0.55;
    const lz = Math.sqrt(1 - lx * lx - ly * ly);
    const illumination = nx * lx + ny * ly + nz * lz;
    return Math.max(0.55, Math.min(1.22, 0.70 + illumination * 0.45));
  }

  function renderElevationTile(canvas) {
    const grid = elevationGridFromTerrarium(canvas);
    if (!grid) return;
    const ctx = canvas.getContext('2d');
    const out = ctx.createImageData(256, 256);
    const dst = out.data;
    const threshold = Number(state.mapConfig.elevation_threshold) || 0;
    const alpha = Math.max(0, Math.min(255, Math.round((Number(state.mapConfig.elevation_opacity) || 55) / 100 * 255)));
    const hex = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(state.mapConfig.elevation_color || '#e0ac3e') || [0, 'e0', 'ac', '3e'];
    const rgb = [parseInt(hex[1], 16), parseInt(hex[2], 16), parseInt(hex[3], 16)];

    for (let y = 0; y < 256; y += 1) {
      for (let x = 0; x < 256; x += 1) {
        const pixel = y * 256 + x;
        const altitude = grid[pixel];
        if (altitude < threshold) continue;

        // v1.15.0: cor escolhida pelo usuário, mais escura nas partes mais altas.
        const rise = Math.max(0, Math.min(1, (altitude - threshold) / 2500));
        const shade = elevationHillshadeFactor(grid, x, y) * (1 - 0.3 * rise);
        const offset = pixel * 4;
        dst[offset] = Math.min(255, Math.round(rgb[0] * shade));
        dst[offset + 1] = Math.min(255, Math.round(rgb[1] * shade));
        dst[offset + 2] = Math.min(255, Math.round(rgb[2] * shade));
        dst[offset + 3] = alpha;
      }
    }
    ctx.putImageData(out, 0, 0);
  }

  function redrawElevationTiles() {
    if (state.elevationRedrawRaf) cancelAnimationFrame(state.elevationRedrawRaf);
    state.elevationRedrawRaf = requestAnimationFrame(() => {
      state.elevationRedrawRaf = null;
      if (!state.elevationLayer) return;
      for (const entry of Object.values(state.elevationLayer._tiles || {})) {
        const canvas = entry?.el;
        if (canvas?._pt2vhfElevationRaw) renderElevationTile(canvas);
      }
      simpleLayerStatus('#elevationStatus', elevationStatusText());
    });
  }

  function syncElevationControls() {
    const slider = $('#elevationThresholdSlider');
    const number = $('#elevationThresholdNumber');
    const value = $('#elevationThresholdValue');
    const maxLabel = $('#elevationScaleMax');
    const hidden = $('#elevationThresholdConfig');
    const maxSetting = $('#elevationSliderMax');
    const maxSettingValue = $('#elevationSliderMaxValue');
    const opacity = $('#elevationOpacity');
    const opacityValue = $('#elevationOpacityValue');
    const max = Math.min(9000, Math.max(100, Number(state.mapConfig.elevation_slider_max) || 3000));
    const threshold = Math.max(0, Math.min(max, Number(state.mapConfig.elevation_threshold) || 0));
    state.mapConfig.elevation_slider_max = Math.round(max);
    state.mapConfig.elevation_threshold = Math.round(threshold);
    if (slider) {
      slider.max = String(state.mapConfig.elevation_slider_max);
      slider.value = String(state.mapConfig.elevation_threshold);
    }
    if (number) number.value = String(state.mapConfig.elevation_slider_max);
    if (value) value.textContent = elevationMetersText(state.mapConfig.elevation_threshold);
    if (maxLabel) maxLabel.textContent = elevationMetersText(state.mapConfig.elevation_slider_max);
    if (hidden) hidden.value = String(state.mapConfig.elevation_threshold);
    if (maxSetting) maxSetting.value = String(state.mapConfig.elevation_slider_max);
    if (maxSettingValue) maxSettingValue.textContent = elevationMetersText(state.mapConfig.elevation_slider_max);
    if (opacity) opacity.value = String(state.mapConfig.elevation_opacity);
    if (opacityValue) opacityValue.textContent = `${state.mapConfig.elevation_opacity}%`;
    for (const id of ['#elevationColor', '#elevationColorMap']) {
      const el = $(id);
      if (el) el.value = state.mapConfig.elevation_color || '#e0ac3e';
    }
    const mapOpacity = $('#elevationOpacityMap');
    if (mapOpacity) mapOpacity.value = String(state.mapConfig.elevation_opacity);
  }

  function setElevationColor(value, options = {}) {
    if (!/^#[0-9a-f]{6}$/i.test(String(value || ''))) return;
    state.mapConfig.elevation_color = String(value).toLowerCase();
    syncElevationControls();
    redrawElevationTiles();
    if (options.markDirty) markConfigDirty();
  }

  function setElevationThreshold(value, options = {}) {
    const parsed = Number(value);
    if (!Number.isFinite(parsed)) return;
    state.mapConfig.elevation_threshold = Math.max(0, Math.min(state.mapConfig.elevation_slider_max, Math.round(parsed)));
    syncElevationControls();
    redrawElevationTiles();
    if (options.markDirty) markConfigDirty();
  }

  function setElevationSliderMax(value, options = {}) {
    const parsed = Number(value);
    if (!Number.isFinite(parsed)) return;
    state.mapConfig.elevation_slider_max = Math.min(9000, Math.max(100, Math.round(parsed)));
    if (state.mapConfig.elevation_threshold > state.mapConfig.elevation_slider_max) {
      state.mapConfig.elevation_threshold = state.mapConfig.elevation_slider_max;
    }
    syncElevationControls();
    redrawElevationTiles();
    if (options.markDirty) markConfigDirty();
  }

  function setElevationOpacity(value, options = {}) {
    const parsed = Number(value);
    if (!Number.isFinite(parsed)) return;
    state.mapConfig.elevation_opacity = Math.min(100, Math.max(10, Math.round(parsed)));
    syncElevationControls();
    redrawElevationTiles();
    if (options.markDirty) markConfigDirty();
  }

  function decodeElevationBlob(blob) {
    if (typeof createImageBitmap === 'function') return createImageBitmap(blob);
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(blob);
      const image = new Image();
      image.onload = () => {
        URL.revokeObjectURL(url);
        resolve(image);
      };
      image.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error(ui('tile DEM inválido', 'invalid DEM tile')));
      };
      image.src = url;
    });
  }

  function ensureElevationLayerClass() {
    if (state.elevationLayerClass) return state.elevationLayerClass;
    state.elevationLayerClass = L.GridLayer.extend({
      createTile(coords, done) {
        const canvas = L.DomUtil.create('canvas', 'leaflet-tile');
        canvas.width = 256;
        canvas.height = 256;
        canvas.setAttribute('aria-hidden', 'true');
        fetch(`/api/layers/elevation/tile/${coords.z}/${coords.x}/${coords.y}`, { cache: 'force-cache' })
          .then(response => {
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            return response.blob();
          })
          .then(blob => decodeElevationBlob(blob))
          .then(bitmap => {
            const ctx = canvas.getContext('2d', { willReadFrequently: true });
            ctx.clearRect(0, 0, 256, 256);
            ctx.drawImage(bitmap, 0, 0, 256, 256);
            if (bitmap?.close) bitmap.close();
            const src = ctx.getImageData(0, 0, 256, 256);
            canvas._pt2vhfElevationRaw = new Uint8ClampedArray(src.data);
            renderElevationTile(canvas);
            done(null, canvas);
          })
          .catch(err => {
            canvas._pt2vhfElevationError = String(err?.message || err);
            done(null, canvas);
          });
        return canvas;
      }
    });
    return state.elevationLayerClass;
  }

  function ensureElevationLayer() {
    if (!state.elevationLayer) {
      const ElevationGridLayer = ensureElevationLayerClass();
      state.elevationLayer = new ElevationGridLayer({
        pane: 'pt2vhfElevationPane',
        tileSize: 256,
        minZoom: 0,
        maxZoom: 19,
        maxNativeZoom: 15,
        attribution: 'Elevation &copy; Mapzen / AWS Open Data'
      });
    }
    return state.elevationLayer;
  }

  function initElevationControl() {
    if (state.elevationControl || !state.map) return;
    const box = L.DomUtil.create('div', 'elevation-threshold-control', state.map.getContainer());
    box.id = 'elevationThresholdControl';
    // v1.15.0: coluna fina, slider de corte de cima a baixo, opacidade e cor do sombreamento.
    box.innerHTML = `
      <div class="elevation-threshold-title">${ui('Corte', 'Cutoff')}</div>
      <div id="elevationThresholdValue" class="elevation-threshold-value">1.000 m</div>
      <div id="elevationScaleMax" class="elevation-scale-label">3.000 m</div>
      <input id="elevationThresholdSlider" class="elevation-vertical-range" type="range" min="0" max="3000" step="50" value="1000" aria-label="${ui('Altitude mínima exibida', 'Minimum displayed altitude')}">
      <div class="elevation-scale-label">0 m</div>
      <label class="elevation-mini" title="${ui('Opacidade do relevo', 'Relief opacity')}">${ui('Opac.', 'Opac.')}<input id="elevationOpacityMap" type="range" min="10" max="100" step="5" value="55"></label>
      <label class="elevation-mini" title="${ui('Cor do sombreamento', 'Shading color')}">${ui('Cor', 'Color')}<input id="elevationColorMap" type="color" value="#e0ac3e"></label>
      <div class="elevation-control-row">
        <input id="elevationThresholdNumber" class="elevation-threshold-number" type="number" min="100" max="9000" step="100" value="3000" aria-label="${ui('Limite máximo do slider em metros', 'Slider maximum in meters')}">
      </div>
      <div class="elevation-threshold-unit">${ui('máx. do slider (m)', 'slider max (m)')}</div>
    `;
    L.DomEvent.disableClickPropagation(box);
    L.DomEvent.disableScrollPropagation(box);
    box.querySelector('#elevationOpacityMap').addEventListener('input', e => setElevationOpacity(e.target.value, { markDirty: true }));
    box.querySelector('#elevationColorMap').addEventListener('input', e => setElevationColor(e.target.value, { markDirty: true }));
    const slider = box.querySelector('#elevationThresholdSlider');
    const number = box.querySelector('#elevationThresholdNumber');
    slider.addEventListener('input', () => setElevationThreshold(slider.value, { markDirty: true }));
    slider.addEventListener('change', () => setElevationThreshold(slider.value, { markDirty: true }));
    number.addEventListener('input', () => {
      if (number.value !== '') setElevationSliderMax(number.value, { markDirty: true });
    });
    number.addEventListener('change', () => setElevationSliderMax(number.value, { markDirty: true }));
    state.elevationControl = box;
    syncElevationControls();
  }

  function setElevationEnabled(enabled, options = {}) {
    state.elevationEnabled = !!enabled;
    try { localStorage.setItem('pt2vhf_elevation_enabled', state.elevationEnabled ? '1' : '0'); } catch (_) {}
    const toggle = $('#elevationToggle');
    if (toggle) toggle.checked = state.elevationEnabled;
    initElevationControl();
    $('#elevationThresholdControl')?.classList.toggle('active', state.elevationEnabled);
    if (!state.map) return;
    if (state.elevationEnabled) {
      const layer = ensureElevationLayer();
      if (!state.map.hasLayer(layer)) layer.addTo(state.map);
      simpleLayerStatus('#elevationStatus', elevationStatusText());
    } else {
      if (state.elevationLayer && state.map.hasLayer(state.elevationLayer)) state.map.removeLayer(state.elevationLayer);
      simpleLayerStatus('#elevationStatus', ui('Desativado', 'Disabled'));
    }
    if (options.markDirty) markConfigDirty();
  }

  function topologyPeriodValue(value) {
    const parsed = Number(value);
    return [0, 0.25, 0.5, 1, 6, 12, 24, 168].includes(parsed) ? parsed : 0;
  }

  function statisticsPeriodValue(value) {
    const parsed = Number(value);
    return [0, 1, 6, 24, 168].includes(parsed) ? parsed : 0;
  }

  function topologyPeriodLabel(hours = state.topologyHours) {
    const value = Number(hours);
    if (value === 0) return ui('Completo', 'Complete');
    if (value === 0.25) return '15 min';
    if (value === 0.5) return '30 min';
    if (value === 168) return ui('7 dias', '7 days');
    return `${value} h`;
  }

  const MAP_VIEW_STATE_STORAGE = {
    stationsEnabled: 'pt2vhf_map_item_stations',
    digisEnabled: 'pt2vhf_map_item_digis',
    igatesEnabled: 'pt2vhf_map_item_igates',
    objectsEnabled: 'pt2vhf_map_item_objects',
    tracklogEnabled: 'pt2vhf_map_item_tracklogs',
    rfLinksEnabled: 'pt2vhf_map_item_rf',
    mobileLinksEnabled: 'pt2vhf_map_item_mobile_rf',
    rfCoverageEnabled: 'pt2vhf_map_item_rf_coverage',
    igateLinksEnabled: 'pt2vhf_map_item_igate',
    packetsEnabled: 'pt2vhf_map_item_packets',
  };

  const MAP_DEVICE_CLASS_LABELS = {
    network: ['Equipamento de rede', 'Network appliance'],
    rig: ['Rádio / Rig', 'Rig'],
    software: ['Software desktop', 'Desktop software'],
    app: ['Aplicativo móvel', 'Mobile app'],
    dstar: ['D-Star', 'D-Star'],
    daemon: ['Software em segundo plano', 'Background software'],
    gadget: ['Gadget', 'Gadget'],
    wx: ['Estação meteorológica', 'Weather station'],
    satellite: ['Satélite', 'Satellite'],
    service: ['Serviço / Bot', 'Service / Bot'],
    ht: ['HT', 'HT'],
    tracker: ['Tracker', 'Tracker'],
    unknown: ['Outros / não identificados', 'Other / unidentified'],
  };

  function mapFilterSlug(value) {
    return String(value || 'unknown')
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'unknown';
  }

  function mapViewFilterEnabled(key) {
    return state.mapViewFilters[String(key || '')] !== false;
  }

  function persistMapViewFilters() {
    localStorage.setItem('pt2vhf_map_view_filters_v2', JSON.stringify(state.mapViewFilters));
  }

  function setMapViewFilter(key, enabled) {
    key = String(key || '');
    if (!key) return;
    if (enabled) delete state.mapViewFilters[key];
    else state.mapViewFilters[key] = false;
    persistMapViewFilters();
  }

  function setMapViewState(key, enabled) {
    if (!(key in MAP_VIEW_STATE_STORAGE)) return;
    state[key] = !!enabled;
    localStorage.setItem(MAP_VIEW_STATE_STORAGE[key], state[key] ? '1' : '0');
  }

  function repairMapVisibilityStateV186() {
    const repairKey = 'pt2vhf_map_visibility_repair_v186';
    if (localStorage.getItem(repairKey) === '1') return false;

    const keys = Object.keys(MAP_VIEW_STATE_STORAGE);
    const allDisabled = keys.every(key => state[key] === false);
    const explicitlyCleared = localStorage.getItem('pt2vhf_map_view_all_cleared') === '1';

    if (allDisabled && !explicitlyCleared) {
      for (const key of keys) setMapViewState(key, true);
      state.mapViewFilters = {};
      persistMapViewFilters();
      state.topologyEnabled = true;
    }

    localStorage.setItem(repairKey, '1');
    return allDisabled && !explicitlyCleared;
  }

  function mapDeviceClassLabel(value) {
    const key = String(value || 'unknown').toLowerCase();
    const labels = MAP_DEVICE_CLASS_LABELS[key] || MAP_DEVICE_CLASS_LABELS.unknown;
    return ui(labels[0], labels[1]);
  }

  function stationMapRole(station) {
    const role = String(station?.map_role || 'station').toLowerCase();
    return role === 'digi' || role === 'igate' ? role : 'station';
  }

  function stationMapFilterKeys(station) {
    const role = stationMapRole(station);
    const family = mapFilterSlug(
      station?.map_family_key
      || station?.map_family_label
      || station?.device_model
      || station?.device_class
      || 'unknown'
    );
    return [`${role}:family:${family}`];
  }

  function stationMatchesViewFilter(station) {
    const role = stationMapRole(station);
    if (role === 'station' && !state.stationsEnabled) return false;
    if (role === 'digi' && !state.digisEnabled) return false;
    if (role === 'igate' && !state.igatesEnabled) return false;
    return stationMapFilterKeys(station).every(mapViewFilterEnabled);
  }

  function objectMapFilterKeys(object) {
    const family = mapFilterSlug(
      object?.map_family_key
      || object?.map_family_label
      || object?.device_model
      || object?.device_class
      || 'unknown'
    );
    return [`object:family:${family}`];
  }

  function objectMatchesViewFilter(object) {
    return !!state.objectsEnabled && objectMapFilterKeys(object).every(mapViewFilterEnabled);
  }

  function mapViewSubtypeLabel(role, subtype) {
    const value = String(subtype || 'unknown').toLowerCase();
    if (value === 'hybrid') return role === 'digi' ? ui('Digi + iGate', 'Digi + iGate') : ui('iGate + Digi', 'iGate + Digi');
    if (value === 'lora') return 'LoRa APRS';
    if (value === 'conventional') return ui('APRS convencional', 'Conventional APRS');
    return ui('Não identificado', 'Unidentified');
  }

  function mapViewNodeHtml(node, depth = 0) {
    const children = Array.isArray(node.children) ? node.children : [];
    const expandable = children.length > 0;
    const expanded = expandable && state.mapViewExpanded.has(node.id);
    const stateAttr = node.stateKey ? ` data-map-state-key="${escapeHtml(node.stateKey)}"` : '';
    const filterAttr = node.filterKey ? ` data-map-filter-key="${escapeHtml(node.filterKey)}"` : '';
    const checked = node.stateKey ? !!state[node.stateKey] : mapViewFilterEnabled(node.filterKey);
    return `<div class="map-view-node" data-map-node-id="${escapeHtml(node.id)}" data-depth="${depth}">
      <div class="map-view-row">
        ${expandable
          ? `<button type="button" class="map-view-expand" data-map-tree-expand="${escapeHtml(node.id)}" aria-expanded="${expanded ? 'true' : 'false'}">${expanded ? '▾' : '▸'}</button>`
          : '<span class="map-view-expand-spacer"></span>'}
        <input type="checkbox" class="map-view-checkbox"${stateAttr}${filterAttr}${checked ? ' checked' : ''}>
        <span class="map-view-label">${escapeHtml(node.label)}</span>
        ${Number.isFinite(Number(node.count)) ? `<span class="map-view-count">${Number(node.count).toLocaleString(currentLocale())}</span>` : ''}
      </div>
      ${expandable ? `<div class="map-view-children${expanded ? '' : ' hidden'}">${children.map(child => mapViewNodeHtml(child, depth + 1)).join('')}</div>` : ''}
    </div>`;
  }

  function groupedMapNodes(rows, role) {
    const families = new Map();
    for (const station of rows) {
      const filterKey = stationMapFilterKeys(station)[0];
      const label = String(
        station.map_family_label
        || station.device_model
        || station.device_class
        || ui('Não identificado', 'Unidentified')
      ).trim();
      if (!families.has(filterKey)) families.set(filterKey, { label, count: 0 });
      families.get(filterKey).count += 1;
    }

    return [...families.entries()]
      .sort((a,b) => a[1].label.localeCompare(b[1].label, currentLocale()))
      .map(([filterKey, family]) => ({
        id: `node:${filterKey}`,
        label: family.label,
        filterKey,
        count: family.count,
      }));
  }

  function objectMapNodes(objects) {
    const families = new Map();
    for (const object of objects) {
      const filterKey = objectMapFilterKeys(object)[0];
      const label = String(
        object.map_family_label
        || object.device_model
        || object.device_class
        || ui('Não identificado', 'Unidentified')
      ).trim();
      if (!families.has(filterKey)) families.set(filterKey, { label, count: 0 });
      families.get(filterKey).count += 1;
    }

    return [...families.entries()]
      .sort((a,b) => a[1].label.localeCompare(b[1].label, currentLocale()))
      .map(([filterKey, family]) => ({
        id: `node:${filterKey}`,
        label: family.label,
        filterKey,
        count: family.count,
      }));
  }

  function sharedStationViewNodes(stations = []) {
    const stationRows = stations.filter(item => stationMapRole(item) === 'station');
    const digiRows = stations.filter(item => stationMapRole(item) === 'digi');
    const igateRows = stations.filter(item => stationMapRole(item) === 'igate');
    return [
      {
        id: 'root:stations',
        label: ui('Estações', 'Stations'),
        stateKey: 'stationsEnabled',
        count: stationRows.length,
        children: groupedMapNodes(stationRows, 'station'),
      },
      {
        id: 'root:digis',
        label: ui('Digipeaters', 'Digipeaters'),
        stateKey: 'digisEnabled',
        count: digiRows.length,
        children: groupedMapNodes(digiRows, 'digi'),
      },
      {
        id: 'root:igates',
        label: 'iGates',
        stateKey: 'igatesEnabled',
        count: igateRows.length,
        children: groupedMapNodes(igateRows, 'igate'),
      },
    ];
  }

  function renderAuxViewTrees(stations = state.stations) {
    const nodes = sharedStationViewNodes(Array.isArray(stations) ? stations : []);
    for (const selector of ['#stationViewTree', '#messageViewTree']) {
      const tree = $(selector);
      if (!tree) continue;
      tree.innerHTML = nodes.map(node => mapViewNodeHtml(node, 0)).join('');
    }
    syncMapViewTreeCheckboxes();
    updateSharedViewButtons();
  }

  // Quantos itens de cada camada seriam desenhados na visão geral, com os
  // mesmos filtros de loadTopology, independentemente da caixa estar marcada.
  // Um "0" distingue camada sem dados de camada desligada no menu Ver.
  function topologyEdgeShownOnOverview(edge) {
    if (!edge || edge.render_on_overview === false) return false;
    if (['rf_temp', 'rf_mobile'].includes(edge.kind) && (!edge.expires_at ||
        !Number.isFinite(Date.parse(edge.expires_at)) ||
        Date.parse(edge.expires_at) <= Date.now())) return false;
    const coords = [edge.source_lat, edge.source_lon, edge.target_lat, edge.target_lon];
    if (coords.some(v => v === null || v === undefined || v === '' || !Number.isFinite(Number(v)))) return false;
    if (Math.abs(Number(edge.source_lat)) < .01 && Math.abs(Number(edge.source_lon)) < .01) return false;
    if (Math.abs(Number(edge.target_lat)) < .01 && Math.abs(Number(edge.target_lon)) < .01) return false;
    const inferred = edge.kind !== 'igate' && !(edge.direct_rf_confirmed === true);
    return !(inferred && topologyEdgeDistanceKm(edge) > 250);
  }

  function countTopologyLayers(edges) {
    const counts = { rf: 0, mobile: 0, igate: 0 };
    for (const edge of edges || []) {
      if (!topologyEdgeShownOnOverview(edge)) continue;
      if (edge.kind === 'igate') counts.igate += 1;
      else if (edge.kind === 'rf_mobile') counts.mobile += 1;
      else counts.rf += 1;
    }
    return counts;
  }

  function updateMapViewLayerCounts() {
    const ids = { tracklogs: 'root:tracklogs', rf: 'root:rf', mobile: 'root:mobile-rf', igate: 'root:igate-links', coverage: 'root:rf-coverage' };
    for (const [key, id] of Object.entries(ids)) {
      const row = document.querySelector(`#mapViewTree [data-map-node-id="${id}"] > .map-view-row`);
      const value = state.mapLayerCounts[key];
      if (!row || !Number.isFinite(value)) continue;
      let span = row.querySelector(':scope > .map-view-count');
      if (!span) {
        span = document.createElement('span');
        span.className = 'map-view-count';
        row.appendChild(span);
      }
      span.textContent = Number(value).toLocaleString(currentLocale());
    }
  }

  function renderMapViewTree(stations = [], objects = []) {
    const rfSource = $('#rfRouteSource');
    const rfTarget = $('#rfRouteTarget');
    const rfApply = $('#rfRouteApply');
    const rfPossible = $('#rfPossibleRoutes');
    const rfClear = $('#rfRouteClear');
    const rfClose = $('#rfRoutePanelClose');

    if (rfSource && rfSource.dataset.bound !== '1') {
      rfSource.dataset.bound = '1';
      rfSource.addEventListener('focus', () => { void refreshRfRouteOrigins(rfSource.value); });
      rfSource.addEventListener('input', () => {
        rfSource.value = rfSource.value.toUpperCase();
        if (rfTarget) rfTarget.value = '';
        if (state.rfRouteOriginTimer) clearTimeout(state.rfRouteOriginTimer);
        state.rfRouteOriginTimer = setTimeout(() => {
          void refreshRfRouteOrigins(rfSource.value);
        }, 140);
      });
      rfSource.addEventListener('change', async () => {
        rfSource.value = normalizedCall(rfSource.value);
        if (rfTarget) rfTarget.value = '';
        locateRfCallsign(rfSource.value);
        await clearRfRouteAnalysis();
        await refreshRfRouteOrigins(rfSource.value);
        await refreshRfRouteCandidates('');
      });
      rfSource.addEventListener('keydown', event => {
        if (event.key !== 'Enter') return;
        event.preventDefault();
        rfSource.value = normalizedCall(rfSource.value);
        locateRfCallsign(rfSource.value);
        void refreshRfRouteCandidates('');
      });
    }

    if (rfTarget && rfTarget.dataset.bound !== '1') {
      rfTarget.dataset.bound = '1';
      rfTarget.addEventListener('input', () => {
        rfTarget.value = rfTarget.value.toUpperCase();
        if (state.rfRouteCandidateTimer) clearTimeout(state.rfRouteCandidateTimer);
        state.rfRouteCandidateTimer = setTimeout(() => {
          void refreshRfRouteCandidates(rfTarget.value);
        }, 180);
      });
      rfTarget.addEventListener('change', () => {
        rfTarget.value = normalizedCall(rfTarget.value);
        locateRfCallsign(rfTarget.value);
      });
      rfTarget.addEventListener('keydown', event => {
        if (event.key !== 'Enter') return;
        event.preventDefault();
        void applyRfRouteAnalysis();
      });
    }

    if (rfApply && rfApply.dataset.bound !== '1') {
      rfApply.dataset.bound = '1';
      rfApply.addEventListener('click', () => void applyRfRouteAnalysis());
    }
    if (rfPossible && rfPossible.dataset.bound !== '1') {
      rfPossible.dataset.bound = '1';
      rfPossible.addEventListener('click', () => void exploreRfPossibleRoutes());
    }
    if (rfClear && rfClear.dataset.bound !== '1') {
      rfClear.dataset.bound = '1';
      rfClear.addEventListener('click', async () => {
        if (rfSource) rfSource.value = '';
        if (rfTarget) rfTarget.value = '';
        const sourceList = $('#rfRouteSourceList');
        if (sourceList) sourceList.innerHTML = '';
        const list = $('#rfRouteTargetList');
        if (list) list.innerHTML = '';
        const status = $('#rfRouteCandidateStatus');
        if (status) status.textContent = '';
        await clearRfRouteAnalysis();
      });
    }
    if (rfClose && rfClose.dataset.bound !== '1') {
      rfClose.dataset.bound = '1';
      rfClose.addEventListener('click', () => void clearRfRouteAnalysis());
    }

    const tree = $('#mapViewTree');
    if (!tree) return;

    const nodes = [
      ...sharedStationViewNodes(stations),
      {
        id: 'root:objects',
        label: ui('Objetos APRS', 'APRS objects'),
        stateKey: 'objectsEnabled',
        count: objects.length,
        children: objectMapNodes(objects),
      },
      { id: 'root:tracklogs', label: 'Tracklogs', stateKey: 'tracklogEnabled', count: state.mapLayerCounts.tracklogs },
      { id: 'root:rf', label: ui('Enlaces RF fixos', 'Fixed RF links'), stateKey: 'rfLinksEnabled', count: state.mapLayerCounts.rf },
      { id: 'root:mobile-rf', label: ui('Enlaces móveis (último contato)', 'Mobile links (latest contact)'), stateKey: 'mobileLinksEnabled', count: state.mapLayerCounts.mobile },
      { id: 'root:rf-coverage', label: ui('Cobertura RF (mapa de calor)', 'RF coverage (heat map)'), stateKey: 'rfCoverageEnabled', count: state.mapLayerCounts.coverage },
      { id: 'root:igate-links', label: ui('Enlaces iGate / APRS-IS', 'iGate / APRS-IS links'), stateKey: 'igateLinksEnabled', count: state.mapLayerCounts.igate },
      { id: 'root:packets', label: ui('Pacotes em movimento', 'Packets in motion'), stateKey: 'packetsEnabled' },
    ];

    tree.innerHTML = nodes.map(node => mapViewNodeHtml(node, 0)).join('');
    renderAuxViewTrees(state.stationCatalog.length ? state.stationCatalog : stations);
    syncMapViewTreeCheckboxes();
  }

  function syncSingleViewTreeCheckboxes(tree, updateState = false) {
    if (!tree) return;
    const nodes = [...tree.querySelectorAll('.map-view-node')].reverse();
    for (const node of nodes) {
      const own = node.querySelector(':scope > .map-view-row > .map-view-checkbox');
      const children = [...node.querySelectorAll(':scope > .map-view-children > .map-view-node > .map-view-row > .map-view-checkbox')];
      if (!own || !children.length) continue;

      const all = children.every(input => input.checked && !input.indeterminate);
      const some = children.some(input => input.checked || input.indeterminate);
      own.checked = some;
      own.indeterminate = some && !all;

      if (updateState) {
        if (own.dataset.mapStateKey) setMapViewState(own.dataset.mapStateKey, some);
        if (own.dataset.mapFilterKey) setMapViewFilter(own.dataset.mapFilterKey, some);
      }
    }
  }

  function syncMapViewTreeCheckboxes() {
    for (const selector of ['#mapViewTree', '#stationViewTree', '#messageViewTree']) {
      syncSingleViewTreeCheckboxes($(selector), false);
    }
  }

  function sharedStationViewFullyEnabled() {
    if (!state.stationsEnabled || !state.digisEnabled || !state.igatesEnabled) return false;
    return !Object.entries(state.mapViewFilters).some(([key, enabled]) =>
      enabled === false && /^(station|digi|igate):/.test(String(key || ''))
    );
  }

  function updateSharedViewButtons() {
    const filtered = !sharedStationViewFullyEnabled();
    for (const selector of ['#stationViewButton', '#messageViewButton']) {
      const button = $(selector);
      if (!button) continue;
      button.classList.toggle('active-filter', filtered);
      button.textContent = filtered ? `${ui('Ver', 'View')} • ▾` : `${ui('Ver', 'View')} ▾`;
      button.title = filtered
        ? ui('Há filtros de estação ativos.', 'Station filters are active.')
        : ui('Todas as categorias de estação estão visíveis.', 'All station categories are visible.');
    }
  }

  function setAllSharedStationView(enabled, tree) {
    const value = !!enabled;
    for (const key of ['stationsEnabled', 'digisEnabled', 'igatesEnabled']) setMapViewState(key, value);

    if (value) {
      for (const key of Object.keys(state.mapViewFilters)) {
        if (/^(station|digi|igate):/.test(String(key || ''))) delete state.mapViewFilters[key];
      }
      persistMapViewFilters();
    } else {
      for (const input of tree?.querySelectorAll('.map-view-checkbox[data-map-filter-key]') || []) {
        const key = String(input.dataset.mapFilterKey || '');
        if (key) setMapViewFilter(key, false);
      }
    }

    syncMapViewTreeCheckboxes();
    renderAuxViewTrees(state.stationCatalog.length ? state.stationCatalog : state.stations);
    updateSharedViewButtons();
    void refreshMapFromViewTree();
  }

  async function refreshMapFromViewTree() {
    state.topologyEnabled = !!(state.rfLinksEnabled || state.mobileLinksEnabled || state.igateLinksEnabled);
    if (!state.packetsEnabled) clearTrafficReplayLayers();
    await loadMapData();
    if (!state.topologyEnabled) clearTopologyLines();
    await loadRfCoverage();
    if (state.stations.length) {
      renderAuxViewTrees(state.stationCatalog.length ? state.stationCatalog : state.stations);
      renderStations();
      renderMessages();
    }
    updateMapLegend();
  }

  function setAllMapView(enabled) {
    const value = !!enabled;
    localStorage.setItem('pt2vhf_map_view_all_cleared', value ? '0' : '1');
    for (const key of Object.keys(MAP_VIEW_STATE_STORAGE)) setMapViewState(key, value);

    const tree = $('#mapViewTree');
    if (value) {
      state.mapViewFilters = {};
    } else {
      const disabled = {};
      for (const input of tree?.querySelectorAll('.map-view-checkbox[data-map-filter-key]') || []) {
        const key = String(input.dataset.mapFilterKey || '');
        if (key) disabled[key] = false;
      }
      state.mapViewFilters = disabled;
    }
    persistMapViewFilters();

    for (const input of tree?.querySelectorAll('.map-view-checkbox') || []) {
      input.checked = value;
      input.indeterminate = false;
    }
    syncMapViewTreeCheckboxes();
    void refreshMapFromViewTree();
  }

  function bindFloatingMenu(buttonId, menuId, minWidth = 320) {
    const button = document.getElementById(buttonId);
    const menu = document.getElementById(menuId);
    if (!button || !menu || button.dataset.popupBound === '1') return;
    button.dataset.popupBound = '1';

    const positionMenu = () => {
      if (menu.classList.contains('hidden')) return;
      const rect = button.getBoundingClientRect();
      const margin = 6;
      const width = Math.max(minWidth, menu.offsetWidth || minWidth);
      const maxLeft = Math.max(margin, window.innerWidth - width - margin);
      const left = Math.min(Math.max(margin, rect.left), maxLeft);
      const maxTop = Math.max(margin, window.innerHeight - Math.min(menu.offsetHeight || 520, 620) - margin);
      const top = Math.min(rect.bottom + 5, maxTop);
      menu.style.left = `${Math.round(left)}px`;
      menu.style.top = `${Math.round(top)}px`;
    };

    const closeMenu = () => {
      menu.classList.add('hidden');
      button.setAttribute('aria-expanded', 'false');
    };

    button.addEventListener('click', event => {
      event.preventDefault();
      event.stopPropagation();
      const willOpen = menu.classList.contains('hidden');
      document.querySelectorAll('.map-items-menu:not(.hidden)').forEach(other => {
        if (other !== menu) other.classList.add('hidden');
      });
      document.querySelectorAll('[aria-haspopup="true"][aria-expanded="true"]').forEach(otherButton => {
        if (otherButton !== button) otherButton.setAttribute('aria-expanded', 'false');
      });
      if (willOpen) {
        menu.classList.remove('hidden');
        button.setAttribute('aria-expanded', 'true');
        requestAnimationFrame(positionMenu);
      } else closeMenu();
    });

    menu.addEventListener('click', event => event.stopPropagation());
    document.addEventListener('click', closeMenu);
    window.addEventListener('resize', positionMenu);
    window.addEventListener('scroll', positionMenu, true);
  }

  function bindSharedViewTree(treeId, selectAllId, clearAllId) {
    const tree = document.getElementById(treeId);
    if (!tree || tree.dataset.sharedBound === '1') return;
    tree.dataset.sharedBound = '1';

    tree.addEventListener('click', event => {
      const expand = event.target.closest('[data-map-tree-expand]');
      if (!expand) return;
      event.preventDefault();
      event.stopPropagation();
      const id = String(expand.dataset.mapTreeExpand || '');
      const node = expand.closest('.map-view-node');
      const children = node?.querySelector(':scope > .map-view-children');
      if (!children) return;
      const willExpand = children.classList.contains('hidden');
      children.classList.toggle('hidden', !willExpand);
      expand.textContent = willExpand ? '▾' : '▸';
      expand.setAttribute('aria-expanded', willExpand ? 'true' : 'false');
      if (willExpand) state.mapViewExpanded.add(id);
      else state.mapViewExpanded.delete(id);
      localStorage.setItem('pt2vhf_map_view_expanded', JSON.stringify([...state.mapViewExpanded]));
    });

    tree.addEventListener('change', event => {
      const input = event.target.closest('.map-view-checkbox');
      if (!input) return;
      const value = !!input.checked;
      const node = input.closest('.map-view-node');
      const apply = target => {
        if (target.dataset.mapStateKey) setMapViewState(target.dataset.mapStateKey, value);
        if (target.dataset.mapFilterKey) setMapViewFilter(target.dataset.mapFilterKey, value);
        target.checked = value;
        target.indeterminate = false;
      };
      apply(input);
      for (const descendant of node?.querySelectorAll(':scope > .map-view-children .map-view-checkbox') || []) apply(descendant);
      syncSingleViewTreeCheckboxes(tree, true);
      syncMapViewTreeCheckboxes();
      renderAuxViewTrees(state.stationCatalog.length ? state.stationCatalog : state.stations);
      void refreshMapFromViewTree();
    });

    document.getElementById(selectAllId)?.addEventListener('click', event => {
      event.preventDefault();
      event.stopPropagation();
      setAllSharedStationView(true, tree);
    });
    document.getElementById(clearAllId)?.addEventListener('click', event => {
      event.preventDefault();
      event.stopPropagation();
      setAllSharedStationView(false, tree);
    });
  }

  function setupSharedFilterMenus() {
    bindFloatingMenu('messageContentFilterButton', 'messageContentFilterMenu', 300);
    bindFloatingMenu('stationViewButton', 'stationViewMenu', 360);
    bindFloatingMenu('messageViewButton', 'messageViewMenu', 360);
    bindSharedViewTree('stationViewTree', 'stationViewSelectAllButton', 'stationViewClearAllButton');
    bindSharedViewTree('messageViewTree', 'messageViewSelectAllButton', 'messageViewClearAllButton');
  }

  function addMapControls() {
    const contextBar = $('#mapContextBar');
    if (contextBar && contextBar.dataset.resizeBound !== '1') {
      contextBar.dataset.resizeBound = '1';
      const syncContextHeight = () => {
        const height = Math.max(0, Math.ceil(contextBar.getBoundingClientRect().height || 0));
        document.documentElement.style.setProperty('--map-context-height', height + 'px');
        if (state.map) setTimeout(() => state.map.invalidateSize(), 0);
      };
      syncContextHeight();
      if (window.ResizeObserver) {
        const observer = new ResizeObserver(syncContextHeight);
        observer.observe(contextBar);
        contextBar._pt2vhfResizeObserver = observer;
      } else {
        window.addEventListener('resize', syncContextHeight);
      }
    }
    state.mapPeriodHours = topologyPeriodValue(state.mapPeriodHours);
    state.topologyHours = statisticsPeriodValue(state.topologyHours);
    const repairedVisibility = repairMapVisibilityStateV186();
    state.topologyEnabled = !!(state.rfLinksEnabled || state.mobileLinksEnabled || state.igateLinksEnabled);
    renderMapViewTree([], []);
    if (repairedVisibility) {
      console.warn('Visibilidade do mapa recuperada automaticamente após estado totalmente desabilitado.');
    }

    const period = $('#mapPeriodHours');
    if (period) period.value = String(state.mapPeriodHours);

    if (period && period.dataset.bound !== '1') {
      period.dataset.bound = '1';
      period.addEventListener('change', async () => {
        state.mapPeriodHours = topologyPeriodValue(period.value);
        state.replayWindowStart = null;
        state.replayWindowEnd = null;
        localStorage.setItem('pt2vhf_map_period_hours', String(state.mapPeriodHours));
        await loadMapData();
        if ($('#rfRouteSource')?.value.trim()) {
          await refreshRfRouteOrigins($('#rfRouteSource').value);
          await refreshRfRouteCandidates('', { preserveTarget: true });
          if (state.rfRouteAnalysis && $('#rfRouteTarget')?.value.trim()) await applyRfRouteAnalysis();
        }
        stopTrafficTimer();
        state.trafficPlaying = false;
        state.trafficOverview = null;
        if (state.trafficMode === 'history') {
          try { await loadTrafficHistory(true); } catch (_) {}
        }
        updateTrafficAnimationUi();
      });
    }

    const tree = $('#mapViewTree');
    if (tree && tree.dataset.bound !== '1') {
      tree.dataset.bound = '1';

      tree.addEventListener('click', event => {
        const expand = event.target.closest('[data-map-tree-expand]');
        if (!expand) return;
        event.preventDefault();
        event.stopPropagation();
        const id = String(expand.dataset.mapTreeExpand || '');
        const node = expand.closest('.map-view-node');
        const children = node?.querySelector(':scope > .map-view-children');
        if (!children) return;
        const willExpand = children.classList.contains('hidden');
        children.classList.toggle('hidden', !willExpand);
        expand.textContent = willExpand ? '▾' : '▸';
        expand.setAttribute('aria-expanded', willExpand ? 'true' : 'false');
        if (willExpand) state.mapViewExpanded.add(id);
        else state.mapViewExpanded.delete(id);
        localStorage.setItem('pt2vhf_map_view_expanded', JSON.stringify([...state.mapViewExpanded]));
      });

      tree.addEventListener('change', event => {
        const input = event.target.closest('.map-view-checkbox');
        if (!input) return;
        const value = !!input.checked;
        const node = input.closest('.map-view-node');

        const apply = target => {
          if (target.dataset.mapStateKey) setMapViewState(target.dataset.mapStateKey, value);
          if (target.dataset.mapFilterKey) setMapViewFilter(target.dataset.mapFilterKey, value);
          target.checked = value;
          target.indeterminate = false;
        };

        apply(input);
        for (const descendant of node?.querySelectorAll(':scope > .map-view-children .map-view-checkbox') || []) apply(descendant);

        // Recalcula os pais a partir dos filhos. Isso garante que marcar apenas
        // RDZSonDe, DMR, D-Star etc. mantenha "Objetos APRS" ativo em estado
        // intermediário, em vez de bloquear todos os objetos.
        syncSingleViewTreeCheckboxes(tree, true);
        syncMapViewTreeCheckboxes();
        void refreshMapFromViewTree();
      });
    }

    const selectAllButton = $('#mapViewSelectAllButton');
    if (selectAllButton && selectAllButton.dataset.bound !== '1') {
      selectAllButton.dataset.bound = '1';
      selectAllButton.addEventListener('click', event => {
        event.preventDefault();
        event.stopPropagation();
        setAllMapView(true);
      });
    }

    const clearAllButton = $('#mapViewClearAllButton');
    if (clearAllButton && clearAllButton.dataset.bound !== '1') {
      clearAllButton.dataset.bound = '1';
      clearAllButton.addEventListener('click', event => {
        event.preventDefault();
        event.stopPropagation();
        setAllMapView(false);
      });
    }

    const button = $('#mapItemsButton');
    const menu = $('#mapItemsMenu');
    if (button && menu && button.dataset.bound !== '1') {
      button.dataset.bound = '1';

      const positionMapItemsMenu = () => {
        if (menu.classList.contains('hidden')) return;
        const rect = button.getBoundingClientRect();
        const margin = 6;
        const width = Math.max(360, menu.offsetWidth || 360);
        const maxLeft = Math.max(margin, window.innerWidth - width - margin);
        const left = Math.min(Math.max(margin, rect.left), maxLeft);
        const maxTop = Math.max(margin, window.innerHeight - Math.min(menu.offsetHeight || 520, 620) - margin);
        const top = Math.min(rect.bottom + 5, maxTop);
        menu.style.left = `${Math.round(left)}px`;
        menu.style.top = `${Math.round(top)}px`;
      };

      const closeMapItemsMenu = () => {
        menu.classList.add('hidden');
        button.setAttribute('aria-expanded', 'false');
      };

      button.addEventListener('click', event => {
        event.preventDefault();
        event.stopPropagation();
        const willOpen = menu.classList.contains('hidden');
        if (willOpen) {
          menu.classList.remove('hidden');
          button.setAttribute('aria-expanded', 'true');
          requestAnimationFrame(positionMapItemsMenu);
        } else {
          closeMapItemsMenu();
        }
      });

      menu.addEventListener('click', event => event.stopPropagation());
      document.addEventListener('click', closeMapItemsMenu);
      window.addEventListener('resize', positionMapItemsMenu);
      window.addEventListener('scroll', positionMapItemsMenu, true);
    }

    const layersButton = $('#mapLayersButton');
    const layersMenu = $('#mapLayersMenu');
    const radarToggle = $('#weatherRadarToggle');
    const elevationToggle = $('#elevationToggle');
    if (layersButton && layersMenu && layersButton.dataset.bound !== '1') {
      layersButton.dataset.bound = '1';
      const positionLayersMenu = () => {
        if (layersMenu.classList.contains('hidden')) return;
        const rect = layersButton.getBoundingClientRect();
        const margin = 8;
        const width = Math.max(250, layersMenu.offsetWidth || 270);
        const maxLeft = Math.max(margin, window.innerWidth - width - margin);
        layersMenu.style.left = `${Math.round(Math.min(Math.max(margin, rect.left), maxLeft))}px`;
        layersMenu.style.top = `${Math.round(rect.bottom + 5)}px`;
      };
      const closeLayersMenu = () => {
        layersMenu.classList.add('hidden');
        layersButton.setAttribute('aria-expanded', 'false');
      };
      layersButton.addEventListener('click', event => {
        event.preventDefault();
        event.stopPropagation();
        const willOpen = layersMenu.classList.contains('hidden');
        if (willOpen) {
          layersMenu.classList.remove('hidden');
          layersButton.setAttribute('aria-expanded', 'true');
          requestAnimationFrame(positionLayersMenu);
        } else closeLayersMenu();
      });
      layersMenu.addEventListener('click', event => event.stopPropagation());
      document.addEventListener('click', closeLayersMenu);
      window.addEventListener('resize', positionLayersMenu);
      window.addEventListener('scroll', positionLayersMenu, true);
    }
    if (radarToggle) {
      radarToggle.checked = !!state.weatherRadarEnabled;
      if (radarToggle.dataset.bound !== '1') {
        radarToggle.dataset.bound = '1';
        radarToggle.addEventListener('change', () => { void setWeatherRadarEnabled(radarToggle.checked, { force: true }); });
      }
    }
    if (elevationToggle) {
      elevationToggle.checked = !!state.elevationEnabled;
      if (elevationToggle.dataset.bound !== '1') {
        elevationToggle.dataset.bound = '1';
        elevationToggle.addEventListener('change', () => setElevationEnabled(elevationToggle.checked));
      }
    }

    const mapType = $('#mapTypeQuick');
    if (mapType) {
      mapType.value = state.mapConfig.map_type;
      if (mapType.dataset.bound !== '1') {
        mapType.dataset.bound = '1';
        mapType.addEventListener('change', () => {
          const value = MAP_TYPES.includes(mapType.value) ? mapType.value : 'osm';
          state.mapConfig.map_type = value;
          applyBaseMap(value, { persist: true });
        });
      }
    }
  }

  function syncMapLegendCollapsed() {
    const root = state.mapLegendElement;
    if (!root) return;
    const body = root.querySelector('.map-legend-body');
    const button = root.querySelector('.map-legend-toggle');
    const collapsed = !!state.mapLegendCollapsed;
    body?.classList.toggle('hidden', collapsed);
    if (button) {
      button.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
      button.textContent = collapsed ? `${ui('Legenda', 'Legend')} ▸` : `${ui('Legenda', 'Legend')} ▾`;
      button.title = collapsed ? ui('Expandir legenda', 'Expand legend') : ui('Minimizar legenda', 'Minimize legend');
    }
  }

  function addMapLegendControl(map) {
    const LegendControl = L.Control.extend({
      options: { position: 'bottomleft' },
      onAdd() {
        const wrapper = L.DomUtil.create('div', 'leaflet-control map-line-legend');
        wrapper.innerHTML = `
          <button type="button" class="map-legend-toggle"></button>
          <div class="map-legend-body">
            <div class="map-legend-item" data-legend="track"><span class="legend-line"></span><span>${ui('Tracklog', 'Tracklog')}</span></div>
            <div class="map-legend-item" data-legend="rf"><span class="legend-line"></span><span>${ui('Enlace RF', 'RF link')}</span></div>
            <div class="map-legend-item" data-legend="rf-temp"><span class="legend-line"></span><span>${ui('RF temporário (3h)', 'Temporary RF (3h)')}</span></div>
            <div class="map-legend-item" data-legend="rf-mobile"><span class="legend-line"></span><span>${ui('RF móvel (último contato)', 'Mobile RF (latest contact)')}</span></div>
            <div class="map-legend-item" data-legend="igate"><span class="legend-line"></span><span>${ui('Via IGate/APRS-IS', 'Via IGate/APRS-IS')}</span></div>
            <div class="map-legend-item" data-legend="replay"><span class="legend-line"></span><span>${ui('Animação temporal', 'Timeline replay')}</span></div>
            <div class="map-legend-item" data-legend="packet"><span class="legend-packet"></span><span>${ui('Pacote em movimento', 'Moving packet')}</span></div>
            <div class="map-legend-item legend-heat-item" data-legend="rf-coverage"><span class="legend-heat"></span><span>${ui('Cobertura RF: baixa → muito alta', 'RF coverage: low → very high')}</span></div>
          </div>`;
        L.DomEvent.disableClickPropagation(wrapper);
        L.DomEvent.disableScrollPropagation(wrapper);
        wrapper.querySelector('.map-legend-toggle')?.addEventListener('click', () => {
          state.mapLegendCollapsed = !state.mapLegendCollapsed;
          try { localStorage.setItem('pt2vhf_map_legend_collapsed', state.mapLegendCollapsed ? '1' : '0'); } catch (_) {}
          syncMapLegendCollapsed();
        });
        state.mapLegendElement = wrapper;
        syncMapLegendCollapsed();
        setTimeout(updateMapLegend, 0);
        return wrapper;
      }
    });
    new LegendControl().addTo(map);
  }

  function updateMapLegend() {
    const root = state.mapLegendElement;
    if (!root) return;
    const track = root.querySelector('[data-legend="track"] .legend-line');
    const rf = root.querySelector('[data-legend="rf"] .legend-line');
    const rfTemp = root.querySelector('[data-legend="rf-temp"] .legend-line');
    const rfMobile = root.querySelector('[data-legend="rf-mobile"] .legend-line');
    const igate = root.querySelector('[data-legend="igate"] .legend-line');
    const replay = root.querySelector('[data-legend="replay"] .legend-line');
    if (track) {
      track.style.borderTopColor = state.mapConfig.track_color;
      track.style.borderTopWidth = `${Math.max(2, state.mapConfig.track_width)}px`;
    }
    if (rf) {
      rf.style.borderTopColor = state.mapConfig.topology_rf_color;
      rf.style.borderTopWidth = `${Math.max(2, state.mapConfig.topology_width)}px`;
    }
    if (rfTemp) {
      rfTemp.style.borderTopColor = state.mapConfig.topology_rf_temporary_color;
      rfTemp.style.borderTopWidth = `${Math.max(2, state.mapConfig.topology_rf_temporary_width)}px`;
      rfTemp.style.borderTopStyle = 'solid';
    }
    if (rfMobile) {
      rfMobile.style.borderTopColor = state.mapConfig.topology_rf_mobile_color;
      rfMobile.style.borderTopWidth = `${Math.max(2, state.mapConfig.topology_rf_mobile_width)}px`;
      rfMobile.style.borderTopStyle = 'dotted';
    }
    if (igate) {
      igate.style.borderTopColor = state.mapConfig.topology_igate_color;
      igate.style.borderTopWidth = `${Math.max(2, state.mapConfig.topology_width)}px`;
      igate.style.borderTopStyle = 'dashed';
    }
    if (replay) {
      replay.style.borderTopColor = '#ffd54a';
      replay.style.borderTopWidth = `${Math.max(2, state.mapConfig.topology_width + 1)}px`;
      replay.style.borderTopStyle = 'dashed';
    }
    root.querySelector('[data-legend="track"]')?.classList.toggle('legend-muted', !state.tracklogEnabled);
    root.querySelector('[data-legend="rf-coverage"]')?.classList.toggle('hidden', !state.rfCoverageEnabled);
    root.querySelector('[data-legend="rf"]')?.classList.toggle('legend-muted', !state.rfLinksEnabled);
    root.querySelector('[data-legend="rf-temp"]')?.classList.toggle('legend-muted', !state.rfLinksEnabled);
    root.querySelector('[data-legend="rf-mobile"]')?.classList.toggle('legend-muted', !state.mobileLinksEnabled);
    root.querySelector('[data-legend="igate"]')?.classList.toggle('legend-muted', !state.igateLinksEnabled);
    const packetAnimating = state.trafficPlaying || state.trafficReplayLayers.size > 0;
    root.querySelector('[data-legend="replay"]')?.classList.toggle('legend-muted', !state.timelineReplayActive);
    root.querySelector('[data-legend="packet"]')?.classList.toggle('legend-muted', !state.packetsEnabled || !packetAnimating);
  }

  function mapHoverDuration(milliseconds) {
    const ms = Math.max(0, Number(milliseconds) || 0);
    const totalSeconds = Math.round(ms / 1000);
    const days = Math.floor(totalSeconds / 86400);
    const hours = Math.floor((totalSeconds % 86400) / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;
    const parts = [];
    if (days) parts.push(`${days} d`);
    if (hours) parts.push(`${hours} h`);
    if (minutes) parts.push(`${minutes} min`);
    if (!parts.length || (parts.length < 2 && seconds)) parts.push(`${seconds} s`);
    return parts.slice(0, 2).join(' ');
  }

  function mapHoverAge(value) {
    const ms = stationLastHeardMs({ last_heard: value });
    if (!Number.isFinite(ms)) return '—';
    return mapHoverDuration(Math.max(0, Date.now() - ms));
  }

  function showMapHoverInfo(type, title, rows) {
    const panel = $('#mapHoverInfoPanel');
    const typeNode = $('#mapHoverInfoType');
    const titleNode = $('#mapHoverInfoTitle');
    const body = $('#mapHoverInfoBody');
    if (!panel || !typeNode || !titleNode || !body) return;
    typeNode.textContent = type || ui('Detalhes do mapa', 'Map details');
    titleNode.textContent = title || '—';
    body.innerHTML = (rows || [])
      .filter(row => row && row[1] !== null && row[1] !== undefined && String(row[1]).trim() !== '')
      .map(([label, value]) => `<strong>${escapeHtml(label)}</strong><span>${escapeHtml(value)}</span>`)
      .join('');
    panel.classList.remove('hidden');
  }

  function hideMapHoverInfo() {
    $('#mapHoverInfoPanel')?.classList.add('hidden');
  }

  function parseTrackPath(row) {
    try {
      const parsed = JSON.parse(String(row?.path || '[]'));
      return Array.isArray(parsed) ? parsed.map(value => String(value || '').trim()).filter(Boolean) : [];
    } catch (_) {
      return String(row?.path || '').split(',').map(value => value.trim()).filter(Boolean);
    }
  }

  function trackPathNode(token) {
    return String(token || '').replace(/\*+$/, '').trim().toUpperCase();
  }

  function isGenericAprsPathNode(token) {
    const value = trackPathNode(token);
    return !value
      || /^QA[A-Z]$/i.test(value)
      || /^(WIDE|TRACE)\d+-\d+$/i.test(value)
      || /^(TCPIP|TCPXX|NOGATE|RFONLY)$/i.test(value);
  }

  function trackHoverSummary(callsign, rows) {
    const ordered = [...(rows || [])]
      .filter(row => Number.isFinite(Number(row?.latitude)) && Number.isFinite(Number(row?.longitude)))
      .sort((a, b) => (stationLastHeardMs({ last_heard: a.timestamp }) || 0) - (stationLastHeardMs({ last_heard: b.timestamp }) || 0));
    if (!ordered.length) return null;

    let distanceKm = 0;
    let previous = null;
    for (const row of ordered) {
      if (previous) {
        const legDistance = mapDistanceKm(previous, row);
        const prevMs = stationLastHeardMs({ last_heard: previous.timestamp });
        const nowMs = stationLastHeardMs({ last_heard: row.timestamp });
        const elapsedHours = Number.isFinite(prevMs) && Number.isFinite(nowMs)
          ? Math.max((nowMs - prevMs) / 3600000, 1 / 3600)
          : 0;
        const impliedSpeed = elapsedHours > 0 ? legDistance / elapsedHours : 0;
        const split = legDistance >= 250 || (legDistance >= 75 && elapsedHours > 0 && impliedSpeed > 1200);
        if (!split) distanceKm += legDistance;
      }
      previous = row;
    }

    const first = ordered[0];
    const last = ordered[ordered.length - 1];
    const firstMs = stationLastHeardMs({ last_heard: first.timestamp });
    const lastMs = stationLastHeardMs({ last_heard: last.timestamp });
    const durationMs = Number.isFinite(firstMs) && Number.isFinite(lastMs) ? Math.max(0, lastMs - firstMs) : 0;
    const averageSpeed = durationMs > 0 ? distanceKm / (durationMs / 3600000) : null;
    const speedValues = ordered.map(row => Number(row.speed)).filter(Number.isFinite);
    const maxSpeed = speedValues.length ? Math.max(...speedValues) : null;
    const rssiValues = ordered.map(row => Number(row.rssi)).filter(Number.isFinite);
    const snrValues = ordered.map(row => Number(row.snr)).filter(Number.isFinite);

    const paths = new Set();
    const digipeaters = new Set();
    const igates = new Set();
    const receptionKinds = new Set();

    for (const row of ordered) {
      const tokens = parseTrackPath(row);
      if (!tokens.length) continue;
      paths.add(tokens.join(','));
      const qIndex = tokens.findIndex(token => /^qA[A-Za-z]$/.test(String(token || '')));
      if (qIndex >= 0 && qIndex + 1 < tokens.length) {
        const igate = trackPathNode(tokens[qIndex + 1]);
        if (igate) igates.add(igate);
      }
      const qToken = qIndex >= 0 ? String(tokens[qIndex]) : '';
      if (qToken === 'qAR' || qToken === 'qAO') receptionKinds.add('RF');
      else if (qToken === 'qAr') receptionKinds.add('Internet/APRS-IS');

      const beforeQ = qIndex >= 0 ? tokens.slice(0, qIndex) : tokens;
      for (const token of beforeQ) {
        const node = trackPathNode(token);
        if (isGenericAprsPathNode(node) || node === normalizedCall(callsign)) continue;
        if (/^[A-Z0-9]{1,6}(?:-\d{1,2})?$/.test(node)) digipeaters.add(node);
      }
    }

    const summarizeSet = (items, limit = 7) => {
      const values = [...items];
      if (!values.length) return '';
      return values.length <= limit ? values.join(', ') : `${values.slice(0, limit).join(', ')} +${values.length - limit}`;
    };
    const firstCoord = `${Number(first.latitude).toFixed(5)}, ${Number(first.longitude).toFixed(5)}`;
    const lastCoord = `${Number(last.latitude).toFixed(5)}, ${Number(last.longitude).toFixed(5)}`;
    const pathsText = summarizeSet(paths, 3);

    return {
      title: normalizedCall(callsign),
      rows: [
        [ui('Início', 'Start'), fmtDate(first.timestamp)],
        [ui('Fim', 'End'), fmtDate(last.timestamp)],
        [ui('Duração', 'Duration'), mapHoverDuration(durationMs)],
        [ui('Distância', 'Distance'), fmtDistKm(distanceKm, distanceKm >= 100 ? 1 : 2)],
        [ui('Velocidade média', 'Average speed'), Number.isFinite(averageSpeed) ? fmtSpeedKmh(averageSpeed, 1) : '—'],
        [ui('Velocidade máxima', 'Maximum speed'), Number.isFinite(maxSpeed) ? fmtSpeedKmh(maxSpeed, 1) : '—'],
        [ui('Posições', 'Positions'), String(ordered.length)],
        [ui('Primeira posição', 'First position'), firstCoord],
        [ui('Última posição', 'Last position'), lastCoord],
        [ui('Última posição há', 'Last position ago'), mapHoverAge(last.timestamp)],
        [ui('Digipeaters observados', 'Observed digipeaters'), summarizeSet(digipeaters)],
        [ui('iGates observados', 'Observed iGates'), summarizeSet(igates)],
        [ui('Recepção identificada', 'Identified reception'), summarizeSet(receptionKinds)],
        [ui('Caminhos APRS', 'APRS paths'), pathsText],
        ['RSSI', rssiValues.length ? `${Math.min(...rssiValues).toFixed(0)} a ${Math.max(...rssiValues).toFixed(0)} dBm` : ''],
        ['SNR', snrValues.length ? `${Math.min(...snrValues).toFixed(1)} a ${Math.max(...snrValues).toFixed(1)} dB` : ''],
        [ui('Período do mapa', 'Map period'), state.mapPeriodHours === 0 ? ui('Completo', 'Complete') : topologyPeriodLabel(state.mapPeriodHours)],
      ],
    };
  }

  function rfRoutePairKey(a, b) {
    return [normalizedCall(a), normalizedCall(b)].sort().join('|');
  }

  function formatRfDistanceKm(value) {
    const km = Number(value);
    if (!Number.isFinite(km)) return '—';
    if (imperialUnits()) return km * KM_TO_MI < 0.1 ? fmtNum(km * 1000 * M_TO_FT, 0, ' ft') : fmtDistKm(km, km >= 100 ? 1 : 2);
    if (km < 1) return String(Math.max(1, Math.round(km * 1000))) + ' m';
    return km.toFixed(km >= 100 ? 1 : 2) + ' km';
  }

  function topologyEdgeDistanceKm(edge) {
    const a = [Number(edge && edge.source_lat), Number(edge && edge.source_lon)];
    const b = [Number(edge && edge.target_lat), Number(edge && edge.target_lon)];
    if (!a.every(Number.isFinite) || !b.every(Number.isFinite)) return null;
    if (state.map && state.map.distance) return state.map.distance(a, b) / 1000;
    const rad = value => value * Math.PI / 180;
    const dLat = rad(b[0] - a[0]);
    const dLon = rad(b[1] - a[1]);
    const lat1 = rad(a[0]);
    const lat2 = rad(b[0]);
    const x = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
    return 6371.0088 * 2 * Math.atan2(Math.sqrt(x), Math.sqrt(Math.max(0, 1 - x)));
  }

  function rfRouteAllowedPairs() {
    const allowed = new Set();
    const analysis = state.rfRouteAnalysis || {};
    for (const edge of analysis.eligible_edges || []) {
      allowed.add(rfRoutePairKey(edge.source, edge.target));
    }
    for (const route of analysis.routes || []) {
      for (const edge of route.edges || []) allowed.add(rfRoutePairKey(edge.source, edge.target));
    }
    return allowed;
  }

  function clearRfRouteNodeMarkers() {
    for (const marker of state.rfRouteNodeMarkers.values()) {
      if (state.map) state.map.removeLayer(marker);
    }
    state.rfRouteNodeMarkers.clear();
  }

  function rfRouteNodeCoordinates() {
    const nodes = new Map();
    const analysis = state.rfRouteAnalysis || {};
    const collectEdge = edge => {
      const source = normalizedCall(edge?.source);
      const target = normalizedCall(edge?.target);
      const sourcePoint = [Number(edge?.source_lat), Number(edge?.source_lon)];
      const targetPoint = [Number(edge?.target_lat), Number(edge?.target_lon)];
      if (source && sourcePoint.every(Number.isFinite)) nodes.set(source, sourcePoint);
      if (target && targetPoint.every(Number.isFinite)) nodes.set(target, targetPoint);
    };
    for (const edge of analysis.eligible_edges || []) collectEdge(edge);
    for (const route of analysis.routes || []) {
      for (const edge of route.edges || []) collectEdge(edge);
      for (const callValue of route.nodes || []) {
        const call = normalizedCall(callValue);
        if (!call || nodes.has(call)) continue;
        const normal = state.markers.get(call);
        const point = normal?.getLatLng?.();
        if (point && Number.isFinite(Number(point.lat)) && Number.isFinite(Number(point.lng))) {
          nodes.set(call, [Number(point.lat), Number(point.lng)]);
        }
      }
    }
    return nodes;
  }

  function renderRfRouteNodeMarkers() {
    clearRfRouteNodeMarkers();
    if (!state.map || !state.rfRouteAnalysis) return;
    const nodes = rfRouteNodeCoordinates();
    for (const [call, point] of nodes) {
      if (!call || !point.every(Number.isFinite)) continue;
      const normal = state.markers.get(call);
      const hasNormalMarker = !!(normal && state.map.hasLayer(normal));

      const marker = L.marker(point, {
        icon: L.divIcon({
          className: 'rf-route-node-temp-wrap',
          html: '<div class="rf-route-node-temp' + (hasNormalMarker ? ' has-normal' : '') + '">' +
            '<span class="rf-route-node-dot"></span><strong>' + escapeHtml(call) + '</strong></div>',
          iconSize: [118, 30],
          iconAnchor: hasNormalMarker ? [-12, 15] : [10, 15],
        }),
        title: call,
        pane: 'pt2vhfMarkerPane',
        interactive: true,
        zIndexOffset: 2200
      }).addTo(state.map);
      marker.bindTooltip(call, { direction: 'top', permanent: false });
      state.rfRouteNodeMarkers.set(call, marker);
    }
  }

  function routePanelHtml(route, index, directDistanceKm) {
    const edgeRows = (route.edges || []).map(edge => {
      const reconstruction = edge.reconstructed
        ? ' · ' + ui('reconstruído de', 'reconstructed from') + ' ' + escapeHtml(edge.reconstructed_from || '')
        : '';
      return '<div class="rf-route-edge-row' + (edge.reconstructed ? ' reconstructed' : '') + '"><span>' +
        escapeHtml(edge.source) + ' → ' + escapeHtml(edge.target) + '</span>' +
        '<strong>' + escapeHtml(formatRfDistanceKm(edge.distance_km)) + '</strong>' +
        '<small>' + Number(edge.packet_count || 0).toLocaleString(currentLocale()) + ' obs. · ' +
        escapeHtml(edge.evidence_label || edge.classification_source || ui('RF observado', 'Observed RF')) +
        reconstruction + ' · ' + escapeHtml(fmtDate(edge.last_seen)) + '</small></div>';
    }).join('');

    const evidenceParts = [];
    if (Number(route.direct_edges || 0)) {
      evidenceParts.push(Number(route.direct_edges || 0) + ' ' + ui('diretos', 'direct'));
    }
    if (Number(route.inferred_edges || 0)) {
      evidenceParts.push(Number(route.inferred_edges || 0) + ' ' + ui('inferidos', 'inferred'));
    }
    if (Number(route.legacy_edges || 0)) {
      evidenceParts.push(Number(route.legacy_edges || 0) + ' ' + ui('legados', 'legacy'));
    }

    const reconstructedNodes = Array.isArray(route.reconstructed_intermediate_nodes)
      ? route.reconstructed_intermediate_nodes.filter(Boolean)
      : [];
    const reconstructedNotice = reconstructedNodes.length
      ? '<div class="rf-route-refinement ok"><strong>' +
        escapeHtml(ui('Intermediários reconstruídos/prováveis', 'Reconstructed/probable intermediate nodes')) +
        ':</strong> ' + escapeHtml(reconstructedNodes.join(', ')) +
        '<small>' + escapeHtml(ui(
          'A cadeia representa alcançabilidade RF histórica composta por enlaces observados individualmente e compatíveis pelas coordenadas dos nós.',
          'The chain represents historical RF reachability composed from individually observed links whose node coordinates are compatible.'
        )) + '</small></div>'
      : '';

    const unresolvedEdges = Array.isArray(route.unresolved_inferred_edges)
      ? route.unresolved_inferred_edges
      : [];
    const unresolvedNotice = unresolvedEdges.length
      ? '<div class="rf-route-refinement warning"><strong>' +
        escapeHtml(ui('Intermediários não identificados', 'Intermediate nodes not identified')) +
        ':</strong> ' + unresolvedEdges.map(edge =>
          escapeHtml(String(edge.source || '') + ' → ' + String(edge.target || '') + ' (' + formatRfDistanceKm(edge.distance_km) + ')')
        ).join(' · ') +
        '<small>' + escapeHtml(ui(
          'O trecho permanece inferido; o software não inventa estações para preencher a rota.',
          'The segment remains inferred; the software does not invent stations to fill the route.'
        )) + '</small></div>'
      : '';

    const reachabilityClass = String(route.reachability_class || 'historical');
    const reachabilityLabel = reachabilityClass === 'same_packet'
      ? ui('Observada no mesmo pacote', 'Observed in the same packet')
      : reachabilityClass === 'contemporary'
        ? ui('Reconstruída por eventos contemporâneos', 'Reconstructed from contemporary events')
        : ui('Alcançabilidade histórica', 'Historical reachability');
    const evidencePeriod = route.route_evidence_start && route.route_evidence_end
      ? fmtDate(route.route_evidence_start) + ' → ' + fmtDate(route.route_evidence_end)
      : fmtDate(route.route_evidence_at);

    return '<button type="button" class="rf-route-card" data-rf-route-index="' + index + '">' +
      '<span class="rf-route-card-title">' + ui('Rota de alcançabilidade', 'Reachability route') + ' ' + (index + 1) + '</span>' +
      '<strong>' + escapeHtml((route.nodes || []).join(' → ')) + '</strong>' +
      '<span>' + Number(route.hops || 0) + ' hops · ' + escapeHtml(formatRfDistanceKm(route.distance_km)) + '</span>' +
      '<small>' + ui('Tipo', 'Type') + ': ' + escapeHtml(reachabilityLabel) + '</small>' +
      '<small>' + ui('Distância entre extremidades', 'Endpoint distance') + ': ' + escapeHtml(formatRfDistanceKm(directDistanceKm)) + '</small>' +
      '<small>' + ui('Evidência dos hops', 'Hop evidence') + ': ' + escapeHtml(evidenceParts.join(' · ') || ui('RF observado', 'Observed RF')) + '</small>' +
      '<small>' + ui('Período das evidências', 'Evidence period') + ': ' + escapeHtml(evidencePeriod) + '</small>' +
      reconstructedNotice + unresolvedNotice +
      '<div class="rf-route-edge-list">' + edgeRows + '</div></button>';
  }

  function clampRfRoutePanelPosition(panel, left, top) {
    const stage = panel?.closest('.map-stage');
    if (!panel || !stage) return { left: 0, top: 0 };
    const stageRect = stage.getBoundingClientRect();
    const width = panel.offsetWidth || 0;
    const height = panel.offsetHeight || 0;
    const maxLeft = Math.max(0, stageRect.width - Math.min(width, stageRect.width));
    const maxTop = Math.max(0, stageRect.height - Math.min(height, stageRect.height));
    return {
      left: Math.max(0, Math.min(Number(left) || 0, maxLeft)),
      top: Math.max(0, Math.min(Number(top) || 0, maxTop)),
    };
  }

  function applyRfRoutePanelPosition() {
    const panel = $('#rfRoutePanel');
    if (!panel || !state.rfRoutePanelPosition) return;
    const pos = clampRfRoutePanelPosition(panel, state.rfRoutePanelPosition.left, state.rfRoutePanelPosition.top);
    state.rfRoutePanelPosition = pos;
    panel.style.left = pos.left + 'px';
    panel.style.top = pos.top + 'px';
    panel.style.right = 'auto';
  }

  function resetRfRoutePanelPosition() {
    const panel = $('#rfRoutePanel');
    state.rfRoutePanelPosition = null;
    if (!panel) return;
    panel.style.left = '';
    panel.style.top = '';
    panel.style.right = '';
  }

  function bindRfRoutePanelDrag() {
    if (state.rfRoutePanelDragBound) return;
    const panel = $('#rfRoutePanel');
    const header = panel?.querySelector('.rf-route-panel-header');
    if (!panel || !header) return;
    state.rfRoutePanelDragBound = true;

    header.addEventListener('pointerdown', event => {
      if (event.button !== undefined && event.button !== 0) return;
      if (event.target.closest('button')) return;
      const stage = panel.closest('.map-stage');
      if (!stage) return;
      const stageRect = stage.getBoundingClientRect();
      const panelRect = panel.getBoundingClientRect();
      const startLeft = panelRect.left - stageRect.left;
      const startTop = panelRect.top - stageRect.top;
      const originX = event.clientX;
      const originY = event.clientY;
      panel.classList.add('dragging');
      try { header.setPointerCapture(event.pointerId); } catch (_) {}

      const move = moveEvent => {
        const pos = clampRfRoutePanelPosition(
          panel,
          startLeft + (moveEvent.clientX - originX),
          startTop + (moveEvent.clientY - originY)
        );
        state.rfRoutePanelPosition = pos;
        panel.style.left = pos.left + 'px';
        panel.style.top = pos.top + 'px';
        panel.style.right = 'auto';
      };
      const stop = stopEvent => {
        panel.classList.remove('dragging');
        header.removeEventListener('pointermove', move);
        header.removeEventListener('pointerup', stop);
        header.removeEventListener('pointercancel', stop);
        try { header.releasePointerCapture(stopEvent.pointerId); } catch (_) {}
      };
      header.addEventListener('pointermove', move);
      header.addEventListener('pointerup', stop);
      header.addEventListener('pointercancel', stop);
      event.preventDefault();
    });

    window.addEventListener('resize', () => applyRfRoutePanelPosition());
  }

  function renderRfRoutePanel() {
    const panel = $('#rfRoutePanel');
    const body = $('#rfRoutePanelBody');
    const title = $('#rfRoutePanelTitle');
    if (!panel || !body || !title) return;
    const analysis = state.rfRouteAnalysis;
    const possible = state.rfPossibleRoutes;
    const routes = (analysis && analysis.routes) || [];
    if (!analysis) {
      panel.classList.add('hidden');
      body.innerHTML = '';
      return;
    }
    panel.classList.remove('hidden');
    bindRfRoutePanelDrag();
    requestAnimationFrame(() => applyRfRoutePanelPosition());
    title.textContent = (analysis.source || '—') + ' ↔ ' + (analysis.target || '—');

    // Uma hipótese NÃO é uma polyline RF. Mostra evidência e impedimentos
    // em painel independente sem materializar arestas no mapa/banco.
    if (possible) {
      const rows = Array.isArray(possible.possible_routes) ? possible.possible_routes : [];
      const names = {
        same_packet: ui('Mesmo pacote/path observado', 'Observed in same packet/path'),
        contemporary: ui('Eventos contemporâneos', 'Contemporary events'),
        historical_compatible: ui('Alcançabilidade histórica compatível', 'Historically compatible reachability'),
        hypothesis_only: ui('Somente hipótese — NÃO COMPROVADA', 'Hypothesis only — NOT PROVEN'),
      };
      const blockers = {
        long_inferred_hop: ui('Trecho longo inferido sem confirmação RF direta', 'Long inferred hop without direct RF proof'),
        mobile_spatial_bridge: ui('Posições históricas incompatíveis do nó móvel', 'Incompatible historical positions of mobile node'),
        different_observation_times: ui('Observações em horários distintos', 'Observations occurred at different times'),
        missing_shared_node_position: ui('Sem posição histórica no nó intermediário', 'Missing historical position of intermediate node'),
        missing_event_geometry: ui('Sem geometria histórica do enlace', 'Missing historical link geometry'),
        no_joint_event_proof: ui('Não há evidência conjunta que comprove a rota', 'No joint evidence proving this path'),
      };
      body.innerHTML =
        '<div class="rf-route-summary"><strong>' + rows.length + '</strong> ' +
        escapeHtml(ui('caminhos no grafo RF histórico', 'paths in the historical RF graph')) + '</div>' +
        '<div class="hint">' + escapeHtml(ui(
          'Busca independente do top 50. Os nós e enlaces já constam no histórico, mas uma sequência sugerida NÃO comprova passagem de pacote nem RF direto. Nenhuma hipótese é desenhada ou gravada como enlace.',
          'Independent of the top 50 ranking. Nodes and links are in the history, but a suggested chain does NOT prove packet traversal or direct RF. Hypotheses are never drawn or stored as links.'
        )) + '</div>' +
        (possible.search_truncated ? '<div class="rf-route-empty">' +
          escapeHtml(ui('Busca limitada por segurança; refine o período.', 'Search capped for safety; narrow the time range.')) + '</div>' : '') +
        (rows.length ? rows.map((route, index) => {
          const status = String(route.status || 'hypothesis_only');
          const flags = Array.isArray(route.blockers) ? route.blockers : [];
          const warnings = flags.map(item => {
            let label = blockers[item.code] || item.code || '';
            if (item.node) label += ' — ' + item.node;
            if (Number.isFinite(Number(item.position_gap_km))) label += ' (' + item.position_gap_km + ' km)';
            if (Number.isFinite(Number(item.time_gap_minutes))) label += ' (' + item.time_gap_minutes + ' min)';
            return '<li>' + escapeHtml(label) + '</li>';
          }).join('');
          return '<div class="rf-route-card"><strong>' +
            escapeHtml(String(index + 1) + '. ' + (route.nodes || []).join(' → ')) + '</strong>' +
            '<small>' + escapeHtml(names[status] || names.hypothesis_only) + '</small>' +
            '<small>' + Number(route.hops || 0) + ' hops · ' +
            escapeHtml(ui('soma geométrica hipotética', 'hypothetical sum of geographic hops')) +
            ': ' + escapeHtml(formatRfDistanceKm(route.sum_hops_km)) + '</small>' +
            (warnings ? '<ul class="rf-route-refinement warning">' + warnings + '</ul>' : '') +
            '</div>';
        }).join('') : '<div class="rf-route-empty">' +
          escapeHtml(ui('Nenhum caminho foi encontrado entre os indicativos neste período.', 'No path was found between these callsigns in this period.')) +
          '</div>');
      return;
    }

    const eligibleCount = Number(analysis.eligible_edge_count || (analysis.eligible_edges || []).length || 0);
    const corridorText = eligibleCount
      ? ' · ' + eligibleCount + ' ' + (eligibleCount === 1 ? ui('enlace RF elegível', 'eligible RF link') : ui('enlaces RF elegíveis', 'eligible RF links'))
      : '';
    const searchWarning = analysis.search_truncated
      ? '<div class="rf-route-empty">' + escapeHtml(ui(
          'A malha é muito densa e a busca atingiu o limite de segurança. Os enlaces elegíveis continuam visíveis; refine o período se precisar de mais rotas.',
          'The mesh is very dense and the search reached its safety limit. Eligible links remain visible; narrow the period if you need more routes.'
        )) + '</div>'
      : '';

    if (!routes.length) {
      body.innerHTML = '<div class="rf-route-empty">' +
        ui('Não existe alcançabilidade RF sustentada neste período.', 'No supported RF reachability route was found in this period.') +
        corridorText + '</div>' + searchWarning;
      return;
    }
    body.innerHTML =
      '<div class="rf-route-summary"><strong>' + routes.length + '</strong> ' +
      (routes.length === 1 ? ui('rota RF observada', 'observed RF route') : ui('rotas RF observadas', 'observed RF routes')) +
      corridorText + '</div>' + searchWarning +
      routes.map((route, index) => routePanelHtml(route, index, analysis.direct_distance_km)).join('');
    body.querySelectorAll('[data-rf-route-index]').forEach(button => {
      button.addEventListener('click', () => focusRfRoute(Number(button.dataset.rfRouteIndex)));
    });
  }

  function focusRfRoute(index) {
    const routes = (state.rfRouteAnalysis && state.rfRouteAnalysis.routes) || [];
    if (!routes.length) return;
    const selected = routes[index];
    state.rfRouteSelectedIndex = selected ? index : -1;
    const selectedPairs = new Set(((selected && selected.edges) || []).map(edge => rfRoutePairKey(edge.source, edge.target)));
    const allRoutePairs = rfRouteAllowedPairs();
    for (const line of state.topologyLines.values()) {
      const edge = line._pt2vhfEdge;
      const pair = rfRoutePairKey(edge && edge.source, edge && edge.target);
      if (!allRoutePairs.has(pair)) continue;
      const active = state.rfRouteSelectedIndex < 0 || selectedPairs.has(pair);
      line.setStyle({
        opacity: active ? .95 : .18,
        weight: active ? Math.max(4, Number(state.mapConfig.topology_width || 1) + 3) : Math.max(1, Number(state.mapConfig.topology_width || 1))
      });
      if (active) line.bringToFront();
    }
    document.querySelectorAll('.rf-route-card').forEach(card => {
      card.classList.toggle('selected', Number(card.dataset.rfRouteIndex) === state.rfRouteSelectedIndex);
    });
  }

  function setTransientRouteFocusVisibility(visible) {
    const method = visible ? 'addLayer' : 'removeLayer';
    for (const layer of state.trafficReplayLayers) {
      try { state.map?.[method]?.(layer); } catch (_) {}
    }
    for (const layer of state.queryTraceLayers) {
      try { state.map?.[method]?.(layer); } catch (_) {}
    }
  }

  function rfRouteFitPadding() {
    const base = 26;
    const topLeft = [base, base];
    const bottomRight = [base, base];
    const panel = $('#rfRoutePanel');
    const mapContainer = state.map?.getContainer?.();
    if (!panel || panel.classList.contains('hidden') || !mapContainer) {
      return { topLeft, bottomRight };
    }
    const mapRect = mapContainer.getBoundingClientRect();
    const panelRect = panel.getBoundingClientRect();
    const overlaps = panelRect.right > mapRect.left && panelRect.left < mapRect.right
      && panelRect.bottom > mapRect.top && panelRect.top < mapRect.bottom;
    if (!overlaps) return { topLeft, bottomRight };

    const reserve = Math.min(panelRect.width + 18, mapRect.width * .46);
    if ((panelRect.left + panelRect.right) / 2 >= (mapRect.left + mapRect.right) / 2) {
      bottomRight[0] += reserve;
    } else {
      topLeft[0] += reserve;
    }
    return { topLeft, bottomRight };
  }

  function fitRfRouteBounds(routes, eligibleEdges = []) {
    if (!state.map) return;
    const points = [];
    for (const edge of eligibleEdges || []) {
      points.push([Number(edge.source_lat), Number(edge.source_lon)]);
      points.push([Number(edge.target_lat), Number(edge.target_lon)]);
    }
    for (const route of routes || []) {
      for (const edge of route.edges || []) {
        points.push([Number(edge.source_lat), Number(edge.source_lon)]);
        points.push([Number(edge.target_lat), Number(edge.target_lon)]);
      }
    }
    for (const point of rfRouteNodeCoordinates().values()) points.push(point);
    const valid = points.filter(point => point.every(Number.isFinite));
    if (!valid.length) return;

    state.map.invalidateSize({ animate: false });
    const bounds = L.latLngBounds(valid);
    const padding = rfRouteFitPadding();
    state.map.fitBounds(bounds, {
      paddingTopLeft: padding.topLeft,
      paddingBottomRight: padding.bottomRight,
      animate: true
    });
  }

  async function focusRfRecordRoute(route) {
    if (!route || !Array.isArray(route.nodes) || route.nodes.length < 2) return;
    resetRfRoutePanelPosition();
    const source = normalizedCall(route.source || route.nodes[0]);
    const target = normalizedCall(route.target || route.nodes[route.nodes.length - 1]);
    state.mapPeriodHours = topologyPeriodValue(state.topologyHours);
    const mapPeriod = $('#mapPeriodHours');
    if (mapPeriod) mapPeriod.value = String(state.mapPeriodHours);
    localStorage.setItem('pt2vhf_map_period_hours', String(state.mapPeriodHours));
    state.rfRouteExclusiveNodes = new Set(route.nodes.map(normalizedCall).filter(Boolean));
    state.rfRouteAnalysis = {
      source,
      target,
      direct_distance_km: Number(route.direct_distance_km),
      routes: [route],
      record_focus: true,
    };
    state.rfRouteSelectedIndex = 0;
    const sourceInput = $('#rfRouteSource');
    const targetInput = $('#rfRouteTarget');
    if (sourceInput) sourceInput.value = source;
    if (targetInput) targetInput.value = target;
    setTransientRouteFocusVisibility(false);
    activateTab('map');
    await loadMapData();
    await loadTopology();
    renderRfRouteNodeMarkers();
    renderRfRoutePanel();
    focusRfRoute(0);
    fitRfRouteBounds([route]);
  }

  async function refreshRfRouteOrigins(query = '') {
    const input = $('#rfRouteSource');
    const list = $('#rfRouteSourceList');
    if (!input || !list) return [];

    const normalizedQuery = String(query || '').toUpperCase().trim();
    const periodKey = String(state.mapPeriodHours);
    const cached = state.rfRouteOriginCache.get(periodKey);
    let serverQuery = '';
    if (cached && Array.isArray(cached.rows)) {
      const filtered = normalizedQuery
        ? cached.rows.filter(item => String(item.callsign || '').includes(normalizedQuery))
        : cached.rows;
      list.innerHTML = filtered.slice(0, 100).map(item =>
        '<option value="' + escapeHtml(item.callsign) + '">' +
        Number(item.links || 0) + ' enlaces · ' + Number(item.packet_count || 0).toLocaleString('pt-BR') + ' obs.</option>'
      ).join('');
      if (cached.complete || !normalizedQuery || filtered.length > 0) return filtered.slice(0, 100);
      // A base local foi truncada e não contém o texto pesquisado. Nesse caso,
      // consulta o backend já com filtro; o grafo em si continua compartilhado
      // pelo cache/single-flight do backend.
      serverQuery = normalizedQuery;
    }

    if (state.rfRouteOriginsController) {
      try { state.rfRouteOriginsController.abort(); } catch (_) {}
    }
    const controller = new AbortController();
    state.rfRouteOriginsController = controller;
    state.rfRouteOriginGeneration += 1;
    const generation = state.rfRouteOriginGeneration;
    const processingToken = showProcessing(
      ui('Consultando topologia RF…', 'Querying RF topology…'),
      ui('Carregando os indicativos disponíveis para análise de rota.', 'Loading callsigns available for route analysis.'),
      { blocking: false, onCancel: () => controller.abort() }
    );

    try {
      // Carrega a base do período sem filtro para que as próximas teclas sejam
      // resolvidas localmente, evitando reconstruir o grafo a cada caractere.
      const url = '/api/topology/rf-origins?hours=' + encodeURIComponent(state.mapPeriodHours) +
        '&q=' + encodeURIComponent(serverQuery) + '&limit=' + (serverQuery ? '100' : '200');
      const rows = await api(url, { signal: controller.signal, timeoutMs: 60000 });
      if (generation !== state.rfRouteOriginGeneration) return [];
      const normalizedRows = Array.isArray(rows) ? rows : [];
      if (!serverQuery) {
        state.rfRouteOriginCache.set(periodKey, { rows: normalizedRows, complete: normalizedRows.length < 200 });
      }
      const filtered = normalizedQuery
        ? normalizedRows.filter(item => String(item.callsign || '').includes(normalizedQuery))
        : normalizedRows;
      list.innerHTML = filtered.slice(0, 100).map(item =>
        '<option value="' + escapeHtml(item.callsign) + '">' +
        Number(item.links || 0) + ' enlaces · ' + Number(item.packet_count || 0).toLocaleString('pt-BR') + ' obs.</option>'
      ).join('');
      return filtered.slice(0, 100);
    } catch (err) {
      if (controller.signal.aborted) return [];
      list.innerHTML = '';
      return [];
    } finally {
      if (generation === state.rfRouteOriginGeneration) state.rfRouteOriginsController = null;
      hideProcessing(processingToken);
    }
  }

  async function clearRfRouteAnalysis(options = {}) {
    const hadExclusiveFocus = !!state.rfRouteExclusiveNodes;
    resetRfRoutePanelPosition();
    state.rfRouteAnalysis = null;
    state.rfPossibleRoutes = null;
    state.rfRouteSelectedIndex = -1;
    state.rfRouteExclusiveNodes = null;
    clearRfRouteNodeMarkers();
    renderRfRoutePanel();
    if (hadExclusiveFocus) setTransientRouteFocusVisibility(true);
    if (options.reload !== false) {
      if (hadExclusiveFocus) {
        await loadMapData();
        if (!state.topologyEnabled) clearTopologyLines();
      } else if (state.topologyEnabled) {
        await loadTopology();
      } else {
        clearTopologyLines();
      }
    }
  }

  async function refreshRfRouteCandidates(query = '', options = {}) {
    const sourceInput = $('#rfRouteSource');
    const targetInput = $('#rfRouteTarget');
    const list = $('#rfRouteTargetList');
    const status = $('#rfRouteCandidateStatus');
    if (!sourceInput || !targetInput || !list) return [];
    const source = normalizedCall(sourceInput.value);
    if (!source) {
      list.innerHTML = '';
      if (status) status.textContent = '';
      return [];
    }
    try {
      const url = '/api/topology/rf-candidates?source=' + encodeURIComponent(source) +
        '&hours=' + encodeURIComponent(state.mapPeriodHours) +
        '&q=' + encodeURIComponent(query || '') + '&limit=100';
      const candidates = await api(url);
      list.innerHTML = candidates.map(item =>
        '<option value="' + escapeHtml(item.callsign) + '">' +
        Number(item.hops || 0) + ' hops · ' + Number(item.packet_count || 0).toLocaleString('pt-BR') + ' obs.</option>'
      ).join('');
      if (status) status.textContent = candidates.length
        ? candidates.length + ' ' + ui('destinos alcançáveis pela topologia RF', 'destinations reachable through the RF topology')
        : ui('Nenhum destino alcançável pela topologia RF neste período.', 'No destination is reachable through the RF topology in this period.');
      if (options.preserveTarget && targetInput.value.trim()) {
        const current = normalizedCall(targetInput.value);
        if (!candidates.some(item => normalizedCall(item.callsign) === current)) {
          targetInput.value = '';
          await clearRfRouteAnalysis();
          toast(ui('O destino deixou de possuir rota RF completa no período selecionado.', 'The destination no longer has a complete RF route in the selected period.'), 'error');
        }
      }
      return candidates;
    } catch (_) {
      if (status) status.textContent = ui('Falha ao consultar rotas RF.', 'Failed to query RF routes.');
      return [];
    }
  }

  function locateRfCallsign(value) {
    const call = normalizedCall(value);
    if (!call || !state.map) return false;
    const marker = state.markers.get(call) || state.objectMarkers.get(call);
    if (!marker || !marker.getLatLng) return false;
    state.map.setView(marker.getLatLng(), Math.max(state.map.getZoom(), 13), { animate: true });
    try { if (marker.openPopup) marker.openPopup(); } catch (_) {}
    return true;
  }

  async function applyRfRouteAnalysis() {
    state.rfPossibleRoutes = null;
    const source = normalizedCall($('#rfRouteSource') && $('#rfRouteSource').value);
    resetRfRoutePanelPosition();
    const target = normalizedCall($('#rfRouteTarget') && $('#rfRouteTarget').value);
    if (!source || !target) {
      toast(ui('Informe os dois indicativos.', 'Enter both callsigns.'), 'error');
      return;
    }
    const button = $('#rfRouteApply');
    if (button) button.disabled = true;
    const processingToken = showProcessing(
      ui('Analisando rotas RF…', 'Analyzing RF routes…'),
      ui('Reconstruindo a alcançabilidade entre os indicativos selecionados.', 'Reconstructing reachability between the selected callsigns.'),
      { blocking: false }
    );
    try {
      const url = '/api/topology/rf-routes?source=' + encodeURIComponent(source) +
        '&target=' + encodeURIComponent(target) +
        '&hours=' + encodeURIComponent(state.mapPeriodHours) +
        '&max_routes=12&max_hops=12';
      const payload = await api(url);
      const routes = Array.isArray(payload?.routes) ? payload.routes : [];
      const hadExclusiveFocus = !!state.rfRouteExclusiveNodes;

      if (hadExclusiveFocus) {
        state.rfRouteExclusiveNodes = null;
        setTransientRouteFocusVisibility(true);
        await loadMapData();
      }

      state.rfRouteAnalysis = payload;
      state.rfRouteSelectedIndex = -1;

      if (routes.length) {
        const exclusiveNodes = new Set();
        for (const call of payload.eligible_nodes || []) {
          const normalized = normalizedCall(call);
          if (normalized) exclusiveNodes.add(normalized);
        }
        if (!exclusiveNodes.size) {
          for (const route of routes) {
            for (const node of route.nodes || []) {
              const call = normalizedCall(node);
              if (call) exclusiveNodes.add(call);
            }
          }
        }
        state.rfRouteExclusiveNodes = exclusiveNodes;
        setTransientRouteFocusVisibility(false);
        await loadMapData();
      } else {
        state.rfRouteExclusiveNodes = null;
      }

      await loadTopology();
      renderRfRouteNodeMarkers();
      renderRfRoutePanel();
      fitRfRouteBounds(routes, payload.eligible_edges || []);

      if (!routes.length) {
        toast(ui('Não existe alcançabilidade RF sustentada entre esses indicativos neste período.', 'No supported RF reachability route was found between these callsigns in this period.'), 'error');
      }
    } catch (err) {
      toast(String((err && err.message) || err), 'error');
    } finally {
      hideProcessing(processingToken);
      if (button) button.disabled = false;
    }
  }

  async function exploreRfPossibleRoutes() {
    const source = normalizedCall($('#rfRouteSource')?.value);
    const target = normalizedCall($('#rfRouteTarget')?.value);
    if (!source || !target) {
      toast(ui('Informe origem e destino.', 'Enter source and destination.'), 'error');
      return;
    }
    const button = $('#rfPossibleRoutes');
    if (button) button.disabled = true;
    const token = showProcessing(
      ui('Buscando caminhos possíveis…', 'Exploring possible paths…'),
      ui('Avaliando evidências históricas e possíveis pontes de digis móveis.', 'Checking historical evidence and possible mobile digi bridges.'),
      { blocking: false }
    );
    try {
      const payload = await api('/api/topology/rf-possible-routes?source=' +
        encodeURIComponent(source) + '&target=' + encodeURIComponent(target) +
        '&hours=' + encodeURIComponent(state.mapPeriodHours) +
        '&limit=12&max_hops=12', { timeoutMs: 60000 });
      const hadExclusive = !!state.rfRouteExclusiveNodes;
      state.rfRouteExclusiveNodes = null;
      state.rfRouteAnalysis = { source, target, routes: [], eligible_edges: [] };
      state.rfPossibleRoutes = payload;
      state.rfRouteSelectedIndex = -1;
      resetRfRoutePanelPosition();
      if (hadExclusive) {
        setTransientRouteFocusVisibility(true);
        await loadMapData();
      }
      if (state.topologyEnabled) await loadTopology();
      renderRfRoutePanel();
    } catch (err) {
      toast(String(err?.message || err), 'error');
    } finally {
      hideProcessing(token);
      if (button) button.disabled = false;
    }
  }

  function showTopologyHover(edge) {
    if (!edge) return;
    const isInternet = edge.kind === 'igate';
    const mixedEvidence = Boolean(edge.mixed_evidence);
    const rows = [
      [ui('Tipo', 'Type'), isInternet ? 'Internet/APRS-IS' : edge.kind === 'rf_mobile' ? 'RF móvel' : 'RF'],
      [ui('Origem', 'Source'), edge.source || '—'],
      [ui('Destino', 'Destination'), edge.target || '—'],
      [ui('Sentido', 'Direction'), `${edge.source || '—'} → ${edge.target || '—'}`],
      [ui('Comprimento', 'Length'), formatRfDistanceKm(topologyEdgeDistanceKm(edge))],
      ...(edge.historical_geometry ? [[ui('Geometria', 'Geometry'), ui('Posição histórica do enlace', 'Historical link position')]] : []),
      ...(edge.event_timestamp ? [[ui('Evento', 'Event time'), fmtDate(edge.event_timestamp)]] : []),
      [ui('Pacotes observados', 'Observed packets'), Number(edge.packet_count || 0).toLocaleString('pt-BR')],
    ];
    if (mixedEvidence) {
      if (isInternet) {
        rows.push(
          [ui('Evidência APRS-IS', 'APRS-IS evidence'), Number(edge.internet_packet_count || 0).toLocaleString('pt-BR')],
          [ui('Também observado por RF', 'Also observed via RF'), Number(edge.rf_packet_count || 0).toLocaleString('pt-BR')],
        );
      } else {
        rows.push(
          [ui('Evidência RF', 'RF evidence'), Number(edge.rf_packet_count || 0).toLocaleString('pt-BR')],
          [ui('Também via APRS-IS', 'Also via APRS-IS'), Number(edge.internet_packet_count || 0).toLocaleString('pt-BR')],
        );
      }
    }
    rows.push(
      [ui('Primeira observação', 'First observed'), fmtDate(edge.first_seen)],
      [ui('Última observação', 'Last observed'), fmtDate(edge.last_seen)],
      [ui('Última observação há', 'Last observed ago'), mapHoverAge(edge.last_seen)],
      ['iGate', edge.igate || ''],
      [ui('Origem da classificação', 'Classification source'), edge.classification_source || ''],
    );
    showMapHoverInfo(
      ui('Enlace observado', 'Observed link'),
      `${edge.source || '—'} → ${edge.target || '—'}`,
      rows,
    );
  }

  function clearTopologyLines() {
    for (const line of state.topologyLines.values()) state.map?.removeLayer(line);
    state.topologyLines.clear();
  }

  // v1.14.51: mapa de calor com todo ponto onde houve ao menos uma
  // transmissão ou recepção RF (posições históricas dos eventos RF).
  async function loadRfCoverage() {
    if (!state.map || !state.rfCoverageEnabled || state.activeTab !== 'map' || state.rfRouteAnalysis) {
      if (state.rfCoverageLayer) { state.map?.removeLayer(state.rfCoverageLayer); state.rfCoverageLayer = null; }
      return;
    }
    try {
      const samples = await api('/api/topology/rf-coverage?hours=' + encodeURIComponent(state.mapPeriodHours),
        { timeoutMs: 30000 });
      if (!state.map || !state.rfCoverageEnabled || state.rfRouteAnalysis) return;
      const points = (Array.isArray(samples) ? samples : [])
        .filter(sample => Number.isFinite(Number(sample.latitude)) && Number.isFinite(Number(sample.longitude)));
      state.mapLayerCounts.coverage = points.length;
      updateMapViewLayerCounts();
      const HeatLayer = window.pt2vhfCreateHeatLayer?.();
      if (state.rfCoverageLayer && HeatLayer && state.rfCoverageLayer instanceof HeatLayer) {
        state.rfCoverageLayer.setPoints(points);
        return;
      }
      if (state.rfCoverageLayer) state.map.removeLayer(state.rfCoverageLayer);
      if (HeatLayer) {
        state.rfCoverageLayer = new HeatLayer(points).addTo(state.map);
        return;
      }
      // Sem o desenhador de calor (v142.js), mostra os pontos como círculos.
      const layer = L.layerGroup();
      for (const sample of points) {
        L.circleMarker([Number(sample.latitude), Number(sample.longitude)], {
          radius: Math.min(9, 4 + Math.log2(1 + Number(sample.count || 1))),
          weight: 1, color: '#f59e0b', fillColor: '#f59e0b', opacity: .9, fillOpacity: .5,
          pane: 'pt2vhfInteractionPane' }).addTo(layer);
      }
      state.rfCoverageLayer = layer.addTo(state.map);
    } catch (err) { console.warn('Observed RF coverage:', err); }
  }

  async function loadTopology() {
    if (!state.map || (!state.topologyEnabled && !state.rfRouteAnalysis) || state.activeTab !== 'map') return;
    if (state.topologyLoadBusy) {
      state.topologyLoadQueued = true;
      return;
    }
    state.topologyLoadBusy = true;
    try {
      const edges = await api(`/api/topology?hours=${encodeURIComponent(state.mapPeriodHours)}`);
      state.topologyEdges = Array.isArray(edges) ? edges : [];
      Object.assign(state.mapLayerCounts, countTopologyLayers(state.topologyEdges));
      updateMapViewLayerCounts();
      const routeAllowedPairs = (state.rfRouteAnalysis && !state.rfPossibleRoutes) ? rfRouteAllowedPairs() : null;
      const active = new Set();

      // The ordinary map draws only geometry independently accepted by
      // /api/topology. Route analysis must not reintroduce links suppressed
      // because of mobile endpoints, missing geometry or uncertain evidence.
      const renderEdges = [...edges];

      // Desenha RF primeiro e APRS-IS depois. Em pares com evidência mista,
      // a linha Internet fica visível sobre a linha RF sem reclassificar o RF.
      const orderedEdges = renderEdges.sort(
        (a, b) => Number(a.kind === 'igate') - Number(b.kind === 'igate')
      );
      for (const edge of orderedEdges) {
        // Oculta da visão geral RF inferido cuja geometria histórica não
        // coincide com marcadores atuais; a rota detalhada mantém o evento.
        if (!routeAllowedPairs && edge.render_on_overview === false) continue;
        if (edge.kind === 'rf_mobile' && !state.mobileLinksEnabled) continue;
        if (routeAllowedPairs) {
          if (edge.kind === 'igate') continue;
          if (!routeAllowedPairs.has(rfRoutePairKey(edge.source, edge.target))) continue;
        } else {
          if (edge.kind === 'igate' && !state.igateLinksEnabled) continue;
          if (edge.kind !== 'igate' && edge.kind !== 'rf_mobile' && !state.rfLinksEnabled) continue;
        }

        // v1.14.22: filtros de estações/objetos controlam somente os
        // marcadores. Enlaces possuem camada própria e permanecem visíveis
        // mesmo quando uma ou ambas as entidades das extremidades estão ocultas.
        // Mobile digi history cannot create persistent spider lines:
        // the API supplies at most the latest valid edge per moving station.
        const key = edge.segment_id || `${edge.source}>${edge.target}:${edge.kind}`;
        // Client-side expiry is authoritative even if API data was cached.
        if (['rf_temp', 'rf_mobile'].includes(edge.kind) && (!edge.expires_at ||
            !Number.isFinite(Date.parse(edge.expires_at)) ||
            Date.parse(edge.expires_at) <= Date.now())) continue;
        active.add(key);
        const geometryEdge = edge;
        const points = [
          [Number(geometryEdge.source_lat), Number(geometryEdge.source_lon)],
          [Number(geometryEdge.target_lat), Number(geometryEdge.target_lon)]
        ];
        // Preserve historical coordinates: null or blank coordinates must never turn into (0,0).
        const rawCoords = [geometryEdge.source_lat, geometryEdge.source_lon, geometryEdge.target_lat, geometryEdge.target_lon];
        if (rawCoords.some(v => v === null || v === undefined || v === '' || !Number.isFinite(Number(v)))) continue;
        if (!points.flat().every(Number.isFinite)) continue;
        if (Math.abs(points[0][0]) < .01 && Math.abs(points[0][1]) < .01) continue;
        if (Math.abs(points[1][0]) < .01 && Math.abs(points[1][1]) < .01) continue;

        let line = state.topologyLines.get(key);
        const temporaryRf = edge.kind === 'rf_temp';
        const mobileRf = edge.kind === 'rf_mobile';
        const inferredRouteEdge = edge.kind !== 'igate' && !(edge.direct_rf_confirmed === true);
        const legacyRouteEdge = edge.kind !== 'igate' && edge.evidence_level === 'legacy';
        const style = {
          color: mobileRf ? state.mapConfig.topology_rf_mobile_color
            : temporaryRf ? state.mapConfig.topology_rf_temporary_color
            : edge.kind === 'igate' ? state.mapConfig.topology_igate_color : state.mapConfig.topology_rf_color,
          weight: mobileRf ? state.mapConfig.topology_rf_mobile_width
            : temporaryRf ? state.mapConfig.topology_rf_temporary_width
            : edge.kind === 'igate' && edge.mixed_evidence
              ? Math.max(2, Number(state.mapConfig.topology_width || 1) + 2)
              : state.mapConfig.topology_width,
          opacity: edge.kind === 'igate' ? .72 : .84,
          dashArray: edge.kind === 'igate' ? '7 5' : mobileRf ? '2 5' : null,
          interactive: true,
          bubblingMouseEvents: false,
          pane: 'pt2vhfInteractionPane'
        };
        // Keep ordinary RF links solid and in the configured color. Inference is
        // communicated by hover/popup and provenance, never by a faint style.
        // Suppress unverified inferred long hops on the overview map, but keep them
        // available on explicitly selected routes and in historical diagnostics.
        // This is a display threshold, not evidence of impossible RF propagation.
        if (!routeAllowedPairs && inferredRouteEdge && topologyEdgeDistanceKm(geometryEdge) > 250) {
          active.delete(key);
          continue;
        }
        if (!line) {
          line = L.polyline(points, style).addTo(state.map);
          state.topologyLines.set(key, line);
        } else {
          line.setLatLngs(points).setStyle(style);
        }

        if (edge.kind === 'igate') line.bringToFront();
        line._pt2vhfEdge = edge;
        if (!line._pt2vhfHoverBound) {
          line.on('mouseover', () => showTopologyHover(line._pt2vhfEdge));
          line.on('mouseout', hideMapHoverInfo);
          line._pt2vhfHoverBound = true;
        }

        line.bindPopup(`
          <div class="topology-popup">
            <h3>Topologia observada</h3>
            <div><strong>${escapeHtml(edge.source)} → ${escapeHtml(edge.target)}</strong></div>
            <div>Tipo: ${mobileRf ? 'RF móvel (último contato)' : temporaryRf ? 'RF temporário (até 3h do último contato)' : edge.kind === 'igate' ? 'Internet/APRS-IS' : (inferredRouteEdge ? 'RF inferido (não confirmado diretamente)' : 'RF recebido pelo TNC')}</div>
            ${(temporaryRf || mobileRf) ? '<div>Expira em: ' + escapeHtml(fmtDate(edge.expires_at)) + '</div>' : ''}
            ${mobileRf ? '<div>Estação móvel: ' + escapeHtml((edge.mobile_callsigns || []).join(', ')) + '</div>' : ''}
            ${edge.mixed_evidence
              ? (edge.kind === 'igate'
                ? `<div>Também observado por RF: ${Number(edge.rf_packet_count || 0).toLocaleString('pt-BR')}</div>`
                : `<div>Também observado via APRS-IS: ${Number(edge.internet_packet_count || 0).toLocaleString('pt-BR')}</div>`)
              : ''}
            ${edge.historical_geometry ? '<div>Geometria: posição histórica no instante do evento</div>' : ''}
            ${edge.event_timestamp ? '<div>Evento: ' + escapeHtml(fmtDate(edge.event_timestamp)) + '</div>' : ''}
            <div>Comprimento: ${escapeHtml(formatRfDistanceKm(topologyEdgeDistanceKm(line._pt2vhfEdge)))}</div>
            <div>Pacotes observados: ${Number(edge.packet_count || 0).toLocaleString('pt-BR')}</div>
            <div>Classificação: ${escapeHtml(edge.classification_source || (edge.kind === 'igate' ? 'APRS-IS confirmado' : 'RF inferido do path'))}</div>
            <div>Primeiro: ${escapeHtml(fmtDate(edge.first_seen))}</div>
            <div>Último: ${escapeHtml(fmtDate(edge.last_seen))}</div>
          </div>`);
      }

      // v1.14.60: um salto da rota pode não estar na camada do mapa (RF móvel
      // expirado, evento antigo sem geometria). A rota não pode ficar com
      // buraco: liga os nós pelas posições da própria análise.
      if (routeAllowedPairs) {
        const drawn = new Set([...active].map(key => {
          const line = state.topologyLines.get(key);
          return line?._pt2vhfEdge ? rfRoutePairKey(line._pt2vhfEdge.source, line._pt2vhfEdge.target) : '';
        }));
        const nodes = rfRouteNodeCoordinates();
        for (const route of state.rfRouteAnalysis?.routes || []) {
          for (const hop of route.edges || []) {
            const pair = rfRoutePairKey(hop.source, hop.target);
            const a = nodes.get(normalizedCall(hop.source));
            const b = nodes.get(normalizedCall(hop.target));
            if (drawn.has(pair) || !a || !b) continue;
            const key = 'route-fill:' + pair;
            active.add(key);
            drawn.add(pair);
            let line = state.topologyLines.get(key);
            if (!line) {
              line = L.polyline([a, b], {
                color: state.mapConfig.topology_rf_color, weight: state.mapConfig.topology_width,
                opacity: .84, interactive: true, bubblingMouseEvents: false, pane: 'pt2vhfInteractionPane'
              }).addTo(state.map);
              state.topologyLines.set(key, line);
            } else {
              line.setLatLngs([a, b]);
            }
            line._pt2vhfEdge = {...hop, kind: 'rf', source_lat: a[0], source_lon: a[1], target_lat: b[0], target_lon: b[1]};
            line.bindPopup('<strong>' + escapeHtml(hop.source) + ' → ' + escapeHtml(hop.target) + '</strong><div>' +
              escapeHtml(ui('Salto da rota sem enlace atual na camada do mapa; ligado pelas posições da análise.',
                'Route hop without a current map link; drawn from the analysis positions.')) + '</div>');
          }
        }
      }

      for (const [key, line] of state.topologyLines) {
        if (!active.has(key)) {
          state.map.removeLayer(line);
          state.topologyLines.delete(key);
        }
      }
      if (routeAllowedPairs && state.rfRouteAnalysis?.routes?.length) {
        focusRfRoute(state.rfRouteSelectedIndex);
      }
      await loadRfCoverage();
    } catch (err) {
      console.warn(err);
    } finally {
      state.topologyLoadBusy = false;
      if (state.topologyLoadQueued) {
        state.topologyLoadQueued = false;
        setTimeout(() => { void loadTopology(); }, 0);
      }
    }
  }

  // Expire temporary and mobile edges by independent backend TTLs,
  // even when the map is not refreshed.
  setInterval(() => {
    if (!state.map || !state.topologyLines.size) return;
    for (const [key, line] of state.topologyLines) {
      const edge = line._pt2vhfEdge;
      if (!['rf_temp', 'rf_mobile'].includes(edge?.kind)) continue;
      const expires = Date.parse(edge.expires_at || '');
      if (!Number.isFinite(expires) || expires <= Date.now()) {
        state.map.removeLayer(line);
        state.topologyLines.delete(key);
      }
    }
  }, 30000);

  function locateBrowser(button) {
    if (!window.isSecureContext) {
      toast(ui('A geolocalização exige HTTPS ou localhost. Acesso HTTP por IP da rede não permite obter localização automaticamente.', 'Geolocation requires HTTPS or localhost. HTTP LAN IP addresses are not allowed.'), 'error');
      return;
    }
    if (!navigator.geolocation) {
      toast('Este navegador não oferece geolocalização.', 'error');
      return;
    }

    button.disabled = true;
    button.textContent = '…';

    navigator.geolocation.getCurrentPosition(
      (position) => {
        const lat = position.coords.latitude;
        const lon = position.coords.longitude;
        const accuracy = Number(position.coords.accuracy) || 0;
        const point = [lat, lon];

        state.map.setView(point, Math.max(state.map.getZoom(), 15), { animate: true });

        if (state.userLocationMarker) state.userLocationMarker.setLatLng(point);
        else {
          state.userLocationMarker = L.marker(point, {
            icon: L.divIcon({
              className: '',
              html: '<div class="user-location-dot"></div>',
              iconSize: [18, 18],
              iconAnchor: [9, 9]
            }),
            title: 'Minha localização',
            pane: 'pt2vhfMarkerPane',
            zIndexOffset: 1800
          }).addTo(state.map).bindPopup('Minha localização');
        }

        if (accuracy > 0) {
          if (state.userLocationAccuracy) {
            state.userLocationAccuracy.setLatLng(point).setRadius(accuracy);
          } else {
            state.userLocationAccuracy = L.circle(point, {
              radius: accuracy,
              weight: 1,
              opacity: .75,
              fillOpacity: .08,
              interactive: false,
              pane: 'pt2vhfVisualPane'
            }).addTo(state.map);
          }
        }

        button.disabled = false;
        button.textContent = '◎';
        toast(accuracy > 0 ? `Localização obtida (precisão aproximada: ${Math.round(accuracy)} m).` : 'Localização obtida.', 'ok');
      },
      (error) => {
        const messages = {
          1: 'Permissão de localização negada pelo navegador.',
          2: 'Não foi possível determinar sua localização.',
          3: 'A localização demorou demais para responder.'
        };
        button.disabled = false;
        button.textContent = '◎';
        toast(messages[error.code] || 'Falha ao obter a localização do navegador.', 'error');
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 }
    );
  }

  async function saveMapState() {
    if (!state.map) return;
    const c = state.map.getCenter();
    try {
      await api('/api/map-state', {
        method: 'POST', headers: {'Content-Type':'application/json'},
        body: JSON.stringify({ latitude: c.lat, longitude: c.lng, zoom: state.map.getZoom() })
      });
    } catch (_) {}
  }

  function markerIcon(station) {
    return L.divIcon({
      className: 'aprs-marker-wrap',
      html: `<div class="aprs-marker">${aprsSymbolHtml(station.symbol_table || '/', station.symbol || '>', 24)}</div>`,
      iconSize: [34, 34], iconAnchor: [17, 17], popupAnchor: [0, -18]
    });
  }

  function formatRelativeLastHeard(value) {
    const ms = stationLastHeardMs({ last_heard: value });
    if (!Number.isFinite(ms)) return '';

    const totalMinutes = Math.max(0, Math.floor((Date.now() - ms) / 60000));
    const language = normalizeLanguage(state.language);

    if (totalMinutes < 1) {
      if (language === 'en') return 'less than 1 min ago';
      if (language === 'es') return 'hace menos de 1 min';
      if (language === 'fr') return 'il y a moins de 1 min';
      return 'há menos de 1 min';
    }

    if (totalMinutes < 60) {
      if (language === 'en') return `${totalMinutes} min ago`;
      if (language === 'es') return `hace ${totalMinutes} min`;
      if (language === 'fr') return `il y a ${totalMinutes} min`;
      return `há ${totalMinutes} min`;
    }

    if (totalMinutes < 1440) {
      const hours = Math.floor(totalMinutes / 60);
      const minutes = totalMinutes % 60;
      if (language === 'en') return minutes ? `${hours} h and ${minutes} min ago` : `${hours} h ago`;
      if (language === 'es') return minutes ? `hace ${hours} h y ${minutes} min` : `hace ${hours} h`;
      if (language === 'fr') return minutes ? `il y a ${hours} h et ${minutes} min` : `il y a ${hours} h`;
      return minutes ? `há ${hours} h e ${minutes} min` : `há ${hours} h`;
    }

    const days = Math.floor(totalMinutes / 1440);
    if (language === 'en') return `${days} day${days === 1 ? '' : 's'} ago`;
    if (language === 'es') return `hace ${days} día${days === 1 ? '' : 's'}`;
    if (language === 'fr') return `il y a ${days} jour${days === 1 ? '' : 's'}`;
    return `há ${days} dia${days === 1 ? '' : 's'}`;
  }

  function refreshStationPopupRelativeTimes() {
    document.querySelectorAll('.station-last-heard-relative').forEach(element => {
      const relative = formatRelativeLastHeard(element.dataset.lastHeard || '');
      element.textContent = relative ? ` — ${relative}` : '';
    });
  }

  function stationInteractionProfile(s) {
    const format = String(s?.packet_format || '').trim().toLowerCase();
    const hasEvidence = Number(s?.interaction_evidence || 0) === 1
      || Number(s?.message_capable || 0) === 1;

    if (hasEvidence) {
      return { enabled: true, infrastructure: false, reason: '' };
    }

    if (format === 'object' || format === 'item') {
      return {
        enabled: false,
        infrastructure: true,
        reason: ui(
          'Objetos/itens APRS não são destinos interativos.',
          'APRS objects/items are not interactive destinations.'
        )
      };
    }

    // v1.14.3: não use o frame bruto/path para decidir o papel da estação.
    // WIDE1-1/WIDE2-1 descrevem o caminho solicitado pela origem e não provam
    // que a própria estação seja um digipeater.
    const descriptor = [
      s?.name,
      s?.callsign,
      s?.info,
      s?.device_class,
      s?.map_role
    ].map(value => String(value || '').toUpperCase()).join(' ');

    const digiSymbol = String(s?.symbol || '') === '#';
    const infrastructureEvidence = Number(s?.infrastructure_evidence || 0) === 1;
    const metadataInfrastructure = ['digi', 'igate'].includes(String(s?.map_role || '').toLowerCase())
      || ['digi', 'igate'].includes(String(s?.device_class || '').toLowerCase());
    const infrastructurePattern = /\bDIGI(?:PEATER)?\b|\bRELAY\b|\bI-?GATE\b|\bIGATE\b|\bHOTSPOT\b|\bGATEWAY\b|\bREPEATER\b|\bREPETIDOR\b|\bD-?STAR\b|\bDMR\b|\bC4FM\b|\bYSF\b|\bECHOLINK\b/i;
    const infrastructure = infrastructureEvidence
      || metadataInfrastructure
      || digiSymbol
      || infrastructurePattern.test(descriptor);

    if (!infrastructure) {
      return { enabled: true, infrastructure: false, reason: '' };
    }

    return {
      enabled: false,
      infrastructure: true,
      reason: ui(
        'Esta estação possui evidência de infraestrutura/digipeater e ainda não demonstrou suporte a mensagens ou queries APRS.',
        'This station has infrastructure/digipeater evidence and has not demonstrated APRS message or query support.'
      )
    };
  }

  function stationInteractionDisabledAttrs(profile) {
    if (profile?.enabled) return '';
    const reason = escapeHtml(profile?.reason || ui('Interação APRS indisponível.', 'APRS interaction unavailable.'));
    return ` disabled aria-disabled="true" title="${reason}"`;
  }

  // Comentário da estação com e-mails (mailto:) e endereços web clicáveis (sugestão PU2PYC).
  function linkifyStationInfo(text) {
    const source = String(text || '');
    const pattern = /([A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})|((?:https?:\/\/|www\.)[^\s<>"']+[^\s<>"'.,;:!?)\]])/g;
    let out = '';
    let last = 0;
    let match;
    while ((match = pattern.exec(source)) !== null) {
      out += escapeHtml(source.slice(last, match.index));
      const value = match[0];
      const href = match[1] ? `mailto:${value}` : (/^https?:/i.test(value) ? value : `https://${value}`);
      out += `<a href="${escapeHtml(href)}" class="station-info-link" target="_blank" rel="noopener">${escapeHtml(value)}</a>`;
      last = match.index + value.length;
    }
    return out + escapeHtml(source.slice(last));
  }

  // Detalhes que vêm no pacote mas normalmente não aparecem: equipamento (TOCALL), formato, mensagens, pacote bruto.
  function stationExtraDetailsHtml(s) {
    const vendor = String(s.device_vendor || '').trim();
    const model = String(s.device_model || '').trim();
    const tocall = String(s.device_tocall || '').trim();
    let device = [vendor, model].filter(Boolean).join(' ');
    if (!device) device = ui('Não identificado', 'Not identified');
    if (tocall) device += ` (${tocall})`;
    const os = String(s.device_os || '').trim();
    const rows = [
      `<strong>${ui('Equipamento', 'Equipment')}</strong><span translate="no">${escapeHtml(device)}${os ? ' · ' + escapeHtml(os) : ''}</span>`,
    ];
    if (s.packet_format) rows.push(`<strong>${ui('Formato', 'Format')}</strong><span translate="no">${escapeHtml(String(s.packet_format))}</span>`);
    rows.push(`<strong>${ui('Aceita mensagens', 'Accepts messages')}</strong><span>${s.message_capable ? ui('Sim', 'Yes') : ui('Não informado', 'Not stated')}</span>`);
    if (s.raw) rows.push(`<strong>${ui('Pacote', 'Packet')}</strong><details class="station-raw-details"><summary>${ui('Ver pacote bruto', 'Show raw packet')}</summary><code translate="no">${escapeHtml(String(s.raw))}</code></details>`);
    return rows.join('\n        ');
  }

  // v2.0.3 (relato PU2MUS, 1366x768): o popup inteiro precisa caber no mapa, senão o
  // autoPan o empurra para baixo e "Enviar mensagem" fica fora da tela. Desconta o
  // padding do autoPan (76 em cima, 24 embaixo), a ponta e as bordas do balão.
  function stationPopupMaxHeight() {
    const mapHeight = state.map?.getSize?.().y || 700;
    return Math.max(160, Math.min(620, mapHeight - 170));
  }

  // v2.0.3: o autoPan de um popup move o mapa; ao fechar o popup, o mapa volta para
  // onde estava, a menos que o operador tenha arrastado ou dado zoom nesse meio tempo.
  function installPopupViewRestore(map) {
    if (!map || map._pt2vhfPopupRestore) return;
    map._pt2vhfPopupRestore = true;
    let savedView = null;
    let restoring = false;
    map.on('autopanstart', () => {
      if (!savedView && !restoring) savedView = { center: map.getCenter(), zoom: map.getZoom() };
    });
    const forget = () => { if (!restoring) savedView = null; };
    map.on('dragstart', forget);
    map.on('zoomstart', forget);
    map.on('popupclose', () => {
      setTimeout(() => {
        if (!savedView) return;
        // Trocou de estação: outro popup abriu; mantém a posição original guardada.
        let popupOpen = false;
        map.eachLayer(layer => { if (layer instanceof L.Popup) popupOpen = true; });
        if (popupOpen) return;
        const view = savedView;
        savedView = null;
        restoring = true;
        map.once('moveend', () => { restoring = false; });
        map.setView(view.center, view.zoom, { animate: true });
        setTimeout(() => { restoring = false; }, 1500);
      }, 0);
    });
  }

  function popupHtml(s) {
    let path = '';
    try { path = JSON.parse(s.path || '[]').join(','); } catch (_) { path = s.path || ''; }
    const lastHeardDate = fmtDate(s.last_heard);
    const lastHeardRelative = formatRelativeLastHeard(s.last_heard);
    const lastHeardMarkup = `${escapeHtml(lastHeardDate)}<span class="station-last-heard-relative" data-last-heard="${escapeHtml(String(s.last_heard ?? ''))}">${lastHeardRelative ? ` — ${escapeHtml(lastHeardRelative)}` : ''}</span>`;
    const interaction = stationInteractionProfile(s);
    const interactionDisabled = stationInteractionDisabledAttrs(interaction);
    const interactionNotice = interaction.enabled
      ? ''
      : `<div class="station-interaction-disabled-note">${escapeHtml(interaction.reason)}</div>`;
    return `<div class="station-popup">
      <h3 translate="no">${aprsSymbolHtml(s.symbol_table || '/', s.symbol || '>', 24)} ${escapeHtml(s.name || s.callsign)}</h3>
      <div class="popup-grid">
        <strong>Indicativo</strong><span translate="no">${escapeHtml(s.callsign)}</span>
        <strong>${ui('Última recepção', 'Last heard')}</strong><span>${lastHeardMarkup}</span>
        <strong>Posição</strong><span>${fmtNum(s.latitude, 6)}, ${fmtNum(s.longitude, 6)}</span>
        <strong>Velocidade</strong><span>${fmtSpeedKmh(s.speed, 1)}</span>
        <strong>Curso</strong><span>${fmtNum(s.course, 0, '°')}</span>
        <strong>Altitude</strong><span>${fmtAltM(s.altitude, 1)}</span>
        <strong>Informação</strong><span translate="no">${linkifyStationInfo(s.info || '')}</span>
        <strong>Via</strong><span translate="no">${escapeHtml(path)}</span>
        ${stationExtraDetailsHtml(s)}
        ${s.digital_origin ? `<strong>${ui('Origem', 'Source')}</strong><span class="station-digital-origin">${escapeHtml(ui('via ' + s.digital_origin + ' (gateway para o APRS-IS, sem RF APRS)', 'via ' + s.digital_origin + ' (gateway to APRS-IS, no APRS RF)'))}</span>` : ''}
      </div>
      <div class="station-rf-heard-section">
        <div class="station-query-title">${ui('Estações recebidas por RF', 'Stations received by RF')}</div>
        <div class="station-rf-heard-list" data-rf-heard="${escapeHtml(s.callsign)}"><span class="hint">${escapeHtml(ui('Carregando…', 'Loading…'))}</span></div>
      </div>
      <div class="station-query-actions">
        <div class="station-query-title">Diagnóstico / Queries APRS</div>
        <div class="station-query-buttons">
          <button type="button" class="btn secondary station-query-button" data-query-type="APRSP" data-callsign="${escapeHtml(s.callsign)}"${interactionDisabled}>Posição</button>
          <button type="button" class="btn secondary station-query-button" data-query-type="APRSS" data-callsign="${escapeHtml(s.callsign)}"${interactionDisabled}>Status</button>
          <button type="button" class="btn secondary station-query-button" data-query-type="APRSD" data-callsign="${escapeHtml(s.callsign)}"${interactionDisabled}>Ouvidos</button>
          <button type="button" class="btn secondary station-query-button" data-query-type="PINGACK" data-callsign="${escapeHtml(s.callsign)}"${interactionDisabled}>Ping/ACK</button>
          <button type="button" class="btn secondary station-query-button" data-query-type="APRST" data-callsign="${escapeHtml(s.callsign)}"${interactionDisabled}>Trace</button>
        </div>
        ${interactionNotice}
        <div class="station-query-result" data-query-result="${escapeHtml(s.callsign)}">${queryResultMarkup(state.queryLastByStation.get(normalizedCall(s.callsign)) || null)}</div>
        <button type="button" class="btn secondary station-query-history-button" data-callsign="${escapeHtml(s.callsign)}">Ver histórico de queries</button>
        <div class="station-query-history hidden" data-query-history="${escapeHtml(s.callsign)}"></div>
      </div>
      <div class="station-popup-actions">
        ${favoriteStarHtml(s.callsign, false)}
        <button type="button" class="btn secondary station-follow-button" data-callsign="${escapeHtml(s.callsign)}">${escapeHtml(ui('Acompanhar Estação', 'Follow station'))}</button>
        <button type="button" class="btn secondary station-log-button" data-callsign="${escapeHtml(s.callsign)}">Ver logs</button>
        <button type="button" class="btn primary station-message-button" data-callsign="${escapeHtml(s.callsign)}"${interactionDisabled}>Enviar mensagem</button>
      </div>
    </div>`;
  }

  function stationLastHeardMs(station) {
    const raw = station?.last_heard;
    if (raw === null || raw === undefined || raw === '') return null;
    if (typeof raw === 'number' && Number.isFinite(raw)) return raw < 100000000000 ? raw * 1000 : raw;
    const text = String(raw).trim();
    if (/^\d+(?:\.\d+)?$/.test(text)) {
      const n = Number(text);
      return Number.isFinite(n) ? (n < 100000000000 ? n * 1000 : n) : null;
    }
    const normalized = /^\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}/.test(text) ? text.replace(' ', 'T') : text;
    const ms = Date.parse(normalized);
    return Number.isFinite(ms) ? ms : null;
  }

  function timestampWithinHours(value, hours) {
    const period = topologyPeriodValue(hours);
    if (period === 0) return true;
    const ms = stationLastHeardMs({ last_heard: value });
    if (!Number.isFinite(ms)) return false;
    return Math.max(0, Date.now() - ms) <= period * 60 * 60 * 1000;
  }

  function stationMatchesMapPeriod(station) {
    return timestampWithinHours(station?.last_heard, state.mapPeriodHours);
  }

  function objectMatchesMapPeriod(object) {
    return timestampWithinHours(object?.last_heard, state.mapPeriodHours);
  }

  function trackMatchesMapPeriod(track) {
    return timestampWithinHours(track?.timestamp, state.mapPeriodHours);
  }

  function mapDistanceKm(a, b) {
    const lat1 = Number(a?.latitude), lon1 = Number(a?.longitude);
    const lat2 = Number(b?.latitude), lon2 = Number(b?.longitude);
    if (![lat1, lon1, lat2, lon2].every(Number.isFinite)) return 0;
    const r = 6371.0088;
    const rad = value => value * Math.PI / 180;
    const p1 = rad(lat1), p2 = rad(lat2);
    const dp = rad(lat2 - lat1), dl = rad(lon2 - lon1);
    const h = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
    return r * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(Math.max(0, 1 - h)));
  }

  function objectTypeLabel(object) {
    const key = String(object?.map_family_key || object?.map_subtype || 'other-object');
    const labels = {
      ais: ui('AIS / Embarcação', 'AIS / Vessel'),
      rdzsonde: 'RDZSonDe',
      balloon: ui('Balão / Radiossonda', 'Balloon / Radiosonde'),
      weather: ui('Estação meteorológica', 'Weather station'),
      repeater: ui('Repetidor', 'Repeater'),
      dmr: 'DMR',
      'd-star': 'D-Star',
      alert: ui('Alerta', 'Alert'),
      'aprs-item': ui('Item APRS', 'APRS item'),
      'other-object': ui('Objeto APRS', 'APRS object'),
    };
    return labels[key] || String(object?.map_family_label || ui('Objeto APRS', 'APRS object'));
  }

  function objectBearingDegrees(from, to) {
    const lat1 = Number(from?.latitude), lon1 = Number(from?.longitude);
    const lat2 = Number(to?.latitude), lon2 = Number(to?.longitude);
    if (![lat1, lon1, lat2, lon2].every(Number.isFinite)) return null;
    const rad = value => value * Math.PI / 180;
    const deg = value => value * 180 / Math.PI;
    const p1 = rad(lat1), p2 = rad(lat2), dl = rad(lon2 - lon1);
    const y = Math.sin(dl) * Math.cos(p2);
    const x = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl);
    return (deg(Math.atan2(y, x)) + 360) % 360;
  }

  function objectCardinal(degrees) {
    if (!Number.isFinite(degrees)) return '';
    const names = ['N','NE','E','SE','S','SW','W','NW'];
    return names[Math.round(degrees / 45) % 8];
  }

  function aisShipTypeLabel(value) {
    const text = String(value ?? '').trim();
    if (!/^\d+$/.test(text)) return text;
    const code = Number(text);
    const exact = {
      20: ui('Embarcação WIG', 'WIG vessel'),
      30: ui('Pesqueiro', 'Fishing vessel'),
      31: ui('Reboque', 'Towing'),
      32: ui('Reboque de grande porte', 'Large towing'),
      33: ui('Dragagem / operação submarina', 'Dredging / underwater ops'),
      34: ui('Operações de mergulho', 'Diving operations'),
      35: ui('Operação militar', 'Military operations'),
      36: ui('Veleiro', 'Sailing vessel'),
      37: ui('Embarcação de recreio', 'Pleasure craft'),
      50: ui('Prático', 'Pilot vessel'),
      51: ui('Busca e salvamento', 'Search and rescue'),
      52: ui('Rebocador', 'Tug'),
      53: ui('Apoio portuário', 'Port tender'),
      54: ui('Antipoluição', 'Anti-pollution'),
      55: ui('Autoridade / fiscalização', 'Law enforcement'),
      58: ui('Transporte médico', 'Medical transport'),
      59: ui('Navio não combatente', 'Noncombatant ship'),
    };
    if (exact[code]) return exact[code];
    if (code >= 40 && code <= 49) return ui('Embarcação de alta velocidade', 'High-speed craft');
    if (code >= 60 && code <= 69) return ui('Navio de passageiros', 'Passenger ship');
    if (code >= 70 && code <= 79) return ui('Navio de carga', 'Cargo ship');
    if (code >= 80 && code <= 89) return ui('Navio-tanque', 'Tanker');
    if (code >= 90 && code <= 99) return ui('Outro tipo de embarcação', 'Other vessel type');
    return text;
  }

  function aisNavigationStatusLabel(value) {
    const text = String(value ?? '').trim();
    if (!/^\d+$/.test(text)) return text;
    const labels = {
      0: ui('Em movimento a motor', 'Under way using engine'),
      1: ui('Fundeado', 'At anchor'),
      2: ui('Sem governo', 'Not under command'),
      3: ui('Manobrabilidade restrita', 'Restricted manoeuvrability'),
      4: ui('Restrito pelo calado', 'Constrained by draught'),
      5: ui('Atracado', 'Moored'),
      6: ui('Encalhado', 'Aground'),
      7: ui('Em pesca', 'Engaged in fishing'),
      8: ui('Em movimento a vela', 'Under way sailing'),
      14: 'AIS-SART',
    };
    return labels[Number(text)] || text;
  }

  function friendlyObjectPopupHtml(object, objectSymbol) {
    const details = object?.friendly_details || {};
    const rows = [];
    const add = (label, value, primary = false, html = false) => {
      if (value === null || value === undefined || value === '' || value === '—') return;
      rows.push({ label, value: String(value), primary, html });
    };
    const number = value => {
      const n = Number(value);
      return Number.isFinite(n) ? n : null;
    };

    const subtype = String(details.subtype || object?.map_family_key || 'other-object');
    const lastDate = fmtDate(object.last_heard);
    const lastRelative = formatRelativeLastHeard(object.last_heard);
    const lastMarkup = `${escapeHtml(lastDate)}${lastRelative ? ` — ${escapeHtml(lastRelative)}` : ''}`;
    const firstDate = object.first_heard ? fmtDate(object.first_heard) : '';

    add(ui('Tipo', 'Type'), objectTypeLabel(object));
    add(ui('Origem', 'Source'), object.source_callsign || '');
    add(ui('Última recepção', 'Last heard'), lastMarkup, true, true);
    add(ui('Primeira recepção', 'First heard'), firstDate);
    add(ui('Posição', 'Position'), `${fmtNum(object.latitude, 6)}, ${fmtNum(object.longitude, 6)}`);

    const own = { latitude: state.currentConfig?.latitude, longitude: state.currentConfig?.longitude };
    const distance = mapDistanceKm(own, object);
    const bearing = objectBearingDegrees(own, object);
    if (distance > 0 && Number.isFinite(bearing)) {
      add(ui('Distância / direção', 'Distance / bearing'),
        `${fmtDistKm(distance, distance >= 100 ? 1 : 2)} · ${bearing.toFixed(0)}° ${objectCardinal(bearing)}`);
    }

    const altitude = number(object.altitude);
    const maxAltitude = number(object.max_altitude);
    const verticalSpeed = number(details.vertical_speed_ms);
    const speed = number(details.speed_kmh);
    const course = number(details.course_deg);
    const frequency = number(details.frequency_mhz);
    const temp = number(details.temperature_c);
    const humidity = number(details.humidity_percent);
    const pressure = number(details.pressure_hpa);

    if (['balloon','rdzsonde'].includes(subtype)) {
      const flightLabels = {
        ascending: ui('Subindo', 'Ascending'),
        descending: ui('Descendo', 'Descending'),
        level: ui('Estável', 'Level'),
        inactive: ui('Inativo / encerrado', 'Inactive / ended'),
      };
      add(ui('Estado do voo', 'Flight status'), flightLabels[String(details.flight_state || '')] || '', true);
      if (altitude !== null) add(ui('Altitude atual', 'Current altitude'), fmtAltM(altitude, 1), true);
      if (maxAltitude !== null) add(ui('Altitude máxima observada', 'Maximum observed altitude'), fmtAltM(maxAltitude, 1));
      if (verticalSpeed !== null) add(ui('Velocidade vertical', 'Vertical speed'), `${fmtNum(verticalSpeed, 2)} m/s`, true);
      if (speed !== null) add(ui('Velocidade horizontal', 'Horizontal speed'), fmtSpeedKmh(speed, 1));
      if (course !== null) add(ui('Curso', 'Course'), `${fmtNum(course, 0)}°`);
      if (frequency !== null) add(ui('Frequência', 'Frequency'), `${fmtNum(frequency, 4)} MHz`);
      if (temp !== null) add(ui('Temperatura', 'Temperature'), `${fmtNum(temp, 1)} °C`);
      if (humidity !== null) add(ui('Umidade', 'Humidity'), `${fmtNum(humidity, 0)} %`);
      if (pressure !== null) add(ui('Pressão', 'Pressure'), `${fmtNum(pressure, 1)} hPa`);
    } else if (subtype === 'weather') {
      if (temp !== null) add(ui('Temperatura', 'Temperature'), `${fmtNum(temp, 1)} °C`, true);
      if (humidity !== null) add(ui('Umidade', 'Humidity'), `${fmtNum(humidity, 0)} %`);
      if (pressure !== null) add(ui('Pressão', 'Pressure'), `${fmtNum(pressure, 1)} hPa`);
      const wind = number(details.wind_speed_kmh);
      const gust = number(details.wind_gust_kmh);
      const windDir = number(details.wind_direction_deg);
      const rain1h = number(details.rain_1h_mm);
      const rain24h = number(details.rain_24h_mm);
      if (wind !== null) add(ui('Vento', 'Wind'), `${fmtSpeedKmh(wind, 1)}${windDir !== null ? ` · ${fmtNum(windDir, 0)}°` : ''}`, true);
      if (gust !== null) add(ui('Rajada', 'Wind gust'), fmtSpeedKmh(gust, 1));
      if (rain1h !== null) add(ui('Chuva 1 h', 'Rain 1 h'), `${fmtNum(rain1h, 1)} mm`);
      if (rain24h !== null) add(ui('Chuva 24 h', 'Rain 24 h'), `${fmtNum(rain24h, 1)} mm`);
      if (altitude !== null) add(ui('Altitude', 'Altitude'), fmtAltM(altitude, 1));
    } else if (subtype === 'ais') {
      add(ui('Nome da embarcação', 'Vessel name'), details.vessel_name || object.name || '', true);
      add('MMSI', details.mmsi || '');
      add('IMO', details.imo || '');
      add(ui('Indicativo', 'Callsign'), details.vessel_callsign || '');
      add(ui('Tipo de embarcação', 'Vessel type'), aisShipTypeLabel(details.vessel_type || ''));
      add(ui('Status de navegação', 'Navigation status'), aisNavigationStatusLabel(details.nav_status || ''));
      const speedKnots = number(details.speed_knots);
      if (speedKnots !== null) {
        add(ui('Velocidade sobre o fundo', 'Speed over ground'), `${fmtNum(speedKnots, 1)} kn · ${fmtNum(speedKnots * 1.852, 1)} km/h`, true);
      } else if (speed !== null) {
        add(ui('Velocidade sobre o fundo', 'Speed over ground'), `${fmtNum(speed / 1.852, 1)} kn · ${fmtNum(speed, 1)} km/h`, true);
      }
      if (course !== null) add(ui('Rumo sobre o fundo', 'Course over ground'), `${fmtNum(course, 0)}°`);
      const heading = number(details.heading_deg);
      if (heading !== null) add(ui('Proa', 'Heading'), `${fmtNum(heading, 0)}°`);
      add(ui('Destino', 'Destination'), details.destination || '');
      add('ETA', details.eta || '');
      const draught = number(details.draught_m);
      if (draught !== null) add(ui('Calado', 'Draught'), `${fmtNum(draught, 1)} m`);
      const length = number(details.length_m);
      const width = number(details.width_m);
      if (length !== null || width !== null) {
        const dims = [length !== null ? `${fmtNum(length, 1)} m` : '', width !== null ? `${fmtNum(width, 1)} m` : ''].filter(Boolean).join(' × ');
        add(ui('Dimensões', 'Dimensions'), dims);
      }
      add(ui('Fonte dos dados', 'Data source'), object.source_callsign || '');
    } else {
      if (frequency !== null) add(ui('Frequência', 'Frequency'), `${fmtNum(frequency, 4)} MHz`, true);
      const offset = number(details.offset_khz);
      const tone = number(details.tone_hz);
      if (offset !== null) add('Offset', `${fmtNum(offset, 1)} kHz`);
      if (tone !== null) add('CTCSS', `${fmtNum(tone, 1)} Hz`);
      if (altitude !== null) add(ui('Altitude', 'Altitude'), fmtAltM(altitude, 1));
      if (speed !== null) add(ui('Velocidade', 'Speed'), fmtSpeedKmh(speed, 1));
      if (course !== null) add(ui('Curso', 'Course'), `${fmtNum(course, 0)}°`);
      if (temp !== null) add(ui('Temperatura', 'Temperature'), `${fmtNum(temp, 1)} °C`);
      if (humidity !== null) add(ui('Umidade', 'Humidity'), `${fmtNum(humidity, 0)} %`);
      if (pressure !== null) add(ui('Pressão', 'Pressure'), `${fmtNum(pressure, 1)} hPa`);
    }

    const descriptive = String(object.comment || object.status || object.info || '').trim();
    if (descriptive) add(ui('Informação', 'Information'), descriptive);

    const rowHtml = rows.map(row => `
      <strong class="${row.primary ? 'object-popup-primary-label' : ''}">${escapeHtml(row.label)}</strong>
      <span class="${row.primary ? 'object-popup-primary-value' : ''}">${row.html ? row.value : escapeHtml(row.value)}</span>
    `).join('');

    const path = Array.isArray(details.path) ? details.path.join(',') : '';
    const technicalRows = [
      [ui('Formato APRS', 'APRS format'), object.packet_format || ''],
      ['Path', path],
      [ui('Pacote bruto', 'Raw packet'), object.raw || ''],
    ].filter(([,value]) => String(value || '').trim());

    const technicalHtml = technicalRows.length
      ? `<details class="object-popup-technical">
          <summary>${escapeHtml(ui('Dados técnicos', 'Technical data'))}</summary>
          <div class="popup-grid">${technicalRows.map(([label,value]) =>
            `<strong>${escapeHtml(label)}</strong><span class="${label === ui('Pacote bruto', 'Raw packet') ? 'object-popup-raw' : ''}">${escapeHtml(value)}</span>`
          ).join('')}</div>
        </details>`
      : '';

    return `<div class="station-popup object-friendly-popup">
      <h3>${objectSymbol} ${escapeHtml(String(object.name || '').trim())}</h3>
      <div class="object-popup-type">${escapeHtml(objectTypeLabel(object))}</div>
      <div class="popup-grid">${rowHtml}</div>
      ${technicalHtml}
    </div>`;
  }

  function latestTrackRow(rows) {
    const valid = [...(rows || [])].filter(row =>
      Number.isFinite(Number(row?.latitude)) && Number.isFinite(Number(row?.longitude))
    );
    if (!valid.length) return null;
    valid.sort((a, b) =>
      (stationLastHeardMs({ last_heard: a.timestamp }) || 0) -
      (stationLastHeardMs({ last_heard: b.timestamp }) || 0)
    );
    return valid[valid.length - 1];
  }

  function trackFollowKey(row) {
    if (!row) return '';
    return [
      String(row.timestamp || ''),
      Number(row.latitude).toFixed(6),
      Number(row.longitude).toFixed(6)
    ].join('|');
  }

  function updateTrackFollowStyles() {
    for (const [call, line] of state.trackLines) {
      const active = normalizedCall(call) === state.trackFollowCallsign;
      line.setStyle({
        color: state.mapConfig.track_color,
        weight: Math.max(1, Number(state.mapConfig.track_width || 2)) + (active ? 2 : 0),
        opacity: active ? 1 : .78
      });
      if (active) line.bringToFront();
    }
  }

  function trackFollowStationSnapshot(callsign) {
    const call = normalizedCall(callsign);
    if (!call) return null;
    const marker = state.markers.get(call);
    if (marker?._pt2vhfStation) return marker._pt2vhfStation;
    for (const [key, item] of state.markers) {
      if (normalizedCall(key) === call && item?._pt2vhfStation) return item._pt2vhfStation;
    }
    const fromStations = (state.stations || []).find(item => normalizedCall(item?.callsign) === call);
    return fromStations || null;
  }

  function ensureTrackFollowPanel() {
    if (state.trackFollowPanel?.isConnected) return state.trackFollowPanel;
    const host = state.map?.getContainer?.();
    if (!host) return null;
    const panel = document.createElement('div');
    panel.className = 'station-follow-panel hidden';
    panel.setAttribute('role', 'status');
    panel.setAttribute('aria-live', 'polite');
    panel.innerHTML = `
      <div class="station-follow-panel-header">
        <strong data-follow-callsign>—</strong>
        <button type="button" class="station-follow-stop" title="${escapeHtml(ui('Parar acompanhamento', 'Stop following'))}" aria-label="${escapeHtml(ui('Parar acompanhamento', 'Stop following'))}">×</button>
      </div>
      <div class="station-follow-panel-grid">
        <span>${escapeHtml(ui('Velocidade', 'Speed'))}</span><strong data-follow-speed>—</strong>
        <span>${escapeHtml(ui('Curso', 'Course'))}</span><strong data-follow-course>—</strong>
        <span>${escapeHtml(ui('Último pacote', 'Last packet'))}</span><strong data-follow-last>—</strong>
      </div>`;
    host.appendChild(panel);
    panel.querySelector('.station-follow-stop')?.addEventListener('click', event => {
      event.preventDefault();
      event.stopPropagation();
      clearTrackFollow();
    });
    if (window.L?.DomEvent) {
      L.DomEvent.disableClickPropagation(panel);
      L.DomEvent.disableScrollPropagation(panel);
    }
    state.trackFollowPanel = panel;
    return panel;
  }

  function updateTrackFollowPanel(station = null, latest = null) {
    if (!state.trackFollowCallsign) return;
    const panel = ensureTrackFollowPanel();
    if (!panel) return;
    const snapshot = station || state.trackFollowStation || trackFollowStationSnapshot(state.trackFollowCallsign) || {};
    const speed = latest?.speed ?? snapshot.speed;
    const course = latest?.course ?? snapshot.course;
    const lastHeard = latest?.timestamp || snapshot.last_heard || snapshot.timestamp || '';
    state.trackFollowStation = { ...snapshot, callsign: snapshot.callsign || state.trackFollowCallsign, speed, course, last_heard: lastHeard };
    const speedText = Number.isFinite(Number(speed)) ? fmtSpeedKmh(speed, 1) : '—';
    const courseText = Number.isFinite(Number(course)) ? fmtNum(course, 0, '°') : '—';
    const lastText = formatRelativeLastHeard(lastHeard) || '—';
    const callNode = panel.querySelector('[data-follow-callsign]');
    const speedNode = panel.querySelector('[data-follow-speed]');
    const courseNode = panel.querySelector('[data-follow-course]');
    const lastNode = panel.querySelector('[data-follow-last]');
    if (callNode) callNode.textContent = state.trackFollowCallsign;
    if (speedNode) speedNode.textContent = speedText;
    if (courseNode) courseNode.textContent = courseText;
    if (lastNode) lastNode.textContent = lastText;
    panel.classList.remove('hidden');
  }

  function scheduleTrackFollowPanelRefresh() {
    if (state.trackFollowPanelTimer) clearInterval(state.trackFollowPanelTimer);
    state.trackFollowPanelTimer = setInterval(() => {
      if (!state.trackFollowCallsign) return;
      updateTrackFollowPanel();
    }, 10000);
  }

  function clearTrackFollow() {
    state.trackFollowCallsign = '';
    state.trackFollowLastKey = '';
    state.trackFollowStation = null;
    if (state.trackFollowPanelTimer) {
      clearInterval(state.trackFollowPanelTimer);
      state.trackFollowPanelTimer = null;
    }
    state.trackFollowPanel?.classList.add('hidden');
    updateTrackFollowStyles();
  }

  function centerFollowedTrack(callsign, rows, options = {}) {
    const call = normalizedCall(callsign);
    if (!state.map || !call || state.trackFollowCallsign !== call) return false;
    const latest = latestTrackRow(rows);
    const station = options.station || trackFollowStationSnapshot(call) || state.trackFollowStation;
    const latitude = latest?.latitude ?? station?.latitude;
    const longitude = latest?.longitude ?? station?.longitude;
    const point = [Number(latitude), Number(longitude)];
    if (!point.every(Number.isFinite)) return false;
    const key = latest
      ? trackFollowKey(latest)
      : [String(station?.last_heard || station?.timestamp || ''), point[0].toFixed(6), point[1].toFixed(6)].join('|');
    updateTrackFollowPanel(station, latest);
    if (!options.force && key && key === state.trackFollowLastKey) return false;
    state.trackFollowLastKey = key;
    state.map.panTo(point, {
      animate: options.animate !== false,
      duration: .35,
      easeLinearity: .25
    });
    return true;
  }

  function followTracklog(callsign, rows = []) {
    const call = normalizedCall(callsign);
    if (!call) return;
    state.trackFollowCallsign = call;
    state.trackFollowLastKey = '';
    state.trackFollowStation = trackFollowStationSnapshot(call);
    state.map?.closePopup?.();
    updateTrackFollowStyles();
    updateTrackFollowPanel(state.trackFollowStation, latestTrackRow(rows));
    scheduleTrackFollowPanelRefresh();
    centerFollowedTrack(call, rows, { force: true });
  }

  function followStation(callsign) {
    const call = normalizedCall(callsign);
    if (!call) return;
    let rows = [];
    for (const [key, line] of state.trackLines) {
      if (normalizedCall(key) !== call) continue;
      rows = line._pt2vhfTrackRows || [];
      break;
    }
    followTracklog(call, rows);
  }

  const TRACKLOG_MAX_GAP_MS = 30 * 60_000;

  function splitTrackSegments(rows) {
    const ordered = [...(rows || [])]
      .filter(row => Number.isFinite(Number(row?.latitude)) && Number.isFinite(Number(row?.longitude)))
      .sort((a, b) => {
        const aMs = stationLastHeardMs({ last_heard: a?.timestamp });
        const bMs = stationLastHeardMs({ last_heard: b?.timestamp });
        if (!Number.isFinite(aMs) && !Number.isFinite(bMs)) return 0;
        if (!Number.isFinite(aMs)) return 1;
        if (!Number.isFinite(bMs)) return -1;
        return aMs - bMs;
      });

    const segments = [];
    let current = [];
    let previous = null;
    for (const row of ordered) {
      const lat = Number(row.latitude), lon = Number(row.longitude);
      let split = false;
      if (previous) {
        const distance = mapDistanceKm(previous, row);
        const prevMs = stationLastHeardMs({ last_heard: previous.timestamp });
        const nowMs = stationLastHeardMs({ last_heard: row.timestamp });
        const elapsedMs = Number.isFinite(prevMs) && Number.isFinite(nowMs)
          ? Math.max(0, nowMs - prevMs)
          : 0;
        const elapsedHours = elapsedMs > 0 ? elapsedMs / 3600000 : 0;
        const impliedSpeed = elapsedHours > 0 ? distance / elapsedHours : 0;
        const temporalGap = elapsedMs > TRACKLOG_MAX_GAP_MS;
        // Um intervalo longo encerra o segmento: não interpolamos uma viagem
        // enquanto o tracker esteve desligado. As proteções geográficas antigas
        // continuam válidas como uma segunda barreira.
        split = temporalGap
          || distance >= 250
          || (distance >= 75 && elapsedHours > 0 && impliedSpeed > 1200);
      }
      if (split) {
        if (current.length >= 2) segments.push(current);
        current = [];
      }
      current.push([lat, lon]);
      previous = row;
    }
    if (current.length >= 2) segments.push(current);
    return segments;
  }

  async function loadMapData() {
    if (!state.map || state.activeTab !== 'map') return;
    if (state.mapLoadBusy) return;
    state.mapLoadBusy = true;
    try {
      const data = await api('/api/map-data');
      if (data?._meta?.source === 'busy-empty') return;
      const allStations = Array.isArray(data.stations) ? data.stations : [];
      const allObjects = Array.isArray(data.objects) ? data.objects : [];
      const periodStations = allStations.filter(stationMatchesMapPeriod);
      const periodObjects = allObjects.filter(objectMatchesMapPeriod);
      const trackPoints = new Map();
      for (const track of (Array.isArray(data.tracks) ? data.tracks : [])) {
        if (!trackMatchesMapPeriod(track)) continue;
        const call = normalizedCall(track.callsign);
        if (call) trackPoints.set(call, (trackPoints.get(call) || 0) + 1);
      }
      state.mapLayerCounts.tracklogs = [...trackPoints.values()].filter(points => points >= 2).length;
      renderMapViewTree(periodStations, periodObjects);

      const routeFocusNodes = state.rfRouteExclusiveNodes;
      const visibleStations = periodStations
        .filter(stationMatchesViewFilter)
        .filter(station => !routeFocusNodes || routeFocusNodes.has(normalizedCall(station.callsign)));
      state.mapKnownCallsigns = new Set(allStations.map(station => normalizedCall(station.callsign)).filter(Boolean));
      state.mapVisibleCallsigns = new Set(visibleStations.map(station => normalizedCall(station.callsign)).filter(Boolean));

      const activeStations = new Set(visibleStations.map(station => station.callsign));
      for (const [call, marker] of state.markers) {
        if (!activeStations.has(call)) {
          state.map.removeLayer(marker);
          state.markers.delete(call);
        }
      }

      for (const station of visibleStations) {
        const latlng = [Number(station.latitude), Number(station.longitude)];
        if (!Number.isFinite(latlng[0]) || !Number.isFinite(latlng[1])) continue;
        let marker = state.markers.get(station.callsign);
        if (!marker) {
          marker = L.marker(latlng, {
            icon: markerIcon(station),
            title: station.callsign,
            interactive: true,
            pane: 'pt2vhfMarkerPane',
            zIndexOffset: 1200
          }).addTo(state.map);
          state.markers.set(station.callsign, marker);
        } else {
          marker.setLatLng(latlng).setIcon(markerIcon(station));
        }
        marker.setZIndexOffset(1200);
        marker._pt2vhfStation = station;
        if (state.trackFollowCallsign === normalizedCall(station.callsign)) {
          state.trackFollowStation = station;
          updateTrackFollowPanel(station);
          centerFollowedTrack(station.callsign, [], { station });
        }
        const popupMaxHeight = stationPopupMaxHeight();
        marker.bindPopup(popupHtml(station), {
          maxWidth: 520,
          maxHeight: popupMaxHeight,
          autoPan: true,
          keepInView: true,
          autoPanPaddingTopLeft: [24, 76],
          autoPanPaddingBottomRight: [24, 24]
        });
        if (marker._pt2vhfQueryPopupHandler) marker.off('popupopen', marker._pt2vhfQueryPopupHandler);
        marker._pt2vhfQueryPopupHandler = () => {
          void loadStationQueryHistory(station.callsign, false);
          void loadStationRfHeard(station.callsign);
        };
        marker.on('popupopen', marker._pt2vhfQueryPopupHandler);
        if (!marker._pt2vhfTrackFollowBound) {
          marker._pt2vhfTrackFollowBound = true;
          marker.on('click', () => {
            if (state.trackFollowCallsign && state.trackFollowCallsign !== normalizedCall(station.callsign)) {
              clearTrackFollow();
            }
          });
        }
      }

      const visibleObjects = routeFocusNodes ? [] : periodObjects.filter(objectMatchesViewFilter);
      const activeObjects = new Set(visibleObjects.map(object => String(object.name || '')));
      for (const [name, marker] of state.objectMarkers) {
        if (!activeObjects.has(name)) {
          state.map.removeLayer(marker);
          state.objectMarkers.delete(name);
        }
      }
      for (const object of visibleObjects) {
        const latlng = [Number(object.latitude), Number(object.longitude)];
        if (![...latlng].every(Number.isFinite)) continue;
        const name = String(object.name || '').trim();
        if (!name) continue;
        let marker = state.objectMarkers.get(name);
        const objectHasSymbol = !!String(object.symbol || '').trim();
        const objectSymbol = objectHasSymbol
          ? aprsSymbolHtml(object.symbol_table || '/', object.symbol, 24)
          : '<span class="aprs-object-fallback">?</span>';
        const icon = L.divIcon({
          className: 'aprs-object-marker-wrap',
          html: `<div class="aprs-object-marker">${objectSymbol}</div>`,
          iconSize: [34, 34],
          iconAnchor: [17, 17],
          popupAnchor: [0, -18],
        });
        if (!marker) {
          marker = L.marker(latlng, {
            icon,
            title: name,
            interactive: true,
            pane: 'pt2vhfMarkerPane',
            zIndexOffset: 1400
          }).addTo(state.map);
          state.objectMarkers.set(name, marker);
        } else {
          marker.setLatLng(latlng).setIcon(icon);
        }
        marker.setZIndexOffset(1400);
        marker.bindPopup(friendlyObjectPopupHtml(object, objectSymbol), {
          maxWidth: 430,
          maxHeight: stationPopupMaxHeight(),
          keepInView: true,
          autoPan: true,
        });
      }

      const grouped = new Map();
      if (state.tracklogEnabled && !routeFocusNodes) {
        for (const track of (Array.isArray(data.tracks) ? data.tracks : [])) {
          if (!trackMatchesMapPeriod(track)) continue;
          const call = normalizedCall(track.callsign);
          if (!call || !state.mapVisibleCallsigns.has(call)) continue;
          if (!grouped.has(track.callsign)) grouped.set(track.callsign, []);
          grouped.get(track.callsign).push(track);
        }
      }

      const drawable = new Map();
      for (const [call, rows] of grouped) {
        const segments = splitTrackSegments(rows);
        if (segments.length) drawable.set(call, { segments, rows });
      }

      for (const [call, line] of state.trackLines) {
        if (!drawable.has(call)) {
          state.map.removeLayer(line);
          state.trackLines.delete(call);
          if (state.trackFollowCallsign === normalizedCall(call)) clearTrackFollow();
        }
      }

      for (const [call, trackData] of drawable) {
        const segments = trackData.segments;
        let line = state.trackLines.get(call);
        if (!line) {
          line = L.polyline(segments, {
            color: state.mapConfig.track_color,
            weight: state.mapConfig.track_width,
            opacity: .78,
            interactive: true,
            bubblingMouseEvents: false,
            pane: 'pt2vhfInteractionPane'
          }).addTo(state.map);
          state.trackLines.set(call, line);
        } else {
          line.setLatLngs(segments);
        }

        line._pt2vhfTrackCall = normalizedCall(call);
        line._pt2vhfTrackRows = trackData.rows;
        line._pt2vhfTrackSummary = trackHoverSummary(call, trackData.rows);
        if (!line._pt2vhfHoverBound) {
          line.on('mouseover', () => {
            const summary = line._pt2vhfTrackSummary;
            if (summary) showMapHoverInfo(ui('Tracklog', 'Tracklog'), summary.title, summary.rows);
          });
          line.on('mouseout', hideMapHoverInfo);
          line._pt2vhfHoverBound = true;
        }
        if (!line._pt2vhfFollowBound) {
          line.on('click', () => {
            followTracklog(line._pt2vhfTrackCall, line._pt2vhfTrackRows || []);
          });
          line._pt2vhfFollowBound = true;
        }
        if (state.trackFollowCallsign === line._pt2vhfTrackCall) {
          centerFollowedTrack(line._pt2vhfTrackCall, trackData.rows);
        }
      }
      updateTrackFollowStyles();
      updateMapLegend();
      if (state.topologyEnabled) await loadTopology();
    } catch (err) {
      console.warn(err);
      const tree = $('#mapViewTree');
      if (tree && !tree.querySelector('.map-view-node')) renderMapViewTree([], []);
    } finally {
      state.mapLoadBusy = false;
      state.mapLoadLastAt = Date.now();
      if (state.mapLoadQueued) {
        state.mapLoadQueued = false;
        setTimeout(() => { void loadMapData(); }, 0);
      }
    }
  }

  function stationIsVisible(callsign) {
    const call = normalizedCall(callsign);
    if (!call || !state.map) return false;
    const marker = state.markers.get(call);
    const point = marker?.getLatLng?.();
    if (!point || !Number.isFinite(Number(point.lat)) || !Number.isFinite(Number(point.lng))) return false;
    return state.map.getBounds().contains(point);
  }

  function playStationActivitySound(callsign) {
    if (!state.soundOnStationActivity || !stationIsVisible(callsign)) return;
    const now = Date.now();
    if (now - state.lastActivitySoundAt < 700) return;
    state.lastActivitySoundAt = now;
    try {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return;
      if (!state.activityAudioContext) state.activityAudioContext = new AudioContextClass();
      const ctx = state.activityAudioContext;
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      const oscillator = ctx.createOscillator();
      const gain = ctx.createGain();
      oscillator.type = 'sine';
      oscillator.frequency.setValueAtTime(880, ctx.currentTime);
      gain.gain.setValueAtTime(0.0001, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.08, ctx.currentTime + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.16);
      oscillator.connect(gain).connect(ctx.destination);
      oscillator.start();
      oscillator.stop(ctx.currentTime + 0.18);
    } catch (_) {}
  }

  function pulseStation(callsign, options = {}) {
    const call = normalizedCall(callsign);
    if (!call || !state.highlightStationActivity || !stationIsVisible(call)) return;
    const marker = state.markers.get(call);
    const el = marker?.getElement?.();
    if (!el) return;
    el.classList.remove('station-transmitting');
    void el.offsetWidth;
    el.classList.add('station-transmitting');
    setTimeout(() => el.classList.remove('station-transmitting'), Number(options.duration || 1000));
  }

  function stationActivity(callsign) {
    const call = normalizedCall(callsign);
    if (!call || !state.map || state.activeTab !== 'map') return;

    // Nunca dispara refresh completo do mapa a partir de um evento individual.
    // Estações sem posição/marcador aguardam o refresh periódico normal.
    if (!state.markers.has(call) || !stationIsVisible(call)) return;

    pulseStation(call);
    playStationActivitySound(call);
  }

  function mapCallVisibleForTraffic(callsign) {
    const call = normalizedCall(callsign);
    if (!call || call === 'APRS-IS') return true;
    if (!state.mapKnownCallsigns.has(call)) return true;
    return state.mapVisibleCallsigns.has(call);
  }

  function trafficSegmentVisible(segment) {
    if (!state.map) return false;
    if (!mapCallVisibleForTraffic(segment?.source) || !mapCallVisibleForTraffic(segment?.target)) return false;
    const from = L.latLng(Number(segment.source_lat), Number(segment.source_lon));
    const to = L.latLng(Number(segment.target_lat), Number(segment.target_lon));
    if (![from.lat, from.lng, to.lat, to.lng].every(Number.isFinite)) return false;
    const bounds = state.map.getBounds();
    if (bounds.contains(from) || bounds.contains(to)) return true;
    return bounds.intersects(L.latLngBounds(from, to));
  }


  function clearTrafficReplayLayers() {
    for (const layer of state.trafficReplayLayers) {
      try { state.map?.removeLayer(layer); } catch (_) {}
    }
    state.trafficReplayLayers.clear();
    updateMapLegend();
  }

  function trafficEventDetails(event) {
    return `<div class="traffic-packet-popup">
      <strong>${escapeHtml(event.source || ui('Origem desconhecida', 'Unknown source'))}</strong><br>
      ${escapeHtml(fmtDate(event.timestamp))}<br>
      <span>${escapeHtml(event.packet_format || '')}</span>
      ${event.incomplete ? `<div class="traffic-incomplete">${escapeHtml(ui('Caminho incompleto: há nós sem posição conhecida.', 'Incomplete path: some nodes have no known position.'))}</div>` : ''}
      <pre>${escapeHtml(event.raw || '')}</pre>
    </div>`;
  }

  function animateTrafficSegment(segment, event, durationMs) {
    if (!state.map || !state.packetsEnabled) return Promise.resolve();
    if (!mapCallVisibleForTraffic(segment?.source) || !mapCallVisibleForTraffic(segment?.target)) return Promise.resolve();

    const from = [Number(segment.source_lat), Number(segment.source_lon)];
    if (!from.every(Number.isFinite)) return Promise.resolve();

    const isInternet = segment.kind === 'igate';
    const segmentColor = isInternet ? state.mapConfig.topology_igate_color : '#ffd54a';

    if (segment.internet_handoff) {
      if (!state.igateLinksEnabled && !state.packetsEnabled) return Promise.resolve();
      const halo = L.circleMarker(from, {
        radius: 7,
        color: segmentColor,
        weight: 2,
        dashArray: '5 4',
        fillOpacity: .08,
        opacity: .95,
        interactive: false,
        pane: 'pt2vhfVisualPane'
      }).addTo(state.map);
      state.trafficReplayLayers.add(halo);
      const start = performance.now();
      return new Promise(resolve => {
        const tick = now => {
          const t = Math.min(1, (now - start) / Math.max(120, durationMs));
          halo.setRadius(7 + 22 * t);
          halo.setStyle({ opacity: 1 - .7 * t, fillOpacity: .12 * (1 - t) });
          if (t < 1) requestAnimationFrame(tick);
          else {
            setTimeout(() => {
              try { state.map?.removeLayer(halo); } catch (_) {}
              state.trafficReplayLayers.delete(halo);
            }, 350);
            resolve();
          }
        };
        requestAnimationFrame(tick);
      });
    }

    const to = [Number(segment.target_lat), Number(segment.target_lon)];
    if (!to.every(Number.isFinite)) return Promise.resolve();
    if (!trafficSegmentVisible(segment)) return Promise.resolve();

    let trail = null;
    const showLink = isInternet ? state.igateLinksEnabled : state.rfLinksEnabled;
    if (showLink) {
      trail = L.polyline([from, to], {
        color: segmentColor,
        weight: Math.max(2, Number(state.mapConfig.topology_width || 1) + 1),
        opacity: .72,
        dashArray: isInternet ? '8 6' : null,
        interactive: false,
        pane: 'pt2vhfVisualPane'
      }).addTo(state.map);
      state.trafficReplayLayers.add(trail);
    }

    const particle = L.circleMarker(from, {
      radius: 6,
      color: '#ffffff',
      weight: 1,
      fillColor: segmentColor,
      fillOpacity: .95,
      opacity: .95,
      interactive: false,
      pane: 'pt2vhfVisualPane'
    }).addTo(state.map);
    state.trafficReplayLayers.add(particle);
    updateMapLegend();

    const start = performance.now();
    return new Promise(resolve => {
      const tick = now => {
        const t = Math.min(1, (now - start) / Math.max(120, durationMs));
        const eased = t < .5 ? 2*t*t : 1 - Math.pow(-2*t + 2, 2) / 2;
        particle.setLatLng([
          from[0] + (to[0] - from[0]) * eased,
          from[1] + (to[1] - from[1]) * eased
        ]);
        if (t < 1) {
          requestAnimationFrame(tick);
        } else {
          stationActivity(segment.target);
          setTimeout(() => {
            try { state.map?.removeLayer(particle); } catch (_) {}
            if (trail) {
              try { state.map?.removeLayer(trail); } catch (_) {}
              state.trafficReplayLayers.delete(trail);
            }
            state.trafficReplayLayers.delete(particle);
            updateMapLegend();
          }, 650);
          resolve();
        }
      };
      requestAnimationFrame(tick);
    });
  }

  function trafficTimestampMs(value) {
    const ms = new Date(value || '').getTime();
    return Number.isFinite(ms) ? ms : null;
  }

  function drawTrafficDensity() {
    const canvas = $('#trafficDensityCanvas');
    const bins = state.trafficOverview?.bins || [];
    if (!canvas || !bins.length) return;
    const rect = canvas.getBoundingClientRect();
    const width = Math.max(1, Math.round(rect.width || 800));
    const height = Math.max(1, Math.round(rect.height || 42));
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, width, height);
    const max = Math.max(1, ...bins.map(v => Number(v || 0)));
    const barWidth = width / bins.length;
    ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#3ba6ff';
    bins.forEach((value, index) => {
      const h = Math.max(1, Math.round((Number(value || 0) / max) * (height - 3)));
      ctx.globalAlpha = .25 + .65 * (Number(value || 0) / max);
      ctx.fillRect(index * barWidth, height - h, Math.max(1, barWidth), h);
    });
    ctx.globalAlpha = 1;
  }

  function trafficTimelineTimestamp(value) {
    const first = trafficTimestampMs(state.trafficOverview?.first_timestamp);
    const last = trafficTimestampMs(state.trafficOverview?.last_timestamp);
    if (first === null || last === null) return null;
    const ratio = Math.max(0, Math.min(1, Number(value || 0) / 1000));
    return new Date(first + (last - first) * ratio).toISOString();
  }

  function syncTrafficTimeline(timestamp) {
    const slider = $('#trafficTimeline');
    const first = trafficTimestampMs(state.trafficOverview?.first_timestamp);
    const last = trafficTimestampMs(state.trafficOverview?.last_timestamp);
    const current = trafficTimestampMs(timestamp);
    if (!slider || first === null || last === null || current === null) return;
    const ratio = last > first ? (current - first) / (last - first) : 0;
    slider.value = String(Math.round(Math.max(0, Math.min(1, ratio)) * 1000));
    if ($('#trafficTimelineCursor')) $('#trafficTimelineCursor').textContent = fmtDate(timestamp) || '—';
  }

  function isoToDatetimeLocal(value) {
    const d = new Date(value || '');
    if (Number.isNaN(d.getTime())) return '';
    const pad = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  }

  function datetimeLocalToIso(value) {
    const d = new Date(String(value || ''));
    return Number.isNaN(d.getTime()) ? '' : d.toISOString();
  }

  async function loadTrafficOverview() {
    const hours = topologyPeriodValue(state.mapPeriodHours);
    const params = new URLSearchParams({ bins: '140' });
    params.set('hours', String(hours));
    const data = await api(`/api/traffic/overview?${params.toString()}`);
    state.trafficOverview = data;
    const startInput = $('#trafficRangeStart');
    const endInput = $('#trafficRangeEnd');
    if (startInput) startInput.value = state.replayWindowStart ? isoToDatetimeLocal(state.replayWindowStart) : '';
    if (endInput) endInput.value = state.replayWindowEnd ? isoToDatetimeLocal(state.replayWindowEnd) : '';
    if ($('#trafficTimelineStart')) $('#trafficTimelineStart').textContent = fmtDate(data.first_timestamp) || '—';
    if ($('#trafficTimelineEnd')) $('#trafficTimelineEnd').textContent = fmtDate(data.last_timestamp) || '—';
    const slider = $('#trafficTimeline');
    if (slider) {
      slider.min = '0';
      slider.max = '1000';
      slider.step = '1';
      if (!state.replaySeeking) slider.value = '0';
      slider.disabled = !data.first_timestamp || !data.last_timestamp;
    }
    if ($('#trafficTimelineCursor')) $('#trafficTimelineCursor').textContent = fmtDate(data.first_timestamp) || '—';
    requestAnimationFrame(drawTrafficDensity);
    return data;
  }

  async function animateTrafficEvent(event) {
    if (!event || !state.packetsEnabled) return;
    stationActivity(event.source);
    const speed = Math.max(.25, Number(state.trafficSpeed || 1));
    const duration = Math.max(90, 900 / speed);
    state.timelineReplayActive = state.trafficMode === 'history';
    updateMapLegend();

    // Reproduz o path observado hop a hop, na ordem real do cabeçalho APRS.
    // Assim, uma resposta/ACK que retorne pelos mesmos digipeaters percorre
    // visualmente o caminho inverso, em vez de aparecer como um enlace direto.
    for (const segment of (event.segments || [])) {
      await animateTrafficSegment(segment, event, duration);
    }

    if ($('#trafficCurrentTime')) $('#trafficCurrentTime').textContent = fmtDate(event.timestamp) || '—';
    syncTrafficTimeline(event.timestamp);
  }

  function updateTrafficAnimationUi() {
    const total = state.trafficEvents.length;
    const played = Math.min(state.trafficIndex, total);
    const pending = Math.max(0, total - played);
    if ($('#trafficPlayedCount')) $('#trafficPlayedCount').textContent = played.toLocaleString(currentLocale());
    if ($('#trafficPendingCount')) $('#trafficPendingCount').textContent = pending.toLocaleString(currentLocale());
    if ($('#trafficCurrentSpeed')) $('#trafficCurrentSpeed').textContent = `${String(state.trafficSpeed).replace('.', ',')}×`;
    if ($('#trafficAnimationStatus')) {
      $('#trafficAnimationStatus').textContent = state.trafficPlaying
        ? (state.trafficMode === 'live' ? ui('Ao vivo', 'Live') : ui('Reproduzindo', 'Playing'))
        : ui('Pausado', 'Paused');
    }
    if ($('#trafficPlayPauseButton')) $('#trafficPlayPauseButton').textContent = state.trafficPlaying ? '⏸ Pause' : '▶ Play';
    $('#trafficLiveButton')?.classList.toggle('active-filter', state.trafficMode === 'live');
    updateMapLegend();
  }


  function setTrafficSpeed(value, source = '') {
    const parsed = Number(value || 1);
    state.trafficSpeed = [0.5, 1, 2, 5].includes(parsed) ? parsed : 1;
    localStorage.setItem('pt2vhf_traffic_speed', String(state.trafficSpeed));

    const replaySelect = $('#trafficSpeed');
    const topologySelect = $('#topologySpeed');
    if (replaySelect && source !== 'replay') replaySelect.value = String(state.trafficSpeed);
    if (topologySelect && source !== 'topology') topologySelect.value = String(state.trafficSpeed);

    updateTrafficAnimationUi();
  }

  async function loadTrafficHistory(resetIndex = true, startTimestamp = '') {
    if (resetIndex || !state.trafficOverview) await loadTrafficOverview();
    const first = startTimestamp || state.trafficOverview?.first_timestamp || '';
    const hours = topologyPeriodValue(state.mapPeriodHours);
    const params = new URLSearchParams({ limit: '5000' });
    if (first) params.set('start', first);
    else if (hours) params.set('hours', String(hours));
    if (state.replayWindowEnd) params.set('end', state.replayWindowEnd);
    const data = await api(`/api/traffic/events?${params.toString()}`);
    state.trafficEvents = (data.events || []).filter(event => event.source || (event.segments || []).length);
    state.trafficHasMore = !!data.has_more;
    state.trafficChunkLastId = Number(data.last_id || 0);
    if (resetIndex) state.trafficIndex = 0;
    if (first) syncTrafficTimeline(first);
    updateTrafficAnimationUi();
  }

  async function appendNextTrafficChunk() {
    if (!state.trafficHasMore || !state.trafficChunkLastId) return false;
    const params = new URLSearchParams({ after_id: String(state.trafficChunkLastId), limit: '5000' });
    if (state.replayWindowEnd) params.set('end', state.replayWindowEnd);
    const data = await api(`/api/traffic/events?${params.toString()}`);
    const next = (data.events || []).filter(event => event.source || (event.segments || []).length);
    if (!next.length) {
      state.trafficHasMore = false;
      return false;
    }
    state.trafficEvents.push(...next);
    state.trafficHasMore = !!data.has_more;
    state.trafficChunkLastId = Number(data.last_id || state.trafficChunkLastId);
    updateTrafficAnimationUi();
    return true;
  }

  async function seekTrafficTimeline(value) {
    const target = trafficTimelineTimestamp(value);
    if (!target) return;
    stopTrafficTimer();
    state.trafficPlaying = false;
    state.replaySeeking = true;
    clearTrafficReplayLayers();
    if ($('#trafficTimelineCursor')) $('#trafficTimelineCursor').textContent = fmtDate(target);
    try {
      await loadTrafficHistory(true, target);
      if (state.trafficEvents[0]) {
        await animateTrafficEvent(state.trafficEvents[0]);
      }
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      state.replaySeeking = false;
      updateTrafficAnimationUi();
    }
  }

  function stopTrafficTimer() {
    if (state.trafficTimer) {
      clearTimeout(state.trafficTimer);
      state.trafficTimer = null;
    }
  }

  async function playNextTrafficEvent() {
    stopTrafficTimer();
    if (!state.trafficPlaying || state.trafficMode !== 'history') return;
    if (!state.trafficEvents.length) {
      try {
        await loadTrafficHistory(true);
      } catch (err) {
        toast(err.message, 'error');
        state.trafficPlaying = false;
        updateTrafficAnimationUi();
        return;
      }
    }
    if (state.trafficIndex >= state.trafficEvents.length) {
      try {
        if (await appendNextTrafficChunk()) return playNextTrafficEvent();
      } catch (err) {
        console.warn(err);
      }
      state.trafficPlaying = false;
      state.timelineReplayActive = false;
      updateTrafficAnimationUi();
      return;
    }
    const event = state.trafficEvents[state.trafficIndex++];
    updateTrafficAnimationUi();
    await animateTrafficEvent(event);
    if (!state.trafficPlaying) return;
    state.trafficTimer = setTimeout(playNextTrafficEvent, Math.max(25, 500 / Math.max(.25, Number(state.trafficSpeed || 1))));
  }

  async function pollTrafficEvents() {
    if (state.trafficPollBusy || state.activeTab !== 'map') return;
    state.trafficPollBusy = true;
    try {
      if (!state.lastTrafficPacketId) {
        const baseline = await api('/api/traffic/events?bootstrap=1');
        state.lastTrafficPacketId = Number(baseline.last_id || 0);
        return;
      }
      const data = await api(`/api/traffic/events?after_id=${encodeURIComponent(state.lastTrafficPacketId)}&limit=500`);
      const events = data.events || [];
      state.lastTrafficPacketId = Math.max(state.lastTrafficPacketId, Number(data.last_id || 0));

      if (state.trafficPlaying && state.trafficMode === 'live') {
        for (const event of events.slice(-20)) {
          void animateTrafficEvent(event);
        }
      } else {
        const sources = [...new Set(events.map(event => normalizedCall(event.source)).filter(Boolean))].slice(-50);
        for (const source of sources) stationActivity(source);
      }
    } catch (err) {
      console.warn(err);
    } finally {
      state.trafficPollBusy = false;
    }
  }

  function flashTrafficIndicator(direction) {
    const root = $('#trafficActivityIndicator');
    if (!root || !['tx', 'rx'].includes(direction)) return;
    const cls = direction === 'tx' ? 'tx-active' : 'rx-active';
    root.classList.add(cls);
    clearTimeout(state.trafficIndicatorTimers[direction]);
    // Cada direção dispõe de seu próprio timer, permitindo TX e RX simultâneos.
    state.trafficIndicatorTimers[direction] = setTimeout(() => {
      root.classList.remove(cls);
    }, 900);
  }

  function updateTrafficActivityIndicator(status) {
    const tnc = status.tnc || {};
    const rx = Number(status.packets_received || 0);
    const tx = Number(status.packets_sent || 0);
    const rfRx = Number(tnc.transport_bytes_rx || 0);
    const rfTx = Number(tnc.transport_bytes_tx || 0);
    const baseline = state.trafficIndicatorBaseline;
    if (baseline) {
      if ((rx > state.lastRxCount && rx >= 0) || (rfRx > state.lastTncRxBytes && rfRx >= 0)) {
        flashTrafficIndicator('rx');
      }
      if ((tx > state.lastTxCount && tx >= 0) || (rfTx > state.lastTncTxBytes && rfTx >= 0)) {
        flashTrafficIndicator('tx');
      }
    }
    // A primeira leitura e contadores reiniciados são somente baseline;
    // conectar serial ou habilitar TX não significa atividade.
    state.lastRxCount = rx;
    state.lastTxCount = tx;
    state.lastTncRxBytes = rfRx;
    state.lastTncTxBytes = rfTx;
    state.trafficIndicatorBaseline = true;

    const root = $('#trafficActivityIndicator');
    if (root) {
      const formatTime = value => value ? fmtDate(value) : '—';
      const rxTime = formatTime(status.last_packet_at);
      const txTime = formatTime(status.last_tx_at);
      const tncRxTime = formatTime(tnc.last_transport_rx_at);
      const tncTxTime = formatTime(tnc.last_transport_tx_at);
      root.title = ui(
        `APRS-IS RX: ${rx.toLocaleString(currentLocale())} · ${rxTime}
APRS-IS TX: ${tx.toLocaleString(currentLocale())} · ${txTime}
TNC RX: ${rfRx.toLocaleString(currentLocale())} bytes · ${Number(tnc.frames_rx || 0)} quadros · ${tncRxTime}
TNC TX: ${rfTx.toLocaleString(currentLocale())} bytes · ${Number(tnc.frames_tx || 0)} quadros · ${tncTxTime}`,
        `APRS-IS RX: ${rx.toLocaleString(currentLocale())} · ${rxTime}
APRS-IS TX: ${tx.toLocaleString(currentLocale())} · ${txTime}
TNC RX: ${rfRx.toLocaleString(currentLocale())} bytes · ${Number(tnc.frames_rx || 0)} frames · ${tncRxTime}
TNC TX: ${rfTx.toLocaleString(currentLocale())} bytes · ${Number(tnc.frames_tx || 0)} frames · ${tncTxTime}`
      );
      root.setAttribute('aria-label', root.title);
    }
  }

  function resourceLevel(value, criticalThreshold = 90) {
    const n = Number(value || 0);
    const critical = Math.min(100, Math.max(70, Number(criticalThreshold || 90)));
    const warning = Math.max(60, critical - 20);
    if (n >= critical) return 'critical';
    if (n >= warning) return 'warn';
    return 'normal';
  }

  function hideResourceCriticalAlert() {
    $('#resourceCriticalAlert')?.classList.add('hidden');
  }

  function showResourceCriticalAlert(metrics) {
    const alerts = Array.isArray(metrics?.critical_alerts) ? metrics.critical_alerts : [];
    if (!alerts.length) return;
    const card = $('#resourceCriticalAlert');
    const title = $('#resourceCriticalAlertTitle');
    const body = $('#resourceCriticalAlertBody');
    if (!card || !title || !body) return;

    title.textContent = ui('CPU/memória em nível crítico', 'CPU/memory at critical level');
    const rows = alerts.map(alert => {
      const resource = alert.resource === 'memory' ? ui('Memória', 'Memory') : 'CPU';
      const scope = alert.scope === 'system' ? ui('Sistema', 'System') : 'PT2VHF APRS Client';
      const value = Math.max(0, Number(alert.value || 0)).toFixed(1);
      const threshold = Math.max(0, Number(alert.threshold || 0)).toFixed(0);
      return `<div class="resource-critical-row"><strong>${escapeHtml(resource)} — ${escapeHtml(scope)}</strong><span>${value}% · ${escapeHtml(ui('Limite', 'Threshold'))}: ${threshold}%</span></div>`;
    }).join('');
    const sustained = Math.max(0, ...alerts.map(item => Number(item.sustained_seconds || 0)));
    const when = new Date().toLocaleTimeString(currentLocale(), { hour:'2-digit', minute:'2-digit', second:'2-digit' });
    body.innerHTML = rows +
      `<p><strong>${escapeHtml(ui('Uso crítico sustentado', 'Sustained critical usage'))}:</strong> ${Math.round(sustained)} s</p>` +
      `<p>${escapeHtml(ui('Isso pode causar lentidão, travamentos, atrasos no mapa ou no processamento de pacotes.', 'This may cause slowdowns, freezes, map delays, or packet-processing delays.'))}</p>` +
      `<p class="resource-critical-time">${escapeHtml(ui('Horário do alerta', 'Alert time'))}: ${escapeHtml(when)}</p>`;
    card.classList.remove('hidden');
  }

  $('#resourceCriticalAlertClose')?.addEventListener('click', hideResourceCriticalAlert);
  $('#resourceCriticalAlertOk')?.addEventListener('click', hideResourceCriticalAlert);

  async function refreshSystemMetrics() {
    if (state.systemMetricsBusy) return;
    state.systemMetricsBusy = true;
    try {
      const m = await api('/api/system-metrics');
      const cpu = Math.max(0, Number(m.app_cpu_percent ?? m.cpu_percent ?? 0));
      const memMb = Math.max(0, Number(m.app_memory_mb ?? m.memory_mb ?? 0));
      const memPct = Math.max(0, Number(m.app_memory_percent ?? m.memory_percent ?? 0));
      const systemCpu = Math.max(0, Number(m.system_cpu_percent || 0));
      const systemMemPct = Math.max(0, Number(m.system_memory_percent || 0));
      const systemMemAvailableMb = Math.max(0, Number(m.system_memory_available_mb || 0));
      const alertSettings = m.alert_settings || {};
      const cpuCritical = Number(alertSettings.cpu_critical_percent || 90);
      const memoryCritical = Number(alertSettings.memory_critical_percent || 90);
      const root = $('#systemResourceMeter');
      const cpuValue = $('#headerCpuUsage');
      const memValue = $('#headerMemoryUsage');
      const cpuBar = $('#headerCpuBar');
      const memBar = $('#headerMemoryBar');
      const cpuMetric = $('#cpuResourceMetric');
      const memMetric = $('#memoryResourceMetric');
      if (cpuValue) cpuValue.textContent = `${cpu.toFixed(cpu >= 10 ? 0 : 1)}%`;
      if (memValue) memValue.textContent = `${memMb.toFixed(0)} MB`;
      if (cpuBar) cpuBar.style.width = `${Math.min(100, cpu)}%`;
      if (memBar) memBar.style.width = `${Math.min(100, memPct)}%`;
      if (cpuMetric) cpuMetric.dataset.level = resourceLevel(cpu, cpuCritical);
      if (memMetric) memMetric.dataset.level = resourceLevel(memPct, memoryCritical);
      if (root) {
        const uptime = Number(m.uptime_seconds || 0);
        const h = Math.floor(uptime / 3600);
        const min = Math.floor((uptime % 3600) / 60);
        const sec = Math.floor(uptime % 60);
        root.title = [
          `${ui('CPU do APRS Client', 'APRS Client CPU')}: ${cpu.toFixed(1)}%`,
          `${ui('CPU do sistema', 'System CPU')}: ${systemCpu.toFixed(1)}%`,
          `${ui('RAM do APRS Client', 'APRS Client RAM')}: ${memMb.toFixed(1)} MB (${memPct.toFixed(1)}%)`,
          `${ui('RAM do sistema', 'System RAM')}: ${systemMemPct.toFixed(1)}% · ${ui('disponível', 'available')} ${systemMemAvailableMb.toFixed(0)} MB`,
          `${ui('Processos', 'Processes')}: ${Number(m.process_count || 0)}`,
          `Threads: ${Number(m.thread_count || 0)}`,
          `${ui('Requests HTTP ativos', 'Active HTTP requests')}: ${Number(m.active_requests || 0)}`,
          `${ui('Fila TX', 'TX queue')}: ${Number(m.tx_queue || 0)}`,
          `Uptime: ${String(h).padStart(2,'0')}:${String(min).padStart(2,'0')}:${String(sec).padStart(2,'0')}`
        ].join('\n');
      }
      showResourceCriticalAlert(m);
    } catch (_) {
    } finally {
      state.systemMetricsBusy = false;
    }
  }

  function connectionControlView(status = {}) {
    const connected = !!status.connected;
    const verified = !!status.verified;
    const wanted = !!status.wanted;
    const rawState = String(status.state || '').trim();

    if (connected && verified) {
      return {
        kind: 'connected',
        label: ui('Conectado e verificado', 'Connected and verified'),
        action: 'disconnect',
        hint: ui('Clique para desconectar', 'Click to disconnect'),
      };
    }
    if (connected && /autenticando/i.test(rawState)) {
      return {
        kind: 'connecting',
        label: ui('Conectando…', 'Connecting…'),
        action: 'disconnect',
        hint: ui('Autenticando no APRS-IS', 'Authenticating with APRS-IS'),
      };
    }
    if (connected) {
      return {
        kind: 'unverified',
        label: ui('Conectado sem verificação', 'Connected without verification'),
        action: 'disconnect',
        hint: ui('Clique para desconectar', 'Click to disconnect'),
      };
    }
    if (wanted && /conexão perdida/i.test(rawState)) {
      return {
        kind: 'lost',
        label: ui('Conexão perdida', 'Connection lost'),
        action: 'disconnect',
        hint: ui('Reconectando automaticamente', 'Reconnecting automatically'),
      };
    }
    if (wanted && /reconect/i.test(rawState)) {
      return {
        kind: 'connecting',
        label: ui('Reconectando…', 'Reconnecting…'),
        action: 'disconnect',
        hint: ui('Clique para desconectar', 'Click to disconnect'),
      };
    }
    if (wanted) {
      return {
        kind: 'connecting',
        label: ui('Conectando…', 'Connecting…'),
        action: 'disconnect',
        hint: ui('Clique para desconectar', 'Click to disconnect'),
      };
    }
    return {
      kind: 'disconnected',
      label: ui('Desconectado', 'Disconnected'),
      action: 'connect',
      hint: status.last_error
        ? ui('Clique para tentar novamente', 'Click to try again')
        : ui('Clique para conectar', 'Click to connect'),
    };
  }

  function renderConnectionControl(status = {}) {
    const button = $('#connectButton');
    if (!button) return;
    const view = connectionControlView(status);
    button.classList.remove('connected', 'unverified', 'disconnected', 'connecting', 'lost');
    button.classList.add(status.connected ? 'connected' : 'disconnected');
    button.dataset.action = view.action;
    button.setAttribute('aria-label', view.label + '. ' + view.hint);
    const statusText = $('#connectionControlStatus');
    const actionText = $('#connectionControlAction');
    if (statusText) statusText.textContent = 'APRS-IS';
    if (actionText) actionText.textContent = '';
    button.disabled = !!state.connectionActionBusy;
    const detail = String(status.last_error || status.server_message || status.state || '').trim();
    button.title = detail ? ('APRS-IS — ' + view.label + ' — ' + detail) : ('APRS-IS — ' + view.label + ' — ' + view.hint);
  }

  // Heartbeat is sent only from visible Web tabs. The backend excludes
  // localhost and its own LAN addresses so local UI does not signal a guest.
  const webPresenceSessionId = (() => {
    try {
      let id = sessionStorage.getItem('pt2vhf_web_presence_id');
      if (!id) {
        id = (window.crypto?.randomUUID?.() || (
          Math.random().toString(36).slice(2) + Date.now().toString(36)
        ));
        sessionStorage.setItem('pt2vhf_web_presence_id', id);
      }
      return id;
    } catch (_) { return Math.random().toString(36).slice(2) + Date.now().toString(36); }
  })();

  function sendWebPresence(active = true) {
    const visible = document.visibilityState !== 'hidden';
    fetch('/api/local-interface/presence', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ session_id: webPresenceSessionId, active: Boolean(active && visible) }),
      cache: 'no-store', keepalive: !active
    }).catch(() => {});
  }

  sendWebPresence(true);
  setInterval(() => { if (document.visibilityState !== 'hidden') sendWebPresence(true); }, 20000);
  document.addEventListener('visibilitychange', () => sendWebPresence(document.visibilityState !== 'hidden'));
  window.addEventListener('pagehide', () => sendWebPresence(false));

  function updateWebAccessStatus(localInfo = {}) {
    const scope = String(localInfo.scope || 'local') === 'lan' ? 'lan' : 'local';
    const access = localInfo.access || {};
    const lanHost = String(localInfo.lan_ip || localInfo.lan_host || '').trim();
    const localPort = Number(localInfo.port || 0);
    const localUrl = String(localInfo.url || (localPort ? `http://127.0.0.1:${localPort}` : '')).trim();
    const detectedUrl = String(localInfo.display_url || localInfo.share_url || '').trim();
    // v1.14.29 still shows the detected IP, but it is NEVER a shareable
    // address until the backend is actually listening on LAN.
    let shareUrl = String(localInfo.share_url || '').trim();
    if (lanHost && localPort) {
      const lanCandidate = `http://${lanHost}:${localPort}`;
      if (scope === 'lan') shareUrl = lanCandidate;
    }
    if (scope !== 'lan') shareUrl = localUrl;
    const displayed = scope === 'lan' ? shareUrl : (detectedUrl || localUrl);
    const compact = displayed.replace(/^https?:\/\//i, '');
    const header = $('#webAccessStatus');
    const value = $('#webAccessUrl');
    const remoteActive = scope === 'lan' && Boolean(access.remote_web_active);
    if (header) {
      header.classList.toggle('lan', scope === 'lan');
      header.classList.toggle('remote-active', remoteActive);
      header.title = remoteActive
        ? ui('Interface Web em uso por outro dispositivo.', 'Web interface in use from another device.')
        : scope === 'lan'
        ? ui('Endereço LAN publicado; confirme no outro dispositivo.', 'Published LAN address; confirm from another device.')
        : ui('Endereço detectado; acesso LAN DESABILITADO. Use a URL localhost nesta máquina.',
             'Detected IP only; LAN access DISABLED. Use localhost on this computer.');
    }
    if (value) value.textContent = compact || ui('indisponível', 'unavailable');
    const configStatus = $('#localInterfaceStatus');
    if (configStatus) configStatus.textContent =
      scope === 'lan' ? (shareUrl || '-') : (localUrl + ' — ' +
        ui('somente esta máquina', 'this computer only'));
    const accessStatus = $('#lanAccessStatus');
    if (accessStatus) accessStatus.textContent =
      (access.message || ui('Diagnóstico LAN indisponível.', 'LAN diagnostics unavailable.')) +
      (access.external_access_confirmed
        ? ' · ' + ui('Último acesso remoto: ', 'Last remote access: ') +
          (access.last_remote_access?.address || '')
        : '');
    const firewallButton = $('#lanFirewallButton');
    if (firewallButton) firewallButton.disabled = scope !== 'lan';
    return { scope, shareUrl, compact, access };
  }

  const retentionCategories = [
    ['stations', 'Estações', 'Stations'],
    ['digis', 'Digipeaters (preservados enquanto houver enlaces)', 'Digipeaters (preserved while links exist)'],
    ['igates', 'iGates (preservados enquanto houver enlaces)', 'iGates (preserved while links exist)'],
    ['rf_links', 'Enlaces RF', 'RF links'],
    ['internet_links', 'Enlaces Internet / iGate', 'Internet / iGate links'],
    ['objects', 'Objetos APRS, AIS e radiossondas', 'APRS objects, AIS and radiosondes'],
    ['tracks', 'Tracklogs e posições', 'Tracklogs and positions'],
    ['messages', 'Mensagens individuais', 'Individual messages'],
    ['bulletins', 'Boletins', 'Bulletins'],
    ['groups', 'Mensagens de grupo', 'Group messages'],
    ['packets', 'Pacotes recebidos', 'Received packets'],
    ['aprs_log', 'Log APRS', 'APRS log'],
    ['topology_events', 'Eventos de topologia', 'Topology events'],
    ['rf_coverage', 'Mapa de calor (cobertura RF) — independente das demais', 'RF coverage heat map — independent of the others']
  ];
  const retentionPeriods = [
    [1, '24 horas', '24 hours'], [7, '1 semana', '1 week'],
    [30, '1 mês', '1 month'], [90, '3 meses', '3 months'],
    [180, '6 meses', '6 months'], [365, '1 ano', '1 year'],
    [0, 'Permanente', 'Permanent']
  ];
  let retentionLoaded = false;

  function buildRetentionSelectors() {
    const grid = $('#retentionPolicyGrid');
    if (!grid || grid.children.length) return;
    for (const [key, pt, en] of retentionCategories) {
      // v2.0.9: rótulo em cima; seletor do tamanho das opções com o "Limpar tudo" colado ao lado.
      const label = document.createElement('label');
      label.className = 'retention-label';
      label.htmlFor = 'retentionPolicy_' + key;
      label.textContent = ui(pt, en);
      const select = document.createElement('select');
      select.id = 'retentionPolicy_' + key;
      select.dataset.retentionCategory = key;
      // Campos independentes do formulário principal, sem atributo name.
      for (const [days, labelPt, labelEn] of retentionPeriods) {
        const option = document.createElement('option');
        option.value = String(days);
        option.textContent = ui(labelPt, labelEn);
        select.appendChild(option);
      }
      const clearButton = document.createElement('button');
      clearButton.type = 'button';
      clearButton.className = 'btn secondary retention-clear-button';
      clearButton.dataset.retentionClearCategory = key;
      clearButton.textContent = ui('Limpar tudo', 'Clear all');
      clearButton.title = ui('Apaga agora todos os registros desta categoria (pede confirmação)',
        'Deletes every record in this category now (asks for confirmation)');
      const controls = document.createElement('div');
      controls.className = 'retention-category-controls';
      controls.append(select, clearButton);
      const row = document.createElement('div');
      row.className = 'field retention-category-row';
      row.append(label, controls);
      grid.appendChild(row);
    }
  }

  async function loadRetentionInfo() {
    try {
      buildRetentionSelectors();
      const info = await api('/api/retention');
      for (const select of $$('#retentionPolicyGrid select[data-retention-category]')) {
        const days = info.policies?.[select.dataset.retentionCategory];
        select.value = String(days ?? 0);
      }
      if ($('#retentionEnabled')) $('#retentionEnabled').checked = !!info.enabled;
      if ($('#retentionDatabaseStatus')) {
        $('#retentionDatabaseStatus').textContent =
          ui('Banco de dados: ', 'Database: ') + Number(info.db_megabytes || 0).toLocaleString(currentLocale()) +
          ' MB · ' + (info.enabled ? ui('retenção automática ativa', 'automatic retention active') :
            ui('retenção automática desativada', 'automatic retention disabled')) +
          (info.last_run ? ' · ' + ui('Última manutenção: ', 'Last maintenance: ') + info.last_run : '');
      }
      retentionLoaded = true;
      return info;
    } catch (err) {
      if ($('#retentionResultStatus')) $('#retentionResultStatus').textContent = String(err?.message || err);
      return null;
    }
  }

  function retentionFormPayload() {
    const policies = {};
    for (const el of $$('#retentionPolicyGrid select[data-retention-category]'))
      policies[el.dataset.retentionCategory] = Number(el.value);
    return { policies, enabled: !!$('#retentionEnabled')?.checked };
  }

  let activeClearJob = '';
  async function clearRetentionCategory(category, button) {
    if (activeClearJob) {
      toast(ui('Outra limpeza está em execução.', 'Another cleanup is running.'), 'error');
      return;
    }
    let preview;
    try {
      preview = await api('/api/retention/clear/' + encodeURIComponent(category) + '/preview');
    } catch (err) { toast(String(err?.message || err), 'error'); return; }
    if (preview.pending_messages) {
      toast(ui('Há mensagens TX pendentes; conclua-as antes de limpar.', 'Pending TX messages must finish before clearing.'), 'error');
      return;
    }
    const choice = retentionCategories.find(row => row[0] === category);
    const label = choice ? ui(choice[1], choice[2]) : category;
    const count = Number(preview.count || 0).toLocaleString(currentLocale());
    if (!window.confirm(ui(
      'Eliminar TODOS os ' + count + ' registros da categoria ' + label + '? Esta operação não pode ser desfeita. Recomenda-se backup do SQLite. As demais categorias e políticas de retenção serão preservadas.',
      'Permanently delete ALL ' + count + ' records from ' + label + '? This cannot be undone. Back up SQLite first. Other categories and retention rules are preserved.'
    ))) return;
    if (window.prompt(ui('Para confirmar, digite exatamente: ', 'To confirm, type exactly: ') + category) !== category) return;
    button.disabled = true;
    const status = $('#retentionResultStatus');
    try {
      const job = await api('/api/retention/clear/' + encodeURIComponent(category), {
        method:'POST',
        headers:{'Content-Type':'application/json','X-PT2VHF-Operation':'category-clear'},
        body:JSON.stringify({confirmation:'CLEAR:' + category}),
        timeoutMs: 15000
      });
      activeClearJob = String(job.job_id || '');
      let snapshot = job;
      while (['queued','running'].includes(String(snapshot.status || ''))) {
        if (status) status.textContent = ui('Limpando ', 'Clearing ') + label + ': ' +
          Number(snapshot.deleted || 0).toLocaleString(currentLocale()) + ' / ' + count +
          ' · ' + ui('Aguarde…', 'Please wait…');
        await new Promise(resolve => setTimeout(resolve, 800));
        snapshot = await api('/api/retention/clear/jobs/' + encodeURIComponent(activeClearJob),
          { timeoutMs: 15000 });
      }
      if (snapshot.status === 'error') throw Error(snapshot.error || 'Erro ao limpar a categoria.');
      if (status) status.textContent = label + ': ' +
        Number(snapshot.deleted || 0).toLocaleString(currentLocale()) + ' ' +
        ui('registros removidos.', 'records removed.');
      await loadRetentionInfo();
      state.topologyStatsLastGood = null;
      if (state.activeTab === 'analysis') void refreshTopologyAnalysis();
      if (state.activeTab === 'map') { void loadMapData(); void loadTopology(); }
    } catch (err) {
      toast(String(err?.message || err), 'error');
      if (status) status.textContent = String(err?.message || err);
    } finally {
      activeClearJob = '';
      button.disabled = false;
    }
  }

  document.addEventListener('click', event => {
    const button = event.target.closest('[data-retention-clear-category]');
    if (!button) return;
    event.preventDefault();
    void clearRetentionCategory(button.dataset.retentionClearCategory, button);
  });

  $('#saveRetentionPolicy')?.addEventListener('click', async () => {
    try {
      const answer = await api('/api/retention', {
        method: 'POST', headers: { 'Content-Type':'application/json' },
        body: JSON.stringify(retentionFormPayload())
      });
      if ($('#retentionResultStatus')) $('#retentionResultStatus').textContent =
        ui('Políticas de retenção salvas. Limpeza automática conforme ativação.', 'Retention settings saved.');
      await loadRetentionInfo();
    } catch (err) { toast(String(err?.message || err), 'error'); }
  });

  $('#applyRetentionNow')?.addEventListener('click', async () => {
    if (!window.confirm(ui(
      'Eliminar agora os registros expirados pelas políticas selecionadas? Salve as alterações antes de continuar. Enlaces RF permanentes serão preservados.',
      'Delete expired records using the saved policies? Save settings first. Permanent RF links are preserved.'
    ))) return;
    try {
      const answer = await api('/api/retention/apply', {
        method:'POST', headers:{'Content-Type':'application/json'},
        body:JSON.stringify({confirm:true})
      });
      if ($('#retentionResultStatus')) $('#retentionResultStatus').textContent =
        ui('Registros removidos nesta passagem: ', 'Records removed this cycle: ') + Number(answer.deleted || 0);
      await loadRetentionInfo();
    } catch (err) { toast(String(err?.message || err), 'error'); }
  });

  function renderDatabaseCheck(report = {}) {
    const box = $('#databaseCheckResult');
    if (!box) return;
    const stats = report.stats || {};
    const size = stats.size_bytes ? (stats.size_bytes / 1048576).toFixed(1) + ' MB' : '';
    const items = (report.checks || []).map(item =>
      `<li data-status="${escapeHtml(item.status)}"><strong>${escapeHtml(item.label)}:</strong> ${escapeHtml(item.detail)}</li>`).join('');
    const title = report.error ? ui('Falha na verificação: ', 'Check failed: ') + report.error
      : report.status === 'error' ? ui('Problemas encontrados no banco', 'Database problems found')
      : report.status === 'warning' ? ui('Banco utilizável, com avisos', 'Database usable, with warnings')
      : ui('Banco em ordem', 'Database OK');
    const extra = report.repaired ? ` — ${ui('estrutura reparada; eventos preenchidos', 'structure repaired; events filled')}: ${Number(report.backfilled_events || 0)}` : '';
    box.dataset.status = report.error ? 'error' : (report.status || 'ok');
    box.innerHTML = `<strong>${escapeHtml(title)}</strong>${escapeHtml(extra)}<div><small>${escapeHtml([stats.path, size, stats.journal_mode].filter(Boolean).join(' · '))}</small></div><ul>${items}</ul>`;
    box.classList.remove('hidden');
    $('#repairDatabaseButton')?.classList.toggle('hidden', !report.can_repair);
  }

  $('#checkDatabaseButton')?.addEventListener('click', async event => {
    const button = event.currentTarget;
    button.disabled = true;
    try { renderDatabaseCheck(await api('/api/database/check', {timeoutMs: 180000})); }
    catch (err) { renderDatabaseCheck({error: String(err?.message || err)}); }
    finally { button.disabled = false; }
  });

  $('#repairDatabaseButton')?.addEventListener('click', async event => {
    if (!window.confirm(ui(
      'Recriar tabelas, colunas e índices ausentes e preencher a posição dos eventos de enlace? Nenhum registro é apagado.',
      'Recreate missing tables, columns and indexes and fill link event positions? No record is deleted.'
    ))) return;
    const button = event.currentTarget;
    button.disabled = true;
    try {
      renderDatabaseCheck(await api('/api/database/repair', {
        method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({confirm:true}), timeoutMs: 600000
      }));
    } catch (err) { renderDatabaseCheck({error: String(err?.message || err)}); }
    finally { button.disabled = false; }
  });

  $('#resetRetentionPolicy')?.addEventListener('click', async () => {
    if (!window.confirm(ui('Restaurar os padrões de retenção? A limpeza automática ficará desligada até confirmação.',
                           'Restore retention defaults? Automatic cleanup will be disabled.'))) return;
    try {
      await api('/api/retention/reset', {method:'POST'});
      await loadRetentionInfo();
    } catch (err) { toast(String(err?.message || err), 'error'); }
  });

  $('#testLanAccessButton')?.addEventListener('click', async () => {
    try {
      const info = await api('/api/local-interface/test');
      const lines = [info.message, 'bind=' + info.actual_bind_host,
        'IP LAN=' + (info.lan_ip || '-'), 'porta=' + info.port,
        'LAN socket=' + (info.listening_lan ? 'OK' : 'FALHA'),
        'Firewall=' + (info.windows_firewall_rule === true ? 'OK' : 'não confirmado'),
        'URLs para teste remoto: ' + (info.lan_urls || []).join(' | '),
        'Teste a partir de OUTRO computador: ' + (info.remote_test_urls || []).join(' | '),
        info.external_access_confirmed ? 'Acesso remoto confirmado: ' +
          (info.last_remote_access?.address || '') : 'Acesso externo ainda não confirmado'];
      if ($('#lanAccessStatus')) $('#lanAccessStatus').textContent = lines.join(' · ');
    } catch (err) { toast(String(err?.message || err), 'error'); }
  });

  $('#lanFirewallButton')?.addEventListener('click', async () => {
    if (!window.confirm(ui(
      'Autorizar a porta Web do PT2VHF somente para computadores da rede local? O Windows solicitará confirmação de administrador. Evite redes Wi-Fi públicas.',
      'Allow PT2VHF web access only from your local subnet? Windows will ask for administrator approval. Avoid public Wi-Fi.'
    ))) return;
    try {
      const result = await api('/api/local-interface/firewall/allow', { method: 'POST' });
      toast(result?.requested
        ? ui('Confirme o UAC e clique em Testar bind LAN para verificar a liberação.', 'Approve UAC and click Test LAN to verify the firewall rule.')
        : ui('Regra de firewall processada.', 'Firewall rule processed.'), 'ok');
      setTimeout(() => { void refreshStatus(); }, 1800);
    } catch (err) {
      toast(String(err?.message || err || ui('Falha ao configurar firewall.', 'Failed to configure firewall.')), 'error');
    }
  });

  async function refreshStatus() {
    try {
      const s = await api('/api/status');
      state.connected = !!s.connected;
      state.connectionWanted = !!s.wanted;
      renderConnectionControl(s);
      if (!s.connected && !s.wanted && s.last_error && s.last_error !== state.lastConnectionErrorShown) {
        state.lastConnectionErrorShown = s.last_error;
        toast(ui('Falha na conexão APRS-IS: ', 'APRS-IS connection failed: ') + s.last_error, 'error');
      }
      if (s.connected) state.lastConnectionErrorShown = '';
      const localInfo = s.local_interface || {};
      const webAccess = updateWebAccessStatus(localInfo);
      if (!state.localInterfaceAnnounced && webAccess.shareUrl) {
        state.localInterfaceAnnounced = true;
        toast(
          `${webAccess.scope === 'lan' ? ui('Web LAN', 'Web LAN') : ui('Interface local', 'Local interface')}: ${webAccess.compact}`,
          'ok'
        );
      }

      const stationCount = Number(s.stations || 0);
      const messageCount = Number(s.messages || 0);
      const packetCount = Number(s.packets_received || 0);
      updateTrafficActivityIndicator(s);
      if ($('#headerStationCount')) $('#headerStationCount').textContent = stationCount.toLocaleString('pt-BR');
      if ($('#headerPacketCount')) $('#headerPacketCount').textContent = packetCount.toLocaleString('pt-BR');
      if ($('#stationTotalCount')) $('#stationTotalCount').textContent = stationCount.toLocaleString('pt-BR');
      if ($('#messageTotalCount')) $('#messageTotalCount').textContent = messageCount.toLocaleString('pt-BR');
    } catch (_) {}
  }

  $('#connectButton').addEventListener('click', async () => {
    if (state.connectionActionBusy) return;
    const button = $('#connectButton');
    const action = button?.dataset.action || (state.connected || state.connectionWanted ? 'disconnect' : 'connect');
    try {
      state.connectionActionBusy = true;
      if (button) button.disabled = true;
      const actionText = $('#connectionControlAction');
      if (actionText) actionText.textContent = ui('Aguarde…', 'Please wait…');

      if (action === 'disconnect') {
        await api('/api/disconnect', { method: 'POST' });
      } else {
        const missing = missingRequiredStationFields();
        if (missing.length) {
          showRequiredFieldsModal(missing);
          return;
        }
        if (!validateCallsignField()) {
          const invalidCall = requiredStationDefinitions().find(item => item.key === 'callsign');
          showRequiredFieldsModal(invalidCall ? [invalidCall] : []);
          $('#callsignInput')?.reportValidity();
          return;
        }
        await api('/api/connect', { method: 'POST' });
      }
    } catch (err) {
      if (/Preencha os campos obrigatórios/i.test(String(err.message || ''))) {
        showRequiredFieldsModal(missingRequiredStationFields());
      } else {
        toast(err.message, 'error');
      }
    } finally {
      state.connectionActionBusy = false;
      await refreshStatus();
    }
  });

  function setupSortableTable(tableId, datasetName, renderFn) {
    const table = document.getElementById(tableId);
    table.querySelectorAll('th[data-key]').forEach(th => th.addEventListener('click', () => {
      const current = state.sort[datasetName];
      const key = th.dataset.key;
      const type = th.dataset.type || 'text';
      state.sort[datasetName] = {
        key,
        type,
        dir: current.key === key && current.dir === 'asc' ? 'desc' : 'asc'
      };
      if (datasetName === 'stations') {
        state.stationDisplayOrder = [];
        const mode = $('#stationSortMode');
        if (mode && [...mode.options].some(option => option.value === key)) mode.value = key;
      }
      renderFn();
    }));
  }

  function sortedData(items, spec) {
    const factor = spec.dir === 'asc' ? 1 : -1;
    return [...items].sort((a, b) => {
      let av = a[spec.key], bv = b[spec.key];
      const aEmpty = av === null || av === undefined || av === '';
      const bEmpty = bv === null || bv === undefined || bv === '';
      if (aEmpty && bEmpty) return 0;
      if (aEmpty) return 1;
      if (bEmpty) return -1;
      if (spec.type === 'number') return (Number(av) - Number(bv)) * factor;
      return String(av).localeCompare(String(bv), currentLocale(), { numeric: true, sensitivity: 'base' }) * factor;
    });
  }

  function updateSortIndicators(tableId, spec) {
    const table = document.getElementById(tableId);
    table.querySelectorAll('th[data-key]').forEach(th => {
      th.querySelector('.sort-indicator').textContent = th.dataset.key === spec.key ? (spec.dir === 'asc' ? '▲' : '▼') : '';
    });
  }

  async function loadMessages(options = {}) {
    try {
      const viewport = $('.messages-table-wrap');
      const previousScrollTop = viewport?.scrollTop || 0;
      const distanceFromBottom = viewport
        ? Math.max(0, viewport.scrollHeight - viewport.scrollTop - viewport.clientHeight)
        : 0;
      const atNewest = distanceFromBottom <= 18;

      const thread = $('#conversationMessages');
      const previousThreadScrollTop = thread?.scrollTop || 0;
      const threadDistanceFromBottom = thread
        ? Math.max(0, thread.scrollHeight - thread.scrollTop - thread.clientHeight)
        : 0;
      const threadAtNewest = threadDistanceFromBottom <= 18;

      const filter = $('#messageFilter').value.trim();
      const mine = state.myMessagesOnly ? '&mine=1' : '';
      state.messages = await api(`/api/messages?q=${encodeURIComponent(filter)}${mine}`);
      renderMessages();
      updateUnread();

      if (!state.groupMessages && viewport && state.sort.messages.key === 'timestamp' && state.sort.messages.dir === 'asc') {
        if (options.scrollToNewest || atNewest) viewport.scrollTop = viewport.scrollHeight;
        else viewport.scrollTop = previousScrollTop;
      }

      if (state.groupMessages && thread) {
        if (options.scrollToNewest || threadAtNewest) thread.scrollTop = thread.scrollHeight;
        else thread.scrollTop = previousThreadScrollTop;
      }
    } catch (err) { console.warn(err); }
  }

  function messageTypeLabel(type) {
    if (type === 'bulletin') return '<span class="message-type-badge bulletin">Boletim</span>';
    if (type === 'group_bulletin') return '<span class="message-type-badge group-bulletin">Grupo</span>';
    return '<span class="message-type-badge message">Mensagem</span>';
  }

  function messageStatusLabel(status) {
    if (status === 'ACK') return 'Lido';
    if (status === 'REJ') return 'Rejeitada';
    if (status === 'Cancelada') return ui('Cancelada', 'Cancelled');
    return status || '';
  }

  // v1.15.9 (sugestão PU2MUS): mostra em qual tentativa está a mensagem enviada sem ACK.
  function isRetryPendingMessage(message) {
    return message?.direction === 'out' && message?.message_type === 'message'
      && ['Enviada', 'Reenviada'].includes(String(message.status || ''));
  }
  function messageAttemptsHtml(message) {
    if (!isRetryPendingMessage(message)) return '';
    const max = Math.max(0, Number(state.currentConfig?.message_retry_attempts || 0));
    const used = Math.min(max, Number(message.retry_count || 0));
    const text = `${ui('tentativa', 'attempt')} ${used + 1}/${max + 1}`;
    return `<span class="message-attempts" title="${escapeHtml(ui('Botão direito: cancelar o reenvio', 'Right-click: cancel retries'))}">${escapeHtml(text)}</span>`;
  }

  function messageTransportLabel(message) {
    if (message?.direction !== 'out') return '';
    const medium = String(message?.tx_medium || '').toUpperCase();
    const path = String(message?.tx_path || '').trim();
    if (medium === 'RF') return path ? `RF · ${path}` : ui('RF direto', 'Direct RF');
    if (medium === 'APRS-IS') return path ? `APRS-IS · ${path}` : 'APRS-IS';
    return '';
  }

  function messageGroupSummary(message) {
    const groupId = String(message?.message_group_id || '');
    const total = Number(message?.part_count || 0);
    if (!groupId || total <= 1) return '';
    const latestByPart = new Map();
    for (const row of state.messages) {
      if (String(row.message_group_id || '') !== groupId || row.direction !== 'out') continue;
      const part = Number(row.part_index || 0);
      if (!part) continue;
      const current = latestByPart.get(part);
      if (!current || Number(row.id || 0) > Number(current.id || 0)) latestByPart.set(part, row);
    }
    const rows = [...latestByPart.values()];
    const ack = rows.filter(row => row.status === 'ACK').length;
    const rej = rows.filter(row => row.status === 'REJ').length;
    if (ack >= total) return ui('Todas confirmadas', 'All confirmed');
    if (rej) return ui(`${ack}/${total} confirmadas · ${rej} rejeitada(s)`, `${ack}/${total} confirmed · ${rej} rejected`);
    return ui(`${ack}/${total} confirmadas`, `${ack}/${total} confirmed`);
  }

  function retryButtonHtml(message) {
    if (message?.direction !== 'out' || message?.message_type !== 'message') return '';
    if (['ACK', 'Substituída por retry', 'Cancelada'].includes(String(message.status || ''))) return '';
    const max = Number(state.currentConfig?.message_retry_attempts || 0);
    const used = Number(message.retry_count || 0);
    if (max <= 0 || used >= max) return '';
    return `<button type="button" class="btn secondary message-retry-button" data-retry-row-id="${Number(message.id)}" title="${escapeHtml(ui('Reenviar esta parte', 'Retry this part'))}">↻ ${escapeHtml(ui('Retry', 'Retry'))}</button>`;
  }
  function isTelemetryMessage(message) {
    const text = String(message?.message || '').trim().toUpperCase();
    if (!text) return false;
    return /^(?:PARM|UNIT|EQNS|BITS)\./.test(text)
      || /^T#\d{3}(?:,|$)/.test(text);
  }

  function isUnreadPersonalMessage(message) {
    if (!message || message.direction !== 'in' || message.message_type !== 'message' || message.read_at) return false;
    const own = normalizedCall(state.ownCallsign);
    return !own || normalizedCall(message.to_call) === own;
  }

  function messageContentCategory(message) {
    if (isTelemetryMessage(message)) return 'telemetry';
    const type = String(message?.message_type || 'message');
    if (type === 'group_bulletin') return 'group';
    if (type === 'bulletin' || type === 'announcement') return 'bulletin';
    return 'message';
  }

  function messageContentCategoryEnabled(message) {
    const category = messageContentCategory(message);
    if (category === 'telemetry') return !!state.showTelemetryMessages;
    if (category === 'group') return !!state.showGroupMessages;
    if (category === 'bulletin') return !!state.showBulletinMessages;
    return !!state.showNormalMessages;
  }

  function messageRelevantStations(message) {
    const own = normalizedCall(state.ownCallsign);
    const calls = [normalizedCall(message?.from_call), normalizedCall(message?.to_call)]
      .filter(call => call && call !== own && !/^BLN[A-Z0-9]{0,6}$/.test(call));
    const unique = [...new Set(calls)];
    const catalog = state.stationCatalog.length ? state.stationCatalog : state.stations;
    return unique
      .map(call => catalog.find(station => normalizedCall(station.callsign) === call))
      .filter(Boolean);
  }

  function messageMatchesStationView(message) {
    // v1.14.59: o "Ver" é compartilhado com o mapa; desmarcar estações para
    // enxergar enlaces não pode esconder mensagens trocadas com a própria estação.
    const own = normalizedCall(state.ownCallsign);
    if (own && [normalizedCall(message?.from_call), normalizedCall(message?.to_call)].includes(own)) return true;
    const stations = messageRelevantStations(message);
    if (!stations.length) return true;
    return stations.some(stationMatchesViewFilter);
  }

  function visibleMessages() {
    let rows = state.messages.filter(message => messageContentCategoryEnabled(message) && messageMatchesStationView(message));
    if (state.unreadMessagesOnly) rows = rows.filter(isUnreadPersonalMessage);
    return rows;
  }

  function normalizedCall(value) {
    return String(value || '').trim().toUpperCase();
  }

  function isFavorite(callsign) {
    return state.favoriteCallsigns.has(normalizedCall(callsign));
  }

  function favoriteStarHtml(callsign, compact = true) {
    const call = normalizedCall(callsign);
    if (!call) return '';
    const favorite = isFavorite(call);
    return `<button type="button" class="favorite-star${favorite ? ' is-favorite' : ''}${compact ? ' compact-star' : ''}" data-favorite-callsign="${escapeHtml(call)}" aria-pressed="${favorite ? 'true' : 'false'}" title="${escapeHtml(favorite ? ui('Remover dos favoritos', 'Remove from favorites') : ui('Adicionar aos favoritos', 'Add to favorites'))}">${favorite ? '★' : '☆'}</button>`;
  }

  function callsignButtonHtml(callsign, otherCall = '') {
    const call = normalizedCall(callsign);
    if (!call) return '';
    return `${favoriteStarHtml(call)}<button type="button" class="callsign-link message-callsign-link" data-callsign="${escapeHtml(call)}" data-other-call="${escapeHtml(normalizedCall(otherCall))}">${escapeHtml(call)}</button>`;
  }

  function resolveMessageContact(message) {
    if (!message || message.message_type !== 'message') return '';
    const from = normalizedCall(message.from_call);
    const to = normalizedCall(message.to_call);
    const own = normalizedCall(state.ownCallsign);

    if (own) {
      if (from === own && to && to !== own) return to;
      if (to === own && from && from !== own) return from;
    }
    return message.direction === 'out' ? (to || from) : (from || to);
  }

  function selectMessageRecipient(callsign, fallbackCall = '') {
    const own = normalizedCall(state.ownCallsign);
    let destination = normalizedCall(callsign);
    const fallback = normalizedCall(fallbackCall);

    if (destination && own && destination === own && fallback && fallback !== own) {
      destination = fallback;
    }
    if (!destination || (own && destination === own)) {
      toast('Não foi possível determinar outro indicativo para responder.', 'error');
      return;
    }

    $('#messageType').value = 'message';
    updateMessageComposerMode();
    $('#messageTo').value = destination;
    if (state.groupMessages) {
      state.selectedConversation = destination;
      renderGroupedMessages();
    }
    $('#messageText').focus();
  }

  function conversationItems() {
    const conversations = new Map();

    for (const message of visibleMessages()) {
      if (message.message_type !== 'message') continue;
      const contact = resolveMessageContact(message);
      if (!contact) continue;
      if (!conversations.has(contact)) {
        conversations.set(contact, { contact, messages: [], unread: 0, last: null });
      }
      const item = conversations.get(contact);
      item.messages.push(message);
      if (!item.last || Number(message.id || 0) > Number(item.last.id || 0)) item.last = message;
      if (isUnreadPersonalMessage(message)) item.unread += 1;
    }

    const factor = state.conversationSort === 'asc' ? 1 : -1;
    return [...conversations.values()]
      .map(item => ({
        ...item,
        messages: item.messages.sort((a, b) => {
          const time = String(a.timestamp || '').localeCompare(String(b.timestamp || ''));
          return time || (Number(a.id || 0) - Number(b.id || 0));
        })
      }))
      .filter(item => !state.unreadMessagesOnly || item.unread > 0)
      .sort((a, b) => {
        if (state.conversationSortKey === 'date') {
          const timeDelta = String(a.last?.timestamp || '').localeCompare(String(b.last?.timestamp || '')) * factor;
          if (timeDelta) return timeDelta;
        } else {
          const senderDelta = a.contact.localeCompare(b.contact, currentLocale(), { numeric:true, sensitivity:'base' }) * factor;
          if (senderDelta) return senderDelta;
        }
        const favoriteDelta = Number(isFavorite(b.contact)) - Number(isFavorite(a.contact));
        if (favoriteDelta) return favoriteDelta;
        return a.contact.localeCompare(b.contact, currentLocale(), { numeric:true, sensitivity:'base' });
      });
  }

  function renderGroupedMessages() {
    const conversations = conversationItems();
    const list = $('#conversationList');
    const empty = $('#conversationThreadEmpty');
    const content = $('#conversationThreadContent');
    const recipientButton = $('#conversationRecipientButton');
    const thread = $('#conversationMessages');

    if (!conversations.length) {
      list.innerHTML = `<div class="conversation-list-empty">${state.unreadMessagesOnly ? ui('Nenhuma mensagem não lida.', 'No unread messages.') : ui('Nenhuma conversa individual para os filtros atuais.', 'No individual conversations for the current filters.')}</div>`;
      state.selectedConversation = '';
      empty.classList.remove('hidden');
      content.classList.add('hidden');
      return;
    }

    const composerDestination = normalizedCall($('#messageTo')?.value);
    const own = normalizedCall(state.ownCallsign);
    const destinationConversation = composerDestination && (!own || composerDestination !== own)
      ? conversations.find(item => item.contact === composerDestination)
      : null;

    if (composerDestination && (!own || composerDestination !== own)) {
      state.selectedConversation = destinationConversation ? composerDestination : '';
    } else if (!state.selectedConversation || !conversations.some(item => item.contact === state.selectedConversation)) {
      state.selectedConversation = conversations[0].contact;
    }

    list.innerHTML = conversations.map(item => {
      const selected = item.contact === state.selectedConversation ? ' selected' : '';
      return `<div class="conversation-item${selected}" data-conversation-contact="${escapeHtml(item.contact)}" role="button" tabindex="0">
        <span class="conversation-item-top">
          <strong>${favoriteStarHtml(item.contact)}${escapeHtml(item.contact)}</strong>
          <span>${escapeHtml(fmtDate(item.last?.timestamp))}</span>
        </span>
        <span class="conversation-item-bottom">
          <span>${escapeHtml(item.last?.message || '')}</span>
          ${item.unread ? `<span class="conversation-unread">${item.unread}</span>` : ''}
        </span>
      </div>`;
    }).join('');

    const selected = conversations.find(item => item.contact === state.selectedConversation);
    if (!selected) {
      const destination = normalizedCall($('#messageTo')?.value);
      empty.textContent = destination
        ? ui(`Novo destinatário: ${destination}. Ainda não há conversa registrada com este indicativo.`, `New recipient: ${destination}. There is no recorded conversation with this callsign yet.`)
        : ui('Selecione uma conversa ou informe um destinatário.', 'Select a conversation or enter a recipient.');
      empty.classList.remove('hidden');
      content.classList.add('hidden');
      return;
    }

    empty.classList.add('hidden');
    content.classList.remove('hidden');
    recipientButton.textContent = selected.contact;
    recipientButton.dataset.callsign = selected.contact;
    thread.innerHTML = selected.messages.map(message => {
      const direction = message.direction === 'out' ? 'out' : 'in';
      const status = messageStatusLabel(message.status);
      return `<div class="chat-bubble-row ${direction}" data-message-id="${Number(message.id || 0)}">
        <div class="chat-bubble">
          <div class="chat-bubble-text" translate="no">${escapeHtml(message.message || '')}</div>
          <div class="chat-bubble-meta">
            <span>${escapeHtml(fmtDate(message.timestamp))}</span>
            ${messageTransportLabel(message) ? `<span class="message-transport-badge">${escapeHtml(messageTransportLabel(message))}</span>` : ''}
            ${status ? `<span class="${message.status === 'ACK' ? 'status-ack' : message.status === 'REJ' ? 'status-rej' : ''}">${escapeHtml(status)}</span>` : ''}
            ${messageAttemptsHtml(message)}
            ${messageGroupSummary(message) ? `<span class="message-group-status">${escapeHtml(messageGroupSummary(message))}</span>` : ''}
            ${retryButtonHtml(message)}
          </div>
        </div>
      </div>`;
    }).join('');
  }

  // v1.15.9 (sugestão PU2MUS): a atualização periódica não redesenha a lista enquanto
  // o operador seleciona texto de uma mensagem ou usa o menu do botão direito.
  function messageInteractionActive() {
    if (state.messageMenuOpen) return true;
    const selection = window.getSelection?.();
    if (!selection || selection.isCollapsed || !String(selection).trim()) return false;
    const node = selection.anchorNode;
    const el = node && (node.nodeType === 1 ? node : node.parentElement);
    return !!el?.closest?.('#messagesTable, #conversationMessages');
  }
  document.addEventListener('selectionchange', () => {
    if (state.messagesRenderPending && !messageInteractionActive()) {
      state.messagesRenderPending = false;
      renderMessages();
    }
  });

  function renderMessages() {
    if (messageInteractionActive()) { state.messagesRenderPending = true; return; }
    const tableWrap = $('.messages-table-wrap');
    const groupedView = $('#groupedMessagesView');
    tableWrap?.classList.toggle('hidden', state.groupMessages);
    groupedView?.classList.toggle('hidden', !state.groupMessages);

    if (state.groupMessages) {
      renderGroupedMessages();
      return;
    }

    const spec = state.sort.messages;
    const rows = sortedData(visibleMessages(), spec);
    if (!rows.length) {
      const hiddenByView = state.messages.filter(m => messageContentCategoryEnabled(m) && !messageMatchesStationView(m)).length;
      const hiddenNote = hiddenByView ? ' ' + ui(
        `${hiddenByView} mensagem(ns) oculta(s) pelo filtro Ver (compartilhado com o mapa e com Estações).`,
        `${hiddenByView} message(s) hidden by the View filter (shared with the map and Stations).`) : '';
      $('#messagesTable tbody').innerHTML = `<tr class="message-empty"><td colspan="6">${state.unreadMessagesOnly ? escapeHtml(ui('Nenhuma mensagem não lida.', 'No unread messages.')) : escapeHtml(ui('Nenhuma mensagem para os filtros atuais.', 'No messages for the current filters.') + hiddenNote)}</td></tr>`;
      updateSortIndicators('messagesTable', spec);
      return;
    }
    $('#messagesTable tbody').innerHTML = rows.map(m => `
      <tr data-message-id="${Number(m.id || 0)}" class="${m.status === 'ACK' ? 'message-row-ack ' : m.status === 'REJ' ? 'message-row-rej ' : ''}${isUnreadPersonalMessage(m) ? 'message-row-unread' : ''}">
        <td class="${m.direction === 'in' ? 'direction-in' : 'direction-out'}">${callsignButtonHtml(m.from_call, m.to_call)}</td>
        <td>${callsignButtonHtml(m.to_call, m.from_call)}</td>
        <td>${messageTypeLabel(m.message_type)}</td>
        <td translate="no">${escapeHtml(m.message)}</td>
        <td>${escapeHtml(fmtDate(m.timestamp))}</td>
        <td class="${m.status === 'ACK' ? 'status-ack' : m.status === 'REJ' ? 'status-rej' : ''}">
          ${escapeHtml(messageStatusLabel(m.status))}
          ${messageAttemptsHtml(m)}
          ${messageTransportLabel(m) ? `<span class="message-transport-badge">${escapeHtml(messageTransportLabel(m))}</span>` : ''}
          ${messageGroupSummary(m) ? `<span class="message-group-status">${escapeHtml(messageGroupSummary(m))}</span>` : ''}
          ${retryButtonHtml(m)}
        </td>
      </tr>`).join('');
    updateSortIndicators('messagesTable', spec);
  }

  const loadMessagesDebounced = debounce(() => loadMessages({ scrollToNewest: true }), 250);
  $('#messageFilter').addEventListener('input', loadMessagesDebounced);

  function readMessageContentFilters() {
    try {
      const stored = JSON.parse(localStorage.getItem('pt2vhf_message_content_filters_v2') || 'null');
      if (stored && typeof stored === 'object') {
        return {
          message: stored.message !== false,
          bulletin: stored.bulletin !== false,
          group: stored.group !== false,
          telemetry: stored.telemetry === true,
        };
      }
    } catch (_) {}

    const oldTelemetry = localStorage.getItem('pt2vhf_hide_telemetry');
    const oldMessage = localStorage.getItem('pt2vhf_show_normal_messages');
    const oldBulletin = localStorage.getItem('pt2vhf_show_bulletin_messages');
    return {
      message: oldMessage === null ? true : oldMessage !== '0',
      bulletin: oldBulletin === null ? true : oldBulletin !== '0',
      group: oldBulletin === null ? true : oldBulletin !== '0',
      telemetry: oldTelemetry === '0',
    };
  }

  function currentMessageContentFilters() {
    return {
      message: !!state.showNormalMessages,
      bulletin: !!state.showBulletinMessages,
      group: !!state.showGroupMessages,
      telemetry: !!state.showTelemetryMessages,
    };
  }

  function persistMessageContentFilters() {
    localStorage.setItem('pt2vhf_message_content_filters_v2', JSON.stringify(currentMessageContentFilters()));
    state.hideTelemetryMessages = !state.showTelemetryMessages;
    localStorage.setItem('pt2vhf_hide_telemetry', state.hideTelemetryMessages ? '1' : '0');
    localStorage.setItem('pt2vhf_show_normal_messages', state.showNormalMessages ? '1' : '0');
    localStorage.setItem('pt2vhf_show_bulletin_messages', state.showBulletinMessages && state.showGroupMessages ? '1' : '0');
  }

  function updateMessageContentFilterUi() {
    const values = currentMessageContentFilters();
    for (const input of $$('#messageContentFilterMenu [data-message-content-filter]')) {
      input.checked = !!values[input.dataset.messageContentFilter];
    }
    const active = Object.values(values).filter(Boolean).length;
    const button = $('#messageContentFilterButton');
    if (button) {
      button.textContent = `${ui('Conteúdo', 'Content')} ${active}/4 ▾`;
      button.classList.toggle('active-filter', active < 4);
      button.title = active === 4
        ? ui('Todas as categorias de conteúdo estão visíveis.', 'All content categories are visible.')
        : ui(`${active} de 4 categorias de conteúdo visíveis.`, `${active} of 4 content categories visible.`);
    }
  }

  function applyMessageContentFilterValue(key, enabled) {
    const value = !!enabled;
    if (key === 'message') state.showNormalMessages = value;
    else if (key === 'bulletin') state.showBulletinMessages = value;
    else if (key === 'group') state.showGroupMessages = value;
    else if (key === 'telemetry') state.showTelemetryMessages = value;
    persistMessageContentFilters();
    updateMessageContentFilterUi();
    renderMessages();
    updateUnread();
  }

  function setAllMessageContentFilters(enabled) {
    const value = !!enabled;
    state.showNormalMessages = value;
    state.showBulletinMessages = value;
    state.showGroupMessages = value;
    state.showTelemetryMessages = value;
    persistMessageContentFilters();
    updateMessageContentFilterUi();
    renderMessages();
    updateUnread();
  }

  const contentFilters = readMessageContentFilters();
  state.showNormalMessages = contentFilters.message;
  state.showBulletinMessages = contentFilters.bulletin;
  state.showGroupMessages = contentFilters.group;
  state.showTelemetryMessages = contentFilters.telemetry;
  state.hideTelemetryMessages = !state.showTelemetryMessages;
  state.groupMessages = localStorage.getItem('pt2vhf_group_messages') === '1';
  persistMessageContentFilters();
  updateMessageContentFilterUi();

  $('#messageContentFilterMenu')?.addEventListener('change', event => {
    const input = event.target.closest('[data-message-content-filter]');
    if (!input) return;
    applyMessageContentFilterValue(String(input.dataset.messageContentFilter || ''), input.checked);
  });

  $('#messageContentSelectAllButton')?.addEventListener('click', event => {
    event.preventDefault();
    event.stopPropagation();
    setAllMessageContentFilters(true);
  });

  $('#messageContentClearAllButton')?.addEventListener('click', event => {
    event.preventDefault();
    event.stopPropagation();
    setAllMessageContentFilters(false);
  });

  function updateGroupMessagesButton() {
    const btn = $('#groupMessagesButton');
    if (!btn) return;
    btn.classList.toggle('active-filter', state.groupMessages);
    btn.setAttribute('aria-pressed', state.groupMessages ? 'true' : 'false');
    btn.textContent = state.groupMessages
      ? ui('✓ Agrupado por remetente', '✓ Grouped by sender')
      : ui('Agrupar por remetente', 'Group by sender');
  }

  $('#groupMessagesButton')?.addEventListener('click', () => {
    state.groupMessages = !state.groupMessages;
    localStorage.setItem('pt2vhf_group_messages', state.groupMessages ? '1' : '0');
    updateGroupMessagesButton();
    renderMessages();
    const viewport = state.groupMessages ? $('#conversationMessages') : $('.messages-table-wrap');
    if (viewport) viewport.scrollTop = viewport.scrollHeight;
  });

  $('#conversationList')?.addEventListener('click', async event => {
    if (event.target.closest('.favorite-star')) return;
    const item = event.target.closest('[data-conversation-contact]');
    if (!item) return;
    state.selectedConversation = normalizedCall(item.dataset.conversationContact);
    if (state.selectedConversation) {
      $('#messageType').value = 'message';
      updateMessageComposerMode();
      $('#messageTo').value = state.selectedConversation;
      try {
        await api('/api/messages/conversation/read', {
          method:'POST', headers:{'Content-Type':'application/json'},
          body:JSON.stringify({ contact: state.selectedConversation })
        });
        const now = new Date().toISOString();
        state.messages = state.messages.map(m => (
          isUnreadPersonalMessage(m) && resolveMessageContact(m) === state.selectedConversation
            ? { ...m, read_at: now }
            : m
        ));
      } catch (_) {}
    }
    renderMessages();
    updateUnread();
    const thread = $('#conversationMessages');
    if (thread) thread.scrollTop = thread.scrollHeight;
  });
  $('#conversationList')?.addEventListener('keydown', event => {
    if ((event.key === 'Enter' || event.key === ' ') && event.target.closest('[data-conversation-contact]') && !event.target.closest('.favorite-star')) {
      event.preventDefault();
      event.target.closest('[data-conversation-contact]').click();
    }
  });

  $('#messageTo')?.addEventListener('input', () => {
    if (!state.groupMessages) return;
    const destination = normalizedCall($('#messageTo')?.value);
    const conversations = conversationItems();
    if (destination && conversations.some(item => item.contact === destination)) {
      state.selectedConversation = destination;
    } else if (destination) {
      state.selectedConversation = '';
    }
    renderGroupedMessages();
  });

  $('#messageTo')?.addEventListener('change', () => {
    if (!state.groupMessages) return;
    renderGroupedMessages();
  });

  $('#conversationSortKey')?.addEventListener('change', event => {
    state.conversationSortKey = event.target.value === 'date' ? 'date' : 'sender';
    localStorage.setItem('pt2vhf_conversation_sort_key', state.conversationSortKey);
    renderGroupedMessages();
  });
  if ($('#conversationSortKey')) $('#conversationSortKey').value = state.conversationSortKey;

  $('#conversationSortButton')?.addEventListener('click', () => {
    state.conversationSort = state.conversationSort === 'asc' ? 'desc' : 'asc';
    localStorage.setItem('pt2vhf_conversation_sort', state.conversationSort);
    const indicator = $('#conversationSortIndicator');
    if (indicator) indicator.textContent = state.conversationSort === 'asc' ? '▲' : '▼';
    renderGroupedMessages();
  });
  if ($('#conversationSortIndicator')) $('#conversationSortIndicator').textContent = state.conversationSort === 'asc' ? '▲' : '▼';

  $('#conversationRecipientButton')?.addEventListener('click', event => {
    selectMessageRecipient(event.currentTarget.dataset.callsign || '');
  });

  $('#messagesTable tbody')?.addEventListener('click', async event => {
    if (event.target.closest('.favorite-star')) return;
    const retry = event.target.closest('.message-retry-button');
    if (retry) {
      event.preventDefault();
      event.stopPropagation();
      retryMessagePart(Number(retry.dataset.retryRowId || 0));
      return;
    }
    const button = event.target.closest('.message-callsign-link');
    if (button) {
      event.preventDefault();
      event.stopPropagation();
      selectMessageRecipient(button.dataset.callsign || '', button.dataset.otherCall || '');
      return;
    }
    const row = event.target.closest('tr[data-message-id]');
    if (!row) return;
    const id = Number(row.dataset.messageId || 0);
    const message = state.messages.find(m => Number(m.id || 0) === id);
    if (!isUnreadPersonalMessage(message)) return;
    try {
      await api(`/api/messages/${id}/read`, { method:'POST' });
      message.read_at = new Date().toISOString();
      renderMessages();
      updateUnread();
    } catch (_) {}
  });

  $('#conversationMessages')?.addEventListener('click', event => {
    const retry = event.target.closest('.message-retry-button');
    if (!retry) return;
    event.preventDefault();
    retryMessagePart(Number(retry.dataset.retryRowId || 0));
  });

  // v1.15.9 (sugestão PU2MUS): menu do botão direito nas mensagens.
  async function copyToClipboard(value) {
    try {
      await navigator.clipboard.writeText(value);
    } catch (_) {
      const area = document.createElement('textarea');
      area.value = value; area.setAttribute('readonly', ''); area.style.position = 'fixed'; area.style.opacity = '0';
      document.body.appendChild(area); area.select();
      try { document.execCommand('copy'); } finally { area.remove(); }
    }
    toast(ui('Copiado.', 'Copied.'), 'ok');
  }
  function closeMessageMenu() {
    $('#messageContextMenu')?.remove();
    if (state.messageMenuOpen) {
      state.messageMenuOpen = false;
      if (state.messagesRenderPending) { state.messagesRenderPending = false; renderMessages(); }
    }
  }
  function openMessageMenu(event, message) {
    closeMessageMenu();
    const own = normalizedCall(state.ownCallsign);
    const other = message.direction === 'out' ? message.to_call : message.from_call;
    const items = [['copy-text', ui('Copiar texto', 'Copy text')]];
    if (other && normalizedCall(other) !== own) items.push(['copy-call', `${ui('Copiar indicativo', 'Copy callsign')} (${other})`]);
    if (message.raw) items.push(['copy-raw', ui('Copiar pacote APRS', 'Copy APRS packet')]);
    // v2.0.9 (pedido de usuário): quem participou da entrega da mensagem enviada.
    if (message.direction === 'out' && message.message_type === 'message') {
      items.push(['delivery', ui('Quem participou da entrega', 'Who relayed this message')]);
    }
    if (isRetryPendingMessage(message)) items.push(['cancel', ui('Cancelar reenvio', 'Cancel retries')]);
    if (message.direction === 'out' && message.message_type === 'message' && !['ACK', 'REJ', 'Substituída por retry'].includes(String(message.status || ''))) {
      items.push(['retry', ui('Reenviar agora', 'Resend now')]);
    }
    const menu = document.createElement('div');
    menu.id = 'messageContextMenu';
    menu.className = 'message-context-menu';
    menu.setAttribute('role', 'menu');
    menu.innerHTML = items.map(([action, label]) =>
      `<button type="button" role="menuitem" data-action="${action}">${escapeHtml(label)}</button>`).join('');
    document.body.appendChild(menu);
    const x = Math.min(event.clientX, window.innerWidth - menu.offsetWidth - 8);
    const y = Math.min(event.clientY, window.innerHeight - menu.offsetHeight - 8);
    menu.style.left = `${Math.max(8, x)}px`; menu.style.top = `${Math.max(8, y)}px`;
    state.messageMenuOpen = true;
    menu.addEventListener('click', async click => {
      const action = click.target.closest('button[data-action]')?.dataset.action;
      if (!action) return;
      closeMessageMenu();
      if (action === 'copy-text') await copyToClipboard(String(message.message || ''));
      else if (action === 'copy-call') await copyToClipboard(String(other || ''));
      else if (action === 'copy-raw') await copyToClipboard(String(message.raw || ''));
      else if (action === 'retry') await retryMessagePart(Number(message.id));
      else if (action === 'delivery') await showMessageDelivery(message);
      else if (action === 'cancel') {
        try {
          const result = await api(`/api/messages/${Number(message.id)}/cancel`, { method:'POST' });
          toast(`${ui('Reenvio cancelado.', 'Retries cancelled.')} (${result.cancelled})`, 'ok');
          await loadMessages();
        } catch (err) { toast(err.message, 'error'); }
      }
    });
    menu.querySelector('button')?.focus();
  }
  // v2.0.9: rádios que repetiram (digipeaters) ou levaram à Internet (iGates) a mensagem enviada,
  // tirados só dos pacotes recebidos: ecos da própria mensagem e o ack/rej do destinatário.
  function closeMessageDelivery() { $('#messageDeliveryModal')?.remove(); }
  async function showMessageDelivery(message) {
    let report;
    try {
      report = await api(`/api/messages/${Number(message.id)}/delivery`);
    } catch (err) { toast(err.message, 'error'); return; }
    closeMessageDelivery();
    const roleLabel = role => role === 'igate' ? 'iGate' : ui('Digipeater', 'Digipeater');
    const kindLabel = kind => kind === 'ack' ? ui('ACK do destinatário', 'Recipient ACK')
      : kind === 'rej' ? ui('REJ do destinatário', 'Recipient REJ') : ui('Eco da sua mensagem', 'Echo of your message');
    const people = (report.participants || []).map(p => `<li><strong translate="no">${escapeHtml(p.callsign)}</strong>
        <span>${escapeHtml(p.roles.map(roleLabel).join(' + '))} · ${escapeHtml(uiFmt('{n} pacote(s)', '{n} packet(s)', {n: p.count}))}</span></li>`).join('');
    const rows = (report.evidence || []).map(item => {
      const via = [];
      if (item.digipeaters.length) via.push(`${ui('digipeaters', 'digipeaters')}: ${item.digipeaters.join(' → ')}`);
      else if (item.heard_direct) via.push(ui('ouvido direto, sem digipeater', 'heard direct, no digipeater'));
      if (item.gateway) via.push(`${item.gateway_role === 'igate' ? 'iGate' : ui('servidor APRS-IS', 'APRS-IS server')}: ${item.gateway}`);
      return `<li><div><strong>${escapeHtml(kindLabel(item.kind))}</strong> · ${escapeHtml(item.medium)} · ${escapeHtml(fmtDate(item.timestamp))}</div>
        <div translate="no">${escapeHtml(via.join(' · ') || ui('sem caminho no pacote', 'no path in the packet'))}</div>
        <code translate="no">${escapeHtml(item.raw)}</code></li>`;
    }).join('');
    const empty = ui('Nenhum eco nem confirmação desta mensagem foi recebido, então não há como saber quais rádios a repetiram. Pela Internet, o iGate que transmite no RF não é informado de volta; o ACK do destinatário, quando chega, mostra o caminho de volta.',
      'No echo or acknowledgement of this message was received, so there is no way to tell which radios relayed it. Over the Internet the iGate that transmits it on RF is not reported back; the recipient\'s ACK, when it arrives, shows the return path.');
    const overlay = document.createElement('div');
    overlay.id = 'messageDeliveryModal';
    overlay.className = 'message-alert-overlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.innerHTML = `<div class="message-alert-card message-delivery-card">
      <div class="message-alert-icon">📡</div>
      <div class="message-alert-content">
        <div class="message-alert-eyebrow">${escapeHtml(ui('Entrega da mensagem', 'Message delivery'))}</div>
        <h3><span translate="no">${escapeHtml(report.to_call)}</span>${report.msg_id ? ` · #<span translate="no">${escapeHtml(report.msg_id)}</span>` : ''}</h3>
        <div class="message-alert-meta"><span>${escapeHtml(ui('Enviada por', 'Sent via'))}: ${escapeHtml(report.tx_medium || '—')}${report.tx_path ? ` (${escapeHtml(report.tx_path)})` : ''}</span>
          <span>${escapeHtml(ui('Situação', 'Status'))}: ${escapeHtml(report.status || '—')}</span></div>
        <div class="message-alert-text" translate="no">${escapeHtml(report.message)}</div>
        ${people ? `<h4>${escapeHtml(ui('Rádios que participaram', 'Radios involved'))}</h4><ul class="message-delivery-people">${people}</ul>` : ''}
        ${rows ? `<h4>${escapeHtml(ui('Pacotes recebidos como prova', 'Packets received as evidence'))}</h4><ul class="message-delivery-evidence">${rows}</ul>`
          : `<p class="hint">${escapeHtml(empty)}</p>`}
        <div class="message-alert-actions"><button type="button" class="btn" data-close>${escapeHtml(ui('Fechar', 'Close'))}</button></div>
      </div></div>`;
    overlay.addEventListener('click', event => {
      if (event.target === overlay || event.target.closest('[data-close]')) closeMessageDelivery();
    });
    overlay.addEventListener('keydown', event => { if (event.key === 'Escape') closeMessageDelivery(); });
    document.body.appendChild(overlay);
    overlay.querySelector('[data-close]')?.focus();
  }
  function messageMenuHandler(event) {
    const row = event.target.closest('[data-message-id]');
    if (!row) return;
    const message = state.messages.find(m => Number(m.id || 0) === Number(row.dataset.messageId || 0));
    if (!message) return;
    event.preventDefault();
    openMessageMenu(event, message);
  }
  $('#messagesTable tbody')?.addEventListener('contextmenu', messageMenuHandler);
  $('#conversationMessages')?.addEventListener('contextmenu', messageMenuHandler);
  document.addEventListener('click', event => { if (!event.target.closest('#messageContextMenu')) closeMessageMenu(); });
  document.addEventListener('keydown', event => { if (event.key === 'Escape') closeMessageMenu(); });
  window.addEventListener('blur', closeMessageMenu);

  async function retryMessagePart(rowId) {
    if (!rowId) return;
    const route = $('#messageRoute')?.value || 'auto';
    const path = String($('#messagePath')?.value || '').trim().toUpperCase();
    if (route === 'rf_custom' && !path) {
      toast(ui('Informe o path RF personalizado antes do retry.', 'Enter the custom RF path before retrying.'), 'error');
      return;
    }
    try {
      const result = await api(`/api/messages/${rowId}/retry`, {
        method:'POST',
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify({ route, path })
      });
      const routeText = result.medium === 'RF'
        ? (result.path ? `RF · ${result.path}` : ui('RF direto', 'Direct RF'))
        : 'APRS-IS';
      toast(ui(`Parte reenviada com novo ID APRS via ${routeText}.`, `Part retried with a new APRS ID via ${routeText}.`), 'ok');
      await loadMessages({ scrollToNewest:true });
    } catch (err) { toast(err.message, 'error'); }
  }

  function updateMyMessagesButton() {
    const btn = $('#myMessagesButton');
    const filter = $('#messageFilter');
    if (!btn) return;
    btn.classList.toggle('active-filter', state.myMessagesOnly);
    btn.setAttribute('aria-pressed', state.myMessagesOnly ? 'true' : 'false');
    btn.textContent = state.myMessagesOnly
      ? ui('✓ Minhas mensagens', '✓ My messages')
      : ui('Minhas mensagens', 'My messages');
    if (filter) {
      filter.disabled = state.myMessagesOnly;
      if (state.myMessagesOnly) filter.value = '';
    }
  }

  $('#myMessagesButton')?.addEventListener('click', async () => {
    state.myMessagesOnly = !state.myMessagesOnly;
    updateMyMessagesButton();
    updateGroupMessagesButton();
    await loadMessages({ scrollToNewest: true });
  });

  function updateUnreadMessagesButton() {
    const btn = $('#unreadMessagesButton');
    if (!btn) return;
    btn.classList.toggle('active-filter', state.unreadMessagesOnly);
    btn.setAttribute('aria-pressed', state.unreadMessagesOnly ? 'true' : 'false');
    btn.textContent = state.unreadMessagesOnly ? ui('✓ Não lidas', '✓ Unread') : ui('Não lidas', 'Unread');
  }

  // v1.15.7 (contribuição de usuário): ao mudar o filtro, mostrar a mensagem mais recente,
  // como ao abrir a aba — antes a lista voltava para a mais antiga.
  function scrollMessagesToNewest() {
    const viewport = $('.messages-table-wrap');
    if (!state.groupMessages && viewport) {
      const newestAtBottom = !(state.sort.messages.key === 'timestamp' && state.sort.messages.dir === 'desc');
      viewport.scrollTop = newestAtBottom ? viewport.scrollHeight : 0;
    }
    const thread = $('#conversationMessages');
    if (state.groupMessages && thread) thread.scrollTop = thread.scrollHeight;
  }

  $('#unreadMessagesButton')?.addEventListener('click', () => {
    state.unreadMessagesOnly = !state.unreadMessagesOnly;
    updateUnreadMessagesButton();
    renderMessages();
    requestAnimationFrame(scrollMessagesToNewest);
  });

  $('#clearMessagesButton')?.addEventListener('click', async () => {
    if (!window.confirm(ui(
      'Apagar TODAS as mensagens e boletins armazenados neste computador? Somente o histórico local de mensagens será removido. Esta ação não pode ser desfeita.',
      'Delete ALL messages and bulletins stored on this computer? Only the local message history will be removed. This cannot be undone.'
    ))) return;
    try {
      const result = await api('/api/messages/clear', { method: 'POST' });
      state.messages = [];
      state.selectedConversation = '';
      renderMessages();
      updateUnread();
      localStorage.removeItem('pt2vhf_last_seen_msg');
      state.messageAlertBaselineReady = false;
      state.lastAlertedMessageId = 0;
      $('#messageBadge')?.classList.add('hidden');
      $('.tab[data-tab="messages"]')?.classList.remove('has-unread');
      toast(ui(
        `Histórico de mensagens apagado (${Number(result.deleted || 0)} registro(s)).`,
        `Message history deleted (${Number(result.deleted || 0)} record(s)).`
      ), 'ok');
    } catch (err) {
      toast(err.message, 'error');
    }
  });

  $('#clearMessagesMaintenanceButton')?.addEventListener('click', () => {
    $('#clearMessagesButton')?.click();
  });

  $('#messageTo').addEventListener('input', debounce(async (ev) => {
    try {
      const list = await api(`/api/callsigns?prefix=${encodeURIComponent(ev.target.value)}`);
      $('#destinationList').innerHTML = list.map(call => `<option value="${escapeHtml(call)}" label="${isFavorite(call) ? '★ ' + escapeHtml(ui('Favorita', 'Favorite')) : ''}"></option>`).join('');
    } catch (_) {}
  }, 180));

  function queryTypeLabel(type) {
    const labels = {
      APRSP: ui('Posição', 'Position'),
      APRSS: ui('Status', 'Status'),
      APRSD: ui('Ouvidos', 'Direct heard'),
      APRSH: ui('Heard', 'Heard'),
      APRSO: ui('Objetos', 'Objects'),
      APRST: ui('Trace', 'Trace'),
      PING: ui('Trace/PING?', 'Trace/PING?'),
      PINGACK: ui('Ping/ACK', 'Ping/ACK')
    };
    return labels[String(type || '').toUpperCase()] || String(type || ui('Query', 'Query'));
  }

  function queryResultMarkup(query) {
    if (!query) {
      return '<div class="station-query-result-title"><span>' +
        escapeHtml(ui('Resultado da última query', 'Latest query result')) +
        '</span></div><div class="hint">' +
        escapeHtml(ui('Nenhuma query executada recentemente para esta estação.', 'No recent query has been run for this station.')) +
        '</div>';
    }

    const status = String(query.status || '');
    const rtt = Number(query.rtt_ms);
    const rttText = Number.isFinite(rtt) ? Math.round(rtt).toLocaleString(currentLocale()) + ' ms' : '';
    const response = String(query.response_text || '').trim();
    const trace = Array.isArray(query.trace_path_list)
      ? query.trace_path_list
      : (() => {
          try { return JSON.parse(query.trace_path || '[]'); } catch (_) { return []; }
        })();
    const traceNodes = Array.isArray(query.trace_nodes) ? query.trace_nodes : [];
    const located = traceNodes.filter(node => node?.known).length;
    const statusClass = status === 'Respondida' ? 'query-status-ok'
      : (status === 'Aguardando resposta' || status === 'Enviando' ? '' : 'query-status-error');
    const sentAt = query.sent_at ? fmtDate(query.sent_at) : '';
    const traceText = trace.length ? trace.join(' → ') : '';
    const traceSummary = trace.length
      ? '<div class="station-query-response"><strong>' +
        escapeHtml(ui('Caminho:', 'Path:')) + '</strong> ' + escapeHtml(traceText) +
        (traceNodes.length ? '<br><span class="hint">' +
          escapeHtml(ui(
            located + '/' + traceNodes.length + ' hops com posição conhecida.',
            located + '/' + traceNodes.length + ' hops with known position.'
          )) + '</span>' : '') + '</div>'
      : '';

    return '<div class="station-query-result-title"><span>' +
      escapeHtml(ui('Resultado da última query', 'Latest query result')) +
      '</span><span class="' + statusClass + '">' + escapeHtml(status || ui('Sem estado', 'No status')) + '</span></div>' +
      '<div class="station-query-result-grid">' +
      '<strong>' + escapeHtml(ui('Query', 'Query')) + '</strong><span>' + escapeHtml(queryTypeLabel(query.query_type)) + '</span>' +
      (sentAt ? '<strong>' + escapeHtml(ui('Enviada', 'Sent')) + '</strong><span>' + escapeHtml(sentAt) + '</span>' : '') +
      (rttText ? '<strong>RTT</strong><span>' + escapeHtml(rttText) + '</span>' : '') +
      '</div>' +
      (response ? '<div class="station-query-response">' + escapeHtml(response) + '</div>' : '') +
      traceSummary;
  }

  function queryResultElement(callsign) {
    const call = normalizedCall(callsign);
    return [...document.querySelectorAll('.station-query-result')].find(
      el => normalizedCall(el.dataset.queryResult || '') === call
    ) || null;
  }

  function queryHistoryElement(callsign) {
    const call = normalizedCall(callsign);
    return [...document.querySelectorAll('.station-query-history')].find(
      el => normalizedCall(el.dataset.queryHistory || '') === call
    ) || null;
  }

  function setStationQueryResult(callsign, query) {
    const call = normalizedCall(callsign);
    if (!call) return;
    if (query) state.queryLastByStation.set(call, query);
    const el = queryResultElement(call);
    if (el) el.innerHTML = queryResultMarkup(query || state.queryLastByStation.get(call) || null);
  }

  function renderStationQueryHistory(callsign, rows) {
    const el = queryHistoryElement(callsign);
    if (!el) return;
    const items = Array.isArray(rows) ? rows : [];
    if (!items.length) {
      el.innerHTML = '<div class="hint">' + escapeHtml(ui('Nenhuma query registrada para esta estação.', 'No queries recorded for this station.')) + '</div>';
      return;
    }
    el.innerHTML = items.map(item => {
      const rtt = Number(item.rtt_ms);
      const rttText = Number.isFinite(rtt) ? ' · ' + Math.round(rtt).toLocaleString(currentLocale()) + ' ms' : '';
      return '<div class="station-query-history-item"><strong>' +
        escapeHtml(queryTypeLabel(item.query_type)) + '</strong> · ' +
        escapeHtml(String(item.status || '')) + rttText +
        '<br><span>' + escapeHtml(fmtDate(item.sent_at)) + '</span></div>';
    }).join('');
  }

  function stationRfHeardElement(callsign) {
    const call = normalizedCall(callsign);
    return [...document.querySelectorAll('.station-rf-heard-list')].find(
      el => normalizedCall(el.dataset.rfHeard || '') === call
    ) || null;
  }

  async function loadStationRfHeard(callsign) {
    const call = normalizedCall(callsign);
    const el = stationRfHeardElement(call);
    if (!call || !el) return [];
    try {
      const rows = await api(
        '/api/stations/' + encodeURIComponent(call) +
        '/rf-heard?hours=' + encodeURIComponent(topologyPeriodValue(state.mapPeriodHours)) +
        '&limit=100'
      );
      const items = Array.isArray(rows) ? rows : [];
      if (!items.length) {
        el.innerHTML = '<span class="hint">' + escapeHtml(ui('Nenhuma recepção RF observada neste período.', 'No RF reception observed in this period.')) + '</span>';
        return items;
      }
      el.innerHTML = '<div class="station-rf-heard-grid">' + items.map(item =>
        '<button type="button" class="stats-map-link station-rf-heard-call" data-map-callsign="' +
          escapeHtml(item.callsign || '') + '">' + escapeHtml(item.callsign || '') + '</button>' +
        '<span>' + Number(item.packets || 0).toLocaleString(currentLocale()) + ' · ' +
          escapeHtml(fmtDate(item.last_seen)) + '</span>'
      ).join('') + '</div>';
      return items;
    } catch (err) {
      el.innerHTML = '<span class="query-status-error">' + escapeHtml(err.message) + '</span>';
      return [];
    }
  }

  async function loadStationQueryHistory(callsign, showHistory = false) {
    const call = normalizedCall(callsign);
    if (!call) return [];
    try {
      const rows = await api('/api/queries?station=' + encodeURIComponent(call) + '&limit=12');
      let latest = Array.isArray(rows) && rows.length ? rows[0] : null;
      if (latest && ['APRST','PING'].includes(String(latest.query_type || '').toUpperCase())) {
        try { latest = await api('/api/queries/' + Number(latest.id)); } catch (_) {}
      }
      if (latest) setStationQueryResult(call, latest);
      else setStationQueryResult(call, null);
      if (showHistory) renderStationQueryHistory(call, rows);
      return rows || [];
    } catch (err) {
      if (showHistory) {
        const el = queryHistoryElement(call);
        if (el) el.innerHTML = '<div class="query-status-error">' + escapeHtml(err.message) + '</div>';
      }
      return [];
    }
  }

  function drawQueryTrace(query) {
    if (!state.map) return;
    clearQueryTrace();
    const nodes = Array.isArray(query?.trace_nodes) ? query.trace_nodes : [];
    const known = nodes.filter(n => n.known && Number.isFinite(Number(n.latitude)) && Number.isFinite(Number(n.longitude)));
    if (!known.length) return;

    for (const node of known) {
      const point = [Number(node.latitude), Number(node.longitude)];
      const marker = L.marker(point, {
        icon: L.divIcon({
          className: 'query-trace-node',
          html: '<span>' + escapeHtml(node.callsign) + '</span>',
          iconSize: [62, 27],
          iconAnchor: [31, 13]
        }),
        interactive: true,
        pane: 'pt2vhfMarkerPane',
        zIndexOffset: 1600,
        title: node.callsign
      }).addTo(state.map);
      marker.bindTooltip(node.callsign, { direction: 'top' });
      state.queryTraceLayers.add(marker);
    }

    for (let i = 0; i + 1 < nodes.length; i++) {
      const a = nodes[i], b = nodes[i + 1];
      if (!a?.known || !b?.known) continue;
      const points = [
        [Number(a.latitude), Number(a.longitude)],
        [Number(b.latitude), Number(b.longitude)]
      ];
      if (!points.flat().every(Number.isFinite)) continue;
      const line = L.polyline(points, {
        color: '#ffb347',
        weight: 4,
        opacity: .92,
        dashArray: '8 6',
        interactive: false,
        pane: 'pt2vhfVisualPane'
      }).addTo(state.map);
      state.queryTraceLayers.add(line);
    }

    const bounds = L.latLngBounds(known.map(n => [Number(n.latitude), Number(n.longitude)]));
    if (bounds.isValid()) state.map.fitBounds(bounds.pad(.18), { maxZoom: 13 });
  }

  async function pollQueryResult(queryId, callsign) {
    const key = Number(queryId);
    if (!key) return;
    const previous = state.queryPollers.get(key);
    if (previous) clearTimeout(previous);

    try {
      const query = await api('/api/queries/' + key);
      const waiting = query?.status === 'Aguardando resposta';
      setStationQueryResult(callsign, query);
      if (query?.status === 'Respondida' && ['APRST','PING'].includes(String(query.query_type || ''))) {
        drawQueryTrace(query);
      }
      if (waiting) {
        const timer = setTimeout(() => void pollQueryResult(key, callsign), 1000);
        state.queryPollers.set(key, timer);
      } else {
        state.queryPollers.delete(key);
      }
    } catch (err) {
      state.queryPollers.delete(key);
      setStationQueryResult(callsign, {
        query_type: state.queryLastByStation.get(normalizedCall(callsign))?.query_type || 'QUERY',
        status: ui('Falha ao consultar resultado', 'Failed to check result'),
        response_text: err.message,
        sent_at: new Date().toISOString()
      });
    }
  }

  async function sendStationQuery(button) {
    const callsign = normalizedCall(button?.dataset?.callsign || '');
    const queryType = String(button?.dataset?.queryType || '').toUpperCase();
    if (!callsign || !queryType) return;
    button.disabled = true;
    setStationQueryResult(callsign, {
      query_type: queryType,
      status: ui('Enviando', 'Sending'),
      sent_at: new Date().toISOString()
    });
    try {
      const result = await api('/api/queries/send', {
        method: 'POST',
        headers: {'Content-Type':'application/json'},
        body: JSON.stringify({ to: callsign, query_type: queryType })
      });
      setStationQueryResult(callsign, {
        ...result,
        status: result.status || 'Aguardando resposta',
        sent_at: new Date().toISOString()
      });
      toast(ui('Query ' + queryType + ' enviada para ' + callsign + '.', 'Query ' + queryType + ' sent to ' + callsign + '.'), 'ok');
      void pollQueryResult(result.id, callsign);
    } catch (err) {
      setStationQueryResult(callsign, {
        query_type: queryType,
        status: ui('Falhou', 'Failed'),
        response_text: err.message,
        sent_at: new Date().toISOString()
      });
      toast(err.message, 'error');
    } finally {
      button.disabled = false;
    }
  }

  document.addEventListener('click', e => {
    const button = e.target.closest('.station-query-button');
    if (!button) return;
    e.preventDefault();
    e.stopPropagation();
    void sendStationQuery(button);
  });

  document.addEventListener('click', async e => {
    const button = e.target.closest('.station-query-history-button');
    if (!button) return;
    e.preventDefault();
    e.stopPropagation();
    const callsign = normalizedCall(button.dataset.callsign || '');
    const history = queryHistoryElement(callsign);
    if (!history) return;
    const opening = history.classList.contains('hidden');
    history.classList.toggle('hidden', !opening);
    button.textContent = opening ? ui('Ocultar histórico', 'Hide history') : ui('Ver histórico de queries', 'View query history');
    if (opening) await loadStationQueryHistory(callsign, true);
  });

  function openMessageComposer(destination = '') {
    $('.tab[data-tab="messages"]')?.click();
    selectMessageRecipient(destination);
  }

  document.addEventListener('click', e => {
    const button = e.target.closest('.station-follow-button');
    if (!button) return;
    e.preventDefault();
    e.stopPropagation();
    followStation(button.dataset.callsign || '');
  });

  document.addEventListener('click', e => {
    const button = e.target.closest('.station-message-button');
    if (!button) return;
    e.preventDefault();
    e.stopPropagation();
    openMessageComposer(button.dataset.callsign || '');
  });

  document.addEventListener('click', async e => {
    const button = e.target.closest('.station-log-button');
    if (!button) return;
    e.preventDefault();
    e.stopPropagation();
    const callsign = normalizedCall(button.dataset.callsign || '');
    if (!callsign) return;
    activateTab('log');
    const filter = $('#logFilter');
    if (filter) {
      filter.value = callsign;
      filter.classList.add('log-filter-focus');
      setTimeout(() => filter.classList.remove('log-filter-focus'), 2200);
      filter.focus();
    }
    await loadLog(true);
  });

  function estimateMessageParts(text) {
    let remaining = String(text || '').replace(/\s+/g, ' ').trim();
    if (!remaining) return 0;
    const limit = 63;
    let parts = 0;
    while (remaining) {
      if (remaining.length <= limit) {
        parts++;
        break;
      }
      const windowText = remaining.slice(0, limit + 1);
      let cut = windowText.lastIndexOf(' ', limit);
      if (cut <= 0) cut = limit;
      parts++;
      remaining = remaining.slice(cut).trimStart();
    }
    return Math.max(1, parts);
  }

  function updateMessageCharCounter() {
    const input = $('#messageText');
    const counter = $('#messageCharCounter');
    if (!input || !counter) return;
    const type = $('#messageType')?.value || 'message';
    if (type === 'message') {
      const parts = estimateMessageParts(input.value);
      counter.textContent = `${input.value.length} caracteres${parts > 1 ? ` · ${parts} partes APRS` : ''}`;
      counter.classList.remove('near-limit');
    } else {
      counter.textContent = `${input.value.length} / 67`;
      counter.classList.toggle('near-limit', input.value.length >= 59);
    }
  }

  function updateMessageRouteMode() {
    const type = $('#messageType')?.value || 'message';
    const route = $('#messageRoute')?.value || 'auto';
    const isMessage = type === 'message';
    const custom = isMessage && route === 'rf_custom';
    $('#messageRouteField')?.classList.toggle('hidden', !isMessage);
    $('#messagePathField')?.classList.toggle('hidden', !custom);
    const hint = $('#messageRouteHint');
    if (hint) {
      hint.textContent = route === 'auto'
        ? ui('Automático prioriza APRS-IS e usa RF direto somente se necessário.', 'Automatic prioritizes APRS-IS and uses direct RF only when needed.')
        : route === 'aprs_is'
          ? ui('A mensagem será enviada somente pelo APRS-IS.', 'The message will be sent only through APRS-IS.')
          : route === 'rf_direct'
            ? ui('A mensagem será transmitida por RF sem digipeater/path.', 'The message will be transmitted by RF without a digipeater/path.')
            : ui('A mensagem será transmitida por RF usando o path informado.', 'The message will be transmitted by RF using the entered path.');
    }
  }

  function updateMessageComposerMode() {
    const type = $('#messageType').value;
    const isMessage = type === 'message';
    const isGroup = type === 'group_bulletin';
    const isAnnouncement = type === 'announcement';

    $('#messageDestinationField').classList.toggle('hidden', !isMessage);
    $('#bulletinIdField').classList.toggle('hidden', isMessage || isAnnouncement);
    $('#bulletinGroupField').classList.toggle('hidden', !isGroup);
    updateMessageRouteMode();

    const messageInput = $('#messageText');
    if (isMessage) messageInput.removeAttribute('maxlength');
    else messageInput.maxLength = 67;
    messageInput.placeholder = isMessage
      ? ui('Digite a mensagem APRS; textos longos serão enviados em partes', 'Type the APRS message; long texts will be sent in parts')
      : isAnnouncement
        ? ui('Digite o texto do anúncio APRS', 'Type the APRS announcement text')
        : ui('Digite o texto do boletim APRS', 'Type the APRS bulletin text');
    $('#sendMessageButton').textContent = isMessage
      ? ui('Enviar', 'Send')
      : isAnnouncement
        ? ui('Enviar anúncio', 'Send announcement')
        : ui('Enviar boletim', 'Send bulletin');
    updateMessageCharCounter();
  }

  async function sendMessage() {
    if (state.messageSending) {
      toast(ui('A mensagem já está sendo colocada na fila.', 'The message is already being queued.'), 'error');
      return;
    }
    const type = $('#messageType').value;
    const to = $('#messageTo').value.trim().toUpperCase();
    const message = $('#messageText').value.trim();
    const bulletinId = type === 'announcement' ? 'A' : $('#bulletinId').value;
    const group = $('#bulletinGroup').value.trim().toUpperCase();
    const route = $('#messageRoute')?.value || 'auto';
    const path = String($('#messagePath')?.value || '').trim().toUpperCase();

    if (!message) return toast('Informe a mensagem.', 'error');
    if (type === 'message' && !to) return toast('Informe o indicativo de destino.', 'error');
    if (type === 'message' && route === 'rf_custom' && !path) return toast(ui('Informe o path RF personalizado.', 'Enter the custom RF path.'), 'error');
    if (type === 'group_bulletin' && !group) return toast('Informe o grupo do boletim.', 'error');

    const payload = { type, to, message, bulletin_id: bulletinId, group, route, path };
    const button = $('#sendMessageButton');
    state.messageSending = true;
    if (button) {
      button.disabled = true;
      button.textContent = ui('Enviando…', 'Sending…');
    }

    try {
      const result = await api('/api/messages/send', {
        method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify(payload)
      });
      $('#messageText').value = '';
      updateMessageCharCounter();
      if (result.type === 'message') {
        const count = Number(result.part_count || 1);
        if (result.duplicate) {
          toast(ui('Esta mesma mensagem já estava na fila; o envio duplicado foi bloqueado.', 'This message was already queued; duplicate sending was blocked.'), 'ok');
        } else {
          const routeText = result.medium === 'RF'
            ? (result.path ? `RF · ${result.path}` : ui('RF direto', 'Direct RF'))
            : 'APRS-IS';
          toast(count > 1
            ? ui(`Mensagem colocada na fila em ${count} partes APRS via ${routeText}.`, `Message queued in ${count} APRS parts via ${routeText}.`)
            : ui(`Mensagem colocada na fila via ${routeText}.`, `Message queued via ${routeText}.`), 'ok');
        }
      } else {
        toast(
          result.type === 'announcement'
            ? ui('Anúncio enviado ao APRS-IS sem solicitação de ACK.', 'Announcement sent to APRS-IS without ACK request.')
            : ui('Boletim enviado ao APRS-IS sem solicitação de ACK.', 'Bulletin sent to APRS-IS without ACK request.'),
          'ok'
        );
      }
      void loadMessages({ scrollToNewest:true });
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      state.messageSending = false;
      updateMessageComposerMode();
      if (button) button.disabled = false;
    }
  }

  $('#messageType').addEventListener('change', updateMessageComposerMode);
  $('#messageRoute')?.addEventListener('change', updateMessageRouteMode);
  $('#messagePath')?.addEventListener('input', e => {
    e.target.value = e.target.value.toUpperCase().replace(/[^A-Z0-9,-]/g, '');
  });
  $('#bulletinGroup').addEventListener('input', e => { e.target.value = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5); });
  $('#sendMessageButton')?.addEventListener('click', event => { event.preventDefault(); void sendMessage(); });
  $('#messageText').addEventListener('input', updateMessageCharCounter);
  $('#messageText').addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void sendMessage();
    }
  });
  updateMessageComposerMode();
  updateMessageCharCounter();

  let compactMessageAlertTimer = null;

  function closeIncomingMessageAlert() {
    $('#incomingMessageModal')?.classList.add('hidden');
    state.currentAlertMessage = null;
  }

  function closeCompactIncomingMessageAlert() {
    clearTimeout(compactMessageAlertTimer);
    compactMessageAlertTimer = null;
    $('#incomingMessageCompact')?.classList.add('hidden');
    state.currentAlertMessage = null;
  }

  function showIncomingMessageAlert(message) {
    state.currentAlertMessage = message;

    if (state.activeTab === 'messages') {
      $('#incomingMessageCompactFrom').textContent = message.from_call || '';
      $('#incomingMessageCompactTime').textContent = fmtDate(message.timestamp);
      $('#incomingMessageCompactText').textContent = message.message || '';
      $('#incomingMessageCompact')?.classList.remove('hidden');
      clearTimeout(compactMessageAlertTimer);
      compactMessageAlertTimer = setTimeout(
        closeCompactIncomingMessageAlert,
        Math.max(1, Number(state.messagePopupSeconds || 5)) * 1000
      );
      return;
    }

    $('#incomingMessageFrom').textContent = message.from_call || '';
    $('#incomingMessageTime').textContent = fmtDate(message.timestamp);
    $('#incomingMessageText').textContent = message.message || '';
    $('#incomingMessageModal')?.classList.remove('hidden');
  }

  async function checkIncomingPersonalMessages() {
    try {
      if (!state.ownCallsign) return;
      const messages = await api('/api/messages?mine=1');
      const incoming = messages
        .filter(m => m.direction === 'in' && m.message_type === 'message' && String(m.to_call || '').toUpperCase() === state.ownCallsign)
        .sort((a, b) => Number(a.id) - Number(b.id));

      const latest = incoming.reduce((max, m) => Math.max(max, Number(m.id) || 0), 0);
      const unreadCount = incoming.filter(m => !m.read_at).length;
      const badge = $('#messageBadge');
      if (badge) {
        badge.textContent = unreadCount;
        badge.classList.toggle('hidden', unreadCount <= 0);
      }
      const messagesTab = $('.tab[data-tab="messages"]');
      messagesTab?.classList.toggle('has-unread', unreadCount > 0 && state.activeTab !== 'messages');
      // v2.0.7: aviso do sistema e contador no título da janela (notifications.js).
      document.dispatchEvent(new CustomEvent('pt2vhf-unread-count', { detail: { count: unreadCount } }));
      if (!state.messageAlertBaselineReady) {
        state.lastAlertedMessageId = latest;
        state.lastNotifiedMessageId = latest;
        state.messageAlertBaselineReady = true;
        return;
      }
      const fresh = incoming.filter(m => Number(m.id) > Number(state.lastNotifiedMessageId || 0) && !m.read_at);
      state.lastNotifiedMessageId = Math.max(Number(state.lastNotifiedMessageId || 0), latest);
      if (fresh.length) document.dispatchEvent(new CustomEvent('pt2vhf-personal-messages', { detail: { messages: fresh } }));

      const modalVisible = !$('#incomingMessageModal')?.classList.contains('hidden');
      const compactVisible = !$('#incomingMessageCompact')?.classList.contains('hidden');
      if (modalVisible || compactVisible) return;
      const next = incoming.find(m => Number(m.id) > state.lastAlertedMessageId);
      if (next) {
        state.lastAlertedMessageId = Number(next.id) || state.lastAlertedMessageId;
        showIncomingMessageAlert(next);
      }
    } catch (err) {
      console.warn(err);
    }
  }

  $('#incomingMessageCompactClose')?.addEventListener('click', closeCompactIncomingMessageAlert);
  $('#incomingMessageCompactReply')?.addEventListener('click', async () => {
    const message = state.currentAlertMessage;
    if (!message) return;
    const sender = message.from_call || '';
    if (message.id) {
      try { await api(`/api/messages/${Number(message.id)}/read`, { method:'POST' }); } catch (_) {}
    }
    closeCompactIncomingMessageAlert();
    await loadMessages({ scrollToNewest:false });
    selectMessageRecipient(sender);
  });

  async function readIncomingMessage(message) {
    if (!message) return;
    const sender = normalizedCall(message.from_call || '');
    const messageId = Number(message.id || 0);
    closeIncomingMessageAlert();
    closeCompactIncomingMessageAlert();
    if (state.unreadMessagesOnly) {
      state.unreadMessagesOnly = false;
      updateUnreadMessagesButton();
    }
    if (messageId) {
      try { await api(`/api/messages/${messageId}/read`, { method:'POST' }); } catch (_) {}
    }
    activateTab('messages');
    await loadMessages({ scrollToNewest:false });
    if (state.groupMessages && sender) {
      state.selectedConversation = sender;
      $('#messageType').value = 'message';
      updateMessageComposerMode();
      $('#messageTo').value = sender;
      renderGroupedMessages();
      requestAnimationFrame(() => {
        const selected = document.querySelector('[data-conversation-contact="' + CSS.escape(sender) + '"]');
        selected?.scrollIntoView({ block:'nearest' });
        const thread = $('#conversationMessages');
        if (thread) thread.scrollTop = thread.scrollHeight;
      });
    } else {
      renderMessages();
      requestAnimationFrame(() => {
        const rows = $('#messagesTable tbody tr');
        const visible = visibleMessages();
        const spec = state.sort.messages;
        const ordered = sortedData(visible, spec);
        const index = ordered.findIndex(row => Number(row.id || 0) === messageId);
        const row = index >= 0 ? rows[index] : null;
        row?.scrollIntoView({ block:'center' });
        row?.classList.add('message-focus-row');
        setTimeout(() => row?.classList.remove('message-focus-row'), 2200);
      });
    }
    updateUnread();
  }

  $('#incomingMessageRead')?.addEventListener('click', () => readIncomingMessage(state.currentAlertMessage));
  $('#incomingMessageClose')?.addEventListener('click', closeIncomingMessageAlert);
  $('#incomingMessageModal')?.addEventListener('click', e => {
    if (e.target.id === 'incomingMessageModal') closeIncomingMessageAlert();
  });
  $('#incomingMessageReply')?.addEventListener('click', async () => {
    const message = state.currentAlertMessage;
    if (!message) return;
    if (message.id) {
      try { await api(`/api/messages/${Number(message.id)}/read`, { method:'POST' }); } catch (_) {}
    }
    closeIncomingMessageAlert();
    await loadMessages({ scrollToNewest:false });
    openMessageComposer(message.from_call || '');
  });

  function updateUnread() {
    const unread = state.messages.filter(isUnreadPersonalMessage).length;
    const badge = $('#messageBadge');
    if (badge) {
      badge.textContent = unread;
      badge.classList.toggle('hidden', unread <= 0);
    }
    $('.tab[data-tab="messages"]')?.classList.toggle('has-unread', unread > 0 && state.activeTab !== 'messages');
  }

  function markMessagesSeen() {
    updateUnread();
  }

  async function loadLog(forceScroll = false) {
    try {
      const viewport = $('#logViewport');
      const previousScrollTop = viewport?.scrollTop || 0;
      const wasNearTop = previousScrollTop <= 12;
      const filter = $('#logFilter')?.value.trim() || '';
      const direction = $('#logDirection')?.value || 'ALL';
      const limit = $('#logLimit')?.value || '1000';
      state.logs = await api(`/api/log?filter=${encodeURIComponent(filter)}&direction=${encodeURIComponent(direction)}&limit=${encodeURIComponent(limit)}`);
      renderLog(forceScroll, previousScrollTop, wasNearTop);
    } catch (err) {
      console.warn(err);
    }
  }

  function renderLog(forceScroll = false, previousScrollTop = 0, wasNearTop = true) {
    const tbody = $('#logTable tbody');
    const viewport = $('#logViewport');
    if (!tbody || !viewport) return;

    const auto = $('#logAutoScroll')?.checked ?? true;

    if (!state.logs.length) {
      tbody.innerHTML = '<tr class="log-empty"><td colspan="3">Nenhum tráfego APRS-IS registrado para este filtro.</td></tr>';
      return;
    }

    const rows = sortedData(state.logs, state.sort.logs);
    tbody.innerHTML = rows.map(row => {
      const direction = row.direction === 'TX' ? 'TX' : 'RX';
      return `<tr class="log-${direction.toLowerCase()}">
        <td>${escapeHtml(fmtDate(row.timestamp))}</td>
        <td class="log-direction">${direction}</td>
        <td class="log-raw" translate="no">${escapeHtml(row.raw || '')}</td>
      </tr>`;
    }).join('');
    const indicator = $('#logTimeHeader .sort-indicator');
    if (indicator) indicator.textContent = state.sort.logs.dir === 'asc' ? '▲' : '▼';

    if (auto && (forceScroll || wasNearTop)) {
      viewport.scrollTop = 0;
    } else {
      viewport.scrollTop = previousScrollTop;
    }
  }

  $('#logTimeHeader')?.addEventListener('click', () => {
    state.sort.logs.dir = state.sort.logs.dir === 'asc' ? 'desc' : 'asc';
    renderLog(false, $('#logViewport')?.scrollTop || 0, false);
  });

  const loadLogDebounced = debounce(() => loadLog(true), 220);
  $('#logFilter')?.addEventListener('input', loadLogDebounced);
  $('#logDirection')?.addEventListener('change', () => loadLog(true));
  $('#logLimit')?.addEventListener('change', () => loadLog(true));
  $('#logAutoScroll')?.addEventListener('change', () => {
    if ($('#logAutoScroll').checked) {
      const viewport = $('#logViewport');
      viewport.scrollTop = 0;
    }
  });

  $('#clearLogButton')?.addEventListener('click', async () => {
    if (!window.confirm('Limpar todo o histórico do Log APRS-IS?')) return;
    try {
      await api('/api/log/clear', { method: 'POST' });
      state.logs = [];
      renderLog(true);
      toast('Log APRS-IS limpo.', 'ok');
    } catch (err) {
      toast(err.message, 'error');
    }
  });

  async function loadFavorites() {
    try {
      const calls = await api('/api/favorites');
      state.favoriteCallsigns = new Set((calls || []).map(normalizedCall).filter(Boolean));
      if (state.stations.length) renderStations();
      if (state.messages.length) renderMessages();
      await loadMapData();
    } catch (err) { console.warn(err); }
  }

  async function toggleFavorite(callsign) {
    const call = normalizedCall(callsign);
    if (!call) return;
    const favorite = !isFavorite(call);
    try {
      await api(`/api/favorites/${encodeURIComponent(call)}`, {
        method:'POST',
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify({ favorite })
      });
      if (favorite) state.favoriteCallsigns.add(call);
      else state.favoriteCallsigns.delete(call);
      $$('[data-favorite-callsign]').filter(el => normalizedCall(el.dataset.favoriteCallsign) === call).forEach(el => {
        el.classList.toggle('is-favorite', favorite);
        el.textContent = favorite ? '★' : '☆';
        el.setAttribute('aria-pressed', favorite ? 'true' : 'false');
      });
      state.stations = state.stations.map(s => normalizedCall(s.callsign) === call ? { ...s, favorite: favorite ? 1 : 0 } : s);
      renderStations();
      renderMessages();
      await loadMapData();
    } catch (err) { toast(err.message, 'error'); }
  }

  document.addEventListener('click', event => {
    const star = event.target.closest('.favorite-star');
    if (!star) return;
    event.preventDefault();
    event.stopPropagation();
    toggleFavorite(star.dataset.favoriteCallsign || '');
  });

  function stationSymbolType(station) {
    const symbol = `${String(station?.symbol_table || '/')}${String(station?.symbol || '>')}`;
    const family = String(
      station?.map_family_label
      || station?.device_model
      || station?.device_class
      || ''
    ).trim();
    return family ? `${symbol} · ${family}` : symbol;
  }

  function stationMessagingSafety(station) {
    const call = normalizedCall(station?.callsign);
    const ssidMatch = call.match(/-(\d{1,2})$/);
    const ssid = ssidMatch ? Number(ssidMatch[1]) : null;
    const descriptor = [
      station?.digital_origin,
      station?.map_family_key,
      station?.map_family_label,
      station?.device_model,
      station?.device_class,
      station?.name,
      station?.info,
      call
    ].map(value => String(value || '').toUpperCase()).join(' ');
    const digitalVoice = /\bDMR\b|\bD-?STAR\b|\bDSTAR\b/.test(descriptor);
    const infrastructureSsid = [12, 13, 14, 15].includes(ssid);
    const caution = digitalVoice || infrastructureSsid;
    const interaction = stationInteractionProfile(station);
    if (!interaction.enabled) {
      return { blocked: true, caution: true, reason: interaction.reason || ui('Interação APRS indisponível.', 'APRS interaction unavailable.') };
    }
    if (state.stationExcludeNonMessageable && caution) {
      const reason = digitalVoice
        ? ui('Envio rápido bloqueado: estação identificada como DMR/D-Star.', 'Quick send blocked: station identified as DMR/D-Star.')
        : ui(`Envio rápido bloqueado: SSID -${ssid} está na faixa de infraestrutura (-12 a -15).`, `Quick send blocked: SSID -${ssid} is in the infrastructure range (-12 to -15).`);
      return { blocked: true, caution: true, reason };
    }
    return {
      blocked: false,
      caution,
      reason: caution ? ui('Revise o destino antes de enviar: estação marcada como DMR/D-Star ou SSID de infraestrutura.', 'Review the destination before sending: station marked as DMR/D-Star or infrastructure SSID.') : ''
    };
  }

  async function loadStations(options = {}) {
    try {
      const viewport = $('.stations-table-wrap');
      const previousScrollTop = viewport?.scrollTop || 0;
      const filter = $('#stationFilter').value.trim();
      if (filter) {
        const [visibleRows, catalogRows] = await Promise.all([
          api(`/api/stations?filter=${encodeURIComponent(filter)}`),
          api('/api/stations?filter=')
        ]);
        state.stations = visibleRows;
        state.stationCatalog = catalogRows;
      } else {
        state.stations = await api('/api/stations?filter=');
        state.stationCatalog = state.stations;
      }
      renderAuxViewTrees(state.stationCatalog);
      renderStations();
      renderMessages();
      if (viewport) {
        if (options.scrollToNewest && state.sort.stations.key === 'last_heard' && state.sort.stations.dir === 'desc' && previousScrollTop <= 12) {
          viewport.scrollTop = 0;
        } else {
          viewport.scrollTop = previousScrollTop;
        }
      }
    } catch (err) { console.warn(err); }
  }

  function renderStations() {
    const spec = state.sort.stations;
    const prepared = state.stations
      .filter(stationMatchesViewFilter)
      .map(station => ({ ...station, symbol_type: stationSymbolType(station) }));
    const favoriteRows = prepared.filter(s => isFavorite(s.callsign) || Number(s.favorite || 0) === 1);
    const otherRows = prepared.filter(s => !(isFavorite(s.callsign) || Number(s.favorite || 0) === 1));
    const sortedRows = [...sortedData(favoriteRows, spec), ...sortedData(otherRows, spec)];

    const available = new Set(sortedRows.map(row => normalizedCall(row.callsign)));
    state.stationDisplayOrder = state.stationDisplayOrder.filter(call => available.has(call));
    const ordered = new Set(state.stationDisplayOrder);
    for (const row of sortedRows) {
      const call = normalizedCall(row.callsign);
      if (!ordered.has(call)) {
        state.stationDisplayOrder.push(call);
        ordered.add(call);
      }
    }
    const byCall = new Map(sortedRows.map(row => [normalizedCall(row.callsign), row]));
    const rows = state.stationDisplayOrder.map(call => byCall.get(call)).filter(Boolean);

    const count = $('#stationTotalCount');
    if (count) count.textContent = String(rows.length);

    $('#stationsTable tbody').innerHTML = rows.map(s => {
      const safety = stationMessagingSafety(s);
      const caution = safety.caution
        ? `<span class="station-message-caution" title="${escapeHtml(safety.reason)}">⚠</span>`
        : '';
      const disabled = safety.blocked
        ? ` disabled aria-disabled="true" title="${escapeHtml(safety.reason)}"`
        : ` title="${escapeHtml(ui('Enviar mensagem sem sair da lista', 'Send a message without leaving the list'))}"`;
      return `
      <tr class="station-row${isFavorite(s.callsign) ? ' station-favorite' : ''}" data-callsign="${escapeHtml(s.callsign)}" tabindex="0" title="${escapeHtml(ui('Abrir esta estação no mapa', 'Open this station on the map'))}">
        <td>${favoriteStarHtml(s.callsign)} ${escapeHtml(s.callsign)} ${caution}</td>
        <td class="station-symbol-type">${aprsSymbolHtml(s.symbol_table || '/', s.symbol || '>', 24)} <span>${escapeHtml(s.symbol_type)}</span></td>
        <td class="station-last-heard">${escapeHtml(fmtDate(s.last_heard))}</td>
        <td>${fmtDistKm(s.distance_km, 1)}</td>
        <td>${fmtSpeedKmh(s.speed, 1)}</td>
        <td>${fmtNum(s.course, 0, '°')}</td>
        <td>${fmtAltM(s.altitude, 1)}</td>
        <td translate="no">${escapeHtml(s.info || '')}</td>
        <td class="station-list-actions"><button type="button" class="btn secondary station-list-message-button" data-callsign="${escapeHtml(s.callsign)}"${disabled}>${escapeHtml(ui('Mensagem', 'Message'))}</button></td>
      </tr>`;
    }).join('');

    $$('#stationsTable tbody .station-row').forEach(row => {
      const open = () => focusStationOnMap(row.dataset.callsign);
      row.addEventListener('click', event => {
        if (event.target.closest('.favorite-star, .station-list-message-button')) return;
        open();
      });
      row.addEventListener('keydown', e => {
        if ((e.key === 'Enter' || e.key === ' ') && !e.target.closest('.station-list-message-button')) {
          e.preventDefault();
          open();
        }
      });
    });

    updateSortIndicators('stationsTable', spec);
  }

  function selectedQuickMessageStation() {
    const call = normalizedCall(state.stationQuickSelectedCallsign);
    return state.stations.find(station => normalizedCall(station.callsign) === call) || null;
  }

  function openStationQuickMessage(callsign) {
    const call = normalizedCall(callsign);
    const station = state.stations.find(item => normalizedCall(item.callsign) === call);
    if (!station) return;
    const safety = stationMessagingSafety(station);
    if (safety.blocked) {
      toast(safety.reason, 'error');
      return;
    }
    state.stationQuickSelectedCallsign = call;
    $('#stationQuickMessageCall').textContent = call;
    $('#stationQuickMessageHint').textContent = safety.reason || ui('Envio rápido sem sair da lista de estações.', 'Quick send without leaving the station list.');
    const input = $('#stationQuickMessageText');
    if (input && !input.value && state.stationLastQuickMessage) input.value = state.stationLastQuickMessage;
    $('#stationQuickMessagePanel')?.classList.remove('hidden');
    input?.focus();
  }

  async function sendStationQuickMessage() {
    const station = selectedQuickMessageStation();
    if (!station) return toast(ui('Selecione uma estação para a mensagem rápida.', 'Select a station for quick messaging.'), 'error');
    const safety = stationMessagingSafety(station);
    if (safety.blocked) return toast(safety.reason, 'error');
    const input = $('#stationQuickMessageText');
    const message = String(input?.value || '').trim();
    if (!message) return toast(ui('Informe a mensagem.', 'Enter the message.'), 'error');
    const button = $('#stationQuickMessageSend');
    if (button) button.disabled = true;
    try {
      const result = await api('/api/messages/send', {
        method: 'POST',
        headers: {'Content-Type':'application/json'},
        body: JSON.stringify({ type:'message', to:station.callsign, message, route:'auto', path:'', bulletin_id:'0', group:'' })
      });
      state.stationLastQuickMessage = message;
      localStorage.setItem('pt2vhf_station_last_quick_message', message);
      const count = Number(result.part_count || 1);
      toast(
        count > 1
          ? ui(`Mensagem para ${station.callsign} colocada na fila em ${count} partes.`, `Message to ${station.callsign} queued in ${count} parts.`)
          : ui(`Mensagem para ${station.callsign} colocada na fila.`, `Message to ${station.callsign} queued.`),
        'ok'
      );
      void loadMessages({ scrollToNewest:false });
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      if (button) button.disabled = false;
    }
  }

  // Clique direito: pré-seleciona indicativo e abre o compositor da própria
  // aba Estações, com as mesmas regras e guardas do botão Mensagem.
  $('#stationsTable tbody')?.addEventListener('contextmenu', event => {
    const row = event.target.closest('.station-row[data-callsign]');
    if (!row) return;
    event.preventDefault();
    event.stopPropagation();
    openStationQuickMessage(row.dataset.callsign || '');
  });

  document.addEventListener('click', event => {
    const button = event.target.closest('.station-list-message-button');
    if (!button) return;
    event.preventDefault();
    event.stopPropagation();
    openStationQuickMessage(button.dataset.callsign || '');
  });

  $('#stationQuickMessageSend')?.addEventListener('click', event => {
    event.preventDefault();
    void sendStationQuickMessage();
  });
  $('#stationQuickMessageText')?.addEventListener('keydown', event => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      void sendStationQuickMessage();
    }
  });
  $('#stationQuickReuseLast')?.addEventListener('click', () => {
    const input = $('#stationQuickMessageText');
    if (!input) return;
    input.value = state.stationLastQuickMessage || '';
    input.focus();
  });
  $('#stationQuickMessageClose')?.addEventListener('click', () => {
    $('#stationQuickMessagePanel')?.classList.add('hidden');
  });

  const stationExcludeToggle = $('#stationExcludeNonMessageable');
  if (stationExcludeToggle) stationExcludeToggle.checked = state.stationExcludeNonMessageable;
  stationExcludeToggle?.addEventListener('change', () => {
    state.stationExcludeNonMessageable = stationExcludeToggle.checked;
    localStorage.setItem('pt2vhf_station_exclude_nonmessageable', state.stationExcludeNonMessageable ? '1' : '0');
    renderStations();
  });

  const stationSortMode = $('#stationSortMode');
  if (stationSortMode) stationSortMode.value = state.sort.stations.key;
  stationSortMode?.addEventListener('change', () => {
    const key = stationSortMode.value || 'last_heard';
    state.sort.stations = {
      key,
      type: key === 'distance_km' ? 'number' : 'text',
      dir: key === 'last_heard' ? 'desc' : 'asc'
    };
    state.stationDisplayOrder = [];
    renderStations();
  });

  async function focusStationOnMap(callsign) {
    const call = normalizedCall(callsign);
    let station = state.stations.find(s => normalizedCall(s.callsign) === call);
    if (!station) {
      try {
        await loadStations();
        station = state.stations.find(s => normalizedCall(s.callsign) === call);
      } catch (_) {}
    }
    if (!station) {
      toast(ui(`${call || callsign} ainda não foi encontrada na lista local de estações.`, `${call || callsign} was not found in the local station list.`), 'error');
      return;
    }

    const lat = Number(station.latitude);
    const lon = Number(station.longitude);
    const positionRejected = station.position_valid === false || !!String(station.position_issue || '');
    if (
      positionRejected
      || !Number.isFinite(lat)
      || !Number.isFinite(lon)
      || (Math.abs(lat) < 1e-9 && Math.abs(lon) < 1e-9)
    ) {
      const reason = station.position_issue_label ? ` (${station.position_issue_label})` : '';
      toast(ui(
        `${station.callsign} não possui uma posição válida para exibir no mapa${reason}.`,
        `${station.callsign} does not have a valid position to display on the map${reason}.`
      ), 'error');
      return;
    }

    const mapTab = $('.tab[data-tab="map"]');
    if (mapTab) mapTab.click();

    await new Promise(resolve => setTimeout(resolve, 70));
    state.map?.invalidateSize();
    const zoom = Math.max(state.map?.getZoom() || 4, 13);
    state.map?.setView([lat, lon], zoom, { animate: true });

    let marker = state.markers.get(station.callsign);
    if (!marker) {
      await loadMapData();
      marker = state.markers.get(station.callsign);
    }
    marker?.openPopup();
    if (marker) pulseStation(station.callsign);
  }

  async function clearAllStations() {
    if (!window.confirm('Apagar TODAS as estações e todos os tracklogs armazenados neste computador? Novas estações voltarão a aparecer quando forem recebidas.')) return;
    try {
      const result = await api('/api/stations/clear', { method: 'POST' });
      state.stations = [];
      renderStations();

      for (const marker of state.markers.values()) state.map?.removeLayer(marker);
      for (const line of state.trackLines.values()) state.map?.removeLayer(line);
      state.markers.clear();
      state.trackLines.clear();

      clearTopologyLines();
      await loadMapData();
      await refreshStatus();

      const deletedStations = Number(result.deleted?.stations || 0);
      const deletedTracks = Number(result.deleted?.tracks || 0);
      toast(`Estações limpas (${deletedStations} estação(ões), ${deletedTracks} ponto(s) de tracklog).`, 'ok');
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  async function clearMapTracklogs() {
    if (!window.confirm('Apagar TODOS os tracklogs armazenados neste computador? As estações permanecerão no mapa. Esta ação não pode ser desfeita.')) return;
    try {
      const result = await api('/api/tracks/clear', { method: 'POST' });
      for (const line of state.trackLines.values()) state.map?.removeLayer(line);
      state.trackLines.clear();
      await loadMapData();
      await refreshStatus();
      toast(`Tracklogs apagados (${Number(result.deleted || 0)} ponto(s)).`, 'ok');
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  $('#clearStationsButton')?.addEventListener('click', clearAllStations);
  $('#clearTracklogsButton')?.addEventListener('click', clearMapTracklogs);

  $('#stationFilter').addEventListener('input', debounce(() => {
    state.stationDisplayOrder = [];
    loadStations({ scrollToNewest: true });
  }, 250));

  function calculateAprsPasscode(callsign) {
    const base = String(callsign || '').trim().toUpperCase().split('-')[0];
    if (!/^[A-Z0-9]{1,6}$/.test(base)) return '';

    let hash = 0x73e2;
    for (let i = 0; i < base.length; i += 2) {
      hash ^= base.charCodeAt(i) << 8;
      if (i + 1 < base.length) hash ^= base.charCodeAt(i + 1);
    }
    return String(hash & 0x7fff);
  }

  function updateCalculatedPasscode(force = false) {
    const form = $('#configForm');
    if (!form) return;
    const callsign = form.elements.namedItem('callsign');
    const passcode = form.elements.namedItem('passcode');
    if (!callsign || !passcode) return;

    const calculated = calculateAprsPasscode(callsign.value);
    if (calculated && (force || document.activeElement === callsign || !passcode.value.trim())) {
      passcode.value = calculated;
    }
  }

  // v2.0.3: mesma regra de pt2vhf_aprs/callsign_rules.py. Estrutura ITU (prefixo,
  // dígito, sufixo terminado em letra) e, para PP–PY/ZV–ZZ, o formato brasileiro
  // (duas letras, um dígito, uma a três letras). PQP2TF não passa.
  function isValidAmateurCallsign(value) {
    const call = String(value || '').trim().toUpperCase();
    if (call.length < 3 || call.length > 6) return false;
    if (!/^(?:[A-Z]{1,2}|[0-9][A-Z]|[A-Z][0-9])[0-9][A-Z0-9]{0,3}[A-Z]$/.test(call)) return false;
    if (/^(?:P[P-Y]|Z[V-Z])/.test(call)) return /^(?:P[P-Y]|Z[V-Z])[0-9][A-Z]{1,3}$/.test(call);
    return true;
  }

  function validateCallsignField() {
    const input = $('#callsignInput');
    const status = $('#callsignValidationStatus');
    if (!input) return false;
    const value = String(input.value || '').trim().toUpperCase();
    const valid = isValidAmateurCallsign(value);
    input.setCustomValidity(!value ? '' : (valid ? '' : ui(
      'Use um indicativo de radioamador real, sem SSID (ex.: PY2ABC).',
      'Use a real amateur radio callsign, without SSID (e.g. PY2ABC).'
    )));
    if (status) {
      status.textContent = !value
        ? ui('Obrigatório. O passcode APRS-IS será calculado automaticamente.', 'Required. The APRS-IS passcode will be calculated automatically.')
        : valid
          ? ui('Indicativo válido. Passcode atualizado automaticamente.', 'Valid callsign. Passcode updated automatically.')
          : ui('Indicativo inválido. Use um indicativo de radioamador real, sem SSID (ex.: PY2ABC).', 'Invalid callsign. Use a real amateur radio callsign, without SSID (e.g. PY2ABC).');
      status.classList.toggle('field-status-error', !!value && !valid);
    }
    return valid;
  }

  $('#callsignInput')?.addEventListener('input', () => {
    updateCalculatedPasscode(true);
    validateCallsignField();
    refreshRequiredFieldHighlights();
  });
  $('#callsignInput')?.addEventListener('change', () => {
    updateCalculatedPasscode(true);
    validateCallsignField();
    refreshRequiredFieldHighlights();
  });

  function configFormValues() {
    const form = $('#configForm');
    if (!form) return {};
    const data = {};
    for (const el of [...form.elements]) {
      if (!el.name || el.type === 'file' || el.type === 'submit' || el.type === 'button') continue;
      // O mesmo <form> também contém controles TNC/RF com salvamento próprio.
      // Depois que /api/config foi carregado, somente campos conhecidos por
      // esse endpoint participam do dirty-state e do POST principal.
      if (state.configManagedFields.size && !state.configManagedFields.has(el.name)) continue;
      data[el.name] = el.type === 'checkbox' ? !!el.checked : String(el.value ?? '');
    }
    return data;
  }

  function stableConfigSnapshot(values = {}) {
    return JSON.stringify(Object.keys(values).sort().reduce((acc, key) => {
      acc[key] = values[key];
      return acc;
    }, {}));
  }

  function configFormSnapshot() {
    return stableConfigSnapshot(configFormValues());
  }

  function configSnapshotFromConfig(cfg = {}) {
    const form = $('#configForm');
    const values = configFormValues();
    if (!form) return stableConfigSnapshot(values);
    for (const el of [...form.elements]) {
      if (!el.name || el.type === 'file' || el.type === 'submit' || el.type === 'button') continue;
      if (!Object.prototype.hasOwnProperty.call(cfg, el.name)) continue;
      values[el.name] = el.type === 'checkbox' ? !!cfg[el.name] : String(cfg[el.name] ?? '');
    }
    // Espelhar canonicalizações que a UI aplica sem evento de input/change.
    // Sem isso, 0.1 vs 0.10 ou passcode calculado geram dirty-state fantasma.
    if (Object.prototype.hasOwnProperty.call(values, 'map_zoom_step')) {
      values.map_zoom_step = normalizeMapZoomStep(cfg.map_zoom_step ?? values.map_zoom_step ?? 0.10).toFixed(2);
    }
    if (Object.prototype.hasOwnProperty.call(values, 'passcode') && !String(cfg.passcode || '').trim()) {
      values.passcode = calculateAprsPasscode(cfg.callsign || values.callsign || '');
    }
    return stableConfigSnapshot(values);
  }

  function setConfigDirtyStatus(message = '', error = false) {
    const status = $('#configSaveStatus');
    if (!status) return;
    if (message) {
      status.textContent = message;
      status.classList.add('unsaved');
      status.classList.toggle('is-error', !!error);
      return;
    }
    status.textContent = state.configDirty
      ? ui('Há alterações não salvas.', 'There are unsaved changes.')
      : ui('Configuração sem alterações pendentes.', 'No pending configuration changes.');
    status.classList.toggle('unsaved', state.configDirty);
    status.classList.remove('is-error');
  }

  function applyConfigToForm(cfg = {}, { preserveTouched = false } = {}) {
    const form = $('#configForm');
    if (!form) return;
    for (const [key, value] of Object.entries(cfg)) {
      if (preserveTouched && state.configTouchedFields.has(key)) continue;
      const input = form.elements.namedItem(key);
      if (!input) continue;
      if (input.type === 'checkbox') input.checked = !!value;
      else input.value = value ?? '';
    }
  }

  function syncConfigRuntime(cfg = {}) {
    updateSelectedSymbol();
    const baseCall = String(cfg.callsign || '').toUpperCase().trim();
    const ssid = Number(cfg.ssid || 0);
    state.ownCallsign = baseCall ? (ssid ? `${baseCall}-${ssid}` : baseCall) : '';
    state.soundOnPersonalMessage = !!cfg.sound_on_personal_message;
    state.soundOnStationActivity = !!cfg.sound_on_station_activity;
    state.highlightStationActivity = !!cfg.highlight_station_activity;
    state.trafficAnimationEnabled = cfg.traffic_animation_enabled !== 0 && cfg.traffic_animation_enabled !== false;
    state.messagePopupSeconds = Math.min(60, Math.max(1, Number(cfg.message_popup_seconds || 5)));
    state.language = normalizeLanguage(cfg.language);
    if (!String(cfg.passcode || '').trim()) updateCalculatedPasscode(true);
    validateCallsignField();
    updateAltitudeSourceStatus(cfg.altitude_source, cfg.altitude);
    applyMapPreferences(cfg);
    applyAppearancePreferences(cfg);
    syncMapPreferenceControls();
    syncAppearanceControls();
    syncDmsFromDecimal();
    applyCoordinateMode(localStorage.getItem('pt2vhf_coordinate_mode') || 'decimal');
    applyLanguage(state.language);
    updateUpdateSettingsUi();
    if (state.updateSchedulerReady) rescheduleUpdateChecks();
  }

  function markConfigDirty(event = null) {
    const fieldName = event?.target?.name;
    if (fieldName && state.configManagedFields.size && !state.configManagedFields.has(fieldName)) return;
    if (fieldName) {
      state.configTouchedFields.add(fieldName);
      state.configEditGeneration += 1;
    }
    if (!state.configBaseline) {
      state.configDirty = !!fieldName;
    } else {
      state.configDirty = configFormSnapshot() !== state.configBaseline;
    }
    setConfigDirtyStatus();
  }

  function restoreConfigBaselineLocally() {
    if (state.currentConfig) {
      applyConfigToForm(state.currentConfig);
      syncConfigRuntime(state.currentConfig);
      state.configBaseline = configSnapshotFromConfig(state.currentConfig);
    } else if (state.configBaseline) {
      try {
        const values = JSON.parse(state.configBaseline);
        applyConfigToForm(values);
      } catch (_) {}
    }
    state.configTouchedFields.clear();
    state.configEditGeneration += 1;
    state.configDirty = false;
    setConfigDirtyStatus();
  }

  async function loadConfig({ force = false } = {}) {
    const loadGeneration = ++state.configLoadGeneration;
    const editGenerationAtStart = state.configEditGeneration;
    state.configLoading = true;
    const firstConfigLoad = !state.configLoaded;
    try {
      const cfg = await api('/api/config');
      if (loadGeneration !== state.configLoadGeneration) return false;
      const editedDuringLoad = state.configEditGeneration !== editGenerationAtStart;
      state.currentConfig = cfg;
      const form = $('#configForm');
      state.configManagedFields = new Set(
        Object.keys(cfg || {}).filter(key => !!form?.elements?.namedItem(key))
      );

      if (force) state.configTouchedFields.clear();
      applyConfigToForm(cfg, { preserveTouched: !force && editedDuringLoad });

      // Uma resposta GET lenta nunca pode apagar/rebaselinar uma edição local.
      state.configBaseline = configSnapshotFromConfig(cfg);
      state.configLoaded = true;
      if (!retentionLoaded) void loadRetentionInfo();
      state.configDirty = configFormSnapshot() !== state.configBaseline;

      if (firstConfigLoad) {
        state.trafficMode = 'live';
        state.trafficAnimationEnabled = cfg.traffic_animation_enabled !== 0 && cfg.traffic_animation_enabled !== false;
        state.trafficPlaying = state.trafficAnimationEnabled;
        state.timelineReplayActive = false;
        if ($('#trafficMode')) $('#trafficMode').value = 'live';
      }
      // Uma resposta atrasada pode atualizar o baseline persistido, mas não
      // reaplica preferências visuais por cima de uma edição local em curso.
      if (!editedDuringLoad || force) {
        syncConfigRuntime(cfg);
        updateTrafficAnimationUi();
      }

      if (!state.configDirty) state.configTouchedFields.clear();
      setConfigDirtyStatus();
      document.dispatchEvent(new CustomEvent('pt2vhf-config-loaded', { detail: { config: cfg } }));
      return true;
    } catch (err) {
      toast(err.message, 'error');
      return false;
    } finally {
      if (loadGeneration === state.configLoadGeneration) state.configLoading = false;
    }
  }

  function configChangedPayload() {
    const current = configFormValues();
    let baseline = {};
    try { baseline = state.configBaseline ? JSON.parse(state.configBaseline) : {}; } catch (_) {}
    const changed = {};
    for (const [key, value] of Object.entries(current)) {
      if (JSON.stringify(value) !== JSON.stringify(baseline[key])) changed[key] = value;
    }
    return changed;
  }

  async function saveConfigForm() {
    syncDecimalFromDmsIfNeeded();
    markConfigDirty();
    const data = configFormValues();
    const payload = configChangedPayload();

    if (!Object.keys(payload).length) {
      state.configDirty = false;
      setConfigDirtyStatus();
      return { ok: true, unchanged: true };
    }

    const filterValidation = validateAprsFilterSyntax(data.aprs_filter || '');
    if (!filterValidation.valid) {
      const message = ui(
        `Filtro APRS-IS inválido: ${filterValidation.invalid.join(', ')}`,
        `Invalid APRS-IS filter: ${filterValidation.invalid.join(', ')}`
      );
      toast(message, 'error');
      setConfigDirtyStatus(message, true);
      $('#aprsFilterInput')?.focus();
      return { ok: false, error: message };
    }

    if (Object.prototype.hasOwnProperty.call(payload, 'aprs_filter') && !String(data.aprs_filter || '').trim()) {
      const proceed = window.confirm(ui(
        'O filtro APRS-IS está vazio. Dependendo do servidor e da porta utilizados, o cliente poderá receber um volume muito maior de tráfego, inclusive todo o fluxo disponibilizado nessa conexão.\n\nDeseja continuar sem filtro?',
        'The APRS-IS filter is empty. Depending on the server and port in use, the client may receive a much larger traffic stream, including all traffic made available on that connection.\n\nDo you want to continue without a filter?'
      ));
      if (!proceed) {
        const message = ui('Salvamento cancelado; as alterações foram mantidas.', 'Save cancelled; changes were kept.');
        showConfigSection('aprs');
        $('#aprsFilterInput')?.focus();
        setConfigDirtyStatus(message, true);
        return { ok: false, error: message };
      }
    }

    try {
      const result = await api('/api/config', {
        method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify(payload)
      });
      const savedConfig = result.config || { ...(state.currentConfig || {}), ...payload };
      state.currentConfig = savedConfig;
      window.dispatchEvent(new Event('pt2vhf:config-saved'));
      if (result.restart_required) toast(ui(
        'Acesso Web LAN alterado. Reinicie o aplicativo para aplicar a nova interface de rede.',
        'Web LAN changed. Restart the app to apply the network binding.'
      ), 'warning');
      applyConfigToForm(savedConfig);
      syncConfigRuntime(savedConfig);
      state.configBaseline = configSnapshotFromConfig(savedConfig);
      state.configTouchedFields.clear();
      state.configDirty = false;
      state.configEditGeneration += 1;
      toast(
        result.reconnected
          ? ui('Configuração salva. APRS-IS reconectando com os novos parâmetros.', 'Configuration saved. APRS-IS is reconnecting with the new parameters.')
          : ui('Configuração salva.', 'Configuration saved.'),
        'ok'
      );
      void loadStations();
      const saveStatus = $('#configSaveStatus');
      if (saveStatus) {
        saveStatus.textContent = ui('Configuração salva com sucesso.', 'Configuration saved successfully.');
        saveStatus.classList.remove('unsaved', 'is-error');
        saveStatus.classList.add('saved');
        setTimeout(() => saveStatus.classList.remove('saved'), 2600);
      }
      return { ok: true, unchanged: false };
    } catch (err) {
      const message = String(err?.message || err || ui('Erro desconhecido ao salvar.', 'Unknown save error.'));
      toast(message, 'error');
      setConfigDirtyStatus(message, true);
      return { ok: false, error: message };
    }
  }

  $('#configForm').addEventListener('submit', async e => {
    e.preventDefault();
    await saveConfigForm();
  });
  $('#configForm').addEventListener('input', markConfigDirty);
  $('#configForm').addEventListener('change', markConfigDirty);

  function pendingConfigFeedback(message = '', error = false) {
    const node = $('#unsavedConfigActionStatus');
    if (!node) return;
    node.textContent = message;
    node.classList.toggle('hidden', !message);
    node.classList.toggle('is-error', !!error);
  }

  async function resolveUnsavedConfig(mode) {
    if (state.configTransitionBusy) return;
    const overlay = $('#unsavedConfigModal');
    const target = state.pendingTab;
    if (!target) {
      overlay?.classList.add('hidden');
      return;
    }
    state.configTransitionBusy = true;
    const buttons = [];
    for (const selector of ['#unsavedSaveButton', '#unsavedDiscardButton', '#unsavedCancelButton']) {
      const button = $(selector);
      if (button) buttons.push(button);
    }
    buttons.forEach(button => { button.disabled = true; });
    try {
      if (mode === 'save') {
        pendingConfigFeedback(ui('Salvando alterações…', 'Saving changes…'));
        // Um diálogo nativo de confirmação (ex.: filtro APRS-IS vazio) não
        // deve ficar atrás da sobreposição modal enquanto o save é executado.
        overlay?.classList.add('hidden');
        const result = await saveConfigForm();
        if (!result?.ok) {
          overlay?.classList.remove('hidden');
          pendingConfigFeedback(
            result?.error || ui('Não foi possível salvar.', 'Could not save.'),
            true
          );
          return;
        }
      } else if (mode === 'discard') {
        // Descartar é uma operação local. Nunca depender do backend para sair.
        restoreConfigBaselineLocally();
        overlay?.classList.add('hidden');
      } else {
        overlay?.classList.add('hidden');
        pendingConfigFeedback();
        state.pendingTab = '';
        return;
      }
      overlay?.classList.add('hidden');
      pendingConfigFeedback();
      state.pendingTab = '';
      activateTab(target);
    } catch (err) {
      overlay?.classList.remove('hidden');
      pendingConfigFeedback(String(err?.message || err), true);
      toast(String(err?.message || err), 'error');
    } finally {
      state.configTransitionBusy = false;
      buttons.forEach(button => { button.disabled = false; });
    }
  }

  $('#unsavedSaveButton')?.addEventListener('click', () => { void resolveUnsavedConfig('save'); });
  $('#unsavedDiscardButton')?.addEventListener('click', () => { void resolveUnsavedConfig('discard'); });
  $('#unsavedCancelButton')?.addEventListener('click', () => { void resolveUnsavedConfig('cancel'); });

  async function sendManualBeacon() {
    const buttons = [$('#sendBeaconButton'), $('#headerSendBeaconButton')].filter(Boolean);
    if (buttons.some(button => button.disabled)) return;
    buttons.forEach(button => { button.disabled = true; });
    const altitude = Number($('#altitudeInput')?.value);
    const source = String($('#altitudeSourceInput')?.value || '');
    if (altitude === 0 && source === 'fallback_zero') {
      toast(ui(
        'A altitude ainda está em 0 m porque não foi obtida automaticamente. O beacon será enviado, mas recomendamos informar a altitude real.',
        'Altitude is still 0 m because it was not obtained automatically. The beacon will be sent, but entering the real altitude is recommended.'
      ), 'error');
    }
    try {
      const result = await api('/api/beacon', { method:'POST' });
      const channels = result?.transports || {};
      const describe = (key, name) => {
        const item = channels[key] || {};
        if (item.status === 'sent') return name + ': enviado';
        if (item.status === 'queued') return name + ': enfileirado no TNC';
        if (item.status === 'error') return name + ': falhou (' + (item.error || 'erro') + ')';
        return name + ': indisponível';
      };
      const partial = Object.values(channels).some(item => item.status === 'error');
      toast(describe('aprs_is', 'APRS-IS') + ' · ' + describe('tnc', 'TNC/RF'), partial ? 'error' : 'ok');
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      buttons.forEach(button => { button.disabled = false; });
    }
  }

  $('#sendBeaconButton')?.addEventListener('click', () => { void sendManualBeacon(); });
  $('#headerSendBeaconButton')?.addEventListener('click', () => { void sendManualBeacon(); });

  // v1.15.7: no navegador (Linux sem GTK/Qt, ou "Abrir no navegador") não há janela para
  // fechar o programa; o botão Sair encerra o servidor local. Só aparece no próprio computador.
  (() => {
    const quit = $('#headerQuitButton');
    const local = ['127.0.0.1', 'localhost', '[::1]'].includes(location.hostname);
    if (!quit || !local) return;
    setTimeout(() => { if (!window.pywebview) quit.classList.remove('hidden'); }, 1500);
    quit.addEventListener('click', async () => {
      if (!window.confirm(ui('Encerrar o PT2VHF APRS Client? A conexão APRS-IS e o TNC serão fechados.',
                             'Quit PT2VHF APRS Client? The APRS-IS connection and the TNC will be closed.'))) return;
      try {
        await api('/api/app/quit', { method: 'POST' });
        document.body.innerHTML = `<p style="padding:40px;font:16px system-ui">${escapeHtml(ui('PT2VHF APRS Client encerrado. Pode fechar esta aba.', 'PT2VHF APRS Client has quit. You can close this tab.'))}</p>`;
      } catch (err) { toast(String(err?.message || err), 'error'); }
    });
  })();

  $('#configImportFile').addEventListener('change', async e => {
    const file = e.target.files[0];
    if (!file) return;
    const fd = new FormData();
    fd.append('file', file);
    try {
      await api('/api/config/import', { method: 'POST', body: fd });
      toast('Configuração recuperada do arquivo.', 'ok');
      await loadConfig({ force:true });
    } catch (err) { toast(err.message, 'error'); }
    e.target.value = '';
  });

  function syncMapPreferenceControls() {
    const form = $('#configForm');
    if (!form) return;

    const colorInput = form.elements.namedItem('track_color');
    const colorText = $('#trackColorText');
    const widthInput = form.elements.namedItem('track_width');
    const widthValue = $('#trackWidthValue');
    const brightnessInput = form.elements.namedItem('map_brightness');
    const brightnessValue = $('#mapBrightnessValue');
    const zoomStepInput = form.elements.namedItem('map_zoom_step');
    const radarOpacityInput = form.elements.namedItem('weather_radar_opacity');
    const radarOpacityValue = $('#weatherRadarOpacityValue');
    const elevationMaxInput = form.elements.namedItem('elevation_slider_max');
    const elevationMaxValue = $('#elevationSliderMaxValue');
    const elevationOpacityInput = form.elements.namedItem('elevation_opacity');
    const elevationOpacityValue = $('#elevationOpacityValue');
    const temporaryColor = form.elements.namedItem('topology_rf_temporary_color');
    const temporaryColorText = $('#topologyRfTemporaryColorText');
    const mobileColor = form.elements.namedItem('topology_rf_mobile_color');
    const mobileColorText = $('#topologyRfMobileColorText');
    const mobileWidth = form.elements.namedItem('topology_rf_mobile_width');
    const mobileWidthValue = $('#topologyRfMobileWidthValue');
    const temporaryWidth = form.elements.namedItem('topology_rf_temporary_width');
    const temporaryWidthValue = $('#topologyRfTemporaryWidthValue');
    const topologyRfColor = form.elements.namedItem('topology_rf_color');
    const topologyRfColorText = $('#topologyRfColorText');
    const topologyIgateColor = form.elements.namedItem('topology_igate_color');
    const topologyIgateColorText = $('#topologyIgateColorText');
    const topologyWidth = form.elements.namedItem('topology_width');
    const topologyWidthValue = $('#topologyWidthValue');

    if (colorInput && colorText) colorText.value = colorInput.value || '#3ba6ff';
    if (widthInput && widthValue) widthValue.textContent = `${widthInput.value || 2} px`;
    if (brightnessInput && brightnessValue) brightnessValue.textContent = `${brightnessInput.value || 100}%`;
    if (zoomStepInput) zoomStepInput.value = normalizeMapZoomStep(zoomStepInput.value || state.mapConfig.map_zoom_step || 0.10).toFixed(2);
    if (radarOpacityInput && radarOpacityValue) radarOpacityValue.textContent = `${radarOpacityInput.value || 55}%`;
    if (elevationMaxInput && elevationMaxValue) elevationMaxValue.textContent = elevationMetersText(elevationMaxInput.value || 3000);
    if (elevationOpacityInput && elevationOpacityValue) elevationOpacityValue.textContent = `${elevationOpacityInput.value || 55}%`;
    syncElevationControls();
    if (mobileColor && mobileColorText) mobileColorText.value = mobileColor.value || '#ff8c3b';
    if (mobileWidth && mobileWidthValue) mobileWidthValue.textContent = `${mobileWidth.value || 3} px`;
    if (temporaryColor && temporaryColorText) temporaryColorText.value = temporaryColor.value || '#00d9ef';
    if (temporaryWidth && temporaryWidthValue) temporaryWidthValue.textContent = `${temporaryWidth.value || 3} px`;
    if (topologyRfColor && topologyRfColorText) topologyRfColorText.value = topologyRfColor.value || '#ffff00';
    if (topologyIgateColor && topologyIgateColorText) topologyIgateColorText.value = topologyIgateColor.value || '#ffff00';
    if (topologyWidth && topologyWidthValue) topologyWidthValue.textContent = `${topologyWidth.value || 1} px`;
  }

  function previewTrackStyleFromForm() {
    const form = $('#configForm');
    if (!form) return;
    state.mapConfig.track_color = form.elements.namedItem('track_color')?.value || '#3ba6ff';
    state.mapConfig.track_width = Number(form.elements.namedItem('track_width')?.value || 2);
    for (const line of state.trackLines.values()) {
      line.setStyle({ color: state.mapConfig.track_color, weight: state.mapConfig.track_width, opacity: .78 });
    }
    syncMapPreferenceControls();
    updateMapLegend();
  }

  $('#configForm')?.elements.namedItem('track_color')?.addEventListener('input', e => {
    const colorText = $('#trackColorText');
    if (colorText) colorText.value = e.target.value;
    previewTrackStyleFromForm();
  });

  $('#trackColorText')?.addEventListener('input', e => {
    let value = e.target.value.trim();
    if (!value.startsWith('#')) value = '#' + value;
    if (/^#[0-9a-fA-F]{6}$/.test(value)) {
      const colorInput = $('#configForm')?.elements.namedItem('track_color');
      if (colorInput) colorInput.value = value;
      previewTrackStyleFromForm();
    }
  });

  $('#trackWidth')?.addEventListener('input', previewTrackStyleFromForm);

  $('#mapBrightness')?.addEventListener('input', e => {
    const out = $('#mapBrightnessValue');
    if (out) out.textContent = `${e.target.value}%`;
    const tilePane = state.map?.getPane('tilePane');
    if (tilePane) tilePane.style.filter = `brightness(${e.target.value}%)`;
  });

  $('#mapZoomStep')?.addEventListener('change', e => {
    const options = applyMapZoomPreferences(e.target.value);
    e.target.value = options.step.toFixed(2);
    markConfigDirty();
    toast(ui(
      `Step do zoom aplicado: ${options.step.toLocaleString(currentLocale(), {minimumFractionDigits:2, maximumFractionDigits:2})}.`,
      `Map zoom step applied: ${options.step.toFixed(2)}.`
    ), 'ok');
  });

  $('#resetMapZoomButton')?.addEventListener('click', () => {
    const input = $('#mapZoomStep');
    if (!input) return;
    input.value = '0.10';
    applyMapZoomPreferences(0.10);
    markConfigDirty();
    toast(ui(
      'Zoom restaurado para o padrão 0,10. Clique em Salvar configuração para persistir.',
      'Zoom restored to the 0.10 default. Click Save configuration to persist.'
    ), 'ok');
  });

  $('#weatherRadarOpacity')?.addEventListener('input', e => {
    const value = Math.min(100, Math.max(10, Number(e.target.value || 55)));
    state.mapConfig.weather_radar_opacity = value;
    const out = $('#weatherRadarOpacityValue');
    if (out) out.textContent = `${value}%`;
    if (state.weatherRadarLayer) state.weatherRadarLayer.setOpacity(value / 100);
  });

  $('#elevationSliderMax')?.addEventListener('input', e => {
    if (e.target.value !== '') setElevationSliderMax(e.target.value, { markDirty: true });
  });
  $('#elevationSliderMax')?.addEventListener('change', e => setElevationSliderMax(e.target.value, { markDirty: true }));
  $('#elevationOpacity')?.addEventListener('input', e => setElevationOpacity(e.target.value, { markDirty: true }));
  $('#elevationColor')?.addEventListener('input', e => setElevationColor(e.target.value, { markDirty: true }));
  $('#elevationOpacity')?.addEventListener('change', e => setElevationOpacity(e.target.value, { markDirty: true }));

  function previewTopologyStyleFromForm() {
    const form = $('#configForm');
    if (!form) return;
    state.mapConfig.topology_rf_mobile_color = form.elements.namedItem('topology_rf_mobile_color')?.value || '#ff8c3b';
    state.mapConfig.topology_rf_mobile_width = Number(form.elements.namedItem('topology_rf_mobile_width')?.value || 3);
    state.mapConfig.topology_rf_temporary_color = form.elements.namedItem('topology_rf_temporary_color')?.value || '#00d9ef';
    state.mapConfig.topology_rf_temporary_width = Number(form.elements.namedItem('topology_rf_temporary_width')?.value || 3);
    state.mapConfig.topology_rf_color = form.elements.namedItem('topology_rf_color')?.value || '#ffff00';
    state.mapConfig.topology_igate_color = form.elements.namedItem('topology_igate_color')?.value || '#ffff00';
    state.mapConfig.topology_width = Number(form.elements.namedItem('topology_width')?.value || 1);
    syncMapPreferenceControls();
    if (state.topologyEnabled) loadTopology();
    else {
      for (const line of state.topologyLines.values()) {
        const kind = line._pt2vhfEdge?.kind || (line.options?.dashArray ? 'igate' : 'rf');
        line.setStyle({
          color: kind === 'rf_mobile' ? state.mapConfig.topology_rf_mobile_color :
            kind === 'rf_temp' ? state.mapConfig.topology_rf_temporary_color :
            kind === 'igate' ? state.mapConfig.topology_igate_color : state.mapConfig.topology_rf_color,
          weight: kind === 'rf_mobile' ? state.mapConfig.topology_rf_mobile_width :
            kind === 'rf_temp' ? state.mapConfig.topology_rf_temporary_width : state.mapConfig.topology_width
        });
      }
    }
    updateMapLegend();
  }

  function bindTopologyColor(name, textSelector) {
    const colorInput = $('#configForm')?.elements.namedItem(name);
    const textInput = $(textSelector);
    colorInput?.addEventListener('input', () => {
      if (textInput) textInput.value = colorInput.value;
      previewTopologyStyleFromForm();
    });
    textInput?.addEventListener('input', () => {
      let value = textInput.value.trim();
      if (!value.startsWith('#')) value = '#' + value;
      if (/^#[0-9a-fA-F]{6}$/.test(value) && colorInput) {
        colorInput.value = value;
        previewTopologyStyleFromForm();
      }
    });
  }

  bindTopologyColor('topology_rf_mobile_color', '#topologyRfMobileColorText');
  $('#topologyRfMobileWidth')?.addEventListener('input', previewTopologyStyleFromForm);
  bindTopologyColor('topology_rf_temporary_color', '#topologyRfTemporaryColorText');
  $('#topologyRfTemporaryWidth')?.addEventListener('input', previewTopologyStyleFromForm);
  bindTopologyColor('topology_rf_color', '#topologyRfColorText');
  bindTopologyColor('topology_igate_color', '#topologyIgateColorText');
  $('#topologyWidth')?.addEventListener('input', previewTopologyStyleFromForm);

  $('#resetTopologyStyleButton')?.addEventListener('click', () => {
    const form = $('#configForm');
    if (!form) return;
    form.elements.namedItem('topology_rf_mobile_color').value = '#ff8c3b';
    form.elements.namedItem('topology_rf_mobile_width').value = '3';
    form.elements.namedItem('topology_rf_temporary_color').value = '#00d9ef';
    form.elements.namedItem('topology_rf_temporary_width').value = '3';
    form.elements.namedItem('topology_rf_color').value = '#ffff00';
    form.elements.namedItem('topology_igate_color').value = '#ffff00';
    form.elements.namedItem('topology_width').value = '1';
    previewTopologyStyleFromForm();
    markConfigDirty();
    toast(ui('Visual da topologia restaurado ao padrão. Clique em Salvar configuração para persistir.', 'Topology appearance restored to defaults. Click Save to persist.'), 'ok');
  });

  function syncAppearanceControls() {
    const form = $('#configForm');
    if (!form) return;
    const pairs = [
      ['messages_font_size', '#messagesFontSizeValue', v => `${v || 12} px`],
      ['stations_font_size', '#stationsFontSizeValue', v => `${v || 12} px`],
      ['logs_font_size', '#logsFontSizeValue', v => `${v || 12} px`],
      ['statistics_font_size', '#statisticsFontSizeValue', v => `${v || 13} px`],
      ['messages_line_height', '#messagesLineHeightValue', v => `${Number(v || 1.35).toLocaleString(currentLocale(), {minimumFractionDigits:2, maximumFractionDigits:2})}×`],
      ['stations_line_height', '#stationsLineHeightValue', v => `${Number(v || 1.25).toLocaleString(currentLocale(), {minimumFractionDigits:2, maximumFractionDigits:2})}×`],
      ['logs_line_height', '#logsLineHeightValue', v => `${Number(v || 1.30).toLocaleString(currentLocale(), {minimumFractionDigits:2, maximumFractionDigits:2})}×`],
    ];
    for (const [name, selector, formatter] of pairs) {
      const input = form.elements.namedItem(name);
      const output = $(selector);
      if (input && output) output.textContent = formatter(input.value);
    }
  }

  function previewAppearanceFromForm() {
    const form = $('#configForm');
    if (!form) return;
    applyAppearancePreferences({
      app_theme: form.elements.namedItem('app_theme')?.value || 'dark',
      messages_font_family: form.elements.namedItem('messages_font_family')?.value || 'system',
      messages_font_size: form.elements.namedItem('messages_font_size')?.value || 12,
      messages_font_weight: form.elements.namedItem('messages_font_weight')?.value || 'normal',
      messages_line_height: form.elements.namedItem('messages_line_height')?.value || 1.35,
      stations_font_family: form.elements.namedItem('stations_font_family')?.value || 'system',
      stations_font_size: form.elements.namedItem('stations_font_size')?.value || 12,
      stations_font_weight: form.elements.namedItem('stations_font_weight')?.value || 'normal',
      stations_line_height: form.elements.namedItem('stations_line_height')?.value || 1.25,
      logs_font_family: form.elements.namedItem('logs_font_family')?.value || 'consolas',
      logs_font_size: form.elements.namedItem('logs_font_size')?.value || 12,
      logs_font_weight: form.elements.namedItem('logs_font_weight')?.value || 'normal',
      logs_line_height: form.elements.namedItem('logs_line_height')?.value || 1.30,
      statistics_font_size: form.elements.namedItem('statistics_font_size')?.value || 13
    });
    state.language = normalizeLanguage(form.elements.namedItem('language')?.value);
    applyLanguage(state.language);
    syncAppearanceControls();
  }


  function updateSelectedSymbol() {
    const form = $('#configForm');
    const table = form.elements.symbol_table.value || '/';
    const symbol = form.elements.symbol.value || '>';
    $('#selectedSymbolPreview').innerHTML = `${aprsSymbolHtml(table, symbol, 48)} <span><strong>${escapeHtml(table + symbol)}</strong><br><small>Tabela ${table === '/' ? 'primária' : 'secundária'}</small></span>`;
  }

  function renderSymbolGrid(table) {
    const symbols = symbolRows.join('');
    $('#symbolGrid').innerHTML = [...symbols].map(sym => `
      <button type="button" class="symbol-choice" data-symbol="${escapeHtml(sym)}">
        ${aprsSymbolHtml(table, sym, 24)}<span class="symbol-code">${escapeHtml(table + sym)}</span>
      </button>`).join('');
    $$('#symbolGrid .symbol-choice').forEach(btn => btn.addEventListener('click', () => {
      const form = $('#configForm');
      form.elements.symbol_table.value = table;
      form.elements.symbol.value = btn.dataset.symbol;
      updateSelectedSymbol();
      markConfigDirty();
      $('#symbolModal').classList.add('hidden');
    }));
  }

  for (const name of [
    'app_theme','language',
    'messages_font_family','messages_font_size','messages_font_weight','messages_line_height',
    'stations_font_family','stations_font_size','stations_font_weight','stations_line_height',
    'logs_font_family','logs_font_size','logs_font_weight','logs_line_height',
    'statistics_font_size'
  ]) {
    const el = $('#configForm')?.elements.namedItem(name);
    el?.addEventListener('input', previewAppearanceFromForm);
    el?.addEventListener('change', previewAppearanceFromForm);
  }

  function resetTypography(prefix, defaults) {
    const form = $('#configForm');
    if (!form) return;
    for (const [suffix, value] of Object.entries(defaults)) {
      const el = form.elements.namedItem(`${prefix}_${suffix}`);
      if (el) el.value = String(value);
    }
    previewAppearanceFromForm();
    markConfigDirty();
    toast(ui('Formatação restaurada ao padrão. Clique em Salvar para persistir.', 'Formatting restored to defaults. Click Save to persist.'), 'ok');
  }
  $('#resetMessagesTypography')?.addEventListener('click', () => resetTypography('messages', {font_family:'system',font_size:12,font_weight:'normal',line_height:1.35}));
  $('#resetStationsTypography')?.addEventListener('click', () => resetTypography('stations', {font_family:'system',font_size:12,font_weight:'normal',line_height:1.25}));
  $('#resetLogsTypography')?.addEventListener('click', () => resetTypography('logs', {font_family:'consolas',font_size:12,font_weight:'normal',line_height:1.30}));
  $('#resetStatisticsTypography')?.addEventListener('click', () => resetTypography('statistics', {font_size:13}));

  $('#chooseSymbolButton').addEventListener('click', () => {
    const form = $('#configForm');
    state.symbolTable = form.elements.symbol_table.value === '\\' ? '\\' : '/';
    $$('.symbol-tab').forEach(b => b.classList.toggle('active', b.dataset.symbolTable === state.symbolTable));
    renderSymbolGrid(state.symbolTable);
    $('#symbolModal').classList.remove('hidden');
  });
  $('#closeSymbolModal').addEventListener('click', () => $('#symbolModal').classList.add('hidden'));
  $('#symbolModal').addEventListener('click', e => { if (e.target.id === 'symbolModal') e.currentTarget.classList.add('hidden'); });
  $$('.symbol-tab').forEach(btn => btn.addEventListener('click', () => {
    state.symbolTable = btn.dataset.symbolTable;
    $$('.symbol-tab').forEach(b => b.classList.toggle('active', b === btn));
    renderSymbolGrid(state.symbolTable);
  }));


  const EN_TEXT = new Map(Object.entries({
    'MAPA':'MAP',
    'Mensagens':'Messages',
    'Estações':'Stations',
    'Configuração':'Settings',
    'Ajuda':'Help',
    'Estações recebidas:':'Stations received:',
    'Pacotes APRS-IS:':'APRS-IS packets:',
    'Conectar':'Connect',
    'Desconectar':'Disconnect',
    'Desconectado':'Disconnected',
    'Enviar Beacon':'Send Beacon',
    'Web local:':'Local web:',
    'Web LAN:':'Web LAN:',
    'Copiar endereço Web':'Copy web address',
    'Copiar endereço Web local':'Copy local web address',
    'Copiar endereço para acesso por outro dispositivo da rede local':'Copy address for access from another device on the LAN',
    'Endereço Web copiado.':'Web address copied.',
    'Copie o endereço Web:':'Copy the web address:',
    'Permitir acesso Web pela rede local (LAN)':'Allow web access from the local network (LAN)',
    'Desligado por padrão. Ao alterar, salve e reinicie o aplicativo para aplicar o novo bind. Não expõe automaticamente à Internet.':'Off by default. After changing it, save and restart the application to apply the new bind. It does not automatically expose the application to the Internet.',
    'Mensagens agendadas e melhorias de usabilidade':'Scheduled messages and usability improvements',
    'Verificando versão…':'Checking version…',
    'Mensagens APRS':'APRS Messages',
    'Agendadas':'Scheduled',
    'Mensagens programadas':'Scheduled messages',
    'Envio único ou recorrente para estação, lista de estações, boletim ou grupo APRS.':'One-time or recurring delivery to a station, station list, bulletin or APRS group.',
    'Novo agendamento':'New schedule',
    'Fechar':'Close',
    'Agendamento':'Schedule',
    'Nome':'Name',
    'Ativo':'Enabled',
    'Recorrência':'Recurrence',
    'Envio único':'One-time',
    'Semanal':'Weekly',
    'Data e hora':'Date and time',
    'Dia da semana':'Day of week',
    'Horário':'Time',
    'Segunda-feira':'Monday',
    'Terça-feira':'Tuesday',
    'Quarta-feira':'Wednesday',
    'Quinta-feira':'Thursday',
    'Sexta-feira':'Friday',
    'Sábado':'Saturday',
    'Domingo':'Sunday',
    'Tipo de destino':'Target type',
    'Estação específica':'Specific station',
    'Lista de estações':'Station list',
    'Boletim APRS':'APRS bulletin',
    'Grupo APRS':'APRS group',
    'Lista salva':'Saved list',
    'Indicativos adicionais':'Additional callsigns',
    'Linha do boletim':'Bulletin line',
    'Rota':'Route',
    'Intervalo entre destinos (s)':'Interval between targets (s)',
    'Se a rota estiver indisponível':'If the route is unavailable',
    'Registrar falha e pular ocorrência':'Record failure and skip occurrence',
    'Tentar novamente depois':'Retry later',
    'Tentar novamente após (min)':'Retry after (min)',
    'Em lista, continuar com os demais se um destino falhar':'For lists, continue with the remaining targets if one fails',
    'Salvar agendamento':'Save schedule',
    'Limpar formulário':'Clear form',
    'Horários semanais usam o fuso local do sistema. Agendamentos ficam gravados no banco local.':'Weekly times use the system local time zone. Schedules are stored in the local database.',
    'Listas de destinatários':'Recipient lists',
    'Lista existente':'Existing list',
    'Nome da lista':'List name',
    'Indicativos':'Callsigns',
    'Salvar lista':'Save list',
    'Excluir lista':'Delete list',
    'Próxima execução':'Next run',
    'Última execução':'Last run',
    'Ações':'Actions',
    'Executar agora':'Run now',
    'Editar':'Edit',
    'Desativar':'Disable',
    'Ativar':'Enable',
    'Excluir':'Delete',
    'Step do zoom do mapa':'Map zoom step',
    'Muito fino — 0,05':'Very fine — 0.05',
    'Fino — 0,10 (padrão)':'Fine — 0.10 (default)',
    'Médio — 0,25':'Medium — 0.25',
    'Rápido — 0,50':'Fast — 0.50',
    'Clássico — 1,00':'Classic — 1.00',
    'Ajusta imediatamente o passo dos botões +/− e a sensibilidade da roda/touchpad.':'Immediately adjusts the +/− button step and mouse wheel/touchpad sensitivity.',
    'Restaurar zoom padrão':'Restore default zoom',
    'Conteúdo':'Content',
    'Marcar tudo':'Select all',
    'Desmarcar tudo':'Clear all',
    'Grupos':'Groups',
    'Ver':'View',
    'Há filtros de estação ativos.':'Station filters are active.',
    'Todas as categorias de estação estão visíveis.':'All station categories are visible.',
    'Todas as categorias de conteúdo estão visíveis.':'All content categories are visible.',
    'Mostrar mensagens':'Show messages',
    'Mostrar boletins':'Show bulletins',
    'Ocultar telemetria':'Hide telemetry',
    'Ordenar':'Sort',
    'Ícone / tipo':'Icon / type',
    'Evitar DMR/D-Star e SSIDs -12 a -15':'Avoid DMR/D-Star and SSIDs -12 to -15',
    'Mensagem rápida para':'Quick message to',
    'Selecione Enviar mensagem em uma estação da lista.':'Select Send message on a station in the list.',
    'Usar último texto':'Use last text',
    'O texto permanece disponível para a próxima estação. A lista, filtros e posição de rolagem não mudam após o envio.':'The text remains available for the next station. The list, filters and scroll position do not change after sending.',
    'Ação':'Action',
    'Agrupar por remetente':'Group by sender',
    'Minhas mensagens':'My messages',
    'Limpar mensagens':'Clear messages',
    'Apagar todas':'Delete all',
    'Limpar':'Clear',
    'Exportar KML':'Export KML',
    'Exportar dados em KML':'Export data to KML',
    'Estações':'Stations',
    'Posições':'Positions',
    'Tracklogs':'Tracklogs',
    'Topologia / enlaces':'Topology / links',
    'Gerar KML':'Generate KML',
    'Cancelar':'Cancel',
    'Remetente':'Sender',
    'Data':'Date',
    'Filtro por origem':'Source filter',
    'Filtrar (origem, destino ou texto)':'Filter (sender, recipient or text)',
    'De':'From',
    'Para':'To',
    'Tipo':'Type',
    'Mensagem':'Message',
    'Hora':'Time',
    'Status':'Status',
    'Conversas':'Conversations',
    'Conversa com':'Conversation with',
    'Tipo':'Type',
    'Destino':'Destination',
    'Boletim geral':'General bulletin',
    'Boletim de grupo':'Group bulletin',
    'Linha':'Line',
    'Grupo':'Group',
    'Enviar':'Send',
    'Últimos dados conhecidos de cada estação recebida.':'Latest known data for each received station.',
    'Limpar tracklogs':'Clear tracklogs',
    'Limpar estações':'Clear stations',
    'Filtro':'Filter',
    'Indicativo':'Callsign',
    'Última recepção':'Last heard',
    'Distância':'Distance',
    'Velocidade':'Speed',
    'Curso':'Course',
    'Altitude':'Altitude',
    'Informação':'Information',
    'Log APRS-IS':'APRS-IS Log',
    'Pesquisar no Log':'Search log',
    'Direção':'Direction',
    'Linhas':'Lines',
    'Todos':'All',
    'Acompanhar mais recentes no topo':'Keep newest at top',
    'Limpar log':'Clear log',
    'Os dados ficam persistidos no SQLite local. Para transmitir ao APRS-IS, a conexão precisa estar verificada.':'Data is stored in the local SQLite database. To transmit to APRS-IS, the connection must be verified.',
    'APRS / Estação':'APRS / Station',
    'Aplicativo':'Application',
    'Estação':'Station',
    'Obrigatório':'Required',
    'Passcode APRS-IS':'APRS-IS passcode',
    'SSID':'SSID',
    'Comentário':'Comment',
    'Formato das coordenadas':'Coordinate format',
    'Decimal':'Decimal',
    'Graus / minutos / segundos':'Degrees / minutes / seconds',
    'Usar minha localização atual':'Use my current location',
    'Latitude':'Latitude',
    'Longitude':'Longitude',
    'Graus':'Degrees',
    'Min':'Min',
    'Seg':'Sec',
    'Altitude (m)':'Altitude (m)',
    'E-mail':'Email',
    'Ícone APRS':'APRS icon',
    'Escolher ícone':'Choose icon',
    'Servidor':'Server',
    'Porta':'Port',
    'Filtro APRS-IS':'APRS-IS filter',
    'Beacon (minutos)':'Beacon (minutes)',
    'Conectar ao iniciar':'Connect at startup',
    'Editor gráfico de filtro':'Graphical filter editor',
    'Abrir editor':'Open editor',
    'Fechar editor':'Close editor',
    'Raio a partir da posição da estação (km)':'Radius from station position (km)',
    'Prefixos de indicativo':'Callsign prefixes',
    'Indicativos exatos':'Exact callsigns',
    'Tipos de pacote':'Packet types',
    'Posição':'Position',
    'Meteorologia':'Weather',
    'Telemetria':'Telemetry',
    'Objetos':'Objects',
    'Itens':'Items',
    'Gerar filtro':'Generate filter',
    'Restaurar r/2000':'Restore r/2000',
    'Salvar configuração APRS':'Save APRS settings',
    'Enviar beacon agora':'Send beacon now',
    'Mapa':'Map',
    'Tipo de mapa':'Map type',
    'Interface local':'Local interface',
    'Porta local escolhida automaticamente na inicialização':'Local port selected automatically at startup',
    'detectando…':'detecting…',
    'Topográfico':'Topographic',
    'Claro — OpenStreetMap':'Light — OpenStreetMap',
    'Escuro — OpenStreetMap':'Dark — OpenStreetMap',
    'Humanitário / HOT':'Humanitarian / HOT',
    'Satélite':'Satellite',
    'OpenStreetMap, Claro, Escuro, CyclOSM, Humanitário / HOT, OSM.DE e ÖPNVKarte usam dados OpenStreetMap; Topográfico usa OpenTopoMap e Satélite usa Esri World Imagery. Claro e Escuro não exigem API key. A camada Clima usa RainViewer e Relevo com corte usa dados DEM Terrarium.':'OpenStreetMap, Light, Dark, CyclOSM, Humanitarian / HOT, OSM.DE and ÖPNVKarte use OpenStreetMap data; Topographic uses OpenTopoMap and Satellite uses Esri World Imagery. Light and Dark do not require an API key. Weather uses RainViewer and Relief cutoff uses Terrarium DEM data.',
    'Escolha entre OpenStreetMap, OpenTopoMap, Claro, Escuro, CyclOSM, Humanitário / HOT, OSM.DE, ÖPNVKarte e Satélite.':'Choose between OpenStreetMap, OpenTopoMap, Light, Dark, CyclOSM, Humanitarian / HOT, OSM.DE, ÖPNVKarte and Satellite.',
    'Cor dos tracklogs':'Tracklog color',
    'Espessura dos tracklogs':'Tracklog width',
    'Brilho do mapa':'Map brightness',
    'Cor da topologia RF':'RF topology color',
    'Cor da topologia via IGate':'IGate topology color',
    'Espessura da topologia':'Topology width',
    'Restaurar topologia padrão':'Restore topology defaults',
    'Aparência e aplicativo':'Appearance and application',
    'Tema da aplicação':'Application theme',
    'Escuro - padrão':'Dark - default',
    'Claro':'Light',
    'Idioma / Language':'Language / Idioma',
    'Português - padrão':'Portuguese - default',
    'English':'English',
    'Abrir também no navegador ao iniciar':'Also open in browser at startup',
    'Fonte':'Font',
    'Tamanho':'Size',
    'Tocar sinal sonoro ao receber mensagem para minha estação':'Play a sound when a message for my station arrives',
    'Duração do aviso na aba Mensagens':'Alert duration in Messages tab',
    'Salvar configurações do aplicativo':'Save application settings',
    'Backup da configuração':'Configuration backup',
    'Salvar em arquivo':'Save to file',
    'Recuperar de arquivo':'Restore from file',
    'Primeiros passos':'Getting started',
    'Configure sua estação antes de conectar ao APRS-IS':'Configure your station before connecting to APRS-IS',
    'Abrir Configuração':'Open Settings',
    'Dúvidas, dificuldades ou sugestões?':'Questions, problems or suggestions?',
    'Fale comigo':'Contact me',
    'Nova mensagem APRS':'New APRS message',
    'Mensagem para esta estação':'Message for this station',
    'Responder':'Reply',
    'Fechar aviso':'Close alert',
    'OK':'OK',
    'Topologia observada':'Observed topology'
  }));


  Object.entries({
    'Grupo de configurações':'Settings group',
    'Campos marcados como':'Fields marked as',
    'precisam ser preenchidos antes de conectar ao APRS-IS.':'must be filled in before connecting to APRS-IS.',
    'calculado automaticamente':'calculated automatically',
    'Calculado automaticamente pelo indicativo-base; o SSID não altera o código.':'Calculated automatically from the base callsign; SSID does not change the code.',
    'Os valores em graus/minutos/segundos são convertidos automaticamente para decimal antes de salvar.':'Degrees/minutes/seconds values are automatically converted to decimal before saving.',
    'opcional':'optional',
    'usa sua latitude/longitude configuradas como centro e recebe estações em um raio de 2.000 km. O campo continua totalmente editável para filtros manuais.':'uses your configured latitude/longitude as the center and receives stations within a 2,000 km radius. The field remains fully editable for manual filters.',
    'Monte os componentes abaixo e gere a string APRS-IS automaticamente.':'Choose the components below and generate the APRS-IS filter string automatically.',
    'Gera':'Generates',
    'Se o filtro for deixado vazio, o programa pedirá confirmação antes de salvar. Dependendo do servidor/porta, isso pode resultar em um fluxo de tráfego muito amplo.':'If the filter is left empty, the program will ask for confirmation before saving. Depending on the server/port, this can result in a very broad traffic stream.',
    'Camadas':'Layers',
    'Clima':'Weather',
    'Ativado':'Enabled',
    'Desativado':'Disabled',
    'Claro':'Light',
    'Escuro':'Dark',
    'Satélite — Esri World Imagery':'Satellite - Esri World Imagery',
    'Relevo com corte':'Relief cutoff',
    'Corte do relevo':'Relief cutoff',
    'Máximo do slider de corte do relevo':'Relief cutoff slider maximum',
    'Opacidade do relevo com corte':'Relief cutoff opacity',
    'Controla a transparência do radar de chuva exibido em Mapa → Camadas → Clima.':'Controls the transparency of the rain radar shown in Map → Layers → Weather.',
    'Define o topo da escala do slider vertical da camada Relevo com corte. Padrão: 3.000 m.':'Sets the top of the vertical slider scale for the Relief cutoff layer. Default: 3,000 m.',
    'A camada mostra apenas terreno com altitude igual ou superior à cota escolhida no slider.':'The layer shows only terrain at or above the cutoff selected on the slider.',
    'Cor dos enlaces RF':'RF link color',
    'Cor dos enlaces IGate':'IGate link color',
    'Padrão: topologia amarela (#ffff00), 1 px.':'Default: yellow topology (#ffff00), 1 px.',
    'OpenStreetMap e OpenTopoMap usam cartografia colaborativa. A opção Satélite usa Esri World Imagery. Cores e espessura da topologia são aplicadas imediatamente e persistidas ao salvar.':'OpenStreetMap and OpenTopoMap use collaborative cartography. Satellite mode uses Esri World Imagery. Topology colors and width are applied immediately and persisted when saving.',
    'A alteração é aplicada imediatamente e fica salva após clicar em Salvar.':'The change is applied immediately and persisted after clicking Save.',
    'O idioma é aplicado imediatamente à interface.':'The language is applied immediately to the interface.',
    'Sistema':'System',
    'Tempo, em segundos, antes do pequeno aviso fechar automaticamente. Ele também pode ser fechado manualmente.':'Time in seconds before the compact alert closes automatically. It can also be closed manually.',
    'Tema, idioma, fontes e tamanhos são aplicados à interface e persistidos no banco local.':'Theme, language, fonts and sizes are applied to the interface and stored in the local database.',
    'O arquivo exportado contém o passcode APRS-IS em texto legível. Guarde-o em local seguro.':'The exported file contains the APRS-IS passcode in readable text. Keep it in a secure location.',
    'Guia rápido para configurar, usar e diagnosticar o PT2VHF APRS Client.':'Quick guide to configure, use and troubleshoot PT2VHF APRS Client.',
    'Na aba':'In the',
    'informe seu indicativo, SSID, posição e parâmetros APRS-IS. O passcode é calculado automaticamente a partir do indicativo-base.':'tab, enter your callsign, SSID, position and APRS-IS parameters. The passcode is calculated automatically from the base callsign.',
    '1. Estação':'1. Station',
    '2. APRS-IS':'2. APRS-IS',
    '3. Mapa':'3. Map',
    '4. Mensagens e boletins':'4. Messages and bulletins',
    '5. Estações':'5. Stations',
    '6. Log APRS-IS':'6. APRS-IS Log',
    '7. Atualizações':'7. Updates',
    '8. Banco e backup':'8. Database and backup',
    'Diagnóstico rápido':'Quick troubleshooting',
    'Indicativo:':'Callsign:',
    'informe o seu indicativo radioamador. O SSID identifica a finalidade da estação, por exemplo':'enter your amateur-radio callsign. The SSID identifies the station purpose, for example',
    'para móvel.':'for mobile.',
    'Passcode APRS-IS:':'APRS-IS passcode:',
    'é calculado automaticamente e aparece ao lado do indicativo. O SSID não muda esse código.':'is calculated automatically and appears next to the callsign. The SSID does not change this code.',
    'Latitude/Longitude:':'Latitude/Longitude:',
    'podem ser informadas em decimal ou graus/minutos/segundos. O botão':'can be entered in decimal or degrees/minutes/seconds. The button',
    'solicita a posição ao navegador/SO e preenche os campos quando autorizado. A altitude também é obrigatória para conectar.':'requests the location from the browser/OS and fills the fields when authorized. Altitude is also required to connect.',
    'Ícone APRS:':'APRS icon:',
    'escolha o símbolo adequado à sua estação ou veículo.':'choose the appropriate symbol for your station or vehicle.',
    'O servidor padrão é':'The default server is',
    'porta':'port',
    'Filtro de recepção:':'Receive filter:',
    'como configuração inicial, use':'for initial configuration, use',
    'O editor gráfico pode montar filtros radiais, por prefixo, indicativos exatos e tipos de pacote, mantendo o campo manual sempre disponível.':'The graphical editor can build radial, prefix, exact-callsign and packet-type filters while keeping the manual field always available.',
    'Se o filtro ficar vazio, o programa pede confirmação antes de salvar e explica o impacto potencial no volume de tráfego.':'If the filter is empty, the program asks for confirmation before saving and explains the potential impact on traffic volume.',
    'Se o Log mostrar':'If the Log shows',
    'revise o campo de filtro APRS-IS. Um texto livre como':'review the APRS-IS filter field. Free text such as',
    'não é um filtro APRS-IS válido.':'is not a valid APRS-IS filter.',
    'Marque':'Enable',
    'se quiser que o cliente tente conectar automaticamente.':'if you want the client to connect automatically.',
    'mantém a janela integrada e abre uma segunda visualização no navegador padrão. A opção vem desligada por padrão.':'keeps the integrated window and opens a second view in the default browser. This option is off by default.',
    'Escolha entre':'Choose between',
    'e':'and',
    'Satélite':'Satellite',
    'É possível ajustar':'You can adjust',
    'brilho do mapa':'map brightness',
    'cor':'color',
    'espessura dos tracklogs':'tracklog width',
    'além das':'as well as',
    'cores e espessura da topologia observada':'observed topology colors and width',
    'Clique em uma estação para abrir os detalhes. O botão':'Click a station to open its details. The button',
    'Enviar mensagem':'Send message',
    'leva diretamente à tela de mensagens com o destino preenchido.':'opens the message screen with the destination filled in.',
    'A posição e o zoom do mapa ficam salvos localmente.':'Map position and zoom are stored locally.',
    'Mensagem:':'Message:',
    'comunicação APRS direcionada a um indicativo, com suporte a ACK/REJ.':'APRS communication addressed to a callsign, with ACK/REJ support.',
    'Boletim geral:':'General bulletin:',
    'usa':'uses',
    'a':'to',
    'e não solicita ACK.':'and does not request an ACK.',
    'Boletim de grupo:':'Group bulletin:',
    'permite informar um grupo de até cinco caracteres.':'allows a group of up to five characters.',
    'O botão':'The',
    'mostra apenas mensagens individuais de ou para o seu':'button shows only individual messages from or to your',
    'As mensagens seguem fluxo de chat, com as mais novas embaixo. A opção':'Messages follow a chat flow, with the newest at the bottom. The',
    'organiza o histórico em conversas por contato.':'option organizes history into conversations by contact.',
    'Clique em qualquer indicativo nas colunas':'Click any callsign in the',
    'ou':'or',
    'para selecioná-lo como destinatário e responder. Se clicar no próprio indicativo, o programa tenta selecionar o outro participante.':'columns to select it as the recipient and reply. If you click your own callsign, the program tries to select the other participant.',
    'O compositor aceita mensagens longas. Use':'The composer accepts long messages. Use',
    'para enviar e':'to send and',
    'para nova linha. Mensagens maiores são divididas automaticamente em partes APRS numeradas, cada uma com confirmação própria.':'for a new line. Longer messages are automatically split into numbered APRS parts, each with its own confirmation.',
    'apaga todo o histórico local de mensagens e boletins após confirmação.':'deletes the entire local message and bulletin history after confirmation.',
    'Quando chega uma nova mensagem para sua estação e a aba Mensagens já está aberta, o programa usa um aviso pequeno e não bloqueante, que fecha automaticamente pelo tempo definido em Configuração. Fora da aba Mensagens, permanece o aviso completo com opção de responder.':'When a new message for your station arrives while the Messages tab is open, the program shows a small non-blocking alert that closes automatically after the configured time. Outside the Messages tab, the full alert remains available with a Reply option.',
    'A lista mostra indicativo, última recepção, distância, velocidade, curso, altitude e informações conhecidas.':'The list shows callsign, last heard, distance, speed, course, altitude and known information.',
    'Clique em uma linha para abrir o':'Click a row to open the',
    'centralizar a estação e mostrar o popup correspondente.':'center the station and show its popup.',
    'Os títulos das colunas podem ser clicados para alterar a ordenação.':'Column headers can be clicked to change sorting.',
    'apaga todas as estações e tracklogs locais; novas estações voltarão a aparecer quando forem recebidas.':'deletes all local stations and tracklogs; new stations will appear again when received.',
    'Fonte e tamanho da tabela podem ser ajustados em':'Table font and size can be adjusted under',
    'Aparência':'Appearance',
    'Use o Log para diagnosticar conexão, autenticação, filtro e tráfego recebido/transmitido.':'Use the Log to diagnose connection, authentication, filtering and received/transmitted traffic.',
    'indica dados recebidos e':'indicates received data and',
    'indica dados enviados.':'indicates transmitted data.',
    'confirma autenticação APRS-IS. Linhas iniciadas por':'confirms APRS-IS authentication. Lines starting with',
    'são mensagens de controle do servidor, não estações APRS.':'are server control messages, not APRS stations.',
    'O passcode é mascarado no Log.':'The passcode is masked in the Log.',
    'O cabeçalho informa se você está usando a':'The header indicates whether you are using the',
    'última versão':'latest version',
    'ou se existe uma':'or whether a',
    'nova versão':'new version',
    'publicada.':'is available.',
    'Quando houver atualização, clique no aviso para abrir a Release no GitHub.':'When an update is available, click the notice to open the GitHub Release.',
    'O instalador encerra automaticamente a versão anterior antes de substituir os arquivos.':'The installer automatically closes the previous version before replacing files.',
    'O banco SQLite fica em:':'The SQLite database is stored at:',
    'O instalador e o Portable EXE usam esse mesmo banco local.':'The installer and Portable EXE use the same local database.',
    'Em':'Under',
    'você pode salvar ou recuperar as preferências em JSON.':'you can save or restore preferences as JSON.',
    'O JSON exportado contém o passcode APRS-IS em texto legível. Guarde-o em local seguro.':'The exported JSON contains the APRS-IS passcode in readable text. Keep it in a secure location.',
    'Conecta, mas não aparecem estações':'Connects, but no stations appear',
    'Confira o filtro APRS-IS e procure erros de filtro no Log.':'Check the APRS-IS filter and look for filter errors in the Log.',
    'Não transmite':'Does not transmit',
    'Confira se a conexão está como verificada e se indicativo/passcode estão corretos.':'Check that the connection is verified and that callsign/passcode are correct.',
    'Mapa não carrega':'Map does not load',
    'Confira a conexão com a Internet; os tiles dos mapas são carregados de provedores externos.':'Check the Internet connection; map tiles are loaded from external providers.',
    'Distâncias incorretas':'Incorrect distances',
    'Confira latitude e longitude da sua estação em Configuração.':'Check your station latitude and longitude in Settings.',
    'Sem aviso sonoro':'No sound alert',
    'Confira a opção de som em Configuração → Aparência e o volume do Windows.':'Check the sound option under Settings > Appearance and the system volume.',
    'Se precisar de ajuda para configurar o programa, encontrou algum problema ou tem uma sugestão de melhoria, entre em contato.':'If you need help configuring the program, found a problem or have an improvement suggestion, get in touch.',
    'Escolher ícone APRS':'Choose APRS icon',
    'Tabela primária (/) e secundária (\\).':'Primary (/) and secondary (\\) table.',
    'Primária /':'Primary /',
    'Secundária \\':'Secondary \\',
    'Página única de configuração':'Single settings page',
    'As opções estão organizadas por seções. Role a página para acessar Estação APRS, APRS-IS, Mapa e Topologia, Mensagens/Aparência, Aplicativo, Atualizações e Backup/Dados.':'Settings are organized into sections. Scroll to access APRS Station, APRS-IS, Map and Topology, Messages/Appearance, Application, Updates and Backup/Data.',
    'Somente estações brasileiras (padrão)':'Brazilian stations only (default)',
    'Raio (km)':'Radius (km)',
    'Centro radial — Latitude':'Radial center — Latitude',
    'Centro radial — Longitude':'Radial center — Longitude',
    'Sem centro informado, usa a posição configurada da estação.':'If no center is provided, the configured station position is used.',
    'Área geográfica opcional':'Optional geographic area',
    'Norte':'North',
    'Oeste':'West',
    'Sul':'South',
    'Leste':'East',
    'Copiar filtro':'Copy filter',
    'Restaurar filtro Brasil':'Restore Brazil filter',
    'Retry de mensagem após (segundos)':'Retry message after (seconds)',
    'Máximo de retries por parte':'Maximum retries per part',
    'Estatísticas da topologia observada':'Observed topology statistics',
    'Ranking de estações ativas, digipeaters/IGates e enlaces que deixaram de aparecer no período.':'Active-station and digipeater/IGate rankings plus links no longer seen in the period.',
    'Recalcular':'Recalculate','Clique em Recalcular.':'Click Recalculate.',
    'Atualizar estatísticas':'Refresh statistics',
    'Clique em Atualizar estatísticas.':'Click Refresh statistics.',
    'Usar período das Estatísticas':'Use Statistics period',
    'Animar período':'Animate period',
    'Atualizações':'Updates',
    'Intervalo de verificação (minutos)':'Check interval (minutes)',
    'De 5 a 1.440 minutos. Padrão: 15 minutos.':'From 5 to 1,440 minutes. Default: 15 minutes.',
    'Verificar atualizações automaticamente':'Check for updates automatically',
    'Informar meu indicativo ao consultar versão nova':'Report my callsign when checking for a new version',
    'Tirar acentos das mensagens antes de enviar':'Remove accents from messages before sending',
    'Baixar atualização automaticamente':'Download updates automatically',
    'Instalar atualização automaticamente ao fechar':'Install updates automatically on exit',
    'Nenhuma atualização pendente.':'No pending update.',
    'Verificar atualização agora':'Check for updates now',
    'Baixar atualização':'Download update',
    'Restaurar versão anterior':'Restore previous version',
    'Restaurar configuração padrão':'Restore default settings',
    'Restaura preferências e dados da estação; mensagens, estações, logs e tracklogs não são apagados.':'Restores preferences and station settings; messages, stations, logs and tracklogs are not deleted.',
    'Alterações não salvas':'Unsaved changes',
    'Salvar alterações da Configuração?':'Save Settings changes?',
    'Há alterações que ainda não foram salvas.':'There are changes that have not been saved yet.',
    'Salvar e sair':'Save and leave',
    'Descartar alterações':'Discard changes',
    'Cancelar':'Cancel',
    'Atualização do aplicativo':'Application update',
    'Nova versão disponível':'New version available',
    'Baixar agora':'Download now',
    'Ver Release':'View Release',
    'Depois':'Later',
    'Alternar tema':'Toggle theme',
    'A configuração oferece sugestões regionais e continua aceitando servidor manual.':'Settings provide regional suggestions and still accept a custom server.',
    'O padrão de novas instalações recebe indicativos brasileiros. O campo continua totalmente editável para filtros APRS-IS manuais.':'New installations default to Brazilian callsigns. The field remains fully editable for manual APRS-IS filters.',
    'Conectar ao iniciar vem habilitado em novas instalações e pode ser desligado nesta seção.':'Connect at startup is enabled on new installations and can be disabled in this section.',
    'Quando houver atualização, clique no aviso para abrir o painel integrado, consultar as novidades e baixar o pacote compatível.':'When an update is available, click the notice to open the integrated panel, review changes and download the compatible package.',
    'É possível verificar automaticamente, baixar automaticamente e, nas plataformas compatíveis, instalar ao fechar. O Windows Portable mantém backup para rollback.':'Updates can be checked and downloaded automatically and, on supported platforms, installed on exit. Windows Portable keeps a rollback backup.',
    'O botão Restaurar configuração padrão redefine preferências e dados de configuração, sem apagar mensagens, estações, logs ou tracklogs.':'Restore default settings resets preferences and configuration data without deleting messages, stations, logs or tracklogs.',
    '🇧🇷 Português - padrão':'🇧🇷 Portuguese - default',
    'Trocar idioma':'Change language',
    '🏴 English':'🏴 English',
    'Estatísticas':'Statistics',
    'Estatísticas da rede':'Network statistics',
    'Clientes / versões APRS':'APRS clients / versions',
    'Software / dispositivos APRS':'APRS software / devices',
    'Mostrar aplicativos APRS':'Show APRS applications',
    'Mostrar dispositivos':'Show devices',
    'Mostrar não identificados':'Show unidentified',
    'Aplicativo APRS':'APRS application',
    'Dispositivo / Hardware':'Device / Hardware',
    'Indeterminado':'Undetermined',
    'Categoria':'Category',
    'Selecionar tudo':'Select all',
    'Remover tudo':'Clear all',
    'Filtros do ranking de software e dispositivos':'Software and device ranking filters',
    'Aplicativos':'Applications',
    'Dispositivos':'Devices',
    'Indeterminados':'Undetermined',
    'Visíveis no ranking':'Visible in ranking',
    'Selecione pelo menos uma categoria para exibir o ranking.':'Select at least one category to display the ranking.',
    'Nenhum item das categorias selecionadas foi identificado neste período.':'No item from the selected categories was identified in this period.',
    'Identificação: APRS Device Identification (aprsorg/aprs-deviceid). Percentuais são recalculados apenas sobre as categorias visíveis.':'Identification: APRS Device Identification (aprsorg/aprs-deviceid). Percentages are recalculated only across visible categories.',
    'Distribuição pelo software/dispositivo identificado no último pacote de cada estação, usando a base APRS Device Identification.':'Distribution by software/device identified in each station\'s latest packet, using the APRS Device Identification database.',
    'Distribuição pelo identificador TOCALL do último pacote de cada estação. Quando o software/versão não puder ser determinado com segurança, ele fica como Não identificado.':'Distribution based on the TOCALL identifier in each station\'s latest packet. When software/version cannot be determined reliably, it remains Unidentified.',
    'Indicadores e estatísticas da topologia observada no APRS-IS, com comparação histórica e replay no mapa.':'Observed APRS-IS topology indicators and statistics with historical comparison and map replay.',
    'Período':'Period',
    '1 hora':'1 hour',
    '6 horas':'6 hours',
    '24 horas':'24 hours',
    '7 dias':'7 days',
    'Enlaces ativos':'Active links',
    'Pacotes observados':'Observed packets',
    'Eventos do período':'Period events',
    'Mostrar log':'Show log',
    'Completo':'Complete',
    'Atividade':'Activity',
    'Tudo':'All',
    'menos de 2 h':'under 2 h',
    '2 a 24 h':'2 to 24 h',
    'mais de 24 h':'over 24 h',
    'Filtrar estações no mapa pela última interação':'Filter map stations by last interaction',
    'Todas as estações':'All stations',
    'Animação do tráfego APRS':'APRS traffic animation',
    'Simula os pacotes percorrendo os enlaces observados entre estação, digipeaters e IGates.':'Simulates packets moving through observed links between stations, digipeaters and IGates.',
    'Modo':'Mode',
    'Histórico':'History',
    'Ao vivo':'Live',
    'Velocidade':'Speed',
    'Início':'Start',
    'reproduzidos':'played',
    'pendentes':'pending',
    'Horário:':'Time:',
    'Velocidade:':'Speed:',
    'Pausado':'Paused',
    'Não lidas':'Unread',
    'Tocar sinal sonoro quando uma estação transmitir':'Play a sound when a station transmits',
    'Destacar em vermelho a estação que acabou de transmitir':'Highlight in red the station that just transmitted',
    'Favorita':'Favorite',
    'Adicionar aos favoritos':'Add to favorites',
    'Remover dos favoritos':'Remove from favorites',
    'Legenda':'Legend',
    'Minimizar legenda':'Minimize legend',
    'Expandir legenda':'Expand legend',
    'Tracklog':'Tracklog',
    'Enlace RF':'RF link',
    'Via IGate/APRS-IS':'Via IGate/APRS-IS',
    'Animação temporal':'Timeline replay',
    'Pacote em movimento':'Moving packet',
    'Nenhuma mensagem não lida.':'No unread messages.',
    'Caminho incompleto: há nós sem posição conhecida.':'Incomplete path: some nodes have no known position.'
  }).forEach(([key, value]) => EN_TEXT.set(key, value));

  Object.entries({
    'Sobre':'About',
    'Histórico':'History',
    'Tracklog':'Tracklog',
    'Período das estações':'Station period',
    'Período do tracklog':'Tracklog period',
    'Período da topologia':'Topology period',
    'Anúncio geral':'General announcement',
    'Enviar anúncio':'Send announcement',
    'Digite o texto do anúncio APRS':'Type the APRS announcement text',
    'Replay da Rede':'Network Replay',
    'Volte no tempo e acompanhe os pacotes pelos enlaces observados.':'Go back in time and follow packets across observed links.',
    'Parado':'Stopped',
    'Até':'To',
    'Aplicar intervalo':'Apply range',
    'Usar período das Estatísticas':'Use Statistics period',
    'Modo':'Mode',
    'Ao vivo':'Live',
    'Histórico':'History',
    'reproduzidos':'played',
    'pendentes':'pending',
    'Horário:':'Time:',
    'Velocidade:':'Speed:',
    'Selecione uma conversa para abrir o histórico.':'Select a conversation to open its history.',
    'Enter = enviar · Shift+Enter = nova linha':'Enter = send · Shift+Enter = new line',
    'Tráfego bruto TNC2 recebido e transmitido. O passcode da autenticação é mascarado.':'Raw TNC2 traffic received and transmitted. The authentication passcode is masked.',
    'Dir.':'Dir.',
    'Tráfego APRS-IS':'APRS-IS traffic',
    'Indicadores e estatísticas da topologia observada no APRS-IS, com comparação histórica e replay no mapa.':'Indicators and statistics for observed APRS-IS topology, with historical comparison and map replay.',
    'Clique em Atualizar estatísticas.':'Click Refresh statistics.',
    'Campos marcados como Obrigatório precisam ser preenchidos antes de conectar ao APRS-IS.':'Fields marked Required must be completed before connecting to APRS-IS.',
    'Obrigatório. O passcode APRS-IS será calculado automaticamente.':'Required. The APRS-IS passcode will be calculated automatically.',
    'Formato das coordenadas':'Coordinate format',
    'Informe a altitude real da estação sempre que possível.':'Enter the station’s real altitude whenever possible.',
    'Somente estações brasileiras (padrão)':'Brazilian stations only (default)',
    'Centro radial — Latitude':'Radial center — Latitude',
    'Centro radial — Longitude':'Radial center — Longitude',
    'Área geográfica opcional':'Optional geographic area',
    'Norte':'North',
    'Oeste':'West',
    'Sul':'South',
    'Leste':'East',
    'Retry de mensagem após (segundos)':'Retry message after (seconds)',
    'Máximo de retries por parte':'Maximum retries per part',
    'Tocar sinal sonoro quando uma estação transmitir':'Play a sound when a station transmits',
    'Destacar em vermelho a estação que acabou de transmitir':'Highlight the station that just transmitted in red',
    'Logs':'Logs',
    'Negrito':'Bold',
    'Espaçamento entre linhas':'Line spacing',
    'Aguardando verificação.':'Waiting for check.',
    'Baixar e instalar nova versão':'Download and install new version',
    'Restaurar configuração padrão':'Restore default configuration',
    'Salvar configuração':'Save configuration',
    'Alterações ainda não salvas serão indicadas ao sair desta aba.':'Unsaved changes will be indicated when leaving this tab.',
    'Atualização do aplicativo':'Application update',
    'Nova versão disponível':'New version available',
    'Baixar e instalar':'Download and install',
    'Ver Release':'View Release',
    'Depois':'Later',
    'Animação do tráfego APRS':'APRS traffic animation',
    'Pacote em movimento':'Moving packet',
    'Animação temporal':'Timeline replay',
    'Estações mais ativas':'Most active stations',
    'Digipeaters mais utilizados':'Most used digipeaters',
    'IGates mais ativos':'Most active IGates',
    'Enlaces que deixaram de aparecer':'Links no longer seen',
    'Atualizar estatísticas':'Refresh statistics',
    'Período':'Period',
    'Software / dispositivo':'Software / device',
    'Não identificado':'Unidentified',
    'Restaurar padrão':'Restore default',
    'Tamanho da fonte':'Font size',
    'Ver histórico de queries':'View query history',
    'Ocultar histórico':'Hide history',
    'Resultado da última query':'Latest query result',
    'Nenhuma query registrada para esta estação.':'No query is recorded for this station.',
    'Nenhuma query executada recentemente para esta estação.':'No query has been run recently for this station.'
  }).forEach(([key, value]) => EN_TEXT.set(key, value));

  Object.entries({
    'Saúde do aplicativo':'Application health',
    'Alertar quando CPU ou memória estiverem críticas':'Alert when CPU or memory is critical',
    'CPU crítica (%)':'Critical CPU (%)',
    'Memória crítica (%)':'Critical memory (%)',
    'Persistência para alertar (segundos)':'Sustained time before alert (seconds)',
    'Cooldown entre alertas (minutos)':'Cooldown between alerts (minutes)',
    'O alerta só aparece após uso crítico sustentado. A recuperação usa histerese para evitar avisos oscilando.':'The alert only appears after sustained critical usage. Recovery uses hysteresis to prevent oscillating alerts.',
    'Recursos críticos':'Critical resources',
    'Baixar log de diagnóstico':'Download diagnostic log',
    'CPU/memória em nível crítico':'CPU/memory at critical level',
    'Memória':'Memory',
    'Sistema':'System',
    'Limite':'Threshold',
    'Uso crítico sustentado':'Sustained critical usage',
    'Isso pode causar lentidão, travamentos, atrasos no mapa ou no processamento de pacotes.':'This may cause slowdowns, freezes, map delays, or packet-processing delays.',
    'Horário do alerta':'Alert time',
  }).forEach(([key, value]) => EN_TEXT.set(key, value));

  Object.entries({
    'Rota de envio':'Send route',
    'Automático':'Automatic',
    'RF direto':'Direct RF',
    'RF personalizado':'Custom RF',
    'Path RF':'RF path',
    'Válido apenas para RF personalizado.':'Only valid for custom RF.',
    'Automático prioriza APRS-IS e usa RF direto somente se necessário.':'Automatic prioritizes APRS-IS and uses direct RF only when needed.',
    'A mensagem será enviada somente pelo APRS-IS.':'The message will be sent only through APRS-IS.',
    'A mensagem será transmitida por RF sem digipeater/path.':'The message will be transmitted by RF without a digipeater/path.',
    'A mensagem será transmitida por RF usando o path informado.':'The message will be transmitted by RF using the entered path.',
    'Informe o path RF personalizado.':'Enter the custom RF path.',
    'Informe o path RF personalizado antes do retry.':'Enter the custom RF path before retrying.',
  }).forEach(([key, value]) => EN_TEXT.set(key, value));

  const LANGUAGE_META = {
    'pt-BR': { label: 'Português (Brasil)', flag: '/static/img/flag_br.svg', alt: 'Brasil', htmlLang: 'pt-BR' },
    en: { label: 'English', flag: '/static/img/flag_uk.svg', alt: 'United Kingdom', htmlLang: 'en' },
    es: { label: 'Español', flag: '/static/img/flag_spain.svg', alt: 'España', htmlLang: 'es' },
    fr: { label: 'Français', flag: '/static/img/flag_france.svg', alt: 'France', htmlLang: 'fr' },
    'de-DE': { label: 'Deutsch', flag: '/static/img/flag_germany.svg', alt: 'Deutschland', htmlLang: 'de' },
    'it-IT': { label: 'Italiano', flag: '/static/img/flag_italy.svg', alt: 'Italia', htmlLang: 'it' },
    'ja-JP': { label: '日本語', flag: '/static/img/flag_japan.svg', alt: '日本', htmlLang: 'ja' },
    'pl-PL': { label: 'Polski', flag: '/static/img/flag_poland.svg', alt: 'Polska', htmlLang: 'pl' },
    'nl-NL': { label: 'Nederlands', flag: '/static/img/flag_netherlands.svg', alt: 'Nederland', htmlLang: 'nl' },
    'zh-CN': { label: '简体中文', flag: '/static/img/flag_china.svg', alt: '中国', htmlLang: 'zh-CN' },
    'th-TH': { label: 'ไทย', flag: '/static/img/flag_thailand.svg', alt: 'ประเทศไทย', htmlLang: 'th' },
  };

  function translateConnectionState(value) {
    const map = {
      'Desconectado':'Disconnected',
      'Conectando…':'Connecting…',
      'Reconectando…':'Reconnecting…',
      'Desconectando...':'Disconnecting...',
      'Conectado; autenticando...':'Connected; authenticating...',
      'Conectado e verificado':'Connected and verified',
      'Conectado sem verificação':'Connected without verification',
      'Conexão perdida':'Connection lost',
      'Configuração incompleta':'Incomplete configuration',
      'Reconectando com a nova configuração...':'Reconnecting with new settings...'
    };
    return translatedText(value, map[value] || value);
  }

  const domTranslator = window.pt2vhfCreateDomTranslator(trimmed => {
    if (state.language === 'pt-BR') return trimmed;
    if (state.language === 'en') return EXTRA_I18N.en?.[trimmed] || EN_TEXT.get(trimmed);
    return EXTRA_I18N[state.language]?.[trimmed] || EXTRA_I18N.en?.[trimmed] || EN_TEXT.get(trimmed);
  });
  function translateDom(root = document.body) {
    domTranslator.translate(root);
  }

  function syncQuickLanguageButtons() {
    const meta = LANGUAGE_META[state.language] || LANGUAGE_META['pt-BR'];
    const currentFlag = $('#languageQuickCurrentFlag');
    const currentLabel = $('#languageQuickCurrentLabel');
    if (currentFlag) {
      currentFlag.src = meta.flag;
      currentFlag.alt = meta.alt;
    }
    if (currentLabel) currentLabel.textContent = meta.label;
    $$('.language-quick-option').forEach(button => {
      const active = button.dataset.language === state.language;
      button.classList.toggle('active', active);
      button.setAttribute('aria-checked', active ? 'true' : 'false');
    });
    const configLanguage = $('#configForm')?.elements.namedItem('language');
    if (configLanguage && configLanguage.value !== state.language) configLanguage.value = state.language;
  }

  function setLanguageMenuOpen(open) {
    const menu = $('#languageQuickMenu');
    const current = $('#languageQuickCurrent');
    if (!menu || !current) return;
    menu.classList.toggle('hidden', !open);
    current.setAttribute('aria-expanded', open ? 'true' : 'false');
  }

  function applyLanguage(language) {
    state.language = normalizeLanguage(language);
    document.documentElement.lang = (LANGUAGE_META[state.language] || LANGUAGE_META.en).htmlLang;
    translateDom(document.body);
    document.dispatchEvent(new CustomEvent('pt2vhf-language-changed', { detail: { language: state.language } }));
    syncQuickLanguageButtons();
    syncMapLegendCollapsed();
    syncMapContextBar();
    refreshStationPopupRelativeTimes();
    renderAbout();
    updateMessageComposerMode();
    updateUpdateSettingsUi();
    refreshStatus();
    if (state.messages.length) renderMessages();
    if (state.stations.length) renderStations();
    if (state.activeTab === 'analysis') void refreshTopologyAnalysis();
    if (!$('#updateModal')?.classList.contains('hidden')) showUpdateModal();
  }

  async function setQuickLanguage(language) {
    const next = normalizeLanguage(language);
    applyLanguage(next);
    setLanguageMenuOpen(false);
    try {
      const result = await api('/api/config', {
        method: 'POST',
        headers: {'Content-Type':'application/json'},
        body: JSON.stringify({ language: next })
      });
      state.currentConfig = result.config || { ...(state.currentConfig || {}), language: next };
      const input = $('#configForm')?.elements.namedItem('language');
      if (input) input.value = next;
      if (state.configLoaded) {
        state.configBaseline = configSnapshotFromConfig(state.currentConfig || {});
        state.configDirty = configFormSnapshot() !== state.configBaseline;
        state.configTouchedFields.delete('language');
        setConfigDirtyStatus();
      }
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  $('#languageQuickCurrent')?.addEventListener('click', e => {
    e.preventDefault();
    e.stopPropagation();
    const open = $('#languageQuickCurrent')?.getAttribute('aria-expanded') === 'true';
    setLanguageMenuOpen(!open);
  });

  document.addEventListener('click', e => {
    const option = e.target.closest('.language-quick-option');
    if (option) {
      e.preventDefault();
      e.stopPropagation();
      void setQuickLanguage(option.dataset.language || 'en');
      return;
    }
    if (!e.target.closest('#languageQuickSwitch')) setLanguageMenuOpen(false);
  });

  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') setLanguageMenuOpen(false);
  });

  domTranslator.observe(document.body);

  function showConfigSection(section) {
    state.configSection = 'all';
    $$('.config-section').forEach(el => el.classList.remove('hidden'));
    // v1.15.1: a Configuração tem sub-abas; 'aprs' = dados da estação.
    if (section && section !== 'all') window.pt2vhfConfigTabs?.show(section === 'aprs' ? 'station' : section);
  }
  showConfigSection('all');

  function requiredStationDefinitions() {
    syncDecimalFromDmsIfNeeded();
    const form = $('#configForm');
    return [
      { key: 'callsign', label: ui('Indicativo', 'Callsign'), input: form?.elements.namedItem('callsign') },
      { key: 'latitude', label: ui('Latitude', 'Latitude'), input: form?.elements.namedItem('latitude') },
      { key: 'longitude', label: ui('Longitude', 'Longitude'), input: form?.elements.namedItem('longitude') },
      { key: 'altitude', label: ui('Altitude', 'Altitude'), input: form?.elements.namedItem('altitude') },
    ];
  }

  function missingRequiredStationFields() {
    return requiredStationDefinitions().filter(item => !String(item.input?.value ?? '').trim());
  }

  function clearRequiredFieldHighlights() {
    $$('.required-field-missing').forEach(el => el.classList.remove('required-field-missing'));
  }

  function highlightMissingRequiredFields(missing) {
    clearRequiredFieldHighlights();
    for (const item of missing) {
      if (item.key === 'latitude' || item.key === 'longitude') {
        $('#coordinateDecimalFields')?.classList.add('required-field-missing');
        $('#coordinateDmsFields')?.classList.add('required-field-missing');
      } else {
        item.input?.closest('.field')?.classList.add('required-field-missing');
      }
    }
  }

  function refreshRequiredFieldHighlights() {
    const modalOpen = !$('#requiredFieldsModal')?.classList.contains('hidden');
    const highlighted = $$('.required-field-missing').length > 0;
    if (!modalOpen && !highlighted) return;
    const missing = missingRequiredStationFields();
    highlightMissingRequiredFields(missing);
    if (!missing.length) $('#requiredFieldsModal')?.classList.add('hidden');
  }

  function showRequiredFieldsModal(missing = missingRequiredStationFields()) {
    if (!missing.length) return false;
    highlightMissingRequiredFields(missing);
    const names = missing.map(item => item.label);
    const message = $('#requiredFieldsMessage');
    const list = $('#requiredFieldsList');
    if (message) message.textContent = ui(
      'Antes de conectar ao APRS-IS, complete os campos obrigatórios abaixo.',
      'Before connecting to APRS-IS, complete the required fields below.'
    );
    if (list) list.innerHTML = names.map(name => `<span>${escapeHtml(name)}</span>`).join('');
    $('#requiredFieldsModal')?.classList.remove('hidden');
    return true;
  }

  function guideToRequiredStationFields(missing = missingRequiredStationFields()) {
    $('#requiredFieldsModal')?.classList.add('hidden');
    $('.tab[data-tab="config"]')?.click();
    setTimeout(() => {
      showConfigSection('aprs');
      highlightMissingRequiredFields(missing);
      const first = missing[0];
      let focusTarget = first?.input;
      if (first?.key === 'latitude') {
        focusTarget = $('#coordinateInputMode')?.value === 'dms' ? $('#latDeg') : $('#latitudeDecimal');
      } else if (first?.key === 'longitude') {
        focusTarget = $('#coordinateInputMode')?.value === 'dms' ? $('#lonDeg') : $('#longitudeDecimal');
      }
      focusTarget?.focus();
      focusTarget?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      toast(ui(
        'Complete os campos realçados para conectar.',
        'Complete the highlighted fields to connect.'
      ), 'error');
    }, 100);
  }

  $('#requiredFieldsGoConfig')?.addEventListener('click', () => guideToRequiredStationFields());
  $('#requiredFieldsClose')?.addEventListener('click', () => $('#requiredFieldsModal')?.classList.add('hidden'));


  function decimalToDms(value, lat) {
    const number = Number(value);
    if (!Number.isFinite(number)) return null;
    const abs = Math.abs(number);
    const deg = Math.floor(abs);
    const minFloat = (abs - deg) * 60;
    const min = Math.floor(minFloat);
    const sec = (minFloat - min) * 60;
    return { deg, min, sec, hem: lat ? (number < 0 ? 'S' : 'N') : (number < 0 ? 'W' : 'E') };
  }

  function dmsToDecimal(deg, min, sec, hem) {
    const d = Number(deg), m = Number(min), s = Number(sec);
    if (![d,m,s].every(Number.isFinite) || d < 0 || m < 0 || m >= 60 || s < 0 || s >= 60) return null;
    let value = d + m / 60 + s / 3600;
    if (hem === 'S' || hem === 'W') value *= -1;
    return value;
  }

  // A Maidenhead cell is not an exact GPS fix. Conversions only change
  // persisted latitude/longitude when the operator explicitly presses Apply.
  const maidenheadLonSteps = [20, 2, 1 / 12, 1 / 120, 1 / 2880];
  const maidenheadLatSteps = [10, 1, 1 / 24, 1 / 240, 1 / 5760];

  function maidenheadDecode(value) {
    const grid = String(value || '').trim().toUpperCase();
    if (![4, 6, 8, 10].includes(grid.length)) return null;
    let lon = -180, lat = -90, lonCell = 360, latCell = 180;
    for (let pair = 0; pair < grid.length / 2; pair++) {
      const alphabetic = pair % 2 === 0;
      const count = pair === 0 ? 18 : alphabetic ? 24 : 10;
      const base = alphabetic ? 65 : 48;
      const x = grid.charCodeAt(pair * 2) - base;
      const y = grid.charCodeAt(pair * 2 + 1) - base;
      if (x < 0 || y < 0 || x >= count || y >= count) return null;
      lonCell = maidenheadLonSteps[pair];
      latCell = maidenheadLatSteps[pair];
      lon += x * lonCell;
      lat += y * latCell;
    }
    return { grid: grid, lat: lat + latCell / 2, lon: lon + lonCell / 2,
      latCell: latCell, lonCell: lonCell };
  }

  function maidenheadEncode(latitude, longitude, characters = 6) {
    let lat = Number(latitude), lon = Number(longitude);
    const length = Number(characters);
    if (!Number.isFinite(lat) || !Number.isFinite(lon) ||
        lat < -90 || lat > 90 || lon < -180 || lon > 180 ||
        ![4, 6, 8, 10].includes(length)) return '';
    lat = Math.min(180 - 1e-12, lat + 90);
    lon = Math.min(360 - 1e-12, lon + 180);
    let output = '';
    for (let pair = 0; pair < length / 2; pair++) {
      const lonStep = maidenheadLonSteps[pair];
      const latStep = maidenheadLatSteps[pair];
      const count = pair === 0 ? 18 : pair % 2 === 0 ? 24 : 10;
      const x = Math.min(count - 1, Math.floor(lon / lonStep + 1e-10));
      const y = Math.min(count - 1, Math.floor(lat / latStep + 1e-10));
      const base = pair % 2 === 0 ? 65 : 48;
      output += String.fromCharCode(base + x, base + y);
      lon = Math.max(0, lon - x * lonStep);
      lat = Math.max(0, lat - y * latStep);
    }
    return output;
  }

  function updateMaidenheadPreview() {
    const status = $('#maidenheadStatus');
    const button = $('#maidenheadApply');
    const decoded = maidenheadDecode($('#maidenheadInput')?.value);
    if (button) button.disabled = !decoded;
    if (!status) return;
    if (!decoded) {
      status.textContent = ui('Grid inválido: use 4, 6, 8 ou 10 caracteres Maidenhead.',
        'Invalid grid: use 4, 6, 8 or 10 Maidenhead characters.');
      return;
    }
    status.textContent = decoded.grid + ' → ' + decoded.lat.toFixed(6) +
      ', ' + decoded.lon.toFixed(6) + ' · ' +
      ui('Célula aproximada: ', 'Approximate cell: ') +
      decoded.latCell.toFixed(6) + '° lat × ' + decoded.lonCell.toFixed(6) + '° lon';
  }

  function syncMaidenheadFromDecimal() {
    const lat = $('#latitudeDecimal')?.value;
    const lon = $('#longitudeDecimal')?.value;
    if (lat === '' || lon === '' || lat == null || lon == null) return;
    const grid = maidenheadEncode(lat, lon, $('#maidenheadPrecision')?.value || 6);
    if (grid && $('#maidenheadInput')) $('#maidenheadInput').value = grid;
    updateMaidenheadPreview();
  }

  $('#maidenheadApply')?.addEventListener('click', () => {
    const cell = maidenheadDecode($('#maidenheadInput')?.value);
    if (!cell) { updateMaidenheadPreview(); return; }
    $('#latitudeDecimal').value = cell.lat.toFixed(6);
    $('#longitudeDecimal').value = cell.lon.toFixed(6);
    $('#maidenheadInput').value = cell.grid;
    syncDmsFromDecimal();
    refreshRequiredFieldHighlights();
    markConfigDirty();
    updateMaidenheadPreview();
    toast(ui('Centro do grid aplicado. Salve a configuração para persistir.',
      'Grid center applied. Save configuration to persist.'), 'ok');
  });
  $('#maidenheadInput')?.addEventListener('input', updateMaidenheadPreview);
  // v2.0.2: Enter no campo do grid converte direto para latitude/longitude (sem enviar o formulário).
  $('#maidenheadInput')?.addEventListener('keydown', event => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    $('#maidenheadApply')?.click();
  });
  $('#maidenheadPrecision')?.addEventListener('change', syncMaidenheadFromDecimal);

  function syncDmsFromDecimal() {
    const lat = decimalToDms($('#latitudeDecimal')?.value, true);
    const lon = decimalToDms($('#longitudeDecimal')?.value, false);
    if (lat) {
      $('#latDeg').value = lat.deg; $('#latMin').value = lat.min; $('#latSec').value = lat.sec.toFixed(4); $('#latHem').value = lat.hem;
    }
    if (lon) {
      $('#lonDeg').value = lon.deg; $('#lonMin').value = lon.min; $('#lonSec').value = lon.sec.toFixed(4); $('#lonHem').value = lon.hem;
    }
  }

  function syncDecimalFromDmsIfNeeded() {
    if ($('#coordinateInputMode')?.value !== 'dms') return true;
    const lat = dmsToDecimal($('#latDeg')?.value, $('#latMin')?.value, $('#latSec')?.value, $('#latHem')?.value);
    const lon = dmsToDecimal($('#lonDeg')?.value, $('#lonMin')?.value, $('#lonSec')?.value, $('#lonHem')?.value);
    if (lat !== null) $('#latitudeDecimal').value = lat.toFixed(6);
    if (lon !== null) $('#longitudeDecimal').value = lon.toFixed(6);
    return lat !== null && lon !== null;
  }

  function applyCoordinateMode(mode) {
    const selected = ['decimal', 'dms', 'grid'].includes(mode) ? mode : 'decimal';
    if ($('#coordinateInputMode')) $('#coordinateInputMode').value = selected;
    // v2.0.2: o Grid Locator fica sempre visível junto da latitude/longitude; o modo "grid"
    // mostra as coordenadas em decimal (para ver o resultado da conversão) e foca o grid.
    $('#coordinateDecimalFields')?.classList.toggle('hidden', selected === 'dms');
    $('#coordinateDmsFields')?.classList.toggle('hidden', selected !== 'dms');
    $('#coordinateGridFields')?.classList.remove('hidden');
    localStorage.setItem('pt2vhf_coordinate_mode', selected);
    if (selected === 'dms') syncDmsFromDecimal();
    syncMaidenheadFromDecimal();
    if (selected === 'grid' && document.activeElement?.id === 'coordinateInputMode') $('#maidenheadInput')?.focus();
  }

  $('#coordinateInputMode')?.addEventListener('change', e => applyCoordinateMode(e.target.value));
  for (const id of ['latDeg','latMin','latSec','latHem','lonDeg','lonMin','lonSec','lonHem']) {
    $('#' + id)?.addEventListener('input', () => {
      syncDecimalFromDmsIfNeeded();
      refreshRequiredFieldHighlights();
    });
    $('#' + id)?.addEventListener('change', () => {
      syncDecimalFromDmsIfNeeded();
      refreshRequiredFieldHighlights();
    });
  }
  $('#latitudeDecimal')?.addEventListener('change', () => { syncDmsFromDecimal(); syncMaidenheadFromDecimal(); });
  $('#longitudeDecimal')?.addEventListener('change', () => { syncDmsFromDecimal(); syncMaidenheadFromDecimal(); });

  // v1.15.7: em unidades imperiais o operador digita pés; o campo "altitude" (metros)
  // continua sendo o salvo, para não mudar banco, API nem o /A= do beacon.
  function syncAltitudeUnitsField() {
    const meters = $('#altitudeInput'), feet = $('#altitudeFeetInput');
    if (!meters || !feet) return;
    const imperial = imperialUnits();
    meters.classList.toggle('hidden', imperial);
    feet.classList.toggle('hidden', !imperial);
    const label = $('#altitudeLabelText');
    if (label) label.textContent = imperial ? ui('Altitude (pés)', 'Altitude (ft)') : ui('Altitude (m)', 'Altitude (m)');
    if (document.activeElement === feet) return;
    const value = String(meters.value || '').trim();
    feet.value = value === '' || !Number.isFinite(Number(value)) ? '' : String(Math.round(Number(value) * M_TO_FT));
  }
  $('#altitudeFeetInput')?.addEventListener('input', () => {
    const meters = $('#altitudeInput'), feet = $('#altitudeFeetInput');
    const value = String(feet.value || '').trim();
    meters.value = value === '' || !Number.isFinite(Number(value)) ? '' : (Number(value) / M_TO_FT).toFixed(1);
    meters.dispatchEvent(new Event('input', { bubbles: true }));
  });
  $('#appUnits')?.addEventListener('change', () => { syncAltitudeUnitsField(); });

  function updateAltitudeSourceStatus(source, altitude) {
    syncAltitudeUnitsField();
    const status = $('#altitudeSourceStatus');
    const field = $('#altitudeField');
    const value = Number(altitude);
    const fallback = source === 'fallback_zero' && value === 0;
    field?.classList.toggle('altitude-fallback-zero', fallback);
    if (!status) return;
    if (fallback) {
      status.textContent = ui(
        'Altitude não disponível automaticamente. Foi usado 0 m para não impedir a conexão. Recomendamos informar a altitude real da estação.',
        'Altitude was not available automatically. 0 m was used so the connection is not blocked. We recommend entering the station\'s actual altitude.'
      );
    } else if (source === 'geolocation' && Number.isFinite(value)) {
      status.textContent = ui('Altitude fornecida pela localização do sistema. Revise se necessário.', 'Altitude provided by system location. Review if needed.');
    } else {
      status.textContent = ui('Informe a altitude real da estação sempre que possível.', 'Enter the station\'s actual altitude whenever possible.');
    }
  }

  $('#altitudeInput')?.addEventListener('input', () => {
    const source = $('#altitudeSourceInput');
    if (source) source.value = 'manual';
    updateAltitudeSourceStatus('manual', $('#altitudeInput')?.value);
    refreshRequiredFieldHighlights();
  });
  $('#latitudeDecimal')?.addEventListener('input', refreshRequiredFieldHighlights);
  $('#longitudeDecimal')?.addEventListener('input', refreshRequiredFieldHighlights);

  function applyUserLocation(position, { fillStation = true, centerMap = true } = {}) {
    const lat = Number(position.coords.latitude);
    const lon = Number(position.coords.longitude);
    const altRaw = position.coords.altitude;
    const alt = altRaw === null || altRaw === undefined ? NaN : Number(altRaw);
    const accuracy = Number(position.coords.accuracy);

    if (!Number.isFinite(lat) || !Number.isFinite(lon)) throw new Error(ui('Localização inválida.', 'Invalid location.'));

    if (centerMap && state.map) {
      const point = [lat, lon];
      state.map.setView(point, Math.max(Number(state.map.getZoom() || 0), 13), { animate: true });
      if (state.userLocationMarker) state.userLocationMarker.setLatLng(point);
      else {
        state.userLocationMarker = L.marker(point, {
          icon: L.divIcon({
            className: '',
            html: '<div class="user-location-dot"></div>',
            iconSize: [18, 18],
            iconAnchor: [9, 9]
          }),
          title: ui('Minha localização', 'My location'),
          zIndexOffset: 1000
        }).addTo(state.map).bindPopup(ui('Minha localização', 'My location'));
      }
      if (Number.isFinite(accuracy) && accuracy > 0) {
        if (state.userLocationAccuracy) state.userLocationAccuracy.setLatLng(point).setRadius(accuracy);
        else state.userLocationAccuracy = L.circle(point, {
          radius: accuracy, weight: 1, opacity: .75, fillOpacity: .08
        }).addTo(state.map);
      }
    }

    let altitudeSource = String($('#altitudeSourceInput')?.value || state.currentConfig?.altitude_source || 'manual');
    let altitudeValue = String($('#altitudeInput')?.value || '').trim();

    if (fillStation) {
      $('#latitudeDecimal').value = lat.toFixed(6);
      $('#longitudeDecimal').value = lon.toFixed(6);

      const existingAltitudeIsManual = altitudeValue !== '' && altitudeSource === 'manual';
      if (!existingAltitudeIsManual) {
        if (Number.isFinite(alt)) {
          altitudeValue = alt.toFixed(1);
          altitudeSource = 'geolocation';
        } else {
          altitudeValue = '0';
          altitudeSource = 'fallback_zero';
        }
        $('#altitudeInput').value = altitudeValue;
        if ($('#altitudeSourceInput')) $('#altitudeSourceInput').value = altitudeSource;
      }
      syncDmsFromDecimal();
      syncMaidenheadFromDecimal();
      updateAltitudeSourceStatus(altitudeSource, altitudeValue);
      refreshRequiredFieldHighlights();
      if (state.activeTab === 'config' && state.configLoaded && !state.configLoading) markConfigDirty();
    }

    const status = $('#currentLocationStatus');
    if (status) {
      const accuracyText = Number.isFinite(accuracy)
        ? ui(`Precisão aproximada: ${Math.round(accuracy)} m.`, `Approximate accuracy: ${Math.round(accuracy)} m.`)
        : ui('Posição obtida.', 'Location obtained.');
      status.textContent = accuracyText + (altitudeSource === 'fallback_zero'
        ? ' ' + ui('Altitude indisponível; usado 0 m. Recomendamos corrigir.', 'Altitude unavailable; 0 m was used. We recommend correcting it.')
        : '');
    }

    return { lat, lon, altitude: Number(altitudeValue), altitudeSource, accuracy };
  }

  function geolocationErrorText(error) {
    const pt = {1:'Permissão de localização negada.',2:'Não foi possível determinar a localização.',3:'A localização demorou demais para responder.'};
    const en = {1:'Location permission was denied.',2:'Unable to determine location.',3:'Location request timed out.'};
    return pt[error?.code] ? ui(pt[error.code], en[error.code]) : ui('Falha ao obter a localização.', 'Unable to obtain location.');
  }

  function requestUserLocation(options = {}) {
    const {
      fillStation = true,
      centerMap = true,
      persist = false,
      confirmOverwrite = false,
      button = null,
      automatic = false,
    } = options;

    if (!navigator.geolocation) {
      const message = ui('Localização não disponível neste ambiente. Preencha as coordenadas manualmente.', 'Location is unavailable in this environment. Enter coordinates manually.');
      if ($('#currentLocationStatus')) $('#currentLocationStatus').textContent = message;
      if (!automatic) toast(message, 'error');
      return Promise.resolve(null);
    }

    if (confirmOverwrite) {
      syncDecimalFromDmsIfNeeded();
      const currentLat = String($('#latitudeDecimal')?.value || '').trim();
      const currentLon = String($('#longitudeDecimal')?.value || '').trim();
      if ((currentLat || currentLon) && !window.confirm(ui(
        'Já existem coordenadas preenchidas. Deseja substituí-las pela sua localização atual?',
        'Coordinates are already filled in. Replace them with your current location?'
      ))) return Promise.resolve(null);
    }

    if (button) {
      button.disabled = true;
      button.textContent = ui('Localizando…', 'Locating…');
    }
    if ($('#currentLocationStatus')) $('#currentLocationStatus').textContent = ui('Solicitando localização…', 'Requesting location…');

    return new Promise(resolve => {
      navigator.geolocation.getCurrentPosition(async position => {
        try {
          const result = applyUserLocation(position, { fillStation, centerMap });
          if (persist && fillStation) {
            const payload = {
              ...(state.currentConfig || {}),
              latitude: result.lat,
              longitude: result.lon,
              altitude: Number.isFinite(result.altitude) ? result.altitude : 0,
              altitude_source: result.altitudeSource,
            };
            const saved = await api('/api/config', {
              method: 'POST',
              headers: {'Content-Type':'application/json'},
              body: JSON.stringify(payload)
            });
            state.currentConfig = saved.config || payload;
          }
          if (!automatic) toast(ui('Localização atual aplicada.', 'Current location applied.'), 'ok');
          resolve(result);
        } catch (err) {
          if (!automatic) toast(err.message, 'error');
          resolve(null);
        } finally {
          if (button) {
            button.disabled = false;
            button.textContent = ui('Usar minha localização atual', 'Use my current location');
          }
        }
      }, error => {
        const message = geolocationErrorText(error);
        if ($('#currentLocationStatus')) $('#currentLocationStatus').textContent = message + ' ' + ui('Preencha as coordenadas manualmente.', 'Enter the coordinates manually.');
        if (!automatic) toast(message, 'error');
        if (button) {
          button.disabled = false;
          button.textContent = ui('Usar minha localização atual', 'Use my current location');
        }
        resolve(null);
      }, { enableHighAccuracy: true, timeout: 12000, maximumAge: 30000 });
    });
  }

  $('#useCurrentLocationButton')?.addEventListener('click', () => {
    requestUserLocation({
      fillStation: true,
      centerMap: true,
      persist: false,
      confirmOverwrite: true,
      button: $('#useCurrentLocationButton'),
      automatic: false,
    });
  });

  async function initializeAutomaticLocation() {
    if (state.autoLocationInProgress) return;
    if (localStorage.getItem('pt2vhf_initial_location_attempted') === '1') return;
    state.autoLocationInProgress = true;
    localStorage.setItem('pt2vhf_initial_location_attempted', '1');
    try {
      const missingCoordinates = !String($('#latitudeDecimal')?.value || '').trim()
        || !String($('#longitudeDecimal')?.value || '').trim();
      await requestUserLocation({
        fillStation: missingCoordinates,
        centerMap: true,
        persist: missingCoordinates,
        confirmOverwrite: false,
        automatic: true,
      });
    } finally {
      state.autoLocationInProgress = false;
    }
  }


  function splitFilterValues(value) {
    return String(value || '').toUpperCase().split(/[\s,;\/]+/).map(v => v.trim()).filter(Boolean);
  }

  function validateAprsFilterSyntax(value) {
    const terms = String(value || '').trim().split(/\s+/).filter(Boolean);
    const invalid = [];
    const unsupported = [];
    for (const term of terms) {
      const lower = term.toLowerCase();
      let ok = true;
      if (lower.startsWith('r/')) ok = /^r\/(?:\d+(?:\.\d+)?|-?\d+(?:\.\d+)?\/-?\d+(?:\.\d+)?\/\d+(?:\.\d+)?)$/i.test(term);
      else if (lower.startsWith('p/')) ok = /^p\/[a-z0-9]+(?:\/[a-z0-9]+)*$/i.test(term);
      else if (lower.startsWith('b/')) ok = /^b\/[a-z0-9-]+(?:\/[a-z0-9-]+)*$/i.test(term);
      else if (lower.startsWith('t/')) ok = /^t\/[a-z]+$/i.test(term);
      else if (lower.startsWith('a/')) ok = /^a\/-?\d+(?:\.\d+)?\/-?\d+(?:\.\d+)?\/-?\d+(?:\.\d+)?\/-?\d+(?:\.\d+)?$/i.test(term);
      else unsupported.push(term);
      if (!ok) invalid.push(term);
    }
    return { valid: invalid.length === 0, invalid, unsupported };
  }

  function parseFilterIntoBuilder() {
    const value = String($('#aprsFilterInput')?.value || '').trim();
    const terms = value.split(/\s+/).filter(Boolean);
    if ($('#filterBrazilOnly')) $('#filterBrazilOnly').checked = false;
    $('#filterRadiusKm').value = '';
    $('#filterRadiusLat').value = '';
    $('#filterRadiusLon').value = '';
    $('#filterPrefixes').value = '';
    $('#filterBuddies').value = '';
    for (const id of ['filterAreaNorth','filterAreaWest','filterAreaSouth','filterAreaEast']) if ($('#' + id)) $('#' + id).value = '';
    $$('.filter-type').forEach(input => { input.checked = false; });
    const unsupported = [];
    for (const term of terms) {
      const [kind, ...values] = term.split('/');
      const lower = String(kind || '').toLowerCase();
      if (lower === 'p' && values.length) {
        const normalized = values.map(v => v.toUpperCase());
        const isBrazil = BRAZIL_PREFIXES.every(p => normalized.includes(p)) && normalized.every(p => BRAZIL_PREFIXES.includes(p));
        if ($('#filterBrazilOnly')) $('#filterBrazilOnly').checked = isBrazil;
        if (!isBrazil) $('#filterPrefixes').value = normalized.join(', ');
      } else if (lower === 'b' && values.length) {
        $('#filterBuddies').value = values.join(', ').toUpperCase();
      } else if (lower === 'r' && values.length === 1) {
        $('#filterRadiusKm').value = values[0];
      } else if (lower === 'r' && values.length >= 3) {
        $('#filterRadiusLat').value = values[0];
        $('#filterRadiusLon').value = values[1];
        $('#filterRadiusKm').value = values[2];
      } else if (lower === 't' && values.length) {
        for (const ch of values.join('')) {
          const input = document.querySelector(`.filter-type[value="${CSS.escape(ch)}"]`);
          if (input) input.checked = true;
        }
      } else if (lower === 'a' && values.length >= 4) {
        $('#filterAreaNorth').value = values[0];
        $('#filterAreaWest').value = values[1];
        $('#filterAreaSouth').value = values[2];
        $('#filterAreaEast').value = values[3];
      } else if (term) {
        unsupported.push(term);
      }
    }
    const validation = validateAprsFilterSyntax(value);
    const status = $('#filterBuilderParseStatus');
    if (status) {
      if (!validation.valid) status.textContent = ui(`Filtro com componente inválido: ${validation.invalid.join(', ')}`, `Filter has invalid component: ${validation.invalid.join(', ')}`);
      else if (unsupported.length || validation.unsupported.length) status.textContent = ui('A string contém componentes ainda não representados no editor. Eles serão preservados enquanto você não gerar uma nova string.', 'The string contains components not yet represented in the editor. They are preserved until you generate a new string.');
      else status.textContent = ui('Filtro interpretado pelo editor gráfico.', 'Filter interpreted by the graphical editor.');
    }
  }

  $('#toggleFilterBuilderButton')?.addEventListener('click', () => {
    const panel = $('#filterBuilderPanel');
    const hidden = panel.classList.toggle('hidden');
    $('#toggleFilterBuilderButton').textContent = hidden ? ui('Abrir editor', 'Open editor') : ui('Fechar editor', 'Close editor');
    if (!hidden) parseFilterIntoBuilder();
  });

  $('#aprsFilterInput')?.addEventListener('change', parseFilterIntoBuilder);

  $('#generateFilterButton')?.addEventListener('click', () => {
    syncDecimalFromDmsIfNeeded();
    const parts = [];
    const radiusText = String($('#filterRadiusKm')?.value || '').trim();
    const radius = radiusText ? Number(radiusText) : NaN;
    if (Number.isFinite(radius) && radius > 0) {
      const customLatText = String($('#filterRadiusLat')?.value || '').trim();
      const customLonText = String($('#filterRadiusLon')?.value || '').trim();
      if (!!customLatText !== !!customLonText) {
        toast(ui('Informe latitude e longitude do centro radial, ou deixe ambas vazias.', 'Enter both radial center latitude and longitude, or leave both blank.'), 'error');
        return;
      }
      const lat = customLatText ? Number(customLatText) : Number($('#latitudeDecimal')?.value);
      const lon = customLonText ? Number(customLonText) : Number($('#longitudeDecimal')?.value);
      if (Number.isFinite(lat) && Number.isFinite(lon)) {
        parts.push(`r/${lat.toFixed(6)}/${lon.toFixed(6)}/${Math.round(radius)}`);
      } else {
        toast(ui('Informe Latitude e Longitude para gerar o filtro radial.', 'Enter Latitude and Longitude to generate the radial filter.'), 'error');
        return;
      }
    }

    const brazilOnly = !!$('#filterBrazilOnly')?.checked;
    const prefixes = splitFilterValues($('#filterPrefixes')?.value);
    if (brazilOnly) parts.push(BRAZIL_FILTER);
    else if (prefixes.length) parts.push('p/' + prefixes.join('/'));

    const buddies = splitFilterValues($('#filterBuddies')?.value);
    if (buddies.length) parts.push('b/' + buddies.join('/'));

    const areaTexts = ['filterAreaNorth','filterAreaWest','filterAreaSouth','filterAreaEast'].map(id => String($('#' + id)?.value || '').trim());
    const anyArea = areaTexts.some(Boolean);
    if (anyArea) {
      if (!areaTexts.every(Boolean)) {
        toast(ui('Preencha os quatro limites da área geográfica.', 'Fill all four geographic area limits.'), 'error');
        return;
      }
      const areaValues = areaTexts.map(Number);
      if (!areaValues.every(Number.isFinite)) {
        toast(ui('Os limites da área geográfica são inválidos.', 'Geographic area limits are invalid.'), 'error');
        return;
      }
      parts.push(`a/${areaValues.join('/')}`);
    }

    const types = $$('.filter-type:checked').map(input => input.value).join('');
    if (types) parts.push('t/' + types);
    $('#aprsFilterInput').value = parts.join(' ');
    parseFilterIntoBuilder();
    markConfigDirty();
    toast(ui('Filtro APRS-IS gerado. Revise a string antes de salvar.', 'APRS-IS filter generated. Review the string before saving.'), 'ok');
  });

  $('#copyFilterButton')?.addEventListener('click', async () => {
    const value = String($('#aprsFilterInput')?.value || '');
    try {
      await navigator.clipboard.writeText(value);
      toast(ui('Filtro copiado.', 'Filter copied.'), 'ok');
    } catch (_) {
      window.prompt(ui('Copie o filtro:', 'Copy the filter:'), value);
    }
  });

  $('#restoreDefaultFilterButton')?.addEventListener('click', () => {
    $('#aprsFilterInput').value = BRAZIL_FILTER;
    if ($('#filterBrazilOnly')) $('#filterBrazilOnly').checked = true;
    $('#filterRadiusKm').value = '';
    $('#filterRadiusLat').value = '';
    $('#filterRadiusLon').value = '';
    $('#filterPrefixes').value = '';
    $('#filterBuddies').value = '';
    for (const id of ['filterAreaNorth','filterAreaWest','filterAreaSouth','filterAreaEast']) if ($('#' + id)) $('#' + id).value = '';
    $$('.filter-type').forEach(input => { input.checked = false; });
    parseFilterIntoBuilder();
    markConfigDirty();
    toast(ui('Filtro padrão para estações brasileiras restaurado.', 'Default Brazil-only filter restored.'), 'ok');
  });

  function clientStatsCategoryLabel(category) {
    return ({
      application: ui('Aplicativo APRS', 'APRS application'),
      device: ui('Dispositivo / Hardware', 'Device / Hardware'),
      unknown: ui('Indeterminado', 'Undetermined'),
    })[String(category || 'unknown')] || ui('Indeterminado', 'Undetermined');
  }

  function clientStatsCategoryVisible(category) {
    const key = String(category || 'unknown');
    if (key === 'application') return !!state.clientStatsShowApps;
    if (key === 'device') return !!state.clientStatsShowDevices;
    return !!state.clientStatsShowUnknown;
  }

  function bindClientStatsFilters() {
    const controls = [
      ['#clientStatsShowApps', 'clientStatsShowApps', 'pt2vhf_stats_show_apps'],
      ['#clientStatsShowDevices', 'clientStatsShowDevices', 'pt2vhf_stats_show_devices'],
      ['#clientStatsShowUnknown', 'clientStatsShowUnknown', 'pt2vhf_stats_show_unknown'],
    ];
    for (const [selector, stateKey, storageKey] of controls) {
      const input = $(selector);
      if (!input) continue;
      input.checked = !!state[stateKey];
      if (input.dataset.bound === '1') continue;
      input.dataset.bound = '1';
      input.addEventListener('change', () => {
        state[stateKey] = !!input.checked;
        localStorage.setItem(storageKey, input.checked ? '1' : '0');
        renderClientVersionStats(state.clientVersionStats);
      });
    }
  }

  function renderClientVersionStats(stats) {
    const box = $('#clientVersionStatsContent');
    if (!box) return;
    state.clientVersionStats = stats || state.clientVersionStats || {};
    const data = state.clientVersionStats;
    const items = Array.isArray(data.items) ? data.items : [];
    const identified = Number(data.identified_stations || 0);
    const unidentified = Number(data.unidentified_stations || 0);
    const total = Number(data.total_stations || 0);
    const topLimit = Math.max(1, Number(data.top_limit || 20));

    const enabledCategories = [
      state.clientStatsShowApps ? 'application' : '',
      state.clientStatsShowDevices ? 'device' : '',
      state.clientStatsShowUnknown ? 'unknown' : '',
    ].filter(Boolean);

    if (!enabledCategories.length) {
      box.innerHTML = '<span class="hint">' +
        escapeHtml(ui(
          'Selecione pelo menos uma categoria para exibir o ranking.',
          'Select at least one category to display the ranking.'
        )) + '</span>';
      return;
    }

    const candidates = items
      .map(item => ({ ...item, category: ['application','device'].includes(String(item.category || '')) ? String(item.category) : 'unknown' }))
      .filter(item => clientStatsCategoryVisible(item.category));

    if (state.clientStatsShowUnknown && unidentified > 0) {
      candidates.push({
        rank: null,
        identifier: '',
        identifiers: [],
        aliases: [],
        friendly_name: ui('Não identificado', 'Unidentified'),
        category: 'unknown',
        stations: unidentified,
        percent: 0,
        is_own_client: false,
        unidentified_bucket: true,
      });
    }

    candidates.sort((a,b) => {
      const count = Number(b.stations || 0) - Number(a.stations || 0);
      if (count) return count;
      return String(a.friendly_name || a.identifier || '').localeCompare(
        String(b.friendly_name || b.identifier || ''),
        currentLocale()
      );
    });

    const visibleTotal = candidates.reduce((sum, item) => sum + Number(item.stations || 0), 0);
    const ranked = candidates.map((item, index) => ({
      ...item,
      rank: index + 1,
      percent: visibleTotal ? (Number(item.stations || 0) / visibleTotal) * 100 : 0,
    }));
    const topItems = ranked.slice(0, topLimit);
    const ownRanked = ranked.find(item => item.is_own_client) || null;
    const ownInTop = !!ownRanked && topItems.some(item => item.is_own_client);
    const visibleItems = [...topItems];
    if (ownRanked && !ownInTop && Number(ownRanked.stations || 0) > 0) {
      visibleItems.push({ ...ownRanked, force_own_row: true });
    }

    if (!visibleItems.length) {
      box.innerHTML = '<span class="hint">' +
        escapeHtml(ui(
          total ? 'Nenhum item das categorias selecionadas foi identificado neste período.' : 'Sem estações no período selecionado.',
          total ? 'No item from the selected categories was identified in this period.' : 'No stations in the selected period.'
        )) + '</span>';
      return;
    }

    const showCategoryColumn = enabledCategories.length > 1;
    const rowHtml = item => {
      const rank = item.rank ? String(item.rank) + 'º' : '—';
      const name = item.friendly_name || item.identifier || ui('Não identificado', 'Unidentified');
      const ownClass = item.is_own_client || item.force_own_row ? ' class="client-version-own-row"' : '';
      const categoryCell = showCategoryColumn
        ? '<td><span class="client-version-category client-version-category-' +
          escapeHtml(item.category || 'unknown') + '">' +
          escapeHtml(clientStatsCategoryLabel(item.category)) + '</span></td>'
        : '';
      return '<tr' + ownClass + '><td><strong>' + escapeHtml(rank) + '</strong></td><td>' +
        '<span class="client-version-name">' + escapeHtml(name) + '</span></td>' +
        categoryCell + '<td>' +
        Number(item.stations || 0).toLocaleString(currentLocale()) + '</td><td>' +
        Number(item.percent || 0).toLocaleString(currentLocale(), {maximumFractionDigits:1}) + '%</td></tr>';
    };

    const categoryHeader = showCategoryColumn
      ? '<th>' + escapeHtml(ui('Categoria', 'Category')) + '</th>'
      : '';

    const own = data.own_client || null;
    const ownFilteredOut = own && !clientStatsCategoryVisible(own.category || 'application');

    const counts = data.category_counts || {};
    const appCount = Number(counts.application || 0);
    const deviceCount = Number(counts.device || 0);
    const unknownCount = Number(counts.unknown || 0) + unidentified;

    box.innerHTML =
      '<table class="client-version-table"><thead><tr><th>#</th><th>' +
      escapeHtml(ui('Software / dispositivo', 'Software / device')) +
      '</th>' + categoryHeader +
      '<th>' + escapeHtml(ui('Estações', 'Stations')) +
      '</th><th>%</th></tr></thead><tbody>' +
      visibleItems.map(rowHtml).join('') +
      '</tbody></table>' +
      (own && !ownFilteredOut && !ownRanked && Number(own.stations || 0) <= 0
        ? '<div class="client-version-unidentified">' +
          escapeHtml(ui('PT2VHF APRS Client ainda não foi observado neste período.', 'PT2VHF APRS Client has not been observed in this period yet.')) +
          '</div>' : '') +
      '<div class="client-version-unidentified">' +
      escapeHtml([
        `${ui('Aplicativos', 'Applications')}: ${appCount.toLocaleString(currentLocale())}`,
        `${ui('Dispositivos', 'Devices')}: ${deviceCount.toLocaleString(currentLocale())}`,
        `${ui('Indeterminados', 'Undetermined')}: ${unknownCount.toLocaleString(currentLocale())}`,
        `${ui('Visíveis no ranking', 'Visible in ranking')}: ${visibleTotal.toLocaleString(currentLocale())}`,
        `${ui('Total', 'Total')}: ${total.toLocaleString(currentLocale())}`,
      ].join(' · ')) +
      '<br><span>' + escapeHtml(ui(
        'Identificação: APRS Device Identification (aprsorg/aprs-deviceid). Percentuais são recalculados apenas sobre as categorias visíveis.',
        'Identification: APRS Device Identification (aprsorg/aprs-deviceid). Percentages are recalculated only across visible categories.'
      )) + '</span></div>';
  }


  let stationStatsRows = [];
  let stationStatsSort = { key: 'packets', dir: 'desc' };

  function stationStatsValue(row, key) {
    if (['packets','rf_packets','aprsis_packets','interactions','sent','received','peers'].includes(key)) return Number(row?.[key] || 0);
    if (key === 'last_seen') return new Date(row?.last_seen || 0).getTime() || 0;
    return String(row?.[key] || '').toLocaleLowerCase(currentLocale());
  }

  function renderStationStatsTable(rows = stationStatsRows) {
    stationStatsRows = Array.isArray(rows) ? rows.slice() : [];
    const { key, dir } = stationStatsSort;
    const sorted = stationStatsRows.slice().sort((a,b) => {
      const av = stationStatsValue(a, key);
      const bv = stationStatsValue(b, key);
      let cmp = 0;
      if (typeof av === 'number' && typeof bv === 'number') cmp = av - bv;
      else cmp = String(av).localeCompare(String(bv), currentLocale());
      if (cmp === 0) cmp = String(a.callsign || '').localeCompare(String(b.callsign || ''), currentLocale());
      return dir === 'asc' ? cmp : -cmp;
    });

    const arrow = column => column === key ? (dir === 'asc' ? '▲' : '▼') : '';
    const th = (column, label) =>
      `<th data-station-stats-sort="${column}">${escapeHtml(label)} <span class="sort-indicator">${arrow(column)}</span></th>`;

    const body = sorted.length
      ? sorted.map(row => `<tr>
          <td><button type="button" class="stats-map-link" data-map-callsign="${escapeHtml(row.callsign || '')}">${escapeHtml(row.callsign || '')}</button></td>
          <td>${Number(row.packets || 0).toLocaleString(currentLocale())}</td>
          <td>${Number(row.rf_packets || 0).toLocaleString(currentLocale())}</td>
          <td>${Number(row.aprsis_packets || 0).toLocaleString(currentLocale())}</td>
          <td>${Number(row.interactions || 0).toLocaleString(currentLocale())}</td>
          <td>${Number(row.sent || 0).toLocaleString(currentLocale())}</td>
          <td>${Number(row.received || 0).toLocaleString(currentLocale())}</td>
          <td>${Number(row.peers || 0).toLocaleString(currentLocale())}</td>
          <td>${escapeHtml(row.last_seen ? fmtDate(row.last_seen) : '')}</td>
          <td>${escapeHtml(row.application || '')}</td>
        </tr>`).join('')
      : `<tr><td colspan="10" class="hint">${escapeHtml(ui('Sem dados.', 'No data.'))}</td></tr>`;

    return `<div class="topology-stat-group station-ranking-group">
      <h4>${escapeHtml(ui('Estações - atividade e interações', 'Stations - activity and interactions'))}</h4>
      <div class="hint">${escapeHtml(ui(
        'Ranking único de estações comuns. Telemetria, iGates e digipeaters são excluídos; interações consideram somente conversas APRS manuais.',
        'Unified ranking of regular stations. Telemetry, iGates and digipeaters are excluded; interactions count only manual APRS conversations.'
      ))}</div>
      <div class="station-ranking-table-wrap">
        <table class="data-table station-ranking-table">
          <thead><tr>
            ${th('callsign', ui('Indicativo', 'Callsign'))}
            ${th('packets', ui('Pacotes úteis', 'Useful packets'))}
            ${th('rf_packets', ui('RF', 'RF'))}
            ${th('aprsis_packets', ui('APRS-IS', 'APRS-IS'))}
            ${th('interactions', ui('Interações', 'Interactions'))}
            ${th('sent', ui('Enviadas', 'Sent'))}
            ${th('received', ui('Recebidas', 'Received'))}
            ${th('peers', ui('Contatos', 'Peers'))}
            ${th('last_seen', ui('Última atividade', 'Last activity'))}
            ${th('application', ui('Tipo / aplicação', 'Type / application'))}
          </tr></thead>
          <tbody>${body}</tbody>
        </table>
      </div>
    </div>`;
  }

  function rfRecordProgressLabel(progress) {
    const phase = String(progress?.phase || '');
    const labels = {
      queued: ui('Preparando cálculo…', 'Preparing calculation…'),
      preparing: ui('Preparando dados / indexando histórico…', 'Preparing data / indexing history…'),
      indexing: ui('Indexando enlaces RF…', 'Indexing RF links…'),
      reachability: ui('Calculando alcançabilidade multi-hop…', 'Calculating multi-hop reachability…'),
      consolidating: ui('Consolidando Recordes RF…', 'Consolidating RF records…'),
      waiting: ui('Aguardando cálculo compartilhado…', 'Waiting for shared calculation…'),
      cache: ui('Carregando resultado em cache…', 'Loading cached result…'),
      stale: ui('Carregando último ranking válido…', 'Loading last valid ranking…'),
      done: ui('Recordes RF prontos', 'RF records ready'),
      error: ui('Falha no cálculo de Recordes RF', 'RF records calculation failed'),
      cancelled: ui('Cálculo cancelado', 'Calculation cancelled'),
    };
    return labels[phase] || String(progress?.message || ui('Calculando Recordes RF…', 'Calculating RF records…'));
  }

  function renderRfRouteRecordsProgress(progress = {}) {
    const percentValue = Number(progress.percent);
    const percent = Number.isFinite(percentValue) ? Math.max(0, Math.min(100, percentValue)) : 0;
    const completed = Number(progress.completed || 0);
    const total = Number(progress.total || 0);
    const details = [];
    if (total > 0) details.push(completed.toLocaleString(currentLocale()) + ' / ' + total.toLocaleString(currentLocale()));
    if (Number(progress.nodes || 0)) details.push(Number(progress.nodes).toLocaleString(currentLocale()) + ' ' + ui('nós', 'nodes'));
    if (Number(progress.edges || 0)) details.push(Number(progress.edges).toLocaleString(currentLocale()) + ' ' + ui('enlaces', 'links'));
    if (Number(progress.candidates || 0)) details.push(Number(progress.candidates).toLocaleString(currentLocale()) + ' ' + ui('candidatos', 'candidates'));
    if (Number(progress.elapsed_ms || 0) > 0) details.push(ui('Decorrido: ', 'Elapsed: ') + (Number(progress.elapsed_ms) / 1000).toFixed(0) + ' s');
    const eta = Number(progress.eta_seconds);
    details.push(ui('Restante estimado: ', 'Estimated remaining: ') +
      (Number.isFinite(eta) && eta >= 0 && progress.eta_seconds !== null && progress.eta_seconds !== undefined
        ? (eta < 120 ? Math.ceil(eta) + ' s' : Math.ceil(eta / 60) + ' min')
        : ui('calculando…', 'calculating…')));

    return '<div class="topology-stat-group rf-route-records-group">' +
      '<h4>' + escapeHtml(rfRecordsTitle()) + '</h4>' +
      '<div class="rf-record-progress" role="status" aria-live="polite">' +
        '<div class="rf-record-progress-head"><strong>' + escapeHtml(rfRecordProgressLabel(progress)) + '</strong>' +
        '<span>' + Math.round(percent) + '%</span>' +
        '<button type="button" class="rf-record-cancel" data-rf-record-cancel="1" title="' +
          escapeHtml(ui('Cancelar processamento e fechar', 'Cancel calculation and close')) + '" aria-label="' +
          escapeHtml(ui('Cancelar processamento e fechar', 'Cancel calculation and close')) + '">×</button></div>' +
        '<div class="rf-record-progress-track" aria-label="' + escapeHtml(ui('Progresso do cálculo dos enlaces', 'RF link calculation progress')) + '">' +
          '<div class="rf-record-progress-bar" style="width:' + percent.toFixed(1) + '%"></div>' +
        '</div>' +
        '<div class="rf-record-progress-detail">' + details.map(value => '<span>' + escapeHtml(value) + '</span>').join('') + '</div>' +
      '</div>' +
    '</div>';
  }

  function renderRfRouteRecordsError(message, previousRecords = []) {
    const stale = Array.isArray(previousRecords) && previousRecords.length
      ? '<div class="rf-route-records-stale-note">' +
          escapeHtml(ui('Mantendo o último ranking válido enquanto uma nova tentativa é feita.', 'Keeping the last valid ranking while a new attempt is made.')) +
        '</div>' + renderRfRouteRecords(previousRecords)
      : '';
    return '<div class="topology-stat-group rf-route-records-group">' +
      '<h4>' + escapeHtml(rfRecordsTitle()) + '</h4>' +
      '<div class="hint">' + escapeHtml(message || ui('Não foi possível concluir o cálculo dos Recordes RF.', 'Could not complete the RF records calculation.')) + '</div>' +
      '<button type="button" class="btn secondary rf-record-retry" data-rf-record-retry="1">' +
        escapeHtml(ui('Tentar novamente', 'Try again')) +
      '</button>' +
    '</div>' + stale;
  }

  // #86: o ranking declara a métrica e permite alternar entre distância
  // direta entre extremidades e percurso total (soma dos saltos).
  function rfRecordsCacheKey(hours) {
    return String(hours) + ':' + (state.rfRouteRecordsMetric === 'path' ? 'path' : 'direct');
  }

  function rfRecordsTitle() {
    return state.rfRouteRecordsMetric === 'path'
      ? ui('Recordes RF observados — maiores percursos (soma dos saltos)', 'Observed RF records — longest paths (sum of hops)')
      : ui('Recordes RF observados — maiores distâncias entre extremidades', 'Observed RF records — longest endpoint distances');
  }

  function rfRecordsMetricSelector() {
    const metric = state.rfRouteRecordsMetric === 'path' ? 'path' : 'direct';
    const option = (value, label) => '<option value="' + value + '"' + (metric === value ? ' selected' : '') + '>' + escapeHtml(label) + '</option>';
    return '<label class="rf-records-metric"><span>' + escapeHtml(ui('Ordenar por', 'Sort by')) + '</span>' +
      '<select data-rf-records-metric="1">' +
      option('direct', ui('Distância entre extremidades', 'Endpoint distance')) +
      option('path', ui('Percurso total (soma dos saltos)', 'Total path (sum of hops)')) +
      '</select></label>';
  }

  function renderRfRouteRecords(records) {
    state.rfRouteRecords = Array.isArray(records) ? records.slice() : [];
    if (!state.rfRouteRecords.length) {
      return '<div class="topology-stat-group rf-route-records-group"><h4>' +
        escapeHtml(rfRecordsTitle()) +
        '</h4>' + rfRecordsMetricSelector() + '<span class="hint">' +
        escapeHtml(ui('Nenhuma rota RF completa com posição conhecida neste período.', 'No complete RF route with known positions in this period.')) +
        '</span></div>';
    }
    const rows = state.rfRouteRecords.map((route, index) => {
      const path = (route.nodes || []).join(' → ');
      const evidenceParts = [];
      if (Number(route.direct_edges || 0)) evidenceParts.push(Number(route.direct_edges || 0) + ' ' + ui('diretos', 'direct'));
      if (Number(route.inferred_edges || 0)) evidenceParts.push(Number(route.inferred_edges || 0) + ' ' + ui('inferidos', 'inferred'));
      if (Number(route.legacy_edges || 0)) evidenceParts.push(Number(route.legacy_edges || 0) + ' ' + ui('legados', 'legacy'));
      const refinementParts = [];
      const reconstructedCount = Array.isArray(route.reconstructed_intermediate_nodes)
        ? route.reconstructed_intermediate_nodes.length : 0;
      const unresolvedCount = Array.isArray(route.unresolved_inferred_edges)
        ? route.unresolved_inferred_edges.length : 0;
      if (reconstructedCount) refinementParts.push(reconstructedCount + ' ' + ui('interm. reconstruídos', 'reconstructed interm.'));
      if (unresolvedCount) refinementParts.push(unresolvedCount + ' ' + ui('trechos inferidos sem interm.', 'inferred segments without interm.'));
      const meta = Number(route.hops || 0) + ' hops · ' +
        (state.rfRouteRecordsMetric === 'path'
          ? ui('extremidades', 'endpoints') + ': ' + formatRfDistanceKm(route.direct_distance_km)
          : ui('rota', 'route') + ': ' + formatRfDistanceKm(route.distance_km)) + ' · ' +
        Number(route.observations || 0).toLocaleString(currentLocale()) + ' obs. · ' +
        (evidenceParts.length ? evidenceParts.join(' · ') + ' · ' : '') +
        (refinementParts.length ? refinementParts.join(' · ') + ' · ' : '') +
        ui('evidência', 'evidence') + ': ' + fmtDate(route.route_evidence_at);
      return '<button type="button" class="rf-route-record" data-rf-route-record-index="' + index + '">' +
        '<span class="rf-route-record-rank">' + (index + 1) + 'º</span>' +
        '<span class="rf-route-record-path">' + escapeHtml(path) + '</span>' +
        (state.rfRouteRecordsMetric === 'path'
          ? '<span class="rf-route-record-distance" title="' + escapeHtml(ui('Percurso total: soma das distâncias dos saltos', 'Total path: sum of hop distances')) + '">' +
            escapeHtml(formatRfDistanceKm(route.distance_km)) + '</span>'
          : '<span class="rf-route-record-distance" title="' + escapeHtml(ui('Distância direta entre as estações extremas', 'Direct distance between endpoint stations')) + '">' +
            escapeHtml(formatRfDistanceKm(route.direct_distance_km)) + '</span>') +
        '<span class="rf-route-record-meta">' + escapeHtml(meta) + '</span></button>';
    }).join('');
    return '<div class="topology-stat-group rf-route-records-group"><h4>' +
      escapeHtml(rfRecordsTitle()) +
      '</h4>' + rfRecordsMetricSelector() + '<div class="hint">' +
      escapeHtml(ui('Somente enlaces RF observados compõem as rotas; APRS-IS/Internet não completa uma rota RF. Clique em uma rota para mostrá-la isoladamente no mapa.', 'Only observed RF links compose the routes; APRS-IS/Internet never completes an RF route. Click a route to show it by itself on the map.')) +
      '</div><div class="rf-route-record-list">' + rows + '</div></div>';
  }

  const statisticCategories = [
    ['stations','Estações únicas','Unique stations'],
    ['messages','Mensagens','Messages'],
    ['messages_rx','Mensagens RX','Messages RX'],
    ['messages_tx','Mensagens TX','Messages TX'],
    ['objects','Objetos APRS','APRS objects'],
    ['packets','Pacotes armazenados','Stored packets'],
    ['trackpoints','Pontos de tracklog','Track points'],
    ['digis','Digipeaters','Digipeaters'],
    ['igates','iGates','iGates'],
    ['rf_links','Enlaces RF','RF links'],
    ['internet_links','Enlaces Internet','Internet links'],
    ['bulletins','Boletins','Bulletins'],
    ['groups','Mensagens de grupo','Group messages'],
    ['topology_events','Eventos de topologia','Topology events'],
    ['rf_coverage','Mapa de calor (células de cobertura RF)','RF coverage heat map (cells)'],
  ];
  async function refreshStatisticCategories(hours, generation) {
    const host = $('#analysisCategoryCounts');
    if (!host) return;
    try {
      const stats = await api('/api/statistics/categories?hours=' + encodeURIComponent(statisticsPeriodValue(hours)),
        { timeoutMs: 30000 });
      if (generation !== state.topologyStatsGeneration) return;
      host.innerHTML = '<h3>' + escapeHtml(ui('Quantidades por categoria', 'Counts by category')) + '</h3>' +
        '<p class="hint">' + escapeHtml(ui('Registros ainda presentes no banco, no período selecionado. Estações, digis e iGates são identidades distintas; eventos e pacotes não são a mesma unidade.',
        'Retained database records within the chosen period. Station identities differ from packets and events.')) + '</p>' +
        '<div class="analysis-category-grid">' +
        statisticCategories.map(([key, pt, en]) =>
          '<div class="analysis-category-metric"><span>' + escapeHtml(ui(pt,en)) + '</span><strong>' +
          Number(stats[key] ?? 0).toLocaleString(currentLocale()) + '</strong></div>'
        ).join('') + '</div>';
    } catch (err) {
      if (generation !== state.topologyStatsGeneration) return;
      // Never replace an existing valid statistic with a false zero.
      if (!host.querySelector('.analysis-category-grid')) host.textContent =
        ui('Contagens por categoria indisponíveis: ', 'Category counts unavailable: ') + String(err?.message || err);
    }
  }

  function renderTopologyStatsData(data) {
    const box = $('#topologyStatsContent');
    if (!box) return;

    const list = (items, formatter) => items.length
      ? '<ol>' + items.map(formatter).join('') + '</ol>'
      : '<span class="hint">' + ui('Sem dados.', 'No data.') + '</span>';
    const mapCall = (callsign) => `<button type="button" class="stats-map-link" data-map-callsign="${escapeHtml(callsign)}">${escapeHtml(callsign)}</button>`;
    const evidence = value => value
      ? `<span class="stats-evidence">${escapeHtml(ui('evidência', 'evidence'))}: ${escapeHtml(value)}</span>`
      : '';

    const reception = data.reception_media || {};
    const receptionSummary =
      '<div class="topology-stat-group reception-media-summary"><h4>' + ui('Recepção RF × APRS-IS', 'RF × APRS-IS reception') + '</h4>' +
      '<div class="topology-stat-cards">' +
        '<div><span>' + ui('Pacotes RF', 'RF packets') + '</span><strong>' + Number(reception.rf_packets || 0).toLocaleString(currentLocale()) + '</strong></div>' +
        '<div><span>' + ui('Estações únicas RF', 'Unique RF stations') + '</span><strong>' + Number(reception.rf_unique_stations || 0).toLocaleString(currentLocale()) + '</strong></div>' +
        '<div><span>' + ui('Frames RF recebidos', 'RF frames received') + '</span><strong>' + Number(reception.rf_frames_received || 0).toLocaleString(currentLocale()) + '</strong></div>' +
        '<div><span>' + ui('Pacotes APRS-IS', 'APRS-IS packets') + '</span><strong>' + Number(reception.aprsis_packets || 0).toLocaleString(currentLocale()) + '</strong></div>' +
        '<div><span>' + ui('Estações nos dois meios', 'Stations on both media') + '</span><strong>' + Number(reception.both_media_stations || 0).toLocaleString(currentLocale()) + '</strong></div>' +
        '<div><span>' + ui('Pacotes lógicos sem duplicar meios', 'Logical packets without cross-medium duplicates') + '</span><strong>' + Number(reception.logical_packets_deduplicated || 0).toLocaleString(currentLocale()) + '</strong></div>' +
      '</div>' +
      '<div class="hint">' + ui(
        'RF e APRS-IS são preservados como evidências separadas. O total lógico correlaciona a mesma transmissão observada pelos dois meios em uma janela curta.',
        'RF and APRS-IS are preserved as separate evidence. The logical total correlates the same transmission seen through both media in a short window.'
      ) + '</div></div>';

    const routePlaceholder =
      '<div id="rfRouteRecordsHost">' +
        renderRfRouteRecordsProgress({
          phase: 'queued',
          percent: 0,
          message: ui('Preparando cálculo dos Recordes RF…', 'Preparing RF records calculation…')
        }) +
      '</div>';

    box.innerHTML =
      receptionSummary +
      routePlaceholder +
      renderStationStatsTable(data.station_rankings || []) +

      '<div class="topology-stat-group"><h4>' + ui('Digipeaters mais utilizados', 'Most used digipeaters') + '</h4>' +
      list(data.digipeaters || [], x => `<li>${mapCall(x.callsign)} — ${Number(x.packets||0).toLocaleString(currentLocale())}</li>`) + '</div>' +

      '<div class="topology-stat-group"><h4>' + ui('IGates mais ativos', 'Most active IGates') + '</h4>' +
      list(data.igates || [], x => `<li>${mapCall(x.callsign)} — ${Number(x.packets||0).toLocaleString(currentLocale())}</li>`) + '</div>' +

      '<div class="topology-stat-group"><h4>' + ui('Estações com problemas', 'Stations with problems') + '</h4>' +
      '<div class="hint">' + ui('Anomalias observadas; um evento isolado não implica necessariamente defeito da estação.', 'Observed anomalies; a single event does not necessarily mean the station is faulty.') + '</div>' +
      list(data.problem_stations || [], x => `<li>${mapCall(x.callsign)} — ${escapeHtml(x.problem || x.issue_type || '')} · ${Number(x.occurrences||0).toLocaleString(currentLocale())} · ${escapeHtml(x.recurrence || '')} <button type="button" class="callsign-link station-log-button" data-callsign="${escapeHtml(x.callsign)}">${escapeHtml(ui('Logs', 'Logs'))}</button></li>`) + '</div>' +

      '<div class="topology-stat-group"><h4>' + ui('Possíveis melhorias', 'Possible improvements') + '</h4>' +
      '<div class="hint">' + ui('Sugestões inferidas do tráfego observado; não substituem estudo de propagação RF.', 'Suggestions inferred from observed traffic; they do not replace an RF propagation study.') + '</div>' +
      list(data.improvement_suggestions || [], x => `<li>${x.callsign ? mapCall(x.callsign) + ' — ' : ''}<strong>${escapeHtml(x.title || '')}</strong>: ${escapeHtml(x.detail || '')} ${evidence(x.evidence)}</li>`) + '</div>' +

      '<div class="topology-stat-group"><h4>' + ui('Enlaces que deixaram de aparecer', 'Links no longer seen') + '</h4>' +
      list(data.recently_disappeared || [], x => `<li>${escapeHtml(x.source)} → ${escapeHtml(x.target)} · ${escapeHtml(fmtDate(x.last_seen))}</li>`) + '</div>' +

      '<div class="topology-stat-group"><h4>' + ui(data.complete ? 'Histórico completo' : 'Comparação com período anterior', data.complete ? 'Complete history' : 'Comparison with previous period') + '</h4>' +
      '<div class="hint">' +
      (data.complete
        ? uiFmt('{count} eventos armazenados no histórico disponível.', '{count} events stored in the available history.',
            { count: Number(data.comparison?.current_events || 0).toLocaleString(currentLocale()) })
        : ui(
            `${Number(data.comparison?.current_events || 0).toLocaleString(currentLocale())} eventos agora · ${Number(data.comparison?.previous_events || 0).toLocaleString(currentLocale())} no período anterior · Δ ${Number(data.comparison?.delta || 0).toLocaleString(currentLocale())}`,
            `${Number(data.comparison?.current_events || 0).toLocaleString(currentLocale())} events now · ${Number(data.comparison?.previous_events || 0).toLocaleString(currentLocale())} previous · Δ ${Number(data.comparison?.delta || 0).toLocaleString(currentLocale())}`
          )) + '</div></div>';

    if ($('#analysisMetricPeriod')) $('#analysisMetricPeriod').textContent = topologyPeriodLabel();
    if ($('#analysisMetricEdges')) $('#analysisMetricEdges').textContent = Number(data.edges || 0).toLocaleString(currentLocale());
    if ($('#analysisMetricPackets')) {
      const logicalPackets = Number(data.reception_media?.logical_packets_deduplicated);
      $('#analysisMetricPackets').textContent = Number.isFinite(logicalPackets)
        ? logicalPackets.toLocaleString(currentLocale())
        : Number(data.packets || 0).toLocaleString(currentLocale());
    }
    if ($('#analysisMetricEvents')) $('#analysisMetricEvents').textContent = Number(data.comparison?.current_events || 0).toLocaleString(currentLocale());
    renderClientVersionStats(data.client_versions);
  }

  async function cancelRfRecordsAndClose() {
    const jobId = String(state.rfRouteRecordsJobId || '');
    state.rfRouteRecordsGeneration += 1;
    state.rfRouteCancelPending = true;
    state.rfRouteRecordsJobId = '';
    state.rfRouteRecordsJobHours = null;
    const token = state.rfRouteRecordsToken;
    state.rfRouteRecordsToken = null;
    if (token) hideProcessing(token);
    const host = $('#rfRouteRecordsHost');
    if (host) host.innerHTML = renderRfRouteRecordsError(
      ui('Processamento cancelado pelo usuário.', 'Calculation cancelled by user.'),
      state.rfRouteRecordsLastGood.get(rfRecordsCacheKey(state.topologyHours)) || []
    );
    if (jobId) {
      try {
        await api('/api/topology/rf-records/jobs/' + encodeURIComponent(jobId),
          { method: 'DELETE', timeoutMs: 15000 });
      } catch (err) { console.warn('RF cancellation request:', err); }
    }
  }

  $('#globalProcessingCancel')?.addEventListener('click', () => cancelCurrentProcessing());

  document.addEventListener('click', event => {
    if (event.target.closest('[data-rf-record-cancel]')) {
      event.preventDefault();
      void cancelRfRecordsAndClose();
    }
  });

  async function cancelRfRouteRecordsJobIfNeeded(nextHours) {
    const currentJob = String(state.rfRouteRecordsJobId || '');
    if (!currentJob || (Number(state.rfRouteRecordsJobHours) === Number(nextHours) &&
        state.rfRouteRecordsJobMetric === state.rfRouteRecordsMetric)) return;
    state.rfRouteRecordsJobId = '';
    state.rfRouteRecordsJobHours = null;
    try {
      await api('/api/topology/rf-records/jobs/' + encodeURIComponent(currentJob), {
        method: 'DELETE',
        timeoutMs: 3000,
      });
    } catch (_) {}
  }

  async function refreshRfRouteRecordsDeferred(generation, hours, options = {}) {
    state.rfRouteRecordsGeneration += 1;
    const localGeneration = state.rfRouteRecordsGeneration;
    const normalizedHours = statisticsPeriodValue(hours);
    state.rfRouteCancelPending = false;
    await cancelRfRouteRecordsJobIfNeeded(normalizedHours);

    const previous = state.rfRouteRecordsLastGood.get(rfRecordsCacheKey(normalizedHours)) || [];
    const token = showProcessing(
      ui('Calculando recordes RF…', 'Calculating RF records…'),
      ui('Preparando indexação e cálculo da alcançabilidade.', 'Preparing indexing and reachability calculation.'),
      { blocking: false, delayMs: 320, progress: 0, cancelable: true, onCancel: () => { void cancelRfRecordsAndClose(); } }
    );
    state.rfRouteRecordsToken = token;

    try {
      let job = await api('/api/topology/rf-records/jobs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          hours: normalizedHours,
          limit: 10,
          max_hops: 6,
          metric: state.rfRouteRecordsMetric === 'path' ? 'path' : 'direct',
          force: options?.force === true,
        }),
        timeoutMs: 8000,
      });

      if (generation !== state.topologyStatsGeneration || localGeneration !== state.rfRouteRecordsGeneration) {
        if (state.rfRouteCancelPending && job?.job_id) {
          try { await api('/api/topology/rf-records/jobs/' + encodeURIComponent(job.job_id),
            { method: 'DELETE', timeoutMs: 15000 }); } catch (_) {}
        }
        return;
      }
      state.rfRouteRecordsJobId = String(job?.job_id || '');
      state.rfRouteRecordsJobHours = normalizedHours;
      state.rfRouteRecordsJobMetric = state.rfRouteRecordsMetric;

      let lastPercent = 0;
      let pollFailures = 0;
      while (job && ['queued', 'running'].includes(String(job.status || ''))) {
        if (generation !== state.topologyStatsGeneration || localGeneration !== state.rfRouteRecordsGeneration) return;
        const percent = Math.max(lastPercent, Number(job.percent || 0));
        lastPercent = percent;
        const host = $('#rfRouteRecordsHost');
        if (host) host.innerHTML = renderRfRouteRecordsProgress({ ...job, percent });
        updateProcessing(
          token,
          ui('Calculando recordes RF…', 'Calculating RF records…') + ' ' + Math.round(percent) + '%',
          String(job.message || rfRecordProgressLabel(job)),
          percent
        );
        await new Promise(resolve => setTimeout(resolve, 650));
        try {
          job = await api(
            '/api/topology/rf-records/jobs/' + encodeURIComponent(state.rfRouteRecordsJobId),
            { timeoutMs: 20000 }
          );
          pollFailures = 0;
        } catch (pollError) {
          // A slow HTTP poll is NOT evidence that the background RF job stopped.
          // Keep retrying while the user may cancel with X.
          pollFailures += 1;
          console.warn('RF records progress poll, retry ' + pollFailures, pollError);
          updateProcessing(token, ui('Recalculando Recordes RF…', 'Recalculating RF records…'),
            ui('Sem resposta momentânea do progresso; tentando reconectar…',
               'Progress temporarily unavailable; reconnecting…'), lastPercent);
          await new Promise(resolve => setTimeout(resolve, Math.min(5000, 750 * pollFailures)));
        }
      }

      if (generation !== state.topologyStatsGeneration || localGeneration !== state.rfRouteRecordsGeneration) return;

      if (String(job?.status || '') === 'done') {
        const records = Array.isArray(job?.records) ? job.records : [];
        state.rfRouteRecords = records;
        state.rfRouteRecordsLastGood.set(rfRecordsCacheKey(normalizedHours), records.slice());
        const host = $('#rfRouteRecordsHost');
        if (host) {
          host.innerHTML = (job?.stale
            ? '<div class="rf-route-records-stale-note">' +
                escapeHtml(ui('Exibindo o último ranking válido enquanto o cálculo atual é retomado.', 'Showing the last valid ranking while the current calculation is resumed.')) +
              '</div>'
            : '') + renderRfRouteRecords(records);
        }
        updateProcessing(
          token,
          ui('Recordes RF prontos', 'RF records ready'),
          Number(job?.cache_hit)
            ? ui('Resultado carregado do cache.', 'Result loaded from cache.')
            : ui('Indexação e cálculo concluídos.', 'Indexing and calculation completed.'),
          100
        );
        return;
      }

      if (String(job?.status || '') === 'cancelled') return;
      throw new Error(String(job?.error || job?.message || ui('Falha ao calcular Recordes RF.', 'Failed to calculate RF records.')));
    } catch (err) {
      if (generation !== state.topologyStatsGeneration || localGeneration !== state.rfRouteRecordsGeneration) return;
      const host = $('#rfRouteRecordsHost');
      if (previous.length) {
        state.rfRouteRecords = previous.slice();
        if (host) {
          host.innerHTML =
            '<div class="rf-route-records-stale-note">' +
            escapeHtml(ui('O novo cálculo falhou; mantendo o último ranking válido.', 'The new calculation failed; keeping the last valid ranking.')) +
            '</div>' + renderRfRouteRecords(previous) +
            '<button type="button" class="btn secondary rf-record-retry" data-rf-record-retry="1">' +
            escapeHtml(ui('Tentar novamente', 'Try again')) + '</button>';
        }
      } else if (host) {
        host.innerHTML = renderRfRouteRecordsError(
          String(err?.message || err || ui('Recordes RF temporariamente indisponíveis.', 'RF records are temporarily unavailable.')),
          []
        );
      }
      console.warn('Falha ao calcular Recordes RF:', err);
    } finally {
      if (generation === state.topologyStatsGeneration && localGeneration === state.rfRouteRecordsGeneration) {
        state.rfRouteRecordsJobId = '';
        state.rfRouteRecordsJobHours = null;
      }
      hideProcessing(token);
      if (state.rfRouteRecordsToken === token) state.rfRouteRecordsToken = null;
    }
  }


  async function refreshTopologyAnalysis(options = {}) {
    // v1.14.61: sem force, o servidor devolve o último cálculo guardado.
    const force = options?.force === true;
    const box = $('#topologyStatsContent');
    if (!box) return;
    const periodSelect = $('#analysisPeriod');
    state.topologyHours = statisticsPeriodValue(state.topologyHours);
    if (periodSelect) periodSelect.value = String(state.topologyHours);

    state.topologyStatsGeneration += 1;
    const generation = state.topologyStatsGeneration;
    const previous = state.topologyStatsLastGood;

    // Category counts remain available even when expensive topology stats fail.
    void refreshStatisticCategories(state.topologyHours, generation);

    if (!previous) {
      box.textContent = ui('Carregando estatísticas…', 'Loading statistics…');
      for (const selector of ['#analysisMetricEdges', '#analysisMetricPackets', '#analysisMetricEvents']) {
        const metric = $(selector);
        if (metric) metric.textContent = '…';
      }
    }

    const processingToken = showProcessing(
      state.topologyHours <= 0
        ? ui('Calculando estatísticas do histórico…', 'Calculating full-history statistics…')
        : ui('Calculando estatísticas…', 'Calculating statistics…'),
      ui('O aplicativo continua ativo enquanto os indicadores são preparados.', 'The application remains active while the indicators are prepared.'),
      { blocking: false }
    );

    try {
      const data = await api(
        `/api/topology/stats?hours=${encodeURIComponent(state.topologyHours)}${force ? '&refresh=1' : ''}`,
        { timeoutMs: 30000 }
      );
      if (generation !== state.topologyStatsGeneration) return;
      state.topologyStatsLastGood = data;
      renderTopologyStatsData(data);
      const savedNote = $('#topologyStatsSavedAt');
      if (savedNote) savedNote.textContent = data.saved_at
        ? ui('Calculado em ', 'Calculated on ') + fmtDate(data.saved_at) + (data.from_saved ? ui(' (último cálculo guardado)', ' (last saved calculation)') : '')
        : '';
      void refreshRfRouteRecordsDeferred(generation, state.topologyHours, { force });
    } catch (err) {
      if (generation !== state.topologyStatsGeneration) return;
      if (previous) {
        // Mantém a última leitura válida: timeout não vira "0".
        renderTopologyStatsData(previous);
        const host = $('#rfRouteRecordsHost');
        const lastGoodRecords = state.rfRouteRecordsLastGood.get(rfRecordsCacheKey(state.topologyHours)) || [];
        if (host && lastGoodRecords.length) {
          state.rfRouteRecords = lastGoodRecords.slice();
          host.innerHTML = renderRfRouteRecords(lastGoodRecords);
        }
        toast(
          ui('Não foi possível atualizar agora; mantendo os últimos valores válidos.', 'Could not refresh now; keeping the last valid values.'),
          'error'
        );
      } else {
        box.innerHTML =
          '<div class="topology-stat-group"><strong>' +
          escapeHtml(ui('Estatísticas temporariamente indisponíveis.', 'Statistics temporarily unavailable.')) +
          '</strong><div class="hint">' + escapeHtml(String(err?.message || err)) + '</div></div>';
        for (const selector of ['#analysisMetricEdges', '#analysisMetricPackets', '#analysisMetricEvents']) {
          const metric = $(selector);
          if (metric) metric.textContent = ui('Indisponível', 'Unavailable');
        }
      }
    } finally {
      hideProcessing(processingToken);
    }
  }

  document.addEventListener('click', event => {
    const link = event.target.closest('[data-quick-message-callsign]');
    if (!link) return;
    event.preventDefault();
    openMessageComposer(link.dataset.quickMessageCallsign || '');
  });

  document.addEventListener('click', event => {
    const link = event.target.closest('[data-map-callsign]');
    if (!link) return;
    event.preventDefault();
    event.stopPropagation();
    void focusStationOnMap(link.dataset.mapCallsign || '');
  });

  document.addEventListener('change', event => {
    const select = event.target.closest('[data-rf-records-metric]');
    if (!select) return;
    state.rfRouteRecordsMetric = select.value === 'path' ? 'path' : 'direct';
    try { localStorage.setItem('pt2vhf.rfRecordsMetric', state.rfRouteRecordsMetric); } catch (_) {}
    void refreshRfRouteRecordsDeferred(state.topologyStatsGeneration, state.topologyHours);
  });

  document.addEventListener('click', event => {
    const retry = event.target.closest('[data-rf-record-retry]');
    if (!retry) return;
    event.preventDefault();
    void refreshRfRouteRecordsDeferred(
      state.topologyStatsGeneration,
      state.topologyHours,
      { force: true }
    );
  });

  document.addEventListener('click', event => {
    const record = event.target.closest('[data-rf-route-record-index]');
    if (!record) return;
    event.preventDefault();
    event.stopPropagation();
    const index = Number(record.dataset.rfRouteRecordIndex);
    const route = state.rfRouteRecords[index];
    if (route) void focusRfRecordRoute(route);
  });

  document.addEventListener('click', event => {
    const header = event.target.closest('[data-station-stats-sort]');
    if (!header) return;
    const key = String(header.dataset.stationStatsSort || '');
    if (!key) return;
    stationStatsSort = stationStatsSort.key === key
      ? { key, dir: stationStatsSort.dir === 'asc' ? 'desc' : 'asc' }
      : { key, dir: ['callsign','application'].includes(key) ? 'asc' : 'desc' };
    const group = $('.station-ranking-group');
    if (group) group.outerHTML = renderStationStatsTable(stationStatsRows);
  });

  bindClientStatsFilters();
  document.addEventListener('pt2vhf-language-changed', () => renderClientVersionStats(state.clientVersionStats));
  $('#refreshTopologyStatsButton')?.addEventListener('click', () => refreshTopologyAnalysis({ force: true }));
  $('#analysisPeriod')?.addEventListener('change', async event => {
    state.topologyHours = statisticsPeriodValue(event.target.value);
    localStorage.setItem('pt2vhf_topology_hours', String(state.topologyHours));
    // O período das Estatísticas é totalmente independente do período do Mapa.
    await refreshTopologyAnalysis();
  });

  $('#trafficApplyRangeButton')?.addEventListener('click', async () => {
    const start = datetimeLocalToIso($('#trafficRangeStart')?.value);
    const end = datetimeLocalToIso($('#trafficRangeEnd')?.value);
    if (!start || !end) {
      toast(ui('Informe início e fim do intervalo.', 'Enter both interval start and end.'), 'error');
      return;
    }
    if (new Date(start).getTime() >= new Date(end).getTime()) {
      toast(ui('O início precisa ser anterior ao fim.', 'The start must be before the end.'), 'error');
      return;
    }
    stopTrafficTimer();
    state.trafficPlaying = false;
    state.trafficMode = 'history';
    state.replayWindowStart = start;
    state.replayWindowEnd = end;
    if ($('#trafficMode')) $('#trafficMode').value = 'history';
    clearTrafficReplayLayers();
    try {
      await loadTrafficHistory(true, start);
      toast(ui('Intervalo aplicado ao Replay da Rede.', 'Replay interval applied.'), 'ok');
    } catch (err) {
      toast(err.message, 'error');
    }
  });

  $('#trafficClearRangeButton')?.addEventListener('click', async () => {
    stopTrafficTimer();
    state.trafficPlaying = false;
    state.replayWindowStart = null;
    state.replayWindowEnd = null;
    clearTrafficReplayLayers();
    try {
      await loadTrafficHistory(true);
      toast(ui('Replay sincronizado com o período das Estatísticas.', 'Replay synced with the Statistics period.'), 'ok');
    } catch (err) {
      toast(err.message, 'error');
    }
  });

  setTrafficSpeed(state.trafficSpeed);
  if ($('#mapTypeQuick')) $('#mapTypeQuick').value = state.mapConfig.map_type;

  $('#trafficMode')?.addEventListener('change', async event => {
    state.trafficMode = event.target.value === 'live' ? 'live' : 'history';
    stopTrafficTimer();
    state.trafficPlaying = false;
    state.timelineReplayActive = false;
    clearTrafficReplayLayers();
    if (state.trafficMode === 'history') {
      try { await loadTrafficHistory(true); } catch (err) { toast(err.message, 'error'); }
    } else {
      state.trafficEvents = [];
      state.trafficIndex = 0;
      const overview = state.trafficOverview || await loadTrafficOverview().catch(() => null);
      if (overview?.last_timestamp) syncTrafficTimeline(overview.last_timestamp);
    }
    updateTrafficAnimationUi();
  });

  $('#trafficSpeed')?.addEventListener('change', event => {
    setTrafficSpeed(event.target.value, 'replay');
  });

  $('#topologySpeed')?.addEventListener('change', event => {
    setTrafficSpeed(event.target.value, 'topology');
  });

  $('#trafficTimeline')?.addEventListener('input', event => {
    state.replaySeeking = true;
    const target = trafficTimelineTimestamp(event.target.value);
    if (target && $('#trafficTimelineCursor')) $('#trafficTimelineCursor').textContent = fmtDate(target);
  });
  $('#trafficTimeline')?.addEventListener('change', async event => {
    if (state.trafficMode !== 'history') {
      state.trafficMode = 'history';
      if ($('#trafficMode')) $('#trafficMode').value = 'history';
    }
    await seekTrafficTimeline(event.target.value);
  });

  $('#trafficPlayPauseButton')?.addEventListener('click', async () => {
    state.trafficPlaying = !state.trafficPlaying;
    state.timelineReplayActive = state.trafficPlaying && state.trafficMode === 'history';
    updateTrafficAnimationUi();
    if (!state.trafficPlaying) {
      stopTrafficTimer();
      return;
    }
    activateTab('map');
    if (state.trafficMode === 'history') await playNextTrafficEvent();
  });

  $('#trafficLiveButton')?.addEventListener('click', async () => {
    stopTrafficTimer();
    clearTrafficReplayLayers();
    state.trafficMode = 'live';
    state.trafficPlaying = true;
    state.timelineReplayActive = false;
    state.trafficEvents = [];
    state.trafficIndex = 0;
    if ($('#trafficMode')) $('#trafficMode').value = 'live';
    try {
      const overview = await loadTrafficOverview();
      if (overview?.last_timestamp) syncTrafficTimeline(overview.last_timestamp);
      const baseline = await api('/api/traffic/events?bootstrap=1');
      state.lastTrafficPacketId = Number(baseline.last_id || state.lastTrafficPacketId || 0);
    } catch (_) {}
    updateTrafficAnimationUi();
  });

  $('#trafficResetButton')?.addEventListener('click', async () => {
    stopTrafficTimer();
    state.trafficPlaying = false;
    state.timelineReplayActive = false;
    state.trafficIndex = 0;
    clearTrafficReplayLayers();
    if (state.trafficMode === 'history') {
      try { await loadTrafficHistory(true); } catch (err) { toast(err.message, 'error'); }
    }
    if ($('#trafficCurrentTime')) $('#trafficCurrentTime').textContent = '—';
    updateTrafficAnimationUi();
  });

  $('#trafficBackButton')?.addEventListener('click', async () => {
    if (state.trafficMode !== 'history') {
      toast(ui('Voltar está disponível no modo Histórico.', 'Back is available in History mode.'), 'error');
      return;
    }
    stopTrafficTimer();
    state.trafficPlaying = false;
    state.timelineReplayActive = true;
    if (!state.trafficEvents.length) await loadTrafficHistory(true);
    state.trafficIndex = Math.max(0, state.trafficIndex - 1);
    const index = Math.max(0, state.trafficIndex - 1);
    const event = state.trafficEvents[index];
    activateTab('map');
    clearTrafficReplayLayers();
    if (event) await animateTrafficEvent(event);
    updateTrafficAnimationUi();
  });

  $('#trafficForwardButton')?.addEventListener('click', async () => {
    if (state.trafficMode !== 'history') {
      toast(ui('Avançar está disponível no modo Histórico.', 'Forward is available in History mode.'), 'error');
      return;
    }
    stopTrafficTimer();
    state.trafficPlaying = false;
    state.timelineReplayActive = true;
    if (!state.trafficEvents.length) await loadTrafficHistory(true);
    if (state.trafficIndex >= state.trafficEvents.length && state.trafficHasMore) {
      try { await appendNextTrafficChunk(); } catch (_) {}
    }
    const event = state.trafficEvents[state.trafficIndex];
    if (event) {
      state.trafficIndex += 1;
      activateTab('map');
      clearTrafficReplayLayers();
      await animateTrafficEvent(event);
    }
    updateTrafficAnimationUi();
  });

  function splitScheduledCallsigns(value) {
    return [...new Set(String(value || '')
      .toUpperCase()
      .split(/[,;\s]+/)
      .map(item => item.trim())
      .filter(item => /^[A-Z0-9]{1,6}(?:-[0-9]{1,2})?$/.test(item)))];
  }

  function toLocalDateTimeInput(value) {
    if (!value) return '';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
    return local.toISOString().slice(0, 16);
  }

  function scheduledTargetLabel(schedule) {
    const type = String(schedule?.target_type || 'station');
    if (type === 'station') return String(schedule?.target || '');
    if (type === 'list') {
      const group = state.recipientGroups.find(item => Number(item.id) === Number(schedule?.recipient_group_id));
      const count = Array.isArray(schedule?.targets) ? schedule.targets.length : 0;
      return group ? `${group.name}${count ? ` +${count}` : ''}` : ui(`Lista (${count})`, `List (${count})`);
    }
    if (type === 'group') return `BLN${schedule?.bulletin_id || '0'}${schedule?.aprs_group || schedule?.target || ''}`;
    return String(schedule?.message_type || '') === 'announcement'
      ? `BLN${schedule?.bulletin_id || 'A'}`
      : `BLN${schedule?.bulletin_id || '0'}`;
  }

  function scheduledRecurrenceLabel(schedule) {
    if (String(schedule?.schedule_type) === 'weekly') {
      // v2.0.5: dia da semana no idioma do app (0 = segunda; 1/1/2024 foi segunda-feira).
      const day = new Date(2024, 0, 1 + (Number(schedule.weekday) || 0))
        .toLocaleDateString(currentLocale(), { weekday: 'short' });
      return `${day} ${schedule.time_local || ''}`;
    }
    return ui('Único', 'Once');
  }

  function updateScheduledMessagesButton() {
    const active = state.scheduledMessages.filter(item => item.enabled).length;
    const count = $('#scheduledMessagesCount');
    if (count) count.textContent = String(active);
    const button = $('#scheduledMessagesButton');
    if (button) {
      button.classList.toggle('active-filter', active > 0);
      button.setAttribute('aria-expanded', state.scheduledPanelOpen ? 'true' : 'false');
      button.title = active
        ? ui(`${active} agendamento(s) ativo(s).`, `${active} active schedule(s).`)
        : ui('Nenhum agendamento ativo.', 'No active schedules.');
    }
  }

  function renderRecipientGroupOptions() {
    const options = state.recipientGroups.map(group =>
      `<option value="${Number(group.id)}">${escapeHtml(group.name)} (${(group.callsigns || []).length})</option>`
    ).join('');
    const scheduled = $('#scheduledRecipientGroup');
    const editor = $('#recipientGroupSelect');
    if (scheduled) {
      const selected = scheduled.value;
      scheduled.innerHTML = `<option value="">— ${escapeHtml(ui('Sem lista salva', 'No saved list'))} —</option>${options}`;
      if ([...scheduled.options].some(option => option.value === selected)) scheduled.value = selected;
    }
    if (editor) {
      const selected = editor.value;
      editor.innerHTML = `<option value="">— ${escapeHtml(ui('Nova lista', 'New list'))} —</option>${options}`;
      if ([...editor.options].some(option => option.value === selected)) editor.value = selected;
    }
  }

  async function loadRecipientGroups() {
    try {
      state.recipientGroups = await api('/api/messages/recipient-groups');
      renderRecipientGroupOptions();
    } catch (err) {
      console.warn('Recipient groups:', err);
    }
  }

  function renderScheduledMessages() {
    const tbody = $('#scheduledMessagesTable tbody');
    if (!tbody) return;
    updateScheduledMessagesButton();
    if (!state.scheduledMessages.length) {
      tbody.innerHTML = `<tr><td colspan="7">${escapeHtml(ui('Nenhuma mensagem programada.', 'No scheduled messages.'))}</td></tr>`;
      return;
    }
    tbody.innerHTML = state.scheduledMessages.map(schedule => {
      const status = String(schedule.last_status || (schedule.enabled ? ui('Aguardando', 'Waiting') : ui('Desativado', 'Disabled')));
      const statusClass = schedule.last_status === 'concluído' ? 'status-ack' : (schedule.last_status === 'falhou' || schedule.last_status === 'interrompido' ? 'status-rej' : '');
      const title = schedule.last_error || schedule.last_summary || '';
      return `<tr data-schedule-id="${Number(schedule.id)}" class="${schedule.enabled ? '' : 'scheduled-disabled'}">
        <td><strong>${escapeHtml(schedule.name || `#${schedule.id}`)}</strong></td>
        <td>${escapeHtml(scheduledRecurrenceLabel(schedule))}</td>
        <td>${escapeHtml(scheduledTargetLabel(schedule))}</td>
        <td>${escapeHtml(schedule.next_run_at ? fmtDate(schedule.next_run_at) : '—')}</td>
        <td>${escapeHtml(schedule.last_run_at ? fmtDate(schedule.last_run_at) : '—')}</td>
        <td class="${statusClass}" title="${escapeHtml(title)}">${escapeHtml(status)}</td>
        <td class="scheduled-row-actions">
          <button type="button" class="btn secondary" data-schedule-action="edit">${escapeHtml(ui('Editar', 'Edit'))}</button>
          <button type="button" class="btn secondary" data-schedule-action="run">${escapeHtml(ui('Executar agora', 'Run now'))}</button>
          <button type="button" class="btn secondary" data-schedule-action="toggle">${escapeHtml(schedule.enabled ? ui('Desativar', 'Disable') : ui('Ativar', 'Enable'))}</button>
          <button type="button" class="btn danger" data-schedule-action="delete">${escapeHtml(ui('Excluir', 'Delete'))}</button>
        </td>
      </tr>`;
    }).join('');
  }

  async function loadScheduledMessages() {
    try {
      state.scheduledMessages = await api('/api/messages/scheduled');
      renderScheduledMessages();
    } catch (err) {
      console.warn('Scheduled messages:', err);
    }
  }

  function updateScheduledFormVisibility() {
    const scheduleType = $('#scheduledScheduleType')?.value || 'once';
    $('#scheduledRunAtField')?.classList.toggle('hidden', scheduleType !== 'once');
    $('#scheduledWeekdayField')?.classList.toggle('hidden', scheduleType !== 'weekly');
    $('#scheduledTimeField')?.classList.toggle('hidden', scheduleType !== 'weekly');

    const targetType = $('#scheduledTargetType')?.value || 'station';
    if (targetType === 'group' && /^[A-Z]$/.test(String($('#scheduledBulletinId')?.value || ''))) {
      $('#scheduledBulletinId').value = '0';
    }
    $('#scheduledTargetField')?.classList.toggle('hidden', targetType !== 'station');
    $('#scheduledRecipientGroupField')?.classList.toggle('hidden', targetType !== 'list');
    $('#scheduledTargetsField')?.classList.toggle('hidden', targetType !== 'list');
    $('#scheduledBulletinIdField')?.classList.toggle('hidden', !['bulletin','group'].includes(targetType));
    $('#scheduledAprsGroupField')?.classList.toggle('hidden', targetType !== 'group');
    $('#scheduledRouteField')?.classList.toggle('hidden', !['station','list'].includes(targetType));
    $('#scheduledIntervalField')?.classList.toggle('hidden', targetType !== 'list');

    const route = $('#scheduledRoute')?.value || 'auto';
    $('#scheduledPathField')?.classList.toggle('hidden', !['station','list'].includes(targetType) || route !== 'rf_custom');

    const retry = $('#scheduledRetryPolicy')?.value || 'skip';
    $('#scheduledRetryMinutesField')?.classList.toggle('hidden', retry !== 'retry');
  }

  function defaultScheduledDateTime() {
    const date = new Date(Date.now() + 5 * 60 * 1000);
    date.setSeconds(0, 0);
    return toLocalDateTimeInput(date.toISOString());
  }

  function resetScheduledForm() {
    const form = $('#scheduledMessageForm');
    form?.reset();
    if ($('#scheduledMessageId')) $('#scheduledMessageId').value = '';
    if ($('#scheduledEnabled')) $('#scheduledEnabled').checked = true;
    if ($('#scheduledScheduleType')) $('#scheduledScheduleType').value = 'once';
    if ($('#scheduledRunAt')) $('#scheduledRunAt').value = defaultScheduledDateTime();
    if ($('#scheduledWeekday')) $('#scheduledWeekday').value = String(new Date().getDay() === 0 ? 6 : new Date().getDay() - 1);
    if ($('#scheduledTimeLocal')) $('#scheduledTimeLocal').value = '09:00';
    if ($('#scheduledTargetType')) $('#scheduledTargetType').value = 'station';
    if ($('#scheduledRoute')) $('#scheduledRoute').value = 'auto';
    if ($('#scheduledBulletinId')) $('#scheduledBulletinId').value = '0';
    if ($('#scheduledInterval')) $('#scheduledInterval').value = '3';
    if ($('#scheduledRetryPolicy')) $('#scheduledRetryPolicy').value = 'skip';
    if ($('#scheduledRetryMinutes')) $('#scheduledRetryMinutes').value = '10';
    if ($('#scheduledContinueOnError')) $('#scheduledContinueOnError').checked = true;
    updateScheduledFormVisibility();
  }

  function editScheduledMessage(scheduleId) {
    const schedule = state.scheduledMessages.find(item => Number(item.id) === Number(scheduleId));
    if (!schedule) return;
    $('#scheduledMessageId').value = String(schedule.id);
    $('#scheduledName').value = schedule.name || '';
    $('#scheduledEnabled').checked = !!schedule.enabled;
    $('#scheduledScheduleType').value = schedule.schedule_type || 'once';
    $('#scheduledRunAt').value = toLocalDateTimeInput(schedule.run_at_utc);
    $('#scheduledWeekday').value = String(schedule.weekday ?? 0);
    $('#scheduledTimeLocal').value = schedule.time_local || '09:00';
    $('#scheduledTargetType').value = schedule.target_type || 'station';
    $('#scheduledTarget').value = schedule.target || '';
    $('#scheduledRecipientGroup').value = schedule.recipient_group_id ? String(schedule.recipient_group_id) : '';
    $('#scheduledTargets').value = (schedule.targets || []).join(', ');
    $('#scheduledBulletinId').value = schedule.bulletin_id || '0';
    $('#scheduledAprsGroup').value = schedule.aprs_group || '';
    $('#scheduledRoute').value = schedule.route || 'auto';
    $('#scheduledPath').value = schedule.path || '';
    $('#scheduledInterval').value = String(schedule.interval_seconds || 3);
    $('#scheduledRetryPolicy').value = schedule.retry_policy || 'skip';
    $('#scheduledRetryMinutes').value = String(schedule.retry_minutes || 10);
    $('#scheduledContinueOnError').checked = schedule.continue_on_error !== false;
    $('#scheduledMessageText').value = schedule.message || '';
    updateScheduledFormVisibility();
    showScheduledEditor();
    $('#scheduledMessageForm')?.scrollIntoView?.({ behavior:'smooth', block:'nearest' });
  }

  function scheduledFormPayload() {
    const scheduleType = $('#scheduledScheduleType').value;
    const targetType = $('#scheduledTargetType').value;
    const bulletinId = $('#scheduledBulletinId').value || '0';
    const payload = {
      name: $('#scheduledName').value.trim(),
      enabled: $('#scheduledEnabled').checked,
      schedule_type: scheduleType,
      run_at_utc: scheduleType === 'once' && $('#scheduledRunAt').value ? new Date($('#scheduledRunAt').value).toISOString() : null,
      weekday: scheduleType === 'weekly' ? Number($('#scheduledWeekday').value) : null,
      time_local: scheduleType === 'weekly' ? $('#scheduledTimeLocal').value : null,
      target_type: targetType,
      target: targetType === 'station' ? $('#scheduledTarget').value.trim().toUpperCase() : '',
      targets: targetType === 'list' ? splitScheduledCallsigns($('#scheduledTargets').value) : [],
      recipient_group_id: targetType === 'list' && $('#scheduledRecipientGroup').value ? Number($('#scheduledRecipientGroup').value) : null,
      message_type: targetType === 'group' ? 'group_bulletin' : (targetType === 'bulletin' ? (/^[A-Z]$/.test(bulletinId) ? 'announcement' : 'bulletin') : 'message'),
      message: $('#scheduledMessageText').value.trim(),
      route: ['station','list'].includes(targetType) ? $('#scheduledRoute').value : 'aprs_is',
      path: ['station','list'].includes(targetType) ? $('#scheduledPath').value.trim().toUpperCase() : '',
      bulletin_id: bulletinId,
      aprs_group: targetType === 'group' ? $('#scheduledAprsGroup').value.trim().toUpperCase() : '',
      interval_seconds: Number($('#scheduledInterval').value || 3),
      retry_policy: $('#scheduledRetryPolicy').value,
      retry_minutes: Number($('#scheduledRetryMinutes').value || 10),
      continue_on_error: $('#scheduledContinueOnError').checked
    };
    if (targetType === 'group') payload.target = payload.aprs_group;
    return payload;
  }

  async function saveScheduledMessage(event) {
    event?.preventDefault?.();
    const id = Number($('#scheduledMessageId').value || 0);
    let payload;
    try {
      payload = scheduledFormPayload();
    } catch (err) {
      toast(err.message, 'error');
      return;
    }
    try {
      const result = await api(id ? `/api/messages/scheduled/${id}` : '/api/messages/scheduled', {
        method: id ? 'PUT' : 'POST',
        headers: {'Content-Type':'application/json'},
        body: JSON.stringify(payload)
      });
      toast(id ? ui('Agendamento atualizado.', 'Schedule updated.') : ui('Agendamento criado.', 'Schedule created.'), 'ok');
      resetScheduledForm();
      $('#scheduledMessageForm')?.classList.add('hidden');
      scheduledEditorSnapshot = '';
      await loadScheduledMessages();
      $('#newScheduledMessageButton')?.focus();
      return result;
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  async function saveRecipientGroup() {
    const selected = Number($('#recipientGroupSelect').value || 0);
    const payload = {
      name: $('#recipientGroupName').value.trim(),
      callsigns: splitScheduledCallsigns($('#recipientGroupCallsigns').value)
    };
    try {
      await api(selected ? `/api/messages/recipient-groups/${selected}` : '/api/messages/recipient-groups', {
        method: selected ? 'PUT' : 'POST',
        headers: {'Content-Type':'application/json'},
        body: JSON.stringify(payload)
      });
      toast(selected ? ui('Lista atualizada.', 'List updated.') : ui('Lista salva.', 'List saved.'), 'ok');
      $('#recipientGroupName').value = '';
      $('#recipientGroupCallsigns').value = '';
      $('#recipientGroupSelect').value = '';
      await loadRecipientGroups();
      recipientGroupsSnapshot = scheduledFieldsSnapshot($('#scheduledRecipientGroupsEditor'));
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  // Scheduled operations use a short-lived modal: never occupy chat height.
  // The backend scheduling worker remains independent of this dialog.
  const scheduledDialog = $('#scheduledMessagesPanel');
  if (scheduledDialog && scheduledDialog.parentNode !== document.body) {
    document.body.appendChild(scheduledDialog);
  }
  let scheduledEditorSnapshot = '';
  let recipientGroupsSnapshot = '';
  let scheduledFocusBeforeOpen = null;
  const scheduledFieldsSnapshot = (root) => JSON.stringify(
    Array.from(root?.querySelectorAll('input, select, textarea') || [])
      .map(el => [el.id, el.type === 'checkbox' ? el.checked : el.value])
  );
  function scheduleHasUnsavedChanges() {
    const form = $('#scheduledMessageForm');
    const groups = $('#scheduledRecipientGroupsEditor');
    return Boolean(
      (form && !form.classList.contains('hidden') && scheduledEditorSnapshot
        && scheduledFieldsSnapshot(form) !== scheduledEditorSnapshot)
      || (groups && !groups.classList.contains('hidden') && recipientGroupsSnapshot
        && scheduledFieldsSnapshot(groups) !== recipientGroupsSnapshot)
    );
  }
  function confirmScheduleDiscard() {
    return !scheduleHasUnsavedChanges() || window.confirm(
      ui('Descartar alterações não salvas?', 'Discard unsaved changes?')
    );
  }
  function showScheduledEditor() {
    $('#scheduledMessageForm')?.classList.remove('hidden');
    scheduledEditorSnapshot = scheduledFieldsSnapshot($('#scheduledMessageForm'));
    $('#scheduledName')?.focus();
  }
  function hideScheduledEditors() {
    $('#scheduledMessageForm')?.classList.add('hidden');
    $('#scheduledRecipientGroupsEditor')?.classList.add('hidden');
    $('#manageRecipientGroupsButton')?.setAttribute('aria-expanded', 'false');
    scheduledEditorSnapshot = '';
    recipientGroupsSnapshot = '';
  }
  function closeScheduledModal() {
    if (!confirmScheduleDiscard()) return false;
    hideScheduledEditors();
    state.scheduledPanelOpen = false;
    $('#scheduledMessagesPanel')?.classList.add('hidden');
    document.body.classList.remove('scheduled-modal-open');
    updateScheduledMessagesButton();
    (scheduledFocusBeforeOpen || $('#scheduledMessagesButton'))?.focus?.();
    scheduledFocusBeforeOpen = null;
    return true;
  }
  $('#scheduledMessagesButton')?.addEventListener('click', async () => {
    if (state.scheduledPanelOpen) return closeScheduledModal();
    scheduledFocusBeforeOpen = document.activeElement;
    hideScheduledEditors();
    state.scheduledPanelOpen = true;
    $('#scheduledMessagesPanel')?.classList.remove('hidden');
    document.body.classList.add('scheduled-modal-open');
    updateScheduledMessagesButton();
    $('#newScheduledMessageButton')?.focus();
    await Promise.allSettled([loadRecipientGroups(), loadScheduledMessages()]);
    if (!$('#scheduledRunAt')?.value) resetScheduledForm();
  });
  $('#closeScheduledMessagesButton')?.addEventListener('click', closeScheduledModal);
  $('#newScheduledMessageButton')?.addEventListener('click', () => {
    if (!confirmScheduleDiscard()) return;
    resetScheduledForm();
    showScheduledEditor();
  });
  $('#cancelScheduledEditButton')?.addEventListener('click', () => {
    if (!confirmScheduleDiscard()) return;
    resetScheduledForm();
    $('#scheduledMessageForm')?.classList.add('hidden');
    scheduledEditorSnapshot = '';
    $('#newScheduledMessageButton')?.focus();
  });
  $('#manageRecipientGroupsButton')?.addEventListener('click', () => {
    const section = $('#scheduledRecipientGroupsEditor');
    if (!section) return;
    if (!section.classList.contains('hidden') && !confirmScheduleDiscard()) return;
    const nowOpen = section.classList.toggle('hidden');
    $('#manageRecipientGroupsButton')?.setAttribute('aria-expanded', nowOpen ? 'false' : 'true');
    recipientGroupsSnapshot = nowOpen ? '' : scheduledFieldsSnapshot(section);
    if (!nowOpen) $('#recipientGroupSelect')?.focus();
  });
  $('#scheduledMessagesPanel')?.addEventListener('keydown', event => {
    if (!state.scheduledPanelOpen) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      closeScheduledModal();
      return;
    }
    if (event.key !== 'Tab') return;
    const modal = $('#scheduledMessagesPanel');
    const focusables = Array.from(modal.querySelectorAll(
      'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
    )).filter(el => el.getClientRects().length && !el.closest('.hidden'));
    if (!focusables.length) return;
    const first = focusables[0], last = focusables[focusables.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault(); last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault(); first.focus();
    }
  });
  $('#saveScheduledMessageButton')?.addEventListener('click', saveScheduledMessage);
  $('#scheduledMessageForm')?.addEventListener('submit', saveScheduledMessage);
  $('#scheduledScheduleType')?.addEventListener('change', updateScheduledFormVisibility);
  $('#scheduledTargetType')?.addEventListener('change', updateScheduledFormVisibility);
  $('#scheduledRoute')?.addEventListener('change', updateScheduledFormVisibility);
  $('#scheduledRetryPolicy')?.addEventListener('change', updateScheduledFormVisibility);

  $('#scheduledMessagesTable tbody')?.addEventListener('click', async event => {
    const button = event.target.closest('[data-schedule-action]');
    const row = button?.closest('[data-schedule-id]');
    if (!button || !row) return;
    const id = Number(row.dataset.scheduleId);
    const action = button.dataset.scheduleAction;
    if (action === 'edit') return editScheduledMessage(id);
    if (action === 'run') {
      try {
        await api(`/api/messages/scheduled/${id}/run-now`, { method:'POST' });
        toast(ui('Execução imediata iniciada.', 'Immediate execution started.'), 'ok');
        setTimeout(() => { void loadScheduledMessages(); void loadMessages(); }, 1200);
      } catch (err) { toast(err.message, 'error'); }
      return;
    }
    if (action === 'toggle') {
      const schedule = state.scheduledMessages.find(item => Number(item.id) === id);
      try {
        await api(`/api/messages/scheduled/${id}/toggle`, {
          method:'POST',
          headers:{'Content-Type':'application/json'},
          body:JSON.stringify({ enabled: !schedule?.enabled })
        });
        await loadScheduledMessages();
      } catch (err) { toast(err.message, 'error'); }
      return;
    }
    if (action === 'delete') {
      if (!window.confirm(ui('Excluir este agendamento?', 'Delete this schedule?'))) return;
      try {
        await api(`/api/messages/scheduled/${id}`, { method:'DELETE' });
        await loadScheduledMessages();
      } catch (err) { toast(err.message, 'error'); }
    }
  });

  $('#recipientGroupSelect')?.addEventListener('change', () => {
    const id = Number($('#recipientGroupSelect').value || 0);
    const group = state.recipientGroups.find(item => Number(item.id) === id);
    $('#recipientGroupName').value = group?.name || '';
    $('#recipientGroupCallsigns').value = (group?.callsigns || []).join(', ');
  });
  $('#saveRecipientGroupButton')?.addEventListener('click', saveRecipientGroup);
  $('#deleteRecipientGroupButton')?.addEventListener('click', async () => {
    const id = Number($('#recipientGroupSelect').value || 0);
    if (!id) return toast(ui('Selecione uma lista para excluir.', 'Select a list to delete.'), 'error');
    if (!window.confirm(ui('Excluir esta lista de destinatários?', 'Delete this recipient list?'))) return;
    try {
      await api(`/api/messages/recipient-groups/${id}`, { method:'DELETE' });
      $('#recipientGroupName').value = '';
      $('#recipientGroupCallsigns').value = '';
      await loadRecipientGroups();
      await loadScheduledMessages();
    } catch (err) { toast(err.message, 'error'); }
  });

  resetScheduledForm();
  void loadRecipientGroups();
  void loadScheduledMessages();

  $('#resetConfigButton')?.addEventListener('click', async () => {
    if (!window.confirm(ui('Restaurar TODA a configuração para os padrões atuais? Mensagens, estações, logs e tracklogs serão preservados.', 'Restore ALL settings to current defaults? Messages, stations, logs and tracklogs will be preserved.'))) return;
    try {
      await api('/api/config/reset', { method:'POST' });
      localStorage.removeItem('pt2vhf_coordinate_mode');
      await loadConfig({ force:true });
      toast(ui('Configuração padrão restaurada.', 'Default configuration restored.'), 'ok');
    } catch (err) { toast(err.message, 'error'); }
  });

  setupSortableTable('messagesTable', 'messages', renderMessages);
  setupSortableTable('stationsTable', 'stations', renderStations);
  setupSharedFilterMenus();
  setupExternalLinksForEmbeddedWindow();
  tabSetup();

  async function boot() {
    document.addEventListener('pointerdown', () => {
      try {
        const AudioContextClass = window.AudioContext || window.webkitAudioContext;
        if (AudioContextClass && !state.activityAudioContext) state.activityAudioContext = new AudioContextClass();
        state.activityAudioContext?.resume?.().catch(() => {});
      } catch (_) {}
    }, { once:true });
    // v2.0.7: o servidor já manda no HTML o idioma em uso (o do SO, ou o escolhido).
    // Traduz a tela antes de carregar a configuração, para não abrir em português no exterior.
    try {
      state.language = normalizeLanguage(document.documentElement.dataset.appLanguage || 'en');
      document.documentElement.lang = (LANGUAGE_META[state.language] || LANGUAGE_META.en).htmlLang;
      if (state.language !== 'pt-BR') translateDom(document.body);
      document.dispatchEvent(new CustomEvent('pt2vhf-language-changed', { detail: { language: state.language } }));
      syncQuickLanguageButtons();
    } catch (err) { console.warn('Idioma inicial:', err); }
    const startup = await Promise.allSettled([initMap(), loadStations(), loadLog(false), loadConfig(), refreshStatus()]);
    const failed = startup.filter(item => item.status === 'rejected');
    if (failed.length) console.warn('Falhas parciais na inicialização:', failed);
    focusInitialConfigurationIfNeeded();
    updateMyMessagesButton();
    updateUnreadMessagesButton();
    updateTrafficAnimationUi();
    await Promise.allSettled([loadFavorites(), loadMessages(), checkIncomingPersonalMessages(), pollTrafficEvents()]);
    if (state.currentConfig?.check_updates_on_start) await refreshVersionStatus(false);
    else updateUpdateSettingsUi();
    state.updateSchedulerReady = true;
    rescheduleUpdateChecks();
    updateUpdateSettingsUi();
    await showWhatsNewAfterUpdate();
    loadTrafficOverview().catch(err => console.warn('Replay overview:', err));

    // Não bloqueia a inicialização da interface aguardando permissão/localização.
    setTimeout(() => { initializeAutomaticLocation().catch(err => console.warn(err)); }, 1200);

    const schedulePolling = (task, intervalMs) => {
      const run = async () => {
        try {
          await task();
        } catch (err) {
          console.warn('Polling:', err);
        } finally {
          setTimeout(run, intervalMs);
        }
      };
      setTimeout(run, intervalMs);
    };

    // Cada rotina agenda a próxima execução apenas depois que a anterior termina.
    // Isso impede acúmulo de requests quando SQLite/backend ficam momentaneamente lentos.
    schedulePolling(refreshStatus, 3000);
    schedulePolling(refreshSystemMetrics, 2000);
    schedulePolling(async () => {
      if (state.activeTab === 'map') await loadMapData();
    }, 15000);
    schedulePolling(async () => {
      if (state.activeTab === 'map') await pollTrafficEvents();
    }, 3000);
    schedulePolling(async () => {
      if (state.activeTab === 'messages') await loadMessages();
    }, 5000);
    schedulePolling(async () => {
      if (state.activeTab === 'messages') await loadScheduledMessages();
    }, 15000);
    schedulePolling(checkIncomingPersonalMessages, 5000);
    schedulePolling(async () => {
      if (state.activeTab === 'stations') await loadStations();
    }, 10000);
    schedulePolling(refreshStationPopupRelativeTimes, 30000);
    schedulePolling(async () => {
      if (state.activeTab === 'log') await loadLog(false);
    }, 3000);
  }

  boot();
  // v1.8.18: API mínima para recursos externos da própria interface localizarem uma estação
  // sem expor o restante do estado interno do mapa.
  window.pt2vhfFocusStation = function(callsign, zoom = 12) {
    try {
      const call = normalizedCall(callsign);
      const marker = state.markers?.get(call);
      if (!marker || !state.map) return false;
      const latlng = marker.getLatLng();
      state.map.setView(latlng, Math.max(Number(state.map.getZoom() || 0), Number(zoom || 12)));
      try { marker.openPopup(); } catch (_) {}
      return true;
    } catch (_) {
      return false;
    }
  };

})();

