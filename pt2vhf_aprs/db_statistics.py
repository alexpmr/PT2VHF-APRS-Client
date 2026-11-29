"""Estatísticas: clientes APRS, problemas de estações, sugestões de rede, conversas e topologia.

Extraído de database.py. Nomes do banco são lidos via ``db.<nome>`` para que
monkeypatch em ``database`` continue valendo aqui.
"""
from __future__ import annotations

from . import APP_TOCALL
from . import diagnostics as diag
from datetime import datetime
from datetime import timedelta
from datetime import timezone
from typing import Any
import re
import sqlite3
import time

from . import database as db


def _canonical_client_family(value: str) -> tuple[str, str]:
    """Retorna (chave, nome) consolidando aliases e versões do mesmo cliente."""
    original = re.sub(r"\s+", " ", str(value or "").strip())
    if not original:
        return "", ""

    # O ranking é de clientes/produtos, não de builds. Mantém a versão
    # disponível em aliases, mas agrupa sufixos semânticos como 1.8 / v1.9.2.
    family = re.sub(
        r"\s+(?:v(?:ersion)?\s*)?\d+(?:\.\d+){1,3}(?:[-+][0-9A-Za-z.-]+)?$",
        "",
        original,
        flags=re.IGNORECASE,
    ).strip() or original

    key = re.sub(r"[^0-9a-z]+", " ", family.casefold()).strip()
    display = db.APRS_CLIENT_CANONICAL_NAMES.get(key, family)
    display_key = re.sub(r"[^0-9a-z]+", " ", display.casefold()).strip()
    return display_key, display


APRS_APPLICATION_CLASSES = {"software", "app", "daemon", "service"}
APRS_DEVICE_CLASSES = {
    "network", "rig", "dstar", "digi", "gadget", "wx",
    "igate", "satellite", "ht", "tracker",
}
APRS_APPLICATION_NAME_HINTS = (
    "dire wolf", "direwolf", "ui-view", "uiview", "winaprs",
    "aprsdroid", "xastir", "yaac", "aprsisce", "pinpoint",
    "pt2vhf aprs client",
)


def _aprs_client_category(resolved: dict[str, Any]) -> str:
    """Classifica uma identificação APRS sem misturar software e hardware."""
    device_class = str(resolved.get("class") or "").strip().lower()
    os_name = str(resolved.get("os") or "").strip().lower()
    friendly = " ".join(
        part for part in (
            str(resolved.get("friendly_name") or ""),
            str(resolved.get("model") or ""),
            str(resolved.get("vendor") or ""),
        ) if part
    ).casefold()

    if device_class in db.APRS_APPLICATION_CLASSES:
        return "application"
    if device_class in db.APRS_DEVICE_CLASSES:
        return "device"

    if os_name:
        if "embedded" in os_name or "firmware" in os_name:
            return "device"
        if any(token in os_name for token in ("windows", "linux", "android", "ios", "mac", "cross-platform")):
            return "application"

    if any(hint in friendly for hint in db.APRS_APPLICATION_NAME_HINTS):
        return "application"

    return "unknown"


def client_version_stats(hours: int = 0) -> dict[str, Any]:
    """Distribuição de software/dispositivo APRS consolidada por família de cliente."""
    hours = int(hours or 0)
    params: list[Any] = []
    where = ""
    if hours > 0:
        hours = max(1, min(hours, 24 * 30))
        cutoff = (datetime.now(timezone.utc) - timedelta(hours=hours)).isoformat(timespec="seconds")
        where = "WHERE last_heard >= ?"
        params.append(cutoff)

    with db.connection() as conn:
        rows = conn.execute(
            f"SELECT callsign, raw FROM stations {where} ORDER BY last_heard DESC",
            params,
        ).fetchall()

    grouped: dict[str, dict[str, Any]] = {}
    unidentified = 0

    for row in rows:
        tocall, resolved = db.resolve_aprs_device_from_raw(row["raw"])
        if not tocall or tocall == "APRS":
            unidentified += 1
            continue

        if not resolved.get("identified"):
            unidentified += 1
            continue

        source_name = re.sub(
            r"\s+", " ", str(resolved.get("friendly_name") or tocall).strip()
        )
        friendly_key, friendly_name = db._canonical_client_family(source_name)
        if not friendly_key:
            unidentified += 1
            continue

        bucket = grouped.get(friendly_key)
        if bucket is None:
            bucket = {
                "friendly_name": friendly_name,
                "stations": 0,
                "identifiers": set(),
                "aliases": set(),
                "meta": resolved,
                "categories": set(),
                "is_own_client": False,
            }
            grouped[friendly_key] = bucket

        bucket["stations"] = int(bucket["stations"]) + 1
        bucket["identifiers"].add(tocall)
        bucket["aliases"].add(source_name)
        bucket["categories"].add(db._aprs_client_category(resolved))
        if tocall == APP_TOCALL:
            # Quando o próprio cliente fizer parte de um grupo consolidado,
            # seus metadados passam a ser a referência visual desse grupo.
            bucket["meta"] = resolved
            bucket["is_own_client"] = True

    identified_total = sum(int(bucket["stations"]) for bucket in grouped.values())
    ranked = sorted(
        grouped.values(),
        key=lambda bucket: (-int(bucket["stations"]), str(bucket["friendly_name"]).casefold()),
    )

    category_counts = {"application": 0, "device": 0, "unknown": 0}
    items: list[dict[str, Any]] = []
    for rank, bucket in enumerate(ranked, start=1):
        identifiers = sorted(str(value) for value in bucket["identifiers"])
        is_own = bool(bucket["is_own_client"]) or APP_TOCALL in identifiers
        identifier = APP_TOCALL if is_own and APP_TOCALL in identifiers else identifiers[0]
        meta = dict(bucket["meta"] or {})
        count = int(bucket["stations"])
        concrete_categories = {str(value) for value in bucket.get("categories", set()) if str(value) in {"application", "device"}}
        if len(concrete_categories) == 1:
            category = next(iter(concrete_categories))
        elif len(concrete_categories) > 1:
            category = "unknown"
        else:
            category = "unknown"
        category_counts[category] += count
        items.append({
            "rank": rank,
            "identifier": identifier,
            "identifiers": identifiers,
            "aliases": sorted(str(value) for value in bucket["aliases"]),
            "friendly_name": bucket["friendly_name"],
            "vendor": meta.get("vendor") or "",
            "model": meta.get("model") or "",
            "class": meta.get("class") or "",
            "os": meta.get("os") or "",
            "category": category,
            "stations": count,
            "percent": round((count / identified_total) * 100.0, 1) if identified_total else 0.0,
            "is_own_client": is_own,
        })

    own_client = next((dict(item) for item in items if item["is_own_client"]), None)
    if own_client is None:
        own_meta = db.resolve_aprs_device_id(APP_TOCALL)
        own_client = {
            "rank": None,
            "identifier": APP_TOCALL,
            "identifiers": [APP_TOCALL],
            "aliases": [own_meta.get("friendly_name") or "PT2VHF APRS Client"],
            "friendly_name": own_meta.get("friendly_name") or "PT2VHF APRS Client",
            "vendor": own_meta.get("vendor") or "PT2VHF",
            "model": own_meta.get("model") or "PT2VHF APRS Client",
            "class": own_meta.get("class") or "software",
            "os": own_meta.get("os") or "",
            "category": "application",
            "stations": 0,
            "percent": 0.0,
            "is_own_client": True,
        }

    return {
        "hours": 0 if hours <= 0 else hours,
        "total_stations": len(rows),
        "identified_stations": identified_total,
        "unidentified_stations": unidentified,
        "category_counts": {
            **category_counts,
            "unidentified": unidentified,
        },
        "top_limit": 20,
        "own_identifier": APP_TOCALL,
        "own_client": own_client,
        "items": items,
        "device_id_source": "aprsorg/aprs-deviceid (CC BY-SA 2.0)",
    }

def station_problem_stats(hours: int = 0, limit: int = 20) -> list[dict[str, Any]]:
    hours = int(hours or 0)
    params: list[Any] = []
    where = ""
    if hours > 0:
        hours = max(1, min(hours, 24 * 30))
        cutoff = (datetime.now(timezone.utc) - timedelta(hours=hours)).isoformat(timespec="seconds")
        where = "WHERE timestamp >= ?"
        params.append(cutoff)

    combined: dict[tuple[str, str], dict[str, Any]] = {}
    with db.connection() as conn:
        rows = conn.execute(
            f"""
            SELECT UPPER(TRIM(callsign)) AS callsign,
                   issue_type,
                   COUNT(*) AS occurrences,
                   MAX(timestamp) AS last_occurrence
            FROM station_anomalies
            {where}
            GROUP BY UPPER(TRIM(callsign)), issue_type
            """,
            params,
        ).fetchall()
        for row in rows:
            call = str(row["callsign"] or "").upper().strip()
            issue_type = str(row["issue_type"] or "")
            combined[(call, issue_type)] = {
                "callsign": call,
                "issue_type": issue_type,
                "problem": db._position_issue_label(issue_type),
                "occurrences": int(row["occurrences"] or 0),
                "last_occurrence": row["last_occurrence"],
            }

        # Também detecta problemas legados já armazenados antes da tabela de
        # anomalias, inclusive posições 0,0 e posições incompatíveis com qAR/qAO.
        dynamic_issues = db._station_position_issues_conn(conn)
        last_seen_rows = {
            str(r["callsign"] or "").upper().strip(): r["last_heard"]
            for r in conn.execute("SELECT callsign,last_heard FROM stations").fetchall()
        }
        for call, issue in dynamic_issues.items():
            issue_type = str(issue.get("issue_type") or "invalid_position")
            key = (call, issue_type)
            existing = combined.get(key)
            if existing:
                existing["occurrences"] = max(1, int(existing["occurrences"]))
            else:
                combined[key] = {
                    "callsign": call,
                    "issue_type": issue_type,
                    "problem": db._position_issue_label(issue_type),
                    "occurrences": 1,
                    "last_occurrence": last_seen_rows.get(call),
                }
            combined[key]["details"] = {
                key: value
                for key, value in issue.items()
                if key not in {"issue_type"}
            }

    items = list(combined.values())
    for item in items:
        count = int(item.get("occurrences") or 0)
        item["recurrence"] = "alta" if count >= 5 else ("média" if count >= 2 else "baixa")
    items.sort(
        key=lambda item: (
            -int(item.get("occurrences") or 0),
            str(item.get("last_occurrence") or ""),
            str(item.get("callsign") or ""),
        )
    )
    return items[: max(1, min(int(limit or 20), 100))]


def network_improvement_suggestions(hours: int = 0, limit: int = 12) -> list[dict[str, Any]]:
    hours = int(hours or 0)
    cutoff: str | None = None
    if hours > 0:
        hours = max(1, min(hours, 24 * 30))
        cutoff = (datetime.now(timezone.utc) - timedelta(hours=hours)).isoformat(timespec="seconds")

    suggestions: list[dict[str, Any]] = []
    with db.connection() as conn:
        issues = db._station_position_issues_conn(conn)
        position_rows = conn.execute(
            "SELECT callsign,latitude,longitude,last_heard FROM stations"
        ).fetchall()
        valid_positions = {
            str(row["callsign"] or "").upper().strip(): (
                float(row["latitude"]),
                float(row["longitude"]),
            )
            for row in position_rows
            if str(row["callsign"] or "").upper().strip() not in issues
            and db._valid_geo_position(row["latitude"], row["longitude"])
        }

        packet_where = "WHERE from_call IS NOT NULL AND TRIM(from_call) <> ''"
        packet_params: list[Any] = []
        if cutoff:
            packet_where += " AND timestamp >= ?"
            packet_params.append(cutoff)
        packet_counts = {
            str(row["callsign"] or "").upper().strip(): int(row["packets"] or 0)
            for row in conn.execute(
                f"""
                SELECT UPPER(TRIM(from_call)) AS callsign, COUNT(*) AS packets
                FROM packets
                {packet_where}
                GROUP BY UPPER(TRIM(from_call))
                """,
                packet_params,
            ).fetchall()
        }

        edge_where = ""
        edge_params: list[Any] = []
        if cutoff:
            edge_where = "WHERE last_seen >= ?"
            edge_params.append(cutoff)
        degree: dict[str, set[str]] = {}
        for row in conn.execute(
            f"SELECT source,target FROM topology_edges {edge_where}",
            edge_params,
        ).fetchall():
            a = str(row["source"] or "").upper().strip()
            b = str(row["target"] or "").upper().strip()
            if not a or not b:
                continue
            degree.setdefault(a, set()).add(b)
            degree.setdefault(b, set()).add(a)

        isolated = []
        for call, packet_count in packet_counts.items():
            if call not in valid_positions or packet_count < 5:
                continue
            neighbors = len(degree.get(call, set()))
            if neighbors <= 1:
                isolated.append((packet_count, neighbors, call))
        isolated.sort(reverse=True)
        for packet_count, neighbors, call in isolated[:5]:
            lat, lon = valid_positions[call]
            suggestions.append({
                "type": "isolated_station",
                "title": "Estação com pouca redundância",
                "callsign": call,
                "detail": f"{packet_count} pacotes no período e {neighbors} enlace(s) distinto(s) observado(s).",
                "evidence": "alta" if packet_count >= 25 else "média",
                "latitude": lat,
                "longitude": lon,
            })

        igate_rows = conn.execute(
            f"""
            SELECT UPPER(TRIM(igate)) AS callsign, SUM(packet_count) AS packets
            FROM topology_edges
            WHERE igate IS NOT NULL
            {"AND last_seen >= ?" if cutoff else ""}
            GROUP BY UPPER(TRIM(igate))
            ORDER BY packets DESC
            """,
            ([cutoff] if cutoff else []),
        ).fetchall()
        igate_total = sum(int(row["packets"] or 0) for row in igate_rows)
        if igate_rows and igate_total >= 20:
            top = igate_rows[0]
            top_packets = int(top["packets"] or 0)
            share = top_packets / igate_total if igate_total else 0.0
            if share >= 0.60:
                suggestions.append({
                    "type": "igate_concentration",
                    "title": "Dependência elevada de um único iGate",
                    "callsign": str(top["callsign"] or "").upper().strip(),
                    "detail": f"{share * 100.0:.1f}% do tráfego encaminhado por iGate no período passou por esta estação.",
                    "evidence": "alta" if share >= 0.80 else "média",
                })

        # Heurística deliberadamente conservadora: um grande intervalo entre
        # posições sucessivas de uma estação móvel é apenas uma possível sombra.
        track_where = ""
        track_params: list[Any] = []
        if cutoff:
            track_where = "WHERE timestamp >= ?"
            track_params.append(cutoff)
        track_rows = conn.execute(
            f"""
            SELECT callsign,timestamp,latitude,longitude
            FROM tracks
            {track_where}
            ORDER BY callsign, timestamp
            LIMIT 30000
            """,
            track_params,
        ).fetchall()
        previous_by_call: dict[str, sqlite3.Row] = {}
        gaps: list[tuple[float, str, dict[str, Any]]] = []
        for row in track_rows:
            call = str(row["callsign"] or "").upper().strip()
            if call in issues or not db._valid_geo_position(row["latitude"], row["longitude"]):
                continue
            previous = previous_by_call.get(call)
            previous_by_call[call] = row
            if previous is None:
                continue
            t1 = db._parse_timestamp(previous["timestamp"])
            t2 = db._parse_timestamp(row["timestamp"])
            if not t1 or not t2:
                continue
            elapsed_minutes = (t2 - t1).total_seconds() / 60.0
            if elapsed_minutes < 30.0 or elapsed_minutes > 360.0:
                continue
            distance = db.haversine_km(
                float(previous["latitude"]),
                float(previous["longitude"]),
                float(row["latitude"]),
                float(row["longitude"]),
            )
            if distance < 10.0 or distance > 300.0:
                continue
            gaps.append((distance, call, {
                "type": "possible_coverage_gap",
                "title": "Possível trecho de baixa cobertura",
                "callsign": call,
                "detail": f"Intervalo de {elapsed_minutes:.0f} min entre posições separadas por {distance:.1f} km; requer validação antes de concluir que há sombra RF.",
                "evidence": "baixa",
                "latitude": (float(previous["latitude"]) + float(row["latitude"])) / 2.0,
                "longitude": (float(previous["longitude"]) + float(row["longitude"])) / 2.0,
            }))
        gaps.sort(key=lambda value: value[0], reverse=True)
        suggestions.extend(item for _distance, _call, item in gaps[:4])

    return suggestions[: max(1, min(int(limit or 12), 50))]


def manual_conversation_stats(hours: int = 0, limit: int = 20) -> list[dict[str, Any]]:
    """Rank stations by human APRS message interactions, excluding automated traffic."""
    hours = int(hours or 0)
    params: list[Any] = []
    where = [
        "message_type='message'",
        "COALESCE(retry_count,0)=0",
        "TRIM(COALESCE(message,'')) <> ''",
    ]
    if hours > 0:
        hours = max(1, min(hours, 24 * 30))
        cutoff = (datetime.now(timezone.utc) - timedelta(hours=hours)).isoformat(timespec="seconds")
        where.append("timestamp >= ?")
        params.append(cutoff)

    cfg = db.get_config()
    own_base = str(cfg.get("callsign") or "").upper().strip()
    own_ssid = str(cfg.get("ssid") or "").strip()
    own_call = own_base
    if own_base and own_ssid and own_ssid not in {"0", "None", "none"}:
        own_call = f"{own_base}-{own_ssid}"

    callsign_re = re.compile(r"^[A-Z0-9]{1,6}(?:-[A-Z0-9]{1,2})?$")
    reserved_targets = {
        "CQ", "ALL", "APRS", "BEACON", "BLN", "NWS", "SKY", "WX",
    }
    auto_patterns = (
        re.compile(r"^\s*\?", re.IGNORECASE),
        re.compile(r"^\s*(?:ACK|REJ)[A-Z0-9]{1,5}\s*$", re.IGNORECASE),
        re.compile(r"^\s*DIRECTS=", re.IGNORECASE),
        re.compile(r"(?:^|\s)[A-Z0-9-]*_?HEARD:", re.IGNORECASE),
        re.compile(r"^\s*[A-Z0-9-]+>[^:]+:\s*$", re.IGNORECASE),
    )

    with db.connection() as conn:
        rows = conn.execute(
            f"""
            SELECT id,direction,from_call,to_call,message,msg_id,message_group_id,
                   part_index,part_count,retry_count,timestamp
            FROM messages
            WHERE {" AND ".join(where)}
            ORDER BY timestamp ASC, id ASC
            """,
            params,
        ).fetchall()

    counts: dict[str, dict[str, Any]] = {}
    seen: set[str] = set()
    for row in rows:
        source = str(row["from_call"] or "").upper().strip()
        target = str(row["to_call"] or "").upper().strip()
        message = str(row["message"] or "").strip()
        if not callsign_re.fullmatch(source) or not callsign_re.fullmatch(target):
            continue
        if target in reserved_targets or source in reserved_targets:
            continue
        if any(pattern.search(message) for pattern in auto_patterns):
            continue

        group_id = str(row["message_group_id"] or "").strip()
        msg_id = str(row["msg_id"] or "").strip()
        direction = str(row["direction"] or "").lower().strip()
        if group_id:
            unique_key = f"group:{direction}:{source}:{target}:{group_id}"
        elif msg_id:
            unique_key = f"msg:{direction}:{source}:{target}:{msg_id}"
        else:
            unique_key = (
                f"text:{direction}:{source}:{target}:"
                f"{message.casefold()}:{str(row['timestamp'] or '')}"
            )
        if unique_key in seen:
            continue
        seen.add(unique_key)

        for call, sent_delta, recv_delta, peer in (
            (source, 1, 0, target),
            (target, 0, 1, source),
        ):
            if own_call and call == own_call:
                continue
            item = counts.setdefault(call, {
                "callsign": call,
                "interactions": 0,
                "sent": 0,
                "received": 0,
                "peers": set(),
            })
            item["interactions"] += 1
            item["sent"] += sent_delta
            item["received"] += recv_delta
            item["peers"].add(peer)

    total_participations = sum(int(item["interactions"]) for item in counts.values())
    result: list[dict[str, Any]] = []
    for item in counts.values():
        interactions = int(item["interactions"])
        result.append({
            "callsign": item["callsign"],
            "interactions": interactions,
            "sent": int(item["sent"]),
            "received": int(item["received"]),
            "peers": len(item["peers"]),
            "percent": round(interactions * 100.0 / total_participations, 1) if total_participations else 0.0,
        })
    result.sort(key=lambda item: (-int(item["interactions"]), str(item["callsign"])))
    for index, item in enumerate(result[: max(1, min(int(limit or 20), 100))], start=1):
        item["rank"] = index
    return result[: max(1, min(int(limit or 20), 100))]


def topology_stats(hours: int = 0, *, include_routes: bool = True) -> dict[str, Any]:
    """Resumo agregado da topologia observada para diagnóstico rápido.

    include_routes=False permite que a interface carregue os indicadores leves
    antes dos Recordes RF, que dependem da reconstrução do grafo histórico.
    """
    stats_started = time.monotonic()
    hours = int(hours or 0)
    complete = hours <= 0
    params: list[Any] = []
    time_filter = ""
    cutoff: str | None = None
    if not complete:
        hours = max(1, min(hours, 24 * 30))
        cutoff = (datetime.now(timezone.utc) - timedelta(hours=hours)).isoformat(timespec="seconds")
        time_filter = "AND last_seen >= ?"
        params = [cutoff]
    stale_threshold = (datetime.now(timezone.utc) - timedelta(hours=(24 if complete else hours))).isoformat(timespec="seconds")
    with db.connection() as conn:
        digis = [dict(r) for r in conn.execute(
            f"""
            SELECT target AS callsign, SUM(packet_count) AS packets, MAX(last_seen) AS last_seen
            FROM topology_edges
            WHERE kind='rf' AND igate IS NULL {time_filter}
            GROUP BY target ORDER BY packets DESC, callsign LIMIT 20
            """, params
        ).fetchall()]
        igates = [dict(r) for r in conn.execute(
            f"""
            SELECT igate AS callsign, SUM(packet_count) AS packets, MAX(last_seen) AS last_seen
            FROM topology_edges
            WHERE igate IS NOT NULL {time_filter}
            GROUP BY igate ORDER BY packets DESC, callsign LIMIT 20
            """, params
        ).fetchall()]

        # Exclui qualquer indicativo já observado como infraestrutura, mesmo que
        # a função de digi/IGate não tenha aparecido novamente no período atual.
        infrastructure_rows = conn.execute(
            """
            SELECT DISTINCT callsign
            FROM (
                SELECT UPPER(TRIM(target)) AS callsign
                FROM topology_edges
                WHERE kind='rf' AND igate IS NULL
                UNION
                SELECT UPPER(TRIM(igate)) AS callsign
                FROM topology_edges
                WHERE igate IS NOT NULL
            )
            WHERE callsign IS NOT NULL AND callsign <> ''
            """
        ).fetchall()
        excluded_set = {
            str(r["callsign"] or "").upper().strip()
            for r in infrastructure_rows
            if r["callsign"]
        }

        # Também classifica pelo próprio pacote mais recente da estação. Isso
        # elimina iGates/digis que ainda não apareceram como alvo de um enlace
        # no banco de topologia, evitando que sejam misturados no ranking.
        station_meta: dict[str, dict[str, Any]] = {}
        station_last_heard: dict[str, str] = {}
        for station_row in conn.execute(
            "SELECT callsign,raw,info,symbol,last_heard FROM stations"
        ).fetchall():
            call = str(station_row["callsign"] or "").upper().strip()
            if not call:
                continue
            meta = db.aprs_map_device_metadata(
                str(station_row["raw"] or ""),
                str(station_row["info"] or ""),
                str(station_row["symbol"] or ""),
            )
            station_meta[call] = meta
            station_last_heard[call] = str(station_row["last_heard"] or "")
            if str(meta.get("map_role") or "") in {"digi", "igate"}:
                excluded_set.add(call)

        excluded_calls = sorted(call for call in excluded_set if call)

        active_clauses = [
            "p.from_call IS NOT NULL",
            "TRIM(p.from_call) <> ''",
            "LOWER(COALESCE(p.packet_format,'')) NOT LIKE 'telemetry%'",
        ]
        active_params: list[Any] = []
        if cutoff:
            active_clauses.append("p.timestamp >= ?")
            active_params.append(cutoff)
        if excluded_calls:
            placeholders = ",".join("?" for _ in excluded_calls)
            active_clauses.append(f"UPPER(TRIM(p.from_call)) NOT IN ({placeholders})")
            active_params.extend(excluded_calls)

        active_rows = conn.execute(
            f"""
            SELECT UPPER(TRIM(p.from_call)) AS callsign,
                   COUNT(*) AS packets,
                   SUM(CASE WHEN UPPER(COALESCE(p.medium,'APRS-IS'))='RF' THEN 1 ELSE 0 END) AS rf_packets,
                   SUM(CASE WHEN UPPER(COALESCE(p.medium,'APRS-IS'))='APRS-IS' THEN 1 ELSE 0 END) AS aprsis_packets,
                   MAX(p.timestamp) AS last_seen
            FROM packets p
            WHERE {" AND ".join(active_clauses)}
            GROUP BY UPPER(TRIM(p.from_call))
            ORDER BY packets DESC, callsign
            """,
            active_params,
        ).fetchall()
        eligible_packets = sum(int(r["packets"] or 0) for r in active_rows)
        active_stations = []
        for rank, row in enumerate(active_rows[:20], start=1):
            packet_count = int(row["packets"] or 0)
            active_stations.append({
                "rank": rank,
                "callsign": row["callsign"],
                "packets": packet_count,
                "rf_packets": int(row["rf_packets"] or 0),
                "aprsis_packets": int(row["aprsis_packets"] or 0),
                "percent": round((packet_count * 100.0 / eligible_packets), 1) if eligible_packets else 0.0,
                "last_seen": row["last_seen"],
            })

        stale = [dict(r) for r in conn.execute(
            """
            SELECT source,target,kind,packet_count,last_seen
            FROM topology_edges
            WHERE last_seen < ?
            ORDER BY last_seen DESC LIMIT 50
            """, (stale_threshold,)
        ).fetchall()]
        totals = conn.execute(
            f"SELECT COUNT(*) AS edges, COALESCE(SUM(packet_count),0) AS packets FROM topology_edges WHERE 1=1 {time_filter}",
            params,
        ).fetchone()
    component_started = time.monotonic()
    manual_rows = [
        item for item in db.manual_conversation_stats(0 if complete else hours, limit=100)
        if str(item.get("callsign") or "").upper().strip() not in excluded_set
    ]
    manual_ms = (time.monotonic() - component_started) * 1000.0
    if manual_ms >= 250:
        diag.log_event("topology_stats_component", component="manual_conversations", hours=0 if complete else hours, duration_ms=round(manual_ms, 1))
    manual_by_call = {
        str(item.get("callsign") or "").upper().strip(): item
        for item in manual_rows
        if str(item.get("callsign") or "").strip()
    }
    active_by_call = {
        str(row["callsign"] or "").upper().strip(): row
        for row in active_rows
        if str(row["callsign"] or "").strip()
    }

    station_calls = sorted(set(active_by_call) | set(manual_by_call))
    station_rankings: list[dict[str, Any]] = []
    for call in station_calls:
        if call in excluded_set:
            continue
        active = active_by_call.get(call)
        manual = manual_by_call.get(call) or {}
        packets = int(active["packets"] or 0) if active is not None else 0
        rf_packets = int(active["rf_packets"] or 0) if active is not None else 0
        aprsis_packets = int(active["aprsis_packets"] or 0) if active is not None else 0
        interactions = int(manual.get("interactions") or 0)
        meta = station_meta.get(call) or {}
        application = str(
            meta.get("map_family_label")
            or meta.get("device_model")
            or meta.get("device_class")
            or ""
        ).strip()
        last_seen = (
            str(active["last_seen"] or "") if active is not None
            else str(station_last_heard.get(call) or "")
        )
        station_rankings.append({
            "callsign": call,
            "packets": packets,
            "rf_packets": rf_packets,
            "aprsis_packets": aprsis_packets,
            "media": (
                "RF + APRS-IS" if rf_packets and aprsis_packets
                else "RF" if rf_packets
                else "APRS-IS" if aprsis_packets
                else ""
            ),
            "interactions": interactions,
            "sent": int(manual.get("sent") or 0),
            "received": int(manual.get("received") or 0),
            "peers": int(manual.get("peers") or 0),
            "last_seen": last_seen,
            "application": application,
        })

    station_rankings.sort(
        key=lambda item: (
            -int(item.get("packets") or 0),
            -int(item.get("interactions") or 0),
            str(item.get("callsign") or ""),
        )
    )
    for rank, item in enumerate(station_rankings[:50], start=1):
        item["rank"] = rank
    station_rankings = station_rankings[:50]

    component_started = time.monotonic()
    problem_stations = db.station_problem_stats(0 if complete else hours)
    problem_ms = (time.monotonic() - component_started) * 1000.0
    if problem_ms >= 250:
        diag.log_event("topology_stats_component", component="problem_stations", hours=0 if complete else hours, duration_ms=round(problem_ms, 1))

    component_started = time.monotonic()
    improvement_suggestions = db.network_improvement_suggestions(0 if complete else hours)
    improvements_ms = (time.monotonic() - component_started) * 1000.0
    if improvements_ms >= 250:
        diag.log_event("topology_stats_component", component="improvement_suggestions", hours=0 if complete else hours, duration_ms=round(improvements_ms, 1))

    component_started = time.monotonic()
    client_versions = db.client_version_stats(0 if complete else hours)
    client_versions_ms = (time.monotonic() - component_started) * 1000.0
    if client_versions_ms >= 250:
        diag.log_event("topology_stats_component", component="client_versions", hours=0 if complete else hours, duration_ms=round(client_versions_ms, 1))

    route_records: list[dict[str, Any]] = []
    route_ms = 0.0
    if include_routes:
        component_started = time.monotonic()
        route_records = db.list_rf_route_records(0 if complete else hours, limit=10, max_hops=6)
        route_ms = (time.monotonic() - component_started) * 1000.0
        if route_ms >= 250:
            diag.log_event("topology_stats_component", component="rf_route_records", hours=0 if complete else hours, duration_ms=round(route_ms, 1))

    total_ms = (time.monotonic() - stats_started) * 1000.0
    if total_ms >= 250:
        diag.log_event(
            "topology_stats_total",
            hours=0 if complete else hours,
            include_routes=bool(include_routes),
            duration_ms=round(total_ms, 1),
        )

    return {
        "hours": 0 if complete else hours,
        "complete": complete,
        "edges": int(totals["edges"] or 0),
        "packets": int(totals["packets"] or 0),
        "active_stations": active_stations,
        "active_station_packets": eligible_packets,
        "manual_conversations": manual_rows[:20],
        "station_rankings": station_rankings,
        "digipeaters": digis,
        "igates": igates,
        "recently_disappeared": stale,
        "problem_stations": problem_stations,
        "improvement_suggestions": improvement_suggestions,
        "rf_route_records": route_records,
        "rf_route_records_deferred": not include_routes,
        "client_versions": client_versions,
    }


def topology_timeline(hours: int = 0, limit: int = 2500) -> list[dict[str, Any]]:
    hours = int(hours or 0)
    limit = max(100, min(int(limit or 2500), 20000))
    params: list[Any] = []
    where = ""
    if hours > 0:
        hours = max(1, min(hours, 24 * 30))
        cutoff = (datetime.now(timezone.utc) - timedelta(hours=hours)).isoformat(timespec="seconds")
        where = "AND e.timestamp >= ?"
        params.append(cutoff)
    params.append(limit)
    with db.connection() as conn:
        rows = conn.execute(
            f"""
            SELECT e.timestamp,e.source,e.target,e.kind,
                   s1.latitude AS source_lat,s1.longitude AS source_lon,
                   s2.latitude AS target_lat,s2.longitude AS target_lon
            FROM topology_events e
            JOIN stations s1 ON s1.callsign = e.source
            JOIN stations s2 ON s2.callsign = e.target
            WHERE s1.latitude IS NOT NULL AND s1.longitude IS NOT NULL
              AND s2.latitude IS NOT NULL AND s2.longitude IS NOT NULL
              {where}
            ORDER BY e.timestamp ASC, e.id ASC
            LIMIT ?
            """,
            params,
        ).fetchall()
    return [dict(r) for r in rows]


def topology_period_comparison(hours: int = 0) -> dict[str, Any]:
    hours = int(hours or 0)
    with db.connection() as conn:
        if hours <= 0:
            total = int(conn.execute("SELECT COUNT(*) FROM topology_events").fetchone()[0])
            return {
                "hours": 0,
                "complete": True,
                "current_events": total,
                "previous_events": 0,
                "delta": 0,
                "percent": None,
            }

        hours = max(1, min(hours, 24 * 30))
        now = datetime.now(timezone.utc)
        current_start = (now - timedelta(hours=hours)).isoformat(timespec="seconds")
        previous_start = (now - timedelta(hours=hours * 2)).isoformat(timespec="seconds")
        now_iso = now.isoformat(timespec="seconds")
        current = int(conn.execute(
            "SELECT COUNT(*) FROM topology_events WHERE timestamp >= ? AND timestamp <= ?",
            (current_start, now_iso),
        ).fetchone()[0])
        previous = int(conn.execute(
            "SELECT COUNT(*) FROM topology_events WHERE timestamp >= ? AND timestamp < ?",
            (previous_start, current_start),
        ).fetchone()[0])
    delta = current - previous
    pct = None if previous == 0 else round((delta / previous) * 100.0, 1)
    return {"hours": hours, "complete": False, "current_events": current, "previous_events": previous, "delta": delta, "percent": pct}
