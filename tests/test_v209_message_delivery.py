"""v2.0.9 (pedido de usuário): botão direito numa mensagem enviada mostra quais rádios
(digipeaters e iGates) participaram da entrega, tirados dos ecos e do ack recebidos."""
import tempfile
from pathlib import Path

import pytest

from pt2vhf_aprs import database as db
from pt2vhf_aprs.message_delivery import message_delivery, parse_path
from pt2vhf_aprs.web import create_app

ROOT = Path(__file__).resolve().parent.parent


@pytest.fixture()
def fresh_db(monkeypatch):
    with tempfile.TemporaryDirectory() as td:
        monkeypatch.setattr(db, "DB_PATH", Path(td) / "delivery.db")
        db.init_db()
        yield


def test_parse_path_separates_digis_alias_and_igate():
    p = parse_path("PY2ABC-9>APDR16,PY2DIG-1,WIDE1*,PY2MTN*,WIDE2-1,qAR,PY2IGT-10::PU2XYZ   :oi{12")
    assert p["source"] == "PY2ABC-9"
    assert p["digipeaters"] == ["PY2DIG-1", "PY2MTN"]
    assert p["igate"] == "PY2IGT-10" and p["q"] == "QAR" and not p["direct"]
    # Sem '*': ninguém repetiu ainda (WIDE2-2 não usado).
    direct = parse_path("PY2ABC>APDR16,WIDE2-2:>teste")
    assert direct["digipeaters"] == [] and direct["direct"]
    assert parse_path("lixo sem cabeçalho")["source"] == ""


def test_delivery_report_lists_echo_and_ack_participants(fresh_db):
    row = db.add_message("out", "PY2ABC-9", "PU2XYZ", "teste de entrega", msg_id="12",
                         status="ACK", message_type="message")
    # Eco da nossa mensagem ouvido no RF depois de 2 digipeaters.
    db.record_packet("PY2ABC-9>APZVHF,PY2DIG-1,WIDE1*,PY2MTN*,WIDE2-1::PU2XYZ   :teste de entrega{12",
                     "PY2ABC-9", "message", medium="RF")
    # ACK do destinatário chegando pela Internet através de um iGate.
    db.record_packet("PU2XYZ>APDR16,PY2MTN*,WIDE2-1,qAR,PY2IGT-10::PY2ABC-9 :ack12",
                     "PU2XYZ", "message", medium="APRS-IS")
    # Ruído: outra mensagem com o mesmo número para outra estação, e ack de outro número.
    db.record_packet("PY2ABC-9>APZVHF,OTHER*::PY9ZZZ   :outra{12", "PY2ABC-9", "message")
    db.record_packet("PU2XYZ>APDR16,NOISE*,qAR,X::PY2ABC-9 :ack13", "PU2XYZ", "message")

    report = message_delivery(row)
    kinds = [item["kind"] for item in report["evidence"]]
    assert kinds == ["echo", "ack"]
    assert report["acked"]
    people = {p["callsign"]: p for p in report["participants"]}
    assert set(people) == {"PY2DIG-1", "PY2MTN", "PY2IGT-10"}
    assert people["PY2MTN"]["count"] == 2 and people["PY2MTN"]["roles"] == ["digipeater"]
    assert people["PY2IGT-10"]["roles"] == ["igate"]


def test_client_connection_is_server_not_igate(fresh_db):
    row = db.add_message("out", "PY2ABC", "PU2XYZ", "x", msg_id="7", message_type="message")
    db.record_packet("PU2XYZ>APDR16,TCPIP*,qAC,T2BRAZIL::PY2ABC   :ack7", "PU2XYZ", "message")
    report = message_delivery(row)
    assert report["evidence"][0]["gateway"] == "T2BRAZIL"
    assert report["evidence"][0]["gateway_role"] == "server"
    assert report["participants"] == []


def test_delivery_endpoint(fresh_db):
    client = create_app().test_client()
    row = db.add_message("out", "PY2ABC", "PU2XYZ", "x", msg_id="9", message_type="message")
    data = client.get(f"/api/messages/{row}/delivery").get_json()
    assert data["ok"] and data["evidence"] == [] and data["to_call"] == "PU2XYZ"
    incoming = db.add_message("in", "PU2XYZ", "PY2ABC", "y", msg_id="3", message_type="message")
    assert client.get(f"/api/messages/{incoming}/delivery").status_code == 404


def test_menu_item_and_translations():
    js = (ROOT / "pt2vhf_aprs/static/js/app.js").read_text(encoding="utf-8")
    assert "['delivery', ui('Quem participou da entrega'" in js
    assert "/delivery`" in js and "function showMessageDelivery(" in js
    import sys
    sys.path.insert(0, str(ROOT / "tests"))
    from i18n_catalogs import LOCALES, catalog
    for text in ("Quem participou da entrega", "Rádios que participaram", "Copiar pacote APRS",
                 "Excluir o perfil de TNC?"):
        for locale in LOCALES:
            assert catalog(locale).get(text), (locale, text)
