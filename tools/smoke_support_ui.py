"""Tela "Apoie o projeto" no app real (Flask + Chromium), com banco isolado.

Sobe dois servidores do app de verdade em 0.0.0.0, cada um com uma pasta de dados própria:

* "ok": configuração assinada por uma chave Ed25519 DESCARTÁVEL (criada agora, NÃO PRODUTIVA) e
  servida por uma rede simulada; a chave pública descartável só existe neste processo;
* "offline": o serviço real com a rede trocada por uma falha, sem cache.

Depois roda tests/support_ui.browser.cjs no Chromium. Nada sai para a internet e nenhum navegador
do sistema é aberto (a abertura de links é registrada, não executada).

Uso: python tools/smoke_support_ui.py   (precisa de `playwright` no Node; jsQR opcional em JSQR_PATH)
Opcional: SUPPORT_PUBLISHED_DIR=<pasta com support.json e .sig baixados do site> abre também a tela
com a configuração publicada, conferida pela chave de produção embutida.
"""
import base64
import json
import logging
import os
import socket
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))


def lan_ip() -> str:
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as probe:
        try:
            probe.connect(("192.0.2.1", 9))      # não envia nada; só escolhe a interface
            return probe.getsockname()[0]
        except OSError:
            return ""


def main():
    with tempfile.TemporaryDirectory(prefix="pt2vhf-support-", ignore_cleanup_errors=True) as data:
        os.environ["PT2VHF_DATA_DIR"] = data
        os.environ.setdefault("PT2VHF_LANGUAGE", "pt-BR")
        logging.getLogger("werkzeug").setLevel(logging.ERROR)
        from cryptography.hazmat.primitives import serialization
        from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey

        from pt2vhf_aprs import support_routes
        from pt2vhf_aprs.local_server import start_local_server
        from pt2vhf_aprs.support import SupportService, TransportError, crypto, trust
        from pt2vhf_aprs.web import create_app

        private = Ed25519PrivateKey.generate()      # NÃO PRODUTIVA: descartada ao fim do processo
        public = private.public_key().public_bytes(serialization.Encoding.Raw, serialization.PublicFormat.Raw)
        key_id = crypto.key_id(public)
        document = {"schema_version": 1, "config_version": 7, "issued_at": "2026-12-01T00:00:00Z",
                    "expires_at": "2027-03-01T00:00:00Z", "enabled": True,
                    "pix": {"enabled": True, "key": "teste-nao-usar@example.invalid", "merchant_name": "TESTE NAO USAR",
                            "merchant_city": "BRASILIA", "currency": "BRL", "suggested_amounts": [10, 25, 50, 100]},
                    "buy_me_a_coffee": {"enabled": True, "url": "https://buymeacoffee.com/pt2vhf"},
                    "github_sponsors": {"enabled": True, "url": "https://github.com/sponsors/alexpmr"}}
        raw = json.dumps(document).encode()
        files = {trust.CONFIG_URL: raw, trust.SIGNATURE_URL: crypto.build_signature_file(key_id, private.sign(raw))}
        opened = []
        support_routes._open_in_browser = lambda url: opened.append(url) or True

        def offline(url, limit):
            raise TransportError("network")

        servers = [("ok", lambda url, limit: files[url], {key_id: base64.b64encode(public).decode()}),
                   ("offline", offline, None)]
        published_dir = os.environ.get("SUPPORT_PUBLISHED_DIR")
        if published_dir:
            # Bytes baixados de www.pt2vhf.com, conferidos com a chave de PRODUÇÃO embutida (trusted=None).
            published = {trust.CONFIG_URL: (Path(published_dir) / "support.json").read_bytes(),
                         trust.SIGNATURE_URL: (Path(published_dir) / "support.json.sig").read_bytes()}
            servers.append(("published", lambda url, limit: published[url], None))
        handles = {}
        ports = {"ok": 18900, "offline": 18950, "published": 19000}
        for name, fetch, trusted in servers:
            folder = Path(data) / name
            support_routes._default_factory = (lambda f=folder, fe=fetch, tr=trusted:
                                               SupportService(f, fetch=fe, trusted=tr))
            handles[name] = start_local_server(create_app(), host="0.0.0.0",
                                               start_port=ports[name], attempts=30)
            assert handles[name].wait_ready(10), "servidor não subiu"
        try:
            env = dict(os.environ,
                       SUPPORT_OK_URL=f"http://127.0.0.1:{handles['ok'].port}",
                       SUPPORT_OFFLINE_URL=f"http://127.0.0.1:{handles['offline'].port}",
                       SUPPORT_PUBLISHED_URL=(f"http://127.0.0.1:{handles['published'].port}"
                                              if "published" in handles else ""),
                       SUPPORT_LAN_URL=f"http://{lan_ip()}:{handles['ok'].port}" if lan_ip() else "",
                       SUPPORT_SHOTS=os.environ.get("SUPPORT_SHOTS", ""))
            subprocess.run(["node", str(ROOT / "tests/support_ui.browser.cjs")], env=env, cwd=ROOT, check=True,
                           timeout=300)
            assert opened == ["https://github.com/sponsors/alexpmr", "https://buymeacoffee.com/pt2vhf"], opened
            print("PASS: links abertos pelo backend só com o endereço validado:", opened)
        finally:
            for handle in handles.values():
                handle.close()


if __name__ == "__main__":
    main()
