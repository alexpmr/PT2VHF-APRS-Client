from __future__ import annotations

import base64
import hashlib
import json
import os
import platform
import re
import shlex
import ssl
import shutil
import subprocess
import sys
import tarfile
import tempfile
import threading
import time
import urllib.error
import urllib.request
import urllib.parse
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable

from . import __version__
from . import database as db
from . import diagnostics as diag
from . import release_check

UPDATE_DIR = db.DB_PATH.parent / "updates"
PENDING_FILE = UPDATE_DIR / "pending_update.json"
APPLY_LOG = UPDATE_DIR / "update_apply.log"
UPDATE_LOCK_FILE = UPDATE_DIR / "update.lock"
HELPER_READY_FILE = UPDATE_DIR / "helper_ready"

# v2.0.12: OTA do Windows no padrão do PT2VHF SAT Tool v1.10.2. O atualizador externo é o
# scripts/apply-update.ps1 (vem dentro do pacote); pendência, resultado e logs ficam em %TEMP%.
USER_AGENT = "PT2VHF-APRS-Client-updater"  # o site conta como OTA quem começa com PT2VHF-APRS-Client
WIN_PENDING_NAME = "PT2VHF-APRS-Client-update-pending.json"
WIN_RESULT_NAME = "PT2VHF-APRS-Client-update-result.txt"
WIN_HELPER_LOG = "PT2VHF-APRS-Client-update-helper.log"
WIN_HELPER_OUTPUT = "PT2VHF-APRS-Client-update-helper.out"
WIN_SETUP_LOG = "PT2VHF-APRS-Client-setup.log"
APP_MUTEX = "PT2VHF_APRS_Client_Running"
UPDATER_MUTEX = "PT2VHF_APRS_Client_Updater"
MANUAL_DOWNLOAD_URL = "https://www.pt2vhf.com/aprs"

_update_operation_lock = threading.Lock()
# v2.0.9: andamento do download (bytes recebidos/esperados), lido pela interface
# enquanto /api/update/install trabalha, como o botão "Atualizando… NN%" do SDR Tool.
_progress_lock = threading.Lock()
_download_progress: dict[str, Any] = {"active": False, "version": "", "received": 0, "total": 0}
_exit_handler_lock = threading.Lock()
_exit_handler: Callable[[], None] | None = None


def _machine() -> str:
    value = platform.machine().lower()
    if value in {"amd64", "x86_64"}:
        return "x86_64"
    if value in {"arm64", "aarch64"}:
        return "arm64"
    return value


def _is_frozen() -> bool:
    return bool(getattr(sys, "frozen", False))


def current_update_mode() -> str:
    exe = Path(sys.executable)
    if sys.platform == "win32":
        name = exe.name.lower()
        return "windows-portable" if "portable" in name else "windows-installer"
    if sys.platform == "darwin":
        return "macos-dmg"
    if os.getenv("APPIMAGE"):
        return "linux-appimage"
    if shutil.which("dpkg-query"):
        try:
            result = subprocess.run(
                ["dpkg-query", "-W", "-f=${Status}", "pt2vhf-aprs-client"],
                capture_output=True,
                text=True,
                timeout=2,
                check=False,
            )
            if result.returncode == 0 and "install ok installed" in result.stdout.lower():
                return "linux-deb"
        except Exception:
            pass
    return "linux-tar"


def desired_asset_name(version: str) -> str:
    version = str(version or "").lstrip("vV")
    mode = current_update_mode()
    machine = _machine()
    if mode == "windows-portable":
        arch = "ARM64" if machine == "arm64" else "x64"
        return f"PT2VHF_APRS_Client_Portable_{arch}_v{version}.exe"
    if mode == "windows-installer":
        arch = "ARM64" if machine == "arm64" else "x64"
        return f"PT2VHF_APRS_Client_Setup_{arch}_v{version}.exe"
    if mode == "macos-dmg":
        arch = "arm64" if machine == "arm64" else "x86_64"
        return f"PT2VHF_APRS_Client_macOS_{arch}_v{version}.dmg"
    if mode == "linux-appimage":
        arch = "arm64" if machine == "arm64" else "x86_64"
        return f"PT2VHF_APRS_Client_{arch}_v{version}.AppImage"
    if mode == "linux-deb":
        arch = "arm64" if machine == "arm64" else "amd64"
        return f"pt2vhf-aprs-client_{version}_{arch}.deb"
    arch = "arm64" if machine == "arm64" else "x86_64"
    return f"PT2VHF_APRS_Client_Linux_{arch}_v{version}.tar.gz"


def install_supported(mode: str | None = None) -> bool:
    mode = str(mode or current_update_mode())
    if not _is_frozen() and os.getenv("PT2VHF_ALLOW_SOURCE_UPDATE") != "1":
        return False
    machine = _machine()
    if mode.startswith("windows-"):
        return sys.platform == "win32" and machine in {"x86_64", "arm64"}
    if mode == "macos-dmg":
        return sys.platform == "darwin" and machine in {"arm64", "x86_64"} and bool(shutil.which("hdiutil"))
    if mode in {"linux-appimage", "linux-tar"}:
        return sys.platform.startswith("linux") and machine in {"x86_64", "arm64"}
    if mode == "linux-deb":
        if not sys.platform.startswith("linux") or machine not in {"x86_64", "arm64"}:
            return False
        if hasattr(os, "geteuid") and os.geteuid() == 0:
            return True
        return bool(shutil.which("pkexec"))
    return False


def select_asset(release: dict[str, Any], version: str) -> dict[str, Any] | None:
    wanted = desired_asset_name(version)
    for asset in release.get("assets") or []:
        if str(asset.get("name") or "") == wanted:
            return {
                "name": wanted,
                "url": str(asset.get("browser_download_url") or ""),
                "size": int(asset.get("size") or 0),
                "digest": str(asset.get("digest") or ""),
            }
    return None


def pending_update() -> dict[str, Any] | None:
    try:
        data = json.loads(PENDING_FILE.read_text(encoding="utf-8"))
        path = Path(str(data.get("path") or ""))
        if not path.is_file():
            return None
        return data
    except Exception:
        return None


def _version_tuple(value: str) -> tuple[int, ...]:
    numbers: list[int] = []
    for piece in str(value or "").lstrip("vV").split("."):
        try:
            numbers.append(int(piece))
        except ValueError:
            numbers.append(0)
    return tuple(numbers)


def _is_downloaded_update_file(path: Path) -> bool:
    name = path.name.lower()
    if name.endswith(".download"):
        return True
    if name.startswith("pt2vhf_aprs_client_") and name.endswith((".exe", ".dmg", ".appimage", ".tar.gz")):
        return True
    if name.startswith("pt2vhf-aprs-client_") and name.endswith(".deb"):
        return True
    return False


def cleanup_obsolete_downloads(current_version: str | None = None) -> list[str]:
    """Remove pacotes antigos apenas depois que uma versão já iniciou com sucesso.

    Uma atualização pendente mais nova que a versão em execução é preservada.
    Arquivos auxiliares, logs e backups de rollback não são tocados.
    """
    current = str(current_version or __version__).lstrip("vV")
    UPDATE_DIR.mkdir(parents=True, exist_ok=True)
    pending = pending_update()
    keep_path: Path | None = None
    if pending and _version_tuple(str(pending.get("version") or "")) > _version_tuple(current):
        try:
            keep_path = Path(str(pending.get("path") or "")).resolve()
        except Exception:
            keep_path = None
    elif pending:
        clear_pending_update()

    removed: list[str] = []
    for path in UPDATE_DIR.iterdir():
        if not path.is_file() or not _is_downloaded_update_file(path):
            continue
        try:
            if keep_path is not None and path.resolve() == keep_path:
                continue
            path.unlink(missing_ok=True)
            removed.append(path.name)
        except Exception as exc:
            diag.log_event("update_cleanup_file_error", path=str(path), error=str(exc))
    if removed:
        diag.log_event("update_cleanup_completed", current_version=current, removed=removed)
    return removed


def clear_pending_update() -> None:
    try:
        PENDING_FILE.unlink(missing_ok=True)
    except Exception:
        pass


def _current_executable_path() -> Path:
    appimage = str(os.getenv("APPIMAGE") or "").strip()
    if appimage and sys.platform.startswith("linux"):
        return Path(appimage).expanduser().resolve()
    return Path(sys.executable).resolve()


def _current_macos_bundle() -> Path | None:
    if sys.platform != "darwin":
        return None
    exe = Path(sys.executable).resolve()
    for parent in [exe, *exe.parents]:
        if parent.suffix.lower() == ".app":
            return parent
    return None


def _pid_alive(pid: int) -> bool:
    if pid <= 0:
        return False
    try:
        os.kill(pid, 0)
        return True
    except PermissionError:
        return True
    except OSError:
        return False


def _acquire_update_lock_file() -> None:
    UPDATE_DIR.mkdir(parents=True, exist_ok=True)
    for _ in range(2):
        try:
            fd = os.open(str(UPDATE_LOCK_FILE), os.O_CREAT | os.O_EXCL | os.O_WRONLY)
            with os.fdopen(fd, "w", encoding="utf-8") as handle:
                handle.write(str(os.getpid()))
            return
        except FileExistsError:
            try:
                existing_pid = int(UPDATE_LOCK_FILE.read_text(encoding="utf-8").strip() or "0")
            except Exception:
                existing_pid = 0
            if existing_pid and _pid_alive(existing_pid):
                raise RuntimeError("Já existe uma atualização em andamento em outra instância.")
            UPDATE_LOCK_FILE.unlink(missing_ok=True)
    raise RuntimeError("Não foi possível adquirir o lock da atualização.")


def _release_update_lock_file() -> None:
    try:
        UPDATE_LOCK_FILE.unlink(missing_ok=True)
    except Exception:
        pass


def register_exit_handler(handler: Callable[[], None] | None) -> None:
    global _exit_handler
    with _exit_handler_lock:
        _exit_handler = handler


def _request_exit_after(delay: float = 1.25) -> None:
    def force() -> None:
        # v2.0.12: nada pode segurar o processo (e os arquivos do app) depois do pedido de saída.
        time.sleep(max(0.2, float(delay)) + 8.0)
        os._exit(0)

    def worker() -> None:
        time.sleep(max(0.2, float(delay)))
        with _exit_handler_lock:
            handler = _exit_handler
        try:
            if handler is not None:
                handler()
                time.sleep(1.0)
        except Exception as exc:
            diag.log_event("update_exit_handler_error", error=str(exc))
        os._exit(0)

    threading.Thread(target=worker, name="pt2vhf-update-exit", daemon=True).start()
    threading.Thread(target=force, name="pt2vhf-update-exit-force", daemon=True).start()


def _is_tls_certificate_error(exc: BaseException) -> bool:
    """Restrict Windows fallback to TLS certificate validation/handshake errors."""
    reason = exc.reason if isinstance(exc, urllib.error.URLError) else exc
    return isinstance(reason, (ssl.SSLError, ssl.CertificateError))


def _windows_native_download(url: str, target: Path, timeout: int = 150) -> None:
    """Download with the Windows trusted certificate store, keeping TLS validation enabled.

    PowerShell follows PT2VHF's HTTPS transfers without redirects using Windows/.NET trust. It does
    not disable verification or accept untrusted certificates. Caller verifies
    release metadata, byte length and site SHA-256 after download.
    """
    if sys.platform != "win32":
        raise RuntimeError("O download TLS nativo está disponível somente no Windows.")
    quoted_url = url.replace("'", "''")
    quoted_path = str(target).replace("'", "''")
    script = (
        "$ErrorActionPreference='Stop';"
        "[Net.ServicePointManager]::SecurityProtocol=[Net.SecurityProtocolType]::Tls12;"
        "Invoke-WebRequest -UseBasicParsing -Uri '" + quoted_url + "' "
        "-OutFile '" + quoted_path + "' -MaximumRedirection 0 "
        "-TimeoutSec " + str(int(timeout)) + " "
        "-Headers @{'User-Agent'='" + USER_AGENT + "'};"
    )
    encoded = base64.b64encode(script.encode("utf-16-le")).decode("ascii")
    try:
        result = subprocess.run(
            ["powershell.exe", "-NoProfile", "-NonInteractive", "-EncodedCommand", encoded],
            capture_output=True,
            check=False,
            timeout=int(timeout) + 15,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
    except (OSError, subprocess.TimeoutExpired) as exc:
        raise RuntimeError(
            "O download HTTPS com os certificados do Windows não respondeu. "
            "Verifique relógio, atualizações de certificados raiz, proxy e antivírus."
        ) from exc
    if result.returncode != 0 or not target.is_file():
        stderr = result.stderr.decode("utf-8", errors="replace")[-700:]
        diag.log_event(
            "update_download_windows_tls_failed",
            exit_code=result.returncode,
            stderr=stderr,
        )
        raise RuntimeError(
            "Falha de certificado HTTPS/TLS também ao usar os certificados do Windows. "
            "Não foi ignorada a validação de segurança. "
            "Verifique data/hora, certificados raiz, proxy ou inspeção HTTPS; "
            "como alternativa, acesse www.pt2vhf.com/aprs pelo navegador."
        )


def _set_progress(**values: Any) -> None:
    with _progress_lock:
        _download_progress.update(values)


def download_progress() -> dict[str, Any]:
    with _progress_lock:
        data = dict(_download_progress)
    total = int(data.get("total") or 0)
    data["percent"] = min(100, int(int(data.get("received") or 0) * 100 / total)) if total > 0 else 0
    return data


def download_asset(version: str, asset: dict[str, Any]) -> dict[str, Any]:
    url = str(asset.get("url") or "").strip()
    name = str(asset.get("name") or "").strip()
    if not release_check.is_official_asset(url, name):
        raise ValueError("Pacote de atualização fora do domínio www.pt2vhf.com.")
    if not name:
        raise ValueError("A Release não informou um arquivo compatível com esta plataforma.")

    UPDATE_DIR.mkdir(parents=True, exist_ok=True)
    # v2.0.12 (Windows): cada download numa pasta nova em %TEMP%, como no SAT Tool; o
    # apply-update.ps1 é copiado para ela e roda de lá.
    folder = Path(tempfile.mkdtemp(prefix="pt2vhf_aprs_update_")) if sys.platform == "win32" else UPDATE_DIR
    target = folder / name
    temp = target.with_suffix(target.suffix + ".download")
    # Repetir o download nunca cria cópias "(1)", "(2)" etc. O temporário
    # anterior é descartado e o nome oficial da Release é sempre reutilizado.
    temp.unlink(missing_ok=True)
    digest = hashlib.sha256()
    expected_size = int(asset.get("size") or 0)
    expected = str(asset.get("digest") or "").strip().lower()
    if expected_size <= 0 or not expected.startswith("sha256:") or not release_check.HASH_RE.fullmatch(expected[7:]):
        raise ValueError("Atualização sem tamanho e SHA-256 obrigatórios.")

    diag.log_event(
        "update_download_started",
        current_version=__version__,
        target_version=str(version).lstrip("vV"),
        asset=name,
        mode=current_update_mode(),
        url=url,
        target=str(target),
        expected_size=expected_size,
    )

    _set_progress(active=True, version=str(version).lstrip("vV"), received=0, total=expected_size)
    try:
        req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
        try:
            with urllib.request.build_opener(release_check.NoRedirect(), release_check.https_handler()).open(req, timeout=45) as response, temp.open("wb") as out:
                if response.geturl() != url:
                    raise ValueError("Redirecionamento do download não permitido.")
                announced = int(response.headers.get("Content-Length") or expected_size)
                if announced != expected_size:
                    raise ValueError("Tamanho do pacote diverge do manifesto do site.")
                received = 0
                while True:
                    chunk = response.read(1024 * 1024)
                    if not chunk:
                        break
                    received += len(chunk)
                    if received > expected_size:
                        raise ValueError("Pacote excede o tamanho publicado.")
                    out.write(chunk)
                    digest.update(chunk)
                    with _progress_lock:
                        _download_progress["received"] += len(chunk)
        except Exception as exc:
            if sys.platform != "win32" or not _is_tls_certificate_error(exc):
                raise
            # A certificate failure in Python must not disable HTTPS checks.
            # Windows may have a valid enterprise/system CA that the bundled
            # Python runtime cannot see. Reuse the native trusted store.
            temp.unlink(missing_ok=True)
            diag.log_event(
                "update_download_windows_tls_fallback",
                reason=type(exc).__name__,
                asset=name,
            )
            _windows_native_download(url, temp)
            _set_progress(received=expected_size)
            with temp.open("rb") as downloaded:
                for chunk in iter(lambda: downloaded.read(1024 * 1024), b""):
                    digest.update(chunk)

        actual_size = temp.stat().st_size
        if expected_size > 0 and actual_size != expected_size:
            raise ValueError(
                f"Tamanho inesperado da atualização: recebido {actual_size} bytes; esperado {expected_size}."
            )

        sha256 = digest.hexdigest()
        if sha256.lower() != expected[7:]:
            raise ValueError("O SHA-256 da atualização baixada não corresponde ao publicado no site PT2VHF.")

        # No Windows, remover explicitamente o pacote antigo torna a semântica
        # de sobrescrita inequívoca antes do replace atômico do novo download.
        target.unlink(missing_ok=True)
        temp.replace(target)
        if target.suffix.lower() == ".appimage":
            target.chmod(target.stat().st_mode | 0o111)

        payload = {
            "version": str(version).lstrip("vV"),
            "asset_name": name,
            "path": str(target),
            "sha256": sha256,
            "expected_digest": expected or None,
            "mode": current_update_mode(),
            "downloaded_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            "current_executable": str(_current_executable_path()),
            "current_bundle": str(_current_macos_bundle() or ""),
            "pid": os.getpid(),
        }
        PENDING_FILE.write_text(json.dumps(payload, indent=2, ensure_ascii=False), encoding="utf-8")
        diag.log_event(
            "update_download_validated",
            target_version=payload["version"],
            asset=name,
            sha256=sha256,
            size=actual_size,
            path=str(target),
        )
        return payload
    except Exception:
        temp.unlink(missing_ok=True)
        raise
    finally:
        _set_progress(active=False)


def _portable_backup_path(executable: Path | None = None) -> Path:
    # v2.0.12: o apply-update.ps1 guarda o EXE portátil anterior ao lado, como <nome>.exe.previous.
    exe = (executable or _current_executable_path()).resolve()
    return exe.with_name(exe.name + ".previous")


def rollback_available() -> dict[str, Any] | None:
    if sys.platform != "win32":
        return None
    exe = _current_executable_path()
    backup = _portable_backup_path(exe)
    if backup.is_file():
        return {"path": str(backup), "current": str(exe)}
    return None


def _ps_quote(value: str | Path) -> str:
    return "'" + str(value).replace("'", "''") + "'"


def _prepare_linux_tar(pending: dict[str, Any]) -> Path:
    source = Path(str(pending["path"])).resolve()
    stage = UPDATE_DIR / f"stage-{pending['version']}"
    if stage.exists():
        shutil.rmtree(stage, ignore_errors=True)
    stage.mkdir(parents=True, exist_ok=True)
    with tarfile.open(source, "r:gz") as archive:
        archive.extractall(stage, filter="data")
    architecture = "arm64" if _machine() == "arm64" else "x86_64"
    candidates = sorted(
        path for path in stage.glob(f"PT2VHF_APRS_Client_Linux_{architecture}_v*")
        if path.is_file() and not path.is_symlink()
    )
    if len(candidates) != 1:
        raise ValueError(
            f"O pacote Linux TAR.GZ não contém exatamente um executável {architecture}."
        )
    candidate = candidates[0]
    candidate.chmod(candidate.stat().st_mode | 0o111)
    return candidate


def _write_posix_helper(pending: dict[str, Any]) -> Path:
    mode = str(pending.get("mode") or current_update_mode())
    downloaded = Path(str(pending["path"])).resolve()
    current = Path(str(pending.get("current_executable") or _current_executable_path())).resolve()
    pid = int(pending.get("pid") or os.getpid())
    script = UPDATE_DIR / "apply_update.sh"
    pending_file = PENDING_FILE.resolve()
    lock_file = UPDATE_LOCK_FILE.resolve()
    log = APPLY_LOG.resolve()
    ready_file = HELPER_READY_FILE.resolve()

    q = shlex.quote
    lines = [
        "#!/usr/bin/env bash",
        "set -e",
        f"pid={pid}",
        f"log={q(str(log))}",
        f"pending={q(str(pending_file))}",
        f"lockfile={q(str(lock_file))}",
        f"ready={q(str(ready_file))}",
        "logmsg(){ printf '%s %s\\n' \"$(date -Iseconds)\" \"$1\" >> \"$log\"; }",
        "printf '%s\\n' \"$$\" > \"$ready\"",
        "logmsg 'updater helper started'",
        "for _ in $(seq 1 32); do",
        "  if ! kill -0 \"$pid\" 2>/dev/null; then break; fi",
        "  sleep 0.25",
        "done",
        "if kill -0 \"$pid\" 2>/dev/null; then logmsg 'forcing previous process to stop'; kill -TERM \"$pid\" 2>/dev/null || true; sleep 1; fi",
        "if kill -0 \"$pid\" 2>/dev/null; then kill -KILL \"$pid\" 2>/dev/null || true; fi",
        "sleep 0.4",
    ]

    if mode == "linux-appimage":
        destination = current.parent / downloaded.name
        backup = current.parent / "PT2VHF_APRS_Client_previous.AppImage"
        lines += [
            f"current={q(str(current))}",
            f"downloaded={q(str(downloaded))}",
            f"destination={q(str(destination))}",
            f"backup={q(str(backup))}",
            'if [ -f "$current" ]; then cp -f "$current" "$backup"; fi',
            'if [ "$current" != "$destination" ]; then rm -f "$current"; fi',
            'mv -f "$downloaded" "$destination"',
            'chmod +x "$destination"',
            'rm -f "$pending" "$lockfile"',
            "logmsg 'AppImage update installed'",
            'nohup "$destination" >/dev/null 2>&1 &',
        ]
    elif mode == "linux-deb":
        relaunch = "/usr/local/bin/pt2vhf-aprs-client"
        if hasattr(os, "geteuid") and os.geteuid() == 0:
            install_cmd = f"dpkg -i {q(str(downloaded))}"
        else:
            install_cmd = f"pkexec dpkg -i {q(str(downloaded))}"
        lines += [
            f"downloaded={q(str(downloaded))}",
            install_cmd,
            'rm -f "$pending" "$lockfile"',
            "logmsg 'DEB update installed'",
            f"nohup {q(relaunch)} >/dev/null 2>&1 &",
        ]
    elif mode == "linux-tar":
        staged = _prepare_linux_tar(pending)
        destination = current.parent / staged.name
        backup = current.parent / "PT2VHF_APRS_Client_Linux_previous"
        lines += [
            f"current={q(str(current))}",
            f"staged={q(str(staged))}",
            f"destination={q(str(destination))}",
            f"backup={q(str(backup))}",
            'if [ -f "$current" ]; then cp -f "$current" "$backup"; fi',
            'if [ "$current" != "$destination" ]; then rm -f "$current"; fi',
            'mv -f "$staged" "$destination"',
            'chmod +x "$destination"',
            'rm -f "$pending" "$lockfile"',
            "logmsg 'Linux TAR update installed'",
            'nohup "$destination" >/dev/null 2>&1 &',
        ]
    elif mode == "macos-dmg":
        bundle_text = str(pending.get("current_bundle") or "").strip()
        if not bundle_text:
            raise ValueError("Não foi possível localizar o aplicativo .app atual para atualização.")
        target = Path(bundle_text).resolve()
        user_target = Path.home() / "Applications" / target.name
        mount = UPDATE_DIR / f"mount-{pending['version']}"
        lines += [
            f"dmg={q(str(downloaded))}",
            f"target={q(str(target))}",
            f"user_target={q(str(user_target))}",
            f"mount={q(str(mount))}",
            'rm -rf "$mount"; mkdir -p "$mount"',
            'hdiutil attach "$dmg" -nobrowse -readonly -mountpoint "$mount" >/dev/null',
            "source_app=\"$(find \"$mount\" -maxdepth 1 -name '*.app' -print -quit)\"",
            'if [ -z "$source_app" ]; then hdiutil detach "$mount" >/dev/null 2>&1 || true; logmsg "DMG has no app bundle"; exit 3; fi',
            'dest="$target"',
            'if [ ! -w "$(dirname "$target")" ]; then mkdir -p "$(dirname "$user_target")"; dest="$user_target"; fi',
            'backup="${dest%.app} previous.app"',
            'rm -rf "$backup"',
            'if [ -d "$dest" ]; then /usr/bin/ditto "$dest" "$backup"; fi',
            'rm -rf "$dest"',
            '/usr/bin/ditto "$source_app" "$dest"',
            'hdiutil detach "$mount" >/dev/null 2>&1 || true',
            'rm -f "$pending" "$lockfile"',
            "logmsg 'macOS update installed'",
            'open "$dest"',
        ]
    else:
        raise ValueError(f"Modo de atualização não suportado: {mode}")

    script.write_text("\n".join(lines) + "\n", encoding="utf-8")
    script.chmod(0o700)
    return script


def _wait_for_helper_ready(process: subprocess.Popen, timeout: float = 12.0) -> bool:
    deadline = time.monotonic() + max(1.0, float(timeout))
    while time.monotonic() < deadline:
        if HELPER_READY_FILE.exists():
            return True
        if process.poll() is not None:
            return False
        time.sleep(0.1)
    return HELPER_READY_FILE.exists()


# --------------------------------------------------------------------------------------------
# v2.0.12: Windows no padrão do PT2VHF SAT Tool v1.10.2 (apply-update.ps1 + Setup /OTA)
# --------------------------------------------------------------------------------------------

_PORTABLE_RE = re.compile(r"^PT2VHF_APRS_Client_Portable_(x64|ARM64)_v(\d+\.\d+\.\d+)$", re.IGNORECASE)


def _temp_dir(temp_dir: Path | None = None) -> Path:
    return Path(temp_dir or tempfile.gettempdir())


def versioned_portable_target(exe: Path, version: str) -> Path | None:
    """O EXE portátil leva a versão no nome. Depois de um OTA que copiou a versão nova por cima do
    arquivo antigo (…_v2.0.11.exe com a 2.0.12 dentro), devolve o nome certo; senão None."""
    match = _PORTABLE_RE.match(exe.stem)
    if not match or match.group(2) == version:
        return None
    return exe.with_name(f"PT2VHF_APRS_Client_Portable_{match.group(1)}_v{version}{exe.suffix}")


def rename_portable_to_version(version: str = __version__, exe_path: Path | None = None) -> Path | None:
    """Renomeia o próprio EXE portátil (o Windows permite renomear um EXE em execução). Falhas são ignoradas."""
    if exe_path is None and not (sys.platform == "win32" and _is_frozen()):
        return None
    exe = (exe_path or Path(sys.executable)).resolve()
    target = versioned_portable_target(exe, version)
    if target is None or target.exists():
        return None
    try:
        exe.rename(target)
    except OSError:
        return None
    try:
        diag.log_event("portable_renamed_to_version", old=exe.name, new=target.name)
    except Exception:
        pass
    return target


def updater_script_path() -> Path:
    """apply-update.ps1 dentro do pacote (PyInstaller) ou do repositório."""
    base = Path(getattr(sys, "_MEIPASS", Path(__file__).resolve().parents[1]))
    return base / "scripts" / "apply-update.ps1"


def update_script_args(helper: Path, *, pid: int, package: Path, destination: Path, exe: Path,
                       portable: bool, version: str = "") -> list[str]:
    """Linha de comando do apply-update.ps1."""
    root = Path(os.environ.get("SYSTEMROOT", r"C:\Windows"))
    return [str(root / "System32" / "WindowsPowerShell" / "v1.0" / "powershell.exe"),
            "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", str(helper),
            "-WaitPid", str(pid), "-Package", str(package), "-Destination", str(destination),
            "-Executable", str(exe), "-Mode", "Portable" if portable else "Setup", "-Version", str(version)]


def helper_creation_flags(breakaway: bool = True) -> int:
    """Console OCULTO (CREATE_NO_WINDOW) e grupo próprio; nunca DETACHED_PROCESS.

    No SAT Tool, aberto por um app sem console como DETACHED_PROCESS e sem entrada/saída válidas,
    o powershell.exe saía antes de rodar a 1ª linha ("baixou, fechou e não instalou").
    """
    flags = 0x00000200 | 0x08000000  # CREATE_NEW_PROCESS_GROUP | CREATE_NO_WINDOW
    if breakaway:
        flags |= 0x01000000  # CREATE_BREAKAWAY_FROM_JOB
    return flags


def start_update_helper(args: list[str], workdir: Path, temp_dir: Path | None = None, popen=None) -> int:
    """Abre o atualizador como processo independente; stdout/stderr vão para %TEMP% (erros do PowerShell)."""
    popen = popen or subprocess.Popen
    out_path = _temp_dir(temp_dir) / WIN_HELPER_OUTPUT
    with open(out_path, "ab") as out:
        common = dict(stdin=subprocess.DEVNULL, stdout=out, stderr=subprocess.STDOUT, close_fds=True,
                      cwd=str(workdir))
        try:
            proc = popen(args, creationflags=helper_creation_flags(True), **common)
        except OSError:
            # Alguns ambientes proíbem sair do job: tenta sem CREATE_BREAKAWAY_FROM_JOB.
            proc = popen(args, creationflags=helper_creation_flags(False), **common)
    return int(proc.pid)


def mark_update_pending(version: str, temp_dir: Path | None = None) -> None:
    """Anota a atualização em andamento antes de fechar o app (diagnóstico na próxima abertura)."""
    try:
        (_temp_dir(temp_dir) / WIN_PENDING_NAME).write_text(
            json.dumps({"version": str(version), "at": time.time()}), encoding="utf-8")
    except OSError:
        pass


def recent_update_pending(temp_dir: Path | None = None, max_age: float = 600.0) -> bool:
    """True logo depois de um OTA (instância nova aberta pelo Setup): espera a cópia antiga largar o mutex."""
    try:
        data = json.loads((_temp_dir(temp_dir) / WIN_PENDING_NAME).read_text(encoding="utf-8"))
        return time.time() - float(data.get("at", 0)) < max_age
    except (OSError, ValueError, TypeError, AttributeError):
        return False


def check_pending_update(current_version: str = __version__, temp_dir: Path | None = None) -> tuple[str, list[str]] | None:
    """Atualização anotada que não deixou resultado: (versão alvo, últimas 8 linhas do log do atualizador).

    None quando nada estava pendente, quando passou de 2 dias ou quando a versão aberta já é a nova.
    O arquivo de pendência é removido.
    """
    folder = _temp_dir(temp_dir)
    path = folder / WIN_PENDING_NAME
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        path.unlink()
    except (OSError, ValueError):
        return None
    target = str(data.get("version", "")) if isinstance(data, dict) else ""
    try:
        at = float(data.get("at", 0))
    except (TypeError, ValueError):
        at = 0.0
    if not target or time.time() - at > 2 * 86400 or target == str(current_version):
        return None
    try:
        lines = (folder / WIN_HELPER_LOG).read_text(encoding="utf-8-sig", errors="replace").splitlines()[-8:]
    except OSError:
        lines = []
    return target, lines


def read_update_result(temp_dir: Path | None = None) -> tuple[str, str, str] | None:
    """Resultado da última atualização externa (status, versão, detalhe) e remove o arquivo."""
    path = _temp_dir(temp_dir) / WIN_RESULT_NAME
    try:
        lines = path.read_text(encoding="utf-8-sig", errors="replace").splitlines()
        path.unlink()
    except OSError:
        return None
    lines += ["", "", ""]
    return lines[0].strip(), lines[1].strip(), lines[2].strip()


def last_update_report(current_version: str = __version__, temp_dir: Path | None = None) -> dict[str, Any] | None:
    """O que mostrar na abertura seguinte a um OTA (uma vez só): concluída, falhou ou não terminou."""
    result = read_update_result(temp_dir)
    if result is None:
        pending = check_pending_update(current_version, temp_dir)
        if not pending:
            return None
        target, lines = pending
        return {"status": "incomplete", "version": target, "current_version": current_version,
                "log": lines, "page": MANUAL_DOWNLOAD_URL,
                "helper_log": "%TEMP%\\" + WIN_HELPER_LOG}
    check_pending_update(current_version, temp_dir)
    status, version, detail = result
    report = {"status": "ok" if status == "ok" else "error", "version": version or current_version,
              "current_version": current_version, "detail": detail, "page": MANUAL_DOWNLOAD_URL,
              "setup_log": "%TEMP%\\" + WIN_SETUP_LOG}
    try:
        diag.log_event("update_last_result", **{k: v for k, v in report.items() if k in ("status", "version", "detail")})
    except Exception:
        pass
    return report


def launch_windows_update(package: Path, *, version: str, mode: str | None = None,
                          script_path: Path | None = None, exe_path: Path | None = None) -> int:
    """Copia o apply-update.ps1 para a pasta do pacote e abre o atualizador. O app sai logo depois."""
    if sys.platform != "win32" or not _is_frozen():
        raise RuntimeError("Atualização local só é permitida nos EXEs Windows.")
    mode = str(mode or current_update_mode())
    package = Path(package).resolve()
    if package.suffix.lower() != ".exe" or not package.is_file():
        raise ValueError("Atualização requer pacote EXE verificado.")
    script = Path(script_path or updater_script_path())
    if not script.is_file():
        raise FileNotFoundError("Atualizador externo (apply-update.ps1) não incluído no pacote.")
    helper = package.parent / "apply-update.ps1"
    if helper.resolve() != script.resolve():
        shutil.copy2(script, helper)
    exe = (exe_path or _current_executable_path()).resolve()
    args = update_script_args(helper, pid=os.getpid(), package=package, destination=exe.parent, exe=exe,
                              portable=mode == "windows-portable", version=str(version))
    pid = start_update_helper(args, package.parent)
    mark_update_pending(str(version))
    diag.log_event("update_helper_launched", mode=mode, target_version=str(version), helper=str(helper),
                   helper_pid=pid, package=str(package))
    return pid


def launch_pending_update(force: bool = False) -> bool:
    if not force:
        cfg = db.get_config()
        if not bool(cfg.get("install_updates_on_exit")):
            return False
    pending = pending_update()
    if not pending:
        return False

    mode = str(pending.get("mode") or current_update_mode())
    if not install_supported(mode):
        raise ValueError("A instalação automática não é suportada neste ambiente.")

    UPDATE_DIR.mkdir(parents=True, exist_ok=True)

    if sys.platform == "win32":
        launch_windows_update(Path(str(pending["path"])), version=str(pending.get("version") or ""), mode=mode)
        return True

    HELPER_READY_FILE.unlink(missing_ok=True)
    helper = _write_posix_helper(pending)
    process = subprocess.Popen(
        ["/bin/bash", str(helper)],
        start_new_session=True,
        close_fds=True,
        stdin=subprocess.DEVNULL,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    if not _wait_for_helper_ready(process):
        diag.log_event(
            "update_helper_start_failed",
            mode=mode,
            target_version=pending.get("version"),
            helper=str(helper),
            helper_pid=process.pid,
            returncode=process.poll(),
        )
        try:
            process.terminate()
        except Exception:
            pass
        raise RuntimeError(
            "O atualizador auxiliar não iniciou corretamente."
            " A aplicação permanecerá aberta. Consulte update_apply.log/diagnostics.log."
        )

    diag.log_event(
        "update_helper_launched",
        mode=mode,
        target_version=pending.get("version"),
        helper=str(helper),
        helper_pid=process.pid,
        ready_file=str(HELPER_READY_FILE),
    )
    return True


_busy_check: Callable[[], str] | None = None


def register_busy_check(check: Callable[[], str] | None) -> None:
    """O app informa aqui o que é operação crítica (ex.: TNC transmitindo)."""
    global _busy_check
    _busy_check = check


def operation_busy() -> str:
    """Motivo para adiar o OTA automático, ou '' se o programa está livre."""
    check = _busy_check
    if check is None:
        return ""
    try:
        return str(check() or "")
    except Exception:
        return ""


def selftest_ota() -> bool:
    """Só para o CI: aplica o Setup de PT2VHF_SELFTEST_OTA pelo mesmo caminho do OTA e fecha o app.

    As variáveis saem do ambiente antes, para o programa reaberto (filho do Setup) não repetir o teste.
    """
    package = os.environ.pop("PT2VHF_SELFTEST_OTA", "")
    version = os.environ.pop("PT2VHF_SELFTEST_OTA_VERSION", __version__)
    os.environ.pop("PT2VHF_SELFTEST_OTA_DELAY_MS", None)
    if not package:
        return False
    diag.log_event("update_selftest_ota", package=package, version=version)
    launch_windows_update(Path(package), version=version)
    _request_exit_after(delay=0.5)
    return True


def download_and_install(version: str, asset: dict[str, Any]) -> dict[str, Any]:
    diag.log_event(
        "update_install_requested",
        current_version=__version__,
        target_version=str(version).lstrip("vV"),
        asset=str(asset.get("name") or ""),
        mode=current_update_mode(),
    )
    if not _update_operation_lock.acquire(blocking=False):
        raise RuntimeError("Já existe uma atualização em andamento.")
    lock_acquired = False
    helper_started = False
    try:
        _acquire_update_lock_file()
        lock_acquired = True
        mode = current_update_mode()
        if not install_supported(mode):
            raise ValueError("A instalação automática não é suportada nesta execução/plataforma.")
        payload = download_asset(version, asset)
        if not launch_pending_update(force=True):
            raise RuntimeError("Não foi possível iniciar o instalador auxiliar.")
        helper_started = True
        if sys.platform == "win32":
            # O apply-update.ps1 tem o próprio mutex (PT2VHF_APRS_Client_Updater); o lock local não fica para trás.
            _release_update_lock_file()
        _request_exit_after(delay=2.5)
        return {
            "ok": True,
            "version": payload["version"],
            "asset_name": payload["asset_name"],
            "sha256": payload["sha256"],
            "mode": payload["mode"],
            "message": "Atualização baixada e conferida (tamanho e SHA-256). O programa fecha, instala e abre de novo sozinho.",
        }
    except Exception as exc:
        diag.log_event("update_install_failed", target_version=version, error=str(exc))
        if lock_acquired and not helper_started:
            _release_update_lock_file()
        raise
    finally:
        _update_operation_lock.release()


def restore_windows_portable_backup() -> bool:
    if sys.platform != "win32":
        return False
    exe = _current_executable_path()
    backup = _portable_backup_path(exe)
    if not backup.is_file():
        return False
    rollback = UPDATE_DIR / "rollback_portable.ps1"
    pid = os.getpid()
    rollback.write_text(
        "$ErrorActionPreference='Stop'\n"
        f"$pidToWait={pid}\n"
        f"$current={_ps_quote(exe)}\n"
        f"$backup={_ps_quote(backup)}\n"
        "$deadline=(Get-Date).AddSeconds(8)\n"
        "while ((Get-Process -Id $pidToWait -ErrorAction SilentlyContinue) -and ((Get-Date) -lt $deadline)) { Start-Sleep -Milliseconds 250 }\n"
        "if (Get-Process -Id $pidToWait -ErrorAction SilentlyContinue) { Stop-Process -Id $pidToWait -Force -ErrorAction SilentlyContinue }\n"
        "Start-Sleep -Milliseconds 400\n"
        "Copy-Item -LiteralPath $backup -Destination $current -Force\n"
        "Start-Process -FilePath $current\n",
        encoding="utf-8",
    )
    # v2.0.12: console oculto e saída em arquivo, como o apply-update.ps1 (nunca DETACHED_PROCESS).
    start_update_helper(
        ["powershell.exe", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", str(rollback)],
        UPDATE_DIR,
    )
    _request_exit_after()
    return True
