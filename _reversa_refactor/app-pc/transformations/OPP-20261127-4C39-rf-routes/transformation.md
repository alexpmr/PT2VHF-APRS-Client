---
schema_version: 1
id: OPP-20261127-4C39
verb: restructure
state: applied
safety_net:
  kind: characterization
  green_before: true
  green_after: true
preservation:
  method: equivalence-proof
  evidence: [safety-net/characterization_fuzz.py]
measurement:
  before: _route_records_uncached F (82), _build_route_graph_uncached F (58)
  after: _route_records_uncached C (16), _build_route_graph_uncached C (12); maior auxiliar C (18)
change_set:
  - chg: CHG-001
    file: pt2vhf_aprs/spacetime_topology.py
    purpose: extrair indexação, busca em feixe por estação, expansão de estado, escolha do melhor caminho, payloads, leitura de eventos e ponte legada
approval:
  by: user
  at: 2026-11-28T23:22:10Z
reversible_via: [git revert do commit]
---

Prova de equivalência: 60 bancos aleatórios (3 a 22 estações, enlaces em topology_edges e
eventos em topology_events com posições, horários e níveis de evidência válidos e inválidos).
Para cada banco, grafo nos períodos 0, 3 h e 24 h, e Recordes RF nas métricas direta e
percurso com 3 combinações de limite e saltos. Grafo, resultado, sequência de eventos de
progresso e número de chamadas de cancelamento idênticos nos 540 casos. 846 testes verdes.
