# PT2VHF Support no APRS Client — "Apoie o projeto"

Tela de contribuição voluntária (Pix, Buy Me a Coffee e GitHub Sponsors), a partir da v2.0.10.
O PT2VHF APRS Client continua 100% gratuito, sem publicidade, sem assinatura obrigatória e sem
nenhuma diferença de funções entre quem contribui e quem não contribui.

Este módulo é um **porte** do que já está publicado no PT2VHF Mesh Analyzer, alinhado à tag **v0.7.1**
(o porte original foi da v0.7.0). A documentação completa (arquitetura, segurança, modelo de ameaças,
gestão de chaves, publicação e resposta a incidentes) fica lá e vale aqui sem mudança:

- `alexpmr/PT2VHF-Mesh-Analyzer`, tag `v0.7.1`, pasta `docs/support/`:
  `ARCHITECTURE.md`, `SECURITY.md`, `THREAT_MODEL.md`, `KEY_MANAGEMENT.md`, `DEPLOYMENT.md`,
  `INCIDENT_RESPONSE.md`, `TEST_PLAN.md`.
- Formato: [`support.schema.json`](support.schema.json) e [`support.example.json`](support.example.json)
  (cópias idênticas às do Mesh Analyzer).

Mesma configuração assinada (`https://www.pt2vhf.com/api/support.json` e `.sig`), mesma chave pública
de produção (`key_id c166fd0e203c8a4c`), mesmos endereços aceitos, mesmos limites e tempos. Este
repositório não tem ferramenta de assinatura nem chave privada.

## O que é igual (código copiado sem alteração de lógica)

`pt2vhf_aprs/support/`: `trust.py`, `crypto.py`, `schema.py`, `urls.py`, `store.py`, `service.py`,
`errors.py`. Como na v0.7.1, a situação (`/api/support/status`) traz a chave Pix da configuração
assinada, para a tela mostrar. Os testes `tests/test_support_core.py` e `tests/test_support_pix.py` são
os da referência, com os nomes trocados e sem os do gerador de pagamento (abaixo).

## Pix só com a chave (v0.7.1)

O bloco Pix mostra, nesta ordem: a marca Pix, "Chave Pix:" com a chave ao lado (em fonte
monoespaçada), "Beneficiário esperado: NOME — CIDADE" e o aviso "Antes de confirmar o Pix, confira o
nome e os dados do beneficiário apresentados pelo seu banco." (sempre visível). A chave entra na tela
como texto (`textContent`), vinda só da configuração assinada.

**Diferença da referência (decisão do Alex, 03/12/2026):** aqui não há botão "Copiar chave Pix" nem a
caixa da chave; a chave fica na mesma linha do título e um clique a seleciona inteira para copiar à mão.
Não há valores sugeridos, campo de valor, "Gerar Pix", QR Code, Pix Copia e Cola nem "Salvar QR Code".

O gerador de BR Code e QR Code **não foi portado**: `pix.py` aqui só valida a chave, o beneficiário e
os valores sugeridos (`suggested_amounts` continua obrigatório e validado no esquema, para aceitar a
mesma configuração; a tela não usa). Também não existe a rota `POST /api/support/pix`.

### Marca Pix

`pt2vhf_aprs/static/img/pix-mark.png` é a mesma imagem embutida no `mesh_analyzer/ui.html` da v0.7.1
(elemento `supportPixMark`), copiada sem alteração (360×160, SHA-256
`6caf53ff67ba4669d0e72988e0ed5b0715e5cf0d714e78e873b5bd0ff6f25dd4`, conferido em teste). Exibida com
180 px de largura (mínimo 145), proporcional, fundo branco nos dois temas, sozinha na linha, sem
gradiente, sombra, contorno ou distorção. Pendências herdadas da referência:

- a origem da imagem ainda não foi conferida com o original do Banco Central (issue 249 do Mesh Analyzer);
- não está confirmado se quem só recebe doações precisa de licença para usar a marca.

## O que é diferente aqui

| Ponto | APRS Client |
|---|---|
| Cliente HTTPS | `support/client.py` monta um contexto TLS **próprio** com as mesmas raízes do app (`pt2vhf_aprs/tls.py`: sistema + certifi) e TLS 1.2 no mínimo. O contexto compartilhado do app não é alterado. User-Agent `PT2VHF-APRS-Client/<versão>`. |
| Log | `logging.getLogger("pt2vhf_aprs.support")`, só com códigos de motivo. |
| API local | Flask, em `pt2vhf_aprs/support_routes.py`: `GET /api/support/status` e `POST /api/support/open`. |
| Proteção das rotas | Só o próprio computador: endereço de origem de loopback **e** cabeçalho Host local (`127.0.0.1`, `localhost`, `::1`). Fora disso, 404. `POST` exige JSON, o cabeçalho `X-PT2VHF-Support: 1` e, se houver `Origin`, a mesma origem. |
| Acesso pela rede local ("Uso pelo navegador") | O HTML servido a outro aparelho não traz botão, cartões, diálogo, CSS nem JS de apoio (`{% if support_local %}` no `index.html`), e as rotas respondem 404. |
| Abertura de links | O backend abre o endereço validado no navegador padrão (`webbrowser.open`), conferindo de novo contra a lista fechada. A tela informa só o nome do meio. |
| Interface | `templates/index.html` (botão ♥ no cabeçalho, ao lado de "Verificar versão"; cartões em Sobre e Ajuda; diálogo `#supportDialog`), `static/js/support.js`, `static/css/support.css`. |
| Traduções | Catálogos `static/js/i18n/<idioma>.js` (chave = texto em português), nos 10 idiomas além do português. |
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
