"""Rotas RF legadas: grafo a partir de topology_edges, refinamento de enlaces inferidos e k melhores rotas.

Extraído de database.py. Nomes do banco são lidos via ``db.<nome>`` para que
monkeypatch em ``database`` continue valendo aqui.
"""
from __future__ import annotations

from datetime import datetime
from typing import Any
import heapq
import math
import re

from . import database as db


def _rf_route_callsign(value: Any) -> str:
    """Normaliza indicativos usados pela análise de rotas RF."""
    call = str(value or "").upper().strip()
    if not re.fullmatch(r"[A-Z0-9]{1,6}(?:-[A-Z0-9]{1,2})?", call):
        return ""
    return call



def _rf_route_graph_legacy(hours: float = 0) -> tuple[dict[str, dict[str, dict[str, Any]]], dict[str, tuple[float, float]]]:
    """Monta grafo não-direcional apenas com enlaces que possuem evidência RF real."""
    graph: dict[str, dict[str, dict[str, Any]]] = {}
    positions: dict[str, tuple[float, float]] = {}
    merged: dict[tuple[str, str], dict[str, Any]] = {}

    for raw in db.list_topology_edges(hours):
        if str(raw.get("kind") or "").lower() == "igate":
            continue
        source = db._rf_route_callsign(raw.get("source"))
        target = db._rf_route_callsign(raw.get("target"))
        if not source or not target or source == target:
            continue
        if int(raw.get("rf_transport_count") or 0) <= 0 and int(raw.get("rf_path_count") or 0) <= 0:
            # Linhas RF antigas podem não ter os novos contadores; nesse caso a
            # própria classificação kind='rf' continua sendo a evidência legada.
            if str(raw.get("kind") or "").lower() != "rf":
                continue

        slat = raw.get("source_lat")
        slon = raw.get("source_lon")
        tlat = raw.get("target_lat")
        tlon = raw.get("target_lon")
        if not (db._valid_geo_position(slat, slon) and db._valid_geo_position(tlat, tlon)):
            continue
        positions[source] = (float(slat), float(slon))
        positions[target] = (float(tlat), float(tlon))

        a, b = sorted((source, target))
        item = merged.get((a, b))
        distance = round(db.haversine_km(*positions[source], *positions[target]), 3)
        candidate = {
            "a": a,
            "b": b,
            "packet_count": int(raw.get("packet_count") or 0),
            "first_seen": str(raw.get("first_seen") or ""),
            "last_seen": str(raw.get("last_seen") or ""),
            "distance_km": distance,
            "classification_source": str(raw.get("classification_source") or "RF observado"),
            "rf_transport_count": int(raw.get("rf_transport_count") or 0),
            "rf_path_count": int(raw.get("rf_path_count") or 0),
        }
        if item is None:
            merged[(a, b)] = candidate
        else:
            item["packet_count"] = int(item.get("packet_count") or 0) + candidate["packet_count"]
            item["rf_transport_count"] = int(item.get("rf_transport_count") or 0) + candidate["rf_transport_count"]
            item["rf_path_count"] = int(item.get("rf_path_count") or 0) + candidate["rf_path_count"]
            first_values = [x for x in (item.get("first_seen"), candidate["first_seen"]) if x]
            last_values = [x for x in (item.get("last_seen"), candidate["last_seen"]) if x]
            item["first_seen"] = min(first_values) if first_values else ""
            item["last_seen"] = max(last_values) if last_values else ""

    for (a, b), edge in merged.items():
        graph.setdefault(a, {})[b] = edge
        graph.setdefault(b, {})[a] = edge
    return graph, positions


def list_rf_route_origins(hours: float = 0, query: str = "", limit: int = 80) -> list[dict[str, Any]]:
    """Indicativos conhecidos que participam do grafo RF observável no período."""
    graph, _positions = db._rf_route_graph(hours)
    query_norm = str(query or "").upper().strip()
    rows: list[dict[str, Any]] = []
    for callsign, neighbors in graph.items():
        if query_norm and query_norm not in callsign:
            continue
        packet_count = sum(int(edge.get("packet_count") or 0) for edge in neighbors.values())
        latest = max((str(edge.get("last_seen") or "") for edge in neighbors.values()), default="")
        rows.append({
            "callsign": callsign,
            "links": len(neighbors),
            "packet_count": packet_count,
            "last_seen": latest,
        })
    rows.sort(key=lambda item: (
        0 if query_norm and str(item["callsign"]).startswith(query_norm) else 1,
        -int(item.get("packet_count") or 0),
        -int(item.get("links") or 0),
        str(item.get("callsign") or ""),
    ))
    return rows[: max(1, min(int(limit or 80), 200))]


def _rf_route_evidence(edge: dict[str, Any]) -> tuple[str, str]:
    """Classifica a origem da evidência sem usar distância como veto."""
    direct = int(edge.get("rf_transport_count") or 0)
    inferred = int(edge.get("rf_path_count") or 0)
    if direct > 0:
        return "direct", "RF direto observado"
    if inferred > 0:
        return "inferred", "RF inferido do path"
    return "legacy", "RF observado (legado)"


RF_INFERRED_REFINEMENT_MIN_KM = 250.0
# O refinamento pode usar enlaces observados em momentos distintos; a validação
# espacial por coordenadas históricas é feita em spacetime_topology._route_payload.
RF_INFERRED_REFINEMENT_WINDOW_HOURS = 24.0 * 3650.0
RF_INFERRED_REFINEMENT_MAX_HOPS = 12
RF_INFERRED_REFINEMENT_MAX_EXPANSIONS = 4000
RF_INFERRED_REFINEMENT_MIN_INFERRED_OBS = 2


def _rf_route_timestamp(value: Any) -> datetime | None:
    try:
        return db._parse_timestamp(value)
    except Exception:
        return None


def _rf_refinement_edge_allowed(reference_edge: dict[str, Any], edge: dict[str, Any]) -> bool:
    """Filtra evidências fracas/temporalmente distantes para reconstrução de um hop inferido."""
    level, _label = db._rf_route_evidence(edge)
    observations = max(0, int(edge.get("packet_count") or 0))
    if level == "inferred" and observations < db.RF_INFERRED_REFINEMENT_MIN_INFERRED_OBS:
        return False
    if level == "legacy" and observations < db.RF_INFERRED_REFINEMENT_MIN_INFERRED_OBS + 1:
        return False

    reference_time = db._rf_route_timestamp(reference_edge.get("last_seen"))
    candidate_time = db._rf_route_timestamp(edge.get("last_seen"))
    if reference_time is not None and candidate_time is not None:
        delta_hours = abs((candidate_time - reference_time).total_seconds()) / 3600.0
        if delta_hours > db.RF_INFERRED_REFINEMENT_WINDOW_HOURS:
            return False
    return True


def _rf_refinement_edge_cost(reference_edge: dict[str, Any], edge: dict[str, Any]) -> float:
    """Custo conservador: RF direto domina; inferido exige recorrência e proximidade temporal."""
    level, _label = db._rf_route_evidence(edge)
    base = {"direct": 0.80, "inferred": 2.15, "legacy": 2.85}.get(level, 2.85)
    observations = max(0, int(edge.get("packet_count") or 0))
    score = base - min(0.45, math.log1p(observations) * 0.08)

    reference_time = db._rf_route_timestamp(reference_edge.get("last_seen"))
    candidate_time = db._rf_route_timestamp(edge.get("last_seen"))
    if reference_time is not None and candidate_time is not None:
        delta_hours = abs((candidate_time - reference_time).total_seconds()) / 3600.0
        score += min(0.9, delta_hours / max(1.0, db.RF_INFERRED_REFINEMENT_WINDOW_HOURS) * 0.9)

    # Distância é apenas um desempate suave. Nunca veta RF direto observado.
    score += min(0.35, max(0.0, float(edge.get("distance_km") or 0.0)) / 3000.0)
    return max(0.25, score)


def _rf_refine_inferred_edge(
    source: str,
    target: str,
    graph: dict[str, dict[str, dict[str, Any]]],
    positions: dict[str, tuple[float, float]],
    forbidden_nodes: set[str] | None = None,
) -> dict[str, Any] | None:
    """Tenta substituir um hop RF apenas inferido por uma cadeia melhor sustentada.

    A aresta original é excluída da busca. O resultado é aceito somente quando
    há uma cadeia plausível dentro da janela temporal e do limite topológico.
    """
    reference = graph.get(source, {}).get(target)
    if not reference:
        return None
    level, _label = db._rf_route_evidence(reference)
    reference_distance = max(0.0, float(reference.get("distance_km") or 0.0))
    if level != "inferred" or reference_distance < db.RF_INFERRED_REFINEMENT_MIN_KM:
        return None

    blocked = set(forbidden_nodes or set())
    blocked.discard(source)
    blocked.discard(target)
    excluded_pair = tuple(sorted((source, target)))

    queue: list[tuple[float, int, tuple[str, ...]]] = [(0.0, 0, (source,))]
    expansions = 0

    while queue and expansions < db.RF_INFERRED_REFINEMENT_MAX_EXPANSIONS:
        cost, hops, path = heapq.heappop(queue)
        node = path[-1]
        if node == target:
            if len(path) < 3:
                continue
            if any(call not in positions for call in path):
                continue
            route_edges: list[dict[str, Any]] = []
            direct_count = 0
            inferred_count = 0
            total_distance = 0.0
            all_inferred_strong = True
            for index in range(len(path) - 1):
                edge = graph.get(path[index], {}).get(path[index + 1])
                if not edge:
                    route_edges = []
                    break
                edge_level, _ = db._rf_route_evidence(edge)
                observations = max(0, int(edge.get("packet_count") or 0))
                if edge_level == "direct":
                    direct_count += 1
                elif edge_level == "inferred":
                    inferred_count += 1
                    if observations < db.RF_INFERRED_REFINEMENT_MIN_INFERRED_OBS + 1:
                        all_inferred_strong = False
                else:
                    all_inferred_strong = False
                total_distance += max(0.0, float(edge.get("distance_km") or 0.0))
                route_edges.append(edge)

            if not route_edges:
                continue
            # Sem nenhum RF direto, só aceitamos uma cadeia inferida recorrente em todos os trechos.
            if direct_count <= 0 and not all_inferred_strong:
                continue

            # Evita reconstruções com grandes desvios geográficos artificiais.
            detour_limit = max(reference_distance * 1.80, reference_distance + 250.0)
            if total_distance > detour_limit:
                continue

            return {
                "nodes": list(path),
                "intermediate_nodes": list(path[1:-1]),
                "direct_edges": direct_count,
                "inferred_edges": inferred_count,
                "distance_km": round(total_distance, 3),
                "reference_distance_km": round(reference_distance, 3),
                "search_cost": round(cost, 4),
                "search_expansions": expansions,
            }

        if hops >= db.RF_INFERRED_REFINEMENT_MAX_HOPS:
            continue

        expansions += 1
        neighbors = []
        for nxt, edge in graph.get(node, {}).items():
            pair = tuple(sorted((node, nxt)))
            if pair == excluded_pair:
                continue
            if nxt in path or nxt in blocked:
                continue
            if not db._rf_refinement_edge_allowed(reference, edge):
                continue
            neighbors.append((nxt, edge))
        neighbors.sort(key=lambda item: (
            db._rf_refinement_edge_cost(reference, item[1]),
            -int(item[1].get("packet_count") or 0),
            item[0],
        ))
        for nxt, edge in neighbors:
            heapq.heappush(
                queue,
                (
                    cost + db._rf_refinement_edge_cost(reference, edge),
                    hops + 1,
                    path + (nxt,),
                ),
            )
    return None


def _rf_refine_route_nodes(
    nodes: list[str],
    graph: dict[str, dict[str, dict[str, Any]]],
    positions: dict[str, tuple[float, float]],
) -> tuple[list[str], list[dict[str, Any]], list[dict[str, Any]], dict[tuple[str, str], str]]:
    """Expande somente hops longos inferidos quando existe cadeia intermediária sustentada."""
    if len(nodes) < 2:
        return list(nodes), [], [], {}

    refined = [nodes[0]]
    reconstructed: list[dict[str, Any]] = []
    unresolved: list[dict[str, Any]] = []
    reconstructed_pairs: dict[tuple[str, str], str] = {}

    for index in range(len(nodes) - 1):
        source, target = nodes[index], nodes[index + 1]
        edge = graph.get(source, {}).get(target)
        if not edge:
            if refined[-1] != target:
                refined.append(target)
            continue

        level, _label = db._rf_route_evidence(edge)
        distance = max(0.0, float(edge.get("distance_km") or 0.0))
        candidate = None
        if level == "inferred" and distance >= db.RF_INFERRED_REFINEMENT_MIN_KM:
            forbidden = set(nodes) | set(refined)
            forbidden.discard(source)
            forbidden.discard(target)
            candidate = db._rf_refine_inferred_edge(
                source,
                target,
                graph,
                positions,
                forbidden_nodes=forbidden,
            )

        if candidate:
            original_label = f"{source} → {target}"
            chain = [str(value) for value in candidate.get("nodes") or []]
            for a, b in zip(chain, chain[1:]):
                reconstructed_pairs[tuple(sorted((a, b)))] = original_label
            reconstructed.append({
                "source": source,
                "target": target,
                "original_distance_km": round(distance, 3),
                **candidate,
            })
            for node in chain[1:]:
                if refined[-1] != node:
                    refined.append(node)
            continue

        if level == "inferred" and distance >= db.RF_INFERRED_REFINEMENT_MIN_KM:
            unresolved.append({
                "source": source,
                "target": target,
                "distance_km": round(distance, 3),
                "reason": "intermediários não identificados",
            })

        if refined[-1] != target:
            refined.append(target)

    return refined, reconstructed, unresolved, reconstructed_pairs


def _rf_hop_distances(
    graph: dict[str, dict[str, dict[str, Any]]],
    start: str,
    max_hops: int,
) -> dict[str, int]:
    """Menor número de hops até cada nó, limitado para cálculo do corredor RF."""
    distances = {start: 0}
    queue = [start]
    while queue:
        node = queue.pop(0)
        hops = distances[node]
        if hops >= max_hops:
            continue
        for nxt in graph.get(node, {}):
            if nxt in distances:
                continue
            distances[nxt] = hops + 1
            queue.append(nxt)
    return distances


def _rf_route_eligible_edges(
    source: str,
    target: str,
    graph: dict[str, dict[str, dict[str, Any]]],
    positions: dict[str, tuple[float, float]],
    max_hops: int,
) -> list[dict[str, Any]]:
    """Retorna todo enlace RF que pode participar de algum corredor source→target.

    O critério é topológico: o enlace precisa caber em pelo menos uma combinação
    de menores distâncias em hops entre as extremidades. Distância geográfica
    nunca é usada para excluir uma aresta.
    """
    from_source = db._rf_hop_distances(graph, source, max_hops)
    from_target = db._rf_hop_distances(graph, target, max_hops)
    rows: list[dict[str, Any]] = []
    emitted: set[tuple[str, str]] = set()
    for a, neighbors in graph.items():
        for b, edge in neighbors.items():
            pair = tuple(sorted((a, b)))
            if pair in emitted:
                continue
            emitted.add(pair)
            forward = from_source.get(a, max_hops + 1) + 1 + from_target.get(b, max_hops + 1)
            reverse = from_source.get(b, max_hops + 1) + 1 + from_target.get(a, max_hops + 1)
            if min(forward, reverse) > max_hops:
                continue
            payload = db._rf_route_edge_payload(a, b, edge, positions)
            if payload:
                rows.append(payload)
    priority = {"direct": 0, "inferred": 1, "legacy": 2}
    rows.sort(key=lambda item: (
        priority.get(str(item.get("evidence_level") or "legacy"), 3),
        -int(item.get("packet_count") or 0),
        str(item.get("source") or ""),
        str(item.get("target") or ""),
    ))
    return rows


def _rf_route_edge_cost(edge: dict[str, Any]) -> float:
    """Custo para ordenar caminhos: evidência vale mais que distância.

    Menos hops segue naturalmente favorecido porque cada aresta adiciona custo.
    Evidência direta é preferida; path inferido e legado continuam elegíveis.
    """
    level, _label = db._rf_route_evidence(edge)
    base = {"direct": 1.0, "inferred": 2.15, "legacy": 2.60}.get(level, 2.60)
    observations = max(0, int(edge.get("packet_count") or 0))
    evidence_bonus = min(0.35, math.log1p(observations) * 0.06)
    return max(0.50, base - evidence_bonus)


def _rf_k_best_routes(
    source: str,
    target: str,
    graph: dict[str, dict[str, dict[str, Any]]],
    positions: dict[str, tuple[float, float]],
    route_limit: int,
    hop_limit: int,
) -> tuple[list[dict[str, Any]], bool, int]:
    """Best-first sobre caminhos simples; limita somente a saída, não os primeiros achados.

    A antiga DFS encerrava após route_limit*4 caminhos encontrados e podia ignorar
    enlaces RF perfeitamente válidos em malhas densas. Aqui a fila é ordenada por
    qualidade da evidência e número de hops. Um limite alto de expansões existe
    apenas como proteção contra explosão combinatória e é reportado ao frontend.
    """
    queue: list[tuple[float, int, tuple[str, ...]]] = [(0.0, 0, (source,))]
    routes: list[dict[str, Any]] = []
    emitted_node_paths: set[tuple[str, ...]] = set()
    expanded = 0
    max_expansions = max(50_000, route_limit * 5_000)
    truncated = False

    while queue and len(routes) < route_limit:
        cost, hops, path = heapq.heappop(queue)
        node = path[-1]
        if node == target:
            payload = db._rf_route_payload(list(path), graph, positions)
            if payload:
                refined_nodes = tuple(str(value) for value in (payload.get("nodes") or []))
                if refined_nodes in emitted_node_paths:
                    continue
                emitted_node_paths.add(refined_nodes)
                refined_cost = 0.0
                for index in range(len(refined_nodes) - 1):
                    refined_edge = graph.get(refined_nodes[index], {}).get(refined_nodes[index + 1])
                    if refined_edge:
                        refined_cost += db._rf_route_edge_cost(refined_edge)
                payload["route_cost"] = round(refined_cost or cost, 4)
                routes.append(payload)
            continue
        if hops >= hop_limit:
            continue

        expanded += 1
        if expanded > max_expansions:
            truncated = True
            break

        neighbors = sorted(
            graph.get(node, {}).items(),
            key=lambda pair: (
                db._rf_route_edge_cost(pair[1]),
                -int(pair[1].get("packet_count") or 0),
                str(pair[1].get("last_seen") or ""),
                pair[0],
            ),
        )
        for nxt, edge in neighbors:
            if nxt in path:
                continue
            next_path = path + (nxt,)
            next_cost = cost + db._rf_route_edge_cost(edge)
            heapq.heappush(queue, (next_cost, hops + 1, next_path))

    routes.sort(key=lambda item: (
        float(item.get("route_cost") or 0.0),
        int(item.get("hops") or 0),
        -int(item.get("direct_edges") or 0),
        -int(item.get("observations") or 0),
        str(item.get("route_evidence_at") or ""),
    ))
    return routes[:route_limit], truncated, expanded


def _list_rf_routes_base(
    source: str,
    target: str,
    hours: float = 0,
    max_routes: int = 12,
    max_hops: int = 12,
) -> dict[str, Any]:
    """Lista as melhores rotas sem perder o corredor RF observado disponível."""
    source_call = db._rf_route_callsign(source)
    target_call = db._rf_route_callsign(target)
    if not source_call or not target_call or source_call == target_call:
        return {
            "source": source_call,
            "target": target_call,
            "direct_distance_km": None,
            "routes": [],
            "eligible_edges": [],
            "search_truncated": False,
        }

    graph, positions = db._rf_route_graph(hours)
    graph_edge_count = sum(len(neighbors) for neighbors in graph.values()) // 2
    if source_call not in graph or target_call not in graph:
        direct = None
        if source_call in positions and target_call in positions:
            direct = round(db.haversine_km(*positions[source_call], *positions[target_call]), 3)
        return {
            "source": source_call,
            "target": target_call,
            "direct_distance_km": direct,
            "routes": [],
            "eligible_edges": [],
            "graph_edge_count": graph_edge_count,
            "search_truncated": False,
        }

    route_limit = max(1, min(int(max_routes or 12), 25))
    hop_limit = max(1, min(int(max_hops or 12), 16))
    eligible_edges = db._rf_route_eligible_edges(
        source_call,
        target_call,
        graph,
        positions,
        hop_limit,
    )
    routes, search_truncated, expanded = db._rf_k_best_routes(
        source_call,
        target_call,
        graph,
        positions,
        route_limit,
        hop_limit,
    )

    superseded_pairs = {
        tuple(sorted((str(segment.get("source") or ""), str(segment.get("target") or ""))))
        for route in routes
        for segment in (route.get("reconstructed_segments") or [])
        if segment.get("source") and segment.get("target")
    }
    if superseded_pairs:
        eligible_edges = [
            edge for edge in eligible_edges
            if tuple(sorted((str(edge.get("source") or ""), str(edge.get("target") or "")))) not in superseded_pairs
        ]
        known_pairs = {
            tuple(sorted((str(edge.get("source") or ""), str(edge.get("target") or ""))))
            for edge in eligible_edges
        }
        for route in routes:
            for edge in route.get("edges") or []:
                pair = tuple(sorted((str(edge.get("source") or ""), str(edge.get("target") or ""))))
                if not pair[0] or not pair[1] or pair in known_pairs:
                    continue
                eligible_edges.append(dict(edge))
                known_pairs.add(pair)

    direct_distance = None
    if source_call in positions and target_call in positions:
        direct_distance = round(db.haversine_km(*positions[source_call], *positions[target_call]), 3)

    eligible_nodes = {
        call
        for edge in eligible_edges
        for call in (str(edge.get("source") or ""), str(edge.get("target") or ""))
        if call
    }
    for route in routes:
        for call in route.get("nodes") or []:
            if call:
                eligible_nodes.add(str(call))
    eligible_nodes = sorted(eligible_nodes)
    return {
        "source": source_call,
        "target": target_call,
        "direct_distance_km": direct_distance,
        "routes": routes,
        "eligible_edges": eligible_edges,
        "eligible_nodes": eligible_nodes,
        "graph_edge_count": graph_edge_count,
        "eligible_edge_count": len(eligible_edges),
        "hop_limit": hop_limit,
        "search_expansions": expanded,
        "search_truncated": search_truncated,
    }
