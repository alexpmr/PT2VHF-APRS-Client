"""Cache local da configuração assinada e estado contra retrocesso de versão.

Arquivos, na pasta ``support`` do perfil do app:

* ``support.json`` e ``support.json.sig``: os bytes baixados, sem alteração. Só entram aqui
  depois de validados, e são validados de novo (assinatura incluída) toda vez que são lidos;
* ``state.json``: maior versão já aceita com o SHA-256 dela, quando foi obtida, bloqueio por
  falha de segurança e contagem de falhas para o recuo entre tentativas.

Toda gravação é atômica: escreve num arquivo temporário da mesma pasta e troca de uma vez.
Um ``state.json`` ilegível vale como estado zerado, e com isso o cache deixa de ser aceito.
"""
from __future__ import annotations

import json
import os
import tempfile
from pathlib import Path

CONFIG_FILE = "support.json"
SIGNATURE_FILE = "support.json.sig"
STATE_FILE = "state.json"
_MAX_FILE = 64 * 1024


def default_state() -> dict:
    return {"max_version": 0, "max_sha256": "", "fetched_at": 0, "blocked": False, "blocked_code": "",
            "failures": 0, "last_attempt": 0}


def atomic_write(path: Path, data: bytes) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    handle, temporary = tempfile.mkstemp(dir=str(path.parent), prefix=".tmp-", suffix=".part")
    try:
        with os.fdopen(handle, "wb") as stream:
            stream.write(data)
            stream.flush()
            try:
                os.fsync(stream.fileno())
            except OSError:
                pass
        os.replace(temporary, path)
    except BaseException:
        try:
            os.unlink(temporary)
        except OSError:
            pass
        raise


class Store:
    def __init__(self, directory):
        self.directory = Path(directory)

    def _read(self, name: str):
        try:
            path = self.directory / name
            if path.stat().st_size > _MAX_FILE:
                return None
            return path.read_bytes()
        except OSError:
            return None

    def load_state(self) -> dict:
        state = default_state()
        raw = self._read(STATE_FILE)
        if raw is None:
            return state
        try:
            saved = json.loads(raw.decode("utf-8"))
            if not isinstance(saved, dict):
                raise ValueError
            for key, default in state.items():
                value = saved[key]
                allowed = (int, float) if key in ("fetched_at", "last_attempt") else (type(default),)
                if type(value) not in allowed:
                    raise ValueError
                state[key] = value
            if state["max_version"] < 0 or state["failures"] < 0:
                raise ValueError
        except (ValueError, KeyError, UnicodeDecodeError):
            return default_state()
        return state

    def save_state(self, state: dict) -> None:
        atomic_write(self.directory / STATE_FILE, json.dumps(state, indent=1).encode("utf-8"))

    def load_cache(self):
        config, signature = self._read(CONFIG_FILE), self._read(SIGNATURE_FILE)
        if config is None or signature is None:
            return None
        return config, signature

    def save_cache(self, config_raw: bytes, signature_raw: bytes) -> None:
        atomic_write(self.directory / CONFIG_FILE, bytes(config_raw))
        atomic_write(self.directory / SIGNATURE_FILE, bytes(signature_raw))

    def clear_cache(self) -> None:
        for name in (CONFIG_FILE, SIGNATURE_FILE):
            try:
                (self.directory / name).unlink()
            except OSError:
                pass
