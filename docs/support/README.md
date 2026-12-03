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

## Bloco Pix: imagem do mantenedor (diferença da v0.7.1)

**Decisão do Alex (03/12/2026):** no lugar da marca Pix, da chave em texto e do botão "Copiar chave Pix"
da referência, o bloco Pix mostra uma imagem fixa enviada por ele: marca Pix, QR Code Pix e a chave
`alexpmr@gmail.com` (`pt2vhf_aprs/static/img/pix-support.png`, reduzida proporcionalmente para 560×700,
exibida com até 280 px de largura, fundo branco nos dois temas). Abaixo dela continuam "Beneficiário
esperado: NOME — CIDADE" (da configuração assinada) e o aviso "Antes de confirmar o Pix, confira o nome
e os dados do beneficiário apresentados pelo seu banco." (sempre visível).

O QR Code da imagem, lido com jsQR, é um Pix estático sem valor: chave `alexpmr@gmail.com`, nome
`ALEX PMR`, cidade `BRASILIA`, CRC conferido de forma independente. O conteúdo fica registrado em
`tests/test_support_app.py` (`PIX_IMAGE_BRCODE`) e o hash da imagem é conferido em teste.

Consequências, aceitas pelo mantenedor:

- a imagem **não vem da configuração assinada**: se a chave mudar no site, a imagem não muda sozinha
  (o teste de tela, com `JSQR_PATH` e `SUPPORT_PUBLISHED_DIR`, confere que o QR leva a mesma chave da
  configuração publicada). O que a configuração continua controlando: o bloco só aparece com o Pix
  ligado e com chave válida, então desligar o Pix no site esconde a imagem;
- o nome dentro do QR (`ALEX PMR`) é diferente do beneficiário da configuração (`Alex Rodrigues`); o
  banco mostra o titular real da conta na hora de pagar;
- a marca Pix faz parte da imagem; as pendências sobre a marca continuam (origem do arquivo e licença
  para quem só recebe doações, issue 249 do Mesh Analyzer).

Não há valores sugeridos, campo de valor, "Gerar Pix", Pix Copia e Cola nem "Salvar QR Code".

O gerador de BR Code e QR Code **não foi portado**: `pix.py` aqui só valida a chave, o beneficiário e
os valores sugeridos (`suggested_amounts` continua obrigatório e validado no esquema, para aceitar a
mesma configuração; a tela não usa). Também não existe a rota `POST /api/support/pix`.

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
