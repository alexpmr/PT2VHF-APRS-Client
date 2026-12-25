__version__ = "2.0.12"
# v2.0.12: data em que esta versão foi gerada; aparece entre parênteses ao lado do número da versão.
# Atualizar junto com __version__ (o tools/apply_release_* confere com a data do CHANGELOG).
__build_date__ = "2026-12-25"
APP_TOCALL = "APZVHF"

# A topologia RF espaço-temporal (spacetime_topology.py) é ligada
# explicitamente ao final de database.py; importar database aqui garante a
# ordem correta de inicialização dos dois módulos.
from . import database as _database  # noqa: E402,F401
