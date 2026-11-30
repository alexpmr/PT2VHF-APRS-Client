"""v2.0.9 (pedido do Alex): som de mensagem nova à escolha, com prévia."""
import json
import re
import tempfile
from pathlib import Path

from pt2vhf_aprs import aprs_service, database as db

ROOT = Path(__file__).resolve().parent.parent


def test_backend_and_browser_tables_match():
    js = (ROOT / "pt2vhf_aprs/static/js/message_sound.js").read_text(encoding="utf-8")
    body = js[js.index("const SOUNDS = {") + len("const SOUNDS = "):js.index("};", js.index("const SOUNDS")) + 1]
    as_json = re.sub(r"(\w+):", r'"\1":', body).replace(",\n  }", "\n  }")
    browser = {k: [tuple(t) for t in v] for k, v in json.loads(as_json).items()}
    backend = {k: list(v) for k, v in aprs_service.MESSAGE_SOUNDS.items()}
    assert browser == backend
    html = (ROOT / "pt2vhf_aprs/templates/index.html").read_text(encoding="utf-8")
    for name in backend:
        assert f'<option value="{name}">' in html
    assert 'name="notification_sound" id="messageSoundSelect"' in html and "js/message_sound.js" in html


def test_unknown_sound_falls_back_to_beep_and_config_saves_choice(monkeypatch):
    assert aprs_service.message_sound_tones("xyz") == aprs_service.MESSAGE_SOUNDS["beep"]
    with tempfile.TemporaryDirectory() as td:
        monkeypatch.setattr(db, "DB_PATH", Path(td) / "s.db")
        db.init_db()
        assert db.get_config()["notification_sound"] == "beep"
        assert db.save_config({**db.get_config(), "notification_sound": "morse"})["notification_sound"] == "morse"
        assert db.save_config({**db.get_config(), "notification_sound": "x"})["notification_sound"] == "beep"


def test_sound_labels_translated():
    import sys
    sys.path.insert(0, str(ROOT / "tests"))
    from i18n_catalogs import LOCALES, catalog
    for text in ("Som da mensagem nova", "Carrilhão", "Roger beep de rádio", 'Morse "R" (recebido)', "Ouvir"):
        for locale in LOCALES:
            assert catalog(locale).get(text), (locale, text)
