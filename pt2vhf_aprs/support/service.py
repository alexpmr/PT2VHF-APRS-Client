"""Orquestra o PT2VHF Support: busca, valida, guarda e expõe a configuração de apoio.

Regras:

* nada é buscado até alguém abrir a tela de apoio (``status``); a busca roda em segundo plano
  e nenhuma falha daqui interrompe o restante do aplicativo;
* só vale configuração com assinatura Ed25519 de uma chave embutida, não revogada, dentro da
  validade e com versão que não retrocede. Não existe caminho sem assinatura;
* falha de rede: usa o cache, se ele ainda passa em todas as validações e tem até 24 h;
* falha de segurança: desabilita as contribuições e descarta o cache, até uma nova validação
  bem-sucedida;
* os logs levam só códigos de motivo: nunca chaves, payloads Pix, valores ou dados pessoais.
"""
from __future__ import annotations

import hashlib
import logging
import threading
import time

from . import client, crypto, pix, schema, trust, urls
from .errors import SecurityError, TransportError
from .store import Store

LOG = logging.getLogger("pt2vhf_aprs.support")
MESSAGE_UNAVAILABLE = ("Contribuições temporariamente indisponíveis. "
                       "As demais funcionalidades permanecem operacionais.")


def _thread(function) -> None:
    threading.Thread(target=function, name="pt2vhf-support", daemon=True).start()


class SupportService:
    def __init__(self, directory, *, fetch=None, now=time.time, spawn=None, trusted=None, revoked=None):
        self._store = Store(directory)
        self._fetch = fetch or client.fetch
        self._now = now
        self._spawn = spawn or _thread
        self._trusted = trust.TRUSTED_KEYS if trusted is None else trusted
        self._revoked = trust.REVOKED_KEY_IDS if revoked is None else revoked
        self._lock = threading.Lock()
        self._state = None          # carregado do disco no primeiro uso
        self._config = None         # configuração validada em uso, ou None
        self._fetched_at = 0
        self._reason = "offline"
        self._refreshing = False

    @staticmethod
    def backoff(failures: int) -> int:
        """Espera mínima antes de tentar de novo: dobra a cada falha, com teto."""
        if failures <= 0:
            return 0
        return min(trust.BACKOFF_BASE_SECONDS * 2 ** min(failures - 1, 20), trust.BACKOFF_MAX_SECONDS)

    # --- consulta -----------------------------------------------------------------------------

    def status(self) -> dict:
        """Situação atual para a interface. Não bloqueia; dispara a busca se for a hora."""
        if not self._trusted:
            return self._snapshot(None, "unconfigured", False)
        start = False
        with self._lock:
            now = self._now()
            if self._state is None:
                self._state = self._store.load_state()
                self._reason = "blocked" if self._state["blocked"] else "offline"
                self._load_cache(now)
            self._expire(now)
            if not self._refreshing and self._due(now):
                self._refreshing = start = True
        if start:
            self._spawn(self._refresh_guarded)
        with self._lock:
            self._expire(self._now())
            return self._snapshot(self._config, self._reason, self._refreshing)

    def url(self, method: str) -> str:
        """Endereço validado de um meio de contribuição por link, conferido de novo na hora de abrir."""
        config = self._current()
        entry = config["methods"].get(method) if config and method in ("buy_me_a_coffee", "github_sponsors") else None
        if not entry or not entry["enabled"]:
            raise ValueError(MESSAGE_UNAVAILABLE)
        return urls.validate(method, entry["url"])

    def pix(self, amount=None) -> dict:
        """Pix Copia e Cola e matriz do QR, a partir da configuração validada.

        ``amount``: texto digitado ou valor sugerido; None gera um código de valor livre, em que
        quem paga informa o valor no aplicativo do banco.
        """
        config = self._current()
        method = config["methods"]["pix"] if config else None
        if not method or not method["enabled"]:
            raise ValueError(MESSAGE_UNAVAILABLE)
        value = None if amount is None else pix.parse_amount(amount)
        payload = pix.build_payload(method["key"], method["merchant_name"], method["merchant_city"], value)
        return {"success": True, "amount": None if value is None else pix.format_amount(value), "payload": payload,
                "qr": pix.qr_rows(payload), "merchant_name": method["merchant_name"],
                "merchant_city": method["merchant_city"]}

    def _current(self):
        """Configuração em uso agora (ou None), carregando o cache se ainda não foi lido."""
        if self._state is None:
            self.status()
        with self._lock:
            self._expire(self._now())
            return self._config

    def _snapshot(self, config, reason: str, refreshing: bool) -> dict:
        methods = {name: {"enabled": False} for name in ("pix", "buy_me_a_coffee", "github_sponsors")}
        if config:
            for name, method in config["methods"].items():
                if not method["enabled"]:
                    continue
                if name == "pix":
                    methods[name] = {"enabled": True, "merchant_name": method["merchant_name"],
                                     "merchant_city": method["merchant_city"],
                                     "currency": pix.CURRENCY,
                                     "amounts": [pix.format_amount(a) for a in method["amounts"]],
                                     "min_amount": pix.format_amount(pix.CUSTOM_MIN),
                                     "max_amount": pix.format_amount(pix.CUSTOM_MAX)}
                else:
                    methods[name] = {"enabled": True, "url": method["url"]}
            state, reason = "ok", "ok"
            if not any(method["enabled"] for method in methods.values()):
                state, reason = "unavailable", "disabled"   # configuração válida, mas sem meio habilitado
        elif refreshing:
            state, reason = "loading", "loading"
        else:
            state = "unavailable"
        out = {"success": True, "available": state == "ok", "state": state, "reason": reason,
               "methods": methods, "site": trust.SITE_URL}
        if state == "unavailable":
            out["message"] = MESSAGE_UNAVAILABLE
        return out

    # --- estado em memória (sempre com self._lock) ---------------------------------------------

    def _validate(self, config_raw: bytes, signature_raw: bytes, now: float):
        """Assinatura primeiro; só então o JSON é interpretado. Devolve (configuração, sha256)."""
        signer = crypto.verify(config_raw, signature_raw, self._trusted, self._revoked)
        config = schema.validate_config(schema.parse_strict(config_raw, trust.MAX_CONFIG_BYTES))
        config["key_id"] = signer   # identificador público da chave que assinou, para o log
        schema.check_validity(config, now)
        digest = hashlib.sha256(bytes(config_raw)).hexdigest()
        if config["config_version"] < self._state["max_version"]:
            raise SecurityError("rollback")
        if config["config_version"] == self._state["max_version"] and digest != self._state["max_sha256"]:
            raise SecurityError("version_reused")
        return config, digest

    def _load_cache(self, now: float) -> None:
        state = self._state
        cached = self._store.load_cache()
        if state["blocked"] or not cached:
            return
        try:
            age = now - state["fetched_at"]
            if not -trust.CLOCK_TOLERANCE_SECONDS <= age <= trust.CACHE_MAX_AGE_SECONDS:
                raise SecurityError("cache_age")
            config, digest = self._validate(cached[0], cached[1], now)
            if config["config_version"] != state["max_version"]:
                raise SecurityError("cache_version")
        except SecurityError as exc:
            LOG.info("PT2VHF Support: cache local ignorado (%s)", exc.code)
            self._store.clear_cache()
            return
        self._config, self._fetched_at, self._reason = config, state["fetched_at"], "ok"

    def _expire(self, now: float) -> None:
        if self._config is None:
            return
        age = now - self._fetched_at
        try:
            if not -trust.CLOCK_TOLERANCE_SECONDS <= age <= trust.CACHE_MAX_AGE_SECONDS:
                raise SecurityError("cache_age")
            schema.check_validity(self._config, now)
        except SecurityError as exc:
            self._config, self._reason = None, "expired" if exc.code == "expired" else "offline"

    def _due(self, now: float) -> bool:
        state = self._state
        if state["failures"]:
            elapsed = now - state["last_attempt"]
            if 0 <= elapsed < self.backoff(state["failures"]):
                return False
        if self._config is None:
            return True
        return now - self._fetched_at >= trust.REFRESH_AFTER_SECONDS

    def _note_failure(self, now: float) -> None:
        self._state["failures"] = min(self._state["failures"] + 1, 64)
        self._state["last_attempt"] = now
        self._save_state()

    def _save_state(self) -> None:
        try:
            self._store.save_state(self._state)
        except OSError as exc:
            LOG.info("PT2VHF Support: estado não gravado (%s)", type(exc).__name__)

    def _block(self, now: float, code: str) -> None:
        self._config, self._reason = None, "blocked"
        self._state.update(blocked=True, blocked_code=code)
        self._note_failure(now)
        self._store.clear_cache()

    # --- busca --------------------------------------------------------------------------------

    def _refresh_guarded(self) -> None:
        try:
            self.refresh()
        except Exception as exc:  # falha segura: erro inesperado desabilita, nunca derruba o app
            LOG.warning("PT2VHF Support: falha inesperada (%s); contribuições desabilitadas",
                        type(exc).__name__)
            with self._lock:
                self._block(self._now(), "internal")
        finally:
            with self._lock:
                self._refreshing = False

    def refresh(self) -> None:
        """Busca e valida a configuração publicada (síncrono; ``status`` chama em segundo plano)."""
        with self._lock:
            if self._state is None:
                self._state = self._store.load_state()
        now = self._now()
        try:
            config_raw = self._fetch(trust.CONFIG_URL, trust.MAX_CONFIG_BYTES)
            signature_raw = self._fetch(trust.SIGNATURE_URL, trust.MAX_SIGNATURE_BYTES)
        except Exception as exc:
            code = exc.code if isinstance(exc, TransportError) else type(exc).__name__
            with self._lock:
                self._note_failure(now)
                if self._config is None:
                    self._reason = "blocked" if self._state["blocked"] else "offline"
            LOG.info("PT2VHF Support: configuração não obtida (%s)", code)
            return
        with self._lock:
            try:
                config, digest = self._validate(config_raw, signature_raw, now)
            except SecurityError as exc:
                self._block(now, exc.code)
                LOG.warning("PT2VHF Support: configuração recusada (%s); contribuições desabilitadas "
                            "até uma nova validação", exc.code)
                return
            self._state.update(max_version=config["config_version"], max_sha256=digest, fetched_at=now,
                               blocked=False, blocked_code="", failures=0, last_attempt=now)
            try:
                self._store.save_cache(config_raw, signature_raw)
            except OSError as exc:
                LOG.info("PT2VHF Support: cache não gravado (%s)", type(exc).__name__)
            self._save_state()
            self._config, self._fetched_at, self._reason = config, now, "ok"
            LOG.info("PT2VHF Support: configuração versão %d validada (chave %s)",
                     config["config_version"], config["key_id"])
