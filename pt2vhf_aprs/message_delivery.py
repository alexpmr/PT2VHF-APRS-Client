"""v2.0.9 (pedido de usuário): quem participou da entrega de uma mensagem enviada.

A prova vem só do que o app recebeu e gravou na tabela ``packets``:

* **eco**: a nossa própria mensagem ouvida de volta (RF via TNC, ou APRS-IS), com o
  caminho mostrando os digipeaters que a repetiram e o iGate que a levou à Internet;
* **ack/rej** do destinatário, com o caminho que a confirmação fez até nós.

Nada é deduzido de mapas ou rotas prováveis: só aparecem rádios que constam do caminho
de um pacote realmente recebido.
"""
from __future__ import annotations

import re
from datetime import datetime, timedelta, timezone
from typing import Any

from . import database as db

# Apelidos genéricos de caminho: não são rádios. WIDE2-1, WIDE1, RELAY, TRACE3-3...
_GENERIC = re.compile(
    r"^(WIDE\d?(-\d)?|RELAY|TRACE\d?(-\d)?|ECHO|GATE|TCPIP|TCPXX|NOGATE|RFONLY|NOHOP|"
    r"[A-Z]{2}\d(-\d)?)$"
)
_Q_CONSTRUCT = re.compile(r"^QA[A-Z]$", re.IGNORECASE)
# qAC/qAX/qAU/qAS/qAI: o pacote entrou pela Internet (cliente ou servidor), não por um iGate de RF.
_INTERNET_ONLY_Q = {"QAC", "QAX", "QAU", "QAS", "QAI"}
_WINDOW_BEFORE = timedelta(hours=6)
_WINDOW_AFTER = timedelta(hours=24)


def _base(call: str) -> str:
    return str(call or "").upper().strip().split("-", 1)[0]


def parse_path(raw: str) -> dict[str, Any]:
    """Separa remetente, digipeaters usados e o iGate/servidor de um pacote TNC2.

    No formato TNC2 só o último digipeater usado leva ``*``; todos os anteriores também
    repetiram o pacote. Apelidos (WIDE1-1, WIDE2*) não são rádios e ficam de fora.
    """
    header = str(raw or "").split(":", 1)[0]
    if ">" not in header:
        return {"source": "", "digipeaters": [], "igate": "", "q": "", "direct": False}
    source, rest = header.split(">", 1)
    parts = [p.strip().upper() for p in rest.split(",")[1:] if p.strip()]
    rf_part: list[str] = []
    q = ""
    gate = ""
    for index, part in enumerate(parts):
        if _Q_CONSTRUCT.match(part):
            q = part
            gate = parts[index + 1].rstrip("*") if index + 1 < len(parts) else ""
            break
        rf_part.append(part)
    last_used = max((i for i, p in enumerate(rf_part) if p.endswith("*")), default=-1)
    digis: list[str] = []
    for part in rf_part[: last_used + 1]:
        call = part.rstrip("*")
        if call and not _GENERIC.match(call) and call not in digis:
            digis.append(call)
    return {
        "source": source.strip().upper(),
        "digipeaters": digis,
        "igate": gate,
        "q": q,
        "direct": last_used < 0,
    }


def _parse_ts(value: Any) -> datetime | None:
    try:
        dt = datetime.fromisoformat(str(value or "").replace("Z", "+00:00"))
    except ValueError:
        return None
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


def _addressee(raw: str) -> tuple[str, str] | None:
    """Devolve (destinatário, texto) de um pacote de mensagem ``::DEST_____:texto``."""
    payload = str(raw or "").split(":", 1)[1] if ":" in str(raw or "") else ""
    if not payload.startswith(":") or len(payload) < 11 or payload[10] != ":":
        return None
    return payload[1:10].strip().upper(), payload[11:]


def _evidence(row: Any, kind: str, own: str) -> dict[str, Any]:
    raw = str(row["raw"] or "")
    path = parse_path(raw)
    gate = path["igate"]
    q = path["q"]
    role = ""
    if gate:
        role = "server" if q in _INTERNET_ONLY_Q else "igate"
    # Pacote que nós mesmos geramos e enviamos pela Internet: quem aparece depois do qAC é o servidor.
    return {
        "kind": kind,
        "timestamp": row["timestamp"],
        "medium": str(row["medium"] or "APRS-IS").upper(),
        "raw": raw,
        "source": path["source"],
        "digipeaters": path["digipeaters"],
        "gateway": gate,
        "gateway_role": role,
        "heard_direct": bool(str(row["medium"] or "").upper() == "RF" and path["direct"]),
    }


def message_delivery(row_id: int) -> dict[str, Any] | None:
    """Monta o relatório de entrega de uma mensagem enviada (``direction='out'``)."""
    with db.connection() as conn:
        msg = conn.execute(
            "SELECT * FROM messages WHERE id=? AND direction='out'", (int(row_id),)
        ).fetchone()
        if msg is None:
            return None
        msg = dict(msg)
        msg_id = str(msg.get("msg_id") or "").strip()
        dest = str(msg.get("to_call") or "").upper().strip()
        own = str(msg.get("from_call") or "").upper().strip()
        sent_at = _parse_ts(msg.get("timestamp")) or datetime.now(timezone.utc)
        start = (sent_at - _WINDOW_BEFORE).isoformat(timespec="seconds")
        end = (sent_at + _WINDOW_AFTER).isoformat(timespec="seconds")
        evidence: list[dict[str, Any]] = []
        if msg_id and dest:
            # LIKE só pré-filtra; a conferência exata é feita no Python logo abaixo.
            rows = conn.execute(
                """SELECT timestamp, raw, medium FROM packets
                    WHERE timestamp>=? AND timestamp<=?
                      AND (raw LIKE ? OR raw LIKE ? OR raw LIKE ?)
                    ORDER BY timestamp ASC, id ASC LIMIT 500""",
                (start, end, "%{" + msg_id + "%", "%:ack" + msg_id + "%", "%:rej" + msg_id + "%"),
            ).fetchall()
            for row in rows:
                raw = str(row["raw"] or "")
                addressed = _addressee(raw)
                if not addressed:
                    continue
                to_call, text = addressed
                src = parse_path(raw)["source"]
                if to_call == dest and _base(src) == _base(own):
                    ident = text.rsplit("{", 1)[1] if "{" in text else ""
                    if ident.split("}", 1)[0] == msg_id:
                        evidence.append(_evidence(row, "echo", own))
                elif _base(src) == _base(dest) and _base(to_call) == _base(own):
                    word = text.strip()
                    for kind in ("ack", "rej"):
                        if word.lower() == kind + msg_id.lower():
                            evidence.append(_evidence(row, kind, own))
    participants: dict[str, dict[str, Any]] = {}

    def note(call: str, role: str, item: dict[str, Any]) -> None:
        if not call or _base(call) in {_base(own)}:
            return
        entry = participants.setdefault(call, {"callsign": call, "roles": [], "count": 0, "last_seen": ""})
        if role not in entry["roles"]:
            entry["roles"].append(role)
        entry["count"] += 1
        entry["last_seen"] = max(entry["last_seen"], str(item["timestamp"] or ""))

    for item in evidence:
        for digi in item["digipeaters"]:
            note(digi, "digipeater", item)
        if item["gateway"] and item["gateway_role"] == "igate":
            note(item["gateway"], "igate", item)
    return {
        "id": int(msg["id"]),
        "to_call": dest,
        "from_call": own,
        "msg_id": msg_id,
        "message": msg.get("message") or "",
        "status": msg.get("status") or "",
        "tx_medium": msg.get("tx_medium") or "",
        "tx_path": msg.get("tx_path") or "",
        "timestamp": msg.get("timestamp"),
        "evidence": evidence,
        "participants": sorted(participants.values(), key=lambda p: (-p["count"], p["callsign"])),
        "acked": any(item["kind"] == "ack" for item in evidence) or str(msg.get("status") or "").upper() == "ACK",
    }
