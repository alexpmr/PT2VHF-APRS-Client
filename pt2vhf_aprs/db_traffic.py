"""Tráfego de pacotes: visão geral e eventos por período.

Extraído de database.py. Nomes do banco são lidos via ``db.<nome>`` para que
monkeypatch em ``database`` continue valendo aqui.
"""
from __future__ import annotations

from datetime import datetime
from datetime import timedelta
from datetime import timezone
from typing import Any
import re
import sqlite3

from . import database as db


def packet_traffic_overview(
    hours: int = 0,
    bins: int = 120,
    start: str | None = None,
    end: str | None = None,
) -> dict[str, Any]:
    """Faixa temporal e densidade agregada para a timeline do Replay da Rede."""
    hours = int(hours or 0)
    bins = max(20, min(int(bins or 120), 240))
    clauses: list[str] = []
    params: list[Any] = []

    if start:
        clauses.append("timestamp >= ?")
        params.append(str(start))
    if end:
        clauses.append("timestamp <= ?")
        params.append(str(end))
    if not start and hours > 0:
        hours = max(1, min(hours, 24 * 30))
        cutoff = (datetime.now(timezone.utc) - timedelta(hours=hours)).isoformat(timespec="seconds")
        clauses.append("timestamp >= ?")
        params.append(cutoff)

    where = "WHERE " + " AND ".join(clauses) if clauses else ""

    with db.connection() as conn:
        row = conn.execute(
            f"SELECT MIN(timestamp) AS first_ts, MAX(timestamp) AS last_ts, COUNT(*) AS total FROM packets {where}",
            params,
        ).fetchone()
        first_ts = row["first_ts"] if row else None
        last_ts = row["last_ts"] if row else None
        total = int(row["total"] or 0) if row else 0
        density = [0 for _ in range(bins)]

        if first_ts and last_ts and total:
            try:
                first_dt = datetime.fromisoformat(str(first_ts).replace("Z", "+00:00"))
                last_dt = datetime.fromisoformat(str(last_ts).replace("Z", "+00:00"))
                first_epoch = int(first_dt.timestamp())
                last_epoch = int(last_dt.timestamp())
                span = max(1, last_epoch - first_epoch + 1)
                bucket_seconds = max(1.0, span / bins)
                rows = conn.execute(
                    f"""
                    SELECT CAST((CAST(strftime('%s', timestamp) AS INTEGER) - ?) / ? AS INTEGER) AS bucket,
                           COUNT(*) AS packet_count
                    FROM packets
                    {where}
                    GROUP BY bucket
                    """,
                    [first_epoch, bucket_seconds, *params],
                ).fetchall()
                for item in rows:
                    bucket = int(item["bucket"] or 0)
                    if 0 <= bucket < bins:
                        density[bucket] += int(item["packet_count"] or 0)
                    elif bucket >= bins:
                        density[-1] += int(item["packet_count"] or 0)
            except Exception:
                # A timeline continua utilizável mesmo se uma versão antiga do
                # SQLite não interpretar algum formato ISO no strftime().
                density = [0 for _ in range(bins)]

    return {
        "hours": hours if hours > 0 and not start else 0,
        "requested_start": start,
        "requested_end": end,
        "first_timestamp": first_ts,
        "last_timestamp": last_ts,
        "total": total,
        "bins": density,
    }



def packet_traffic_events(
    after_id: int = 0,
    hours: int = 0,
    limit: int = 1000,
    start: str | None = None,
    end: str | None = None,
) -> dict[str, Any]:
    """Pacotes APRS com segmentos observáveis e coordenadas conhecidas para animação."""
    after_id = max(0, int(after_id or 0))
    hours = int(hours or 0)
    limit = max(1, min(int(limit or 1000), 5000))
    params: list[Any] = []
    clauses: list[str] = []

    if after_id > 0:
        clauses.append("id > ?")
        params.append(after_id)
        if end:
            clauses.append("timestamp <= ?")
            params.append(str(end))
    else:
        if start:
            clauses.append("timestamp >= ?")
            params.append(str(start))
        if end:
            clauses.append("timestamp <= ?")
            params.append(str(end))
        if not start and hours > 0:
            hours = max(1, min(hours, 24 * 30))
            cutoff = (datetime.now(timezone.utc) - timedelta(hours=hours)).isoformat(timespec="seconds")
            clauses.append("timestamp >= ?")
            params.append(cutoff)

    where = "WHERE " + " AND ".join(clauses) if clauses else ""

    with db.connection() as conn:
        # Replays e seeks trabalham sempre em ordem cronológica.
        if after_id > 0 or start or end:
            rows = conn.execute(
                f"SELECT id,timestamp,from_call,packet_format,raw FROM packets {where} ORDER BY id ASC LIMIT ?",
                (*params, limit),
            ).fetchall()
        else:
            rows = conn.execute(
                f"SELECT id,timestamp,from_call,packet_format,raw FROM packets {where} ORDER BY id DESC LIMIT ?",
                (*params, limit),
            ).fetchall()
            rows = list(reversed(rows))

        parsed: list[tuple[sqlite3.Row, str, list[tuple[str, str, str, str | None]]]] = []
        calls: set[str] = set()
        for row in rows:
            source, edges = db._observed_topology_edges(row["raw"])
            source = source or str(row["from_call"] or "").upper().strip()
            if source:
                calls.add(source)
            for a, b, _kind, _igate in edges:
                calls.add(a)
                calls.add(b)
            parsed.append((row, source, edges))

        coords: dict[str, tuple[float, float]] = {}
        position_issues = db._station_position_issues_conn(conn)
        if calls:
            placeholders = ",".join("?" for _ in calls)
            station_rows = conn.execute(
                f"SELECT callsign,latitude,longitude FROM stations WHERE UPPER(callsign) IN ({placeholders})",
                [call.upper() for call in calls],
            ).fetchall()
            for station in station_rows:
                call = str(station["callsign"] or "").upper().strip()
                if call in position_issues:
                    continue
                if db._valid_geo_position(station["latitude"], station["longitude"]):
                    coords[call] = (float(station["latitude"]), float(station["longitude"]))

    events: list[dict[str, Any]] = []
    for row, source, edges in parsed:
        segments = []
        incomplete = False
        for a, b, kind, _igate in edges:
            ca, cb = coords.get(a.upper()), coords.get(b.upper())
            if not ca or not cb:
                incomplete = True
                continue
            segments.append({
                "source": a,
                "target": b,
                "kind": kind,
                "source_lat": ca[0],
                "source_lon": ca[1],
                "target_lat": cb[0],
                "target_lon": cb[1],
            })

        # APRS-IS is a network service, not a geographic point. When a q-construct
        # identifies the receiving iGate, add a logical handoff anchored at the
        # iGate itself so the UI can animate the Internet transition without
        # inventing a fake map coordinate.
        raw_text = str(row["raw"] or "")
        header = raw_text.split(":", 1)[0] if ":" in raw_text else raw_text
        route = header.split(">", 1)[1].split(",")[1:] if ">" in header else []
        for idx, token in enumerate(route):
            token = token.strip()
            if not re.fullmatch(r"qA[A-Za-z]", token) or idx + 1 >= len(route):
                continue
            gate = route[idx + 1].strip().rstrip("*").upper()
            gate_coord = coords.get(gate)
            if gate_coord:
                segments.append({
                    "source": gate,
                    "target": "APRS-IS",
                    "kind": "igate",
                    "internet_handoff": True,
                    "source_lat": gate_coord[0],
                    "source_lon": gate_coord[1],
                    "target_lat": None,
                    "target_lon": None,
                })
            break
        events.append({
            "id": int(row["id"]),
            "timestamp": row["timestamp"],
            "source": source,
            "packet_format": row["packet_format"],
            "raw": row["raw"],
            "segments": segments,
            "incomplete": incomplete,
        })

    return {
        "events": events,
        "last_id": max([int(row["id"]) for row in rows], default=db.latest_packet_id()),
        "complete": hours <= 0 and after_id == 0 and not start and not end,
        "has_more": len(rows) >= limit,
    }
