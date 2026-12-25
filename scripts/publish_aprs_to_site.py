#!/usr/bin/env python3
"""Copia os pacotes verificados do APRS Client para o repositório do site e atualiza updates.json.

Uso (no CI, job publish-site): python scripts/publish_aprs_to_site.py --version X.Y.Z \
    --release-dir release --site-dir site --date AAAA-MM-DD --notes "..."

v2.0.12 (padrão do PT2VHF SAT Tool): o site www.pt2vhf.com (Hostinger) é implantado a partir do
repositório alexpmr/PT2VHF-Site pelo workflow deploy-hostinger.yml a cada push na main.

- Recusa regressão de versão, arquivo ausente, vazio, com tamanho fora do esperado ou com formato
  errado (EXE tem de começar com "MZ", AppImage com ELF, .deb com "!<arch>", .tar.gz com gzip).
- Grava os pacotes em downloads/aprs-client/, confere o SHA-256 depois da cópia e gera
  PT2VHF_APRS_Client_vX.Y.Z_SHA256.txt (fica só na pasta: o manifesto do app aceita apenas pacotes).
- Mantém os counterKey de sempre (win-setup-x64, win-portable-x64...): o contador do site é
  acumulado por tipo de instalador, não por versão, e conta uma vez por download (manual ou OTA).
- Na pasta ficam só a versão nova e a anterior. O updates.json é trocado de forma atômica.
- Pacotes de 100 MiB ou mais são recusados: o download.php do site não remonta partes para o produto aprs.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import shutil
from pathlib import Path

SITE = "https://www.pt2vhf.com"
FOLDER = "downloads/aprs-client"
MAX_BYTES = 100 * 1024 * 1024
MAC_ARM = "Mac Apple Silicon (M1/M2/M3/M4 etc.), macOS 11 ou superior. Não funciona em Macs Intel."


def editions(v: str):
    """(category, counterKey, architecture, platform, nome, detalhe)."""
    return [
        ("windows-installer", "win-setup-x64", "x64", "windows-x64", f"PT2VHF_APRS_Client_Setup_x64_v{v}.exe", "PT2VHF APRS Client x64"),
        ("windows-portable", "win-portable-x64", "x64", "windows-x64", f"PT2VHF_APRS_Client_Portable_x64_v{v}.exe", "PT2VHF APRS Client x64"),
        ("windows-installer", "win-setup-arm64", "ARM64", "windows-arm64", f"PT2VHF_APRS_Client_Setup_ARM64_v{v}.exe", "PT2VHF APRS Client ARM64"),
        ("windows-portable", "win-portable-arm64", "ARM64", "windows-arm64", f"PT2VHF_APRS_Client_Portable_ARM64_v{v}.exe", "PT2VHF APRS Client ARM64"),
        ("linux-appimage", "linux-appimage-x64", "x64", "linux-x64", f"PT2VHF_APRS_Client_x86_64_v{v}.AppImage", "PT2VHF APRS Client x64"),
        ("linux-deb", "linux-deb-x64", "x64", "linux-x64", f"pt2vhf-aprs-client_{v}_amd64.deb", "PT2VHF APRS Client x64"),
        ("linux-targz", "linux-tar-x64", "x64", "linux-x64", f"PT2VHF_APRS_Client_Linux_x86_64_v{v}.tar.gz", "PT2VHF APRS Client x64"),
        ("macos", "mac-dmg-arm64", "Apple Silicon", "macos-arm64", f"PT2VHF_APRS_Client_macOS_arm64_v{v}.dmg", MAC_ARM),
    ]


MAGIC = {".exe": b"MZ", ".AppImage": b"\x7fELF", ".deb": b"!<arch>\n", ".gz": b"\x1f\x8b", ".dmg": b""}


def vtuple(raw: str) -> tuple[int, ...]:
    return tuple(int(x) for x in raw.split("."))


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def inspect(path: Path) -> tuple[int, str]:
    if not path.is_file() or path.is_symlink():
        raise SystemExit(f"Arquivo ausente ou inseguro: {path.name}")
    size = path.stat().st_size
    if not 1_000_000 <= size < MAX_BYTES:
        raise SystemExit(f"Tamanho inesperado: {path.name} ({size} bytes)")
    magic = MAGIC[Path(path.name).suffix]
    with path.open("rb") as fh:
        if magic and fh.read(len(magic)) != magic:
            raise SystemExit(f"Pacote com formato inválido: {path.name}")
    return size, sha256(path)


def main() -> None:
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--version", required=True)
    p.add_argument("--release-dir", required=True, type=Path)
    p.add_argument("--site-dir", required=True, type=Path)
    p.add_argument("--date", required=True)
    p.add_argument("--notes", required=True)
    args = p.parse_args()
    ver = args.version
    if not re.fullmatch(r"\d+\.\d+\.\d+", ver):
        p.error("Versão semântica X.Y.Z obrigatória")
    if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", args.date):
        p.error("Data AAAA-MM-DD obrigatória")

    manifest_path = args.site_dir / "updates.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    if manifest.get("schema") != 1:
        raise SystemExit("Esquema inesperado do updates.json")
    entry = manifest["products"]["aprs"]
    previous = str(entry.get("version") or "")
    if previous and vtuple(previous) > vtuple(ver):
        raise SystemExit(f"Recusada regressão de {previous} para {ver}")

    found = []
    for category, counter, arch, platform, name, detail in editions(ver):
        matches = sorted(args.release_dir.resolve().rglob(name))
        if len(matches) != 1:
            raise SystemExit(f"Pacote ausente ou repetido na Release: {name}")
        size, digest = inspect(matches[0])
        found.append((matches[0], {"category": category, "counterKey": counter, "architecture": arch,
                                   "platform": platform, "name": name, "url": f"{SITE}/{FOLDER}/{name}",
                                   "size": size, "sha256": digest, "detail": detail, "version": ver}))

    target = args.site_dir / FOLDER
    target.mkdir(parents=True, exist_ok=True)

    # Rodar de novo a mesma versão (ex.: repetir o job) não muda nada: mesmos pacotes já no ar.
    published = {(f.get("name"), f.get("size"), f.get("sha256")) for f in entry.get("files") or []}
    wanted = {(m["name"], m["size"], m["sha256"]) for _, m in found}
    if previous == ver and published == wanted and all(
            (target / m["name"]).is_file() and inspect(target / m["name"]) == (m["size"], m["sha256"]) for _, m in found):
        print(f"PUBLICACAO_APRS={ver}; já publicada com os mesmos pacotes; nada a fazer")
        return

    # Versão anterior = a maior versão menor que a nova que já está na pasta (não a própria nova,
    # quando a mesma versão é republicada).
    present = set()
    for item in target.iterdir():
        m = re.search(r"(?:_v|_)(\d+\.\d+\.\d+)(?:_amd64|_arm64|_SHA256)?\.(?:exe|AppImage|deb|tar\.gz|dmg|txt)$", item.name)
        if m and vtuple(m.group(1)) < vtuple(ver):
            present.add(m.group(1))
    if previous == ver:
        previous = max(present, key=vtuple) if present else ""
    for source, meta in found:
        dest = target / meta["name"]
        tmp = dest.with_name(dest.name + ".tmp")
        try:
            shutil.copyfile(source, tmp)
            os.replace(tmp, dest)
        finally:
            tmp.unlink(missing_ok=True)
        if inspect(dest) != (meta["size"], meta["sha256"]):
            raise SystemExit(f"Cópia divergente: {dest.name}")
    sums_name = f"PT2VHF_APRS_Client_v{ver}_SHA256.txt"
    (target / sums_name).write_text("".join(f"{m['sha256']}  {m['name']}\n" for _, m in found), encoding="ascii")

    # Só a versão nova e a anterior ficam na pasta (o OTA de quem está na anterior não depende dela).
    keep = {ver, previous}
    removed = []
    for item in target.iterdir():
        m = re.search(r"(?:_v|_)(\d+\.\d+\.\d+)(?:_amd64|_arm64|_SHA256)?\.(?:exe|AppImage|deb|tar\.gz|dmg|txt)$", item.name)
        if m and m.group(1) not in keep:
            item.unlink()
            removed.append(item.name)

    metas = [meta for _, meta in found]
    entry.update(version=ver, developmentVersion=ver, date=args.date, notes=args.notes, files=metas,
                 releaseStatus="Instaladores oficiais validados e hospedados em pt2vhf.com",
                 page=SITE + "/aprs", updateEndpoint=SITE + "/update.php?product=aprs")
    entry["plannedFiles"] = [{k: m[k] for k in ("category", "counterKey", "architecture", "name")} for m in metas]
    manifest["updated"] = args.date
    staging = manifest_path.with_suffix(".json.tmp")
    staging.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    os.replace(staging, manifest_path)
    print(f"PUBLICACAO_APRS={ver}; pacotes={len(found)}; anterior={previous}; removidos={len(removed)}")
    for name in removed:
        print("  removido:", name)


if __name__ == "__main__":
    main()
