"""v2.1: macOS sem Homebrew — Dire Wolf embutido (modem de placa de som) e TNC KISS por Bluetooth LE."""
import os
import socket
import stat
import sys
import textwrap
import time
from pathlib import Path

import pytest

from pt2vhf_aprs import ble_transport, embedded_modem as em
from pt2vhf_aprs import tnc_service as tnc

DEVICE_LIST = """
Dire Wolf version 1.8.1
Number of devices = 3
--------------------------------------- device #0
[ Default Input ]
Name        = "MacBook Pro Microphone"
Host API    = Core Audio
Max inputs  = 1
Max outputs = 0
--------------------------------------- device #1
[ Default Output ]
Name        = "MacBook Pro Speakers"
Host API    = Core Audio
Max inputs  = 0
Max outputs = 2
--------------------------------------- device #2
Name        = "USB Audio Device"
Host API    = Core Audio
Max inputs  = 1
Max outputs = 2
Could not open audio device pt2vhf-list-devices for input
Pointless to continue without audio device.
"""


def modem_cfg(**extra):
    cfg = dict(tnc.TNC_DEFAULTS, transport="modem", modem_audio_in="USB Audio Device")
    cfg.update(extra)
    return cfg


def test_parse_device_list_reads_names_and_directions():
    devices = em.parse_device_list(DEVICE_LIST)
    assert [d["name"] for d in devices] == ["MacBook Pro Microphone", "MacBook Pro Speakers", "USB Audio Device"]
    usb = devices[2]
    assert usb["inputs"] == 1 and usb["outputs"] == 2
    assert devices[0]["default_in"] and devices[1]["default_out"]


def test_build_config_vox_and_quoted_device_names():
    conf = em.build_config(modem_cfg(), "PT2VHF-9")
    assert 'ADEVICE "USB Audio Device" "USB Audio Device"' in conf
    assert "MYCALL PT2VHF-9" in conf
    assert "MODEM 1200" in conf
    assert "KISSPORT 8101" in conf and "AGWPORT 0" in conf
    assert "\nPTT " not in conf  # VOX: o rádio entra em TX pelo próprio áudio


@pytest.mark.parametrize("ptt,line", [
    ("serial_rts", "PTT /dev/cu.usbserial-0001 RTS"),
    ("serial_dtr", "PTT /dev/cu.usbserial-0001 DTR"),
    ("cm108", "PTT CM108"),
])
def test_build_config_ptt_lines(ptt, line):
    conf = em.build_config(modem_cfg(modem_ptt=ptt, modem_ptt_port="/dev/cu.usbserial-0001",
                                     modem_audio_out="Speakers", packet_rf_baud=9600), "")
    assert line in conf
    assert 'ADEVICE "USB Audio Device" "Speakers"' in conf
    assert "MODEM 9600" in conf and "MYCALL N0CALL" in conf


def test_build_config_audio_channel_left_is_mono_default():
    conf = em.build_config(modem_cfg(), "")
    assert "ACHANNELS 1" in conf and "CHANNEL 1" not in conf
    assert em.kiss_tx_command(modem_cfg()) == 0x00


def test_build_config_audio_channel_right_uses_single_channel_kiss_port():
    cfg = modem_cfg(modem_channel="right", modem_ptt="cm108")
    conf = em.build_config(cfg, "")
    assert "ACHANNELS 2" in conf
    assert "CHANNEL 1" in conf and "CHANNEL 0" not in conf
    assert "KISSPORT 8101 1" in conf  # o app vê canal 0; o Dire Wolf usa o direito nos dois sentidos
    assert conf.index("PTT CM108") > conf.index("CHANNEL 1")
    assert em.kiss_tx_command(cfg) == 0x00


@pytest.mark.parametrize("channel,tx_chan,command", [("both", 0, 0x00), ("both_tx_right", 1, 0x10)])
def test_build_config_audio_channel_both(channel, tx_chan, command):
    cfg = modem_cfg(modem_channel=channel, modem_ptt="serial_rts", modem_ptt_port="/dev/cu.x")
    conf = em.build_config(cfg, "")
    assert "ACHANNELS 2" in conf and "CHANNEL 0" in conf and "CHANNEL 1" in conf
    assert conf.count("MODEM 1200") == 2
    assert conf.count("PTT /dev/cu.x RTS") == 1  # PTT só no canal que transmite
    ptt_at = conf.index("PTT /dev/cu.x RTS")
    assert conf.rfind(f"CHANNEL {tx_chan}", 0, ptt_at) > conf.rfind(f"CHANNEL {1 - tx_chan}", 0, ptt_at)
    assert "KISSPORT 8101\n" in conf
    assert em.kiss_tx_command(cfg) == command


def test_audio_channel_is_validated():
    with pytest.raises(ValueError, match="Canal"):
        tnc.normalize_tnc_config(modem_cfg(modem_channel="center"), strict=False)
    assert tnc.normalize_tnc_config(modem_cfg(modem_channel="RIGHT"), strict=True)["modem_channel"] == "right"
    assert "modem_channel" in tnc.TNC_RECONNECT_KEYS


def test_validate_modem_config_messages():
    with pytest.raises(ValueError, match="placa de som"):
        em.validate_modem_config(modem_cfg(modem_audio_in=""))
    with pytest.raises(ValueError, match="porta serial"):
        em.validate_modem_config(modem_cfg(modem_ptt="serial_rts", modem_ptt_port=""))
    em.validate_modem_config(modem_cfg(modem_ptt="cm108"))


def test_tnc_config_accepts_new_transports_and_checks_required_fields():
    assert tnc.normalize_tnc_config(modem_cfg(), strict=True)["transport"] == "modem"
    with pytest.raises(ValueError):
        tnc.normalize_tnc_config(modem_cfg(modem_audio_in=""), strict=True)
    with pytest.raises(ValueError, match="PTT"):
        tnc.normalize_tnc_config(modem_cfg(modem_ptt="gpio"), strict=False)
    ble = dict(tnc.TNC_DEFAULTS, transport="ble", ble_address="AA:BB:CC:DD:EE:FF")
    assert tnc.normalize_tnc_config(ble, strict=True)["ble_address"] == "AA:BB:CC:DD:EE:FF"
    with pytest.raises(ValueError, match="Bluetooth"):
        tnc.normalize_tnc_config(dict(ble, ble_address=""), strict=True)
    assert {"modem_audio_in", "ble_address"} <= tnc.TNC_RECONNECT_KEYS


def test_ble_mode_by_service_uuid():
    assert ble_transport.mode_for_services([ble_transport.KISS_SERVICE.upper()]) == "kiss"
    assert ble_transport.mode_for_services(["6E400001-B5A3-F393-E0A9-E50E24DCCA9E"]) == "tnc2"
    assert ble_transport.mode_for_services(["0000180f-0000-1000-8000-00805f9b34fb"]) == ""


def test_ble_text_mode_converts_both_ways():
    rx = ble_transport._TextToKiss()
    assert rx.feed(b"PT2VHF-9>APLRT1,WIDE1-1:!0000.00N/00000.00W") == []  # ainda sem fim de linha
    frames = rx.feed(b"-teste\nLONGCALL12>APLRT1:x\n")
    assert len(frames) == 1  # indicativo de 10 letras não cabe em AX.25 e é descartado
    (command, payload), = tnc.KissStreamDecoder().feed(frames[0])
    assert command == 0
    assert tnc.decode_ax25(payload)["tnc2"] == "PT2VHF-9>APLRT1,WIDE1-1:!0000.00N/00000.00W-teste"

    transport = object.__new__(ble_transport.BleKissTransport)
    transport._kiss_tx = None
    kiss = tnc.kiss_encode(tnc.tnc2_to_ax25("PT2VHF>APZVHF::PU2ABC   :oi{1"))
    assert transport._kiss_to_text(kiss) == [b"PT2VHF>APZVHF::PU2ABC   :oi{1"]


FAKE_DIREWOLF = textwrap.dedent('''\
    #!{python}
    """Dire Wolf de mentira para o teste: lista placas ou serve KISS TCP com um quadro."""
    import re, socket, sys, time
    conf = open(sys.argv[sys.argv.index("-c") + 1]).read()
    if "pt2vhf-list-devices" in conf:
        sys.stdout.write({devices!r})
        sys.exit(1)
    port = int(re.search(r"KISSPORT (\\d+)", conf).group(1))
    print("Dire Wolf de teste ouvindo", port, flush=True)
    srv = socket.socket(); srv.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    srv.bind(("127.0.0.1", port)); srv.listen(4)
    clients = []
    while True:  # como o Dire Wolf, aceita vários clientes (o app testa a porta antes de conectar)
        conn, _ = srv.accept()
        clients.append(conn)
        try:
            conn.sendall({frame!r})
        except OSError:
            pass
''')


@pytest.mark.skipif(os.name == "nt", reason="binário falso usa shebang (POSIX)")
def test_embedded_modem_lists_devices_and_serves_kiss(tmp_path, monkeypatch):
    frame = tnc.kiss_encode(tnc.tnc2_to_ax25("PU2ABC>APRS:>teste modem"))
    fake = tmp_path / "direwolf"
    fake.write_text(FAKE_DIREWOLF.format(python=sys.executable, devices=DEVICE_LIST, frame=frame))
    fake.chmod(fake.stat().st_mode | stat.S_IEXEC)
    monkeypatch.setenv(em.DIREWOLF_ENV, str(fake))
    monkeypatch.setattr(em, "_work_dir", lambda: tmp_path)

    listed = em.list_audio_devices()
    assert listed["available"] and listed["inputs"] == ["MacBook Pro Microphone", "USB Audio Device"]

    port = 0
    for candidate in range(23101, 23200):  # porta livre na faixa aceita pelo Dire Wolf (1024 a 49151)
        with socket.socket() as probe:
            try:
                probe.bind(("127.0.0.1", candidate))
            except OSError:
                continue
            port = candidate
            break
    cfg = tnc.normalize_tnc_config(modem_cfg(modem_kiss_port=port), strict=True)
    modem = em.EmbeddedModem()
    try:
        assert modem.ensure_running(cfg, "PT2VHF") == port
        assert modem.running()
        assert modem.ensure_running(cfg, "PT2VHF") == port  # mesma config: não religa
        with socket.create_connection(("127.0.0.1", port), timeout=3) as sock:
            sock.settimeout(3)
            data = b""
            deadline = time.time() + 3
            while time.time() < deadline and data.count(b"\xc0") < 2:
                data += sock.recv(1024)
        (_, payload), = tnc.KissStreamDecoder().feed(data)
        assert tnc.decode_ax25(payload)["tnc2"] == "PU2ABC>APRS:>teste modem"
        assert (tmp_path / "direwolf.conf").read_text().startswith("# Gerado pelo PT2VHF")
    finally:
        modem.stop()
    assert not modem.running()


def test_find_direwolf_missing(monkeypatch, tmp_path):
    monkeypatch.setenv(em.DIREWOLF_ENV, str(tmp_path / "nao-existe"))
    assert em.find_direwolf() is None
    assert em.list_audio_devices()["available"] is False


WINDOWS_LIST = """Dire Wolf version 1.7
Audio input device for receive: pt2vhf-list-devices (channel 0)
Available audio input devices for receive (*=selected):
 *  0: Microfone (USB Audio CODEC)
    1: Microfone (Realtek(R) Audio)
Available audio output devices for transmit (*=selected):
 *  0: Alto-falantes (USB Audio CODEC)
    1: Alto-falantes (Realtek(R) Audio)
Ready to accept KISS TCP client application 0 on port 8001 ...
"""

ALSA_ARECORD = """**** List of CAPTURE Hardware Devices ****
card 1: Device [USB Audio Device], device 0: USB Audio [USB Audio]
  Subdevices: 1/1
  Subdevice #0: subdevice #0
card 0: PCH [HDA Intel PCH], device 0: ALC3246 Analog [ALC3246 Analog]
"""


def test_v2013_parse_windows_device_list():
    devices = em.parse_windows_device_list(WINDOWS_LIST)
    names = {d["name"]: d for d in devices}
    assert names["Microfone (USB Audio CODEC)"]["inputs"] == 1
    assert names["Alto-falantes (USB Audio CODEC)"]["outputs"] == 1
    assert names["Alto-falantes (USB Audio CODEC)"]["inputs"] == 0
    assert len(devices) == 4


def test_v2013_parse_alsa_list_uses_stable_card_names():
    assert em.parse_alsa_list(ALSA_ARECORD) == [
        ("plughw:CARD=Device,DEV=0", "USB Audio Device · USB Audio"),
        ("plughw:CARD=PCH,DEV=0", "HDA Intel PCH · ALC3246 Analog"),
    ]


def test_v2013_missing_direwolf_hint_per_platform(monkeypatch):
    monkeypatch.setattr(em, "find_direwolf", lambda: None)
    monkeypatch.setattr(em.sys, "platform", "linux")
    if em.os.name != "nt":
        assert "apt install direwolf" in em.list_audio_devices()["error"]


def test_v2013_ble_option_only_when_bleak_is_installed():
    html = (Path(__file__).resolve().parents[1] / "pt2vhf_aprs/templates/index.html").read_text(encoding="utf-8")
    assert '{% if ble_available %}<option value="ble">' in html


def test_v2013_kiss_port_outside_direwolf_range_is_refused():
    cfg = {"modem_audio_in": "USB", "modem_ptt": "vox", "modem_kiss_port": 50000}
    with pytest.raises(ValueError, match="1024 a 49151"):
        em.validate_modem_config(cfg)
    em.validate_modem_config({**cfg, "modem_kiss_port": 8101})
