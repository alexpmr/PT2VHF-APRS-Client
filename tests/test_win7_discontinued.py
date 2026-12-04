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
