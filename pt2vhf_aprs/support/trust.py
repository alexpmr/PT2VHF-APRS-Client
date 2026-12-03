"""Âncoras de confiança e limites do PT2VHF Support.

Tudo neste arquivo é fixo no aplicativo: nada aqui é lido da rede, do cache ou de preferências.
A configuração remota não tem como alterar chaves confiáveis, chaves revogadas, endereços
permitidos, o algoritmo ou estes limites.

Rotação de chave: publique uma versão do app com a chave nova acrescentada a ``TRUSTED_KEYS``;
depois que ela estiver distribuída, passe a assinar com a nova e, na versão seguinte, mova a
antiga para ``REVOKED_KEY_IDS``. Ver docs/support/KEY_MANAGEMENT.md no PT2VHF Mesh Analyzer.
"""
from __future__ import annotations

# Onde a configuração assinada é publicada (arquivos estáticos na Hostinger).
CONFIG_URL = "https://www.pt2vhf.com/api/support.json"
SIGNATURE_URL = CONFIG_URL + ".sig"

# Único algoritmo aceito. Não há negociação nem escolha pelo arquivo recebido.
ALGORITHM = "ed25519"

# key_id -> chave pública Ed25519 crua (32 bytes) em Base64. O key_id são os 16 primeiros
# dígitos hexadecimais do SHA-256 da chave pública (``pt2vhf_support_signer.py pubkey``).
#
# Chave de produção criada pelo mantenedor em 2026-12-02, fora deste repositório. Aqui fica só
# a parte pública; a privada nunca entra no repositório, no site nem no CI. Se este dicionário
# ficar vazio, o app não consulta a rede e mostra as contribuições como indisponíveis. Nunca
# coloque aqui uma chave de teste.
TRUSTED_KEYS: dict[str, str] = {
    "c166fd0e203c8a4c": "wq5Jb4iLSJ4G1O1eb8aH+rUFa2HTVQFMLYbb8PUE9GQ=",
}

# key_id de chaves que deixaram de valer, mesmo que ainda constem acima ou em caches antigos.
REVOKED_KEY_IDS: frozenset[str] = frozenset()

# Destinos que o app pode abrir. A comparação é pelo nome exato do servidor.
SITE_URL = "https://www.pt2vhf.com"
GITHUB_SPONSORS_URL = "https://github.com/sponsors/alexpmr"
# Endereço do projeto no Buy Me a Coffee, confirmado pelo mantenedor em 2026-12-02. É o único
# aceito: configuração assinada que aponte para outra página desse serviço é recusada. Se ficar
# vazio, qualquer configuração que habilite esse meio é recusada.
BUYMEACOFFEE_URL = "https://buymeacoffee.com/pt2vhf"
BUYMEACOFFEE_HOSTS = frozenset({"buymeacoffee.com", "www.buymeacoffee.com"})
ALLOWED_HOSTS = frozenset({"www.pt2vhf.com", "github.com"}) | BUYMEACOFFEE_HOSTS

# Limites de tamanho das respostas.
MAX_CONFIG_BYTES = 16 * 1024
MAX_SIGNATURE_BYTES = 1024

# Tempo.
TIMEOUT_SECONDS = 8
CACHE_MAX_AGE_SECONDS = 24 * 3600        # depois disso o cache não vale mais
REFRESH_AFTER_SECONDS = 3600             # com cache mais velho que isso, tenta atualizar
MAX_VALIDITY_SECONDS = 366 * 86400       # uma configuração não pode valer mais que isso
# Quanto o relógio local pode estar atrasado em relação à emissão. Cobre fuso horário errado
# (o caso comum), sem aceitar um relógio dias fora, que deixaria passar configuração vencida.
CLOCK_TOLERANCE_SECONDS = 4 * 3600
BACKOFF_BASE_SECONDS = 60                # recuo após falha: 60 s, 120 s, 240 s ...
BACKOFF_MAX_SECONDS = 3600               # ... até no máximo 1 h
