---
schema_version: 1
id: OPP-20261127-AA9A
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
  before: normalize_tnc_config F (68), probe_transport F (42)
  after: normalize_tnc_config A (3), probe_transport C (13); maior auxiliar D (25)
change_set:
  - chg: CHG-001
    file: pt2vhf_aprs/tnc_service.py
    purpose: separar normalização por assunto e um teste por transporte
approval:
  by: user
  at: 2026-11-28T23:22:10Z
reversible_via: [git revert do commit]
---

Prova de equivalência: 160 mil configurações aleatórias de TNC (strict e não strict, com
valores válidos, inválidos e vazios) deram o mesmo resultado ou o mesmo erro nas duas
versões. probe_transport foi comparado com portas serial, TCP e AGWPE simuladas, com e sem
sessão ativa, com bytes KISS, texto, lixo e sem bytes: resultado idêntico. 846 testes verdes.
