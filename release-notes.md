## PT2VHF APRS Client v2.0.10

### Novidades e alterações

- **Apoie o projeto (#201):** nova tela de contribuição voluntária por Pix, Buy Me a Coffee e GitHub Sponsors, igual à do PT2VHF Mesh Analyzer 0.7.1. Botão ♥ no cabeçalho (ao lado de "Verificar versão"; em janelas com menos de 1500 px aparece só o coração) e cartões em Sobre e Ajuda. O programa continua 100% gratuito, sem publicidade, sem assinatura obrigatória e sem nenhuma função diferente para quem contribui.
  - Nada é consultado até a tela ser aberta. Os meios de contribuição vêm de `https://www.pt2vhf.com/api/support.json`, aceito só com assinatura Ed25519 da chave PT2VHF embutida no app (`key_id c166fd0e203c8a4c`), JSON estrito, esquema fechado, validade e versão sem retrocesso. Qualquer falha mostra "Contribuições temporariamente indisponíveis" e o restante do programa segue normal.
  - Pix: a tela mostra a imagem enviada pelo mantenedor (marca Pix, QR Code Pix sem valor e a chave), só quando o Pix está ligado na configuração assinada, o beneficiário esperado e o aviso para conferir o nome no banco. Não há valores nem Pix Copia e Cola. O app nunca pede senha, token ou dados de cartão e não acompanha pagamentos. "Outras formas de contribuir" mostra Buy Me a Coffee e GitHub Sponsors lado a lado, com o servidor de destino; os links abrem no navegador padrão do sistema.
  - A tela e as rotas de apoio existem só no próprio computador: quem usa o app pela rede local (navegador em outro aparelho) não vê nada de apoio.
  - Textos nos 11 idiomas. Nova dependência: `cryptography` (Win7 Legacy fixada em 42.0.5).

## Downloads

### Windows
- `PT2VHF_APRS_Client_Setup_x64_v2.0.10.exe` - instalador x64 recomendado.
- `PT2VHF_APRS_Client_Portable_x64_v2.0.10.exe` - portátil x64.
- `PT2VHF_APRS_Client_Setup_ARM64_v2.0.10.exe` - instalador ARM64.
- `PT2VHF_APRS_Client_Portable_ARM64_v2.0.10.exe` - portátil ARM64.

> Windows 7 foi descontinuado: a última versão para ele é a 2.0.10. Consulte `docs/WINDOWS7.md`.

### Linux x86_64
- `PT2VHF_APRS_Client_x86_64_v2.0.10.AppImage` - AppImage portátil.
- `PT2VHF_APRS_Client_Linux_x86_64_v2.0.10.tar.gz` - pacote portátil.
- `pt2vhf-aprs-client_2.0.10_amd64.deb` - Debian/Ubuntu e derivados.

### macOS
- `PT2VHF_APRS_Client_macOS_arm64_v2.0.10.dmg` - Apple Silicon.

### Documentação
- `PT2VHF_APRS_Client_Manual_v2.0.10.pdf` - manual completo gerado a partir da versão e do changelog.

## Assinatura de código

Os builds podem permanecer sem assinatura/notarização de plataforma enquanto o projeto conclui os respectivos processos de assinatura. Use somente os arquivos publicados na Release oficial.

- Windows: consulte `CODE_SIGNING_POLICY.md`.
- macOS: consulte `docs/INSTALL_MACOS.md` para o procedimento seguro de primeira abertura.
