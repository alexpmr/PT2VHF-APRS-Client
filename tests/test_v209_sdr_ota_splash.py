"""30/11/2026 (pedido do Alex): splash e OTA iguais aos do PT2VHF SDR Tool v1.0.10."""
import hashlib
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
JS = (ROOT / "pt2vhf_aprs/static/js/app.js").read_text(encoding="utf-8")
HTML = (ROOT / "pt2vhf_aprs/templates/index.html").read_text(encoding="utf-8")
CSS = (ROOT / "pt2vhf_aprs/static/css/app.css").read_text(encoding="utf-8")


def test_splash_uses_the_sdr_tool_banner_and_card():
    banner = (ROOT / "pt2vhf_aprs/static/img/welcome-banner.jpg").read_bytes()
    # Mesmo arquivo de pt2vhf/assets/branding/welcome-banner.jpg do SDR Tool (e do Sat Tool).
    assert hashlib.md5(banner).hexdigest() == "89afcf326c6438acb09a4394f4a0bdaa"
    box = HTML[HTML.index('id="officialSiteNotice"'):HTML.index('id="onboardingModal"')]
    assert 'id="officialSiteNoticeProduct"' in box and "PT2VHF APRS Client v{{ app_version }}" in box
    actions = box[box.index("official-site-notice-actions"):]
    assert actions.index("officialSiteNoticeLink") < actions.index("officialSiteNoticeProduct") \
        < actions.index("officialSiteNoticeCountdown") < actions.index("officialSiteNoticeClose")
    assert "background:#0f1c2c;color:#eff6f9;border:1px solid #2c4a6b;border-radius:10px" in CSS
    assert ".official-site-product{color:#8fa9c4;font-size:11px;margin-right:auto" in CSS


def test_auto_install_option_defaults_on_and_is_saved(tmp_path, monkeypatch):
    from pt2vhf_aprs import database as db
    monkeypatch.setattr(db, "DB_PATH", tmp_path / "t.db")
    db.init_db()
    assert db.get_config()["auto_install_updates"] == 1
    db.save_config({"auto_install_updates": False})
    assert db.get_config()["auto_install_updates"] == 0
    db.save_config({"auto_install_updates": True})
    assert db.get_config()["auto_install_updates"] == 1
    assert '<input name="auto_install_updates" type="checkbox" checked>' in HTML


def test_automatic_check_installs_by_itself_when_idle():
    status = JS[JS.index("async function refreshVersionStatus"):JS.index("async function showLastUpdateResult")]
    assert "if (force) maybePromptUpdate(data);" in status and "else handleAvailableUpdate(data);" in status
    block = JS[JS.index("const AUTO_UPDATE_RETRY_FAIL_MS"):JS.index("function showUpdateModal")]
    assert "6 * 60 * 60 * 1000" in block and "AUTO_UPDATE_BUSY_RETRY_MS = 60 * 1000" in block
    assert "if (autoInstallEnabled() && data.asset_ready && data.install_supported) tryAutoInstallUpdate();" in block
    assert "else maybePromptUpdate(data);" in block
    assert "setTimeout(tryAutoInstallUpdate, AUTO_UPDATE_BUSY_RETRY_MS)" in block
    assert "void installLatestUpdate({ silent: true });" in block
    assert "state.configDirty" in block and "#officialSiteNotice" in block
    assert "'/api/update/progress'" in block
    install = JS[JS.index("async function installLatestUpdate"):JS.index("$('#versionStatus')?.addEventListener")]
    assert "if (!silent) $('#updateModal')?.classList.remove('hidden');" in install
    assert "pt2vhf.autoUpdateFailed." in install
    # O mesmo /api/update/install das 2.0.x continua sendo o único caminho de instalação.
    assert install.count("api('/api/update/install'") == 1


def test_download_progress_is_reported(tmp_path, monkeypatch):
    from pt2vhf_aprs import updater
    updater._set_progress(active=True, version="9.9.9", received=50, total=200)
    p = updater.download_progress()
    assert p["percent"] == 25 and p["active"] and p["version"] == "9.9.9"
    updater._set_progress(active=False, received=0, total=0)
    assert updater.download_progress()["percent"] == 0
