"""Windows 7 Legacy descontinuado depois da 2.0.10 (pedido do Alex, 04/12/2026)."""
from __future__ import annotations

from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def test_win7_legacy_build_is_not_reintroduced():
    for wf in (".github/workflows/build-production-current.yml", ".github/workflows/build-full-current.yml"):
        text = (ROOT / wf).read_text(encoding="utf-8").lower()
        assert "win7" not in text, wf
        assert "requirements-windows7" not in text, wf
    for gone in ("requirements-windows7.txt", "windows_legacy_app.py",
                 "windows/PT2VHF_APRS_Client_Win7_Legacy.spec", "windows/installer_win7_legacy.iss"):
        assert not (ROOT / gone).exists(), gone
    assert "Win7_Legacy" not in (ROOT / "tools/release_notes.py").read_text(encoding="utf-8")


def test_win7_legacy_runtime_is_gone(monkeypatch):
    """Sem código de execução Win7 (PT2VHF_WIN7_LEGACY, janela Chrome, modos windows-legacy-*)."""
    for path in ("windows_app.py", "pt2vhf_aprs/updater.py", "pt2vhf_aprs/diagnostics.py", "pt2vhf_aprs/native_text.py"):
        text = (ROOT / path).read_text(encoding="utf-8")
        assert "PT2VHF_WIN7_LEGACY" not in text, path
        assert "windows-legacy" not in text, path
        assert "Win7_Legacy" not in text, path

    from pt2vhf_aprs import updater

    # Mesmo com a variável antiga no ambiente, o pacote pedido é sempre o do Windows 10/11.
    monkeypatch.setenv("PT2VHF_WIN7_LEGACY", "1")
    monkeypatch.setattr(updater, "_machine", lambda: "x86_64")
    for mode, name in (("windows-portable", "PT2VHF_APRS_Client_Portable_x64_v2.0.11.exe"),
                       ("windows-installer", "PT2VHF_APRS_Client_Setup_x64_v2.0.11.exe")):
        monkeypatch.setattr(updater, "current_update_mode", lambda mode=mode: mode)
        assert updater.desired_asset_name("2.0.11") == name
