"""HTTPS do app: um contexto TLS único, com certifi, em todas as plataformas (2.0.8)."""
from __future__ import annotations

import ast
import ssl
from pathlib import Path
from unittest import mock

import pytest

from pt2vhf_aprs import release_check, tls

ROOT = Path(__file__).resolve().parents[1]
# Únicas chamadas urllib.request.urlopen permitidas: HTTP local (127.0.0.1), sem TLS.
LOCAL_ONLY = {"pt2vhf_aprs/diagnostics.py", "windows_app.py", "macos_app.py", "linux_app.py"}


@pytest.fixture(autouse=True)
def _fresh_context():
    tls._context = None
    yield
    tls._context = None


def _runtime_sources():
    for path in sorted((ROOT / "pt2vhf_aprs").glob("*.py")) + sorted(ROOT.glob("*_app.py")):
        yield path.relative_to(ROOT).as_posix(), path.read_text(encoding="utf-8")


def _bypasses(text: str) -> list[int]:
    lines = []
    for node in ast.walk(ast.parse(text)):
        if not isinstance(node, ast.Call):
            continue
        owner = ast.unparse(node.func)
        if owner in ("urlopen", "urllib.request.urlopen", "request.urlopen") or owner.endswith("HTTPSConnection"):
            lines.append(node.lineno)
        elif owner.endswith("build_opener") and not owner.startswith("tls.") and "https_handler" not in ast.unparse(node):
            lines.append(node.lineno)
    return lines


def test_bypass_detector_catches_plain_urlopen():
    assert _bypasses("import urllib.request\nurllib.request.urlopen('https://x')\n") == [2]
    assert _bypasses("from . import tls\ntls.urlopen('https://x', timeout=1)\n") == []


def test_no_https_call_bypasses_tls_module():
    offenders = [
        "%s:%d" % (rel, line)
        for rel, text in _runtime_sources()
        if rel not in LOCAL_ONLY and rel != "pt2vhf_aprs/tls.py"
        for line in _bypasses(text)
    ]
    assert offenders == []


def test_context_always_verifies():
    context = tls.ssl_context()
    assert context.verify_mode == ssl.CERT_REQUIRED
    assert context.check_hostname is True
    assert tls.ssl_context() is context
    assert release_check._ssl_context() is context


def test_certifi_loaded():
    pytest.importorskip("certifi")
    assert "certifi" in tls.ca_sources()


def test_certifi_alone_is_enough_when_system_store_missing():
    """Cenário do Python empacotado no macOS: sistema sem raízes, certifi salva."""
    pytest.importorskip("certifi")
    empty = ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
    with mock.patch.object(tls.ssl, "create_default_context", return_value=empty):
        context = tls.ssl_context()
    assert context.get_ca_certs() or context.cert_store_stats()["x509_ca"] > 0
    assert context.verify_mode == ssl.CERT_REQUIRED


def test_every_build_installs_certifi():
    req = (ROOT / "requirements.txt").read_text(encoding="utf-8")
    assert "certifi" in req
    for name in ("requirements-windows.txt", "requirements-linux.txt", "requirements-macos.txt"):
        assert "-r requirements.txt" in (ROOT / name).read_text(encoding="utf-8"), name
    assert "certifi" in (ROOT / "requirements-windows7.txt").read_text(encoding="utf-8")


@pytest.mark.parametrize("spec", sorted(str(p.relative_to(ROOT)) for p in ROOT.glob("*/*.spec")))
def test_every_spec_bundles_certifi(spec):
    text = (ROOT / spec).read_text(encoding="utf-8")
    assert "collect_data_files" in text and "certifi" in text and "*certifi_datas" in text
