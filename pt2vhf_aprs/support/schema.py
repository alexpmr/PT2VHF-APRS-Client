"""Leitura estrita do JSON e validação da configuração de apoio (esquema versão 1).

Nenhum valor recebido é interpretado como código, HTML, caminho, SQL ou comando: tudo é
conferido contra tipos, tamanhos e formatos fechados, e campos desconhecidos são recusados.
A descrição legível do formato está em docs/support/support.schema.json.
"""
from __future__ import annotations

import json
import re
from datetime import datetime, timezone

from . import pix, trust, urls
from .errors import SecurityError

SCHEMA_VERSION = 1
MAX_DEPTH = 6
MAX_STRING = 512
MAX_KEY = 64
MAX_ITEMS = 64
MAX_INT = 2 ** 31 - 1

# Controles, separadores de linha, marcas de direção/invisíveis e substitutos soltos.
_FORBIDDEN = re.compile("[\u0000-\u001f\u007f-\u009f­؜​-‏ - "
                        "⁠-⁯﻿￹-￻\ud800-\udfff]")
_TIMESTAMP = re.compile(r"[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}Z")
_METHODS = {
    "pix": ("enabled", "key", "merchant_name", "merchant_city", "currency", "suggested_amounts"),
    "buy_me_a_coffee": ("enabled", "url"),
    "github_sponsors": ("enabled", "url"),
}
_ROOT = ("schema_version", "config_version", "issued_at", "expires_at", "enabled", *_METHODS)


def _reject_number(_text):
    raise SecurityError("json", "número não permitido")


def _pairs(pairs):
    out = {}
    for key, value in pairs:
        if key in out:
            raise SecurityError("json", "chave duplicada")
        out[key] = value
    return out


def _depth(text: str) -> int:
    depth = deepest = 0
    in_string = escaped = False
    for char in text:
        if in_string:
            if escaped:
                escaped = False
            elif char == "\\":
                escaped = True
            elif char == '"':
                in_string = False
        elif char == '"':
            in_string = True
        elif char in "{[":
            depth += 1
            deepest = max(deepest, depth)
        elif char in "}]":
            depth -= 1
    return deepest


def _walk(value):
    if isinstance(value, dict):
        if len(value) > MAX_ITEMS:
            raise SecurityError("json", "itens demais")
        for key, item in value.items():
            if len(key) > MAX_KEY or _FORBIDDEN.search(key):
                raise SecurityError("json", "chave inválida")
            _walk(item)
    elif isinstance(value, list):
        if len(value) > MAX_ITEMS:
            raise SecurityError("json", "itens demais")
        for item in value:
            _walk(item)
    elif isinstance(value, str):
        if len(value) > MAX_STRING or _FORBIDDEN.search(value):
            raise SecurityError("json", "texto inválido")
    elif isinstance(value, bool):
        pass
    elif isinstance(value, int):
        if not -MAX_INT <= value <= MAX_INT:
            raise SecurityError("json", "inteiro fora da faixa")
    else:
        raise SecurityError("json", "tipo não permitido")


def parse_strict(raw, max_bytes: int) -> dict:
    """Interpreta ``raw`` como um objeto JSON, recusando tudo que for ambíguo ou exagerado.

    Recusa: tamanho acima do limite, BOM, UTF-8 inválido, chaves duplicadas, aninhamento fundo,
    ponto flutuante, NaN/Infinity, ``null``, inteiros grandes, textos longos e caracteres de
    controle ou invisíveis.
    """
    if not isinstance(raw, (bytes, bytearray)) or not 2 <= len(raw) <= max_bytes:
        raise SecurityError("json", "tamanho")
    if bytes(raw[:3]) == b"\xef\xbb\xbf":
        raise SecurityError("json", "BOM")
    try:
        text = bytes(raw).decode("utf-8", "strict")
    except UnicodeDecodeError:
        raise SecurityError("json", "codificação") from None
    if _depth(text) > MAX_DEPTH:
        raise SecurityError("json", "aninhamento")
    try:
        document = json.loads(text, object_pairs_hook=_pairs, parse_float=_reject_number,
                              parse_constant=_reject_number)
    except SecurityError:
        raise
    except (ValueError, RecursionError):
        raise SecurityError("json", "sintaxe") from None
    if not isinstance(document, dict):
        raise SecurityError("json", "a raiz precisa ser um objeto")
    _walk(document)
    return document


def _object(value, keys, where: str) -> dict:
    if not isinstance(value, dict) or set(value) != set(keys):
        raise SecurityError("schema", where)
    return value


def _timestamp(value, where: str) -> int:
    if not isinstance(value, str) or not _TIMESTAMP.fullmatch(value):
        raise SecurityError("schema", where)
    try:
        moment = datetime.strptime(value, "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=timezone.utc)
    except ValueError:
        raise SecurityError("schema", where) from None
    return int(moment.timestamp())


def _pix(obj: dict) -> dict:
    try:
        if obj["currency"] != pix.CURRENCY:
            raise ValueError("moeda")
        suggested = obj["suggested_amounts"]
        if not isinstance(suggested, list) or not 1 <= len(suggested) <= pix.MAX_PRESETS:
            raise ValueError("valores sugeridos")
        amounts = [pix.suggested_amount(item) for item in suggested]
        if len(set(amounts)) != len(amounts):
            raise ValueError("valores sugeridos")
        config = {"enabled": True, "key": obj["key"], "key_type": pix.key_type(obj["key"]),
                  "merchant_name": pix.merchant_text(obj["merchant_name"], 25),
                  "merchant_city": pix.merchant_text(obj["merchant_city"], 15), "amounts": amounts}
        # Garante que o BR Code fecha com estes dados antes de aceitar a configuração.
        pix.build_payload(config["key"], config["merchant_name"], config["merchant_city"], pix.CUSTOM_MAX)
    except (ValueError, TypeError) as exc:
        raise SecurityError("pix", str(exc)[:60]) from None
    return config


def _link(kind: str, obj: dict) -> dict:
    try:
        return {"enabled": True, "url": urls.validate(kind, obj["url"])}
    except ValueError:
        raise SecurityError("url", kind) from None


def validate_config(document) -> dict:
    """Confere o documento já interpretado e devolve a configuração normalizada.

    Datas viram segundos desde 1970 (UTC) e valores viram ``Decimal``. Um meio desabilitado
    fica só como ``{"enabled": False}``: o resto do que veio para ele não é usado. Com o
    ``enabled`` geral desligado, todos os meios ficam desabilitados.
    """
    doc = _object(document, _ROOT, "campos da raiz")
    if type(doc["schema_version"]) is not int or doc["schema_version"] != SCHEMA_VERSION:
        raise SecurityError("schema", "schema_version")
    if type(doc["enabled"]) is not bool:
        raise SecurityError("schema", "enabled")
    version = doc["config_version"]
    if type(version) is not int or not 1 <= version <= MAX_INT:
        raise SecurityError("schema", "config_version")
    issued = _timestamp(doc["issued_at"], "issued_at")
    expires = _timestamp(doc["expires_at"], "expires_at")
    if not 0 < expires - issued <= trust.MAX_VALIDITY_SECONDS:
        raise SecurityError("schema", "período de validade")
    out = {}
    for name, keys in _METHODS.items():
        obj = _object(doc[name], keys, name)
        if type(obj["enabled"]) is not bool:
            raise SecurityError("schema", name + ".enabled")
        if not obj["enabled"]:
            out[name] = {"enabled": False}
        elif name == "pix":
            out[name] = _pix(obj)
        else:
            out[name] = _link(name, obj)
    if not doc["enabled"]:
        out = {name: {"enabled": False} for name in _METHODS}
    return {"config_version": version, "issued_at": issued, "expires_at": expires, "enabled": doc["enabled"],
            "methods": out}


def check_validity(config: dict, now: float) -> None:
    """A configuração vale agora? Vencida ou emitida no futuro (além da tolerância) não vale."""
    if now >= config["expires_at"]:
        raise SecurityError("expired")
    if config["issued_at"] > now + trust.CLOCK_TOLERANCE_SECONDS:
        raise SecurityError("not_yet_valid")
