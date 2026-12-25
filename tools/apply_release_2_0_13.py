"""Valida invariantes mínimas antes de empacotar a release v2.0.13."""
import base64
import hashlib
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def read(path: str) -> str:
    return (ROOT / path).read_text(encoding="utf-8")


assert read("VERSION").strip() == "2.0.13"
assert '__version__ = "2.0.13"' in read("pt2vhf_aprs/__init__.py")
assert "filevers=(2, 0, 13, 0)" in read("windows/version_info.txt")
assert "prodvers=(2, 0, 13, 0)" in read("windows/version_info.txt")
assert "## 2.0.13 - 2026-12-25" in read("CHANGELOG.md")
assert "## 2.0.12 - 2026-12-25" in read("CHANGELOG.md")
assert '__build_date__ = "2026-12-25"' in read("pt2vhf_aprs/__init__.py"), "data da versão deve ser a do CHANGELOG"
assert 'class="app-build-date"' in read("pt2vhf_aprs/templates/index.html")
assert '"2.0.13": {' in read("pt2vhf_aprs/version_notes.py")
assert '"2.0.12": {' in read("pt2vhf_aprs/version_notes.py")
for workflow in (".github/workflows/build-production-current.yml",
                 ".github/workflows/build-full-current.yml"):
    assert "apply_release_2_0_13.py" in read(workflow)
    assert "apply_release_2_0_12.py" not in read(workflow)
    assert "apply_release_2_0_11.py" not in read(workflow)
    assert "apply_release_2_0_10.py" not in read(workflow)
    assert "apply_release_2_0_9.py" not in read(workflow)
    assert "apply_release_2_0_8.py" not in read(workflow)
    assert "apply_release_2_0_7.py" not in read(workflow)
    assert "apply_release_2_0_6.py" not in read(workflow)
    assert "apply_release_2_0_5.py" not in read(workflow)
    assert "apply_release_2_0_4.py" not in read(workflow)
    assert "apply_release_2_0_3.py" not in read(workflow)
    assert "apply_release_2_0_2.py" not in read(workflow)
    assert "apply_release_2_0_1.py" not in read(workflow)
    assert "apply_release_2_0_0.py" not in read(workflow)
    assert "apply_release_1_15_9.py" not in read(workflow)
    assert "apply_release_1_15_2.py" not in read(workflow)

html = read("pt2vhf_aprs/templates/index.html")
database = read("pt2vhf_aprs/database.py")
tnc = read("pt2vhf_aprs/tnc_service.py")
updater = read("pt2vhf_aprs/updater.py")
js = read("pt2vhf_aprs/static/js/app.js")

# Mapa offline com SRI íntegro (inclusive após checkout no Windows).
assert "unpkg.com" not in html
leaflet = (ROOT / "pt2vhf_aprs/static/vendor/leaflet/leaflet.js").read_bytes()
digest = base64.b64encode(hashlib.sha256(leaflet).digest()).decode()
assert f'integrity="sha256-{digest}"' in html, "leaflet.js alterado (CRLF?)"
assert "pt2vhf_aprs/static/vendor/** -text" in read(".gitattributes")

# Topologia ligada explicitamente; sem monkey-patch.
assert "init_db = _spacetime_topology._init_db" in database
assert "db.init_db = _init_db" not in read("pt2vhf_aprs/spacetime_topology.py")

# #118, #121, #103, #86
assert "def open_serial_port(" in tnc and '"serial_rts": "default"' in tnc
assert 'id="tncSerialRts"' in html and 'id="tncSerialLinesText"' in html
assert "_quarantine_malformed_positions_v11448(conn)" in database
assert "def restore_quarantined_positions(" in database
# #103 -> v2.0.12: o helper CMD saiu; o OTA do Windows é o apply-update.ps1 (ver bloco v2.0.12 no fim).
assert "_write_windows_cmd_helper" not in updater
assert '"ready version={} pid={}' in read("windows_app.py")  # o helper CMD da 2.0.11 espera este sinal
assert "showLastUpdateResult()" in js
assert "data-rf-records-metric" in js

# Mudanças da v1.14.47 continuam presentes.
assert 'id="webAccessLabel"' not in html
assert ".brand h1 .app-version" in read("pt2vhf_aprs/static/css/app.css")
topology = read("pt2vhf_aprs/topology_map.py")
assert "repeater_targets = set(mobile_repeaters)" in topology
assert "mobile_repeater_callsigns" not in topology
assert "count: state.mapLayerCounts.rf" in js
assert "function countTopologyLayers(" in js
assert "/api/diagnostics/client-event" in read("pt2vhf_aprs/web.py")
assert "reportMapRender" in js
assert "MOBILE_SPEED_KMH" in topology
assert "latest_by_pair" in topology
assert "def list_rf_activity_points(" in topology
assert "Cobertura RF (mapa de calor)" in js
assert "HEAT_RADIUS_METERS" in read("pt2vhf_aprs/static/js/v142.js")
assert "maybePromptUpdate(data);" in js
assert '"rf_coverage": 0' in read("pt2vhf_aprs/retention.py")
assert "rf_coverage.list_points(hours)" in read("pt2vhf_aprs/web.py")
assert "of $('#retentionPolicyGrid" not in js
assert "const HEAT_RADIUS_METERS = 2500;" in read("pt2vhf_aprs/static/js/v142.js")
# v1.14.54: teste de recepção do TNC e Verificar banco.
assert "def listen_test(" in read("pt2vhf_aprs/tnc_listen.py")
assert "def rx_monitor(" in tnc and 'self._log_rx("bytes", chunk)' in tnc
assert 'id="tncListenTest"' in html and 'id="tncRxMonitorLive"' in html
assert "bindListenTest();" in read("pt2vhf_aprs/static/js/tnc.js")
assert "def run_check(" in read("pt2vhf_aprs/db_check.py") and "def repair(" in read("pt2vhf_aprs/db_check.py")
assert 'id="checkDatabaseButton"' in html and "/api/database/check" in js
web = read("pt2vhf_aprs/web.py")
assert '"/api/tnc/listen-test"' in web and '"/api/database/repair"' in web
for workflow in (".github/workflows/build-production-current.yml",
                 ".github/workflows/build-full-current.yml"):
    text = read(workflow)
    manual = text[text.index("  manual-pdf:"):]
    assert manual[:400].count("runs-on: ubuntu-24.04") == 1
# v1.14.62: planejamento no mapa (enlace entre 2 pontos e melhor ponto).
planning = read("pt2vhf_aprs/planning.py")
assert "APRS_FREQ_MHZ = 145.570" in planning
assert "def link_analysis(" in planning and "def best_points(" in planning and "class TerrainTiles" in planning
assert "def survey_pdf(" in read("pt2vhf_aprs/planning_pdf.py")
assert "register_planning_routes(app)" in web
assert "js/planning.js" in html and "css/planning.css" in html
assert "reportlab" in read("requirements.txt")
# v2.0.3: sem builds Raspberry Pi (Linux ARM64) e Mac Intel na release de produção.
production = read(".github/workflows/build-production-current.yml")
assert "  linux-arm64:" not in production and "ubuntu-24.04-arm" not in production
assert "macos-15-intel" not in production and "macos-15-intel" not in read(".github/workflows/build-full-current.yml")
for shell in ("windows_app.py", "linux_app.py", "macos_app.py"):
    assert "def save_binary_file(" in read(shell)
assert "def _map_link_checks(" in read("pt2vhf_aprs/db_check.py")
assert "MOBILE_MIN_TRACK_SPAN_KM" in read("pt2vhf_aprs/topology_map.py")
assert "weather_report" in database
spacetime = read("pt2vhf_aprs/spacetime_topology.py")
assert "def _backfill_fixed_station_geometry(" in spacetime and "_still_at(conn, call, before)" in spacetime
assert "_backfill_fixed_station_geometry(conn)" in spacetime[spacetime.index("def _init_db"):]
assert "PERMANENT_DEFAULTS_MIGRATION" in read("pt2vhf_aprs/retention.py")
assert '"packets_days": 0,' in read("pt2vhf_aprs/v111_features.py")
assert '"retention_days": 0,' in tnc
assert "def maybe_announce(" in read("pt2vhf_aprs/version_announce.py")
assert "version_announce.start_worker(service)" in read("pt2vhf_aprs/web.py")
assert 'id="whatsNewSkipAnnounce"' not in html and "installVersionAnnounce();" in read("pt2vhf_aprs/static/js/v111.js")
assert "_compiled_tocall_pattern" in database
assert "saved_results.load(\"topology_stats\"" in read("pt2vhf_aprs/web.py")
assert "refreshTopologyAnalysis({ force: true })" in js
assert "sync_readme_release_downloads.py" not in read(".github/workflows/build-production-current.yml")
assert 'id="officialSiteNotice"' in html and "function showOfficialSiteNotice()" in js
# v1.15.0: menu Ferramentas, análise de cobertura, PDFs com mapa base, TNC / RF em Configuração.
planning_js = read("pt2vhf_aprs/static/js/planning.js")
coverage = read("pt2vhf_aprs/coverage.py")
routes = read("pt2vhf_aprs/planning_routes.py")
assert 'id="toolsMenuButton"' in html and 'id="toolsMenu"' in html
for tool_id in ("toolCoverage", "toolLink", "toolSurvey", "toolPdf", "toolDiagnostics"):
    assert f'id="{tool_id}"' in html
assert html.index('data-tab="automations"') < html.index('id="toolsMenuButton"') < html.index('data-tab="config"')
assert html.index('id="toolsMenu"') < html.index('id="elevationToggle"') < html.index('id="mapContextBar"')
assert "planningSection" not in planning_js and "function openCoverage(" in planning_js
assert "$$('.tab[data-tab]')" in js
assert "DEFAULT_POWER_W = 50.0" in coverage and "DEFAULT_KM = 50.0" in coverage and "MAX_KM = 100.0" in coverage
assert "tx_power_w: 50" in planning_js and "Voltar à cobertura" in planning_js
assert '"sensitivity_uv"' in coverage and '"sensitivity_s"' in coverage
for route in ("/api/planning/coverage", "/api/planning/highest", "/api/planning/best-coverage"):
    assert route in routes
assert "def _observed(" in routes and "_coverage_cache" in routes
assert "def render(" in read("pt2vhf_aprs/pdf_map.py") and "def coverage_pdf(" in read("pt2vhf_aprs/planning_pdf.py")
assert "def despike(" in planning and "despike(flat, width)" in planning
assert '"elevation_color": "#e0ac3e"' in database and 'id="elevationColor"' in html
assert 'data-tab="tnc"' not in html and '<details id="tncConfigBlock"' in html and '<details id="tncMonitorsBlock"' in html
assert html.index('<section id="tab-config"') < html.index('id="tncConfigBlock"') < html.index('<section id="tab-about"')
# v1.15.1: sub-abas da Configuração, voz digital não é RF, cancelar processamento.
assert "js/config_tabs.js" in html and "window.pt2vhfConfigTabs" in read("pt2vhf_aprs/static/js/config_tabs.js")
for key in ("station", "aprsis", "map", "app", "database", "backup"):
    assert f'data-config-tab="{key}"' in html
assert "pt2vhfConfigTabs.show('tnc')" in read("pt2vhf_aprs/static/js/tnc.js")
assert "def digital_voice_origin(" in database and "and not digital" in database
assert "def purge_digital_voice_once(" in read("pt2vhf_aprs/rf_coverage.py")
assert "rf_coverage.purge_digital_voice_once(conn)" in read("pt2vhf_aprs/spacetime_topology.py")
assert "function cancelCurrentProcessing()" in js and 'id="globalProcessingElapsed"' in html
assert "external.addEventListener('abort'" in js
assert 'id="tncSave"' in html and "function tncVisible()" in read("pt2vhf_aprs/static/js/tnc.js")
# v1.15.2: anúncio no idioma, tiny.cc aposentado, enlaces mantidos ao limpar estações, botão Enviar Beacon.
announce = read("pt2vhf_aprs/version_announce.py")
assert 'DOWNLOAD_LINK = "www.PT2VHF.com"' in announce and "LANGUAGE_TEXTS = {" in announce
assert "LEGACY_DEFAULT_TEXT" in announce
assert "tiny.cc" not in js and "tiny.cc" not in html
clear = database[database.index("def clear_stations("):database.index("def _map_data_result(")]
assert "DELETE FROM topology_edges" not in clear and "DELETE FROM topology_events" not in clear
assert "elif not latest:" in topology
assert 'class="btn secondary header-beacon-button"' in html and ">Enviar Beacon</button>" in html
# v1.15.6: aviso de novidades só com Fechar; anúncio segue programado.
assert '<button id="whatsNewClose" type="button" class="btn primary">Fechar</button>' in html
assert "whatsNewSkipAnnounce" not in js and "closeLabels" in js
print("invariantes herdados da v1.15.6 OK")

# Validação de presença das três correções do backlog v1.15.6.
assert "def beacon_comment_with_site(" in read("pt2vhf_aprs/aprs_service.py")
assert "def queue_local_bulletin(" in read("pt2vhf_aprs/tnc_service.py")
assert "def send_bulletin_rf(" in read("pt2vhf_aprs/aprs_service.py")
assert "waiting_connection" in read("pt2vhf_aprs/version_announce.py")
assert "PT2VHF_FOLD(message)" in read("pt2vhf_aprs/database.py")
assert 'name="messageFilter"' not in read("pt2vhf_aprs/templates/index.html")  # ID preservado
print("v1.15.6 backlog validation OK")

coverage=read("pt2vhf_aprs/rf_coverage.py")
spacetime=read("pt2vhf_aprs/spacetime_topology.py")
assert "record_direct_position_conn(" in coverage
assert "DIRECT_BACKFILL_KEY" in coverage
assert "rf_coverage.backfill_direct_packets_once(conn)" in spacetime
assert "accepted_position" in spacetime
assert "test_pathless_rf_beacon_produces_coverage_without_topology_edge" in read("tests/test_v1155_direct_rf_coverage.py")
print("v1.15.6 RF coverage release invariants OK")

assert "js/i18n_dom.js" in html and "js/i18n/es.js" in html
assert "domTranslator.observe(document.body)" in js
assert "flag_uk.svg" in js and "flag_england.svg" not in js

# v1.15.7: relato KD4E (Raspberry Pi/Digirig), Não lidas e Salvar por sub-aba.
css = read("pt2vhf_aprs/static/css/app.css")
block = css[css.index("v1.14.17 - Configuração usa somente a rolagem principal da aba"):]
assert "overflow-y: auto" in block[:block.index("#tab-config #configForm.config-grid")]
assert ".tnc-config-block.as-subtab .tnc-save-card" in css
assert "def detect_soft_tnc(" in tnc and '"/api/tnc/detect-software"' in read("pt2vhf_aprs/web.py")
assert 'id="tncDetectSoftTnc"' in html and "grupo dialout" in tnc
assert '"/api/app/quit"' in read("pt2vhf_aprs/web.py") and 'id="headerQuitButton"' in html
assert 'logging.getLogger("pywebview").setLevel(logging.CRITICAL)' in read("linux_app.py")
assert "def https_handler(" in read("pt2vhf_aprs/release_check.py") and "certifi" in read("requirements.txt")
assert '"units": "metric"' in database and 'id="appUnits"' in html and "function fmtDistKm(" in js
assert 'missing.append("Altitude")' not in database
assert "function scrollMessagesToNewest()" in js
print("invariantes herdados da v1.15.7 OK")
# v1.15.8: mapa de calor sem corte e aviso de boas-vindas como no Sat Tool.
cov = read("pt2vhf_aprs/rf_coverage.py")
assert "def _coarsen(" in cov and "points = _coarsen(points" in cov and "def _weight(" in cov
assert "Feito por radioamadores, para radioamadores" in html and 'href="https://www.pt2vhf.com"' in html
assert "Feito por radioamadores, para radioamadores" in js and "ja: [" in js[js.index("const OFFICIAL_SITE_NOTICE"):]
print("invariantes herdados da v1.15.8 OK")
# v1.15.9: PU2MUS (cancelar reenvio/copiar), Kenwood TS-2000, Ajuda em inglês.
assert "def cancel_message_retries(" in database and '"/api/messages/<int:row_id>/cancel"' in read("pt2vhf_aprs/web.py")
assert "automatic=True" in read("pt2vhf_aprs/aprs_service.py")
assert "function openMessageMenu(" in js and "function messageInteractionActive()" in js and "function messageAttemptsHtml(" in js
assert '"kenwood_ts2000"' in tnc and "def kenwood_tnc_kiss(" in tnc and '"/api/tnc/kenwood-kiss"' in read("pt2vhf_aprs/web.py")
assert 'id="tncKenwoodKissOn"' in html and "js/help_i18n.js" in html and html.count("data-help-i18n=") >= 60
print("invariantes herdados da v1.15.9 OK")
# v2.0.0: banco corrompido, SSIDs, splash PT2VHF, registro por indicativo e backlog de novembro.
assert "def _recover_corrupt_database(" in database and "def recovery_notice_text(" in database
assert "js/ssid_help.js" in html
assert 'id="officialSiteNoticeBanner"' in html and (ROOT / "pt2vhf_aprs/static/img/welcome-banner.jpg").is_file()
assert "def station_callsign(" in read("pt2vhf_aprs/release_check.py") and 'name="share_callsign_on_update"' in html
assert "def strip_message_accents(" in read("pt2vhf_aprs/aprs_service.py") and 'name="strip_message_accents"' in html
assert "def installer_check(" in read("pt2vhf_aprs/db_check.py") and '"--check-db"' in read("windows_app.py")
for iss in ("windows/installer.iss", "windows/installer_arm64.iss"):
    assert 'Parameters: "--check-db"' in read(iss), iss
assert "function linkifyStationInfo(" in js and "function stationExtraDetailsHtml(" in js
assert "def _notify_own_digipeat(" in tnc and 'name="sound_on_own_digipeat"' in html
print("invariantes herdados da v2.0.0 OK")
# v2.0.1: indicativo sem SSID na consulta de versão e PT2VHF não é mais tratado como exemplo.
rc = read("pt2vhf_aprs/release_check.py")
assert "SSID_RE" in rc and "EXAMPLE_CALLSIGNS" not in rc
print("invariantes herdados da v2.0.1 OK")
# v2.0.2: largura dos campos da Configuração, Grid Locator sempre visível, artefatos com versão e build só Windows.
assert "js/field_widths.js" in html and (ROOT / "pt2vhf_aprs/static/js/field_widths.js").is_file()
assert 'id="coordinateGridFields" class="field full"' in html
assert "event.key !== 'Enter'" in js and "$('#coordinateGridFields')?.classList.remove('hidden')" in js
for workflow in (".github/workflows/build-production-current.yml",
                 ".github/workflows/build-full-current.yml"):
    text = read(workflow)
    assert "name: PT2VHF-APRS-Client-Windows-x64-v${{ env.APP_VERSION }}" in text
    assert text.count("[windows-only]") >= 3
    publish = text[text.index("  publish-release:"):]
    assert "!cancelled()" in publish[:400]
print("v2.0.2 release validation OK")

# v2.0.3: indicativo real, tela 1366x768, popup do mapa, Auto-Resposta no cabeçalho, splash (#179).
assert "callsign_rules.is_valid_amateur_callsign" in database
assert "function isValidAmateurCallsign" in js
assert "function installPopupViewRestore(map)" in js and "function stationPopupMaxHeight()" in js
assert 'id="autoReplyHeaderStatus"' in html and "js/header_status.js" in html
for shell in ("windows_app.py", "linux_app.py", "macos_app.py"):
    assert "window_size.create_window_kwargs(webview)" in read(shell)
print("v2.0.3 release validation OK")

# v2.0.4: Linux x86_64 em ubuntu-22.04 (sem AVX2 obrigatório) e estação registrada ao salvar o indicativo.
for workflow in (".github/workflows/build-production-current.yml",
                 ".github/workflows/build-full-current.yml"):
    text = read(workflow)
    linux = text[text.index("  linux-x64:"):text.index("  linux-smoke:")]
    assert "runs-on: ubuntu-22.04" in linux and "runs-on: ubuntu-latest" not in linux, workflow
assert "x86-64-v[2-4]|native" in read("linux/build_linux.sh")
assert "def register_station_now(" in read("pt2vhf_aprs/web.py")
assert "<strong>HA7VDI</strong>" in html
print("v2.0.4 release validation OK")

# v2.0.5: traduções revisadas e idioma do sistema operacional como padrão.
assert "js/i18n/de-DE.js" in html and "js/help_i18n_v205.js" in html
assert "englishFallback(pt)" in js and "function uiFmt(" in js
assert "def system_language(" in read("pt2vhf_aprs/os_language.py")
assert '"language_user_set": 0' in database
assert '"i18n": {' in read("pt2vhf_aprs/version_notes.py")
print("v2.0.5 i18n invariants OK")

# v2.0.6: tailandês (th-TH) em todas as telas, Ajuda, detecção pelo SO e fonte embutida.
assert "js/i18n/th-TH.js" in html and "js/help_i18n_th.js" in html and 'data-language="th-TH"' in html
assert "'th-TH'" in js and "flag_thailand.svg" in js
assert '"th": "th-TH"' in read("pt2vhf_aprs/os_language.py") and '"th-TH"}' in database
assert (ROOT / "pt2vhf_aprs/static/fonts/NotoSansThai-Regular.ttf").is_file()
assert '"PT2VHF Thai"' in read("pt2vhf_aprs/static/css/app.css")
assert '"th-TH": {"title"' in read("pt2vhf_aprs/version_notes.py")
assert 'id="headerCheckUpdateButton"' in html and "function checkUpdatesNow(" in js
assert "aprs_parse.parse(line)" in read("pt2vhf_aprs/aprs_service.py") and "def _parse_item(" in read("pt2vhf_aprs/aprs_parse.py")
print("v2.0.6 Thai/LoRa/update-button invariants OK")

# v2.0.7: assistente inicial, avisos, backup, GPS, perfis de TNC (#186) e idioma padrão no exterior.
assert (ROOT / "pt2vhf_aprs/static/js/onboarding.js").is_file()
assert "LCIDToLocaleName" in read("pt2vhf_aprs/os_language.py")
assert 'data-app-language="{{ app_language' in html
assert "SUPPORTED_LANGUAGES.includes(normalized) ? normalized : 'en'" in js
assert 'native_text.text("confirm_exit")' in read("windows_app.py")
for iss in ("windows/installer.iss", "windows/installer_arm64.iss"):
    text = (ROOT / iss).read_text(encoding="utf-8-sig")
    langs = text[text.index("[Languages]"):text.index("[CustomMessages]")]
    first = [line for line in langs.splitlines() if line.startswith("Name:")][0]
    assert first.startswith('Name: "english"'), iss
print("v2.0.7 onboarding/language-default invariants OK")

# v2.0.8: HTTPS com o mesmo contexto TLS (sistema + certifi) em todas as conexões (#195) e encerramento seguro no macOS (#194).
tls = read("pt2vhf_aprs/tls.py")
assert "certifi" in tls
for spec in ("windows/PT2VHF_APRS_Client.spec", "windows/PT2VHF_APRS_Client_Portable.spec",
             "windows/PT2VHF_APRS_Client_Portable_ARM64.spec",
             "linux/PT2VHF_APRS_Client_Linux.spec", "macos/PT2VHF_APRS_Client_macOS.spec"):
    assert "certifi" in read(spec), spec
macos = read("macos_app.py")
assert "shutdown_maintenance" in macos and "--version" in macos
print("v2.0.8 TLS/macOS invariants OK")

# v2.0.9: splash e OTA com instalação automática iguais aos do PT2VHF SDR Tool (#197).
assert "auto_install_updates" in database and "/api/update/progress" in read("pt2vhf_aprs/web.py")
assert 'name="auto_install_updates"' in html
print("v2.0.9 splash/OTA invariants OK")
# v2.0.10: tela Apoie o projeto.
assert "support_local" in html
print("v2.0.10 support invariants OK")

# v2.0.11: estações próprias no filtro do APRS-IS, Anytone AT-D890UV, Limpar na retenção e fim do Windows 7.
aprs = read("pt2vhf_aprs/aprs_service.py")
assert "def login_filter(" in aprs and "login_filter(cfg)" in aprs
assert '"anytone_d890"' in tnc and 'value="anytone_d890"' in html
assert "PT2VHF_WIN7_LEGACY" not in read("windows_app.py") and "windows-legacy" not in updater
print("v2.0.11 release validation OK")

# v2.0.12: OTA do Windows igual ao do PT2VHF SAT Tool v1.10.2.
helper = read("scripts/apply-update.ps1")
assert "PT2VHF_APRS_Client_Updater" in helper and "if ([int]$c.ProcessId -eq $PID) { continue }" in helper
assert "'/OTA'" in helper and "DETACHED" not in helper
for iss in ("windows/installer.iss", "windows/installer_arm64.iss"):
    text = (ROOT / iss).read_text(encoding="utf-8-sig")
    assert "AppMutex=PT2VHF_APRS_Client_Running" in text and "function InitializeSetup(): Boolean;" in text, iss
    assert "Check: IsOta" in text, iss
for spec in ("windows/PT2VHF_APRS_Client.spec", "windows/PT2VHF_APRS_Client_Portable.spec",
             "windows/PT2VHF_APRS_Client_Portable_ARM64.spec"):
    assert "apply-update.ps1" in read(spec), spec
assert "def launch_windows_update(" in updater and "def selftest_ota(" in updater
assert "_create_app_mutex()" in read("windows_app.py")
full = read(".github/workflows/build-full-current.yml")
for step in ("Simular o OTA", "OTA com o programa real instalado",
             "OTA com outra cópia aberta e dois atualizadores ao mesmo tempo",
             "Atualizador antigo (2.0.11) instala o Setup novo"):
    assert step in full, step
assert "  publish-site:" in read(".github/workflows/build-production-current.yml")
assert read("publish/site-notes.txt").strip()
print("v2.0.12 release validation OK")

# v2.0.13: modem de áudio integrado (Dire Wolf embutido no macOS; instalado no Windows/Linux), canal L/R e Bluetooth no macOS.
modem = read("pt2vhf_aprs/embedded_modem.py")
assert 'AUDIO_CHANNELS = ("left", "right", "both", "both_tx_right")' in modem
assert "def parse_windows_device_list(" in modem and "def parse_alsa_list(" in modem
assert "bash macos/build_direwolf.sh" in read("macos/build_macos.sh")
assert "NSMicrophoneUsageDescription" in read("macos/PT2VHF_APRS_Client_macOS.spec")
assert '<option value="modem">' in html and "{% if ble_available %}" in read("pt2vhf_aprs/templates/index.html")
assert "bleak" in read("requirements-macos.txt")
assert "## Pendentes\n\n(nenhum)" in read("BACKLOG.md")
assert "uses: ./.github/workflows/publish-site.yml" in read(".github/workflows/build-production-current.yml")
print("v2.0.13 release validation OK")
