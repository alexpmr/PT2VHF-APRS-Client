# Modem embutido (Dire Wolf) e TNC Bluetooth — macOS sem Homebrew

Pedido de usuário (Jaume EA3HRE, 04/12/2026): usar o APRS Client no Mac só com apps nativos, sem Homebrew e sem
instalar o Dire Wolf à parte.

## O que o usuário faz

Aba **TNC / RF → Transporte**:

- **Modem embutido (placa de som)**: liga o áudio do rádio a uma placa de som (Digirig, SignaLink, USB do próprio
  rádio), clica em **Listar placas de som**, escolhe a entrada (e a saída, se for outra), escolhe o **PTT** (VOX,
  RTS/DTR de uma porta serial, ou GPIO CM108/CM119), salva e conecta. Na primeira vez o macOS pede permissão de
  **Microfone** (é a entrada de áudio do rádio).
- **Bluetooth KISS (LoRa)**: liga o TNC Bluetooth no firmware LoRa (ex.: Heltec com firmware CA2RXU, modo KISS ou
  TNC2), desconecta o celular dele, clica em **Procurar rádios Bluetooth**, escolhe, salva e conecta.

## Como funciona

- `macos/build_direwolf.sh` compila no CI do macOS o Dire Wolf 1.8.1 com PortAudio 19.7.0 e hidapi 0.14.0 estáticos
  (commits conferidos). O binário só depende de bibliotecas do sistema (o script falha se aparecer Homebrew).
  GPSD, hamlib e gpiod ficam de fora.
- O binário vai em `PT2VHF APRS Client.app/Contents/Frameworks/direwolf/direwolf`.
- `pt2vhf_aprs/embedded_modem.py` gera o `direwolf.conf` em `~/Library/Application Support/PT2VHF APRS Client/data/direwolf/`,
  liga o processo ao conectar o TNC e o desliga ao desconectar. O app fala com ele por KISS TCP em `127.0.0.1:8101`
  (porta diferente da 8001 para não colidir com um Dire Wolf instalado à parte).
- A lista de placas de som vem do próprio Dire Wolf (PortAudio), então os nomes batem exatamente com o `ADEVICE`.
- **Canal do áudio** (pedido do Jaume, 13/12/2026, rádios de dupla recepção com um receptor em cada lado do áudio
  USB estéreo, como no WSJT-X/JTDX): *Esquerdo (mono)* usa `ACHANNELS 1` e serve para placa só mono; *Direito* usa
  `ACHANNELS 2`, `CHANNEL 1` e `KISSPORT 8101 1` (porta KISS só do canal direito; o app continua vendo canal 0);
  *Ambos* decodifica os dois lados e transmite no esquerdo (canal KISS 0) ou no direito (o app manda o quadro com
  canal KISS 1). O PTT vai só no canal que transmite.
- `pt2vhf_aprs/ble_transport.py` usa o `bleak` (CoreBluetooth). Serviço KISS `00000001-ba2a-46c9-ae49-01b0961f68bb`
  (o mesmo do aprs.fi para iPhone) ou Nordic UART em texto TNC2; no modo texto as linhas viram quadros KISS e vice-versa.
- Em Linux e Windows o modo **Modem embutido** também funciona se houver um `direwolf` no PATH (ou em
  `PT2VHF_DIREWOLF`); o pacote embutido é só do macOS.

## Licença (GPLv2 do Dire Wolf)

- O Dire Wolf é GPLv2 e roda como **programa separado**, chamado pelo app (MIT). Não há link entre os dois.
- Única mudança no código do Dire Wolf: as portas KISS e AGW escutam só em `127.0.0.1` (em vez de todas as interfaces),
  para não expor o TX do rádio na rede nem disparar o aviso do firewall do macOS.
- O DMG leva, em `third_party/`, o código-fonte correspondente já com essa mudança
  (`direwolf-1.8.1-pt2vhf-source.tar.gz`) e as licenças do Dire Wolf, PortAudio e hidapi.

## Assinatura

- Sem conta Apple Developer (situação atual) o app segue sem assinatura, como antes; o Dire Wolf embutido não muda isso.
- Quando houver assinatura, `macos/build_macos.sh` já assina todo executável Mach-O dentro do `.app` (inclusive o
  Dire Wolf) com Hardened Runtime, e `macos/entitlements.plist` já inclui `com.apple.security.device.audio-input`.
  O `Info.plist` tem `NSMicrophoneUsageDescription` e `NSBluetoothAlwaysUsageDescription`.

## Pendências

- Testar num Mac real com rádio (Digirig + rádio VHF; e um LoRa com firmware CA2RXU por Bluetooth).
