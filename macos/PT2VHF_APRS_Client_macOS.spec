# -*- mode: python ; coding: utf-8 -*-
from pathlib import Path
import os
from PyInstaller.utils.hooks import collect_submodules, collect_data_files

ROOT = Path(SPECPATH).parent
VERSION = (ROOT / 'VERSION').read_text(encoding='utf-8').strip()
hiddenimports = collect_submodules('aprslib') + collect_submodules('webview')
# Raízes de CA para o HTTPS (tls.py): sem isso o Python empacotado pode não achar
# os certificados do sistema (macOS) e falhar com CERTIFICATE_VERIFY_FAILED.
hiddenimports += ['certifi']
# TNC KISS por Bluetooth LE (LoRa APRS): o bleak escolhe o backend CoreBluetooth em tempo de execução.
hiddenimports += collect_submodules('bleak')
certifi_datas = collect_data_files('certifi')
webview_datas = collect_data_files('webview')

# Dire Wolf embutido (macos/build_direwolf.sh): vai em <app>/Contents/Frameworks/direwolf/.
direwolf_bin = ROOT / 'build-direwolf' / 'out' / 'direwolf'
direwolf_binaries = [(str(direwolf_bin), 'direwolf')] if direwolf_bin.is_file() else []
direwolf_datas = [(str(ROOT / 'build-direwolf' / 'out' / 'DIREWOLF_LICENSE.txt'), 'direwolf')] if direwolf_bin.is_file() else []

a = Analysis(
    [str(ROOT / 'macos_app.py')],
    pathex=[str(ROOT)],
    binaries=direwolf_binaries,
    datas=[
        (str(ROOT / 'pt2vhf_aprs' / 'templates'), 'pt2vhf_aprs/templates'),
        (str(ROOT / 'pt2vhf_aprs' / 'static'), 'pt2vhf_aprs/static'),
        (str(ROOT / 'pt2vhf_aprs' / 'data'), 'pt2vhf_aprs/data'),
        (str(ROOT / 'VERSION'), '.'),
        *webview_datas,
        *certifi_datas,
        *direwolf_datas,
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
    upx=False,
    console=False,
    disable_windowed_traceback=False,
    argv_emulation=False,
    target_arch=None,
    codesign_identity=None,
    entitlements_file=None,
)

coll = COLLECT(
    exe,
    a.binaries,
    a.datas,
    strip=False,
    upx=False,
    upx_exclude=[],
    name='PT2VHF_APRS_Client',
)

app = BUNDLE(
    coll,
    name='PT2VHF APRS Client.app',
    icon=str(ROOT / 'macos' / 'app_icon.icns'),
    bundle_identifier='br.com.pt2vhf.aprsclient',
    version=VERSION,
    info_plist={
        **({'LSMinimumSystemVersion': '10.15.0'} if os.environ.get('PT2VHF_MACOS_LEGACY') == '1' else {}),
        'NSHighResolutionCapable': True,
        # O Dire Wolf embutido lê o áudio do rádio pela placa de som (entrada = "microfone" para o macOS).
        'NSMicrophoneUsageDescription': 'O PT2VHF APRS Client usa a entrada de áudio para receber pacotes APRS do rádio pelo modem embutido (Dire Wolf).',
        'NSBluetoothAlwaysUsageDescription': 'O PT2VHF APRS Client usa o Bluetooth para conectar a TNCs KISS, como rádios LoRa APRS.',
        'NSLocationWhenInUseUsageDescription': 'O PT2VHF APRS Client pode usar sua localização para preencher as coordenadas da estação quando você solicitar.',
    },
)
