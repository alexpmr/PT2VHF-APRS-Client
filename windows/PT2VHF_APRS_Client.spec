# -*- mode: python ; coding: utf-8 -*-
from pathlib import Path
from PyInstaller.utils.hooks import collect_submodules, collect_data_files

ROOT = Path(SPECPATH).parent
hiddenimports = collect_submodules('aprslib') + collect_submodules('webview')
# Raízes de CA para o HTTPS (tls.py): sem isso o Python empacotado pode não achar
# os certificados do sistema (macOS) e falhar com CERTIFICATE_VERIFY_FAILED.
hiddenimports += ['certifi']
certifi_datas = collect_data_files('certifi')
webview_datas = collect_data_files('webview')

a = Analysis(
    [str(ROOT / 'windows_app.py')],
    pathex=[str(ROOT)],
    binaries=[],
    datas=[
        (str(ROOT / 'pt2vhf_aprs' / 'templates'), 'pt2vhf_aprs/templates'),
        (str(ROOT / 'pt2vhf_aprs' / 'static'), 'pt2vhf_aprs/static'),
        (str(ROOT / 'pt2vhf_aprs' / 'data'), 'pt2vhf_aprs/data'),
        (str(ROOT / 'VERSION'), '.'),
        (str(ROOT / 'windows' / 'app_icon.ico'), 'windows'),
        # v2.0.12: atualizador externo do OTA no Windows (copiado para a pasta do download antes de rodar).
        (str(ROOT / 'scripts' / 'apply-update.ps1'), 'scripts'),
        *webview_datas,
        *certifi_datas,
    ],
    hiddenimports=hiddenimports,
    hookspath=[],
    hooksconfig={},
    runtime_hooks=[],
    excludes=[],
    noarchive=False,
    optimize=0,
)
pyz = PYZ(a.pure)

exe = EXE(
    pyz,
    a.scripts,
    [],
    exclude_binaries=True,
    name='PT2VHF_APRS_Client',
    debug=False,
    bootloader_ignore_signals=False,
    strip=False,
    upx=False,  # UPX dispara falso positivo em antivírus (Norton IDP.HELU)
    console=False,
    disable_windowed_traceback=False,
    argv_emulation=False,
    target_arch=None,
    codesign_identity=None,
    entitlements_file=None,
    version=str(ROOT / 'windows' / 'version_info.txt'),
    icon=str(ROOT / 'windows' / 'app_icon.ico'),
)

coll = COLLECT(
    exe,
    a.binaries,
    a.datas,
    strip=False,
    upx=False,  # UPX dispara falso positivo em antivírus (Norton IDP.HELU)
    upx_exclude=[],
    name='PT2VHF_APRS_Client',
)
