"""Lista de destinos permitidos para os links de contribuição.

A validação é por correspondência exata do nome do servidor, nunca por "contém". A forma aceita
é tão estreita que usuário/senha, porta, consulta, fragmento, ``%`` codificado, barra invertida,
espaços e caracteres fora do ASCII (homógrafos) simplesmente não cabem nela. O analisador padrão
é consultado em seguida só para confirmar que os dois concordam sobre qual é o servidor.
"""
from __future__ import annotations

import re
import urllib.parse

from . import trust

MAX_URL = 200
_SHAPE = re.compile(r"https://([a-z0-9.-]{1,80})(/[A-Za-z0-9._~/-]{0,150})?")
_BMC_PATH = re.compile(r"/[A-Za-z0-9][A-Za-z0-9._-]{1,59}")


def validate(kind: str, url) -> str:
    """Devolve ``url`` se ela for um destino permitido para ``kind``; senão, ValueError."""
    if not isinstance(url, str) or not 8 <= len(url) <= MAX_URL:
        raise ValueError("Endereço inválido")
    match = _SHAPE.fullmatch(url)
    if not match:
        raise ValueError("Endereço fora do formato permitido")
    host, path = match.group(1), match.group(2) or ""
    if host not in trust.ALLOWED_HOSTS or ".." in path or "//" in path:
        raise ValueError("Destino não autorizado")
    parts = urllib.parse.urlsplit(url)
    if (parts.scheme != "https" or parts.netloc != host or parts.hostname != host or parts.port is not None
            or parts.username or parts.password or parts.query or parts.fragment or parts.path != path):
        raise ValueError("Destino não autorizado")
    if kind == "github_sponsors":
        allowed = url == trust.GITHUB_SPONSORS_URL
    elif kind == "buy_me_a_coffee":
        # Só o endereço confirmado e embutido no app; a forma do caminho é conferida mesmo assim.
        allowed = (bool(trust.BUYMEACOFFEE_URL) and url == trust.BUYMEACOFFEE_URL
                   and host in trust.BUYMEACOFFEE_HOSTS and bool(_BMC_PATH.fullmatch(path)))
    elif kind == "site":
        allowed = url == trust.SITE_URL
    else:
        allowed = False
    if not allowed:
        raise ValueError("Destino não autorizado")
    return url
