"""Erros do PT2VHF Support.

Duas classes com consequências diferentes:

* ``TransportError``: a rede falhou. Um cache válido (assinado, de até 24 h) ainda pode ser usado.
* ``SecurityError``: o conteúdo recebido não passou em assinatura, esquema, validade ou versão.
  As contribuições ficam desabilitadas até uma nova validação bem-sucedida.

``code`` é um identificador curto e estável, próprio para registro em log. Nenhuma mensagem
carrega conteúdo recebido da rede, chaves, payloads Pix ou valores escolhidos pelo usuário.
"""
from __future__ import annotations


class SupportError(Exception):
    def __init__(self, code: str, detail: str = ""):
        super().__init__(code if not detail else "%s: %s" % (code, detail))
        self.code = code


class TransportError(SupportError):
    pass


class SecurityError(SupportError):
    pass
