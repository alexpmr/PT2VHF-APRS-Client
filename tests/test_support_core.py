"""PT2VHF Support: assinatura Ed25519, JSON estrito, URLs, rollback, cache e falha segura.

Todas as chaves usadas aqui são DESCARTÁVEIS, geradas em memória a cada execução e nunca
gravadas: não são chaves de produção. Nenhum teste acessa a rede nem realiza pagamento.
"""
import base64
import copy
import hashlib
import json
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey

from pt2vhf_aprs.support import SecurityError, SupportService, TransportError
from pt2vhf_aprs.support import client, crypto, schema, trust, urls

NOW = 1_800_000_000  # 2027-01-15T08:00:00Z
ISO = lambda ts: __import__("datetime").datetime.fromtimestamp(ts, __import__("datetime").timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
# Chave Pix fictícia de teste (domínio reservado .invalid): não pertence a ninguém.
TEST_PIX_KEY = "teste-nao-usar@example.invalid"


class TestKey:
    """Chave Ed25519 de teste, descartável (TEST-ONLY)."""

    def __init__(self):
        self.private = Ed25519PrivateKey.generate()
        self.public_raw = self.private.public_key().public_bytes(
            serialization.Encoding.Raw, serialization.PublicFormat.Raw)
        self.key_id = crypto.key_id(self.public_raw)
        self.trusted = {self.key_id: base64.b64encode(self.public_raw).decode()}

    def sign(self, raw, key_id=None, algorithm="ed25519"):
        return json.dumps({"schema_version": 1, "key_id": key_id or self.key_id, "algorithm": algorithm,
                           "signature": base64.b64encode(self.private.sign(raw)).decode()}).encode()


# Exemplo de estrutura dado na especificação do PT2VHF Support (tudo desabilitado).
SPEC_EXAMPLE = {
    "schema_version": 1, "config_version": 1, "issued_at": "2026-12-02T00:00:00Z",
    "expires_at": "2027-01-01T00:00:00Z", "enabled": True,
    "pix": {"enabled": False, "key": "", "merchant_name": "", "merchant_city": "BRASILIA", "currency": "BRL",
            "suggested_amounts": [10, 25, 50, 100]},
    "buy_me_a_coffee": {"enabled": False, "url": ""},
    "github_sponsors": {"enabled": False, "url": "https://github.com/sponsors/alexpmr"}}


def document(version=1, issued=NOW - 3600, expires=NOW + 30 * 86400, enabled=True, **methods):
    doc = {"schema_version": 1, "config_version": version, "issued_at": ISO(issued), "expires_at": ISO(expires),
           "enabled": enabled,
           "pix": {"enabled": True, "key": TEST_PIX_KEY, "merchant_name": "TESTE NAO USAR",
                   "merchant_city": "BRASILIA", "currency": "BRL", "suggested_amounts": [10, 25, 50, 100]},
           "buy_me_a_coffee": {"enabled": False, "url": ""},
           "github_sponsors": {"enabled": True, "url": "https://github.com/sponsors/alexpmr"}}
    doc.update(methods)
    return doc


def encode(doc):
    return json.dumps(doc, ensure_ascii=False, indent=1).encode("utf-8")


class Signature(unittest.TestCase):
    def setUp(self):
        self.key = TestKey()
        self.raw = encode(document())

    def test_valid_signature_returns_key_id(self):
        self.assertEqual(crypto.verify(self.raw, self.key.sign(self.raw), self.key.trusted, ()), self.key.key_id)

    def test_changed_byte_is_rejected(self):
        sig = self.key.sign(self.raw)
        changed = self.raw.replace(b"BRASILIA", b"GOIANIA ")
        self.assertNotEqual(changed, self.raw)
        for tampered in (self.raw + b" ", changed, self.raw[:-1]):
            with self.assertRaises(SecurityError) as ctx:
                crypto.verify(tampered, sig, self.key.trusted, ())
            self.assertEqual(ctx.exception.code, "bad_signature")

    def test_unknown_key_is_rejected(self):
        other = TestKey()
        with self.assertRaises(SecurityError) as ctx:
            crypto.verify(self.raw, other.sign(self.raw), self.key.trusted, ())
        self.assertEqual(ctx.exception.code, "unknown_key")

    def test_wrong_key_under_trusted_id_is_rejected(self):
        other = TestKey()
        with self.assertRaises(SecurityError) as ctx:
            crypto.verify(self.raw, other.sign(self.raw, key_id=self.key.key_id), self.key.trusted, ())
        self.assertEqual(ctx.exception.code, "bad_signature")

    def test_revoked_key_is_rejected_even_if_trusted(self):
        with self.assertRaises(SecurityError) as ctx:
            crypto.verify(self.raw, self.key.sign(self.raw), self.key.trusted, {self.key.key_id})
        self.assertEqual(ctx.exception.code, "revoked_key")

    def test_only_ed25519_is_accepted(self):
        for algorithm in ("none", "ED25519", "hmac-sha256", "rsa", ""):
            with self.assertRaises(SecurityError) as ctx:
                crypto.verify(self.raw, self.key.sign(self.raw, algorithm=algorithm), self.key.trusted, ())
            self.assertEqual(ctx.exception.code, "signature_format", algorithm)

    def test_malformed_signature_files(self):
        good = json.loads(self.key.sign(self.raw))
        bad = [b"", b"not json", b"[]", b"{}", json.dumps(dict(good, extra=1)).encode(),
               json.dumps(dict(good, signature="AAAA")).encode(),
               json.dumps(dict(good, signature=good["signature"] + "\n")).encode(),
               json.dumps(dict(good, signature="*" * 88)).encode(),
               json.dumps(dict(good, key_id="../../etc")).encode(),
               json.dumps(dict(good, schema_version=2)).encode(),
               b" " * (trust.MAX_SIGNATURE_BYTES + 1)]
        for raw in bad:
            with self.assertRaises(SecurityError, msg=raw[:40]) as ctx:
                crypto.verify(self.raw, raw, self.key.trusted, ())
            self.assertEqual(ctx.exception.code, "signature_format", raw[:40])

    def test_no_trusted_keys_means_nothing_verifies(self):
        with self.assertRaises(SecurityError):
            crypto.verify(self.raw, self.key.sign(self.raw), {}, ())

    def test_multiple_trusted_keys_allow_rotation(self):
        new = TestKey()
        both = dict(self.key.trusted, **new.trusted)
        self.assertEqual(crypto.verify(self.raw, new.sign(self.raw), both, ()), new.key_id)
        self.assertEqual(crypto.verify(self.raw, self.key.sign(self.raw), both, ()), self.key.key_id)

    def test_embedded_trust_anchors_are_consistent(self):
        # O que estiver embutido no app precisa ser uma chave Ed25519 válida sob o key_id certo.
        for key_id, encoded in trust.TRUSTED_KEYS.items():
            raw = base64.b64decode(encoded, validate=True)
            self.assertEqual(len(raw), 32)
            self.assertEqual(crypto.key_id(raw), key_id)
        self.assertEqual(trust.ALGORITHM, "ed25519")
        self.assertTrue(trust.CONFIG_URL.startswith("https://www.pt2vhf.com/"))
        self.assertEqual(trust.SIGNATURE_URL, trust.CONFIG_URL + ".sig")


class StrictJson(unittest.TestCase):
    def reject(self, raw, code="json"):
        with self.assertRaises(SecurityError, msg=raw[:60]) as ctx:
            schema.parse_strict(raw, trust.MAX_CONFIG_BYTES)
        self.assertEqual(ctx.exception.code, code, raw[:60])

    def test_accepts_plain_object(self):
        self.assertEqual(schema.parse_strict(b'{"a": 1, "b": ["x"]}', 100), {"a": 1, "b": ["x"]})

    def test_duplicate_keys(self):
        self.reject(b'{"a": 1, "a": 2}')
        self.reject(b'{"m": {"enabled": false, "enabled": true}}')

    def test_size_depth_and_shape(self):
        self.reject(b"[1]")
        self.reject(b'"x"')
        self.reject(b" " * (trust.MAX_CONFIG_BYTES + 1))
        self.reject(b'{"a":' * 12 + b"1" + b"}" * 12)
        self.reject(b"[" * 50000 + b"]" * 50000)

    def test_encoding_and_numbers(self):
        self.reject(b'\xef\xbb\xbf{"a": 1}')            # BOM
        self.reject(b'{"a": "\xff"}')                   # UTF-8 inválido
        self.reject(b'{"a": 1.5}')                      # ponto flutuante
        self.reject(b'{"a": 1e3}')
        self.reject(b'{"a": NaN}')
        self.reject(b'{"a": Infinity}')
        self.reject(b'{"a": 99999999999999999999}')     # inteiro fora da faixa

    def test_control_and_invisible_characters(self):
        for bad in ("\\u0000", "\\u001b", "\\u007f", "\\u202e", "\\u200b", "\\ufeff", "\\u2066"):
            self.reject(('{"a": "x%sy"}' % bad).encode())
            self.reject(('{"k%s": 1}' % bad).encode())

    def test_long_strings_and_many_items(self):
        self.reject(json.dumps({"a": "x" * (schema.MAX_STRING + 1)}).encode())
        self.reject(json.dumps({"a": list(range(schema.MAX_ITEMS + 1))}).encode())


class ConfigSchema(unittest.TestCase):
    def ok(self, doc):
        return schema.validate_config(doc)

    def bad(self, doc, code="schema"):
        with self.assertRaises(SecurityError) as ctx:
            schema.validate_config(doc)
        self.assertEqual(ctx.exception.code, code)

    def test_valid_document(self):
        config = self.ok(document(version=7))
        self.assertEqual(config["config_version"], 7)
        self.assertEqual(config["issued_at"], NOW - 3600)
        self.assertEqual(config["methods"]["pix"]["key_type"], "email")
        self.assertEqual([str(a) for a in config["methods"]["pix"]["amounts"]], ["10.00", "25.00", "50.00", "100.00"])
        self.assertEqual(config["methods"]["github_sponsors"]["url"], "https://github.com/sponsors/alexpmr")

    def test_specification_example_is_valid_and_all_disabled(self):
        config = self.ok(copy.deepcopy(SPEC_EXAMPLE))
        self.assertEqual(config["methods"], {name: {"enabled": False}
                                             for name in ("pix", "buy_me_a_coffee", "github_sponsors")})

    def test_global_switch_disables_every_method(self):
        config = self.ok(document(enabled=False))
        self.assertFalse(config["enabled"])
        self.assertFalse(any(method["enabled"] for method in config["methods"].values()))

    def test_unknown_missing_and_wrong_types(self):
        for mutate in (lambda d: d.update(extra=1), lambda d: d.pop("pix"), lambda d: d.update(schema_version=2),
                       lambda d: d.update(schema_version="1"), lambda d: d.update(enabled="yes"),
                       lambda d: d.pop("enabled"), lambda d: d.update(enabled=1),
                       lambda d: d.update(config_version=0), lambda d: d.update(config_version=True),
                       lambda d: d.update(config_version="3"), lambda d: d.update(config_version=2 ** 31),
                       lambda d: d.update(paypal={"enabled": False}),
                       lambda d: d.update(pix=[]),
                       lambda d: d["pix"].update(enabled="true"),
                       lambda d: d["pix"].update(html="<b>"),
                       lambda d: d["pix"].pop("currency"),
                       lambda d: d["github_sponsors"].update(enabled=1)):
            doc = document()
            mutate(doc)
            self.bad(doc)

    def test_dates(self):
        for field, value in (("issued_at", "2027-01-15"), ("issued_at", "2027-01-15T08:00:00+00:00"),
                             ("expires_at", "2027-13-01T00:00:00Z"), ("expires_at", 1800000000),
                             ("issued_at", "2027-01-15T08:00:00.000Z")):
            doc = document()
            doc[field] = value
            self.bad(doc)
        self.bad(document(issued=NOW, expires=NOW))                       # validade vazia
        self.bad(document(issued=NOW, expires=NOW + 400 * 86400))        # validade longa demais

    def test_disabled_methods_may_be_empty(self):
        doc = document(pix={"enabled": False, "key": "", "merchant_name": "", "merchant_city": "", "currency": "",
                            "suggested_amounts": []},
                       github_sponsors={"enabled": False, "url": ""})
        config = self.ok(doc)
        self.assertFalse(config["methods"]["pix"]["enabled"])
        self.assertFalse(config["methods"]["github_sponsors"]["enabled"])

    def test_enabled_pix_must_be_complete(self):
        for change in ({"key": ""}, {"key": "123"}, {"key": None}, {"merchant_name": ""},
                       {"merchant_name": "X" * 26}, {"merchant_name": "JOÃO"}, {"merchant_city": "C" * 16},
                       {"suggested_amounts": []}, {"suggested_amounts": list(range(1, 10))},
                       {"suggested_amounts": [10.5]}, {"suggested_amounts": ["10"]}, {"suggested_amounts": [0]},
                       {"suggested_amounts": [-10]}, {"suggested_amounts": [10, 10]},
                       {"suggested_amounts": [10001]}, {"suggested_amounts": [True]},
                       {"suggested_amounts": "10"}, {"currency": "USD"}, {"currency": "brl"}, {"currency": 986}):
            doc = document()
            doc["pix"].update(change)
            self.bad(doc, "pix")

    def test_enabled_links_must_be_allowed(self):
        self.bad(document(github_sponsors={"enabled": True, "url": "https://github.com/sponsors/outro"}), "url")
        self.bad(document(buy_me_a_coffee={"enabled": True, "url": "https://buymeacoffee.com.evil.example/x"}), "url")
        self.bad(document(buy_me_a_coffee={"enabled": True, "url": ""}), "url")
        # Só o endereço confirmado pelo mantenedor e embutido no app pode ser habilitado.
        self.assertEqual(trust.BUYMEACOFFEE_URL, "https://buymeacoffee.com/pt2vhf")
        config = self.ok(document(buy_me_a_coffee={"enabled": True, "url": "https://buymeacoffee.com/pt2vhf"}))
        self.assertEqual(config["methods"]["buy_me_a_coffee"], {"enabled": True, "url": "https://buymeacoffee.com/pt2vhf"})
        for other in ("https://buymeacoffee.com/exemplo", "https://www.buymeacoffee.com/pt2vhf",
                      "https://buymeacoffee.com/pt2vhf/", "https://buymeacoffee.com/PT2VHF",
                      "https://buymeacoffee.com/pt2vhf?ref=1", "http://buymeacoffee.com/pt2vhf"):
            self.bad(document(buy_me_a_coffee={"enabled": True, "url": other}), "url")
        # Sem endereço embutido, o meio não pode ser habilitado nem com o endereço certo.
        with mock.patch.object(trust, "BUYMEACOFFEE_URL", ""):
            self.bad(document(buy_me_a_coffee={"enabled": True, "url": "https://buymeacoffee.com/pt2vhf"}), "url")
        with mock.patch.object(trust, "BUYMEACOFFEE_URL", "https://buymeacoffee.com/exemplo"):
            config = self.ok(document(buy_me_a_coffee={"enabled": True, "url": "https://buymeacoffee.com/exemplo"}))
            self.assertEqual(config["methods"]["buy_me_a_coffee"]["url"], "https://buymeacoffee.com/exemplo")
            self.bad(document(buy_me_a_coffee={"enabled": True, "url": "https://buymeacoffee.com/outro"}), "url")

    def test_validity_window(self):
        config = self.ok(document(issued=NOW - 3600, expires=NOW + 3600))
        schema.check_validity(config, NOW)
        with self.assertRaises(SecurityError) as ctx:
            schema.check_validity(config, NOW + 3600)
        self.assertEqual(ctx.exception.code, "expired")
        future = self.ok(document(issued=NOW + trust.CLOCK_TOLERANCE_SECONDS + 60, expires=NOW + 86400 * 20))
        with self.assertRaises(SecurityError) as ctx:
            schema.check_validity(future, NOW)
        self.assertEqual(ctx.exception.code, "not_yet_valid")
        # Dentro da tolerância de relógio, uma emissão levemente no futuro é aceita.
        schema.check_validity(self.ok(document(issued=NOW + 60, expires=NOW + 86400)), NOW)


class Urls(unittest.TestCase):
    def test_exact_github_sponsors(self):
        self.assertEqual(urls.validate("github_sponsors", "https://github.com/sponsors/alexpmr"),
                         "https://github.com/sponsors/alexpmr")
        for url in ("https://github.com/sponsors/alexpmr/", "https://github.com/sponsors/alexpmr?x=1",
                    "https://github.com/sponsors/Alexpmr", "https://github.com/alexpmr",
                    "https://www.github.com/sponsors/alexpmr", "http://github.com/sponsors/alexpmr"):
            with self.assertRaises(ValueError, msg=url):
                urls.validate("github_sponsors", url)

    def bmc(self, url, pinned=None):
        """Valida como Buy Me a Coffee, com ``pinned`` (padrão: a própria URL) como endereço confirmado."""
        pinned = url if pinned is None else pinned
        with mock.patch.object(trust, "BUYMEACOFFEE_URL", pinned if isinstance(pinned, str) else "x"):
            return urls.validate("buy_me_a_coffee", url)

    def test_buymeacoffee_only_the_confirmed_address(self):
        for url in ("https://buymeacoffee.com/exemplo", "https://www.buymeacoffee.com/exemplo-1"):
            self.assertEqual(self.bmc(url), url)
            with self.assertRaises(ValueError):
                urls.validate("buy_me_a_coffee", url)              # não é o endereço confirmado: recusa
            with self.assertRaises(ValueError):
                self.bmc(url, pinned="https://buymeacoffee.com/outro")
        # Mesmo que o endereço "confirmado" fosse um destes, a forma não é aceita.
        for url in ("https://buymeacoffee.com/", "https://buymeacoffee.com", "https://buymeacoffee.com/a/b",
                    "https://buymeacoffee.com/exemplo?ref=1", "https://buymeacoffee.com/exemplo#x",
                    "https://github.com/exemplo", "https://www.pt2vhf.com/exemplo"):
            with self.assertRaises(ValueError, msg=url):
                self.bmc(url)

    def test_hostile_urls(self):
        hostile = [
            "http://buymeacoffee.com/exemplo", "HTTPS://buymeacoffee.com/exemplo",
            "https://user:pass@buymeacoffee.com/exemplo", "https://buymeacoffee.com@evil.example/exemplo",
            "https://buymeacoffee.com:8443/exemplo", "https://buymeacoffee.com:443/exemplo",
            "https://buymeacoffee.com.evil.example/exemplo", "https://evilbuymeacoffee.com/exemplo",
            "https://buymeacoffee.co/exemplo", "https://buymeacoffee.com./exemplo",
            "https://BUYMEACOFFEE.com/exemplo", "https://buymeacoffeе.com/exemplo",      # "е" cirílico
            "https://xn--buymeacoffe-9fh.com/exemplo", "https://127.0.0.1/exemplo", "https://[::1]/exemplo",
            "https://localhost/exemplo", "https://2130706433/exemplo",
            "javascript:alert(1)", "file:///C:/Windows/system.ini", "data:text/html,<script>1</script>",
            "//buymeacoffee.com/exemplo", "buymeacoffee.com/exemplo", "https:/buymeacoffee.com/exemplo",
            "https://buymeacoffee.com/../exemplo", "https://buymeacoffee.com/%2e%2e/exemplo",
            "https://buymeacoffee.com\\@evil.example/exemplo", "https://buymeacoffee.com/exem plo",
            "https://buymeacoffee.com/exemplo\n", " https://buymeacoffee.com/exemplo",
            "https://buymeacoffee.com/exemplo\u202e", "https://buymeacoffee.com/" + "a" * 300,
            "", None, 5, ["https://buymeacoffee.com/exemplo"],
        ]
        for url in hostile:
            with self.assertRaises(ValueError, msg=repr(url)):
                self.bmc(url)

    def test_site_and_unknown_kind(self):
        self.assertEqual(urls.validate("site", "https://www.pt2vhf.com"), "https://www.pt2vhf.com")
        with self.assertRaises(ValueError):
            urls.validate("site", "https://pt2vhf.com.evil.example")
        with self.assertRaises(ValueError):
            urls.validate("paypal", "https://www.pt2vhf.com")


class FakeServer:
    """Substitui a rede: devolve os bytes publicados ou falha como a rede falharia."""

    def __init__(self):
        self.files, self.error, self.calls = {}, None, []

    def publish(self, key, doc_or_raw, sign_with=None):
        raw = doc_or_raw if isinstance(doc_or_raw, bytes) else encode(doc_or_raw)
        self.files = {trust.CONFIG_URL: raw, trust.SIGNATURE_URL: (sign_with or key).sign(raw)}
        return raw

    def fetch(self, url, max_bytes):
        self.calls.append(url)
        if self.error:
            raise self.error
        if url not in self.files:
            raise TransportError("http", "404")
        return self.files[url]


class Service(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.dir = Path(self.tmp.name) / "support"
        self.key = TestKey()
        self.server = FakeServer()
        self.clock = [NOW]

    def service(self, **kwargs):
        options = dict(fetch=self.server.fetch, now=lambda: self.clock[0], spawn=lambda fn: fn(),
                       trusted=self.key.trusted, revoked=frozenset())
        options.update(kwargs)
        return SupportService(self.dir, **options)

    def test_valid_configuration_enables_methods(self):
        self.server.publish(self.key, document())
        status = self.service().status()
        self.assertTrue(status["success"] and status["available"])
        self.assertEqual(status["state"], "ok")
        self.assertTrue(status["methods"]["pix"]["enabled"])
        self.assertEqual(status["methods"]["pix"], {
            "enabled": True, "merchant_name": "TESTE NAO USAR", "merchant_city": "BRASILIA", "currency": "BRL",
            "amounts": ["10.00", "25.00", "50.00", "100.00"], "min_amount": "1.00", "max_amount": "10000.00"})
        self.assertEqual(status["methods"]["github_sponsors"], {"enabled": True, "url": "https://github.com/sponsors/alexpmr"})
        self.assertEqual(status["methods"]["buy_me_a_coffee"], {"enabled": False})
        self.assertEqual(status["site"], "https://www.pt2vhf.com")

    def test_without_trusted_keys_nothing_is_fetched(self):
        # Sem nenhuma chave confiável, nada é buscado e nada é habilitado.
        self.server.publish(self.key, document())
        status = self.service(trusted={}).status()
        self.assertFalse(status["available"])
        self.assertEqual(status["reason"], "unconfigured")
        self.assertEqual(self.server.calls, [])
        self.assertFalse(any(m["enabled"] for m in status["methods"].values()))

    def test_embedded_production_key_refuses_other_signers(self):
        # Com a chave de produção embutida o app consulta o site, mas configuração assinada por
        # qualquer outra chave (aqui, a descartável dos testes) é bloqueada.
        self.assertNotIn(self.key.key_id, trust.TRUSTED_KEYS)
        self.server.publish(self.key, document())
        status = SupportService(self.dir, fetch=self.server.fetch, now=lambda: NOW, spawn=lambda fn: fn()).status()
        self.assertIn(trust.CONFIG_URL, self.server.calls)
        self.assertFalse(status["available"])
        self.assertEqual(status["reason"], "blocked")
        self.assertFalse(any(m["enabled"] for m in status["methods"].values()))

    def test_unsigned_or_missing_signature_never_enables(self):
        raw = self.server.publish(self.key, document())
        del self.server.files[trust.SIGNATURE_URL]
        status = self.service().status()
        self.assertFalse(status["available"])
        self.assertEqual(status["reason"], "offline")
        self.server.files[trust.SIGNATURE_URL] = b"{}"
        self.clock[0] += 4000
        status = self.service().status()
        self.assertFalse(status["available"])
        self.assertEqual(status["reason"], "blocked")
        self.assertFalse(any(m["enabled"] for m in status["methods"].values()))
        self.assertIn(raw, self.server.files.values())

    def test_tampered_content_blocks_and_drops_cache(self):
        self.server.publish(self.key, document())
        service = self.service()
        self.assertTrue(service.status()["available"])
        # Atacante troca a chave Pix no servidor sem conseguir assinar.
        evil = document(version=2)
        evil["pix"]["key"] = "golpe@example.invalid"
        self.server.files[trust.CONFIG_URL] = encode(evil)
        self.clock[0] += trust.REFRESH_AFTER_SECONDS + 1
        status = service.status()
        self.assertFalse(status["available"])
        self.assertEqual(status["reason"], "blocked")
        with self.assertRaises(ValueError):
            service.pix("10.00")
        # Nova instância (app reiniciado): o cache antigo não volta a valer.
        self.clock[0] += 10
        restarted = self.service(fetch=FakeServer().fetch)
        self.assertFalse(restarted.status()["available"])
        # Só uma nova validação bem-sucedida reabilita.
        self.server.publish(self.key, document(version=2))
        self.clock[0] += 7200
        self.assertTrue(self.service().status()["available"])

    def test_untrusted_and_revoked_keys(self):
        self.server.publish(self.key, document(), sign_with=TestKey())
        self.assertEqual(self.service().status()["reason"], "blocked")
        self.server.publish(self.key, document())
        self.clock[0] += 7200
        self.assertEqual(self.service(revoked=frozenset({self.key.key_id})).status()["reason"], "blocked")

    def test_rollback_is_rejected(self):
        self.server.publish(self.key, document(version=5))
        self.assertTrue(self.service().status()["available"])
        self.server.publish(self.key, document(version=4))        # assinatura válida, versão antiga
        self.clock[0] += trust.REFRESH_AFTER_SECONDS + 1
        status = self.service().status()
        self.assertFalse(status["available"])
        self.assertEqual(status["reason"], "blocked")
        self.server.publish(self.key, document(version=6))
        self.clock[0] += 7200
        self.assertTrue(self.service().status()["available"])

    def test_same_version_with_other_content_is_rejected(self):
        self.server.publish(self.key, document(version=5))
        self.assertTrue(self.service().status()["available"])
        other = document(version=5)
        other["pix"]["merchant_city"] = "GOIANIA"
        self.server.publish(self.key, other)
        self.clock[0] += trust.REFRESH_AFTER_SECONDS + 1
        self.assertEqual(self.service().status()["reason"], "blocked")

    def test_same_version_same_content_is_fine(self):
        self.server.publish(self.key, document(version=5))
        self.assertTrue(self.service().status()["available"])
        self.clock[0] += trust.REFRESH_AFTER_SECONDS + 1
        self.assertTrue(self.service().status()["available"])

    def test_expired_and_future_configurations(self):
        self.server.publish(self.key, document(issued=NOW - 86400 * 10, expires=NOW - 60))
        self.assertEqual(self.service().status()["reason"], "blocked")
        self.server.publish(self.key, document(version=2, issued=NOW + 86400, expires=NOW + 86400 * 30))
        self.clock[0] += 7200
        self.assertEqual(self.service().status()["reason"], "blocked")

    def test_network_failure_uses_valid_cache_for_24h(self):
        self.server.publish(self.key, document())
        self.assertTrue(self.service().status()["available"])
        self.server.error = TransportError("timeout")
        self.clock[0] += 23 * 3600
        status = self.service().status()
        self.assertTrue(status["available"], status)
        self.assertEqual(status["state"], "ok")
        self.clock[0] += 2 * 3600                              # 25 h: o cache venceu
        status = self.service().status()
        self.assertFalse(status["available"])
        self.assertEqual(status["reason"], "offline")

    def test_network_failure_without_cache(self):
        self.server.error = TransportError("dns")
        status = self.service().status()
        self.assertFalse(status["available"])
        self.assertEqual(status["reason"], "offline")
        self.assertEqual(status["message"], "Contribuições temporariamente indisponíveis. "
                                            "As demais funcionalidades permanecem operacionais.")

    def test_cache_is_revalidated_on_load(self):
        self.server.publish(self.key, document())
        self.assertTrue(self.service().status()["available"])
        offline = FakeServer()
        offline.error = TransportError("timeout")
        # Cache adulterado em disco: assinatura não confere, não é usado.
        cached = self.dir / "support.json"
        cached.write_bytes(cached.read_bytes().replace(b"TESTE NAO USAR", b"GOLPISTA LTDA "))
        self.clock[0] += 60
        self.assertFalse(self.service(fetch=offline.fetch).status()["available"])

    def test_cache_not_trusted_after_key_revocation(self):
        self.server.publish(self.key, document())
        self.assertTrue(self.service().status()["available"])
        offline = FakeServer()
        offline.error = TransportError("timeout")
        self.clock[0] += 60
        status = self.service(fetch=offline.fetch, revoked=frozenset({self.key.key_id})).status()
        self.assertFalse(status["available"])

    def test_clock_moved_backwards_invalidates_cache(self):
        self.server.publish(self.key, document())
        self.assertTrue(self.service().status()["available"])
        offline = FakeServer()
        offline.error = TransportError("timeout")
        self.clock[0] -= 3 * 86400
        self.assertFalse(self.service(fetch=offline.fetch).status()["available"])

    def test_corrupted_state_file_is_fail_secure(self):
        self.server.publish(self.key, document())
        self.assertTrue(self.service().status()["available"])
        (self.dir / "state.json").write_bytes(b"\x00garbage")
        offline = FakeServer()
        offline.error = TransportError("timeout")
        self.clock[0] += 60
        self.assertFalse(self.service(fetch=offline.fetch).status()["available"])

    def test_backoff_limits_requests(self):
        self.server.error = TransportError("timeout")
        service = self.service()
        service.status()
        first = len(self.server.calls)
        self.assertEqual(first, 1)                                  # falhou já no primeiro arquivo
        for _ in range(20):
            service.status()
        self.assertEqual(len(self.server.calls), first)             # dentro do recuo: nada novo
        self.clock[0] += trust.BACKOFF_BASE_SECONDS + 1
        service.status()
        self.assertEqual(len(self.server.calls), first + 1)
        self.clock[0] += trust.BACKOFF_BASE_SECONDS + 1             # 2ª falha: recuo dobrou
        service.status()
        self.assertEqual(len(self.server.calls), first + 1)
        self.assertLessEqual(SupportService.backoff(50), trust.BACKOFF_MAX_SECONDS)

    def test_valid_cache_avoids_network_within_refresh_interval(self):
        self.server.publish(self.key, document())
        service = self.service()
        service.status()
        calls = len(self.server.calls)
        self.clock[0] += 600
        service.status()
        self.service().status()
        self.assertEqual(len(self.server.calls), calls)

    def test_unexpected_exception_never_escapes(self):
        def broken(url, max_bytes):
            raise RuntimeError("boom")
        status = self.service(fetch=broken).status()
        self.assertTrue(status["success"])
        self.assertFalse(status["available"])

    def test_loading_state_while_fetch_is_running(self):
        pending = []
        self.server.publish(self.key, document())
        service = self.service(spawn=pending.append)
        status = service.status()
        self.assertEqual(status["state"], "loading")
        self.assertFalse(status["available"])
        service.status()
        self.assertEqual(len(pending), 1)                           # uma busca por vez
        pending[0]()
        self.assertEqual(service.status()["state"], "ok")

    def test_pix_payload_from_validated_configuration(self):
        self.server.publish(self.key, document())
        service = self.service()
        service.status()
        out = service.pix("25,00")
        self.assertEqual(out["amount"], "25.00")
        self.assertIn("540525.00", out["payload"])
        self.assertIn(TEST_PIX_KEY, out["payload"])
        self.assertEqual(out["merchant_name"], "TESTE NAO USAR")
        self.assertTrue(out["qr"] and all(len(row) == len(out["qr"]) for row in out["qr"]))
        self.assertEqual(service.pix("33,33")["amount"], "33.33")          # outro valor
        for bad in ("0", "0.99", "10000.01", "abc", "1e3", "-5", "10.001", "", 10.0, 10, "  ", ["10"]):
            with self.assertRaises(ValueError, msg=repr(bad)):
                service.pix(bad)

    def test_pix_with_open_amount(self):
        self.server.publish(self.key, document())
        service = self.service()
        service.status()
        out = service.pix(None)
        self.assertIsNone(out["amount"])
        self.assertIn("53039865802BR", out["payload"])                      # sem o campo 54 (valor)
        self.assertTrue(out["qr"])

    def test_link_addresses_are_revalidated_when_opened(self):
        self.server.publish(self.key, document())
        service = self.service()
        self.assertEqual(service.url("github_sponsors"), "https://github.com/sponsors/alexpmr")
        for method in ("buy_me_a_coffee", "pix", "site", "", None, "__class__"):
            with self.assertRaises(ValueError, msg=repr(method)):
                service.url(method)
        with mock.patch.object(trust, "GITHUB_SPONSORS_URL", "https://github.com/sponsors/outro"):
            with self.assertRaises(ValueError):
                service.url("github_sponsors")

    def test_buy_me_a_coffee_enabled_by_signed_configuration(self):
        confirmed = "https://buymeacoffee.com/pt2vhf"
        self.server.publish(self.key, document(buy_me_a_coffee={"enabled": True, "url": confirmed}))
        service = self.service()
        self.assertEqual(service.status()["methods"]["buy_me_a_coffee"], {"enabled": True, "url": confirmed})
        self.assertEqual(service.url("buy_me_a_coffee"), confirmed)
        # Uma configuração assinada apontando para outra página do serviço desabilita tudo.
        self.server.publish(self.key, document(config_version=2, buy_me_a_coffee={
            "enabled": True, "url": "https://buymeacoffee.com/outra-pessoa"}))
        self.clock[0] += trust.REFRESH_AFTER_SECONDS
        status = service.status()
        self.assertEqual((status["available"], status["reason"]), (False, "blocked"))
        with self.assertRaises(ValueError):
            service.url("buy_me_a_coffee")

    def test_global_switch_off(self):
        self.server.publish(self.key, document(enabled=False))
        service = self.service()
        status = service.status()
        self.assertFalse(status["available"])
        self.assertEqual((status["state"], status["reason"]), ("unavailable", "disabled"))
        self.assertFalse(any(m["enabled"] for m in status["methods"].values()))
        with self.assertRaises(ValueError):
            service.pix("10.00")
        with self.assertRaises(ValueError):
            service.url("github_sponsors")

    def test_pix_disabled_in_configuration(self):
        doc = document()
        doc["pix"]["enabled"] = False
        self.server.publish(self.key, doc)
        service = self.service()
        self.assertFalse(service.status()["methods"]["pix"]["enabled"])
        with self.assertRaises(ValueError):
            service.pix("10.00")

    def test_logs_carry_no_sensitive_data(self):
        self.server.publish(self.key, document())
        service = self.service()
        with self.assertLogs("pt2vhf_aprs.support", level="DEBUG") as logs:
            service.status()
            service.pix("77.31")
            self.server.files[trust.CONFIG_URL] += b" "
            self.clock[0] += trust.REFRESH_AFTER_SECONDS + 1
            service.status()
        text = "\n".join(logs.output)
        for secret in (TEST_PIX_KEY, "77.31", "br.gov.bcb.pix", "TESTE NAO USAR"):
            self.assertNotIn(secret, text)

    def test_files_on_disk(self):
        raw = self.server.publish(self.key, document(version=9))
        self.service().status()
        self.assertEqual((self.dir / "support.json").read_bytes(), raw)
        state = json.loads((self.dir / "state.json").read_text())
        self.assertEqual(state["max_version"], 9)
        self.assertEqual(state["max_sha256"], hashlib.sha256(raw).hexdigest())
        self.assertEqual(sorted(p.name for p in self.dir.iterdir()), ["state.json", "support.json", "support.json.sig"])


class Client(unittest.TestCase):
    class Response:
        def __init__(self, body=b"{}", status=200, url=trust.CONFIG_URL, headers=None):
            self.body, self.status, self.url, self.headers = body, status, url, headers or {}

        def read(self, n=-1):
            return self.body if n < 0 else self.body[:n]

        def geturl(self):
            return self.url

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

    def opener(self, response=None, error=None):
        seen = {}

        def open_(request, timeout=None):
            seen["request"], seen["timeout"] = request, timeout
            if error:
                raise error
            return response
        return open_, seen

    def test_returns_body_and_sends_no_identifiers(self):
        open_, seen = self.opener(self.Response(b'{"a":1}'))
        self.assertEqual(client.fetch(trust.CONFIG_URL, 100, open_=open_), b'{"a":1}')
        self.assertLessEqual(seen["timeout"], 15)
        headers = {k.lower(): v for k, v in seen["request"].header_items()}
        self.assertEqual(set(headers), {"user-agent", "accept"})
        self.assertTrue(headers["user-agent"].startswith("PT2VHF-APRS-Client/"))
        self.assertIsNone(seen["request"].data)

    def test_only_official_https_endpoints(self):
        open_, _ = self.opener(self.Response())
        for url in ("http://www.pt2vhf.com/api/support.json", "https://evil.example/api/support.json",
                    "https://www.pt2vhf.com/api/other.json", "file:///etc/passwd"):
            with self.assertRaises(TransportError, msg=url):
                client.fetch(url, 100, open_=open_)

    def test_size_limit(self):
        open_, _ = self.opener(self.Response(b"x" * 101))
        with self.assertRaises(TransportError) as ctx:
            client.fetch(trust.CONFIG_URL, 100, open_=open_)
        self.assertEqual(ctx.exception.code, "too_large")
        open_, _ = self.opener(self.Response(b"x", headers={"Content-Length": "999999"}))
        with self.assertRaises(TransportError):
            client.fetch(trust.CONFIG_URL, 100, open_=open_)

    def test_redirects_and_status(self):
        open_, _ = self.opener(self.Response(url="https://evil.example/support.json"))
        with self.assertRaises(TransportError) as ctx:
            client.fetch(trust.CONFIG_URL, 100, open_=open_)
        self.assertEqual(ctx.exception.code, "redirect")
        open_, _ = self.opener(self.Response(status=206))
        with self.assertRaises(TransportError):
            client.fetch(trust.CONFIG_URL, 100, open_=open_)
        handler = client.NoRedirect()
        with self.assertRaises(TransportError):
            handler.redirect_request(None, None, 302, "Found", {}, "https://evil.example/")

    def test_network_errors_become_transport_errors(self):
        import socket
        import ssl
        import urllib.error
        for error in (urllib.error.URLError("dns"), socket.timeout("timed out"), ssl.SSLError("CERTIFICATE_VERIFY_FAILED"),
                      urllib.error.HTTPError(trust.CONFIG_URL, 503, "x", {}, None), ConnectionResetError(), OSError("x")):
            open_, _ = self.opener(error=error)
            with self.assertRaises(TransportError, msg=repr(error)):
                client.fetch(trust.CONFIG_URL, 100, open_=open_)

    def test_tls_context_verifies_and_requires_tls12(self):
        import ssl
        context = client.tls_context()
        self.assertEqual(context.verify_mode, ssl.CERT_REQUIRED)
        self.assertTrue(context.check_hostname)
        self.assertGreaterEqual(context.minimum_version, ssl.TLSVersion.TLSv1_2)


    # --- APRS Client: o contexto do apoio reaproveita o do app sem alterar o compartilhado ---------

    def test_tls_context_is_built_from_the_app_trust_store_without_touching_it(self):
        import ssl
        from pt2vhf_aprs import tls
        shared = tls.ssl_context()
        before = shared.minimum_version
        context = client.tls_context()
        self.assertIsNot(context, shared)
        self.assertEqual(shared.minimum_version, before)
        self.assertEqual(context.verify_mode, ssl.CERT_REQUIRED)
        self.assertTrue(context.check_hostname)
        self.assertGreaterEqual(context.minimum_version, ssl.TLSVersion.TLSv1_2)

    def test_opener_has_no_cookie_jar_and_refuses_redirects(self):
        import urllib.request
        opener = client.build_opener()
        kinds = [type(h) for h in opener.handlers]
        self.assertNotIn(urllib.request.HTTPCookieProcessor, kinds)
        self.assertIn(client.NoRedirect, kinds)
        self.assertNotIn(urllib.request.HTTPRedirectHandler, kinds)
        https = [h for h in opener.handlers if isinstance(h, urllib.request.HTTPSHandler)]
        self.assertEqual(len(https), 1)
        self.assertIs(https[0]._context, client.tls_context())


if __name__ == "__main__":
    unittest.main()
