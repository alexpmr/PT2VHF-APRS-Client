"""v2.0.12 (pedido do Alex, 25/12/2026): OTA do Windows igual ao do PT2VHF SAT Tool v1.10.2.

Equivalentes aos testes do SAT Tool (test_updater, test_v160_ota, test_v181_ota_relaunch,
test_v191_ota_self_kill, test_v194_ota_pending, test_v1102_ota_multiple_copies).
"""
from __future__ import annotations

import json
import time
from pathlib import Path

import pytest

from pt2vhf_aprs import release_check, updater

ROOT = Path(__file__).resolve().parents[1]
HELPER = (ROOT / "scripts" / "apply-update.ps1").read_text(encoding="utf-8")
SHA = "a" * 64
URL = "https://www.pt2vhf.com/downloads/aprs-client/"


def read(path: str) -> str:
    return (ROOT / path).read_text(encoding="utf-8-sig")


def manifest(**over):
    data = {
        "schema": 1, "product": "aprs", "source": "https://www.pt2vhf.com", "status": "available",
        "version": "2.0.12", "notes": "n",
        "files": [
            {"name": "PT2VHF_APRS_Client_Setup_x64_v2.0.12.exe", "url": URL + "PT2VHF_APRS_Client_Setup_x64_v2.0.12.exe",
             "size": 1234, "sha256": SHA},
            {"name": "PT2VHF_APRS_Client_Portable_x64_v2.0.12.exe",
             "url": URL + "PT2VHF_APRS_Client_Portable_x64_v2.0.12.exe", "size": 999, "sha256": SHA},
        ],
    }
    data.update(over)
    return data


# --- manifesto -----------------------------------------------------------------------------

def test_valid_manifest_is_accepted():
    release = release_check.validate_release(manifest())
    assert release["tag_name"] == "v2.0.12"
    assert {a["name"] for a in release["assets"]} == {
        "PT2VHF_APRS_Client_Setup_x64_v2.0.12.exe", "PT2VHF_APRS_Client_Portable_x64_v2.0.12.exe"}
    assert all(a["digest"] == "sha256:" + SHA for a in release["assets"])


@pytest.mark.parametrize("over, code", [
    ({"schema": 2}, "invalid_response"),
    ({"product": "sat"}, "invalid_source"),
    ({"source": "https://evil.example"}, "invalid_source"),
    ({"status": "unpublished"}, "unpublished"),
    ({"version": "2.0"}, "invalid_version"),
    ({"status": "draft"}, "invalid_version"),
])
def test_invalid_manifest_is_refused(over, code):
    with pytest.raises(release_check.ReleaseLookupError) as info:
        release_check.validate_release(manifest(**over))
    assert info.value.code == code


@pytest.mark.parametrize("url", [
    "https://github.com/alexpmr/PT2VHF-APRS-Client/releases/download/v2.0.12/PT2VHF_APRS_Client_Setup_x64_v2.0.12.exe",
    "http://www.pt2vhf.com/downloads/aprs-client/PT2VHF_APRS_Client_Setup_x64_v2.0.12.exe",
    URL + "PT2VHF_APRS_Client_Setup_x64_v2.0.12.exe?x=1",
    URL + "PT2VHF_APRS_Client_Setup_x64_v2.0.12.exe#f",
    URL + "PT2VHF%5FAPRS_Client_Setup_x64_v2.0.12.exe",
    "https://pt2vhf.com/downloads/aprs-client/PT2VHF_APRS_Client_Setup_x64_v2.0.12.exe",
    "https://www.pt2vhf.com/downloads/sat-tool/PT2VHF_APRS_Client_Setup_x64_v2.0.12.exe",
])
def test_url_outside_the_site_is_refused(url):
    data = manifest()
    data["files"][0]["url"] = url
    with pytest.raises(release_check.ReleaseLookupError):
        release_check.validate_release(data)


@pytest.mark.parametrize("field, value", [("size", 0), ("size", "1234"), ("size", None),
                                          ("sha256", ""), ("sha256", "A" * 64), ("sha256", "a" * 63)])
def test_missing_size_or_sha_is_refused(field, value):
    data = manifest()
    data["files"][0][field] = value
    with pytest.raises(release_check.ReleaseLookupError):
        release_check.validate_release(data)


def test_version_comparison_is_numeric():
    assert updater._version_tuple("1.10.0") > updater._version_tuple("1.9.9")
    assert updater._version_tuple("2.0.12") > updater._version_tuple("2.0.11")
    from pt2vhf_aprs import web
    assert web.version_tuple("2.0.10") > web.version_tuple("2.0.9")
    assert not web.version_tuple("2.0.11") > web.version_tuple("2.0.11")


def test_package_is_chosen_by_exact_edition_name(monkeypatch):
    release = release_check.validate_release(manifest())
    monkeypatch.setattr(updater, "_machine", lambda: "x86_64")
    monkeypatch.setattr(updater, "current_update_mode", lambda: "windows-installer")
    assert updater.select_asset(release, "2.0.12")["name"] == "PT2VHF_APRS_Client_Setup_x64_v2.0.12.exe"
    monkeypatch.setattr(updater, "current_update_mode", lambda: "windows-portable")
    assert updater.select_asset(release, "2.0.12")["name"] == "PT2VHF_APRS_Client_Portable_x64_v2.0.12.exe"
    monkeypatch.setattr(updater, "_machine", lambda: "arm64")
    assert updater.select_asset(release, "2.0.12") is None   # ARM64 não está neste manifesto


def test_check_uses_updater_agent_timeout_and_no_redirect():
    assert release_check.HEADERS["User-Agent"] == "PT2VHF-APRS-Client-updater"
    assert updater.USER_AGENT == "PT2VHF-APRS-Client-updater"
    # o site (download.php) conta como OTA o agente que começa com PT2VHF-APRS-Client
    assert updater.USER_AGENT.startswith("PT2VHF-APRS-Client")
    assert release_check.CHECK_TIMEOUT == 20.0
    source = read("pt2vhf_aprs/release_check.py")
    assert "NoRedirect()" in source and "2_000_001" in source


def test_dev_build_never_installs(monkeypatch):
    monkeypatch.delenv("PT2VHF_ALLOW_SOURCE_UPDATE", raising=False)
    monkeypatch.setattr(updater, "_is_frozen", lambda: False)
    for mode in ("windows-installer", "windows-portable", "linux-appimage", "macos-dmg"):
        assert updater.install_supported(mode) is False


# --- download ------------------------------------------------------------------------------

class _FakeResponse:
    def __init__(self, url, body, length):
        self._url, self._body, self.headers = url, body, {"Content-Length": str(length)}

    def geturl(self):
        return self._url

    def read(self, n):
        chunk, self._body = self._body[:n], self._body[n:]
        return chunk

    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False


def _download(monkeypatch, tmp_path, body, size, sha, length=None):
    url = URL + "PT2VHF_APRS_Client_Setup_x64_v2.0.12.exe"
    monkeypatch.setattr(updater, "UPDATE_DIR", tmp_path)
    monkeypatch.setattr(updater, "PENDING_FILE", tmp_path / "pending_update.json")

    class Opener:
        def open(self, req, timeout=0):
            assert req.get_header("User-agent") == "PT2VHF-APRS-Client-updater"
            return _FakeResponse(url, body, size if length is None else length)

    monkeypatch.setattr(updater.urllib.request, "build_opener", lambda *a: Opener())
    return updater.download_asset("2.0.12", {"name": "PT2VHF_APRS_Client_Setup_x64_v2.0.12.exe", "url": url,
                                             "size": size, "digest": "sha256:" + sha})


def test_download_checks_size_and_sha(monkeypatch, tmp_path):
    import hashlib
    body = b"MZ" + b"x" * 5000
    ok = _download(monkeypatch, tmp_path, body, len(body), hashlib.sha256(body).hexdigest())
    assert Path(ok["path"]).read_bytes() == body
    with pytest.raises(ValueError, match="SHA-256"):
        _download(monkeypatch, tmp_path, body, len(body), "b" * 64)
    with pytest.raises(ValueError, match="manifesto"):
        _download(monkeypatch, tmp_path, body, len(body), hashlib.sha256(body).hexdigest(), length=10)
    leftovers = [p.name for p in tmp_path.rglob("*.download")]
    assert leftovers == []


# --- atualizador externo -------------------------------------------------------------------

def test_updater_command_line():
    args = updater.update_script_args(Path("C:/t/apply-update.ps1"), pid=42, package=Path("C:/t/Setup.exe"),
                                      destination=Path("C:/Program Files/PT2VHF APRS Client"),
                                      exe=Path("C:/Program Files/PT2VHF APRS Client/PT2VHF_APRS_Client.exe"),
                                      portable=False, version="2.0.12")
    assert args[0].lower().endswith("powershell.exe")
    assert args[1:7] == ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File",
                         str(Path("C:/t/apply-update.ps1"))]
    assert args[args.index("-WaitPid") + 1] == "42" and args[args.index("-Mode") + 1] == "Setup"
    assert args[args.index("-Version") + 1] == "2.0.12"
    portable = updater.update_script_args(Path("h.ps1"), pid=1, package=Path("p.exe"), destination=Path("d"),
                                          exe=Path("d/x.exe"), portable=True)
    assert portable[portable.index("-Mode") + 1] == "Portable"


def test_helper_creation_flags_hidden_console_without_detached():
    flags = updater.helper_creation_flags(True)
    assert flags & 0x08000000 and flags & 0x00000200 and flags & 0x01000000
    assert not flags & 0x00000008  # DETACHED_PROCESS
    assert not updater.helper_creation_flags(False) & 0x01000000


def test_start_update_helper_redirects_output_and_retries_without_breakaway(tmp_path):
    calls = []

    class Proc:
        pid = 777

    def popen(args, creationflags=0, **kw):
        calls.append(creationflags)
        assert kw["stdin"] is updater.subprocess.DEVNULL and kw["stdout"].name.endswith(updater.WIN_HELPER_OUTPUT)
        if len(calls) == 1:
            raise OSError("job")
        return Proc()

    assert updater.start_update_helper(["x"], tmp_path, temp_dir=tmp_path, popen=popen) == 777
    assert calls[0] & 0x01000000 and not calls[1] & 0x01000000


def test_pending_and_result(tmp_path):
    assert updater.read_update_result(tmp_path) is None
    (tmp_path / updater.WIN_RESULT_NAME).write_text("ok\n2.0.12\nAtualizado para a versao 2.0.12.\n", encoding="utf-8-sig")
    updater.mark_update_pending("2.0.12", tmp_path)
    assert updater.recent_update_pending(tmp_path)
    report = updater.last_update_report("2.0.12", tmp_path)
    assert report["status"] == "ok" and report["version"] == "2.0.12"
    assert not (tmp_path / updater.WIN_RESULT_NAME).exists() and not (tmp_path / updater.WIN_PENDING_NAME).exists()
    assert updater.last_update_report("2.0.12", tmp_path) is None   # só uma vez

    (tmp_path / updater.WIN_RESULT_NAME).write_text("erro\n2.0.12\nInstalador terminou com codigo 5\n", encoding="utf-8")
    report = updater.last_update_report("2.0.11", tmp_path)
    assert report["status"] == "error" and "codigo 5" in report["detail"]
    assert report["page"] == "https://www.pt2vhf.com/aprs"


def test_pending_without_result_shows_last_log_lines(tmp_path):
    (tmp_path / updater.WIN_HELPER_LOG).write_text("\n".join(f"linha {i}" for i in range(20)), encoding="utf-8")
    updater.mark_update_pending("2.0.12", tmp_path)
    report = updater.last_update_report("2.0.11", tmp_path)
    assert report["status"] == "incomplete" and report["log"] == [f"linha {i}" for i in range(12, 20)]
    # mesma versão aberta, ou pendência com mais de 2 dias: nada a mostrar
    updater.mark_update_pending("2.0.12", tmp_path)
    assert updater.last_update_report("2.0.12", tmp_path) is None
    (tmp_path / updater.WIN_PENDING_NAME).write_text(json.dumps({"version": "2.0.12", "at": time.time() - 3 * 86400}))
    assert updater.last_update_report("2.0.11", tmp_path) is None


def test_portable_renames_itself_to_the_new_version(tmp_path):
    exe = tmp_path / "PT2VHF_APRS_Client_Portable_x64_v2.0.11.exe"
    exe.write_bytes(b"MZ")
    new = updater.rename_portable_to_version("2.0.12", exe)
    assert new == tmp_path / "PT2VHF_APRS_Client_Portable_x64_v2.0.12.exe" and new.exists()
    assert updater.rename_portable_to_version("2.0.12", new) is None
    other = tmp_path / "PT2VHF_APRS_Client.exe"
    other.write_bytes(b"MZ")
    assert updater.rename_portable_to_version("2.0.12", other) is None
    assert updater._portable_backup_path(new).name == new.name + ".previous"


def test_selftest_ota_pops_environment(monkeypatch, tmp_path):
    seen = {}
    monkeypatch.setenv("PT2VHF_SELFTEST_OTA", str(tmp_path / "Setup.exe"))
    monkeypatch.setenv("PT2VHF_SELFTEST_OTA_VERSION", "2.0.12")
    monkeypatch.setenv("PT2VHF_SELFTEST_OTA_DELAY_MS", "100")
    monkeypatch.setattr(updater, "launch_windows_update",
                        lambda package, version: seen.update(package=package, version=version,
                                                             env=dict(updater.os.environ)))
    monkeypatch.setattr(updater, "_request_exit_after", lambda delay=0: seen.update(exit=delay))
    assert updater.selftest_ota() is True
    assert seen["version"] == "2.0.12" and "exit" in seen
    assert not any(k.startswith("PT2VHF_SELFTEST_OTA") for k in seen["env"])
    assert updater.selftest_ota() is False


def test_operation_busy_hook():
    updater.register_busy_check(lambda: "TNC transmitindo")
    try:
        assert updater.operation_busy() == "TNC transmitindo"
        updater.register_busy_check(lambda: 1 / 0)
        assert updater.operation_busy() == ""
    finally:
        updater.register_busy_check(None)
    assert updater.operation_busy() == ""


# --- arquivos do OTA -----------------------------------------------------------------------

def test_apply_update_script_follows_the_sat_tool_pattern():
    assert "New-Object System.Threading.Mutex($false, 'PT2VHF_APRS_Client_Updater')" in HELPER
    assert "outro atualizador ja esta rodando" in HELPER and "exit 0" in HELPER
    # espera a árvore do app sem incluir a si mesmo (v1.9.1 do SAT Tool)
    assert "if ([int]$c.ProcessId -eq $PID) { continue }" in HELPER
    assert "Wait-Exit (@($WaitPid) + $children) 90" in HELPER and "105 s" in HELPER
    assert "'/SILENT', '/SUPPRESSMSGBOXES', '/NORESTART', '/SP-', '/CLOSEAPPLICATIONS'" in HELPER
    assert "'/OTA'" in HELPER and "PT2VHF-APRS-Client-setup.log" in HELPER
    start = HELPER[HELPER.index("$p = Start-Process -FilePath $Package"):]
    assert "-Wait" not in start.splitlines()[0]
    assert "$code -ne 1 -and $code -ne 5" in HELPER and "Get-InnoExitMeaning" in HELPER
    assert "$Executable + '.previous'" in HELPER and "$i -lt 10" in HELPER
    assert "PT2VHF-APRS-Client-update-result.txt" in HELPER and "PT2VHF-APRS-Client-update-helper.log" in HELPER
    assert "$i -lt 15 -and -not $running" in HELPER and "Sort-Object LastWriteTime -Descending" in HELPER
    assert "DETACHED" not in HELPER and "Sat-Tool" not in HELPER and "Sat_Tool" not in HELPER


@pytest.mark.parametrize("iss", ["windows/installer.iss", "windows/installer_arm64.iss"])
def test_installer_has_app_mutex_ota_and_initialize_setup(iss):
    text = read(iss)
    assert "AppMutex=PT2VHF_APRS_Client_Running" in text
    assert "function IsOta(): Boolean;" in text and "CompareText(ParamStr(I), '/OTA') = 0" in text
    assert 'Filename: "{app}\\{#MyAppExeName}"; Flags: nowait runasoriginaluser; Check: IsOta' in text
    init = text[text.index("function InitializeSetup(): Boolean;"):]
    assert "WaitAppClosed(15)" in init and "CloseOtherCopies(False)" in init and "WaitAppClosed(20)" in init
    assert "CloseOtherCopies(True)" in init
    assert "''PT2VHF_APRS_Client*''" in text and "notlike ''*Setup*''" in text
    assert "AppMutexName = 'PT2VHF_APRS_Client_Running';" in text


def test_app_creates_the_mutexes_and_single_instance():
    app = read("windows_app.py")
    assert "APP_MUTEX_NAME = updater.APP_MUTEX" in app and updater.APP_MUTEX == "PT2VHF_APRS_Client_Running"
    assert "_create_app_mutex()" in app and "def _instance_mutex_name()" in app
    assert "getpass.getuser()" in app and "Global\\\\PT2VHF_APRS_Client_SingleInstance" not in app
    assert "_already_running(wait_s=20.0 if updater.recent_update_pending() else 0.0)" in app
    assert "updater.rename_portable_to_version(__version__)" in app
    assert "_schedule_selftest_ota(selftest_delay)" in app


def test_updater_script_is_bundled_in_every_windows_package():
    for spec in ("windows/PT2VHF_APRS_Client.spec", "windows/PT2VHF_APRS_Client_Portable.spec",
                 "windows/PT2VHF_APRS_Client_Portable_ARM64.spec"):
        assert "(str(ROOT / 'scripts' / 'apply-update.ps1'), 'scripts')" in read(spec), spec
    assert updater.updater_script_path().name == "apply-update.ps1" and updater.updater_script_path().is_file()


def test_old_cmd_helper_is_gone():
    source = read("pt2vhf_aprs/updater.py")
    assert "_write_windows_cmd_helper" not in source and "getattr(subprocess, \"DETACHED_PROCESS\"" not in source
    assert "launch_windows_update(" in source


def test_interface_version_button_is_the_authorization():
    js = read("pt2vhf_aprs/static/js/app.js")
    click = js[js.index("async function headerVersionClick"):js.index("async function checkUpdatesNow")]
    assert "installLatestUpdate({ silent: true })" in click and "openLatestRelease()" in click
    assert "uiFmt('Nova versão {version} · instalar'" in js
    assert "ui('Atualização automática falhou · clique para tentar'" in js
    assert "setTimeout(() => { void showLastUpdateResult(); }, 2500);" in js
    assert "setTimeout(() => { void refreshVersionStatus(false); }, 12000);" in js
    assert "body: JSON.stringify({ auto: !!silent })" in js and "state.updateBackendBusy" in js
    html = read("pt2vhf_aprs/templates/index.html")
    assert 'id="updateResultModal"' in html
    assert "Atualizar automaticamente, sem perguntar (recomendado)" in html


def test_last_result_route_and_busy_install(tmp_path, monkeypatch):
    from pt2vhf_aprs import database as db, web
    monkeypatch.setattr(db, "DB_PATH", tmp_path / "t.db")
    app = web.create_app()
    client = app.test_client()
    monkeypatch.setattr(updater, "last_update_report", lambda v: {"status": "ok", "version": "2.0.12"})
    assert client.get("/api/update/last-result").get_json()["report"]["status"] == "ok"
    updater.register_busy_check(lambda: "TNC transmitindo")
    try:
        response = client.post("/api/update/install", json={"auto": True})
        assert response.status_code == 409 and response.get_json()["busy"] == "TNC transmitindo"
    finally:
        updater.register_busy_check(None)


def test_publish_script_and_workflow():
    script = read("scripts/publish_aprs_to_site.py")
    assert "Recusada regressão" in script and 'b"MZ"' in script and "SHA256" in script
    assert "os.replace(" in script and "counterKey" in script
    workflow = read(".github/workflows/build-production-current.yml")
    caller = workflow[workflow.index("  publish-site:"):]
    assert "uses: ./.github/workflows/publish-site.yml" in caller and "secrets: inherit" in caller
    job = read(".github/workflows/publish-site.yml")
    assert "workflow_dispatch:" in job and "workflow_call:" in job
    assert "SITE_DEPLOY_TOKEN" in job and "concurrency: pt2vhf-site-publish" in job
    assert "release(aprs): binários oficiais v" in job and "git pull --rebase origin main" in job
    full = read(".github/workflows/build-full-current.yml")
    for step in ("Simular o OTA", "OTA com o programa real instalado",
                 "OTA com outra cópia aberta e dois atualizadores ao mesmo tempo", "Remover a instalação de teste"):
        assert step in full, step


def test_build_date_next_to_version():
    """v2.0.12: data da versão entre parênteses, fonte menor, no cabeçalho e no Sobre."""
    import re
    from pt2vhf_aprs import __build_date__
    assert re.fullmatch(r"\d{4}-\d{2}-\d{2}", __build_date__)
    root = Path(__file__).resolve().parents[1]
    changelog = (root / "CHANGELOG.md").read_text(encoding="utf-8")
    from pt2vhf_aprs import __version__
    assert f"## {__version__} - {__build_date__}" in changelog
    html = (root / "pt2vhf_aprs/templates/index.html").read_text(encoding="utf-8")
    assert html.count('class="app-build-date" data-build-date="{{ app_build_date }}"') == 2
    css = (root / "pt2vhf_aprs/static/css/app.css").read_text(encoding="utf-8")
    assert ".app-build-date" in css and "font-size: 0.55em" in css


def _fake_release(root, version, salt=b""):
    import importlib.util
    spec = importlib.util.spec_from_file_location("pub", Path(__file__).resolve().parents[1] / "scripts/publish_aprs_to_site.py")
    pub = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(pub)
    import tempfile
    rel = Path(tempfile.mkdtemp(prefix=f"rel-{version}-", dir=root))
    for *_rest, name, _detail in pub.editions(version):
        magic = pub.MAGIC[Path(name).suffix]
        (rel / name).write_bytes(magic + salt + b"\0" * 1_100_000)
    return rel


def _publish(site, rel, version):
    import subprocess, sys
    script = Path(__file__).resolve().parents[1] / "scripts/publish_aprs_to_site.py"
    return subprocess.run([sys.executable, str(script), "--version", version, "--release-dir", str(rel),
                           "--site-dir", str(site), "--date", "2026-12-25", "--notes", "n"],
                          capture_output=True, text=True, check=True).stdout


def test_publish_rerun_same_version_changes_nothing_and_keeps_previous(tmp_path):
    """Repetir o job publish-site da mesma versão não faz commit nem apaga a versão anterior."""
    site = tmp_path / "site"
    site.mkdir()
    (site / "updates.json").write_text(json.dumps({"schema": 1, "products": {"aprs": {"version": "2.0.10"}}}), encoding="utf-8")
    _publish(site, _fake_release(tmp_path, "2.0.11"), "2.0.11")
    _publish(site, _fake_release(tmp_path, "2.0.12"), "2.0.12")
    folder = site / "downloads/aprs-client"
    before = {p.name: p.stat().st_mtime_ns for p in folder.iterdir()}
    manifest = (site / "updates.json").read_bytes()
    out = _publish(site, _fake_release(tmp_path, "2.0.12"), "2.0.12")
    assert "nada a fazer" in out
    assert {p.name: p.stat().st_mtime_ns for p in folder.iterdir()} == before
    assert (site / "updates.json").read_bytes() == manifest
    # Republicar a mesma versão com pacotes refeitos mantém a anterior (2.0.11) na pasta.
    _publish(site, _fake_release(tmp_path, "2.0.12", salt=b"x"), "2.0.12")
    names = {p.name for p in folder.iterdir()}
    assert "PT2VHF_APRS_Client_Setup_x64_v2.0.11.exe" in names and "PT2VHF_APRS_Client_Setup_x64_v2.0.12.exe" in names
