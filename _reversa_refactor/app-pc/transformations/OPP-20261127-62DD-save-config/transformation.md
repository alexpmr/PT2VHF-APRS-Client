---
schema_version: 1
id: OPP-20261127-62DD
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
  before: save_config complexidade ciclomática F (191), ~220 linhas
  after: save_config E (32); _check_config_rules B (8); regras em tabelas
change_set:
  - chg: CHG-001
    file: pt2vhf_aprs/database.py
    purpose: normalização e validação do save_config passam a ser tabelas na ordem original
approval:
  by: user
  at: 2026-11-28T23:22:10Z
reversible_via: [git revert do commit]
---

Prova de equivalência: a versão antiga e a nova de save_config rodaram lado a lado com
~120 mil entradas aleatórias (1 a 6 campos com valores válidos, inválidos, vazios, NaN,
infinito, texto) e com cada campo variando sozinho por todo o conjunto de valores. O
resultado gravado no banco e o erro levantado (tipo e mensagem) foram idênticos em todos
os casos. Suíte do projeto: 846 testes verdes antes e depois.
