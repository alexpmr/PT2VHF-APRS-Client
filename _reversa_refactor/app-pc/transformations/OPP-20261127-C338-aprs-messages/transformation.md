---
schema_version: 1
id: OPP-20261127-C338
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
  before: retry_message F (44), _handle_message E (34), queue_message_parts E (33)
  after: retry_message C (15), _handle_message C (19), queue_message_parts B (7)
change_set:
  - chg: CHG-001
    file: pt2vhf_aprs/aprs_service.py
    purpose: extrair ACK/REJ, resposta de consulta, ACK de entrada, escolha de rota, montagem e despacho das partes, regras e transmissão do reenvio
approval:
  by: user
  at: 2026-11-28T23:22:10Z
reversible_via: [git revert do commit]
---

Prova de equivalência: 18 mil cenários aleatórios (6 mil por método) com banco, TNC e
APRS-IS simulados. Para cada um, comparei resultado ou erro, a sequência completa de
chamadas ao banco, ao TNC, ao envio bruto, aos sons e ao log de diagnóstico, e o que entrou
na fila de transmissão. Idêntico em todos. 846 testes verdes.
