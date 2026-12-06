# Assinatura e notarização do macOS

O job `macos` de `build-production-current.yml` e `macos/build_macos.sh` assinam o `.app` e o DMG com
Developer ID e enviam o DMG para notarização da Apple. Tudo é condicional: sem os segredos abaixo, o DMG sai sem
assinatura, como antes (o usuário precisa liberar em Ajustes > Privacidade e Segurança).

O workflow `macos-signing-dryrun.yml` testa o mesmo processo com assinatura ad hoc (sem certificado) em todo PR
que mexe em `macos/`, para o primeiro build de verdade não falhar por causa da ordem de assinatura.

## Passo a passo (conta Apple Developer, US$ 99/ano)

1. **Conta.** Em https://developer.apple.com/programs/enroll/ entrar com a Apple ID (com verificação em duas
   etapas ligada) e se inscrever como **Individual**. Pessoa física não precisa de D-U-N-S. A Apple cobra
   US$ 99 por ano e a aprovação costuma levar de algumas horas a 2 dias.
2. **Team ID.** Em https://developer.apple.com/account > Membership details, anotar o Team ID (10 caracteres).
3. **Certificado Developer ID Application.** Precisa de um Mac:
   - no Xcode: Settings > Accounts > (a conta) > Manage Certificates > `+` > **Developer ID Application**; ou
   - sem Xcode: Acesso às Chaves > Assistente de Certificado > Solicitar um certificado de uma autoridade
     (salvar em disco), enviar o `.certSigningRequest` em developer.apple.com > Certificates > `+` >
     **Developer ID Application** (perfil G2 Sub-CA), baixar o `.cer` e abrir com dois cliques.
4. **Exportar `.p12`.** No Acesso às Chaves, em Meus Certificados, clicar com o botão direito em
   "Developer ID Application: …" > Exportar, formato `.p12`, com uma senha forte. O `.p12` precisa ter a chave privada
   (a setinha ao lado do certificado mostra a chave).
5. **Base64.** No Terminal: `base64 -i certificado.p12 | pbcopy` (copia para a área de transferência).
6. **Senha de app.** Em https://account.apple.com > Entrar e segurança > Senhas de app, criar uma chamada
   "notarytool". Não é a senha da Apple ID.
7. **Segredos no GitHub.** Em Settings > Secrets and variables > Actions > New repository secret:

| Segredo | Conteúdo |
| --- | --- |
| `MACOS_CERTIFICATE_P12_BASE64` | o texto copiado no passo 5 |
| `MACOS_CERTIFICATE_PASSWORD` | senha do `.p12` (passo 4) |
| `MACOS_NOTARY_APPLE_ID` | e-mail da Apple ID |
| `MACOS_NOTARY_PASSWORD` | senha de app (passo 6) |
| `MACOS_NOTARY_TEAM_ID` | Team ID (passo 2) |

8. Apagar o `.p12` e o base64 de onde ficaram salvos fora do Acesso às Chaves.

Só com o certificado, o DMG sai assinado mas não notarizado. Com os cinco, sai notarizado e "grampeado" (stapled),
e abre sem aviso do Gatekeeper. O certificado Developer ID vale 5 anos; a assinatura de versões já publicadas continua
válida depois disso (tem carimbo de tempo). Se a anuidade não for paga, novas versões deixam de ser notarizadas.

## O que o build faz

- Importa o `.p12` num keychain temporário do runner.
- Assina cada Mach-O dentro do `.app`, depois os bundles aninhados (`.framework`, mais fundos primeiro) e por fim o
  `.app`, com Hardened Runtime e `macos/entitlements.plist` (o PyInstaller precisa de
  `allow-unsigned-executable-memory` e `disable-library-validation`).
- Cria o DMG, assina, envia com `xcrun notarytool submit --wait`, grampeia com `stapler` e confere com `spctl`.
