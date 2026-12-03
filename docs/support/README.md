# PT2VHF Support no APRS Client — "Apoie o projeto"

Tela de contribuição voluntária (Pix, Buy Me a Coffee e GitHub Sponsors), a partir da v2.0.10.
O PT2VHF APRS Client continua 100% gratuito, sem publicidade, sem assinatura obrigatória e sem
nenhuma diferença de funções entre quem contribui e quem não contribui.

Este módulo é um **porte** do que já está publicado no PT2VHF Mesh Analyzer v0.7.0. A documentação
completa (arquitetura, segurança, modelo de ameaças, gestão de chaves, publicação e resposta a
incidentes) fica lá e vale aqui sem mudança:

- `alexpmr/PT2VHF-Mesh-Analyzer`, tag `v0.7.0`, pasta `docs/support/`:
  `ARCHITECTURE.md`, `SECURITY.md`, `THREAT_MODEL.md`, `KEY_MANAGEMENT.md`, `DEPLOYMENT.md`,
  `INCIDENT_RESPONSE.md`, `TEST_PLAN.md`.
- Formato: [`support.schema.json`](support.schema.json) e [`support.example.json`](support.example.json)
  (cópias idênticas às do Mesh Analyzer).

Mesma configuração assinada (`https://www.pt2vhf.com/api/support.json` e `.sig`), mesma chave pública
de produção (`key_id c166fd0e203c8a4c`), mesmos endereços aceitos, mesmos limites e tempos. Este
repositório não tem ferramenta de assinatura nem chave privada.

## O que é igual (código copiado sem alteração de lógica)

`pt2vhf_aprs/support/`: `trust.py`, `crypto.py`, `schema.py`, `urls.py`, `pix.py`, `store.py`,
`service.py`, `errors.py`. Os testes `tests/test_support_core.py` e `tests/test_support_pix.py` são os
da referência, com os nomes trocados; os vetores do BR Code são os mesmos, então o Pix Copia e Cola
gerado aqui é idêntico, caractere por caractere, ao do Mesh Analyzer para a mesma configuração e valor.

## O que é diferente aqui

| Ponto | APRS Client |
|---|---|
| Cliente HTTPS | `support/client.py` monta um contexto TLS **próprio** com as mesmas raízes do app (`pt2vhf_aprs/tls.py`: sistema + certifi) e TLS 1.2 no mínimo. O contexto compartilhado do app não é alterado. User-Agent `PT2VHF-APRS-Client/<versão>`. |
| Log | `logging.getLogger("pt2vhf_aprs.support")`, só com códigos de motivo. |
| API local | Flask, em `pt2vhf_aprs/support_routes.py`: `GET /api/support/status`, `POST /api/support/pix`, `POST /api/support/open`. |
| Proteção das rotas | Só o próprio computador: endereço de origem de loopback **e** cabeçalho Host local (`127.0.0.1`, `localhost`, `::1`). Fora disso, 404. `POST` exige JSON, o cabeçalho `X-PT2VHF-Support: 1` e, se houver `Origin`, a mesma origem. |
| Acesso pela rede local ("Uso pelo navegador") | O HTML servido a outro aparelho não traz botão, cartões, diálogo, CSS nem JS de apoio (`{% if support_local %}` no `index.html`), e as rotas respondem 404. |
| Abertura de links | O backend abre o endereço validado no navegador padrão (`webbrowser.open`), conferindo de novo contra a lista fechada. A tela informa só o nome do meio. |
| Interface | `templates/index.html` (botão ♥ no cabeçalho, ao lado de "Verificar versão"; cartões em Sobre e Ajuda; diálogo `#supportDialog`), `static/js/support.js`, `static/css/support.css`. |
| Traduções | Catálogos `static/js/i18n/<idioma>.js` (chave = texto em português), nos 10 idiomas além do português. |
| Salvar QR Code em PNG | **Não portado.** As pontes nativas do app só salvam PDF; para não mexer nelas, a tela oferece QR Code na tela e Pix Copia e Cola. |
| Windows 7 Legacy | `cryptography==42.0.5` fixa (Python 3.8). Não testado num Windows 7 real. Se a biblioteca não carregar, a tela mostra "Contribuições temporariamente indisponíveis" e o restante do app segue normal. |
| Arquivos locais | `<pasta de dados do app>/support/` (no Windows, `%LOCALAPPDATA%\PT2VHF APRS Client\data\support\`). |

## Testes

```bash
python -m pytest tests/test_support_core.py tests/test_support_pix.py tests/test_support_app.py
```

`tests/test_support_app.py` cobre as rotas (incluindo acesso pela rede, DNS rebinding, origem e
cabeçalho), o HTML servido local e remotamente, os textos, as traduções, as regras do produto, a
âncora de confiança exata e a ausência de chave privada no repositório. O teste de interface no
Chromium é `python tools/smoke_support_ui.py` (app real, configuração assinada por chave descartável,
rede simulada; com `SUPPORT_PUBLISHED_DIR` também abre a tela com os arquivos publicados no site e a
chave de produção). Ele roda no CI em `validate-i18n.yml`.
