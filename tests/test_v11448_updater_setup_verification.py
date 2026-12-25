"""#103 / v2.0.12: compatibilidade com o atualizador CMD das versões até a 2.0.11.

Desde a 2.0.12 o OTA do Windows é o apply-update.ps1 (ver test_v2012_ota.py). Quem ainda está na 2.0.11
atualiza com o helper CMD antigo, que roda o Setup novo e espera a instância nova gravar o marcador
"ready version=X pid=Y": a 2.0.12 continua gravando esse marcador.
"""


def test_marker_format_matches_helper_check():
    # windows_app._mark_updated_instance_ready grava "ready version=X pid=Y";
    # o helper procura "version=X " (com espaço) para não aceitar 1.14.480.
    from pathlib import Path
    source = (Path(__file__).resolve().parents[1] / "windows_app.py").read_text(encoding="utf-8")
    assert '"ready version={} pid={}' in source
