"""Modem embutido (v2.1): o Dire Wolf vai dentro do app do macOS e o APRS Client o controla.

O usuário escolhe só a placa de som (entrada e saída) e o PTT. Este módulo:
- acha o binário (dentro do .app; ou PT2VHF_DIREWOLF; ou um direwolf instalado no PATH);
- lista as placas de som do jeito que o Dire Wolf (PortAudio) as enxerga;
- gera o direwolf.conf, liga o processo e o desliga junto com o TNC;
- guarda as últimas linhas do log para a tela e para o diagnóstico.

O app conversa com ele por KISS TCP em 127.0.0.1 (a cópia embutida só escuta em localhost).
O Dire Wolf é GPLv2 e roda como programa separado; ver docs/DIREWOLF_EMBUTIDO.md.
"""
from __future__ import annotations

import collections
import os
import re
import shutil
import socket
import subprocess
import sys
import tempfile
import threading
import time
from pathlib import Path
from typing import Any

from . import database as db

DIREWOLF_ENV = "PT2VHF_DIREWOLF"
PTT_MODES = ("vox", "serial_rts", "serial_dtr", "cm108")
# Canal do áudio estéreo (rádios de dupla recepção põem um receptor em cada lado, como no WSJT-X/JTDX).
# left: mono/esquerdo (ACHANNELS 1, serve também para placa só mono); right: só o direito;
# both / both_tx_right: recebe nos dois e transmite no esquerdo / no direito.
AUDIO_CHANNELS = ("left", "right", "both", "both_tx_right")
LIST_DEVICES_MARKER = "pt2vhf-list-devices"
LOG_LINES = 300


def find_direwolf() -> Path | None:
    """Caminho do Dire Wolf: variável de ambiente, cópia embutida no app ou PATH."""
    override = os.environ.get(DIREWOLF_ENV, "").strip()
    if override:
        path = Path(override)
        return path if path.is_file() else None
    exe_name = "direwolf.exe" if os.name == "nt" else "direwolf"
    roots: list[Path] = []
    bundle = getattr(sys, "_MEIPASS", None)
    if bundle:
        roots.append(Path(bundle))
    exe_dir = Path(sys.executable).resolve().parent
    roots += [exe_dir, exe_dir.parent / "Frameworks", exe_dir.parent / "Resources"]
    for root in roots:
        candidate = root / "direwolf" / exe_name
        if candidate.is_file():
            return candidate
    found = shutil.which("direwolf")
    if found:
        return Path(found)
    # v2.0.13: no Windows o Dire Wolf oficial vem em .zip e costuma ficar em C:\direwolf ou em Arquivos de Programas.
    if os.name == "nt":
        for base in (os.environ.get("SystemDrive", "C:") + "\\", os.environ.get("ProgramFiles", ""),
                     os.environ.get("ProgramFiles(x86)", ""), os.environ.get("LOCALAPPDATA", "")):
            if not base:
                continue
            candidate = Path(base) / "direwolf" / exe_name
            if candidate.is_file():
                return candidate
    return None


def is_embedded(path: Path | None = None) -> bool:
    """True quando o Dire Wolf usado é a cópia que veio dentro do app."""
    path = path or find_direwolf()
    bundle = getattr(sys, "_MEIPASS", None)
    return bool(path and bundle and str(path).startswith(str(bundle)))


def _quote(value: str) -> str:
    return '"' + str(value).replace('"', "") + '"'


def _mycall(callsign: str) -> str:
    call = str(callsign or "").strip().upper()
    return call if re.fullmatch(r"[A-Z0-9]{1,6}(-\d{1,2})?", call) else "N0CALL"


def validate_modem_config(cfg: dict[str, Any]) -> None:
    """Erros de preenchimento, em português, antes de tentar ligar o modem."""
    if not str(cfg.get("modem_audio_in") or "").strip():
        raise ValueError("Escolha a placa de som de entrada (áudio que vem do rádio).")
    if str(cfg.get("modem_ptt") or "vox") not in PTT_MODES:
        raise ValueError("PTT inválido: use VOX, RTS/DTR de uma porta serial ou CM108.")
    if str(cfg.get("modem_channel") or "left") not in AUDIO_CHANNELS:
        raise ValueError("Canal de áudio inválido: use esquerdo, direito ou ambos.")
    try:
        kiss_port = int(cfg.get("modem_kiss_port") or 8101)
    except (TypeError, ValueError):
        kiss_port = 0
    if not 1024 <= kiss_port <= 49151:
        # O Dire Wolf troca uma porta fora dessa faixa por 8001 sem avisar, e o app ficaria esperando na porta errada.
        raise ValueError("Porta KISS do modem inválida: use de 1024 a 49151 (padrão 8101).")
    if str(cfg.get("modem_ptt")).startswith("serial_") and not str(cfg.get("modem_ptt_port") or "").strip():
        raise ValueError("Escolha a porta serial que aciona o PTT.")


def audio_channel(cfg: dict[str, Any]) -> str:
    value = str(cfg.get("modem_channel") or "left")
    return value if value in AUDIO_CHANNELS else "left"


def tx_radio_channel(cfg: dict[str, Any]) -> int:
    """Canal de rádio do Dire Wolf em que o app transmite (0 = esquerdo, 1 = direito)."""
    return 1 if audio_channel(cfg) in ("right", "both_tx_right") else 0


def kiss_tx_command(cfg: dict[str, Any]) -> int:
    """Primeiro byte do quadro KISS que o app manda ao modem embutido.

    Só no modo "ambos, transmite no direito" a porta KISS carrega os dois canais e o quadro vai com canal 1.
    Em "direito" a porta KISS é exclusiva do canal 1 e o Dire Wolf troca o 0 pelo 1 sozinho.
    """
    return 0x10 if audio_channel(cfg) == "both_tx_right" else 0x00


def build_config(cfg: dict[str, Any], callsign: str = "") -> str:
    """direwolf.conf mínimo: uma placa de som, um ou dois canais, PTT e KISS TCP só para o app."""
    audio_in = str(cfg.get("modem_audio_in") or "").strip()
    audio_out = str(cfg.get("modem_audio_out") or "").strip() or audio_in
    baud = 9600 if int(cfg.get("packet_rf_baud") or 1200) == 9600 else 1200
    channel = audio_channel(cfg)
    stereo = channel != "left"
    tx_chan = tx_radio_channel(cfg)
    rx_chans = {"left": [0], "right": [1]}.get(channel, [0, 1])
    lines = [
        "# Gerado pelo PT2VHF APRS Client. Alterações aqui são sobrescritas ao conectar.",
        f"ADEVICE {_quote(audio_in)} {_quote(audio_out)}",
        f"ACHANNELS {2 if stereo else 1}",
    ]
    ptt = str(cfg.get("modem_ptt") or "vox")
    port = str(cfg.get("modem_ptt_port") or "").strip()
    txdelay = max(10, min(100, int(cfg.get("modem_txdelay") or 30)))
    for chan in sorted(set(rx_chans) | {tx_chan}):
        lines += [f"CHANNEL {chan}", f"MYCALL {_mycall(callsign)}", f"MODEM {baud}"]
        if chan == tx_chan:
            # O PTT fica só no canal de transmissão (a mesma porta serial não abre duas vezes).
            if ptt == "serial_rts":
                lines.append(f"PTT {port} RTS")
            elif ptt == "serial_dtr":
                lines.append(f"PTT {port} DTR")
            elif ptt == "cm108":
                lines.append("PTT CM108")
            # vox: sem linha PTT; o rádio entra em TX pelo VOX do próprio áudio.
            lines.append(f"TXDELAY {txdelay}")
    kiss_port = int(cfg.get("modem_kiss_port") or 8101)
    # "right": a porta KISS só carrega o canal 1 e o app vê canal 0 nos dois sentidos (Dire Wolf 1.7+).
    lines += [
        f"KISSPORT {kiss_port} 1" if channel == "right" else f"KISSPORT {kiss_port}",
        "AGWPORT 0",
        "",
    ]
    return "\n".join(lines)


def parse_device_list(output: str) -> list[dict[str, Any]]:
    """Lê a lista de dispositivos que o Dire Wolf (PortAudio) imprime ao abrir o áudio."""
    devices: list[dict[str, Any]] = []
    current: dict[str, Any] | None = None
    for raw in output.splitlines():
        line = raw.strip()
        if line.startswith("---") and "device #" in line:
            current = {"name": "", "inputs": 0, "outputs": 0, "default_in": False, "default_out": False}
            devices.append(current)
            continue
        if current is None:
            continue
        if line.startswith("[") and "Default" in line:
            current["default_in"] = "Input" in line
            current["default_out"] = "Output" in line
        match = re.match(r'Name\s*=\s*"(.*)"\s*$', line)
        if match:
            current["name"] = match.group(1)
        match = re.match(r"Max inputs\s*=\s*(\d+)", line)
        if match:
            current["inputs"] = int(match.group(1))
        match = re.match(r"Max outputs\s*=\s*(\d+)", line)
        if match:
            current["outputs"] = int(match.group(1))
    seen: set[str] = set()
    result = []
    for item in devices:
        if item["name"] and item["name"] not in seen:
            seen.add(item["name"])
            result.append(item)
    return result


_WIN_SECTION = re.compile(r"Available audio (input|output) devices", re.I)
_WIN_DEVICE = re.compile(r"^\s*\*?\s*(\d+)\s*:\s*(.+?)\s*$")


def parse_windows_device_list(output: str) -> list[dict[str, Any]]:
    """v2.0.13: o Dire Wolf do Windows (waveIn/waveOut) lista os dispositivos assim ao abrir o áudio:

    Available audio input devices for receive (*=selected):
     *  0: Microfone (USB Audio CODEC)
    Available audio output devices for transmit (*=selected):
        1: Alto-falantes (USB Audio CODEC)

    O ADEVICE aceita um pedaço do nome, então guardamos o nome.
    """
    by_name: dict[str, dict[str, Any]] = {}
    section = ""
    for raw in output.splitlines():
        head = _WIN_SECTION.search(raw)
        if head:
            section = head.group(1).lower()
            continue
        match = _WIN_DEVICE.match(raw) if section else None
        if not match:
            if raw.strip() and section and not raw.startswith(" "):
                section = ""
            continue
        name = match.group(2)
        item = by_name.setdefault(name, {"name": name, "inputs": 0, "outputs": 0,
                                         "default_in": False, "default_out": False})
        if section == "input":
            item["inputs"] = max(item["inputs"], 1)
        else:
            item["outputs"] = max(item["outputs"], 1)
    return list(by_name.values())


_ALSA_CARD = re.compile(r"^card\s+(\d+):\s*(\S+)\s*\[(.*?)\],\s*device\s+(\d+):\s*(.*?)\s*\[(.*?)\]")


def parse_alsa_list(output: str) -> list[tuple[str, str]]:
    """v2.0.13: linhas do `arecord -l` / `aplay -l` → (ADEVICE do Dire Wolf, nome para mostrar).

    Usa plughw:CARD=<id>,DEV=<n>, que não muda quando outra placa USB é ligada antes.
    """
    result = []
    for raw in output.splitlines():
        match = _ALSA_CARD.match(raw.strip())
        if match:
            card_id, card_name, dev, dev_name = match.group(2), match.group(3), match.group(4), match.group(6)
            result.append((f"plughw:CARD={card_id},DEV={dev}", f"{card_name} · {dev_name}".strip(" ·")))
    return result


def _list_alsa(timeout: float) -> list[dict[str, Any]]:
    devices: dict[str, dict[str, Any]] = {}
    for tool, key in (("arecord", "inputs"), ("aplay", "outputs")):
        exe = shutil.which(tool)
        if not exe:
            continue
        try:
            out = subprocess.run([exe, "-l"], capture_output=True, text=True, timeout=timeout, errors="replace").stdout
        except (OSError, subprocess.SubprocessError):
            continue
        for device, label in parse_alsa_list(out or ""):
            item = devices.setdefault(device, {"name": device, "label": label, "inputs": 0, "outputs": 0,
                                               "default_in": False, "default_out": False})
            item[key] = 1
    return list(devices.values())


def _work_dir() -> Path:
    try:
        base = Path(db.DB_PATH).parent
    except Exception:
        base = Path(tempfile.gettempdir())
    path = base / "direwolf"
    path.mkdir(parents=True, exist_ok=True)
    return path


def list_audio_devices(timeout: float = 8.0) -> dict[str, Any]:
    """Roda o Dire Wolf com um dispositivo que não existe: ele lista os que existem e sai."""
    binary = find_direwolf()
    if binary is None:
        if os.name == "nt":
            hint = "Dire Wolf não encontrado. Baixe o Dire Wolf para Windows, descompacte em C:\\direwolf e clique de novo."
        elif sys.platform.startswith("linux"):
            hint = ("Dire Wolf não encontrado. Instale com: sudo apt install direwolf "
                    "(ou o pacote da sua distribuição) e clique de novo.")
        else:
            hint = "Dire Wolf não encontrado nesta instalação."
        return {"available": False, "devices": [], "error": hint}
    conf = _work_dir() / "list-devices.conf"
    conf.write_text(f'ADEVICE "{LIST_DEVICES_MARKER}"\nACHANNELS 1\nKISSPORT 0\nAGWPORT 0\n', encoding="utf-8")
    try:
        proc = subprocess.run(
            [str(binary), "-c", str(conf), "-t", "0"],
            capture_output=True, text=True, timeout=timeout, errors="replace",
        )
        output = (proc.stdout or "") + (proc.stderr or "")
    except subprocess.TimeoutExpired as exc:
        # O Dire Wolf do Windows pode abrir o dispositivo padrão e seguir rodando: o que importa já saiu na tela.
        parts = [exc.stdout, exc.stderr]
        output = "".join(p.decode("utf-8", "replace") if isinstance(p, bytes) else (p or "") for p in parts)
    except OSError as exc:
        return {"available": False, "devices": [], "error": f"Não foi possível rodar o Dire Wolf: {exc}"}
    devices = parse_device_list(output)
    if not devices:
        devices = parse_windows_device_list(output)
    if not devices and sys.platform.startswith("linux"):
        devices = _list_alsa(timeout)
    return {
        "available": True,
        "embedded": is_embedded(binary),
        "binary": str(binary),
        "devices": devices,
        "inputs": [d["name"] for d in devices if d["inputs"] > 0],
        "outputs": [d["name"] for d in devices if d["outputs"] > 0],
        "error": "" if devices else "O Dire Wolf não listou placas de som (no Linux ele usa ALSA: informe o nome à mão).",
    }


class EmbeddedModem:
    """Um processo do Dire Wolf por vez, ligado e desligado pelo TNCService."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._proc: subprocess.Popen[str] | None = None
        self._conf_text = ""
        self._log: collections.deque[str] = collections.deque(maxlen=LOG_LINES)
        self._started_at = 0.0
        self._last_exit = ""

    def _reader(self, proc: subprocess.Popen[str]) -> None:
        assert proc.stdout is not None
        for line in proc.stdout:
            self._log.append(line.rstrip())
        code = proc.wait()
        self._last_exit = f"Dire Wolf encerrou (código {code})."
        self._log.append(self._last_exit)

    def running(self) -> bool:
        return self._proc is not None and self._proc.poll() is None

    def ensure_running(self, cfg: dict[str, Any], callsign: str = "", *, wait: float = 12.0) -> int:
        """Liga (ou religa, se a config mudou) e espera a porta KISS aceitar conexão."""
        validate_modem_config(cfg)
        port = int(cfg.get("modem_kiss_port") or 8101)
        conf_text = build_config(cfg, callsign)
        with self._lock:
            if self.running() and conf_text == self._conf_text:
                return port
            self._stop_locked()
            binary = find_direwolf()
            if binary is None:
                raise RuntimeError("Dire Wolf não encontrado. No macOS ele vem dentro do app; em outros sistemas, instale o direwolf.")
            conf = _work_dir() / "direwolf.conf"
            conf.write_text(conf_text, encoding="utf-8")
            self._log.clear()
            self._last_exit = ""
            self._proc = subprocess.Popen(
                [str(binary), "-c", str(conf), "-t", "0"],
                cwd=str(conf.parent), stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
                stderr=subprocess.STDOUT, text=True, errors="replace", bufsize=1,
            )
            self._conf_text = conf_text
            self._started_at = time.time()
            threading.Thread(target=self._reader, args=(self._proc,), name="direwolf-log", daemon=True).start()
        deadline = time.time() + wait
        while time.time() < deadline:
            if not self.running():
                raise ConnectionError(self._failure_text())
            try:
                with socket.create_connection(("127.0.0.1", port), timeout=0.5):
                    return port
            except OSError:
                time.sleep(0.3)
        raise ConnectionError("O Dire Wolf não abriu a porta KISS a tempo. " + self._failure_text())

    def _failure_text(self) -> str:
        tail = [line for line in list(self._log)[-12:] if line.strip()]
        hint = ""
        joined = "\n".join(tail).lower()
        if "could not open audio" in joined or "pointless to continue without audio" in joined:
            hint = "Confira a placa de som escolhida e, no macOS, a permissão de Microfone em Ajustes do Sistema → Privacidade. "
            if "channels" in joined or "achannels" in joined or "stereo" in joined:
                hint += "Se a placa de som for mono, use o canal Esquerdo (mono). "
        return (self._last_exit or "Dire Wolf parou.") + " " + hint + ("Últimas linhas: " + " | ".join(tail[-5:]) if tail else "")

    def _stop_locked(self) -> None:
        proc, self._proc = self._proc, None
        self._conf_text = ""
        if proc is None or proc.poll() is not None:
            return
        proc.terminate()
        try:
            proc.wait(timeout=4)
        except subprocess.TimeoutExpired:
            proc.kill()

    def stop(self) -> None:
        with self._lock:
            self._stop_locked()

    def status(self) -> dict[str, Any]:
        binary = find_direwolf()
        return {
            "available": binary is not None,
            "embedded": is_embedded(binary),
            "running": self.running(),
            "uptime_s": int(time.time() - self._started_at) if self.running() else 0,
            "last_exit": self._last_exit,
            "log": list(self._log)[-60:],
        }


modem = EmbeddedModem()
