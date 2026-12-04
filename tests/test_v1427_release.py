from __future__ import annotations

from pathlib import Path

from pt2vhf_aprs import updater


ROOT = Path(__file__).resolve().parents[1]


def read(path: str) -> str:
    return (ROOT / path).read_text(encoding="utf-8")








def test_v1427_legacy_updater_assets_remain_isolated(monkeypatch):
    monkeypatch.setattr(updater, "_machine", lambda: "x86_64")
    monkeypatch.setattr(updater, "current_update_mode", lambda: "windows-legacy-portable")
    assert updater.desired_asset_name("1.14.27") == "PT2VHF_APRS_Client_Win7_Legacy_Portable_x64_v1.14.27.exe"
    monkeypatch.setattr(updater, "current_update_mode", lambda: "windows-legacy-installer")
    assert updater.desired_asset_name("1.14.27") == "PT2VHF_APRS_Client_Setup_Win7_Legacy_x64_v1.14.27.exe"


def test_v1427_release_metadata_and_backlog():
    assert tuple(map(int, read("VERSION").strip().split("."))) >= (1, 14, 27)
    assert '"1.14.27": {' in read("pt2vhf_aprs/version_notes.py")
    assert "## 1.14.27 - 2026-10-11" in read("CHANGELOG.md")
    assert '"1.14.27": {' in read("pt2vhf_aprs/version_notes.py")
    assert not any(line.startswith("## Novo —") for line in read("BACKLOG.md").splitlines())
