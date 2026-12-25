from __future__ import annotations

import os
import io
import json
import platform
import re
import threading
import time
import urllib.error
import urllib.request
import uuid
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta, timezone
from flask import Flask, Response, g, jsonify, render_template, request, send_file

from . import __build_date__, __version__
from . import database as db
from . import topology_map
from . import rf_coverage
from .route_hypotheses import explore_possible_routes
from . import diagnostics as diag
from . import updater
from . import release_check
from . import retention
from . import category_statistics, category_clear
from . import tnc_listen, db_check
from . import device_ids
from . import db_backup
from . import desktop_notify
from . import tls
from .gps_service import service as gps_service
from . import version_announce
from . import saved_results
from . import support_routes
from .aprs_service import full_callsign, service
from .scheduled_messages import prepare_schedule_payload, service as scheduled_message_service
from .local_server import runtime_info as local_server_runtime_info, lan_ipv4_candidates
from .lan_access import lan_diagnostics, request_windows_firewall_rule, note_remote_request, mark_remote_web_presence
from .tnc_service import (
    get_tnc_config,
    heard_stations,
    list_decisions,
    list_frames,
    save_tnc_config,
    service as tnc_service,
    tnc_statistics,
    tnc_reception_stats,
)
from .version_notes import notes_for
from .advanced_features import register_advanced_routes
from .v190_features import register_v190_routes
from .v110_features import register_v110_routes
from .v111_features import register_v111_routes
from .v142_features import register_v142_routes
from .planning_routes import register_planning_routes


PT2VHF_UPDATE_API = "https://www.pt2vhf.com/update.php?product=aprs"
ELEVATION_TILE_BASE_URL = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium"
UPDATE_CACHE_SECONDS = 5 * 60
_update_cache: dict[str, object] = {"timestamp": 0.0, "payload": None}
_update_cache_lock = threading.Lock()

TOPOLOGY_STATS_CACHE_SECONDS = 30.0
_topology_stats_cache_lock = threading.RLock()
_topology_stats_cache: dict[int, tuple[float, dict]] = {}
_topology_stats_builds: dict[int, threading.Event] = {}
_topology_stats_errors: dict[int, BaseException] = {}

RF_RECORD_JOB_TTL_SECONDS = 10 * 60.0
_rf_record_jobs_lock = threading.RLock()
_rf_record_jobs: dict[str, dict] = {}
_rf_record_job_by_key: dict[tuple[int, int, int], str] = {}


def _rf_record_job_public(job: dict) -> dict:
    return {
        "job_id": str(job.get("job_id") or ""),
        "status": str(job.get("status") or "queued"),
        "hours": int(job.get("hours") or 0),
        "limit": int(job.get("limit") or 10),
        "max_hops": int(job.get("max_hops") or 6),
        "metric": str(job.get("metric") or "direct"),
        "phase": str(job.get("phase") or "queued"),
        "percent": round(float(job.get("percent") or 0.0), 1),
        "completed": int(job.get("completed") or 0),
        "total": int(job.get("total") or 0),
        "message": str(job.get("message") or ""),
        "elapsed_ms": round(float(job.get("elapsed_ms") or 0.0), 1),
        "eta_seconds": job.get("eta_seconds"),
        "nodes": int(job.get("nodes") or 0),
        "edges": int(job.get("edges") or 0),
        "candidates": int(job.get("candidates") or 0),
        "cache_hit": bool(job.get("cache_hit")),
        "stale": bool(job.get("stale")),
        "saved_at": str(job.get("saved_at") or ""),
        "from_saved": bool(job.get("from_saved")),
        "records": list(job.get("records") or []) if job.get("status") == "done" else [],
        "error": str(job.get("error") or ""),
    }


def _prune_rf_record_jobs() -> None:
    cutoff = time.monotonic() - RF_RECORD_JOB_TTL_SECONDS
    with _rf_record_jobs_lock:
        stale_ids = [
            job_id for job_id, job in _rf_record_jobs.items()
            if float(job.get("updated_monotonic") or 0.0) < cutoff
            and str(job.get("status") or "") in {"done", "error", "cancelled"}
        ]
        for job_id in stale_ids:
            job = _rf_record_jobs.pop(job_id, None)
            if not job:
                continue
            key = job.get("key")
            if key is not None and _rf_record_job_by_key.get(key) == job_id:
                _rf_record_job_by_key.pop(key, None)


def _run_rf_record_job(job_id: str) -> None:
    with _rf_record_jobs_lock:
        job = _rf_record_jobs.get(job_id)
        if not job:
            return
        job["status"] = "running"
        job["phase"] = "preparing"
        job["message"] = "Preparando dados / indexando histórico"
        job["started_monotonic"] = time.monotonic()
        job["updated_monotonic"] = time.monotonic()
        cancel_event = job["cancel_event"]
        hours = int(job["hours"])
        limit = int(job["limit"])
        max_hops = int(job["max_hops"])
        metric = str(job.get("metric") or "direct")

    def progress(payload: dict) -> None:
        with _rf_record_jobs_lock:
            current = _rf_record_jobs.get(job_id)
            if not current:
                return
            current_phase = str(payload.get("phase") or current.get("phase") or "")
            if current_phase != str(current.get("phase") or ""):
                current["phase_started_monotonic"] = time.monotonic()
                current["eta_seconds"] = None
            completed = int(payload.get("completed") or 0)
            total = int(payload.get("total") or 0)
            phase_elapsed = time.monotonic() - float(current.get("phase_started_monotonic") or time.monotonic())
            # Estimate only from measured work units within the current phase.
            if current_phase in {"indexing", "reachability"} and total >= 8 and completed >= 3 and completed < total and phase_elapsed >= 3:
                current["eta_seconds"] = round(min(86400.0, phase_elapsed * (total - completed) / completed))
            previous_percent = float(current.get("percent") or 0.0)
            next_percent = float(payload.get("percent") or 0.0)
            # Progresso não retrocede durante a mesma execução.
            current["percent"] = max(previous_percent, min(100.0, next_percent))
            for key in ("phase", "completed", "total", "message", "nodes", "edges", "candidates", "cache_hit", "stale"):
                if key in payload:
                    current[key] = payload[key]
            current["elapsed_ms"] = (time.monotonic() - float(current.get("started_monotonic") or time.monotonic())) * 1000.0
            current["updated_monotonic"] = time.monotonic()

    try:
        records = db.list_rf_route_records(
            hours=hours,
            limit=limit,
            max_hops=max_hops,
            metric=metric,
            progress_callback=progress,
            deadline_seconds=None,  # background job: user cancellation, not wall-clock timeout
            cancel_check=cancel_event.is_set,
        )
        with _rf_record_jobs_lock:
            current = _rf_record_jobs.get(job_id)
            if not current:
                return
            if cancel_event.is_set():
                current["status"] = "cancelled"
                current["phase"] = "cancelled"
                current["message"] = "Cálculo cancelado"
            else:
                current["status"] = "done"
                current["phase"] = "done"
                current["percent"] = 100.0
                current["message"] = "Recordes RF prontos"
                current["records"] = list(records or [])
                current["saved_at"] = saved_results.save("rf_records", list(current["key"]), current["records"])
            current["elapsed_ms"] = (time.monotonic() - float(current.get("started_monotonic") or time.monotonic())) * 1000.0
            current["updated_monotonic"] = time.monotonic()
    except Exception as exc:
        with _rf_record_jobs_lock:
            current = _rf_record_jobs.get(job_id)
            if not current:
                return
            cancelled = cancel_event.is_set() or "cancel" in str(exc).lower()
            current["status"] = "cancelled" if cancelled else "error"
            current["phase"] = "cancelled" if cancelled else "error"
            current["error"] = "" if cancelled else str(exc)
            current["message"] = "Cálculo cancelado" if cancelled else "Falha ao calcular Recordes RF"
            current["elapsed_ms"] = (time.monotonic() - float(current.get("started_monotonic") or time.monotonic())) * 1000.0
            current["updated_monotonic"] = time.monotonic()
        if not cancelled:
            diag.log_event(
                "rf_route_records_job_failed",
                job_id=job_id,
                hours=hours,
                error=str(exc),
                duration_ms=round(float(current.get("elapsed_ms") or 0.0), 1),
                phase=str(current.get("phase") or ""),
                nodes=int(current.get("nodes") or 0),
                edges=int(current.get("edges") or 0),
                candidates=int(current.get("candidates") or 0),
            )
    finally:
        _prune_rf_record_jobs()


def _start_rf_record_job(hours: int, limit: int, max_hops: int, *, force: bool = False, metric: str = "direct") -> dict:
    _prune_rf_record_jobs()
    normalized_hours = 0 if int(hours or 0) <= 0 else max(1, min(int(hours), 24 * 30))
    normalized_limit = max(1, min(int(limit or 10), 50))
    normalized_hops = max(1, min(int(max_hops or 6), 10))
    normalized_metric = "path" if str(metric or "").lower() == "path" else "direct"
    key = (normalized_hours, normalized_limit, normalized_hops, normalized_metric)

    with _rf_record_jobs_lock:
        existing_id = _rf_record_job_by_key.get(key)
        existing = _rf_record_jobs.get(existing_id or "")
        if existing and (existing.get("status") in {"queued", "running"} or (not force and existing.get("status") == "done")):
            return _rf_record_job_public(existing)
        saved = None if force else saved_results.load("rf_records", list(key))

        job_id = uuid.uuid4().hex
        job = {
            "job_id": job_id,
            "key": key,
            "hours": normalized_hours,
            "limit": normalized_limit,
            "max_hops": normalized_hops,
            "metric": normalized_metric,
            "status": "queued",
            "phase": "queued",
            "percent": 0.0,
            "completed": 0,
            "total": 0,
            "message": "Preparando cálculo de Recordes RF",
            "elapsed_ms": 0.0,
            "eta_seconds": None,
            "phase_started_monotonic": time.monotonic(),
            "nodes": 0,
            "edges": 0,
            "candidates": 0,
            "records": [],
            "error": "",
            "cache_hit": False,
            "stale": False,
            "cancel_event": threading.Event(),
            "updated_monotonic": time.monotonic(),
        }
        _rf_record_jobs[job_id] = job
        _rf_record_job_by_key[key] = job_id
        if saved is not None:
            # v1.14.61: último cálculo guardado; recalcula só com "Recalcular".
            job.update(status="done", phase="done", percent=100.0, records=list(saved[0] or []),
                       message="Últimos Recordes RF calculados", saved_at=saved[1], from_saved=True)
            return _rf_record_job_public(job)

    thread = threading.Thread(
        target=_run_rf_record_job,
        args=(job_id,),
        name=f"rf-records-{normalized_hours}-{job_id[:8]}",
        daemon=True,
    )
    thread.start()
    return _rf_record_job_public(job)


def _topology_stats_payload(hours: int, *, force: bool = False) -> dict:
    """Calcula indicadores leves uma vez e compartilha o resultado entre workers."""
    try:
        key = int(hours or 0)
    except (TypeError, ValueError):
        key = 0
    key = 0 if key <= 0 else max(1, min(key, 24 * 30))
    now = time.monotonic()

    if not force:
        with _topology_stats_cache_lock:
            in_memory = key in _topology_stats_cache
        saved = None if in_memory else saved_results.load("topology_stats", key)
        if saved is not None:
            # v1.14.61: última leitura guardada; recalcula só com "Recalcular".
            payload = dict(saved[0])
            payload.update(cache_hit=True, from_saved=True, saved_at=saved[1])
            with _topology_stats_cache_lock:
                _topology_stats_cache[key] = (now, dict(payload))
            return payload

    with _topology_stats_cache_lock:
        cached = _topology_stats_cache.get(key)
        if cached and (not force) and now - cached[0] <= TOPOLOGY_STATS_CACHE_SECONDS:
            payload = dict(cached[1])
            payload["cache_hit"] = True
            return payload
        waiter = _topology_stats_builds.get(key)
        if waiter is None:
            waiter = threading.Event()
            _topology_stats_builds[key] = waiter
            _topology_stats_errors.pop(key, None)
            owner = True
        else:
            owner = False

    if not owner:
        waited_started = time.monotonic()
        waiter.wait(timeout=45.0)
        waited_ms = (time.monotonic() - waited_started) * 1000.0
        with _topology_stats_cache_lock:
            cached = _topology_stats_cache.get(key)
            error = _topology_stats_errors.get(key)
        if cached:
            payload = dict(cached[1])
            payload["cache_hit"] = True
            if waited_ms >= 250:
                diag.log_event("topology_stats_singleflight_wait", hours=key, duration_ms=round(waited_ms, 1))
            return payload
        if error is not None:
            raise RuntimeError(f"Falha ao calcular estatísticas: {error}") from error

    started = time.monotonic()
    try:
        component = time.monotonic()
        payload = db.topology_stats(key, include_routes=False)
        core_ms = (time.monotonic() - component) * 1000.0
        if core_ms >= 250:
            diag.log_event("topology_stats_component", component="core_without_routes", hours=key, duration_ms=round(core_ms, 1))

        component = time.monotonic()
        payload["comparison"] = db.topology_period_comparison(key)
        comparison_ms = (time.monotonic() - component) * 1000.0
        if comparison_ms >= 250:
            diag.log_event("topology_stats_component", component="comparison", hours=key, duration_ms=round(comparison_ms, 1))

        component = time.monotonic()
        hours = key
        payload["reception_media"] = tnc_reception_stats(hours)
        reception_ms = (time.monotonic() - component) * 1000.0
        if reception_ms >= 250:
            diag.log_event("topology_stats_component", component="reception_media", hours=key, duration_ms=round(reception_ms, 1))

        payload["cache_hit"] = False
        payload["rf_route_records_deferred"] = True
        payload["stats_duration_ms"] = round((time.monotonic() - started) * 1000.0, 1)
        payload["saved_at"] = saved_results.save("topology_stats", key, payload)
        with _topology_stats_cache_lock:
            _topology_stats_cache[key] = (time.monotonic(), dict(payload))
        return payload
    except BaseException as exc:
        with _topology_stats_cache_lock:
            _topology_stats_errors[key] = exc
        raise
    finally:
        with _topology_stats_cache_lock:
            event = _topology_stats_builds.pop(key, None)
            if event is not None:
                event.set()


def _topology_diagnostic_payload(hours: float = 0, *, full: bool = False) -> dict:
    """Exporta evidência suficiente para diagnosticar topologia sem segredos."""
    try:
        safe_hours = float(hours or 0)
    except (TypeError, ValueError):
        safe_hours = 0.0
    if full:
        safe_hours = 0.0
    elif safe_hours > 0:
        safe_hours = max(0.25, min(safe_hours, 24 * 30))
    else:
        safe_hours = 0.0

    cutoff = None
    if safe_hours > 0:
        cutoff = (datetime.now(timezone.utc) - timedelta(hours=safe_hours)).isoformat(timespec="seconds")

    row_limits = {
        "topology_events": 50000 if full else 15000,
        "tracks": 50000 if full else 15000,
        "objects": 10000 if full else 5000,
    }
    payload: dict[str, object] = {
        "schema_version": "pt2vhf-topology-diagnostic-1",
        "app_version": __version__,
        "exported_at_utc": datetime.now(timezone.utc).replace(microsecond=0).isoformat(),
        "mode": "full" if full else "current_period",
        "hours": 0 if safe_hours <= 0 else safe_hours,
        "route_parameters": {
            "max_hops": 10,
            "event_position_max_age_hours": getattr(getattr(db, "_spacetime_topology", None), "EVENT_POSITION_MAX_AGE_HOURS", None),
            "historical_reachability": True,
        },
        "retention": {
            "topology_events": getattr(db, "TOPOLOGY_EVENT_RETENTION", None),
            "packets": getattr(db, "PACKET_RETENTION", None),
            "tracks": getattr(db, "TRACK_RETENTION", None),
        },
        "truncated": {},
    }

    with db.connection() as conn:
        payload["db_user_version"] = int(conn.execute("PRAGMA user_version").fetchone()[0] or 0)
        table_names = {
            str(row["name"])
            for row in conn.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()
        }

        counts: dict[str, int] = {}
        for table in ("stations", "aprs_objects", "tracks", "topology_edges", "topology_events", "packets"):
            if table in table_names:
                counts[table] = int(conn.execute(f"SELECT COUNT(*) FROM {table}").fetchone()[0] or 0)
        payload["table_counts"] = counts

        def rows_for(table: str, where_sql: str = "", params: tuple = (), limit: int | None = None):
            if table not in table_names:
                return []
            sql = f"SELECT * FROM {table}"
            if where_sql:
                sql += " WHERE " + where_sql
            if "timestamp" in {str(row["name"]) for row in conn.execute(f"PRAGMA table_info({table})").fetchall()}:
                sql += " ORDER BY timestamp ASC"
            elif table == "topology_edges":
                sql += " ORDER BY last_seen ASC"
            elif table == "stations":
                sql += " ORDER BY last_heard ASC"
            if limit:
                sql += " LIMIT ?"
                params = (*params, int(limit))
            return [dict(row) for row in conn.execute(sql, params).fetchall()]

        payload["stations"] = rows_for("stations")
        payload["objects"] = rows_for(
            "aprs_objects",
            "last_heard>=?" if cutoff else "",
            (cutoff,) if cutoff else (),
            row_limits["objects"],
        )
        payload["tracks"] = rows_for(
            "tracks",
            "timestamp>=?" if cutoff else "",
            (cutoff,) if cutoff else (),
            row_limits["tracks"],
        )
        payload["topology_edges_raw"] = rows_for(
            "topology_edges",
            "last_seen>=?" if cutoff else "",
            (cutoff,) if cutoff else (),
        )
        payload["topology_events"] = rows_for(
            "topology_events",
            "timestamp>=?" if cutoff else "",
            (cutoff,) if cutoff else (),
            row_limits["topology_events"],
        )

        for name, table_name in (("objects", "aprs_objects"), ("tracks", "tracks"), ("topology_events", "topology_events")):
            actual = len(payload.get(name) or [])
            total = counts.get(table_name, actual)
            payload["truncated"][name] = bool(total > actual and not cutoff)

    topology = db.list_topology_edges(safe_hours)
    payload["topology"] = topology
    # Historical aggregate stays intact; this parallel list is the map geometry.
    payload["topology_map_segments"] = topology_map.list_map_edges(safe_hours)

    digis: dict[str, dict] = {}
    igates: dict[str, dict] = {}
    for edge in topology:
        if str(edge.get("kind") or "").lower() == "rf":
            call = str(edge.get("target") or "").upper().strip()
            if call:
                item = digis.setdefault(call, {"callsign": call, "packets": 0, "last_seen": ""})
                item["packets"] += int(edge.get("packet_count") or 0)
                item["last_seen"] = max(str(item.get("last_seen") or ""), str(edge.get("last_seen") or ""))
        gate = str(edge.get("igate") or "").upper().strip()
        if gate:
            item = igates.setdefault(gate, {"callsign": gate, "packets": 0, "last_seen": ""})
            item["packets"] += int(edge.get("packet_count") or 0)
            item["last_seen"] = max(str(item.get("last_seen") or ""), str(edge.get("last_seen") or ""))
    payload["digipeaters"] = sorted(digis.values(), key=lambda item: (-int(item["packets"]), item["callsign"]))
    payload["igates"] = sorted(igates.values(), key=lambda item: (-int(item["packets"]), item["callsign"]))

    try:
        payload["rf_route_records"] = db.list_rf_route_records(
            hours=safe_hours,
            limit=50,
            max_hops=10,
        )
    except Exception as exc:
        payload["rf_route_records"] = []
        payload["rf_route_records_error"] = str(exc)

    return payload


def get_elevation_tile(z: int, x: int, y: int) -> bytes:
    z = int(z)
    x = int(x)
    y = int(y)
    if z < 0 or z > 15:
        raise ValueError("Zoom de elevação fora do intervalo suportado.")
    limit = 1 << z
    x = x % limit
    if y < 0 or y >= limit:
        raise ValueError("Tile de elevação fora dos limites.")
    url = f"{ELEVATION_TILE_BASE_URL}/{z}/{x}/{y}.png"
    req = urllib.request.Request(
        url,
        headers={
            "Accept": "image/png",
            "User-Agent": f"PT2VHF-APRS-Client/{__version__}",
        },
    )
    with tls.urlopen(req, timeout=15) as response:
        raw = response.read(2_000_000)
        content_type = str(response.headers.get("Content-Type") or "").lower()
    if len(raw) < 8 or raw[:8] != b"\x89PNG\r\n\x1a\n":
        raise RuntimeError(f"Tile DEM inválido ({content_type or 'sem Content-Type'}).")
    return raw


def version_tuple(value: str) -> tuple[int, ...]:
    text = str(value or "").strip().lower()
    if text.startswith("v"):
        text = text[1:]
    parts: list[int] = []
    for part in text.split("."):
        match = re.match(r"(\d+)", part)
        if not match:
            break
        parts.append(int(match.group(1)))
    return tuple(parts or [0])


def get_update_status(force: bool = False) -> dict:
    now = time.monotonic()
    with _update_cache_lock:
        cached = _update_cache.get("payload")
        cached_at = float(_update_cache.get("timestamp") or 0.0)
        if not force and cached and now - cached_at < UPDATE_CACHE_SECONDS:
            return dict(cached)

    payload = {
        "current_version": __version__,
        "latest_version": None,
        "update_available": False,
        "release_url": None,
        "release_notes": "",
        "asset_name": None,
        "asset_url": None,
        "asset_size": 0,
        "asset_digest": None,
        "asset_ready": False,
        "update_mode": updater.current_update_mode(),
        "install_supported": updater.install_supported(),
        "downloaded": False,
        "status": "unknown",
        "checked_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "error": None,
        "error_code": None,
        "check_source": None,
        "limited_metadata": False,
        "last_success_at": None,
    }

    try:
        try:
            callsign = release_check.station_callsign(db.get_config())
        except Exception:
            callsign = None
        release, check_source = release_check.fetch_latest_release(callsign=callsign)
        payload["check_source"] = check_source
        payload["limited_metadata"] = bool(release.get("limited_metadata"))
        payload["error_code"] = None

        latest = str(release.get("tag_name") or "").strip().lstrip("vV")
        if not latest:
            raise ValueError("Release mais recente sem tag de versão.")
        release_url = str(release.get("html_url") or "").strip() or None
        current_v = version_tuple(__version__)
        latest_v = version_tuple(latest)

        payload["latest_version"] = latest
        payload["release_url"] = release_url
        payload["release_notes"] = str(release.get("body") or "")
        payload["update_available"] = latest_v > current_v

        asset = updater.select_asset(release, latest)
        if asset:
            payload["asset_name"] = asset["name"]
            payload["asset_url"] = asset["url"]
            payload["asset_size"] = asset["size"]
            payload["asset_digest"] = asset["digest"] or None
            payload["asset_ready"] = bool(asset["url"])
        pending = updater.pending_update()
        payload["downloaded"] = bool(
            pending
            and str(pending.get("version") or "") == latest
            and str(pending.get("asset_name") or "") == str(payload.get("asset_name") or "")
        )

        if latest_v > current_v:
            payload["status"] = "update_available" if asset else "unavailable_platform"
            if not asset:
                payload["update_available"] = False
                payload["error"] = (
                    "Versão anunciada no site, mas pacotes desta plataforma não estão disponíveis."
                    if payload["limited_metadata"] else
                    "Há versão nova no site, mas ainda não há instalador compatível com esta plataforma."
                )
        elif latest_v == current_v:
            payload["status"] = "latest"
        else:
            payload["status"] = "ahead"

        # Somente resultados válidos entram no cache. Falhas nunca bloqueiam o
        # próximo ciclo de verificação.
        with _update_cache_lock:
            _update_cache["timestamp"] = now
            _update_cache["payload"] = dict(payload)
            _update_cache["last_success_at"] = payload["checked_at"]
        return payload
    except Exception as exc:
        issue = release_check.classify_error(exc)
        payload["status"] = "unpublished" if issue.code == "unpublished" else "error"
        payload["error_code"] = issue.code
        payload["error"] = str(issue)
        with _update_cache_lock:
            payload["last_success_at"] = _update_cache.get("last_success_at")
        diag.log_event("update_check_failed", error_code=issue.code, error=str(issue),
                      ca_sources=",".join(tls.ca_sources()))
        return payload


def register_station_now(before: dict, saved: dict) -> bool:
    """v2.0.4: consulta o site logo que o indicativo passa a poder ser informado.

    Antes, quem instalava e configurava a estação só entrava na lista de estações
    do site na próxima verificação automática (15 min depois, ou na próxima
    abertura). Quem fechava o app antes disso não aparecia nas estatísticas.
    Roda em segundo plano para não atrasar a gravação da Configuração.
    """
    try:
        new_call = release_check.station_callsign(saved)
        if not new_call or new_call == release_check.station_callsign(before):
            return False
        if not bool((saved or {}).get("check_updates_on_start", 1)):
            return False
    except Exception:
        return False
    threading.Thread(target=get_update_status, kwargs={"force": True},
                     name="station-register", daemon=True).start()
    return True


_device_ids_refresh_started = False


def start_device_ids_refresh() -> bool:
    """Atualização semanal da base aprs-deviceid (segue "verificar atualizações automaticamente")."""
    global _device_ids_refresh_started
    if _device_ids_refresh_started or os.environ.get("PYTEST_CURRENT_TEST"):
        return False
    _device_ids_refresh_started = True

    def enabled() -> bool:
        try:
            return bool(db.get_config().get("check_updates_on_start", 1))
        except Exception:
            return False

    device_ids.start_weekly_refresh(db.DB_PATH.parent, enabled, db.reload_aprs_device_ids, diag.log_event)
    return True


KML_NS = "http://www.opengis.net/kml/2.2"
TRACKLOG_MAX_GAP_SECONDS = 30 * 60


def _track_timestamp(value: object) -> datetime | None:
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


def _split_track_rows(rows: list[dict]) -> list[list[dict]]:
    """Quebra tracklog por silêncio prolongado e pelos saltos geográficos já protegidos no mapa."""
    ordered = [
        row for row in rows
        if row.get("latitude") is not None and row.get("longitude") is not None
    ]
    ordered.sort(key=lambda row: _track_timestamp(row.get("timestamp")) or datetime.max.replace(tzinfo=timezone.utc))

    segments: list[list[dict]] = []
    current: list[dict] = []
    previous: dict | None = None
    for row in ordered:
        try:
            lat = float(row["latitude"])
            lon = float(row["longitude"])
        except (TypeError, ValueError, KeyError):
            continue
        if not db._valid_geo_position(lat, lon):
            continue

        split = False
        if previous is not None:
            distance = db.haversine_km(
                float(previous["latitude"]),
                float(previous["longitude"]),
                lat,
                lon,
            )
            previous_time = _track_timestamp(previous.get("timestamp"))
            current_time = _track_timestamp(row.get("timestamp"))
            elapsed_seconds = (
                max(0.0, (current_time - previous_time).total_seconds())
                if previous_time is not None and current_time is not None
                else 0.0
            )
            elapsed_hours = elapsed_seconds / 3600.0 if elapsed_seconds > 0 else 0.0
            implied_speed = distance / elapsed_hours if elapsed_hours > 0 else 0.0
            split = (
                elapsed_seconds > TRACKLOG_MAX_GAP_SECONDS
                or distance >= 250.0
                or (distance >= 75.0 and elapsed_hours > 0 and implied_speed > 1200.0)
            )

        if split:
            if len(current) >= 2:
                segments.append(current)
            current = []
        current.append(row)
        previous = row

    if len(current) >= 2:
        segments.append(current)
    return segments


def _kml_document(
    data: dict,
    include_stations: bool = True,
    include_positions: bool = True,
    include_tracklogs: bool = True,
    include_topology: bool = True,
) -> bytes:
    ET.register_namespace("", KML_NS)
    root = ET.Element(f"{{{KML_NS}}}kml")
    document = ET.SubElement(root, f"{{{KML_NS}}}Document")
    ET.SubElement(document, f"{{{KML_NS}}}name").text = "PT2VHF APRS Client export"

    def folder(name: str):
        node = ET.SubElement(document, f"{{{KML_NS}}}Folder")
        ET.SubElement(node, f"{{{KML_NS}}}name").text = name
        return node

    def point(parent, name: str, lat: float, lon: float, altitude: float | None = None, description: str = ""):
        placemark = ET.SubElement(parent, f"{{{KML_NS}}}Placemark")
        ET.SubElement(placemark, f"{{{KML_NS}}}name").text = name
        if description:
            ET.SubElement(placemark, f"{{{KML_NS}}}description").text = description
        point_node = ET.SubElement(placemark, f"{{{KML_NS}}}Point")
        alt = 0.0 if altitude is None else float(altitude)
        ET.SubElement(point_node, f"{{{KML_NS}}}coordinates").text = f"{float(lon):.7f},{float(lat):.7f},{alt:.1f}"

    stations = list(data.get("stations") or [])
    tracks = list(data.get("tracks") or [])
    topology = list(data.get("topology") or [])

    if include_stations:
        station_folder = folder("Stations")
        for station in stations:
            description = "\n".join(
                item for item in [
                    f"Last heard: {station.get('last_heard') or ''}",
                    f"Info: {station.get('info') or ''}",
                    f"Path: {station.get('path') or ''}",
                ] if item.split(": ", 1)[-1]
            )
            point(
                station_folder,
                str(station.get("callsign") or "Station"),
                float(station["latitude"]),
                float(station["longitude"]),
                station.get("altitude"),
                description,
            )

    if include_positions:
        positions_folder = folder("Positions")
        for row in tracks:
            description = f"Timestamp: {row.get('timestamp') or ''}"
            point(
                positions_folder,
                f"{row.get('callsign') or 'Station'} @ {row.get('timestamp') or ''}",
                float(row["latitude"]),
                float(row["longitude"]),
                row.get("altitude"),
                description,
            )

    if include_tracklogs:
        track_folder = folder("Tracklogs")
        grouped: dict[str, list[dict]] = {}
        for row in tracks:
            call = str(row.get("callsign") or "").upper().strip()
            if call:
                grouped.setdefault(call, []).append(row)
        for call, rows in grouped.items():
            segments = _split_track_rows(rows)
            for index, segment in enumerate(segments, start=1):
                placemark = ET.SubElement(track_folder, f"{{{KML_NS}}}Placemark")
                name = call if len(segments) == 1 else f"{call} — segmento {index}"
                ET.SubElement(placemark, f"{{{KML_NS}}}name").text = name
                line = ET.SubElement(placemark, f"{{{KML_NS}}}LineString")
                ET.SubElement(line, f"{{{KML_NS}}}tessellate").text = "1"
                coordinates = []
                for row in segment:
                    alt = float(row.get("altitude") or 0.0)
                    coordinates.append(f"{float(row['longitude']):.7f},{float(row['latitude']):.7f},{alt:.1f}")
                ET.SubElement(line, f"{{{KML_NS}}}coordinates").text = " ".join(coordinates)

    if include_topology:
        topology_folder = folder("Topology")
        for edge in topology:
            placemark = ET.SubElement(topology_folder, f"{{{KML_NS}}}Placemark")
            source = str(edge.get("source") or "")
            target = str(edge.get("target") or "")
            ET.SubElement(placemark, f"{{{KML_NS}}}name").text = f"{source} → {target}"
            ET.SubElement(placemark, f"{{{KML_NS}}}description").text = (
                f"Kind: {edge.get('kind') or ''}\n"
                f"Packets: {edge.get('packet_count') or 0}\n"
                f"Last seen: {edge.get('last_seen') or ''}"
            )
            line = ET.SubElement(placemark, f"{{{KML_NS}}}LineString")
            ET.SubElement(line, f"{{{KML_NS}}}tessellate").text = "1"
            ET.SubElement(line, f"{{{KML_NS}}}coordinates").text = (
                f"{float(edge['source_lon']):.7f},{float(edge['source_lat']):.7f},0 "
                f"{float(edge['target_lon']):.7f},{float(edge['target_lat']):.7f},0"
            )

    return ET.tostring(root, encoding="utf-8", xml_declaration=True)


def _update_busy_reason() -> str:
    """v2.0.12: operação crítica que adia o OTA automático (o resto vem da interface: janela aberta,
    processamento em andamento, Configuração não salva)."""
    try:
        status = tnc_service.status() or {}
        if status.get("connected") and int(status.get("tx_queue") or 0) > 0:
            return "TNC transmitindo"
    except Exception:
        pass
    return ""


def create_app() -> Flask:
    app = Flask(__name__, template_folder="templates", static_folder="static")
    app.config["JSON_SORT_KEYS"] = False
    db.init_db()
    register_advanced_routes(app)
    register_v190_routes(app)
    register_v110_routes(app)
    register_v111_routes(app)
    register_v142_routes(app)
    register_planning_routes(app)
    diag.configure(db.DB_PATH.parent)
    updater.register_busy_check(_update_busy_reason)
    scheduled_message_service.start()
    retention.start_worker()
    version_announce.start_worker(service)
    start_device_ids_refresh()
    if not os.environ.get("PYTEST_CURRENT_TEST"):
        db_backup.start_worker()
        try:
            gps_service.apply_config(db.get_config())
        except Exception as exc:
            diag.log_event("gps_start_failed", error=str(exc))
    diag.log_event("flask_app_created", version=__version__)
    try:
        # Chegar até aqui confirma que a versão atual iniciou e abriu o banco.
        # Nesse ponto é seguro remover instaladores/pacotes antigos, preservando
        # apenas uma atualização realmente mais nova ainda pendente.
        updater.cleanup_obsolete_downloads(__version__)
    except Exception as exc:
        diag.log_event("update_cleanup_startup_error", error=str(exc))

    @app.before_request
    def diagnostics_request_start():
        note_remote_request(request.remote_addr or "", request.path)
        g._pt2vhf_diag_request = diag.begin_request(request.method, request.path)

    @app.after_request
    def diagnostics_request_end(response):
        token = getattr(g, "_pt2vhf_diag_request", None)
        diag.end_request(token, status=int(response.status_code))
        g._pt2vhf_diag_request = None
        return response

    @app.teardown_request
    def diagnostics_request_teardown(exc):
        token = getattr(g, "_pt2vhf_diag_request", None)
        if token:
            diag.end_request(token, status=500 if exc else None, error=f"{type(exc).__name__}: {exc}" if exc else None)
            g._pt2vhf_diag_request = None

    @app.get("/api/diagnostics/ping")
    def api_diagnostics_ping():
        return jsonify({"ok": True, "version": __version__, "active_requests": len(diag.active_requests())})

    @app.get("/api/diagnostics/status")
    def api_diagnostics_status():
        return jsonify({
            "ok": True,
            "version": __version__,
            "active_requests": diag.active_requests(),
            "log_path": str(diag.log_path()),
            "threads": [{"name": t.name, "ident": t.ident, "daemon": t.daemon} for t in threading.enumerate()],
        })

    @app.post("/api/diagnostics/map-provider-error")
    def api_diagnostics_map_provider_error():
        payload = request.get_json(silent=True) or {}
        provider = str(payload.get("provider") or "")[:40]
        detail = str(payload.get("detail") or "")[:240]
        diag.log_event("map_provider_error", provider=provider, detail=detail)
        return jsonify({"ok": True})

    @app.post("/api/diagnostics/client-event")
    def api_diagnostics_client_event():
        """Erros de JavaScript e resumo de renderização do mapa vindos do
        navegador/WebView, para diagnosticar diferenças entre máquinas."""
        payload = request.get_json(silent=True) or {}
        kind = str(payload.get("kind") or "")
        if kind not in {"js_error", "map_render"}:
            return jsonify({"ok": False, "error": "kind inválido"}), 400
        details = payload.get("details") if isinstance(payload.get("details"), dict) else {}
        clean = {
            str(key)[:40]: (value if isinstance(value, (bool, int, float)) or value is None else str(value)[:400])
            for key, value in list(details.items())[:30]
        }
        diag.log_event("client_" + kind, remote=request.remote_addr or "", **clean)
        return jsonify({"ok": True})

    @app.get("/api/diagnostics/log")
    def api_diagnostics_log():
        path = diag.log_path()
        if not path.exists():
            diag.log_event("diagnostics_log_requested")
        return send_file(path, as_attachment=True, download_name=f"PT2VHF_APRS_Client_diagnostics_v{__version__}.log", mimetype="text/plain")

    # v2.0.10: contribuição voluntária (PT2VHF Support). Nada é consultado até a tela ser aberta.
    support_routes.register(app)

    @app.get("/")
    def index():
        # v2.0.7: o HTML já sai com o idioma em uso, para a tela não abrir em português no exterior.
        try:
            app_language = str(db.get_config().get("language") or "en")
        except Exception:
            app_language = "en"
        html_lang = {"de-DE": "de", "it-IT": "it", "ja-JP": "ja", "pl-PL": "pl", "nl-NL": "nl", "th-TH": "th"}.get(app_language, app_language)
        # v2.0.10: a tela "Apoie o projeto" só aparece no próprio computador, nunca pela rede local.
        from .ble_transport import bleak_available
        return render_template("index.html", app_version=__version__, app_build_date=__build_date__,
                               ble_available=bleak_available(), app_language=app_language, html_lang=html_lang,
                               support_local=support_routes.is_local_request())

    @app.get("/api/layers/elevation/tile/<int:z>/<int:x>/<int:y>")
    def api_elevation_tile(z: int, x: int, y: int):
        try:
            raw = get_elevation_tile(z, x, y)
            response = Response(raw, mimetype="image/png")
            response.headers["Cache-Control"] = "public, max-age=86400"
            return response
        except ValueError as exc:
            return jsonify({"ok": False, "error": str(exc)}), 400
        except (urllib.error.URLError, TimeoutError, RuntimeError) as exc:
            diag.log_event("elevation_tile_error", z=z, x=x, y=y, error=str(exc))
            return jsonify({"ok": False, "error": str(exc)}), 502
        except Exception as exc:
            diag.log_event("elevation_tile_error", z=z, x=x, y=y, error=str(exc))
            return jsonify({"ok": False, "error": "Falha ao obter dados de elevação."}), 502

    @app.get("/api/system-metrics")
    def api_system_metrics():
        payload = diag.system_metrics()
        payload["active_requests"] = len(diag.active_requests())
        try:
            payload["tx_queue"] = int(service._tx_queue.qsize())
        except Exception:
            payload["tx_queue"] = 0
        try:
            tnc_status = tnc_service.status()
            payload["tnc_connected"] = bool(tnc_status.get("connected"))
            payload["tnc_tx_queue"] = int(tnc_status.get("tx_queue") or 0)
            payload["tnc_tx_paused"] = bool(tnc_status.get("tx_paused"))
        except Exception:
            payload["tnc_connected"] = False
            payload["tnc_tx_queue"] = 0
            payload["tnc_tx_paused"] = False

        cfg = db.get_config()
        alert_settings = {
            "enabled": bool(cfg.get("resource_alert_enabled", 1)),
            "cpu_critical_percent": int(cfg.get("resource_cpu_critical_percent") or 90),
            "memory_critical_percent": int(cfg.get("resource_memory_critical_percent") or 90),
            "sustain_seconds": int(cfg.get("resource_alert_sustain_seconds") or 30),
            "cooldown_minutes": int(cfg.get("resource_alert_cooldown_minutes") or 10),
            "hysteresis_points": 5,
        }
        payload["alert_settings"] = alert_settings
        alerts = diag.evaluate_resource_alerts(
            payload,
            enabled=alert_settings["enabled"],
            cpu_threshold=alert_settings["cpu_critical_percent"],
            memory_threshold=alert_settings["memory_critical_percent"],
            sustain_seconds=alert_settings["sustain_seconds"],
            cooldown_seconds=alert_settings["cooldown_minutes"] * 60,
            hysteresis_points=alert_settings["hysteresis_points"],
        )
        payload["critical_alerts"] = alerts
        if alerts:
            diag.log_event(
                "resource_critical_alert",
                version=__version__,
                platform=platform.platform(),
                alerts=alerts,
                app_cpu_percent=payload.get("app_cpu_percent"),
                app_memory_mb=payload.get("app_memory_mb"),
                app_memory_percent=payload.get("app_memory_percent"),
                system_cpu_percent=payload.get("system_cpu_percent"),
                system_memory_percent=payload.get("system_memory_percent"),
                system_memory_available_mb=payload.get("system_memory_available_mb"),
            )
        return jsonify(payload)

    @app.get("/api/status")
    def api_status():
        payload = service.status()
        payload.update(db.summary_counts())
        payload["tnc"] = tnc_service.status()
        local_info = local_server_runtime_info()
        local_info["access"] = lan_diagnostics(local_info, bool(db.get_config().get("web_lan_enabled")))
        payload["local_interface"] = local_info
        return jsonify(payload)

    @app.post("/api/local-interface/presence")
    def api_local_interface_presence():
        """Heartbeat for visible Web tabs from another LAN device."""
        info = local_server_runtime_info()
        if str(info.get("scope") or "local") != "lan":
            return jsonify({"ok": True, "tracked": False})
        data = request.get_json(silent=True) or {}
        if not isinstance(data, dict):
            return jsonify({"ok": False, "error": "Invalid presence payload"}), 400
        tracked = mark_remote_web_presence(
            request.remote_addr or "",
            str(data.get("session_id") or ""),
            bool(data.get("active", True)),
            lan_ipv4_candidates(),
        )
        return jsonify({"ok": True, "tracked": tracked})

    @app.get("/api/local-interface/remote-probe")
    def api_local_interface_remote_probe():
        """Open on the *second* device to prove HTTP reached this instance."""
        info = local_server_runtime_info()
        check = lan_diagnostics(info, bool(db.get_config().get("web_lan_enabled")))
        return jsonify({
            "ok": True, "server_received_request": True,
            "remote_address": str(request.remote_addr or ""),
            "lan_scope": check.get("scope"),
            "port": check.get("port"),
            "external_access_confirmed": bool(check.get("external_access_confirmed")),
        })

    @app.get("/api/local-interface/test")
    def api_local_interface_test():
        info = local_server_runtime_info()
        return jsonify(lan_diagnostics(info, bool(db.get_config().get("web_lan_enabled"))))

    @app.get("/api/retention")
    def api_retention_get():
        return jsonify(retention.get_policy())

    @app.post("/api/retention")
    def api_retention_save():
        try:
            payload = request.get_json(force=True) or {}
            result = retention.save_policy(payload.get("policies", {}),
                                           bool(payload.get("enabled", False)))
            return jsonify({"ok": True, **result})
        except (ValueError, TypeError) as exc:
            return jsonify({"ok": False, "error": str(exc)}), 400

    @app.get("/api/automations/version-announce")
    def api_version_announce_get():
        return jsonify(version_announce.settings())

    @app.post("/api/automations/version-announce")
    def api_version_announce_save():
        try:
            return jsonify({"ok": True, **version_announce.save_settings(request.get_json(silent=True) or {})})
        except ValueError as exc:
            return jsonify({"ok": False, "error": str(exc)}), 400

    @app.post("/api/automations/version-announce/skip")
    def api_version_announce_skip():
        return jsonify({"ok": True, **version_announce.skip_current()})

    @app.get("/api/database/check")
    def api_database_check():
        try:
            return jsonify(db_check.run_check())
        except Exception as exc:
            return jsonify({"ok": False, "status": "error", "error": str(exc), "checks": []}), 500

    @app.post("/api/database/repair")
    def api_database_repair():
        payload = request.get_json(silent=True) or {}
        if payload.get("confirm") is not True:
            return jsonify({"ok": False, "error": "Confirme o reparo da estrutura do banco."}), 400
        if not retention._lock.acquire(timeout=30.0):
            return jsonify({"ok": False, "error": "Manutenção do banco está ocupada; tente novamente."}), 409
        try:
            return jsonify(db_check.repair())
        except Exception as exc:
            return jsonify({"ok": False, "status": "error", "error": str(exc), "checks": []}), 500
        finally:
            retention._lock.release()

    @app.post("/api/retention/apply")
    def api_retention_apply():
        payload = request.get_json(silent=True) or {}
        if payload.get("confirm") is not True:
            return jsonify({"ok": False, "error": "Confirme a remoção de registros expirados."}), 400
        result = retention.apply_retention()
        return jsonify(result), (200 if result.get("ok") else 409)

    @app.get("/api/retention/clear/<category>/preview")
    def api_retention_clear_preview(category: str):
        try:
            return jsonify(category_clear.preview(category))
        except ValueError as exc:
            return jsonify({"error": str(exc)}), 400

    @app.post("/api/retention/clear/<category>")
    def api_retention_clear_start(category: str):
        # A cross-origin page must never be able to clear data from a local APRS server.
        origin = request.headers.get("Origin", "")
        if origin:
            from urllib.parse import urlsplit
            if urlsplit(origin).netloc.lower() != request.host.lower():
                return jsonify({"error": "Origem não autorizada."}), 403
        if request.headers.get("X-PT2VHF-Operation") != "category-clear" or not request.is_json:
            return jsonify({"error": "Requisição de manutenção inválida."}), 403
        try:
            data = request.get_json(silent=True) or {}
            return jsonify(category_clear.start(category, str(data.get("confirmation") or ""))), 202
        except ValueError as exc:
            return jsonify({"error": str(exc)}), 400
        except RuntimeError as exc:
            return jsonify({"error": str(exc)}), 409

    @app.get("/api/retention/clear/jobs/<job_id>")
    def api_retention_clear_job(job_id: str):
        value = category_clear.status(job_id)
        return jsonify(value) if value is not None else (jsonify({"error": "Job inexistente."}), 404)

    @app.delete("/api/retention/clear/jobs/<job_id>")
    def api_retention_clear_cancel(job_id: str):
        return jsonify({"ok": category_clear.cancel(job_id)})

    @app.get("/api/statistics/categories")
    def api_statistics_categories():
        try:
            return jsonify(category_statistics.category_counts(int(request.args.get("hours", 0))))
        except (TypeError, ValueError) as exc:
            return jsonify({"error": str(exc)}), 400

    @app.post("/api/retention/reset")
    def api_retention_reset():
        return jsonify({"ok": True, **retention.save_policy(
            dict(retention.DEFAULT_DAYS), enabled=False)})

    @app.post("/api/local-interface/firewall/allow")
    def api_allow_local_interface_firewall():
        local_info = local_server_runtime_info()
        if str(local_info.get("scope") or "local") != "lan":
            return jsonify({"ok": False, "error": "Habilite o acesso Web LAN e reinicie a aplicação antes de liberar o firewall."}), 409
        result = request_windows_firewall_rule(local_info.get("port"))
        return jsonify(result), (200 if result.get("ok") else 400)

    @app.get("/api/current-version-info")
    def api_current_version_info():
        cfg = db.get_config()
        counts = db.summary_counts()
        info = notes_for(__version__, cfg.get("language"))
        info["existing_install"] = bool(
            str(cfg.get("callsign") or "").strip()
            or int(counts.get("stations") or 0)
            or int(counts.get("messages") or 0)
        )
        return jsonify(info)

    @app.get("/api/update-status")
    def api_update_status():
        force = str(request.args.get("force", "")).lower() in {"1", "true", "yes"}
        return jsonify(get_update_status(force=force))

    def _install_latest_update():
        try:
            diag.log_event(
                "update_install_http_requested",
                current_version=__version__,
                method=request.method,
                path=request.path,
            )
            data = request.get_json(silent=True) or {}
            if bool(data.get("auto")):
                busy = updater.operation_busy()
                if busy:
                    return jsonify({"ok": False, "busy": busy, "error": "Atualização adiada: " + busy}), 409
            status = get_update_status(force=True)
            if not status.get("update_available"):
                return jsonify({"ok": False, "error": "Não há uma versão mais recente disponível."}), 409
            if not status.get("asset_ready") or not status.get("asset_url") or not status.get("asset_name"):
                return jsonify({
                    "ok": False,
                    "error": status.get("error") or "O pacote compatível com esta plataforma ainda não está disponível.",
                }), 409
            if not status.get("install_supported"):
                return jsonify({
                    "ok": False,
                    "error": "Esta execução não permite instalação automática. Use a página https://www.pt2vhf.com/aprs.",
                    "release_url": status.get("release_url"),
                }), 409

            result = updater.download_and_install(
                str(status["latest_version"]),
                {
                    "name": status["asset_name"],
                    "url": status["asset_url"],
                    "size": status.get("asset_size") or 0,
                    "digest": status.get("asset_digest") or "",
                },
            )
            return jsonify(result)
        except RuntimeError as exc:
            diag.log_event("update_install_http_failed", error=str(exc), kind="runtime")
            return jsonify({"ok": False, "error": str(exc)}), 409
        except Exception as exc:
            diag.log_event("update_install_http_failed", error=str(exc), kind=type(exc).__name__)
            return jsonify({"ok": False, "error": str(exc)}), 500

    @app.post("/api/update/install")
    def api_update_install():
        return _install_latest_update()

    @app.post("/api/update/download")
    def api_update_download():
        # Compatibilidade com versões que ainda chamam a rota antiga.
        return _install_latest_update()

    @app.get("/api/update/last-result")
    def api_update_last_result():
        # v2.0.12: resultado do último OTA no Windows (uma vez só; o arquivo em %TEMP% é apagado ao ler).
        if str(request.remote_addr or "") not in {"127.0.0.1", "::1", "localhost"}:
            return jsonify({"report": None})
        try:
            return jsonify({"report": updater.last_update_report(__version__)})
        except Exception as exc:
            diag.log_event("update_last_result_error", error=str(exc))
            return jsonify({"report": None})

    @app.get("/api/update/busy")
    def api_update_busy():
        return jsonify({"busy": updater.operation_busy()})

    @app.get("/api/update/progress")
    def api_update_progress():
        return jsonify(updater.download_progress())

    @app.get("/api/update/pending")
    def api_update_pending():
        return jsonify({
            "pending": updater.pending_update(),
            "rollback": updater.rollback_available(),
            "auto_update": bool(db.get_config().get("auto_install_updates", 1)),
            "mode": updater.current_update_mode(),
            "install_supported": updater.install_supported(),
        })

    @app.post("/api/update/rollback")
    def api_update_rollback():
        try:
            if not updater.rollback_available():
                return jsonify({"ok": False, "error": "Não existe backup portátil disponível para restauração."}), 404
            if not updater.restore_windows_portable_backup():
                return jsonify({"ok": False, "error": "Não foi possível iniciar o rollback."}), 500
            return jsonify({"ok": True, "message": "Rollback iniciado. A aplicação será reiniciada."})
        except Exception as exc:
            return jsonify({"ok": False, "error": str(exc)}), 500

    @app.get("/api/tnc/status")
    def api_tnc_status():
        return jsonify({"ok": True, "status": tnc_service.status(), "config": get_tnc_config()})

    @app.get("/api/tnc/rx-monitor")
    def api_tnc_rx_monitor():
        try:
            since = int(request.args.get("since") or 0)
        except ValueError:
            since = 0
        return jsonify({"ok": True, **tnc_service.rx_monitor(since)})

    @app.post("/api/tnc/listen-test")
    def api_tnc_listen_test():
        data = request.get_json(silent=True) or {}
        return jsonify(tnc_listen.listen_test(data.get("seconds", 10)))

    @app.get("/api/tnc/ports")
    def api_tnc_ports():
        force = str(request.args.get("refresh") or "").strip().lower() in {"1", "true", "yes", "on"}
        quick = str(request.args.get("quick") or "").strip().lower() in {"1", "true", "yes", "on"}
        return jsonify({
            "ok": True,
            "ports": tnc_service.available_ports(force=force, full_scan=not quick),
        })

    @app.post("/api/app/quit")
    def api_app_quit():
        # v1.15.7: botão Sair no modo navegador (Linux sem GTK/Qt, relato KD4E).
        # Só a própria máquina pode encerrar; acesso pela rede local não.
        if str(request.remote_addr or "") not in {"127.0.0.1", "::1", "localhost"}:
            return jsonify({"ok": False, "error": "Encerrar só é permitido no próprio computador."}), 403
        diag.log_event("app_quit_requested", source="web_ui")
        updater._request_exit_after(0.6)
        return jsonify({"ok": True})

    @app.post("/api/tnc/kenwood-kiss")
    def api_tnc_kenwood_kiss():
        from .tnc_service import get_tnc_config, kenwood_tnc_kiss
        if tnc_service.status().get("connected"):
            return jsonify({"ok": False, "error": "Desconecte o TNC antes de mudar o modo KISS do rádio."}), 409
        data = request.get_json(silent=True) or {}
        try:
            result = kenwood_tnc_kiss(get_tnc_config(), bool(data.get("enable", True)))
        except Exception as exc:
            return jsonify({"ok": False, "error": str(exc)}), 400
        return jsonify({"ok": True, **result})

    @app.get("/api/tnc/modem/devices")
    def api_tnc_modem_devices():
        """v2.1: placas de som como o Dire Wolf embutido as enxerga (nomes exatos para o ADEVICE)."""
        from .embedded_modem import list_audio_devices
        return jsonify({"ok": True, **list_audio_devices()})

    @app.get("/api/tnc/modem/status")
    def api_tnc_modem_status():
        from .embedded_modem import modem
        return jsonify({"ok": True, **modem.status()})

    @app.post("/api/tnc/ble/scan")
    def api_tnc_ble_scan():
        """v2.1: procura TNCs KISS por Bluetooth LE (LoRa APRS) por alguns segundos."""
        from .ble_transport import scan
        try:
            return jsonify({"ok": True, "devices": scan()})
        except Exception as exc:
            return jsonify({"ok": False, "error": str(exc), "devices": []}), 400

    @app.get("/api/tnc/detect-software")
    def api_tnc_detect_software():
        from .tnc_service import detect_soft_tnc
        return jsonify({"ok": True, "found": detect_soft_tnc()})

    @app.post("/api/tnc/connect")
    def api_tnc_connect():
        try:
            tnc_service.connect()
            return jsonify({"ok": True, "status": tnc_service.status()})
        except Exception as exc:
            return jsonify({"ok": False, "error": str(exc)}), 400

    @app.post("/api/tnc/disconnect")
    def api_tnc_disconnect():
        tnc_service.disconnect()
        return jsonify({"ok": True, "status": tnc_service.status()})

    @app.post("/api/tnc/tx/stop")
    def api_tnc_tx_stop():
        tnc_service.emergency_stop_tx()
        return jsonify({"ok": True, "status": tnc_service.status()})

    @app.post("/api/tnc/tx/resume")
    def api_tnc_tx_resume():
        try:
            tnc_service.resume_tx()
            return jsonify({"ok": True, "status": tnc_service.status()})
        except Exception as exc:
            return jsonify({"ok": False, "error": str(exc)}), 400

    @app.get("/api/tnc/config")
    def api_tnc_config():
        return jsonify(get_tnc_config())

    @app.post("/api/tnc/config")
    def api_tnc_save_config():
        try:
            before = get_tnc_config()
            saved = save_tnc_config(request.get_json(force=True) or {})
            from .tnc_service import TNC_RECONNECT_KEYS as reconnect_keys
            changed = any(before.get(key) != saved.get(key) for key in reconnect_keys)
            if changed and tnc_service.status().get("wanted"):
                tnc_service.reconnect()
            return jsonify({"ok": True, "config": saved, "status": tnc_service.status()})
        except Exception as exc:
            return jsonify({"ok": False, "error": str(exc)}), 400

    @app.get("/api/gps/status")
    def api_gps_status():
        return jsonify({"ok": True, **gps_service.status()})

    @app.post("/api/notify")
    def api_notify():
        """v2.0.7: aviso do sistema para mensagem recebida, só para a janela deste computador."""
        if str(request.remote_addr or "") not in {"127.0.0.1", "::1", "localhost"}:
            return jsonify({"ok": False, "reason": "remote"}), 403
        if not int(db.get_config().get("desktop_notifications", 1)):
            return jsonify({"ok": False, "reason": "disabled"})
        body = request.get_json(force=True) or {}
        return jsonify(desktop_notify.notify(body.get("title"), body.get("body")))

    @app.get("/api/db/backups")
    def api_db_backups():
        return jsonify({"ok": True, "backups": db_backup.list_backups(), "pending_restore": db_backup.pending_restore(),
                        "last_restore": db_backup.LAST_RESTORE, "folder": str(db_backup.backup_dir())})

    @app.post("/api/db/backups")
    def api_db_backup_now():
        result = db_backup.make_backup(manual=True)
        return jsonify({**result, "backups": db_backup.list_backups()}), (200 if result.get("ok") else 500)

    @app.post("/api/db/backups/restore")
    def api_db_backup_restore():
        if str(request.remote_addr or "") not in {"127.0.0.1", "::1", "localhost"}:
            return jsonify({"ok": False, "error": "Restaurar o banco só é permitido no próprio computador."}), 403
        body = request.get_json(force=True) or {}
        try:
            pending = db_backup.schedule_restore(str(body.get("name") or ""))
            return jsonify({"ok": True, "pending_restore": pending})
        except ValueError as exc:
            return jsonify({"ok": False, "error": str(exc)}), 404

    @app.post("/api/db/backups/cancel-restore")
    def api_db_backup_cancel_restore():
        return jsonify({"ok": db_backup.cancel_restore(), "pending_restore": db_backup.pending_restore()})

    @app.get("/api/tnc/profiles")
    def api_tnc_profiles():
        from .tnc_service import list_tnc_profiles
        return jsonify({"ok": True, "profiles": list_tnc_profiles()})

    @app.post("/api/tnc/profiles")
    def api_tnc_profile_save():
        from .tnc_service import list_tnc_profiles, save_tnc_profile
        body = request.get_json(force=True) or {}
        try:
            saved = save_tnc_profile(body.get("name"), body.get("config") or None)
            return jsonify({"ok": True, "profile": saved, "profiles": list_tnc_profiles()})
        except ValueError as exc:
            return jsonify({"ok": False, "error": str(exc)}), 400

    @app.post("/api/tnc/profiles/load")
    def api_tnc_profile_load():
        """Carrega o perfil como configuração atual; reconecta se o TNC estava em uso e o transporte mudou."""
        from .tnc_service import load_tnc_profile
        body = request.get_json(force=True) or {}
        try:
            profile = load_tnc_profile(body.get("name"))
            before = get_tnc_config()
            saved = save_tnc_config(profile["config"])
            from .tnc_service import TNC_RECONNECT_KEYS as reconnect_keys
            if any(before.get(key) != saved.get(key) for key in reconnect_keys) and tnc_service.status().get("wanted"):
                tnc_service.reconnect()
            return jsonify({"ok": True, "name": profile["name"], "config": saved, "status": tnc_service.status()})
        except KeyError as exc:
            return jsonify({"ok": False, "error": str(exc.args[0])}), 404
        except ValueError as exc:
            return jsonify({"ok": False, "error": str(exc)}), 400

    @app.post("/api/tnc/profiles/delete")
    def api_tnc_profile_delete():
        from .tnc_service import delete_tnc_profile, list_tnc_profiles
        body = request.get_json(force=True) or {}
        try:
            removed = delete_tnc_profile(body.get("name"))
            return jsonify({"ok": removed, "profiles": list_tnc_profiles()}), (200 if removed else 404)
        except ValueError as exc:
            return jsonify({"ok": False, "error": str(exc)}), 400

    @app.get("/api/tnc/frames")
    def api_tnc_frames():
        try:
            return jsonify(list_frames(int(request.args.get("limit", 250))))
        except Exception as exc:
            return jsonify({"error": str(exc)}), 400

    @app.get("/api/tnc/decisions")
    def api_tnc_decisions():
        try:
            return jsonify(list_decisions(int(request.args.get("limit", 250))))
        except Exception as exc:
            return jsonify({"error": str(exc)}), 400

    @app.get("/api/tnc/heard")
    def api_tnc_heard():
        try:
            return jsonify(heard_stations(int(request.args.get("limit", 250))))
        except Exception as exc:
            return jsonify({"error": str(exc)}), 400

    @app.get("/api/tnc/optimizer")
    def api_tnc_optimizer():
        return jsonify(tnc_service.optimizer_report())

    @app.get("/api/tnc/statistics")
    def api_tnc_statistics():
        return jsonify(tnc_statistics())

    @app.post("/api/connect")
    def api_connect():
        try:
            service.connect()
            return jsonify({"ok": True, "status": service.status()})
        except Exception as exc:
            return jsonify({"ok": False, "error": str(exc)}), 400

    @app.post("/api/disconnect")
    def api_disconnect():
        service.disconnect()
        return jsonify({"ok": True, "status": service.status()})

    @app.get("/api/config")
    def api_get_config():
        cfg = db.get_config()
        cfg["passcode_set"] = bool(cfg.get("passcode"))
        return jsonify(cfg)

    @app.post("/api/config/reset")
    def api_reset_config():
        try:
            service.disconnect()
            cfg = db.reset_config()
            return jsonify({"ok": True, "config": cfg})
        except Exception as exc:
            return jsonify({"ok": False, "error": str(exc)}), 400

    @app.post("/api/config")
    def api_save_config():
        try:
            before = db.get_config()
            saved = db.save_config(request.get_json(force=True) or {})

            connection_keys = {
                "callsign", "ssid", "server", "port", "passcode",
                "aprs_filter", "latitude", "longitude",
            }
            changed = any(before.get(key) != saved.get(key) for key in connection_keys)
            register_station_now(before, saved)
            try:
                gps_service.apply_config(saved)
            except Exception as exc:
                diag.log_event("gps_apply_failed", error=str(exc))
            status = service.status()
            reconnected = False
            if changed and status.get("wanted"):
                service.reconnect()
                reconnected = True

            return jsonify({"ok": True, "config": saved, "reconnected": reconnected,
                            "restart_required": before.get("web_lan_enabled") != saved.get("web_lan_enabled")})
        except Exception as exc:
            return jsonify({"ok": False, "error": str(exc)}), 400

    @app.get("/api/config/export")
    def api_export_config():
        payload = json.dumps(db.export_config(), indent=2, ensure_ascii=False).encode("utf-8")
        return send_file(
            io.BytesIO(payload),
            as_attachment=True,
            download_name="pt2vhf_aprs_config.json",
            mimetype="application/json",
        )

    @app.post("/api/config/import")
    def api_import_config():
        try:
            if "file" not in request.files:
                raise ValueError("Selecione um arquivo JSON.")
            data = json.load(request.files["file"].stream)
            cfg = db.import_config(data)
            return jsonify({"ok": True, "config": cfg})
        except Exception as exc:
            return jsonify({"ok": False, "error": str(exc)}), 400

    @app.get("/api/map-state")
    def api_get_map_state():
        return jsonify(db.get_map_state())

    @app.post("/api/map-state")
    def api_save_map_state():
        try:
            data = request.get_json(force=True)
            db.save_map_state(data["latitude"], data["longitude"], data["zoom"])
            return jsonify({"ok": True})
        except Exception as exc:
            return jsonify({"ok": False, "error": str(exc)}), 400

    @app.get("/api/map-data")
    def api_map_data():
        return jsonify(db.map_data())

    @app.get("/api/export/kml")
    def api_export_kml():
        try:
            def enabled(name: str) -> bool:
                return str(request.args.get(name, "1")).lower() not in {"0", "false", "no", "off"}

            try:
                hours = float(request.args.get("hours", 0))
            except (TypeError, ValueError):
                hours = 0.0

            options = {
                "include_stations": enabled("stations"),
                "include_positions": enabled("positions"),
                "include_tracklogs": enabled("tracklogs"),
                "include_topology": enabled("topology"),
            }
            if not any(options.values()):
                return jsonify({"error": "Selecione pelo menos uma camada para exportar."}), 400

            payload = db.geographic_export_data(hours)
            if options["include_topology"]:
                # KML must use the same historical geometry as the on-screen
                # map; exporting the latest GPS of a mobile would rubber-band RF.
                payload["topology"] = topology_map.list_map_edges(hours)
            content = _kml_document(payload, **options)
            stamp = datetime.now().strftime("%Y%m%d_%H%M%S")
            filename = f"PT2VHF_APRS_Client_{stamp}.kml"
            return Response(
                content,
                mimetype="application/vnd.google-earth.kml+xml",
                headers={"Content-Disposition": f'attachment; filename="{filename}"'},
            )
        except Exception as exc:
            diag.log_event("kml_export_failed", error=str(exc))
            return jsonify({"error": str(exc)}), 400

    @app.get("/api/export/topology-json")
    def api_export_topology_json():
        try:
            try:
                hours = float(request.args.get("hours", 0))
            except (TypeError, ValueError):
                hours = 0.0
            full = str(request.args.get("full", "0")).lower() in {"1", "true", "yes", "on"}
            payload = _topology_diagnostic_payload(hours, full=full)
            content = json.dumps(payload, indent=2, ensure_ascii=False).encode("utf-8")
            stamp = datetime.now().strftime("%Y%m%d_%H%M%S")
            filename = f"PT2VHF_APRS_Diagnostico_{stamp}.json"
            return Response(
                content,
                mimetype="application/json",
                headers={
                    "Content-Disposition": f'attachment; filename="{filename}"',
                    "Cache-Control": "no-store",
                },
            )
        except Exception as exc:
            diag.log_event("topology_json_export_failed", error=str(exc))
            return jsonify({"error": str(exc)}), 400

    @app.post("/api/queries/send")
    def api_send_query():
        try:
            data = request.get_json(force=True) or {}
            result = service.send_query(
                data.get("to", ""),
                data.get("query_type", ""),
                data.get("heard_callsign", ""),
            )
            return jsonify({"ok": True, **result})
        except Exception as exc:
            return jsonify({"ok": False, "error": str(exc)}), 400

    @app.get("/api/queries")
    def api_queries():
        try:
            peer = str(request.args.get("station") or "").upper().strip()
            limit = int(request.args.get("limit", 100))
            return jsonify(db.list_aprs_queries(peer, limit))
        except Exception as exc:
            return jsonify({"error": str(exc)}), 400

    @app.get("/api/queries/<int:query_id>")
    def api_query_detail(query_id: int):
        payload = db.aprs_query_detail(query_id)
        if not payload:
            return jsonify({"error": "Query APRS não encontrada."}), 404
        return jsonify(payload)

    @app.get("/api/topology")
    def api_topology():
        try:
            hours = float(request.args.get("hours", 0))
        except (TypeError, ValueError):
            hours = 0.0
        return jsonify(topology_map.list_map_edges(hours))

    @app.get("/api/topology/rf-coverage")
    def api_topology_rf_coverage():
        try:
            hours = float(request.args.get("hours", 0))
        except (TypeError, ValueError):
            hours = 0
        # v1.14.51: mapa de calor com todo ponto de transmissão/recepção RF.
        # v1.14.53: tabela própria, com retenção independente (categoria rf_coverage).
        return jsonify(rf_coverage.list_points(hours))

    @app.get("/api/topology/rf-origins")
    def api_topology_rf_origins():
        query = str(request.args.get("q") or "").upper().strip()
        try:
            hours = float(request.args.get("hours", 0))
            limit = int(request.args.get("limit", 80))
        except (TypeError, ValueError):
            hours, limit = 0.0, 80
        return jsonify(db.list_rf_route_origins(hours=hours, query=query, limit=limit))

    @app.get("/api/topology/rf-candidates")
    def api_topology_rf_candidates():
        source = str(request.args.get("source") or "").upper().strip()
        query = str(request.args.get("q") or "").upper().strip()
        try:
            hours = float(request.args.get("hours", 0))
            limit = int(request.args.get("limit", 80))
        except (TypeError, ValueError):
            hours, limit = 0.0, 80
        return jsonify(db.list_rf_route_candidates(source, hours=hours, query=query, limit=limit))

    @app.get("/api/topology/rf-routes")
    def api_topology_rf_routes():
        source = str(request.args.get("source") or "").upper().strip()
        target = str(request.args.get("target") or "").upper().strip()
        try:
            hours = float(request.args.get("hours", 0))
            max_routes = int(request.args.get("max_routes", 12))
            max_hops = int(request.args.get("max_hops", 12))
        except (TypeError, ValueError):
            hours, max_routes, max_hops = 0.0, 12, 12
        return jsonify(db.list_rf_routes(
            source,
            target,
            hours=hours,
            max_routes=max_routes,
            max_hops=max_hops,
        ))

    @app.get("/api/topology/rf-possible-routes")
    def api_topology_rf_possible_routes():
        source = str(request.args.get("source") or "").upper().strip()
        target = str(request.args.get("target") or "").upper().strip()
        try:
            hours = float(request.args.get("hours", 0))
            max_hops = int(request.args.get("max_hops", 12))
            limit = int(request.args.get("limit", 12))
        except (ValueError, TypeError):
            return jsonify({"error": "Parâmetros numéricos inválidos."}), 400
        if not source or not target:
            return jsonify({"error": "Informe origem e destino."}), 400
        return jsonify(explore_possible_routes(
            source, target, hours=hours, max_hops=max_hops, limit=limit,
        ))

    @app.get("/api/topology/stats")
    def api_topology_stats():
        try:
            hours = int(request.args.get("hours", 0))
            force = str(request.args.get("refresh", "")).lower() in {"1", "true", "yes"}
            payload = _topology_stats_payload(hours, force=force)
            return jsonify(payload)
        except Exception as exc:
            diag.log_event("topology_stats_failed", error=str(exc))
            return jsonify({"error": str(exc), "partial": True}), 500

    @app.post("/api/topology/rf-records/jobs")
    def api_start_topology_rf_records_job():
        data = request.get_json(silent=True) or {}
        try:
            hours = int(data.get("hours", request.args.get("hours", 0)) or 0)
            limit = int(data.get("limit", request.args.get("limit", 10)) or 10)
            max_hops = int(data.get("max_hops", request.args.get("max_hops", 6)) or 6)
            force = bool(data.get("force", False))
        except (TypeError, ValueError):
            hours, limit, max_hops, force = 0, 10, 6, False
        metric = str(data.get("metric", request.args.get("metric", "direct")) or "direct")
        payload = _start_rf_record_job(hours, limit, max_hops, force=force, metric=metric)
        return jsonify(payload), (202 if payload.get("status") in {"queued", "running"} else 200)

    @app.get("/api/topology/rf-records/jobs/<job_id>")
    def api_topology_rf_records_job_status(job_id: str):
        _prune_rf_record_jobs()
        with _rf_record_jobs_lock:
            job = _rf_record_jobs.get(str(job_id or ""))
            if not job:
                return jsonify({"error": "Job de Recordes RF não encontrado.", "status": "missing"}), 404
            return jsonify(_rf_record_job_public(job))

    @app.delete("/api/topology/rf-records/jobs/<job_id>")
    def api_cancel_topology_rf_records_job(job_id: str):
        with _rf_record_jobs_lock:
            job = _rf_record_jobs.get(str(job_id or ""))
            if not job:
                return jsonify({"ok": False, "error": "Job de Recordes RF não encontrado."}), 404
            job["cancel_event"].set()
            if job.get("status") == "queued":
                job["status"] = "cancelled"
                job["phase"] = "cancelled"
                job["message"] = "Cálculo cancelado"
                job["updated_monotonic"] = time.monotonic()
            return jsonify({"ok": True, **_rf_record_job_public(job)})

    @app.get("/api/topology/rf-records")
    def api_topology_rf_records():
        """Compatibilidade: cálculo síncrono com cache e orçamento interno."""
        try:
            hours = int(request.args.get("hours", 0))
            limit = int(request.args.get("limit", 10))
            max_hops = int(request.args.get("max_hops", 6))
        except (TypeError, ValueError):
            hours, limit, max_hops = 0, 10, 6
        started = time.monotonic()
        try:
            records = db.list_rf_route_records(
                hours=hours,
                limit=limit,
                max_hops=max_hops,
                deadline_seconds=45.0,
            )
            duration_ms = (time.monotonic() - started) * 1000.0
            if duration_ms >= 250:
                diag.log_event(
                    "topology_stats_component",
                    component="rf_route_records_endpoint",
                    hours=hours,
                    duration_ms=round(duration_ms, 1),
                    records=len(records or []),
                )
            return jsonify({"records": records, "duration_ms": round(duration_ms, 1)})
        except Exception as exc:
            duration_ms = (time.monotonic() - started) * 1000.0
            diag.log_event(
                "rf_route_records_failed",
                error=str(exc),
                hours=hours,
                duration_ms=round(duration_ms, 1),
            )
            return jsonify({
                "records": [],
                "error": str(exc),
                "duration_ms": round(duration_ms, 1),
                "retryable": True,
            }), 503

    @app.get("/api/topology/timeline")
    def api_topology_timeline():
        try:
            hours = int(request.args.get("hours", 0))
            limit = int(request.args.get("limit", 2500))
        except (TypeError, ValueError):
            hours, limit = 0, 2500
        return jsonify(db.topology_timeline(hours, limit))

    @app.get("/api/traffic/overview")
    def api_traffic_overview():
        try:
            hours = int(request.args.get("hours", 0))
            bins = int(request.args.get("bins", 120))
            start = str(request.args.get("start") or "").strip() or None
            end = str(request.args.get("end") or "").strip() or None
            return jsonify(db.packet_traffic_overview(hours=hours, bins=bins, start=start, end=end))
        except Exception as exc:
            return jsonify({"first_timestamp": None, "last_timestamp": None, "total": 0, "bins": [], "error": str(exc)}), 400

    @app.get("/api/traffic/events")
    def api_traffic_events():
        try:
            if str(request.args.get("bootstrap", "")).lower() in {"1", "true", "yes"}:
                return jsonify({"events": [], "last_id": db.latest_packet_id(), "complete": False})
            after_id = int(request.args.get("after_id", 0))
            hours = int(request.args.get("hours", 0))
            limit = int(request.args.get("limit", 1000))
            start = str(request.args.get("start") or "").strip() or None
            end = str(request.args.get("end") or "").strip() or None
            return jsonify(db.packet_traffic_events(
                after_id=after_id,
                hours=hours,
                limit=limit,
                start=start,
                end=end,
            ))
        except Exception as exc:
            return jsonify({"events": [], "last_id": db.latest_packet_id(), "error": str(exc)}), 400

    @app.get("/api/favorites")
    def api_favorites():
        return jsonify(db.list_favorites())

    @app.post("/api/favorites/<callsign>")
    def api_set_favorite(callsign: str):
        try:
            data = request.get_json(silent=True) or {}
            favorite = bool(data.get("favorite", True))
            db.set_favorite(callsign, favorite)
            return jsonify({"ok": True, "callsign": callsign.upper(), "favorite": favorite})
        except Exception as exc:
            return jsonify({"ok": False, "error": str(exc)}), 400

    @app.get("/api/stations")
    def api_stations():
        return jsonify(db.list_stations(request.args.get("filter", "")))

    @app.get("/api/stations/<callsign>/rf-heard")
    def api_station_rf_heard(callsign: str):
        try:
            hours = float(request.args.get("hours", 0))
            limit = int(request.args.get("limit", 100))
            return jsonify(db.list_rf_received_by(callsign, hours=hours, limit=limit))
        except Exception as exc:
            return jsonify({"error": str(exc)}), 400

    @app.post("/api/tracks/clear")
    def api_clear_tracklogs():
        deleted = db.clear_tracklogs()
        return jsonify({"ok": True, "deleted": deleted})

    @app.post("/api/stations/clear")
    def api_clear_stations():
        deleted = db.clear_stations()
        return jsonify({"ok": True, "deleted": deleted})

    @app.get("/api/messages")
    def api_messages():
        mine = str(request.args.get("mine", "")).lower() in {"1", "true", "yes"}
        station = full_callsign(db.get_config()) if mine else ""
        return jsonify(db.list_messages(
            request.args.get("q", request.args.get("from", "")),
            station_filter=station,
        ))

    @app.post("/api/messages/<int:row_id>/read")
    def api_mark_message_read(row_id: int):
        return jsonify({"ok": True, "updated": db.mark_message_read(row_id)})

    @app.post("/api/messages/conversation/read")
    def api_mark_conversation_read():
        data = request.get_json(silent=True) or {}
        contact = str(data.get("contact") or "").upper().strip()
        own = full_callsign(db.get_config())
        return jsonify({"ok": True, "updated": db.mark_conversation_read(contact, own)})

    @app.post("/api/messages/<int:row_id>/cancel")
    def api_cancel_message(row_id: int):
        cancelled = db.cancel_message_retries(row_id)
        if not cancelled:
            return jsonify({"ok": False, "error": "Esta mensagem não está aguardando reenvio."}), 409
        return jsonify({"ok": True, "cancelled": cancelled})

    @app.post("/api/messages/<int:row_id>/retry")
    def api_retry_message(row_id: int):
        try:
            data = request.get_json(silent=True) or {}
            result = service.retry_message(
                row_id,
                route=data.get("route", "auto"),
                path=data.get("path", ""),
            )
            return jsonify({"ok": True, **result})
        except Exception as exc:
            return jsonify({"ok": False, "error": str(exc)}), 400

    @app.post("/api/messages/clear")
    def api_clear_messages():
        deleted = db.clear_messages()
        return jsonify({"ok": True, "deleted": deleted})

    @app.get("/api/messages/scheduled")
    def api_scheduled_messages():
        return jsonify(db.list_scheduled_messages())

    @app.post("/api/messages/scheduled")
    def api_create_scheduled_message():
        try:
            payload = prepare_schedule_payload(request.get_json(force=True) or {})
            saved = db.save_scheduled_message(payload)
            scheduled_message_service.wake()
            return jsonify({"ok": True, "schedule": saved})
        except Exception as exc:
            return jsonify({"ok": False, "error": str(exc)}), 400

    @app.put("/api/messages/scheduled/<int:schedule_id>")
    def api_update_scheduled_message(schedule_id: int):
        try:
            existing = db.get_scheduled_message(schedule_id)
            if not existing:
                return jsonify({"ok": False, "error": "Agendamento não encontrado."}), 404
            payload = prepare_schedule_payload(request.get_json(force=True) or {}, existing)
            saved = db.save_scheduled_message(payload, schedule_id)
            scheduled_message_service.wake()
            return jsonify({"ok": True, "schedule": saved})
        except Exception as exc:
            return jsonify({"ok": False, "error": str(exc)}), 400

    @app.delete("/api/messages/scheduled/<int:schedule_id>")
    def api_delete_scheduled_message(schedule_id: int):
        deleted = db.delete_scheduled_message(schedule_id)
        return jsonify({"ok": bool(deleted), "deleted": deleted})

    @app.post("/api/messages/scheduled/<int:schedule_id>/toggle")
    def api_toggle_scheduled_message(schedule_id: int):
        try:
            schedule = db.get_scheduled_message(schedule_id)
            if not schedule:
                return jsonify({"ok": False, "error": "Agendamento não encontrado."}), 404
            enabled = bool((request.get_json(silent=True) or {}).get("enabled", not schedule.get("enabled")))
            if enabled:
                payload = prepare_schedule_payload({**schedule, "enabled": True}, schedule)
                next_run_at = payload.get("next_run_at")
            else:
                next_run_at = None
            db.set_scheduled_enabled(schedule_id, enabled, next_run_at)
            scheduled_message_service.wake()
            return jsonify({"ok": True, "schedule": db.get_scheduled_message(schedule_id)})
        except Exception as exc:
            return jsonify({"ok": False, "error": str(exc)}), 400

    @app.post("/api/messages/scheduled/<int:schedule_id>/run-now")
    def api_run_scheduled_message_now(schedule_id: int):
        try:
            scheduled_message_service.execute_now(schedule_id)
            return jsonify({"ok": True, "queued": True})
        except Exception as exc:
            return jsonify({"ok": False, "error": str(exc)}), 400

    @app.get("/api/messages/recipient-groups")
    def api_recipient_groups():
        return jsonify(db.list_recipient_groups())

    @app.post("/api/messages/recipient-groups")
    def api_create_recipient_group():
        try:
            return jsonify({"ok": True, "group": db.save_recipient_group(request.get_json(force=True) or {})})
        except Exception as exc:
            return jsonify({"ok": False, "error": str(exc)}), 400

    @app.put("/api/messages/recipient-groups/<int:group_id>")
    def api_update_recipient_group(group_id: int):
        try:
            return jsonify({"ok": True, "group": db.save_recipient_group(request.get_json(force=True) or {}, group_id)})
        except Exception as exc:
            return jsonify({"ok": False, "error": str(exc)}), 400

    @app.delete("/api/messages/recipient-groups/<int:group_id>")
    def api_delete_recipient_group(group_id: int):
        deleted = db.delete_recipient_group(group_id)
        return jsonify({"ok": bool(deleted), "deleted": deleted})

    @app.post("/api/messages/send")
    def api_send_message():
        try:
            data = request.get_json(force=True) or {}
            message_type = str(data.get("type") or "message").lower()

            if message_type == "message":
                result = service.queue_message_parts(
                    data.get("to", ""),
                    data.get("message", ""),
                    route=data.get("route", "auto"),
                    path=data.get("path", ""),
                )
            elif message_type in {"bulletin", "group_bulletin", "announcement"}:
                group = data.get("group", "") if message_type == "group_bulletin" else ""
                bulletin_id = data.get("bulletin_id", "A" if message_type == "announcement" else "0")
                row_id = service.send_bulletin(
                    data.get("message", ""),
                    bulletin_id=bulletin_id,
                    group=group,
                )
            else:
                raise ValueError("Tipo de mensagem APRS inválido.")

            if message_type == "message":
                return jsonify({
                    "ok": True,
                    "ids": result["row_ids"],
                    "message_ids": result["message_ids"],
                    "part_count": result["part_count"],
                    "queued": bool(result.get("queued")),
                    "duplicate": bool(result.get("duplicate")),
                    "route": result.get("route"),
                    "medium": result.get("medium"),
                    "path": result.get("path"),
                    "type": message_type,
                })
            return jsonify({"ok": True, "id": row_id, "type": message_type})
        except Exception as exc:
            return jsonify({"ok": False, "error": str(exc)}), 400

    @app.get("/api/log")
    def api_log():
        return jsonify(db.list_aprs_log(
            request.args.get("filter", ""),
            request.args.get("direction", "ALL"),
            request.args.get("limit", 1000),
        ))

    @app.post("/api/log/clear")
    def api_clear_log():
        db.clear_aprs_log()
        return jsonify({"ok": True})

    @app.get("/api/callsigns")
    def api_callsigns():
        return jsonify(db.callsign_suggestions(request.args.get("prefix", "")))

    @app.post("/api/beacon")
    def api_beacon():
        try:
            return jsonify(service.send_beacon())
        except Exception as exc:
            return jsonify({"ok": False, "error": str(exc)}), 400

    return app
