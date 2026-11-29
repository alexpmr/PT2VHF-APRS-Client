"""Contexto HTTPS único do app: certificados do sistema + pacote certifi embutido.

Todas as conexões HTTPS do app (site PT2VHF, QRZ, OpenStreetMap, tiles de
elevação, open-meteo, aprs-deviceid...) passam por aqui. Motivo: o Python
empacotado pelo PyInstaller nem sempre acha os certificados raiz do sistema
(no macOS o Python do python.org não usa o Keychain; no Linux o OpenSSL
embutido pode procurar a pasta errada), e aí o urllib padrão falha com
"CERTIFICATE_VERIFY_FAILED: unable to get local issuer certificate".

A verificação de certificado e de nome do servidor fica SEMPRE ligada.
"""
from __future__ import annotations

import ssl
import threading
import urllib.request
from typing import Any

_lock = threading.Lock()
_context: ssl.SSLContext | None = None
_ca_sources: tuple[str, ...] = ()


def _certifi_file() -> str | None:
    try:
        import certifi
        return certifi.where()
    except Exception:
        return None


def _build_context() -> tuple[ssl.SSLContext, tuple[str, ...]]:
    sources: list[str] = []
    try:
        context = ssl.create_default_context()
        sources.append("system")
    except Exception:
        # Repositório do sistema indisponível: segue só com certifi.
        context = ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
    context.check_hostname = True
    context.verify_mode = ssl.CERT_REQUIRED
    cafile = _certifi_file()
    if cafile:
        try:
            context.load_verify_locations(cafile=cafile)
            sources.append("certifi")
        except Exception:
            pass
    return context, tuple(sources)


def ssl_context() -> ssl.SSLContext:
    """Contexto TLS compartilhado (criado uma vez; ler o cacert.pem custa ~50 ms)."""
    global _context, _ca_sources
    with _lock:
        if _context is None:
            _context, _ca_sources = _build_context()
        return _context


def ca_sources() -> tuple[str, ...]:
    """De onde vieram as raízes confiáveis ("system", "certifi"), para o diagnóstico."""
    ssl_context()
    return _ca_sources


def https_handler() -> urllib.request.HTTPSHandler:
    return urllib.request.HTTPSHandler(context=ssl_context())


def build_opener(*handlers: Any) -> urllib.request.OpenerDirector:
    """urllib.request.build_opener com o contexto TLS do app."""
    return urllib.request.build_opener(*handlers, https_handler())


def urlopen(request: Any, timeout: float):
    """Substitui urllib.request.urlopen em toda chamada HTTPS do app."""
    return build_opener().open(request, timeout=timeout)
