"""Verificação da assinatura Ed25519 da configuração de apoio.

A assinatura cobre os bytes originais de ``support.json``, exatamente como foram baixados.
O arquivo ``support.json.sig`` é um JSON pequeno::

    {"schema_version": 1, "key_id": "<16 hex>", "algorithm": "ed25519", "signature": "<Base64>"}

O ``key_id`` só escolhe qual das chaves embutidas usar; ele nunca traz uma chave. O algoritmo é
fixo. A matemática fica toda com a biblioteca ``cryptography``: aqui não há criptografia própria.
"""
from __future__ import annotations

import base64
import binascii
import hashlib
import re

from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PublicKey

from . import trust
from .errors import SecurityError
from .schema import parse_strict

SIGNATURE_SCHEMA_VERSION = 1
_KEY_ID = re.compile(r"[0-9a-f]{16}")


def key_id(public_raw: bytes) -> str:
    """Identificador curto da chave: 16 primeiros dígitos hex do SHA-256 da chave pública."""
    return hashlib.sha256(public_raw).hexdigest()[:16]


def fingerprint(public_raw: bytes) -> str:
    """Impressão digital completa, para conferência humana fora de banda."""
    digest = hashlib.sha256(public_raw).hexdigest()
    return "SHA256:" + ":".join(digest[i:i + 4] for i in range(0, len(digest), 4))


def decode_public_key(encoded) -> bytes:
    """Chave pública Ed25519 crua (32 bytes) a partir do Base64 canônico."""
    try:
        raw = base64.b64decode(encoded, validate=True)
    except (binascii.Error, ValueError, TypeError):
        raise SecurityError("trust", "chave pública inválida") from None
    if len(raw) != 32 or base64.b64encode(raw).decode() != encoded:
        raise SecurityError("trust", "chave pública inválida")
    return raw


def parse_signature_file(raw) -> tuple[str, bytes]:
    """Lê ``support.json.sig`` e devolve ``(key_id, assinatura)``."""
    try:
        doc = parse_strict(raw, trust.MAX_SIGNATURE_BYTES)
    except SecurityError:
        raise SecurityError("signature_format") from None
    if set(doc) != {"schema_version", "key_id", "algorithm", "signature"}:
        raise SecurityError("signature_format")
    if type(doc["schema_version"]) is not int or doc["schema_version"] != SIGNATURE_SCHEMA_VERSION:
        raise SecurityError("signature_format")
    if doc["algorithm"] != trust.ALGORITHM:
        raise SecurityError("signature_format")
    identifier, encoded = doc["key_id"], doc["signature"]
    if not isinstance(identifier, str) or not _KEY_ID.fullmatch(identifier) or not isinstance(encoded, str):
        raise SecurityError("signature_format")
    try:
        signature = base64.b64decode(encoded, validate=True)
    except (binascii.Error, ValueError):
        raise SecurityError("signature_format") from None
    if len(signature) != 64 or base64.b64encode(signature).decode() != encoded:
        raise SecurityError("signature_format")
    return identifier, signature


def build_signature_file(identifier: str, signature: bytes) -> bytes:
    """Conteúdo de ``support.json.sig`` (usado pela ferramenta de assinatura)."""
    import json
    return (json.dumps({"schema_version": SIGNATURE_SCHEMA_VERSION, "key_id": identifier,
                        "algorithm": trust.ALGORITHM,
                        "signature": base64.b64encode(signature).decode()}, indent=1) + "\n").encode("ascii")


def verify(config_raw: bytes, signature_raw: bytes, trusted=None, revoked=None) -> str:
    """Confere a assinatura de ``config_raw``. Devolve o key_id usado ou levanta SecurityError.

    Ordem: formato do arquivo de assinatura, chave revogada, chave desconhecida, assinatura.
    """
    trusted = trust.TRUSTED_KEYS if trusted is None else trusted
    revoked = trust.REVOKED_KEY_IDS if revoked is None else revoked
    identifier, signature = parse_signature_file(signature_raw)
    if identifier in revoked:
        raise SecurityError("revoked_key")
    if identifier not in trusted:
        raise SecurityError("unknown_key")
    public_raw = decode_public_key(trusted[identifier])
    if key_id(public_raw) != identifier:
        raise SecurityError("trust", "key_id não corresponde à chave embutida")
    try:
        Ed25519PublicKey.from_public_bytes(public_raw).verify(signature, bytes(config_raw))
    except InvalidSignature:
        raise SecurityError("bad_signature") from None
    return identifier
