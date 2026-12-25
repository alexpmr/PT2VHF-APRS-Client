"""Regression tests for Windows Portable, notification tray and scheduled UX."""
from __future__ import annotations

import importlib.util
from pathlib import Path

import pytest

from pt2vhf_aprs import updater

ROOT = Path(__file__).resolve().parents[1]


def read(path: str) -> str:
    return (ROOT / path).read_text(encoding="utf-8")


def test_windows_tray_badge_and_ready_signal_are_independent():
    source = read("windows_app.py")
    assert "def _make_tray_image()" in source
    assert 'd.text((x, y), "APRS"' in source
    assert "tray_icon_generation_failed" in source
    assert "tray_icon_resource_failed" in source
    assert "source=\"drawn_aprs_badge\"" in source
    assert "def _mark_updated_instance_ready()" in source
    assert '"embedded_window_create_failed"' in source
    assert 'netfx_failure=netfx_failure' in source
    assert 'if os.name == "nt" and not netfx_failure' in source
    assert "update_ready.flag" in source
    assert "update_relaunch_confirmed" in source
    assert source.index("if not _wait_for_server():") < source.index("_mark_updated_instance_ready()",
                      source.index("def main()"))


def test_scheduled_messages_modal_retains_service_independence():
    html = read("pt2vhf_aprs/templates/index.html")
    js = read("pt2vhf_aprs/static/js/app.js")
    css = read("pt2vhf_aprs/static/css/app.css")
    assert 'id="scheduledMessagesPanel" class="scheduled-messages-panel hidden" role="dialog" aria-modal="true"' in html
    assert 'id="scheduledMessageForm" class="scheduled-editor hidden"' in html
    assert 'id="scheduledRecipientGroupsEditor" class="recipient-groups-card hidden"' in html
    assert 'id="manageRecipientGroupsButton"' in html
    assert "document.body.appendChild(scheduledDialog)" in js
    assert "function confirmScheduleDiscard()" in js
    assert "function closeScheduledModal()" in js
    assert "function showScheduledEditor()" in js
    assert "event.key === 'Escape'" in js
    assert "scheduledFocusBeforeOpen" in js
    assert "document.body.classList.remove('scheduled-modal-open')" in js
    assert ".scheduled-messages-panel {" in css
    assert "position: fixed" in css
    assert "scheduled-modal-open" in css
    # Preserved message scheduler endpoints, unaffected by UI closing.
    assert "/api/messages/scheduled" in js
    assert 'state.scheduledPanelOpen = false' in js


def test_packaged_windows_sources_must_have_icon_and_python_tray():
    modern = read("windows/PT2VHF_APRS_Client.spec")
    portable = read("windows/PT2VHF_APRS_Client_Portable.spec")
    for script in (modern, portable):
        assert "app_icon.ico" in script
        assert "'windows'" in script
    current_version = read("VERSION").strip()
    assert f'__version__ = "{current_version}"' in read("pt2vhf_aprs/__init__.py")
