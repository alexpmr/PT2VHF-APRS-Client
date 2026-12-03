"""PT2VHF Support no APRS Client: rotas locais, tela, traduções e regras do produto.

Chaves descartáveis geradas em memória (nunca a de produção), "rede" simulada e navegador nunca
aberto de verdade. Nenhum pagamento é feito.
"""
import base64
import json
import re
from pathlib import Path

import pytest
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
from flask import Flask

from pt2vhf_aprs import support_routes
from pt2vhf_aprs.support import SupportService, crypto, schema, trust

ROOT = Path(__file__).resolve().parents[1]
PKG = ROOT / "pt2vhf_aprs"
HTML = (PKG / "templates" / "index.html").read_text(encoding="utf-8")
JS = (PKG / "static" / "js" / "support.js").read_text(encoding="utf-8")
ROUTES = (PKG / "support_routes.py").read_text(encoding="utf-8")
SUPPORT_SOURCES = {p.name: p.read_text(encoding="utf-8") for p in (PKG / "support").glob("*.py")}
WARNING = "Antes de confirmar o Pix, confira o nome e os dados do beneficiário apresentados pelo seu banco."
UNAVAILABLE = "Contribuições temporariamente indisponíveis. As demais funcionalidades permanecem operacionais."
NOW = 1_800_000_000
LOCAL = {"REMOTE_ADDR": "127.0.0.1"}
HOST = "127.0.0.1:8765"
POST_HEADERS = {"X-PT2VHF-Support": "1"}
LOCALES = ("en", "es", "fr", "de-DE", "it-IT", "ja-JP", "pl-PL", "nl-NL", "zh-CN", "th-TH")

INTRO_LEAD = ("Todos os aplicativos PT2VHF são 100% gratuitos, sem publicidade, assinaturas obrigatórias ou "
              "limitações de funcionalidades.")
INTRO_MORE = ("Sua contribuição voluntária ajuda a manter a infraestrutura, os equipamentos de teste e o "
              "desenvolvimento de novas funcionalidades.")
# Imagem enviada pelo Alex em 03/12/2026 (marca Pix + QR Code + chave), reduzida a 560x700 sem cortar.
# O QR Code dela, lido com jsQR, é o BR Code estático abaixo (CRC conferido), sem valor.
PIX_IMAGE_SHA256 = "45ece6affc7ea43b41d1b74a777fd772efbddcec797aa3de2a54bd9a44200ea0"
PIX_IMAGE_BRCODE = ("00020101021126390014br.gov.bcb.pix0117alexpmr@gmail.com5204000053039865802BR5908ALEX PMR"
                    "6008BRASILIA62070503***6304141C")
TEST_KEY = "teste-nao-usar@example.invalid"

# Todo texto da tela de apoio (o português é a chave dos catálogos).
SUPPORT_TEXTS = (
    "Apoie o projeto",
    "Apoie o projeto: contribuição voluntária. O aplicativo é e continuará gratuito.",
    INTRO_LEAD,
    INTRO_MORE,
    "Beneficiário esperado:",
    WARNING,
    "Outras formas de contribuir",
    "contribuição internacional",
    "contribuição avulsa ou recorrente",
    "Os links abrem no navegador padrão do sistema. O pagamento é feito no site do serviço, nunca dentro do "
    "aplicativo.",
    "Obrigado pelo apoio! 73 de PT2VHF",
    "Fechar",
    UNAVAILABLE,
    "Verificando os meios de contribuição...",
    "O PT2VHF APRS Client é gratuito, sem publicidade e sem funções pagas. Se quiser, você pode contribuir "
    "voluntariamente com o projeto.",
)
# Textos da versão anterior (valores, QR Code e Pix Copia e Cola), retirados na referência v0.7.1.
REMOVED_TEXTS = (
    "Pix — contribuição em reais", "Escolha um valor para gerar o QR Code e o Pix Copia e Cola.",
    "Valor da contribuição", "Outro valor (R$)", "Gerar Pix", "Pix Copia e Cola", "Copiar código Pix",
    "Valor livre", "Informe um valor.", "Copiar chave Pix",
    "Chave Pix copiada. Cole no aplicativo do seu banco, na opção Pix.",
    "Não foi possível copiar. Selecione a chave e copie manualmente.", "Código Pix copiado. Copiar não confirma o pagamento: conclua no aplicativo do seu banco.",
)


def signed_service(directory, **pix):
    """Serviço com chave de teste descartável e configuração assinada servida por rede simulada."""
    private = Ed25519PrivateKey.generate()   # NÃO PRODUTIVA: criada agora e descartada no fim do teste
    public = private.public_key().public_bytes(serialization.Encoding.Raw, serialization.PublicFormat.Raw)
    key_id = crypto.key_id(public)
    document = {"schema_version": 1, "config_version": 1, "issued_at": "2027-01-15T07:00:00Z",
                "expires_at": "2027-02-15T07:00:00Z", "enabled": True,
                "pix": dict({"enabled": True, "key": "teste-nao-usar@example.invalid",
                             "merchant_name": "TESTE NAO USAR", "merchant_city": "BRASILIA", "currency": "BRL",
                             "suggested_amounts": [10, 25, 50, 100]}, **pix),
                "buy_me_a_coffee": {"enabled": True, "url": "https://buymeacoffee.com/pt2vhf"},
                "github_sponsors": {"enabled": True, "url": "https://github.com/sponsors/alexpmr"}}
    raw = json.dumps(document).encode()
    files = {trust.CONFIG_URL: raw, trust.SIGNATURE_URL: crypto.build_signature_file(key_id, private.sign(raw))}
    return SupportService(directory, fetch=lambda url, limit: files[url], now=lambda: NOW, spawn=lambda fn: fn(),
                          trusted={key_id: base64.b64encode(public).decode()}, revoked=frozenset())


@pytest.fixture
def app(tmp_path, monkeypatch):
    opened = []
    monkeypatch.setattr(support_routes, "_open_in_browser", lambda url: opened.append(url) or True)
    flask_app = Flask(__name__)
    support_routes.register(flask_app, service=signed_service(tmp_path / "support"))
    flask_app.opened = opened
    return flask_app


def get(client, path, remote="127.0.0.1", host=HOST, **kw):
    return client.get(path, base_url="http://" + host, environ_base={"REMOTE_ADDR": remote}, **kw)


def post(client, path, body, remote="127.0.0.1", host=HOST, headers=POST_HEADERS):
    return client.post(path, json=body, base_url="http://" + host, environ_base={"REMOTE_ADDR": remote},
                       headers=headers)


# --- API local ------------------------------------------------------------------------------------

def test_status_shows_the_pix_key_from_the_signed_configuration(app):
    client = app.test_client()
    response = get(client, "/api/support/status")
    assert response.status_code == 200
    body = response.get_json()
    assert body["available"] is True
    assert body["methods"]["pix"]["key"] == TEST_KEY                       # só para o próprio computador
    assert (body["methods"]["pix"]["merchant_name"], body["methods"]["pix"]["merchant_city"]) == (
        "TESTE NAO USAR", "BRASILIA")
    assert response.headers["Cache-Control"] == "no-store"


def test_no_payment_code_route(app):
    # v0.7.1: sem valores, Pix Copia e Cola nem QR Code; a rota de geração não existe.
    client = app.test_client()
    assert post(client, "/api/support/pix", {"amount": "25,00"}).status_code == 404
    assert post(client, "/api/support/pix", {"amount": None}).status_code == 404
    assert "/api/support/pix" not in ROUTES and "/api/support/pix" not in JS and "/api/support/pix" not in HTML


def test_routes_exist_only_for_the_local_computer(app):
    client = app.test_client()
    for remote in ("192.168.0.10", "10.0.0.5", "fe80::1", ""):
        assert get(client, "/api/support/status", remote=remote).status_code == 404, remote
        assert post(client, "/api/support/open", {"method": "github_sponsors"}, remote=remote).status_code == 404
    assert app.opened == []


def test_requests_from_other_sites_are_refused(app):
    client = app.test_client()
    # DNS rebinding: o nome do servidor pedido precisa ser o próprio computador.
    assert get(client, "/api/support/status", host="evil.example").status_code == 404
    assert post(client, "/api/support/open", {"method": "github_sponsors"}, host="evil.example:8765").status_code == 404
    # Formulário ou página de outro site não consegue mandar o cabeçalho próprio nem JSON.
    assert post(client, "/api/support/open", {"method": "github_sponsors"}, headers={}).status_code == 403
    assert client.post("/api/support/open", data="method=github_sponsors", base_url="http://" + HOST, environ_base=LOCAL,
                       headers=POST_HEADERS, content_type="application/x-www-form-urlencoded").status_code == 403
    assert post(client, "/api/support/open", {"method": "github_sponsors"},
                headers=dict(POST_HEADERS, Origin="https://evil.example")).status_code == 403
    assert app.opened == []
    ok = post(client, "/api/support/open", {"method": "github_sponsors"},
              headers=dict(POST_HEADERS, Origin="http://" + HOST))
    assert ok.status_code == 200


@pytest.mark.parametrize("host", ["127.0.0.1:8765", "localhost:8765", "[::1]:8765", "127.0.0.1"])
def test_local_host_names_are_accepted(app, host):
    remote = "::1" if host.startswith("[") else "127.0.0.1"
    assert get(app.test_client(), "/api/support/status", remote=remote, host=host).status_code == 200


def test_open_uses_only_the_validated_address(app):
    client = app.test_client()
    response = post(client, "/api/support/open", {"method": "github_sponsors", "url": "https://evil.example/"})
    body = response.get_json()
    assert (response.status_code, body["opened"], body["url"]) == (200, True, "https://github.com/sponsors/alexpmr")
    response = post(client, "/api/support/open", {"method": "buy_me_a_coffee"})
    assert response.get_json()["url"] == "https://buymeacoffee.com/pt2vhf"
    assert app.opened == ["https://github.com/sponsors/alexpmr", "https://buymeacoffee.com/pt2vhf"]
    for method in ("pix", "site", "https://evil.example/", None, 5, ["github_sponsors"]):
        assert post(client, "/api/support/open", {"method": method}).status_code == 400, method
    assert len(app.opened) == 2


def test_browser_opener_rechecks_the_address(monkeypatch):
    calls = []
    monkeypatch.setattr(support_routes.webbrowser, "open", lambda url, new=0: calls.append((url, new)) or True)
    assert support_routes._open_in_browser("https://github.com/sponsors/alexpmr") is True
    for bad in ("https://github.com/sponsors/alexpmr/", "https://github.com.evil.example/sponsors/alexpmr",
                "javascript:alert(1)", "file:///etc/passwd", "https://evil.example/?https://github.com/sponsors/alexpmr"):
        assert support_routes._open_in_browser(bad) is False
    assert calls == [("https://github.com/sponsors/alexpmr", 2)]


def test_module_failure_never_breaks_the_app(tmp_path, monkeypatch):
    """Sem a biblioteca de criptografia (ou com erro inesperado), a tela só fica indisponível."""
    def broken():
        raise ImportError("cryptography")
    flask_app = Flask(__name__)
    support_routes.register(flask_app, factory=broken)
    client = flask_app.test_client()
    body = get(client, "/api/support/status").get_json()
    assert body["available"] is False and body["message"] == UNAVAILABLE
    response = post(client, "/api/support/open", {"method": "github_sponsors"})
    assert response.status_code == 503 and response.get_json()["error"] == UNAVAILABLE


def test_service_is_created_only_when_the_screen_asks(tmp_path):
    created = []
    flask_app = Flask(__name__)
    support_routes.register(flask_app, factory=lambda: created.append(1) or signed_service(tmp_path / "s"))
    assert created == []                       # registrar as rotas não consulta nada
    get(flask_app.test_client(), "/api/support/status")
    get(flask_app.test_client(), "/api/support/status")
    assert created == [1]


# --- Aplicativo completo --------------------------------------------------------------------------

@pytest.fixture
def full_app(monkeypatch):
    from pt2vhf_aprs import lan_access, web
    # Os pedidos "da rede" destes testes não podem ficar registrados como acesso real pela LAN.
    monkeypatch.setattr(lan_access, "_last_remote", {"address": "", "path": "", "at": "", "when": 0.0})
    monkeypatch.setattr(web.scheduled_message_service, "start", lambda: None)
    monkeypatch.setattr(web.retention, "start_worker", lambda: None)
    return web.create_app()


def test_full_app_serves_support_only_locally(full_app):
    client = full_app.test_client()
    local = get(client, "/").get_data(as_text=True)
    remote = get(client, "/", remote="192.168.0.10", host="192.168.0.2:8765").get_data(as_text=True)
    assert 'id="headerSupportButton"' in local and 'id="supportDialog"' in local and "js/support.js" in local
    for marker in ("headerSupportButton", "supportDialog", "data-open-support", "js/support.js", "Apoie o projeto",
                   "supportPixImage", "pix-support.png", TEST_KEY):
        assert marker not in remote, marker
    assert get(client, "/api/support/status", remote="192.168.0.10", host="192.168.0.2:8765").status_code == 404


def test_full_app_status_without_network_is_safe(full_app, monkeypatch, tmp_path):
    # O serviço real (chave de produção embutida) com a rede trocada por uma falha: nada é exibido.
    from pt2vhf_aprs.support import TransportError

    def offline(url, limit):
        raise TransportError("network")
    monkeypatch.setattr(support_routes, "_support_dir", lambda: tmp_path / "support")
    monkeypatch.setattr("pt2vhf_aprs.support.client.fetch", offline)
    body = get(full_app.test_client(), "/api/support/status").get_json()
    assert body["available"] is False


# --- Interface ------------------------------------------------------------------------------------

def _section(start, end):
    return HTML[HTML.index(start):HTML.index(end, HTML.index(start))]


def test_permanent_button_in_the_header():
    header = _section("<header", "</header>")
    assert 'id="headerSupportButton"' in header
    assert '<span class="support-label">Apoie o projeto</span>' in header
    assert 'title="Apoie o projeto: contribuição voluntária. O aplicativo é e continuará gratuito."' in header
    assert header.index('id="headerCheckUpdateButton"') < header.index('id="headerSupportButton"')


def test_redundant_access_in_help_and_about():
    about = _section('id="tab-about"', "</section>")
    help_ = _section('id="tab-help"', "</section>")
    assert about.count("data-open-support") == 1
    assert help_.count("data-open-support") == 1


def test_support_markup_is_local_only_in_the_template():
    # Todo pedaço de apoio fica dentro de {% if support_local %}.
    blocks = re.findall(r"\{% if support_local %\}(.*?)\{% endif %\}", HTML, re.S)
    inside = "".join(blocks)
    outside = re.sub(r"\{% if support_local %\}.*?\{% endif %\}", "", HTML, flags=re.S)
    for marker in ("headerSupportButton", "supportDialog", "data-open-support", "js/support.js", "css/support.css"):
        assert marker in inside, marker
        assert marker not in outside, marker


def _dialog():
    return _section('<div id="supportDialog"', "<!-- /supportDialog -->")


def test_dialog_texts():
    dialog = _dialog()
    assert 'role="dialog" aria-modal="true" aria-labelledby="supportTitle"' in dialog
    assert '<span translate="no">PT2VHF Support</span>' in dialog
    assert '<p id="supportIntro"><b>' + INTRO_LEAD + '</b> <span>' + INTRO_MORE + '</span></p>' in dialog
    assert "Obrigado pelo apoio! 73 de PT2VHF" in dialog
    assert 'id="supportClose"' in dialog
    assert "<h3>Outras formas de contribuir</h3>" in dialog
    for forbidden in ("senha do banco", 'type="password"', "<iframe", "<form", "buymeacoffee.com", "github.com",
                      "href=\"https://www.pt2vhf.com\""):
        assert forbidden not in dialog, forbidden
    for text in SUPPORT_TEXTS[2:]:
        assert text in HTML or text in JS, text


def test_pix_block_shows_the_image_sent_by_the_maintainer():
    dialog = _dialog()
    pix = dialog[dialog.index('<section id="supportPix"'):dialog.index("</section>")]
    # Pedido do Alex (03/12/2026): no lugar da marca, da chave e do botão de copiar, a imagem que ele
    # mandou (marca Pix + QR Code + chave); depois o beneficiário e o aviso sempre visível.
    order = ['<img id="supportPixImage"',
             "<b>Beneficiário esperado:</b> <span id=\"supportBeneficiary\" translate=\"no\"></span>",
             "<b>" + WARNING + "</b>"]
    positions = [pix.index(item) for item in order]
    assert positions == sorted(positions)
    assert "<button" not in pix and "<code" not in pix
    for forbidden in ("supportPixMark", "supportPixKey", "supportCopy", "supportAmounts", "supportCustom", "supportQr",
                      "supportPayload", "supportSavePng", "<canvas", "<input", "<textarea", "Copia e Cola"):
        assert forbidden not in dialog, forbidden
    for text in REMOVED_TEXTS:
        assert text not in HTML and text not in JS, text
    assert TEST_KEY not in HTML and "@" not in pix                     # a chave só existe dentro da imagem
    assert not (PKG / "static" / "img" / "pix-mark.png").exists()


def test_pix_image_is_the_one_sent_by_the_maintainer():
    import hashlib
    image_tag = re.search(r'<img id="supportPixImage"[^>]*>', _dialog()).group(0)
    assert 'alt="QR Code Pix"' in image_tag and 'width="560"' in image_tag and 'height="700"' in image_tag
    assert "url_for('static', filename='img/pix-support.png')" in image_tag
    image = (PKG / "static" / "img" / "pix-support.png").read_bytes()
    assert hashlib.sha256(image).hexdigest() == PIX_IMAGE_SHA256
    assert image[16:24] == (560).to_bytes(4, "big") + (700).to_bytes(4, "big")
    # Conteúdo do QR (lido com jsQR ao trocar a imagem): Pix estático, chave alexpmr@gmail.com, sem valor.
    assert "br.gov.bcb.pix0117alexpmr@gmail.com" in PIX_IMAGE_BRCODE
    assert "53039865802BR" in PIX_IMAGE_BRCODE                         # sem o campo 54 (valor)
    css = (PKG / "static" / "css" / "support.css").read_text(encoding="utf-8")
    rule = re.search(r"#supportPixImage\s*\{([^}]*)\}", css).group(1)
    assert "max-width: 100%" in rule and "height: auto" in rule and "background: #fff" in rule
    assert "#77b6a8" in css.lower()                                   # faixa Verde Pix


def test_pix_image_only_with_pix_enabled_in_the_signed_configuration():
    render = JS[JS.index("function renderSupport"):JS.index("async function loadSupport")]
    assert "pix.enabled === true" in render and "typeof pix.key === 'string'" in render
    assert "$('supportPix').hidden = !supportKey" in render
    for gone in ("supportCopy", "clipboard", "execCommand", "supportPixKey"):
        assert gone not in JS, gone


def test_script_treats_received_data_as_plain_text():
    for forbidden in ("innerHTML", "outerHTML", "insertAdjacentHTML", "document.write", "localStorage", "sessionStorage",
                      "document.cookie", "analytics", "gtag(", "qrserver", "chart.googleapis", "eval(", "new Function"):
        assert forbidden not in JS, forbidden
    assert "textContent" in JS
    # Endereços: só os do site e dos dois serviços, como servidores exatos.
    hosts = set(re.findall(r"'([a-z0-9.-]+\.(?:com|org))'", JS))
    assert hosts == {"github.com", "buymeacoffee.com", "www.buymeacoffee.com", "www.pt2vhf.com"}


def test_never_opens_by_itself():
    assert JS.count("openSupport()") == 1               # só a definição: nenhuma chamada direta
    assert len(re.findall(r"\bopenSupport\b", JS)) == 3  # definição + 2 ligações de clique
    assert "addEventListener('click', openSupport)" in JS
    assert not re.search(r"set(?:Timeout|Interval)\(\s*openSupport", JS)


def _catalog(locale):
    text = (PKG / "static" / "js" / "i18n" / (locale + ".js")).read_text(encoding="utf-8")
    return json.loads(text[text.index("] = ") + 4:].strip().rstrip(";"))


def test_translations_cover_every_language():
    catalogs = {locale: _catalog(locale) for locale in LOCALES}
    for text in SUPPORT_TEXTS:
        for locale, catalog in catalogs.items():
            assert str(catalog.get(text) or "").strip(), (locale, text)
    assert catalogs["en"]["Apoie o projeto"] == "Support the project"
    used = HTML + JS + "\n".join(SUPPORT_SOURCES.values())
    for text in SUPPORT_TEXTS:
        assert text in used, text


# --- Regras do produto e segurança ---------------------------------------------------------------

def test_no_feature_depends_on_contributions():
    users = sorted(p.name for p in PKG.glob("*.py")
                   if re.search(r"from \.support\b|from \. import support\b|pt2vhf_aprs\.support\b",
                                p.read_text(encoding="utf-8")))
    assert users == ["support_routes.py"]
    web_src = (PKG / "web.py").read_text(encoding="utf-8")
    assert web_src.count("support_routes.") == 2           # registro das rotas + bandeira do HTML
    assert "_open_in_browser" in ROUTES and "urls.validate" in ROUTES


def test_no_tracking_external_qr_or_weakened_tls():
    support = "\n".join(SUPPORT_SOURCES.values()) + ROUTES
    for forbidden in ("qrserver", "chart.googleapis", "google-analytics", "gtag(", "verify=False", "CERT_NONE",
                      "_create_unverified_context", "check_hostname = False", "check_hostname=False",
                      "PT2VHF_SUPPORT_", "os.environ", "getenv"):
        assert forbidden not in support, forbidden
    found = set(re.findall(r"https?://[A-Za-z0-9.-]+[A-Za-z0-9/._-]*", "\n".join(SUPPORT_SOURCES.values())))
    assert found == {"https://www.pt2vhf.com/api/support.json", "https://www.pt2vhf.com",
                     "https://github.com/sponsors/alexpmr", "https://buymeacoffee.com/pt2vhf"}


def test_dependency_is_declared_for_every_build():
    assert re.search(r"(?m)^cryptography>=", (ROOT / "requirements.txt").read_text(encoding="utf-8"))
    assert re.search(r"(?m)^cryptography==", (ROOT / "requirements-windows7.txt").read_text(encoding="utf-8"))


def test_production_trust_anchor_is_exact():
    public = base64.b64decode("wq5Jb4iLSJ4G1O1eb8aH+rUFa2HTVQFMLYbb8PUE9GQ=")
    assert len(public) == 32 and crypto.key_id(public) == "c166fd0e203c8a4c"
    assert trust.TRUSTED_KEYS == {"c166fd0e203c8a4c": "wq5Jb4iLSJ4G1O1eb8aH+rUFa2HTVQFMLYbb8PUE9GQ="}
    assert trust.REVOKED_KEY_IDS == frozenset()
    assert trust.CONFIG_URL == "https://www.pt2vhf.com/api/support.json"
    assert trust.SIGNATURE_URL == "https://www.pt2vhf.com/api/support.json.sig"
    assert trust.BUYMEACOFFEE_URL == "https://buymeacoffee.com/pt2vhf"
    assert trust.GITHUB_SPONSORS_URL == "https://github.com/sponsors/alexpmr"
    assert trust.SITE_URL == "https://www.pt2vhf.com"


def _versioned_files():
    """Arquivos versionados (git ls-files); sem git, varre o repositório fora de ambientes e builds."""
    import subprocess
    try:
        out = subprocess.run(["git", "ls-files", "-z"], cwd=ROOT, capture_output=True, check=True, timeout=30).stdout
        names = [n for n in out.decode("utf-8", "replace").split("\0") if n]
        if names:
            return [ROOT / n for n in names]
    except (OSError, subprocess.SubprocessError):
        pass
    skip = ("node_modules", "__pycache__", "site-packages", "build", "dist")
    return [p for p in ROOT.rglob("*") if p.is_file() and not any(
        part.startswith((".git", ".venv", "venv")) or part in skip for part in p.relative_to(ROOT).parts)]


def test_no_private_key_in_the_repository():
    suffixes = {".py", ".md", ".json", ".pem", ".key", ".txt", ".yml", ".yaml", ".js", ".html", ".spec", ".iss", ".sh",
                ".ps1", ".bat", ".cfg", ".toml", ".ini", ".env", ".cjs"}
    files = [p for p in _versioned_files() if p.is_file() and p.suffix.lower() in suffixes]
    assert any(p.name == "trust.py" for p in files)
    for path in files:
        text = path.read_text(encoding="utf-8", errors="replace")
        assert "PRIVATE" + " KEY-----" not in text, path     # PEM, cifrada ou não


def test_published_example_and_schema_match_the_application():
    folder = ROOT / "docs" / "support"
    example = schema.validate_config(schema.parse_strict((folder / "support.example.json").read_bytes(),
                                                         trust.MAX_CONFIG_BYTES))
    assert all(not method["enabled"] for method in example["methods"].values())
    described = json.loads((folder / "support.schema.json").read_text(encoding="utf-8"))
    assert tuple(described["required"]) == schema._ROOT
    for name, keys in schema._METHODS.items():
        assert tuple(described["properties"][name]["required"]) == keys
    assert (folder / "README.md").is_file()
