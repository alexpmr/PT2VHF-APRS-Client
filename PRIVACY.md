# Privacy policy

## Summary

PT2VHF APRS Client is designed as a local desktop application. It does not contain advertising, analytics, behavioral tracking, or developer-operated telemetry.

The application **does communicate with external network services when the user enables or uses features that require them**. Those connections are described below.

## Local data

On Windows, persistent application data is stored under:

```text
%LOCALAPPDATA%\PT2VHF APRS Client\data\pt2vhf_aprs.db
```

The local SQLite database may contain:

- application configuration;
- APRS callsigns and station information;
- received positions and tracklogs;
- APRS messages;
- raw APRS packets;
- APRS-IS RX/TX log entries;
- saved map position and zoom.

This data remains on the user's computer unless the user explicitly copies, exports, backs up, or transmits it.

## APRS-IS

When the user connects to APRS-IS, the application communicates with the APRS-IS server configured by the user.

Depending on configuration and actions, this may transmit:

- the configured amateur-radio callsign and SSID;
- APRS-IS authentication/passcode data;
- the selected APRS-IS filter;
- APRS messages sent by the user;
- beacons containing the configured station position, altitude, symbol, and comment;
- APRS acknowledgements.

Received APRS-IS traffic is processed and may be stored locally.

The application's Log tab masks the APRS-IS passcode before storing or displaying the login line.

## Browser geolocation

The **My location** map control uses the browser's Geolocation API only after the user invokes it and the browser grants permission.

The resulting position:

- is used to center the map;
- may be stored locally as the saved map center/zoom;
- does **not** automatically replace the configured APRS station position;
- does **not** automatically cause an APRS beacon to be transmitted.

## OpenStreetMap

Map tiles are requested from OpenStreetMap tile servers when the map is displayed. Tile requests inherently expose network information such as the user's IP address and the map tile coordinates being requested to the tile provider.

OpenStreetMap services are governed by their own policies.

## External web resources

The current application may request browser resources from third-party infrastructure used by the interface, including:

- OpenStreetMap tile servers for map imagery;
- `unpkg.com` for the Leaflet JavaScript library;
- `raw.githubusercontent.com` for APRS symbol sprite images.

These services receive normal HTTP request metadata such as the requesting IP address and user-agent information.

Future releases may vendor more of these resources locally.

## Interface integrada com Microsoft Edge WebView2

A partir da v0.3.0, a interface principal é exibida em uma janela própria usando o Microsoft Edge WebView2 Runtime instalado no Windows. O conteúdo principal continua sendo servido localmente em `127.0.0.1`.

O WebView2 processa a interface HTML/CSS/JavaScript local e também acessa os recursos externos necessários ao funcionamento do aplicativo, como os provedores de mapas já utilizados pelo projeto. Links externos selecionados pelo usuário, como GitHub, WhatsApp ou e-mail, são abertos no navegador padrão do sistema.

O uso do WebView2 não adiciona telemetria própria do PT2VHF APRS Client. Políticas de privacidade e telemetria do próprio Windows/Microsoft Edge WebView2 são regidas pela Microsoft.

## Verificação de atualizações em www.pt2vhf.com

O aplicativo consulta periodicamente `https://www.pt2vhf.com/update.php?product=aprs` para verificar se existe uma versão mais recente do PT2VHF APRS Client. A consulta envia os metadados normais de uma requisição HTTPS (endereço IP, cabeçalhos HTTP e o identificador do aplicativo no User-Agent).

**Indicativo da estação (opcional, ligado por padrão):** a consulta inclui só o indicativo configurado, no parâmetro `call` (ex.: `update.php?product=aprs&call=PY2XYZ`), para a lista pública de estações que usam o aplicativo, exibida por país no fim da página www.pt2vhf.com/aprs. O site grava o indicativo, o país deduzido do prefixo e as datas da primeira e da última consulta, sem guardar o endereço IP. Para desligar, desmarque **Configuração → Atualizações → Informar meu indicativo ao consultar versão nova**. Nada é enviado enquanto a estação não estiver configurada (indicativo vazio ou o de exemplo PT2VHF, ou latitude/longitude vazias).

A verificação de atualização **nunca envia**:

- SSID, posição da estação ou locator;
- mensagens APRS;
- passcode APRS-IS;
- filtro APRS-IS;
- conteúdo do banco SQLite ou do Log.

O resultado é armazenado temporariamente em cache local para reduzir requisições.

## Tela "Apoie o projeto" (contribuição voluntária, desde a 2.0.10)

Só quando o usuário abre a tela **♥ Apoie o projeto**, o aplicativo baixa dois arquivos públicos e
estáticos: `https://www.pt2vhf.com/api/support.json` e `support.json.sig`. A requisição é um GET com
os metadados normais de HTTPS (endereço IP e User-Agent `PT2VHF-APRS-Client/<versão>`), sem cookies,
sem indicativo e sem identificador do computador. Depois de aberta, a tela consulta de novo no máximo
uma vez por hora.

A tela mostra uma imagem fixa com a marca Pix, o QR Code Pix (sem valor) e a chave, e o beneficiário
que veio da configuração assinada; o aplicativo não gera valor nem código de pagamento. A chave Pix e qualquer dado de
pagamento **não são gravados em log** e nada é enviado de volta ao site PT2VHF. O aplicativo não
pede senha, token, código de autenticação ou dados de cartão, não acompanha pagamentos e não sabe se
alguém contribuiu. Buy Me a Coffee e GitHub Sponsors abrem no navegador padrão do sistema e seguem as
políticas desses serviços.

## Configuration export

The JSON configuration export is intended to allow full backup and restore. It may contain the APRS-IS passcode in readable form.

Users should treat exported configuration files as sensitive and must not publish them in GitHub issues, public repositories, forums, or screenshots.

## No developer-operated collection

Apart from the optional callsign sent with the update check (see above), the PT2VHF APRS Client project does not operate a server that collects user application data.

Network traffic goes to services selected or required for the features described above.

## Changes to this policy

Material changes to network behavior or data handling should be reflected in this document as part of the same release that introduces them.
