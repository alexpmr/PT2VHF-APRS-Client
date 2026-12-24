from __future__ import annotations

from pathlib import Path



ROOT = Path(__file__).resolve().parents[1]


def read(path: str) -> str:
    return (ROOT / path).read_text(encoding="utf-8")


def test_v1427_release_metadata_and_backlog():
    assert tuple(map(int, read("VERSION").strip().split("."))) >= (1, 14, 27)
    assert '"1.14.27": {' in read("pt2vhf_aprs/version_notes.py")
    assert "## 1.14.27 - 2026-10-11" in read("CHANGELOG.md")
    assert '"1.14.27": {' in read("pt2vhf_aprs/version_notes.py")
    assert not any(line.startswith("## Novo —") for line in read("BACKLOG.md").splitlines())
