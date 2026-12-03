"""Rotas locais da tela "Apoie o projeto" (PT2VHF Support).

Regras deste app:

* só o próprio computador vê a tela e usa estas rotas. Quem acessa pela rede local (uso pelo
  navegador em outro aparelho) recebe 404, e o HTML servido a ele não traz nada de apoio;
* o serviço só é criado quando a tela pede a situação: abrir o app não consulta nada;
* qualquer falha do módulo (inclusive a falta da biblioteca de criptografia) vira
  "Contribuições temporariamente indisponíveis" e nunca afeta o restante do app;
* nenhuma outra função do app importa este módulo ou o pacote ``support``.

As rotas não registram valores, chaves Pix nem códigos gerados.
"""
from __future__ import annotations

import ipaddress
import threading
import webbrowser
from typing import Any, Callable
from urllib.parse import urlsplit

from flask import jsonify, request

MESSAGE_UNAVAILABLE = ("Contribuições temporariamente indisponíveis. "
                       "As demais funcionalidades permanecem operacionais.")
LINK_METHODS = ("buy_me_a_coffee", "github_sponsors")
_LOCAL_NAMES = frozenset({"127.0.0.1", "localhost", "::1"})


def _unavailable() -> dict[str, Any]:
    return {"success": True, "available": False, "state": "unavailable", "reason": "unavailable",
            "methods": {name: {"enabled": False} for name in ("pix", "buy_me_a_coffee", "github_sponsors")},
            "site": "https://www.pt2vhf.com", "message": MESSAGE_UNAVAILABLE}


def is_local_request() -> bool:
    """O pedido veio do próprio computador e foi feito para o próprio computador?

    Endereço de origem de loopback (não dá para forjar numa conexão TCP) e nome do servidor
    local no cabeçalho Host (barra páginas de outros sites via DNS rebinding).
    """
    try:
        if not ipaddress.ip_address(str(request.remote_addr or "")).is_loopback:
            return False
    except ValueError:
        return False
    try:
        hostname = urlsplit("//" + str(request.host or "")).hostname or ""
    except ValueError:
        return False
    return hostname in _LOCAL_NAMES or _is_loopback(hostname)


def _is_loopback(name: str) -> bool:
    try:
        return ipaddress.ip_address(name).is_loopback
    except ValueError:
        return False


def _post_allowed() -> bool:
    """POST só da própria tela: JSON, cabeçalho próprio e, se houver Origin, a mesma origem."""
    if request.headers.get("X-PT2VHF-Support") != "1" or not request.is_json:
        return False
    origin = request.headers.get("Origin", "")
    if origin:
        try:
            if urlsplit(origin).netloc.lower() != str(request.host or "").lower():
                return False
        except ValueError:
            return False
    return True


def _support_dir():
    from . import database as db
    return db.DB_PATH.parent / "support"


def _default_factory():
    from .support import SupportService
    return SupportService(_support_dir())


def _open_in_browser(url: str) -> bool:
    """Abre no navegador padrão do sistema, nunca numa janela do app. O endereço é conferido de novo."""
    from .support import urls
    for method in LINK_METHODS:
        try:
            if urls.validate(method, url) == url:
                return bool(webbrowser.open(url, new=2))
        except ValueError:
            continue
    return False


def _no_store(response):
    response.headers["Cache-Control"] = "no-store"
    return response


def register(app, *, service=None, factory: Callable[[], Any] | None = None) -> None:
    """Liga as três rotas. ``service``/``factory`` existem para os testes."""
    holder: list[Any] = [service] if service is not None else []
    lock = threading.Lock()
    make = factory or _default_factory

    def support_api():
        with lock:
            if not holder:
                holder.append(make())
            return holder[0]

    def guard_local():
        if not is_local_request():
            return _no_store(jsonify({"success": False, "error": "Not found"})), 404
        return None

    @app.get("/api/support/status")
    def api_support_status():
        refused = guard_local()
        if refused:
            return refused
        try:
            body = support_api().status()
        except Exception:
            body = _unavailable()
        return _no_store(jsonify(body))

    @app.post("/api/support/pix")
    def api_support_pix():
        # O valor escolhido fica neste computador: não vai ao site PT2VHF nem para o log.
        refused = guard_local()
        if refused:
            return refused
        if not _post_allowed():
            return _no_store(jsonify({"success": False, "error": "Forbidden"})), 403
        try:
            service_ = support_api()
        except Exception:
            return _no_store(jsonify({"success": False, "error": MESSAGE_UNAVAILABLE})), 503
        payload = request.get_json(silent=True)
        amount = payload.get("amount") if isinstance(payload, dict) else ""
        if amount is not None and not isinstance(amount, str):
            return _no_store(jsonify({"success": False, "error": "Valor inválido."})), 400
        try:
            return _no_store(jsonify(service_.pix(amount)))
        except ValueError as exc:
            message = str(exc) if str(exc) in ("Valor inválido.", "Valor fora da faixa permitida.") else MESSAGE_UNAVAILABLE
            return _no_store(jsonify({"success": False, "error": message})), 400
        except Exception:
            return _no_store(jsonify({"success": False, "error": MESSAGE_UNAVAILABLE})), 503

    @app.post("/api/support/open")
    def api_support_open():
        # O cliente informa só o nome do meio; o endereço vem da configuração validada.
        refused = guard_local()
        if refused:
            return refused
        if not _post_allowed():
            return _no_store(jsonify({"success": False, "error": "Forbidden"})), 403
        try:
            service_ = support_api()
        except Exception:
            return _no_store(jsonify({"success": False, "error": MESSAGE_UNAVAILABLE})), 503
        payload = request.get_json(silent=True)
        method = payload.get("method") if isinstance(payload, dict) else None
        if method not in LINK_METHODS:
            return _no_store(jsonify({"success": False, "error": MESSAGE_UNAVAILABLE})), 400
        try:
            url = service_.url(method)
        except ValueError:
            return _no_store(jsonify({"success": False, "error": MESSAGE_UNAVAILABLE})), 400
        except Exception:
            return _no_store(jsonify({"success": False, "error": MESSAGE_UNAVAILABLE})), 503
        try:
            opened = bool(_open_in_browser(url))
        except Exception:
            opened = False
        return _no_store(jsonify({"success": True, "opened": opened, "url": url}))
