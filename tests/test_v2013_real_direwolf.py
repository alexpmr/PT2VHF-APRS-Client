"""v2.0.13: modem integrado com o Dire Wolf real (roda no CI do Linux, que instala o pacote direwolf).

O áudio entra por UDP (ADEVICE udp:PORTA null) com um pacote gerado pelo gen_packets do próprio Dire Wolf:
o app tem de receber o quadro pela porta KISS e o Dire Wolf tem de transmitir o quadro que o app manda.
"""
import os
import shutil
import socket
import subprocess
import time

import pytest

from pt2vhf_aprs import embedded_modem as em

pytestmark = pytest.mark.skipif(
    os.environ.get("PT2VHF_REAL_DIREWOLF") != "1" or not shutil.which("direwolf") or not shutil.which("gen_packets"),
    reason="só com PT2VHF_REAL_DIREWOLF=1 e o Dire Wolf instalado",
)

TEXT = b"teste do modem integrado"


def _free_port() -> int:
    """Porta livre entre 1024 e 49151: fora dessa faixa o Dire Wolf ignora o KISSPORT e usa 8001."""
    import random
    for _ in range(200):
        port = random.randint(20000, 40000)
        with socket.socket() as s:
            try:
                s.bind(("127.0.0.1", port))
            except OSError:
                continue
            return port
    raise RuntimeError("sem porta livre")


def test_real_direwolf_receives_and_transmits(tmp_path, monkeypatch):
    monkeypatch.setattr(em, "_work_dir", lambda: tmp_path)
    udp_port, kiss_port = _free_port(), _free_port()
    cfg = {"modem_audio_in": f"udp:{udp_port}", "modem_audio_out": "null", "modem_ptt": "vox",
           "modem_channel": "left", "modem_kiss_port": kiss_port}
    modem = em.EmbeddedModem()
    try:
        assert modem.ensure_running(cfg, "PT2VHF-1", wait=20) == kiss_port
        (tmp_path / "msg.txt").write_text("PY2ZOT-9>APRS,WIDE1-1:>teste do modem integrado\n", encoding="ascii")
        subprocess.run(["gen_packets", "-r", "44100", "-o", str(tmp_path / "p.wav"), str(tmp_path / "msg.txt")],
                       check=True, capture_output=True)
        raw = (tmp_path / "p.wav").read_bytes()[44:]
        kiss = socket.create_connection(("127.0.0.1", kiss_port), timeout=10)
        udp = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        for i in range(0, len(raw), 1000):
            udp.sendto(raw[i:i + 1000], ("127.0.0.1", udp_port))
            time.sleep(0.005)
        udp.sendto(b"\0" * 20000, ("127.0.0.1", udp_port))
        data, deadline = b"", time.time() + 15
        kiss.settimeout(1)
        while data.count(b"\xc0") < 2 and time.time() < deadline:
            try:
                data += kiss.recv(4096)
            except socket.timeout:
                pass
        assert TEXT in data, data
        frame = data.strip(b"\xc0")[1:]
        kiss.sendall(b"\xc0\x00" + frame + b"\xc0")
        deadline = time.time() + 15
        while time.time() < deadline and not any(line.startswith("[0L]") for line in modem.status().get("log", [])):
            udp.sendto(b"\0" * 4410, ("127.0.0.1", udp_port))
            time.sleep(0.05)
        assert any(line.startswith("[0L]") and "teste do modem integrado" in line for line in modem.status().get("log", []))
        kiss.close()
    finally:
        modem.stop()
    assert not modem.running()
