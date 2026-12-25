"""TNC KISS por Bluetooth LE (v2.1): rádios LoRa APRS como o Heltec com firmware CA2RXU.

O firmware anuncia um de dois serviços:
- KISS (AX.25): serviço 00000001-ba2a-46c9-ae49-01b0961f68bb, o mesmo do aprs.fi para iPhone;
  o TNC notifica em ...0003 e recebe escrita em ...0002.
- TNC2 em texto (Nordic UART): serviço 6E400001-...; cada linha é um pacote "FONTE>DEST,PATH:info".

Para o resto do app esta classe se comporta como um socket KISS: recv() devolve bytes KISS
(no modo texto, as linhas viram quadros KISS) e sendall() recebe bytes KISS.

Usa o bleak (CoreBluetooth no macOS, WinRT no Windows, BlueZ no Linux), num laço asyncio
próprio em segundo plano, porque o TNC do app roda em threads comuns.
"""
from __future__ import annotations

import asyncio
import queue
import socket
import threading
from typing import Any

KISS_SERVICE = "00000001-ba2a-46c9-ae49-01b0961f68bb"
KISS_TO_HOST = "00000003-ba2a-46c9-ae49-01b0961f68bb"   # notify: TNC -> app
KISS_FROM_HOST = "00000002-ba2a-46c9-ae49-01b0961f68bb"  # write: app -> TNC
UART_SERVICE = "6e400001-b5a3-f393-e0a9-e50e24dcca9e"
UART_FROM_HOST = "6e400002-b5a3-f393-e0a9-e50e24dcca9e"  # write: app -> TNC
UART_TO_HOST = "6e400003-b5a3-f393-e0a9-e50e24dcca9e"    # notify: TNC -> app

MODE_KISS = "kiss"
MODE_TEXT = "tnc2"
BLE_MIN_CHUNK = 20


def bleak_available() -> bool:
    try:
        import bleak  # noqa: F401
    except Exception:
        return False
    return True


def _require_bleak() -> Any:
    try:
        import bleak
    except Exception as exc:
        raise RuntimeError(
            "Bluetooth indisponível nesta instalação (biblioteca bleak ausente). "
            "No macOS ela já vem no app; em instalação pelo código, rode: pip install bleak"
        ) from exc
    return bleak


class _Loop:
    """Um laço asyncio em thread daemon, compartilhado por varredura e conexões."""

    _lock = threading.Lock()
    _loop: asyncio.AbstractEventLoop | None = None

    @classmethod
    def get(cls) -> asyncio.AbstractEventLoop:
        with cls._lock:
            if cls._loop is None or cls._loop.is_closed():
                loop = asyncio.new_event_loop()
                threading.Thread(target=loop.run_forever, name="ble-loop", daemon=True).start()
                cls._loop = loop
            return cls._loop

    @classmethod
    def run(cls, coro: Any, timeout: float) -> Any:
        future = asyncio.run_coroutine_threadsafe(coro, cls.get())
        try:
            return future.result(timeout=timeout)
        except Exception:
            future.cancel()
            raise


def mode_for_services(uuids: list[str] | set[str]) -> str:
    """Qual protocolo o aparelho fala, pelos UUIDs de serviço anunciados ou descobertos."""
    lowered = {str(item).lower() for item in uuids or []}
    if KISS_SERVICE in lowered:
        return MODE_KISS
    if UART_SERVICE in lowered:
        return MODE_TEXT
    return ""


def scan(timeout: float = 6.0) -> list[dict[str, Any]]:
    """Procura TNCs BLE por alguns segundos. Só lista quem anuncia KISS ou TNC2 (texto)."""
    bleak = _require_bleak()

    async def _discover() -> dict[str, Any]:
        return await bleak.BleakScanner.discover(timeout=timeout, return_adv=True)

    found = _Loop.run(_discover(), timeout + 10)
    devices: list[dict[str, Any]] = []
    for address, (device, adv) in (found or {}).items():
        mode = mode_for_services(list(getattr(adv, "service_uuids", None) or []))
        if not mode:
            continue
        devices.append({
            "address": str(address),
            "name": str(getattr(adv, "local_name", None) or getattr(device, "name", None) or address),
            "rssi": getattr(adv, "rssi", None),
            "mode": mode,
        })
    devices.sort(key=lambda item: (item["mode"] != MODE_KISS, -(item["rssi"] or -999)))
    return devices


class _TextToKiss:
    """Modo texto: junta as notificações em linhas TNC2 e entrega cada uma como quadro KISS."""

    def __init__(self) -> None:
        self._buffer = b""

    def feed(self, data: bytes) -> list[bytes]:
        from .tnc_service import kiss_encode, tnc2_to_ax25

        self._buffer += bytes(data)
        frames: list[bytes] = []
        while b"\n" in self._buffer:
            line, self._buffer = self._buffer.split(b"\n", 1)
            text = line.decode("utf-8", errors="replace").strip("\r\x00 ")
            if not text:
                continue
            try:
                frames.append(kiss_encode(tnc2_to_ax25(text)))
            except Exception:
                continue  # indicativo fora do padrão AX.25 (comum no LoRa): descarta a linha
        if len(self._buffer) > 4096:
            self._buffer = b""
        return frames


class BleKissTransport:
    """Conexão com um TNC BLE, com a interface de socket que o TNCService usa."""

    def __init__(self, address: str, *, connect_timeout: float = 20.0) -> None:
        bleak = _require_bleak()
        if not str(address or "").strip():
            raise ValueError("Escolha o rádio Bluetooth (botão Procurar).")
        self.address = str(address).strip()
        self._rx: queue.Queue[bytes] = queue.Queue()
        self._timeout = 1.0
        self._closed = False
        self._disconnected = threading.Event()
        self._text_rx = _TextToKiss()
        self._kiss_tx = None
        self.mode = ""
        self._write_uuid = ""
        self._chunk = BLE_MIN_CHUNK
        self._response = True
        self._client = bleak.BleakClient(self.address, disconnected_callback=lambda _c: self._disconnected.set())
        try:
            _Loop.run(self._connect(), connect_timeout + 5)
        except Exception as exc:
            self.close()
            raise ConnectionError(f"Não foi possível conectar ao rádio Bluetooth {self.address}: {exc}") from exc

    async def _connect(self) -> None:
        await self._client.connect()
        services = self._client.services
        uuids = [service.uuid for service in services]
        self.mode = mode_for_services(uuids)
        if not self.mode:
            raise ConnectionError("o aparelho não tem o serviço KISS nem TNC2 (texto). Ative o TNC Bluetooth no firmware.")
        notify_uuid, self._write_uuid = (
            (KISS_TO_HOST, KISS_FROM_HOST) if self.mode == MODE_KISS else (UART_TO_HOST, UART_FROM_HOST)
        )
        char = services.get_characteristic(self._write_uuid)
        if char is not None:
            props = {str(p).lower() for p in (getattr(char, "properties", None) or [])}
            self._response = "write" in props
            size = int(getattr(char, "max_write_without_response_size", 0) or 0)
            self._chunk = max(BLE_MIN_CHUNK, min(size, 512)) if size else BLE_MIN_CHUNK
        await self._client.start_notify(notify_uuid, self._on_notify)

    def _on_notify(self, _sender: Any, data: bytearray) -> None:
        if self.mode == MODE_KISS:
            self._rx.put(bytes(data))
        else:
            for frame in self._text_rx.feed(bytes(data)):
                self._rx.put(frame)

    # --- interface de socket -------------------------------------------------
    def settimeout(self, value: float | None) -> None:
        self._timeout = 1.0 if value is None else float(value)

    def recv(self, _size: int = 8192) -> bytes:
        try:
            return self._rx.get(timeout=self._timeout)
        except queue.Empty:
            if self._closed or self._disconnected.is_set():
                return b""  # o TNCService trata b"" como conexão encerrada e reconecta
            raise socket.timeout()

    def sendall(self, data: bytes) -> None:
        if self._closed or self._disconnected.is_set():
            raise ConnectionError("Rádio Bluetooth desconectado.")
        payloads = [bytes(data)] if self.mode == MODE_KISS else self._kiss_to_text(bytes(data))
        for payload in payloads:
            _Loop.run(self._write(payload), 15)

    def _kiss_to_text(self, data: bytes) -> list[bytes]:
        from .tnc_service import KissStreamDecoder, decode_ax25

        if self._kiss_tx is None:
            self._kiss_tx = KissStreamDecoder()
        lines = []
        for command, payload in self._kiss_tx.feed(data):
            if (command & 0x0F) != 0 or not payload:
                continue
            lines.append(decode_ax25(payload)["tnc2"].encode("latin-1", errors="replace"))
        return lines

    async def _write(self, payload: bytes) -> None:
        for start in range(0, len(payload), self._chunk):
            await self._client.write_gatt_char(self._write_uuid, payload[start:start + self._chunk], response=self._response)

    def close(self) -> None:
        if self._closed:
            return
        self._closed = True
        try:
            if self._client is not None and self._client.is_connected:
                _Loop.run(self._client.disconnect(), 10)
        except Exception:
            pass
