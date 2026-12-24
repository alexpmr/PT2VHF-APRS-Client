"""Estações do próprio indicativo sempre chegam pelo APRS-IS (como no Android 1.7)."""
from pt2vhf_aprs.aprs_service import NO_POSITION_FILTER_WARNING, login_filter, own_stations_filter


def test_own_stations_filter_uses_base_call_and_wildcard():
    assert own_stations_filter({"callsign": "pt2vhf-9"}) == "b/PT2VHF/PT2VHF-*"
    assert own_stations_filter({"callsign": ""}) == ""
    assert own_stations_filter({"callsign": "N0CALL!"}) == ""


def test_login_filter_appends_own_stations_to_user_filter():
    cfg = {"callsign": "PT2VHF", "aprs_filter": "r/4000", "latitude": -15.8, "longitude": -47.9}
    assert login_filter(cfg) == ("r/-15.80000/-47.90000/4000 b/PT2VHF/PT2VHF-*", "")
    cfg["aprs_filter"] = "p/PT b/PT2VHF/PT2VHF-*"
    assert login_filter(cfg) == ("p/PT b/PT2VHF/PT2VHF-*", "")
    cfg["aprs_filter"] = ""
    assert login_filter(cfg) == ("b/PT2VHF/PT2VHF-*", "")


def test_login_filter_without_position_keeps_own_stations_and_warns():
    cfg = {"callsign": "PT2VHF", "aprs_filter": "r/4000", "latitude": None, "longitude": None}
    assert login_filter(cfg) == ("b/PT2VHF/PT2VHF-*", NO_POSITION_FILTER_WARNING)
