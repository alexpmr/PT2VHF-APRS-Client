---
schema_version: 1
id: OPP-20261127-1DA7
verb: modularize
state: applied
safety_net:
  kind: existing
  green_before: true
  green_after: true
preservation:
  method: equivalence-proof
  evidence: [safety-net/split_tool.py]
measurement:
  before: database.py com 6.151 linhas
  after: database.py com 4.127 linhas + db_statistics (887), db_rf_routes (604), db_scheduled (253), db_traffic (230), db_queries (205)
change_set:
  - chg: CHG-001
    file: pt2vhf_aprs/database.py
    purpose: mover 5 blocos por assunto para módulos db_*.py, reexportados em database
approval:
  by: user
  at: 2026-11-28T23:22:10Z
reversible_via: [git revert do commit]
---

Movimento mecânico feito por script (safety-net/split_tool.py, via AST): cada bloco foi
copiado sem mudar o texto, e toda referência a um nome de database.py dentro do bloco virou
db.<nome>. Assim a busca do nome continua acontecendo no namespace de database, e
monkeypatch em database (DB_PATH, get_config, topology_stats e outros usados nos testes)
continua valendo para o código movido. database.py reexporta todos os nomes movidos, então
db.<função> segue funcionando para web.py, spacetime_topology.py e os testes.

Ficaram em database.py: schema e migração, configuração, estações e pacotes, mensagens,
identificação de equipamentos (usa variáveis globais de cache) e recuperação de banco
corrompido.

Testes que liam o texto de database.py procurando código que mudou de arquivo passaram a
ler database.py junto com o módulo novo; nenhuma asserção foi removida. 846 testes verdes.
