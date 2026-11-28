from __future__ import annotations

"""v1.14.19 — correção espaço-temporal de topologia RF.

Este módulo é um overlay de compatibilidade sobre database.py. Ele mantém as
APIs existentes, mas passa a tratar cada enlace RF como um evento com posição
histórica e timestamp. Isso impede que um digi/tracker móvel conecte, no mesmo
caminho lógico, redes que visitou em momentos e locais diferentes.
"""

from bisect import bisect_left, bisect_right
from datetime import datetime, timedelta, timezone
import threading
import time
from typing import Any

from . import database as db
from . import diagnostics as diag
from . import rf_coverage


EVENT_POSITION_MAX_AGE_HOURS = 12.0
# Distância máxima entre o último ponto do tracklog e a posição atual para considerar a estação parada.
FIXED_STATION_MATCH_KM = 0.1
ROUTE_TEMPORAL_WINDOW_MINUTES = 30.0
SHARED_NODE_COMPATIBILITY_KM = 25.0
ROUTE_EVENT_SAMPLE_LIMIT = 160
ROUTE_EVENT_BEAM_WIDTH = 24
INFERRED_LONG_HOP_KM = 250.0
GRAPH_CACHE_SECONDS = 20.0

# v1.14.24 — o ranking de Recordes RF usa uma busca incremental. A versão
# anterior recalculava toda a compatibilidade espaço-temporal a cada extensão
# de caminho, levando dezenas de segundos ou minutos em bases reais.
RF_RECORDS_CACHE_SECONDS = 90.0
RF_RECORD_EVENT_REPRESENTATIVES = 24
RF_RECORD_STATE_BEAM = 5
RF_RECORD_MAX_EXPANSIONS_PER_SOURCE = 1400
RF_RECORD_DEFAULT_DEADLINE_SECONDS = 45.0
# #86: métrica do ranking. "direct" = distância entre as estações extremas;
# "path" = percurso total (soma das distâncias dos saltos).
RF_RECORD_METRICS = ("direct", "path")


def _normalize_record_metric(metric: Any) -> str:
    value = str(metric or "direct").strip().lower()
    return value if value in RF_RECORD_METRICS else "direct"


def _record_chain_distance(path, events, graph) -> float | None:
    """Soma das distâncias dos saltos usando as posições de cada evento."""
    total = 0.0
    for (a, b), event in zip(zip(path, path[1:]), events):
        edge = graph.get(a, {}).get(b)
        if not edge:
            return None
        pos_a = _event_position(a, edge, event)
        pos_b = _event_position(b, edge, event)
        if pos_a is None or pos_b is None:
            return None
        total += db.haversine_km(*pos_a, *pos_b)
    return total

_graph_cache_lock = threading.RLock()
_graph_cache: dict[tuple[float, str], tuple[float, tuple[dict[str, dict[str, dict[str, Any]]], dict[str, tuple[float, float]]]]] = {}
_graph_builds: dict[tuple[float, str], threading.Event] = {}
_graph_build_errors: dict[tuple[float, str], BaseException] = {}

_rf_records_cache_lock = threading.RLock()
_rf_records_cache: dict[tuple[float, int, int, int, str, str], tuple[float, list[dict[str, Any]]]] = {}
_rf_records_builds: dict[tuple[float, int, int, int, str, str], threading.Event] = {}
_rf_records_errors: dict[tuple[float, int, int, int, str, str], BaseException] = {}


def _parse_dt(value: Any) -> datetime | None:
    text = str(value or "").strip()
    if not text:
        return None
    try:
        if text.endswith("Z"):
            text = text[:-1] + "+00:00"
        parsed = datetime.fromisoformat(text)
        if parsed.tzinfo is None:
            parsed = parsed.replace(tzinfo=timezone.utc)
        return parsed.astimezone(timezone.utc)
    except (TypeError, ValueError):
        return None


def _invalidate_graph_cache() -> None:
    """Mantém uma pequena janela de cache mesmo durante ingestão APRS contínua.

    Antes, cada pacote novo limpava o cache imediatamente. Em tráfego ativo isso
    fazia várias requisições reconstruírem o mesmo grafo quase ao mesmo tempo.
    Entradas expiram por TTL; dados novos aparecem em até GRAPH_CACHE_SECONDS.
    """
    cutoff = time.monotonic() - GRAPH_CACHE_SECONDS
    with _graph_cache_lock:
        stale = [key for key, value in _graph_cache.items() if value[0] < cutoff]
        for key in stale:
            _graph_cache.pop(key, None)


def _position_at_event_conn(
    conn: Any,
    callsign: str,
    timestamp: str,
) -> tuple[float, float] | None:
    """Retorna a posição mais próxima do instante do evento, nunca a atual."""
    call = str(callsign or "").upper().strip()
    when = _parse_dt(timestamp)
    if not call or when is None:
        return None

    before = conn.execute(
        """SELECT timestamp,latitude,longitude
           FROM tracks
           WHERE UPPER(TRIM(callsign))=? AND timestamp<=?
           ORDER BY timestamp DESC,id DESC LIMIT 1""",
        (call, timestamp),
    ).fetchone()
    after = conn.execute(
        """SELECT timestamp,latitude,longitude
           FROM tracks
           WHERE UPPER(TRIM(callsign))=? AND timestamp>?
           ORDER BY timestamp ASC,id ASC LIMIT 1""",
        (call, timestamp),
    ).fetchone()

    candidates: list[tuple[float, Any]] = []
    for row in (before, after):
        if row is None or not db._valid_geo_position(row["latitude"], row["longitude"]):
            continue
        observed_at = _parse_dt(row["timestamp"])
        if observed_at is None:
            continue
        candidates.append((abs((observed_at - when).total_seconds()) / 3600.0, row))
    if not candidates:
        return None

    age_hours, row = min(candidates, key=lambda item: item[0])
    if age_hours > EVENT_POSITION_MAX_AGE_HOURS:
        # v1.14.57: o tracklog só ganha ponto novo quando a estação se desloca
        # >= 10 m. Estação fixa fica com um único ponto, do dia em que foi
        # ouvida pela primeira vez; após 12 h nenhum enlace novo dela tinha
        # posição e o mapa perdia digis/iGates fixos. Se a posição atual da
        # estação continua igual ao último ponto antes do evento, ela não se
        # moveu nesse intervalo e esse ponto vale.
        if before is not None and _still_at(conn, call, before):
            return float(before["latitude"]), float(before["longitude"])
        return None
    return float(row["latitude"]), float(row["longitude"])


def _still_at(conn: Any, call: str, track_row: Any) -> bool:
    """A posição atual da estação coincide com este ponto do tracklog?"""
    if not db._valid_geo_position(track_row["latitude"], track_row["longitude"]):
        return False
    station = conn.execute(
        "SELECT latitude,longitude FROM stations WHERE UPPER(TRIM(callsign))=? LIMIT 1",
        (call,),
    ).fetchone()
    if station is None or not db._valid_geo_position(station["latitude"], station["longitude"]):
        return False
    return db.haversine_km(float(station["latitude"]), float(station["longitude"]),
                           float(track_row["latitude"]), float(track_row["longitude"])) <= FIXED_STATION_MATCH_KM


def _backfill_fixed_station_geometry(conn: Any) -> int:
    """Uma vez: preenche a posição de estações fixas nos eventos gravados sem ela."""
    key = "v1.14.57-fixed-station-event-geometry"
    if conn.execute("SELECT 1 FROM schema_migrations_v1419 WHERE migration_key=?", (key,)).fetchone():
        return 0
    started = time.monotonic()
    stations: dict[str, tuple[float, float]] = {}
    for row in conn.execute("SELECT callsign,latitude,longitude FROM stations"):
        if db._valid_geo_position(row["latitude"], row["longitude"]):
            stations[str(row["callsign"] or "").upper().strip()] = (float(row["latitude"]), float(row["longitude"]))
    timelines: dict[str, tuple[list[float], list[tuple[float, float]]]] = {}
    for row in conn.execute(
        """SELECT UPPER(TRIM(callsign)) AS callsign,timestamp,latitude,longitude FROM tracks
           WHERE latitude IS NOT NULL AND longitude IS NOT NULL
           ORDER BY UPPER(TRIM(callsign)),timestamp,id"""
    ):
        when = _parse_dt(row["timestamp"])
        if when is None or not db._valid_geo_position(row["latitude"], row["longitude"]):
            continue
        times, positions = timelines.setdefault(str(row["callsign"] or ""), ([], []))
        times.append(when.timestamp())
        positions.append((float(row["latitude"]), float(row["longitude"])))

    def fixed_position(call: str, epoch: float) -> tuple[float, float] | None:
        line = timelines.get(call)
        current = stations.get(call)
        if not line or current is None:
            return None
        index = bisect_right(line[0], epoch) - 1
        if index < 0:
            return None
        pos = line[1][index]
        return pos if db.haversine_km(*current, *pos) <= FIXED_STATION_MATCH_KM else None

    heatmap_ready = conn.execute(
        "SELECT 1 FROM schema_migrations_v112 WHERE migration_key=?", (rf_coverage.BACKFILL_KEY,)
    ).fetchone() is not None
    rows = conn.execute(
        """SELECT id,timestamp,source,target,kind,medium,evidence_level,raw,
                  source_lat,source_lon,target_lat,target_lon
             FROM topology_events
            WHERE source_lat IS NULL OR source_lon IS NULL OR target_lat IS NULL OR target_lon IS NULL"""
    ).fetchall()
    batch: list[tuple[Any, ...]] = []
    for row in rows:
        when = _parse_dt(row["timestamp"])
        if when is None:
            continue
        source = str(row["source"] or "").upper().strip()
        target = str(row["target"] or "").upper().strip()
        new_source = fixed_position(source, when.timestamp()) if row["source_lat"] is None or row["source_lon"] is None else None
        new_target = fixed_position(target, when.timestamp()) if row["target_lat"] is None or row["target_lon"] is None else None
        if not new_source and not new_target:
            continue
        batch.append((
            new_source[0] if new_source else None, new_source[1] if new_source else None,
            new_target[0] if new_target else None, new_target[1] if new_target else None,
            row["id"],
        ))
        # O mapa de calor já somou as pontas que tinham posição; soma só as novas.
        if heatmap_ready and str(row["kind"] or "").lower() == "rf" and not (
            row["raw"] and db.raw_aprs_position_issue(str(row["raw"]))
        ):
            direct = str(row["medium"] or "").upper() == "RF" and str(row["evidence_level"] or "").lower() == "direct"
            rf_coverage.record_event_conn(conn, str(row["timestamp"] or ""), source, target,
                                          new_source, new_target, direct=direct)
    conn.executemany(
        """UPDATE topology_events
              SET source_lat=COALESCE(source_lat,?), source_lon=COALESCE(source_lon,?),
                  target_lat=COALESCE(target_lat,?), target_lon=COALESCE(target_lon,?)
            WHERE id=?""",
        batch,
    )
    conn.execute("INSERT INTO schema_migrations_v1419(migration_key,applied_at) VALUES(?,?)",
                 (key, db.utc_now_iso()))
    diag.log_event("topology_fixed_geometry_backfill", events=len(batch), scanned=len(rows),
                   elapsed_ms=round((time.monotonic() - started) * 1000))
    return len(batch)


def _legacy_position_at_event_conn(
    conn: Any,
    callsign: str,
    timestamp: str,
) -> tuple[float, float] | None:
    """Posição histórica de fallback para aresta legada.

    Prioriza o tracklog mais próximo do timestamp da evidência. Somente usa a
    posição da tabela stations quando o last_heard também é temporalmente
    próximo do enlace, evitando transportar um tracker para outra região.
    """
    position = _position_at_event_conn(conn, callsign, timestamp)
    if position is not None:
        return position

    call = str(callsign or "").upper().strip()
    when = _parse_dt(timestamp)
    if not call or when is None:
        return None
    row = conn.execute(
        """SELECT last_heard,latitude,longitude
           FROM stations
           WHERE UPPER(TRIM(callsign))=?
           LIMIT 1""",
        (call,),
    ).fetchone()
    if row is None or not db._valid_geo_position(row["latitude"], row["longitude"]):
        return None
    heard = _parse_dt(row["last_heard"])
    if heard is None:
        return None
    if abs((heard - when).total_seconds()) > EVENT_POSITION_MAX_AGE_HOURS * 3600.0:
        return None
    return float(row["latitude"]), float(row["longitude"])


def _ensure_schema_and_backfill() -> int:
    """Adiciona geometria/evidência aos eventos antigos e executa uma única vez."""
    with db.connection() as conn:
        columns = {row["name"] for row in conn.execute("PRAGMA table_info(topology_events)").fetchall()}
        for column, ddl in (
            ("medium", "TEXT"),
            ("evidence_level", "TEXT"),
            ("source_lat", "REAL"),
            ("source_lon", "REAL"),
            ("target_lat", "REAL"),
            ("target_lon", "REAL"),
            ("raw", "TEXT"),
            ("rx_fingerprint", "TEXT"),
        ):
            if column not in columns:
                conn.execute(f"ALTER TABLE topology_events ADD COLUMN {column} {ddl}")

        conn.execute(
            """CREATE INDEX IF NOT EXISTS idx_topology_events_pair_time
               ON topology_events(source,target,kind,timestamp DESC)"""
        )
        conn.execute(
            """CREATE TABLE IF NOT EXISTS schema_migrations_v1419 (
                   migration_key TEXT PRIMARY KEY,
                   applied_at TEXT NOT NULL
               )"""
        )
        key = "v1.14.19-topology-event-spacetime"
        if conn.execute(
            "SELECT 1 FROM schema_migrations_v1419 WHERE migration_key=?",
            (key,),
        ).fetchone():
            return 0

        track_rows = conn.execute(
            """SELECT UPPER(TRIM(callsign)) AS callsign,timestamp,latitude,longitude
               FROM tracks
               WHERE latitude IS NOT NULL AND longitude IS NOT NULL
               ORDER BY UPPER(TRIM(callsign)),timestamp,id"""
        ).fetchall()
        timelines: dict[str, dict[str, list[Any]]] = {}
        for row in track_rows:
            call = str(row["callsign"] or "")
            when = _parse_dt(row["timestamp"])
            if not call or when is None or not db._valid_geo_position(row["latitude"], row["longitude"]):
                continue
            bucket = timelines.setdefault(call, {"times": [], "positions": []})
            bucket["times"].append(when.timestamp())
            bucket["positions"].append((float(row["latitude"]), float(row["longitude"])))

        edge_rows = conn.execute(
            """SELECT source,target,kind,rf_transport_count,rf_path_count
               FROM topology_edges"""
        ).fetchall()
        evidence: dict[tuple[str, str, str], str] = {}
        for row in edge_rows:
            kind = str(row["kind"] or "").lower()
            direct = int(row["rf_transport_count"] or 0)
            inferred = int(row["rf_path_count"] or 0)
            level = "internet" if kind == "igate" else (
                "direct" if direct > 0 and inferred <= 0 else
                "inferred" if inferred > 0 and direct <= 0 else
                "legacy"
            )
            evidence[(
                str(row["source"] or "").upper().strip(),
                str(row["target"] or "").upper().strip(),
                kind,
            )] = level

        def nearest(call: str, epoch: float) -> tuple[float, float] | None:
            bucket = timelines.get(call)
            if not bucket:
                return None
            times = bucket["times"]
            positions = bucket["positions"]
            index = bisect_left(times, epoch)
            candidates: list[int] = []
            if index < len(times):
                candidates.append(index)
            if index > 0:
                candidates.append(index - 1)
            if not candidates:
                return None
            best = min(candidates, key=lambda idx: abs(times[idx] - epoch))
            if abs(times[best] - epoch) > EVENT_POSITION_MAX_AGE_HOURS * 3600.0:
                return None
            return positions[best]

        rows = conn.execute(
            """SELECT id,timestamp,source,target,kind
               FROM topology_events
               WHERE source_lat IS NULL OR source_lon IS NULL
                  OR target_lat IS NULL OR target_lon IS NULL
                  OR evidence_level IS NULL
               ORDER BY id"""
        ).fetchall()

        updated = 0
        batch: list[tuple[Any, ...]] = []
        for row in rows:
            when = _parse_dt(row["timestamp"])
            if when is None:
                continue
            source = str(row["source"] or "").upper().strip()
            target = str(row["target"] or "").upper().strip()
            kind = str(row["kind"] or "").lower()
            source_pos = nearest(source, when.timestamp())
            target_pos = nearest(target, when.timestamp())
            level = evidence.get((source, target, kind), "legacy" if kind == "rf" else "internet")
            medium = "RF" if level == "direct" else ("APRS-IS" if level in {"inferred", "internet"} else None)
            batch.append((
                medium,
                level,
                source_pos[0] if source_pos else None,
                source_pos[1] if source_pos else None,
                target_pos[0] if target_pos else None,
                target_pos[1] if target_pos else None,
                row["id"],
            ))
            if len(batch) >= 5000:
                conn.executemany(
                    """UPDATE topology_events
                       SET medium=COALESCE(medium,?),
                           evidence_level=COALESCE(evidence_level,?),
                           source_lat=COALESCE(source_lat,?),
                           source_lon=COALESCE(source_lon,?),
                           target_lat=COALESCE(target_lat,?),
                           target_lon=COALESCE(target_lon,?)
                       WHERE id=?""",
                    batch,
                )
                updated += len(batch)
                batch.clear()
        if batch:
            conn.executemany(
                """UPDATE topology_events
                   SET medium=COALESCE(medium,?),
                       evidence_level=COALESCE(evidence_level,?),
                       source_lat=COALESCE(source_lat,?),
                       source_lon=COALESCE(source_lon,?),
                       target_lat=COALESCE(target_lat,?),
                       target_lon=COALESCE(target_lon,?)
                   WHERE id=?""",
                batch,
            )
            updated += len(batch)

        conn.execute(
            "INSERT INTO schema_migrations_v1419(migration_key,applied_at) VALUES(?,?)",
            (key, db.utc_now_iso()),
        )
    diag.log_event("topology_spacetime_backfill", events=updated)
    _invalidate_graph_cache()
    return updated


def _record_topology_from_raw_conn(conn: Any, raw: str, medium: str = "APRS-IS") -> bool:
    observed_medium = str(medium or "APRS-IS").upper().strip()
    if observed_medium not in {"RF", "APRS-IS"}:
        observed_medium = "APRS-IS"
    _source, edges = db._observed_topology_edges(raw, observed_medium)
    if not edges:
        return False
    now = db.utc_now_iso()
    source_covered = False

    for edge_source, target, kind, edge_igate in edges:
        rf_transport = 1 if observed_medium == "RF" and kind == "rf" else 0
        rf_path = 1 if observed_medium != "RF" and kind == "rf" else 0
        internet_confirmed = 1 if observed_medium == "APRS-IS" and kind == "igate" else 0
        conn.execute(
            """INSERT INTO topology_edges(
                   source,target,kind,packet_count,first_seen,last_seen,igate,
                   rf_transport_count,rf_path_count,internet_confirmed_count
               ) VALUES(?,?,?,1,?,?,?,?,?,?)
               ON CONFLICT(source,target,kind) DO UPDATE SET
                   packet_count=topology_edges.packet_count+1,
                   last_seen=excluded.last_seen,
                   igate=COALESCE(excluded.igate,topology_edges.igate),
                   rf_transport_count=topology_edges.rf_transport_count+excluded.rf_transport_count,
                   rf_path_count=topology_edges.rf_path_count+excluded.rf_path_count,
                   internet_confirmed_count=topology_edges.internet_confirmed_count+excluded.internet_confirmed_count""",
            (
                edge_source, target, kind, now, now, edge_igate,
                rf_transport, rf_path, internet_confirmed,
            ),
        )
        source_pos = _position_at_event_conn(conn, edge_source, now)
        target_pos = _position_at_event_conn(conn, target, now)
        evidence_level = (
            "internet" if kind == "igate" else
            "direct" if observed_medium == "RF" else
            "inferred"
        )
        conn.execute(
            """INSERT INTO topology_events(
                   timestamp,source,target,kind,medium,evidence_level,
                   source_lat,source_lon,target_lat,target_lon,raw,rx_fingerprint
               ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)""",
            (
                now, edge_source, target, kind, observed_medium, evidence_level,
                source_pos[0] if source_pos else None,
                source_pos[1] if source_pos else None,
                target_pos[0] if target_pos else None,
                target_pos[1] if target_pos else None,
                str(raw or ""),
                db._packet_reception_fingerprint(raw, edge_source),
            ),
        )
        if kind == "rf":
            rf_coverage.record_event_conn(conn, now, edge_source, target, source_pos, target_pos,
                                          direct=evidence_level == "direct")
            if edge_source == _source and source_pos is not None:
                source_covered = True

    if db._retention_due("topology_events", len(edges)):
        deleted = db._trim_history_table(conn, "topology_events", db.TOPOLOGY_EVENT_RETENTION)
        if deleted:
            diag.log_event("retention_sweep", table="topology_events", deleted=deleted)
    _invalidate_graph_cache()
    return source_covered


def _process_received_packet(
    raw: str,
    parsed: dict[str, Any],
    from_call: str | None = None,
    packet_format: str | None = None,
    *,
    medium: str = "APRS-IS",
) -> None:
    """Persiste primeiro a posição do remetente e depois congela o evento RF."""
    started = time.monotonic()
    issue = db.raw_aprs_position_issue(raw)
    if issue:
        parsed = dict(parsed or {})
        parsed.pop("latitude", None)
        parsed.pop("longitude", None)
        diag.log_event("aprs_raw_position_rejected", reason=issue, from_call=from_call or "")
    with db.connection() as conn:
        db._add_aprs_log_conn(conn, "RX", raw)
        db._record_packet_conn(conn, raw, from_call, packet_format, medium=medium)
        accepted_position = None
        if parsed and parsed.get("from"):
            accepted_position = db._upsert_station_conn(conn, parsed)
        if not issue:
            source_covered = _record_topology_from_raw_conn(conn, raw, medium)
            # A direct RF beacon has geographical evidence even without a
            # digipeater/path and therefore without a topology edge.
            if str(medium or "").upper() == "RF" and accepted_position and not source_covered:
                rf_coverage.record_direct_position_conn(
                    conn, db.utc_now_iso(), str(parsed["from"]), accepted_position,
                )
    if parsed and parsed.get("from"):
        db.invalidate_map_data_cache(drop_payload=False, coalesce=True)
    elapsed_ms = (time.monotonic() - started) * 1000.0
    if elapsed_ms >= 250:
        diag.log_event(
            "rx_transaction_slow",
            duration_ms=round(elapsed_ms, 1),
            from_call=from_call or "",
            packet_format=packet_format or "",
            medium=str(medium or "APRS-IS").upper(),
        )


def _route_graph(hours: float = 0):
    """Retorna o grafo RF com cache TTL e single-flight por período/banco.

    Se várias requisições perderem o cache simultaneamente, somente uma delas
    monta o grafo. As demais aguardam o mesmo resultado em vez de saturar todos
    os workers do servidor com reconstruções idênticas.
    """
    try:
        normalized_hours = float(hours or 0)
    except (TypeError, ValueError):
        normalized_hours = 0.0
    normalized_hours = max(0.25, min(normalized_hours, 24 * 30)) if normalized_hours > 0 else 0.0

    # Extensões/testes podem substituir a fonte legada de topologia. Nesse
    # cenário o cache normal não é válido, porque a função substituta pode
    # representar um snapshot diferente a cada chamada.
    if db.list_topology_edges is not _original_list_topology_edges:
        return _build_route_graph_uncached(normalized_hours)

    key = (normalized_hours, str(db.DB_PATH))
    started = time.monotonic()

    with _graph_cache_lock:
        cached = _graph_cache.get(key)
        if cached and started - cached[0] <= GRAPH_CACHE_SECONDS:
            return cached[1]
        waiter = _graph_builds.get(key)
        if waiter is None:
            waiter = threading.Event()
            _graph_builds[key] = waiter
            _graph_build_errors.pop(key, None)
            owner = True
        else:
            owner = False

    if not owner:
        wait_started = time.monotonic()
        waiter.wait(timeout=60.0)
        waited_ms = (time.monotonic() - wait_started) * 1000.0
        with _graph_cache_lock:
            cached = _graph_cache.get(key)
            error = _graph_build_errors.get(key)
        if cached:
            if waited_ms >= 250:
                diag.log_event(
                    "rf_route_graph_singleflight_wait",
                    hours=normalized_hours,
                    duration_ms=round(waited_ms, 1),
                )
            return cached[1]
        if error is not None:
            raise RuntimeError(f"Falha ao construir grafo RF: {error}") from error
        # Proteção caso o owner morra ou ultrapasse o timeout.
        diag.log_event(
            "rf_route_graph_singleflight_timeout",
            hours=normalized_hours,
            duration_ms=round(waited_ms, 1),
        )
        return _build_route_graph_uncached(normalized_hours)

    try:
        payload = _build_route_graph_uncached(normalized_hours)
        with _graph_cache_lock:
            _graph_cache[key] = (time.monotonic(), payload)
        elapsed_ms = (time.monotonic() - started) * 1000.0
        if elapsed_ms >= 250:
            diag.log_event(
                "rf_route_graph_build",
                hours=normalized_hours,
                duration_ms=round(elapsed_ms, 1),
                nodes=len(payload[0]),
            )
        return payload
    except BaseException as exc:
        with _graph_cache_lock:
            _graph_build_errors[key] = exc
        raise
    finally:
        with _graph_cache_lock:
            event = _graph_builds.pop(key, None)
            if event is not None:
                event.set()


def _rf_evidence_from_counts(direct_count: int, inferred_count: int) -> str:
    return (
        "direct" if direct_count > 0 and inferred_count <= 0 else
        "inferred" if inferred_count > 0 and direct_count <= 0 else
        "legacy"
    )


def _route_graph_cutoff(hours: float) -> str:
    return (datetime.now(timezone.utc) - timedelta(hours=hours)).isoformat(timespec="seconds")


def _route_graph_event_rows(hours: float):
    """Lê topology_events do período. Devolve None se o banco ainda é do modelo antigo."""
    params: list[Any] = []
    where = "WHERE te.kind='rf'"
    if hours > 0:
        where += " AND te.timestamp>=?"
        params.append(_route_graph_cutoff(hours))
    try:
        with db.connection() as conn:
            return conn.execute(
                f"""SELECT te.id,te.timestamp,te.source,te.target,te.medium,
                           te.evidence_level,te.source_lat,te.source_lon,
                           te.target_lat,te.target_lon,te.raw,te.rx_fingerprint,
                           e.rf_transport_count,e.rf_path_count
                    FROM topology_events te
                    LEFT JOIN topology_edges e
                      ON e.source=te.source AND e.target=te.target AND e.kind=te.kind
                    {where}
                    ORDER BY te.timestamp ASC,te.id ASC""",
                params,
            ).fetchall()
    except Exception as exc:
        # Compatibilidade com bancos/testes que ainda não executaram init_db().
        # O fallback conserva o comportamento legado sem afetar bancos já
        # migrados para o modelo espaço-temporal.
        if "no such table" in str(exc).lower() or "no such column" in str(exc).lower():
            return None
        raise


def _route_graph_event_from_row(row):
    """Converte uma linha de topology_events em ((a, b), evento), com a < b. None se inválida."""
    source = db._rf_route_callsign(row["source"])
    target = db._rf_route_callsign(row["target"])
    if not source or not target or source == target:
        return None
    if not (
        db._valid_geo_position(row["source_lat"], row["source_lon"])
        and db._valid_geo_position(row["target_lat"], row["target_lon"])
    ):
        return None
    when = _parse_dt(row["timestamp"])
    if when is None:
        return None
    a, b = sorted((source, target))
    if source == a:
        a_lat, a_lon = float(row["source_lat"]), float(row["source_lon"])
        b_lat, b_lon = float(row["target_lat"]), float(row["target_lon"])
    else:
        a_lat, a_lon = float(row["target_lat"]), float(row["target_lon"])
        b_lat, b_lon = float(row["source_lat"]), float(row["source_lon"])

    level = str(row["evidence_level"] or "").lower().strip()
    if level not in {"direct", "inferred", "legacy"}:
        level = _rf_evidence_from_counts(int(row["rf_transport_count"] or 0), int(row["rf_path_count"] or 0))

    return (a, b), {
        "id": int(row["id"]),
        "timestamp": str(row["timestamp"] or ""),
        "_epoch": when.timestamp(),
        "a_lat": a_lat,
        "a_lon": a_lon,
        "b_lat": b_lat,
        "b_lon": b_lon,
        "distance_km": round(db.haversine_km(a_lat, a_lon, b_lat, b_lon), 3),
        "evidence_level": level,
        "medium": str(row["medium"] or ""),
        "raw": str(row["raw"] or ""),
        "rx_fingerprint": str(row["rx_fingerprint"] or ""),
    }


def _merge_route_graph_event(merged, positions, position_seen, pair, event) -> None:
    a, b = pair
    item = merged.setdefault(pair, {
        "a": a,
        "b": b,
        "packet_count": 0,
        "first_seen": event["timestamp"],
        "last_seen": event["timestamp"],
        "distance_km": event["distance_km"],
        "classification_source": "RF observado",
        "rf_transport_count": 0,
        "rf_path_count": 0,
        "events": [],
    })
    item["events"].append(event)
    item["packet_count"] = int(item["packet_count"]) + 1
    item["first_seen"] = min(str(item["first_seen"]), event["timestamp"])
    item["last_seen"] = max(str(item["last_seen"]), event["timestamp"])
    item["distance_km"] = event["distance_km"]
    if event["evidence_level"] == "direct":
        item["rf_transport_count"] = int(item["rf_transport_count"]) + 1
    elif event["evidence_level"] == "inferred":
        item["rf_path_count"] = int(item["rf_path_count"]) + 1

    epoch = event["_epoch"]
    for call, lat, lon in ((a, event["a_lat"], event["a_lon"]), (b, event["b_lat"], event["b_lon"])):
        if epoch >= position_seen.get(call, float("-inf")):
            positions[call] = (lat, lon)
            position_seen[call] = epoch


def _add_legacy_route_graph_edges(merged, positions, hours: float) -> None:
    """v1.14.22: preserva enlaces RF históricos sem topology_events detalhados.

    Enlaces anteriores aos eventos, ou cuja geometria não pôde ser reconstruída,
    sumiriam da alcançabilidade do histórico completo sem esta ponte.
    """
    fallback_params: list[Any] = []
    fallback_where = "WHERE e.kind='rf'"
    if hours > 0:
        fallback_where += " AND e.last_seen>=?"
        fallback_params.append(_route_graph_cutoff(hours))

    with db.connection() as conn:
        legacy_rows = conn.execute(
            f"""SELECT e.source,e.target,e.packet_count,e.first_seen,e.last_seen,
                       e.rf_transport_count,e.rf_path_count
                FROM topology_edges e
                {fallback_where}
                ORDER BY e.last_seen ASC""",
            fallback_params,
        ).fetchall()

        for row in legacy_rows:
            source = db._rf_route_callsign(row["source"])
            target = db._rf_route_callsign(row["target"])
            if not source or not target or source == target:
                continue
            a, b = sorted((source, target))
            if (a, b) in merged:
                continue

            observed_at = str(row["last_seen"] or row["first_seen"] or "")
            source_pos = _legacy_position_at_event_conn(conn, source, observed_at)
            target_pos = _legacy_position_at_event_conn(conn, target, observed_at)
            if source_pos is None or target_pos is None:
                continue

            direct_count = int(row["rf_transport_count"] or 0)
            inferred_count = int(row["rf_path_count"] or 0)
            a_pos, b_pos = (source_pos, target_pos) if source == a else (target_pos, source_pos)
            when = _parse_dt(observed_at)
            event = {
                "id": 0,
                "timestamp": observed_at,
                "_epoch": when.timestamp() if when is not None else 0.0,
                "a_lat": a_pos[0],
                "a_lon": a_pos[1],
                "b_lat": b_pos[0],
                "b_lon": b_pos[1],
                "distance_km": round(db.haversine_km(*a_pos, *b_pos), 3),
                "evidence_level": _rf_evidence_from_counts(direct_count, inferred_count),
                "medium": "RF" if direct_count > 0 else "",
                "raw": "",
                "rx_fingerprint": "",
                "legacy_fallback": True,
            }
            merged[(a, b)] = {
                "a": a,
                "b": b,
                "packet_count": int(row["packet_count"] or 0),
                "first_seen": str(row["first_seen"] or observed_at),
                "last_seen": observed_at,
                "distance_km": event["distance_km"],
                "classification_source": "RF observado (legado reconstruído)",
                "rf_transport_count": direct_count,
                "rf_path_count": inferred_count,
                "events": [event],
                "legacy_fallback": True,
            }
            positions[source] = source_pos
            positions[target] = target_pos


def _build_route_graph_uncached(hours: float = 0):
    try:
        hours = float(hours or 0)
    except (TypeError, ValueError):
        hours = 0.0
    hours = max(0.25, min(hours, 24 * 30)) if hours > 0 else 0.0
    graph: dict[str, dict[str, dict[str, Any]]] = {}
    positions: dict[str, tuple[float, float]] = {}
    position_seen: dict[str, float] = {}
    merged: dict[tuple[str, str], dict[str, Any]] = {}

    rows = _route_graph_event_rows(hours)
    if rows is None:
        return _original_route_graph(hours)

    # Mesmo que topology_events esteja vazio, continue para o fallback de
    # topology_edges abaixo. Isso mantém enlaces históricos legados no período
    # Completo sem depender de uma migração perfeita dos eventos detalhados.
    for row in rows:
        parsed = _route_graph_event_from_row(row)
        if parsed is not None:
            _merge_route_graph_event(merged, positions, position_seen, *parsed)

    _add_legacy_route_graph_edges(merged, positions, hours)

    for (a, b), edge in merged.items():
        edge["events"].sort(key=lambda event: (float(event.get("_epoch") or 0.0), int(event.get("id") or 0)))
        if int(edge["rf_transport_count"]) > 0:
            edge["classification_source"] = "RF direto do transporte"
        elif int(edge["rf_path_count"]) > 0:
            edge["classification_source"] = "RF inferido do path"
        else:
            edge["classification_source"] = "RF observado (legado)"
        graph.setdefault(a, {})[b] = edge
        graph.setdefault(b, {})[a] = edge

    return graph, positions


def _event_epoch(event: dict[str, Any]) -> float | None:
    value = event.get("_epoch")
    if value is not None:
        try:
            return float(value)
        except (TypeError, ValueError):
            pass
    when = _parse_dt(event.get("timestamp"))
    return when.timestamp() if when is not None else None


def _event_position(node: str, edge: dict[str, Any], event: dict[str, Any]) -> tuple[float, float] | None:
    if node == str(edge.get("a") or ""):
        lat, lon = event.get("a_lat"), event.get("a_lon")
    elif node == str(edge.get("b") or ""):
        lat, lon = event.get("b_lat"), event.get("b_lon")
    else:
        return None
    if not db._valid_geo_position(lat, lon):
        return None
    return float(lat), float(lon)


def _sample_route_events(events: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Amostra o histórico sem privilegiar apenas a posição atual de um móvel."""
    ordered = sorted(
        [event for event in events if _event_epoch(event) is not None],
        key=lambda event: (float(_event_epoch(event) or 0.0), int(event.get("id") or 0)),
    )
    if len(ordered) <= ROUTE_EVENT_SAMPLE_LIMIT:
        return ordered
    last = len(ordered) - 1
    indexes = {
        round(index * last / (ROUTE_EVENT_SAMPLE_LIMIT - 1))
        for index in range(ROUTE_EVENT_SAMPLE_LIMIT)
    }
    return [ordered[index] for index in sorted(indexes)]


def _compatible_events(nodes: list[str], graph: dict[str, dict[str, dict[str, Any]]]):
    """Seleciona uma evidência histórica por hop preservando o local do nó intermediário.

    Os hops podem ter sido observados em momentos diferentes. A composição só é
    aceita quando o mesmo nó intermediário aparece em coordenadas compatíveis
    nas duas evidências adjacentes. Assim, um tracker que viajou centenas de
    quilômetros não conecta artificialmente as redes visitadas durante a viagem.
    """
    if len(nodes) < 2:
        return []

    edges: list[dict[str, Any]] = []
    event_lists: list[list[dict[str, Any]]] = []
    for a, b in zip(nodes, nodes[1:]):
        edge = graph.get(a, {}).get(b)
        if not edge:
            return None
        events = _sample_route_events(list(edge.get("events") or []))
        if not events:
            return None
        edges.append(edge)
        event_lists.append(events)

    # Beam search: minimiza a divergência espacial nos nós compartilhados.
    states: list[tuple[float, float, list[dict[str, Any]]]] = []
    for event in event_lists[0]:
        epoch = float(_event_epoch(event) or 0.0)
        states.append((0.0, -epoch, [event]))
    states.sort(key=lambda item: (item[0], item[1]))
    states = states[:ROUTE_EVENT_BEAM_WIDTH]

    for edge_index in range(1, len(edges)):
        shared_node = nodes[edge_index]
        next_states: list[tuple[float, float, list[dict[str, Any]]]] = []
        for score, _recency, chosen in states:
            previous_event = chosen[-1]
            previous_pos = _event_position(shared_node, edges[edge_index - 1], previous_event)
            if previous_pos is None:
                continue
            for event in event_lists[edge_index]:
                current_pos = _event_position(shared_node, edges[edge_index], event)
                if current_pos is None:
                    continue
                mismatch_km = db.haversine_km(*previous_pos, *current_pos)
                if mismatch_km > SHARED_NODE_COMPATIBILITY_KM:
                    continue
                epochs = [float(_event_epoch(item) or 0.0) for item in chosen]
                epochs.append(float(_event_epoch(event) or 0.0))
                newest = max(epochs)
                next_states.append((
                    score + mismatch_km,
                    -newest,
                    chosen + [event],
                ))
        if not next_states:
            return None
        next_states.sort(key=lambda item: (item[0], item[1]))
        states = next_states[:ROUTE_EVENT_BEAM_WIDTH]

    return states[0][2] if states else None


def _reachability_class(selected_events: list[dict[str, Any]]) -> tuple[str, float | None]:
    if not selected_events:
        return "legacy", None
    epochs = [float(_event_epoch(event) or 0.0) for event in selected_events]
    span_minutes = (max(epochs) - min(epochs)) / 60.0 if epochs else 0.0
    raws = [str(event.get("raw") or "") for event in selected_events]
    timestamps = [str(event.get("timestamp") or "") for event in selected_events]
    same_packet = bool(raws and all(raws) and len(set(raws)) == 1 and len(set(timestamps)) == 1)
    if same_packet:
        return "same_packet", round(span_minutes, 2)
    if span_minutes <= ROUTE_TEMPORAL_WINDOW_MINUTES:
        return "contemporary", round(span_minutes, 2)
    return "historical", round(span_minutes, 2)



def _edge_payload(source: str, target: str, edge: dict[str, Any], positions, event=None):
    selected = event or ((edge.get("events") or [None])[-1])
    if selected is not None:
        a, b = str(edge.get("a") or ""), str(edge.get("b") or "")
        if source == a and target == b:
            source_lat, source_lon = selected.get("a_lat"), selected.get("a_lon")
            target_lat, target_lon = selected.get("b_lat"), selected.get("b_lon")
        elif source == b and target == a:
            source_lat, source_lon = selected.get("b_lat"), selected.get("b_lon")
            target_lat, target_lon = selected.get("a_lat"), selected.get("a_lon")
        else:
            return None
        if not (db._valid_geo_position(source_lat, source_lon) and db._valid_geo_position(target_lat, target_lon)):
            return None
        level = str(selected.get("evidence_level") or "legacy")
        label = {
            "direct": "RF direto observado",
            "inferred": "RF inferido do path",
            "legacy": "RF observado (legado)",
        }.get(level, "RF observado (legado)")
        observed_at = str(selected.get("timestamp") or edge.get("last_seen") or "")
        return {
            "source": source,
            "target": target,
            "source_lat": float(source_lat),
            "source_lon": float(source_lon),
            "target_lat": float(target_lat),
            "target_lon": float(target_lon),
            "distance_km": round(db.haversine_km(float(source_lat), float(source_lon), float(target_lat), float(target_lon)), 3),
            "packet_count": int(edge.get("packet_count") or 0),
            "first_seen": edge.get("first_seen") or "",
            "last_seen": observed_at,
            "event_at": observed_at,
            "classification_source": label,
            "rf_transport_count": int(edge.get("rf_transport_count") or 0),
            "rf_path_count": int(edge.get("rf_path_count") or 0),
            "evidence_level": level,
            "evidence_label": label,
            "event_id": selected.get("id"),
        }

    if source not in positions or target not in positions:
        return None
    level, label = db._rf_route_evidence(edge)
    return {
        "source": source,
        "target": target,
        "source_lat": positions[source][0],
        "source_lon": positions[source][1],
        "target_lat": positions[target][0],
        "target_lon": positions[target][1],
        "distance_km": round(float(edge.get("distance_km") or 0.0), 3),
        "packet_count": int(edge.get("packet_count") or 0),
        "first_seen": edge.get("first_seen") or "",
        "last_seen": edge.get("last_seen") or "",
        "classification_source": edge.get("classification_source") or label,
        "rf_transport_count": int(edge.get("rf_transport_count") or 0),
        "rf_path_count": int(edge.get("rf_path_count") or 0),
        "evidence_level": level,
        "evidence_label": label,
    }


def _route_payload(nodes, graph, positions, *, refine_inferred=True, selected_events_override=None):
    if len(nodes) < 2:
        return None

    original_nodes = list(nodes)
    reconstructed: list[dict[str, Any]] = []
    unresolved: list[dict[str, Any]] = []
    reconstructed_pairs: dict[tuple[str, str], str] = {}
    if refine_inferred:
        nodes, reconstructed, unresolved, reconstructed_pairs = db._rf_refine_route_nodes(list(nodes), graph, positions)

    route_graph_edges = [graph.get(a, {}).get(b) for a, b in zip(nodes, nodes[1:])]
    if any(edge is None for edge in route_graph_edges):
        return None

    # Um hop inferido longo sem intermediários conhecidos não pode ser tratado
    # como um único enlace físico. A busca de rotas deve continuar procurando
    # uma cadeia histórica A->B->C... no grafo.
    unresolved_long: list[dict[str, Any]] = []
    reconstructed_original_pairs = {
        tuple(sorted((str(item.get("source") or ""), str(item.get("target") or ""))))
        for item in reconstructed
    }
    for a, b, edge in zip(nodes, nodes[1:], route_graph_edges):
        level, _label = db._rf_route_evidence(edge)
        events = list(edge.get("events") or [])
        event_distances = [
            float(event.get("distance_km") or 0.0)
            for event in events
            if float(event.get("distance_km") or 0.0) > 0
        ]
        edge_distance = min(event_distances) if event_distances else float(edge.get("distance_km") or 0.0)
        pair = tuple(sorted((a, b)))
        if level == "inferred" and edge_distance >= INFERRED_LONG_HOP_KM and pair not in reconstructed_original_pairs:
            unresolved_long.append({
                "source": a,
                "target": b,
                "distance_km": round(edge_distance, 3),
                "reason": "cadeia RF incompleta",
            })
    if unresolved_long:
        return None

    event_graph = all(bool(edge.get("events")) for edge in route_graph_edges if edge)
    if selected_events_override is not None:
        selected_events = list(selected_events_override)
        if len(selected_events) != len(route_graph_edges):
            return None
    else:
        selected_events = _compatible_events(nodes, graph) if event_graph else None
    if event_graph and selected_events is None:
        return None

    route_edges: list[dict[str, Any]] = []
    total = 0.0
    observations = 0
    latest_values: list[str] = []
    counts = {"direct": 0, "inferred": 0, "legacy": 0}
    for index, (a, b) in enumerate(zip(nodes, nodes[1:])):
        edge = graph.get(a, {}).get(b)
        event = selected_events[index] if selected_events is not None else None
        payload = _edge_payload(a, b, edge, positions, event)
        if not payload:
            return None
        pair = tuple(sorted((a, b)))
        payload["reconstructed"] = pair in reconstructed_pairs
        if pair in reconstructed_pairs:
            payload["reconstructed_from"] = reconstructed_pairs[pair]
        total += float(payload.get("distance_km") or 0.0)
        observations += int(payload.get("packet_count") or 0)
        if payload.get("last_seen"):
            latest_values.append(str(payload["last_seen"]))
        level = str(payload.get("evidence_level") or "legacy")
        counts[level] = counts.get(level, 0) + 1
        route_edges.append(payload)

    if selected_events is not None:
        epochs = [float(_event_epoch(event) or 0.0) for event in selected_events]
        start_epoch, end_epoch = min(epochs), max(epochs)
        route_start = datetime.fromtimestamp(start_epoch, timezone.utc).replace(microsecond=0).isoformat()
        route_end = datetime.fromtimestamp(end_epoch, timezone.utc).replace(microsecond=0).isoformat()
        reachability_class, span_minutes = _reachability_class(selected_events)
        direct = round(db.haversine_km(
            float(route_edges[0]["source_lat"]), float(route_edges[0]["source_lon"]),
            float(route_edges[-1]["target_lat"]), float(route_edges[-1]["target_lon"]),
        ), 3)
    else:
        route_start = min(latest_values) if latest_values else ""
        route_end = max(latest_values) if latest_values else ""
        span_minutes = None
        reachability_class = "legacy"
        direct = round(db.haversine_km(*positions[nodes[0]], *positions[nodes[-1]]), 3)

    evidence_class = (
        "mixed" if counts["direct"] and (counts["inferred"] or counts["legacy"])
        else "inferred" if counts["inferred"] or counts["legacy"]
        else "direct"
    )
    reconstructed_nodes: list[str] = []
    for item in reconstructed:
        for call in item.get("intermediate_nodes") or []:
            call = str(call or "")
            if call and call not in reconstructed_nodes:
                reconstructed_nodes.append(call)

    return {
        "source": nodes[0],
        "target": nodes[-1],
        "nodes": nodes,
        "original_nodes": original_nodes,
        "hops": len(nodes) - 1,
        "distance_km": round(total, 3),
        "direct_distance_km": direct,
        "route_evidence_at": route_end,
        "route_evidence_start": route_start,
        "route_evidence_end": route_end,
        "temporal_span_minutes": span_minutes,
        "temporal_window_minutes": ROUTE_TEMPORAL_WINDOW_MINUTES,
        "spatiotemporal_validated": selected_events is not None,
        "reachability_class": reachability_class,
        "historical_reachability": reachability_class == "historical",
        "same_packet_observed": reachability_class == "same_packet",
        "observations": observations,
        "direct_edges": counts["direct"],
        "inferred_edges": counts["inferred"],
        "legacy_edges": counts["legacy"],
        "route_evidence_class": evidence_class,
        "refinement_applied": bool(reconstructed),
        "reconstructed_intermediate_nodes": reconstructed_nodes,
        "reconstructed_segments": reconstructed,
        "unresolved_inferred_edges": [],
        "edges": route_edges,
    }



def _list_rf_route_candidates(source: str, hours: float = 0, query: str = "", limit: int = 80):
    """Destinos realmente alcançáveis por uma cadeia RF espacialmente compatível."""
    source_call = db._rf_route_callsign(source)
    if not source_call:
        return []
    query_norm = str(query or "").upper().strip()
    graph, positions = _route_graph(hours)
    if source_call not in graph:
        return []

    queue: list[list[str]] = [[source_call]]
    best_hops: dict[str, int] = {source_call: 0}
    candidates: dict[str, dict[str, Any]] = {}
    max_hops = 12

    while queue:
        path = queue.pop(0)
        node = path[-1]
        if len(path) - 1 >= max_hops:
            continue
        neighbors = sorted(
            graph.get(node, {}).items(),
            key=lambda pair: (
                -int(pair[1].get("packet_count") or 0),
                str(pair[1].get("last_seen") or ""),
                pair[0],
            ),
        )
        for nxt, edge in neighbors:
            if nxt in path:
                continue
            next_path = path + [nxt]
            payload = _route_payload(next_path, graph, positions, refine_inferred=False)
            if not payload:
                continue
            hops = len(next_path) - 1
            previous_hops = best_hops.get(nxt)
            if previous_hops is None or hops < previous_hops:
                best_hops[nxt] = hops
                queue.append(next_path)
            if query_norm and query_norm not in nxt:
                continue
            current = candidates.get(nxt)
            candidate = {
                "callsign": nxt,
                "hops": hops,
                "last_seen": str(payload.get("route_evidence_end") or edge.get("last_seen") or ""),
                "packet_count": int(payload.get("observations") or edge.get("packet_count") or 0),
                "reachability_class": str(payload.get("reachability_class") or "historical"),
            }
            if current is None or hops < int(current.get("hops") or 999):
                candidates[nxt] = candidate

    rows = list(candidates.values())
    rows.sort(key=lambda item: (
        0 if query_norm and str(item["callsign"]).startswith(query_norm) else 1,
        int(item.get("hops") or 0),
        -int(item.get("packet_count") or 0),
        str(item.get("callsign") or ""),
    ))
    return rows[: max(1, min(int(limit or 80), 200))]


def _record_edge_key(a: str, b: str) -> tuple[str, str]:
    return tuple(sorted((str(a or ""), str(b or ""))))


def _record_event_representatives(edge: dict[str, Any]) -> list[dict[str, Any]]:
    """Mantém diversidade espacial/temporal sem carregar até 160 eventos por hop."""
    events = _sample_route_events(list(edge.get("events") or []))
    if len(events) <= RF_RECORD_EVENT_REPRESENTATIVES:
        return events

    # Um tracker/digi móvel precisa manter representantes de regiões diferentes.
    # O bin de ~0,2 grau é deliberadamente menor que deslocamentos interestaduais
    # e próximo da tolerância espacial de 25 km usada na composição.
    chosen: dict[tuple[int, int, int, int], dict[str, Any]] = {}
    for event in events:
        try:
            a_lat, a_lon = float(event["a_lat"]), float(event["a_lon"])
            b_lat, b_lon = float(event["b_lat"]), float(event["b_lon"])
        except (TypeError, ValueError, KeyError):
            continue
        key = (
            round(a_lat / 0.2), round(a_lon / 0.2),
            round(b_lat / 0.2), round(b_lon / 0.2),
        )
        previous = chosen.get(key)
        if previous is None or float(_event_epoch(event) or 0.0) >= float(_event_epoch(previous) or 0.0):
            chosen[key] = event

    diverse = sorted(
        chosen.values(),
        key=lambda event: (float(_event_epoch(event) or 0.0), int(event.get("id") or 0)),
    )
    if len(diverse) <= RF_RECORD_EVENT_REPRESENTATIVES:
        return diverse

    last = len(diverse) - 1
    indexes = {
        round(index * last / (RF_RECORD_EVENT_REPRESENTATIVES - 1))
        for index in range(RF_RECORD_EVENT_REPRESENTATIVES)
    }
    return [diverse[index] for index in sorted(indexes)]


def _record_edge_allowed(edge: dict[str, Any]) -> bool:
    level, _label = db._rf_route_evidence(edge)
    if level != "inferred":
        return True
    distances = [
        float(event.get("distance_km") or 0.0)
        for event in (edge.get("events") or [])
        if float(event.get("distance_km") or 0.0) > 0
    ]
    distance = min(distances) if distances else float(edge.get("distance_km") or 0.0)
    return distance < INFERRED_LONG_HOP_KM


def _record_position_bin(position: tuple[float, float] | None) -> tuple[int, int]:
    if position is None:
        return (0, 0)
    return (round(position[0] / 0.2), round(position[1] / 0.2))


def _record_progress(callback, phase: str, percent: float, completed: int = 0, total: int = 0, **extra: Any) -> None:
    if callback is None:
        return
    payload = {
        "phase": phase,
        "percent": max(0.0, min(100.0, float(percent))),
        "completed": int(completed or 0),
        "total": int(total or 0),
    }
    payload.update(extra)
    try:
        callback(payload)
    except Exception:
        # Progresso nunca pode interromper o cálculo.
        pass


_RF_RECORD_CANCELLED = "Cálculo de Recordes RF cancelado."


def _record_cancelled(cancel_check) -> bool:
    return bool(cancel_check and cancel_check())


def _index_record_edges(graph, nodes, progress_callback, cancel_check):
    """Amostra cada aresta uma única vez.

    Esse cache local elimina a repetição de ordenação/amostragem dentro de
    milhares de caminhos candidatos. Devolve (eventos por par, arestas elegíveis).
    """
    edge_events: dict[tuple[str, str], list[dict[str, Any]]] = {}
    eligible_edges = 0
    unique_edges = {
        _record_edge_key(a, b): edge
        for a, neighbors in graph.items()
        for b, edge in neighbors.items()
        if a < b
    }
    total_edges = max(1, len(unique_edges))
    for index, (pair, edge) in enumerate(unique_edges.items(), start=1):
        if index % 16 == 0 and _record_cancelled(cancel_check):
            raise RuntimeError(_RF_RECORD_CANCELLED)
        if _record_edge_allowed(edge):
            reps = _record_event_representatives(edge)
            if reps:
                edge_events[pair] = reps
                eligible_edges += 1
        if index == total_edges or index % 25 == 0:
            _record_progress(
                progress_callback,
                "indexing",
                5.0 + 15.0 * index / total_edges,
                index,
                total_edges,
                message=f"Indexando enlaces RF: {index} de {total_edges}",
                nodes=len(nodes),
                edges=eligible_edges,
            )
    return edge_events, eligible_edges


def _record_seed_states(source, graph, edge_events, expansion_limit):
    """Primeiro hop: cria poucos estados espacialmente diversos por vizinho.

    Cada estado é (nós, eventos, score, newest_epoch). Mais recente primeiro;
    o beam por posição reduz estados redundantes.
    """
    queue: list[tuple[tuple[str, ...], tuple[dict[str, Any], ...], float, float]] = []
    for nxt, edge in graph.get(source, {}).items():
        reps = edge_events.get(_record_edge_key(source, nxt))
        if not reps:
            continue
        for event in reps:
            target_pos = _event_position(nxt, edge, event)
            source_pos = _event_position(source, edge, event)
            if target_pos is None or source_pos is None:
                continue
            queue.append(((source, nxt), (event,), 0.0, float(_event_epoch(event) or 0.0)))
    queue.sort(key=lambda item: item[3], reverse=True)
    if len(queue) > expansion_limit:
        queue = queue[:expansion_limit]
    return queue


def _record_candidate_rank(hops, ranking_distance, observations, score, newest_epoch):
    """Critério para escolher o melhor caminho de um mesmo par de estações."""
    return (
        1 if int(hops) > 1 else 0,
        float(ranking_distance),
        int(observations),
        -float(score),
        float(newest_epoch),
    )


def _record_candidate(path, chosen_events, score, newest_epoch, source_pos, target_pos, graph, metric):
    direct_distance = db.haversine_km(*source_pos, *target_pos)
    if metric == "path":
        chain_distance = _record_chain_distance(path, chosen_events, graph)
        ranking_distance = chain_distance if chain_distance is not None else direct_distance
    else:
        ranking_distance = direct_distance
    observations = sum(
        int(graph.get(a, {}).get(b, {}).get("packet_count") or 0)
        for a, b in zip(path, path[1:])
    )
    return {
        "path": path,
        "events": chosen_events,
        "direct_distance_km": direct_distance,
        "ranking_distance_km": ranking_distance,
        "observations": observations,
        "hops": len(path) - 1,
        "score": score,
        "newest_epoch": newest_epoch,
    }


def _keep_best_record(best_by_pair, pair, candidate) -> None:
    previous = best_by_pair.get(pair)
    if previous is None:
        best_by_pair[pair] = candidate
        return
    previous_rank = _record_candidate_rank(
        previous["hops"], previous["ranking_distance_km"], previous["observations"],
        previous["score"], previous["newest_epoch"],
    )
    candidate_rank = _record_candidate_rank(
        candidate["hops"], candidate["ranking_distance_km"], candidate["observations"],
        candidate["score"], candidate["newest_epoch"],
    )
    if candidate_rank > previous_rank:
        best_by_pair[pair] = candidate


def _expand_record_state(state, graph, edge_events, state_buckets, queue, expansions, expansion_limit):
    """Estende um caminho por mais um hop compatível. Devolve o novo total de expansões."""
    path, chosen_events, score, newest_epoch = state
    node = path[-1]
    hops = len(path) - 1
    previous_edge = graph.get(path[-2], {}).get(node)
    previous_pos = _event_position(node, previous_edge, chosen_events[-1]) if previous_edge else None
    if previous_pos is None:
        return expansions

    for nxt, next_edge in graph.get(node, {}).items():
        if nxt in path:
            continue
        reps = edge_events.get(_record_edge_key(node, nxt))
        if not reps:
            continue

        compatible: list[tuple[float, float, dict[str, Any], tuple[float, float]]] = []
        for event in reps:
            current_pos = _event_position(node, next_edge, event)
            next_pos = _event_position(nxt, next_edge, event)
            if current_pos is None or next_pos is None:
                continue
            mismatch = db.haversine_km(*previous_pos, *current_pos)
            if mismatch > SHARED_NODE_COMPATIBILITY_KM:
                continue
            epoch = float(_event_epoch(event) or 0.0)
            compatible.append((mismatch, -epoch, event, next_pos))

        # Por estado anterior bastam as melhores transições. A
        # diversidade geográfica é preservada pelo bin da posição no
        # próximo nó e por RF_RECORD_STATE_BEAM.
        compatible.sort(key=lambda item: (item[0], item[1]))
        for mismatch, _neg_epoch, event, next_pos in compatible[:3]:
            next_hops = hops + 1
            state_key = (nxt, next_hops, node, _record_position_bin(next_pos))
            bucket = state_buckets.setdefault(state_key, [])
            next_score = score + mismatch
            next_newest = max(newest_epoch, float(_event_epoch(event) or 0.0))
            dominance = (next_score, -next_newest)
            if any(existing <= dominance for existing in bucket):
                continue
            bucket.append(dominance)
            bucket.sort()
            if len(bucket) > RF_RECORD_STATE_BEAM:
                del bucket[RF_RECORD_STATE_BEAM:]
            if dominance not in bucket:
                continue
            queue.append((path + (nxt,), chosen_events + (event,), next_score, next_newest))
            expansions += 1
            if expansions >= expansion_limit:
                return expansions
    return expansions


def _search_records_from_source(source, graph, positions, edge_events, best_by_pair, *,
                                expansion_limit, hop_limit, metric, cancel_check) -> int:
    """Busca em feixe a partir de uma estação. Devolve quantos candidatos avaliou."""
    queue = _record_seed_states(source, graph, edge_events, expansion_limit)
    state_buckets: dict[tuple[str, int, str, tuple[int, int]], list[tuple[float, float]]] = {}
    expansions = 0
    candidates = 0
    cursor = 0
    while cursor < len(queue) and expansions < expansion_limit:
        if cursor % 24 == 0 and _record_cancelled(cancel_check):
            raise RuntimeError(_RF_RECORD_CANCELLED)
        path, chosen_events, score, newest_epoch = queue[cursor]
        cursor += 1
        hops = len(path) - 1
        if hops <= 0:
            continue

        first_edge = graph.get(path[0], {}).get(path[1])
        last_edge = graph.get(path[-2], {}).get(path[-1])
        source_pos = _event_position(path[0], first_edge, chosen_events[0]) if first_edge else None
        target_pos = _event_position(path[-1], last_edge, chosen_events[-1]) if last_edge else None

        if path[-1] in positions and source < path[-1] and source_pos is not None and target_pos is not None:
            candidate = _record_candidate(path, chosen_events, score, newest_epoch, source_pos, target_pos, graph, metric)
            _keep_best_record(best_by_pair, tuple(sorted((source, path[-1]))), candidate)
            candidates += 1

        if hops >= hop_limit:
            continue
        expansions = _expand_record_state(
            queue[cursor - 1], graph, edge_events, state_buckets, queue, expansions, expansion_limit,
        )
    return candidates


def _record_payloads(best_by_pair, graph, positions, metric, route_limit, cancel_check):
    ordered = sorted(
        best_by_pair.values(),
        key=lambda item: (
            float(item["ranking_distance_km"]),
            1 if int(item["hops"]) > 1 else 0,
            int(item["observations"]),
            -int(item["hops"]),
            float(item["newest_epoch"]),
        ),
        reverse=True,
    )
    result: list[dict[str, Any]] = []
    for candidate in ordered:
        if _record_cancelled(cancel_check):
            raise RuntimeError(_RF_RECORD_CANCELLED)
        payload = _route_payload(
            list(candidate["path"]),
            graph,
            positions,
            refine_inferred=False,
            selected_events_override=list(candidate["events"]),
        )
        if not payload:
            continue
        payload["ranking_scope"] = "rf_reachability"
        payload["ranking_metric"] = metric
        payload["multihop"] = int(payload.get("hops") or 0) > 1
        payload["rank"] = len(result) + 1
        result.append(payload)
        if len(result) >= route_limit:
            break
    return result


def _route_records_uncached(
    hours: float = 0,
    limit: int = 10,
    max_hops: int = 6,
    beam_width: int = 500,
    *,
    progress_callback=None,
    deadline_seconds: float | None = RF_RECORD_DEFAULT_DEADLINE_SECONDS,
    cancel_check=None,
    metric: str = "direct",
):
    metric = _normalize_record_metric(metric)
    started = time.monotonic()
    _record_progress(progress_callback, "preparing", 0, message="Preparando dados / indexando histórico")

    graph, positions = _route_graph(hours)
    nodes = [node for node in sorted(graph) if node in positions]
    if not nodes:
        _record_progress(progress_callback, "done", 100, 0, 0, message="Nenhuma rota RF disponível")
        return []

    route_limit = max(1, min(int(limit or 10), 50))
    hop_limit = max(1, min(int(max_hops or 6), 10))
    expansion_limit = max(250, min(int(beam_width or 500) * 3, RF_RECORD_MAX_EXPANSIONS_PER_SOURCE))
    deadline = started + float(deadline_seconds) if deadline_seconds and float(deadline_seconds) > 0 else None

    edge_events, eligible_edges = _index_record_edges(graph, nodes, progress_callback, cancel_check)

    best_by_pair: dict[tuple[str, str], dict[str, Any]] = {}
    total_sources = len(nodes)
    total_candidates = 0

    for source_index, source in enumerate(nodes, start=1):
        if _record_cancelled(cancel_check):
            raise RuntimeError(_RF_RECORD_CANCELLED)
        if deadline is not None and time.monotonic() >= deadline:
            raise TimeoutError("Cálculo de Recordes RF excedeu o orçamento interno de tempo.")
        total_candidates += _search_records_from_source(
            source, graph, positions, edge_events, best_by_pair,
            expansion_limit=expansion_limit, hop_limit=hop_limit, metric=metric, cancel_check=cancel_check,
        )
        if _record_cancelled(cancel_check):
            raise RuntimeError(_RF_RECORD_CANCELLED)
        _record_progress(
            progress_callback,
            "reachability",
            20.0 + 70.0 * source_index / total_sources,
            source_index,
            total_sources,
            message=f"Calculando alcançabilidade: {source_index} de {total_sources} nós",
            nodes=total_sources,
            edges=eligible_edges,
            candidates=total_candidates,
            elapsed_ms=round((time.monotonic() - started) * 1000.0, 1),
        )

    _record_progress(
        progress_callback,
        "consolidating",
        92,
        len(best_by_pair),
        len(best_by_pair),
        message="Ordenando e consolidando Recordes RF",
        candidates=total_candidates,
    )

    result = _record_payloads(best_by_pair, graph, positions, metric, route_limit, cancel_check)

    elapsed_ms = (time.monotonic() - started) * 1000.0
    _record_progress(
        progress_callback,
        "done",
        100,
        len(result),
        route_limit,
        message="Recordes RF prontos",
        nodes=total_sources,
        edges=eligible_edges,
        candidates=total_candidates,
        elapsed_ms=round(elapsed_ms, 1),
    )
    if elapsed_ms >= 250:
        diag.log_event(
            "rf_route_records_build",
            hours=float(hours or 0),
            duration_ms=round(elapsed_ms, 1),
            nodes=total_sources,
            edges=eligible_edges,
            candidates=total_candidates,
            records=len(result),
        )
    return result


def _route_records(
    hours: float = 0,
    limit: int = 10,
    max_hops: int = 6,
    beam_width: int = 500,
    *,
    progress_callback=None,
    deadline_seconds: float | None = RF_RECORD_DEFAULT_DEADLINE_SECONDS,
    cancel_check=None,
    force: bool = False,
    metric: str = "direct",
):
    """Ranking RF com cache, single-flight e fallback para último resultado válido."""
    metric = _normalize_record_metric(metric)
    try:
        normalized_hours = float(hours or 0)
    except (TypeError, ValueError):
        normalized_hours = 0.0
    normalized_hours = max(0.25, min(normalized_hours, 24 * 30)) if normalized_hours > 0 else 0.0
    route_limit = max(1, min(int(limit or 10), 50))
    hop_limit = max(1, min(int(max_hops or 6), 10))
    beam = max(50, min(int(beam_width or 500), 2000))
    key = (normalized_hours, route_limit, hop_limit, beam, str(db.DB_PATH), metric)
    now = time.monotonic()

    with _rf_records_cache_lock:
        cached = _rf_records_cache.get(key)
        if cached and not force and now - cached[0] <= RF_RECORDS_CACHE_SECONDS:
            _record_progress(progress_callback, "cache", 100, len(cached[1]), len(cached[1]), message="Carregando resultado em cache", cache_hit=True)
            return [dict(item) for item in cached[1]]
        stale = [dict(item) for item in cached[1]] if cached else None
        waiter = _rf_records_builds.get(key)
        if waiter is None:
            waiter = threading.Event()
            _rf_records_builds[key] = waiter
            _rf_records_errors.pop(key, None)
            owner = True
        else:
            owner = False

    if not owner:
        _record_progress(progress_callback, "waiting", 5, 0, 0, message="Aguardando cálculo já em andamento")
        wait_started = time.monotonic()
        wait_timeout = max(5.0, float(deadline_seconds or RF_RECORD_DEFAULT_DEADLINE_SECONDS) + 5.0)
        waiter.wait(timeout=wait_timeout)
        waited_ms = (time.monotonic() - wait_started) * 1000.0
        with _rf_records_cache_lock:
            cached = _rf_records_cache.get(key)
            error = _rf_records_errors.get(key)
        if cached:
            _record_progress(progress_callback, "cache", 100, len(cached[1]), len(cached[1]), message="Cálculo compartilhado concluído", cache_hit=True)
            return [dict(item) for item in cached[1]]
        if stale:
            diag.log_event("rf_route_records_stale_fallback", hours=normalized_hours, duration_ms=round(waited_ms, 1))
            _record_progress(progress_callback, "stale", 100, len(stale), len(stale), message="Usando último ranking válido", stale=True)
            return stale
        if error is not None:
            raise RuntimeError(f"Falha ao calcular Recordes RF: {error}") from error
        raise TimeoutError("Tempo esgotado aguardando cálculo compartilhado de Recordes RF.")

    try:
        result = _route_records_uncached(
            normalized_hours,
            route_limit,
            hop_limit,
            beam,
            progress_callback=progress_callback,
            deadline_seconds=deadline_seconds,
            cancel_check=cancel_check,
            metric=metric,
        )
        with _rf_records_cache_lock:
            _rf_records_cache[key] = (time.monotonic(), [dict(item) for item in result])
        return result
    except BaseException as exc:
        with _rf_records_cache_lock:
            _rf_records_errors[key] = exc
        if stale and not isinstance(exc, RuntimeError):
            diag.log_event(
                "rf_route_records_stale_fallback",
                hours=normalized_hours,
                error=str(exc),
                records=len(stale),
            )
            _record_progress(progress_callback, "stale", 100, len(stale), len(stale), message="Usando último ranking válido", stale=True)
            return stale
        raise
    finally:
        with _rf_records_cache_lock:
            event = _rf_records_builds.pop(key, None)
            if event is not None:
                event.set()


_original_init_db = db._init_db_base
_original_route_graph = db._rf_route_graph_legacy
_original_list_topology_edges = db.list_topology_edges
_original_list_rf_routes = db._list_rf_routes_base


def _init_db() -> None:
    _original_init_db()
    _ensure_schema_and_backfill()
    with db.connection() as conn:
        rf_coverage.ensure_schema(conn)
        _backfill_fixed_station_geometry(conn)
        rf_coverage.backfill_once(conn)
        rf_coverage.purge_digital_voice_once(conn)
        rf_coverage.backfill_direct_packets_once(conn)


def _list_rf_routes(*args: Any, **kwargs: Any) -> dict[str, Any]:
    payload = _original_list_rf_routes(*args, **kwargs)
    routes = payload.get("routes") or []
    if routes:
        payload["direct_distance_km"] = routes[0].get("direct_distance_km")

    # Não mostrar como corredor físico uma aresta inferida longa que não tenha
    # sido decomposta em uma rota válida com nós intermediários.
    allowed_pairs = {
        tuple(sorted((str(edge.get("source") or ""), str(edge.get("target") or ""))))
        for route in routes
        for edge in (route.get("edges") or [])
    }
    filtered_edges = []
    for edge in payload.get("eligible_edges") or []:
        pair = tuple(sorted((str(edge.get("source") or ""), str(edge.get("target") or ""))))
        level = str(edge.get("evidence_level") or "legacy")
        distance = float(edge.get("distance_km") or 0.0)
        if level == "inferred" and distance >= INFERRED_LONG_HOP_KM and pair not in allowed_pairs:
            continue
        filtered_edges.append(edge)
    payload["eligible_edges"] = filtered_edges
    payload["eligible_edge_count"] = len(filtered_edges)
    payload["temporal_window_minutes"] = ROUTE_TEMPORAL_WINDOW_MINUTES
    payload["route_semantics"] = "historical_reachability"
    return payload


def install() -> None:
    """Compatibilidade: a ligação com database.py agora é feita no próprio
    database.py (final do módulo). Mantido como no-op para código antigo."""
