"""Grupos de destinatários e mensagens agendadas.

Extraído de database.py. Nomes do banco são lidos via ``db.<nome>`` para que
monkeypatch em ``database`` continue valendo aqui.
"""
from __future__ import annotations

from typing import Any
import json
import re
import sqlite3

from . import database as db


def _json_callsigns(value: Any) -> list[str]:
    if isinstance(value, str):
        try:
            value = json.loads(value)
        except Exception:
            value = re.split(r"[,;\s]+", value)
    if not isinstance(value, (list, tuple)):
        return []
    result: list[str] = []
    for item in value:
        call = str(item or "").upper().strip()
        if not call or not re.fullmatch(r"[A-Z0-9]{1,6}(?:-[A-Z0-9]{1,2})?", call):
            continue
        if call not in result:
            result.append(call)
    return result[:200]


def list_recipient_groups() -> list[dict[str, Any]]:
    with db.connection() as conn:
        rows = conn.execute("SELECT * FROM recipient_groups ORDER BY name COLLATE NOCASE").fetchall()
    result = []
    for row in rows:
        item = dict(row)
        item["callsigns"] = db._json_callsigns(item.pop("callsigns_json", "[]"))
        result.append(item)
    return result


def save_recipient_group(data: dict[str, Any], group_id: int | None = None) -> dict[str, Any]:
    name = str(data.get("name") or "").strip()
    callsigns = db._json_callsigns(data.get("callsigns") or data.get("callsigns_json") or [])
    if not name:
        raise ValueError("Informe um nome para a lista de destinatários.")
    if not callsigns:
        raise ValueError("Informe pelo menos um indicativo válido.")
    now = db.utc_now_iso()
    payload = json.dumps(callsigns, ensure_ascii=False)
    with db.connection() as conn:
        if group_id:
            cur = conn.execute(
                "UPDATE recipient_groups SET name=?,callsigns_json=?,updated_at=? WHERE id=?",
                (name, payload, now, int(group_id)),
            )
            if not cur.rowcount:
                raise ValueError("Lista de destinatários não encontrada.")
            ident = int(group_id)
        else:
            cur = conn.execute(
                "INSERT INTO recipient_groups(name,callsigns_json,created_at,updated_at) VALUES(?,?,?,?)",
                (name, payload, now, now),
            )
            ident = int(cur.lastrowid)
        row = conn.execute("SELECT * FROM recipient_groups WHERE id=?", (ident,)).fetchone()
    item = dict(row)
    item["callsigns"] = db._json_callsigns(item.pop("callsigns_json", "[]"))
    return item


def delete_recipient_group(group_id: int) -> int:
    with db.connection() as conn:
        cur = conn.execute("DELETE FROM recipient_groups WHERE id=?", (int(group_id),))
        return int(cur.rowcount or 0)


def _scheduled_row(row: sqlite3.Row | dict[str, Any]) -> dict[str, Any]:
    item = dict(row)
    item["enabled"] = bool(item.get("enabled"))
    item["continue_on_error"] = bool(item.get("continue_on_error"))
    item["targets"] = db._json_callsigns(item.pop("targets_json", "[]"))
    item["retry_targets"] = db._json_callsigns(item.pop("retry_targets_json", "[]"))
    return item


def list_scheduled_messages() -> list[dict[str, Any]]:
    with db.connection() as conn:
        rows = conn.execute(
            "SELECT * FROM scheduled_messages ORDER BY enabled DESC, COALESCE(next_run_at,'9999') ASC, id DESC"
        ).fetchall()
    return [db._scheduled_row(row) for row in rows]


def get_scheduled_message(schedule_id: int) -> dict[str, Any] | None:
    with db.connection() as conn:
        row = conn.execute("SELECT * FROM scheduled_messages WHERE id=?", (int(schedule_id),)).fetchone()
    return db._scheduled_row(row) if row else None


def save_scheduled_message(data: dict[str, Any], schedule_id: int | None = None) -> dict[str, Any]:
    now = db.utc_now_iso()
    schedule_type = str(data.get("schedule_type") or "once").lower().strip()
    target_type = str(data.get("target_type") or "station").lower().strip()
    message_type = str(data.get("message_type") or "message").lower().strip()
    route = str(data.get("route") or "auto").lower().strip()
    retry_policy = str(data.get("retry_policy") or "skip").lower().strip()
    if schedule_type not in {"once", "weekly"}:
        raise ValueError("Tipo de agendamento inválido.")
    if target_type not in {"station", "list", "bulletin", "group"}:
        raise ValueError("Tipo de destino inválido.")
    if message_type not in {"message", "bulletin", "announcement", "group_bulletin"}:
        raise ValueError("Tipo de mensagem inválido.")
    if route not in {"auto", "aprs_is", "rf_direct", "rf_custom"}:
        raise ValueError("Rota de envio inválida.")
    if retry_policy not in {"skip", "retry"}:
        raise ValueError("Política de falha inválida.")
    message = str(data.get("message") or "").strip()
    if not message:
        raise ValueError("Informe a mensagem.")
    target = str(data.get("target") or "").upper().strip()
    targets = db._json_callsigns(data.get("targets") or [])
    recipient_group_id = data.get("recipient_group_id") or None
    if target_type == "station" and not db._json_callsigns([target]):
        raise ValueError("Informe um destino APRS válido.")
    if target_type == "list" and not targets and not recipient_group_id:
        raise ValueError("Informe os destinatários ou selecione uma lista salva.")
    if target_type == "group":
        aprs_group = str(data.get("aprs_group") or target or "").upper().strip()
        bulletin_id = str(data.get("bulletin_id") or "0").upper().strip()[:1]
        if not re.fullmatch(r"[A-Z0-9]{1,5}", aprs_group):
            raise ValueError("Informe um grupo APRS válido com 1 a 5 caracteres.")
        if not bulletin_id.isdigit():
            raise ValueError("Boletim de grupo deve usar linha BLN0 a BLN9; anúncios BLN[A-Z] não usam grupo.")
    run_at_utc = str(data.get("run_at_utc") or "").strip() or None
    weekday = data.get("weekday")
    weekday = int(weekday) if weekday not in ("", None) else None
    time_local = str(data.get("time_local") or "").strip() or None
    if schedule_type == "once" and not run_at_utc:
        raise ValueError("Informe a data e hora do envio único.")
    if schedule_type == "weekly":
        if weekday is None or weekday < 0 or weekday > 6:
            raise ValueError("Dia da semana inválido.")
        if not time_local or not re.fullmatch(r"\d{2}:\d{2}", time_local):
            raise ValueError("Horário semanal inválido.")

    fields = {
        "name": str(data.get("name") or "").strip(),
        "enabled": 1 if bool(data.get("enabled", True)) else 0,
        "schedule_type": schedule_type,
        "run_at_utc": run_at_utc,
        "weekday": weekday,
        "time_local": time_local,
        "target_type": target_type,
        "target": target,
        "targets_json": json.dumps(targets, ensure_ascii=False),
        "retry_targets_json": "[]",
        "recipient_group_id": int(recipient_group_id) if recipient_group_id else None,
        "message_type": message_type,
        "message": message,
        "route": route,
        "path": str(data.get("path") or "").upper().strip(),
        "bulletin_id": str(data.get("bulletin_id") or "0").upper().strip()[:1],
        "aprs_group": str(data.get("aprs_group") or "").upper().strip()[:5],
        "interval_seconds": max(1, min(120, int(data.get("interval_seconds") or 3))),
        "retry_policy": retry_policy,
        "retry_minutes": max(1, min(1440, int(data.get("retry_minutes") or 10))),
        "continue_on_error": 1 if bool(data.get("continue_on_error", True)) else 0,
        "next_run_at": str(data.get("next_run_at") or "").strip() or None,
    }
    with db.connection() as conn:
        if schedule_id:
            assignments = ",".join(f"{key}=?" for key in fields)
            cur = conn.execute(
                f"UPDATE scheduled_messages SET {assignments},updated_at=? WHERE id=?",
                [*fields.values(), now, int(schedule_id)],
            )
            if not cur.rowcount:
                raise ValueError("Agendamento não encontrado.")
            ident = int(schedule_id)
        else:
            keys = list(fields)
            cur = conn.execute(
                f"INSERT INTO scheduled_messages({','.join(keys)},created_at,updated_at) "
                f"VALUES({','.join('?' for _ in keys)},?,?)",
                [*fields.values(), now, now],
            )
            ident = int(cur.lastrowid)
        row = conn.execute("SELECT * FROM scheduled_messages WHERE id=?", (ident,)).fetchone()
    return db._scheduled_row(row)


def delete_scheduled_message(schedule_id: int) -> int:
    with db.connection() as conn:
        cur = conn.execute("DELETE FROM scheduled_messages WHERE id=?", (int(schedule_id),))
        return int(cur.rowcount or 0)


def set_scheduled_enabled(schedule_id: int, enabled: bool, next_run_at: str | None = None) -> int:
    with db.connection() as conn:
        cur = conn.execute(
            "UPDATE scheduled_messages SET enabled=?,next_run_at=?,updated_at=? WHERE id=?",
            (1 if enabled else 0, next_run_at, db.utc_now_iso(), int(schedule_id)),
        )
        return int(cur.rowcount or 0)


def claim_due_scheduled_message(now_iso: str) -> dict[str, Any] | None:
    with db.connection() as conn:
        conn.execute("BEGIN IMMEDIATE")
        row = conn.execute(
            "SELECT * FROM scheduled_messages WHERE enabled=1 AND next_run_at IS NOT NULL "
            "AND next_run_at<=? ORDER BY next_run_at,id LIMIT 1",
            (str(now_iso),),
        ).fetchone()
        if not row:
            return None
        schedule_id = int(row["id"])
        occurrence = str(row["next_run_at"] or "")
        conn.execute(
            "UPDATE scheduled_messages SET next_run_at=NULL,last_occurrence_key=?,last_status='running',"
            "last_error='',updated_at=? WHERE id=? AND next_run_at=?",
            (occurrence, db.utc_now_iso(), schedule_id, occurrence),
        )
        fresh = conn.execute("SELECT * FROM scheduled_messages WHERE id=?", (schedule_id,)).fetchone()
    return db._scheduled_row(fresh) if fresh else None


def complete_scheduled_message(
    schedule_id: int,
    *,
    status: str,
    error: str = "",
    summary: str = "",
    next_run_at: str | None = None,
    enabled: bool | None = None,
    retry_targets: list[str] | None = None,
) -> None:
    now = db.utc_now_iso()
    fields = ["last_run_at=?", "last_status=?", "last_error=?", "last_summary=?", "next_run_at=?", "updated_at=?"]
    values: list[Any] = [now, str(status), str(error)[:1000], str(summary)[:4000], next_run_at, now]
    if retry_targets is not None:
        fields.append("retry_targets_json=?")
        values.append(json.dumps(db._json_callsigns(retry_targets), ensure_ascii=False))
    if enabled is not None:
        fields.append("enabled=?")
        values.append(1 if enabled else 0)
    values.append(int(schedule_id))
    with db.connection() as conn:
        conn.execute(f"UPDATE scheduled_messages SET {','.join(fields)} WHERE id=?", values)
