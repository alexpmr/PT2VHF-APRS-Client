# Third-party notices

PT2VHF APRS Client contains or depends on third-party Open Source Software.

The MIT License in [LICENSE](LICENSE) applies to source code authored for this project. It does **not** relicense third-party components.

## Important distribution note

The Windows build currently bundles `aprslib`, which is published under **GNU GPL v2**.

Because that dependency is included in the distributed application, Windows releases must be distributed in a way that complies with the applicable GPLv2 obligations. The project must not describe the complete bundled Windows executable as "MIT-only".

The project's own MIT-licensed source remains MIT-licensed; GPL-covered third-party code retains its GPL terms.

## Principal dependencies

| Component | Purpose | License |
| --- | --- | --- |
| aprslib | APRS packet parsing | GNU GPL v2 |
| Flask | Local web application framework | BSD-3-Clause |
| Waitress | Local WSGI server | ZPL-2.1 |
| pystray | Windows system-tray integration | LGPL-3.0-or-later |
| Pillow | Tray/icon image handling | HPND |
| PyInstaller | Windows packaging tool | GPLv2 with bootloader/bundling exception |
| Leaflet | Interactive map client | BSD-2-Clause |
| OpenStreetMap | Map data / tile service | See OpenStreetMap attribution and service terms |
| Noto Sans Thai (`pt2vhf_aprs/static/fonts`) | Thai script font for the Thai interface | SIL Open Font License 1.1 |
| Dire Wolf 1.8.1 (macOS build only, separate program in `Contents/Frameworks/direwolf/`) | Built-in AFSK sound-card modem, started by the app | GNU GPL v2 (source shipped in the DMG under `third_party/`; only change: KISS/AGW ports bind to 127.0.0.1) |
| PortAudio 19.7.0 (statically linked into Dire Wolf on macOS) | Audio input/output for the built-in modem | MIT-style PortAudio license |
| hidapi 0.14.0 (statically linked into Dire Wolf on macOS) | CM108/CM119 sound-card GPIO PTT | BSD-3-Clause (chosen from its BSD/GPLv3/original options) |
| bleak (macOS build) | Bluetooth LE KISS TNC (LoRa APRS) | MIT |
| APRS Device Identification (`aprsorg/aprs-deviceid`) | TOCALL-to-software/device identification database | CC BY-SA 2.0 |

This list focuses on principal direct dependencies. Transitive Python dependencies retain their own licenses.

## Map services

The application can request map tiles or overlays from third-party services at runtime. Those services are not bundled with the application and retain their own attribution, acceptable-use and availability terms.

Current selectable map sources include **OpenStreetMap**, **OpenTopoMap**, **CyclOSM**, **Humanitarian OpenStreetMap / HOT**, **OpenStreetMap Deutschland (OSM.DE)**, **ÖPNVKarte** and **Esri World Imagery**. The Light and Dark modes in v1.8.1 use the standard OpenStreetMap raster tiles with local visual filters and do not use a separate keyed tile provider.

The **Relief cutoff** overlay uses Terrarium-format elevation data obtained at runtime through the application's local proxy. The **Weather** overlay uses RainViewer metadata/tiles when enabled.

Users and redistributors should preserve the attribution rendered in the map and respect each upstream service's usage policy. None of the default map modes introduced in v1.8.1 requires an API key.

## Source availability

The project source and build scripts are published at:

https://github.com/alexpmr/PT2VHF-APRS-Client

Third-party source code and license texts are available from the respective upstream projects.

Before each public binary release, dependency changes should be reviewed so this notice remains accurate.


## APRS Device Identification database

The application includes an offline snapshot derived from the **APRS Device Identification** database maintained at:

https://github.com/aprsorg/aprs-deviceid

The database is licensed under **Creative Commons Attribution-ShareAlike 2.0 (CC BY-SA 2.0)**. The bundled snapshot (refreshed weekly from aprs-deviceid.aprsfoundation.org when automatic update checks are enabled) is used only to resolve APRS TOCALL and Mic-E identifiers to friendly software/device names. The local experimental identifier `APZVHF` for PT2VHF APRS Client is a project-specific override and is not represented as an official upstream allocation.
