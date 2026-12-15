# SignPath Foundation onboarding plan

This document describes the repository preparation and the remaining external setup required before PT2VHF APRS Client releases can be code signed.

## Repository preparation already completed

- MIT license for project-authored source code.
- Code signing policy.
- Privacy policy.
- Security policy.
- Third-party license notices.
- GitHub-hosted Windows build workflow.
- Automated tests before packaging.
- PyInstaller build.
- Inno Setup installer build.
- GitHub Actions artifact upload.
- GitHub Release publication.

## External onboarding steps

1. Apply for an Open Source Code Signing subscription through SignPath Foundation.
2. Ensure the project and all distributed components satisfy the SignPath Foundation Open Source conditions.
3. Enable multi-factor authentication for maintainers on GitHub and SignPath.
4. Install/authorize the SignPath GitHub App for this repository.
5. Create a SignPath project pointing to:
   `https://github.com/alexpmr/PT2VHF-APRS-Client`
6. Link the predefined GitHub.com Trusted Build System.
7. Define an artifact configuration for the Windows artifact(s).
8. Enforce product metadata:
   - Product name: `PT2VHF APRS Client`
   - Product version: same value as `VERSION`
9. Create a release-signing policy with origin verification restricted to the intended release source.
10. Configure manual approval as required by the SignPath Foundation policy.
11. Create a SignPath API token with only the required submission permissions.
12. Store the API token as a protected GitHub secret, for example:
    `SIGNPATH_API_TOKEN`
13. Store non-secret identifiers as repository/environment variables where appropriate:
    - `SIGNPATH_ORGANIZATION_ID`
    - `SIGNPATH_PROJECT_SLUG`
    - `SIGNPATH_SIGNING_POLICY_SLUG`
    - `SIGNPATH_ARTIFACT_CONFIGURATION_SLUG`

## Planned GitHub Actions integration

The signing step should be inserted only after the unsigned build has been uploaded as a GitHub Actions artifact.

The current SignPath GitHub integration uses the `signpath/github-action-submit-signing-request` action and the GitHub artifact ID produced by `actions/upload-artifact`.

Conceptually:

```yaml
- name: Upload unsigned artifact
  id: upload-unsigned-artifact
  uses: actions/upload-artifact@v4
  with:
    name: PT2VHF-APRS-Client-Windows-x64-unsigned
    path: path-to-artifact

- name: Submit SignPath signing request
  uses: signpath/github-action-submit-signing-request@v3
  with:
    api-token: ${{ secrets.SIGNPATH_API_TOKEN }}
    organization-id: ${{ vars.SIGNPATH_ORGANIZATION_ID }}
    project-slug: ${{ vars.SIGNPATH_PROJECT_SLUG }}
    signing-policy-slug: ${{ vars.SIGNPATH_SIGNING_POLICY_SLUG }}
    artifact-configuration-slug: ${{ vars.SIGNPATH_ARTIFACT_CONFIGURATION_SLUG }}
    github-artifact-id: ${{ steps.upload-unsigned-artifact.outputs.artifact-id }}
    wait-for-completion: true
    output-artifact-directory: signed
```

The release step must then publish the **signed output**, not the unsigned artifact.

## Do not enable signing prematurely

Do not add a live signing step until:

- the SignPath Foundation project has been approved;
- project identifiers are known;
- the artifact configuration is validated;
- GitHub App/trusted-build integration is active;
- the API token is stored as a secret;
- third-party licensing obligations for the bundled Windows binary have been reviewed.

This avoids creating a workflow that appears signed but silently publishes unsigned artifacts.

## Status (dezembro de 2026): workflow pronto, desligado até haver segredo

`build-production-current.yml` assina nos jobs `windows-x64` e `windows-arm64`, em duas rodadas por arquitetura.
Tudo só roda quando o segredo `SIGNPATH_API_TOKEN` existe (`SIGNPATH_ENABLED`). Sem ele, o build sai sem assinatura,
como antes. O Win7 Legacy não é assinado (vai ser descontinuado).

1. **Rodada 1:** `PT2VHF_APRS_Client.exe` (o programa que o instalador copia para Arquivos de Programas) e o
   portátil (`PT2VHF_APRS_Client_Portable_x64.exe` / `_ARM64.exe`).
2. O Inno Setup gera o instalador já com o programa assinado dentro.
3. **Rodada 2:** o instalador (`PT2VHF_APRS_Client_Setup_x64_v<versão>.exe` / `_ARM64_`).

Cada rodada envia um ZIP com os `.exe` na raiz, espera a aprovação manual no SignPath (até 1 hora), copia os
arquivos assinados por cima dos originais e confere com `Get-AuthenticodeSignature` (falha se não for `Valid`).
Só então o artefato vai para a Release. O SHA-256 do OTA é calculado depois, sobre os arquivos assinados.

São 4 aprovações por versão (2 rodadas × 2 arquiteturas; x64 e ARM64 correm em paralelo). Se ninguém aprovar em
1 hora, o job falha e a Release não sai: basta rodar o workflow de novo.

O workflow manda o parâmetro `version` (o conteúdo de `VERSION`) em cada pedido.

## Passo a passo para ligar

1. Ligar a verificação em duas etapas no GitHub (Settings > Password and authentication).
2. Pedir a assinatura gratuita em https://signpath.org/apply com os dados de `docs/SIGNPATH_APPLICATION.md`.
   A SignPath Foundation confere o projeto e responde por e-mail.
3. Com o pedido aprovado, entrar em https://app.signpath.io, ligar a verificação em duas etapas lá também e
   anotar o **Organization ID** (aparece na URL e em Settings).
4. Instalar o SignPath GitHub App no repositório `alexpmr/PT2VHF-APRS-Client` (link no SignPath, em
   Trusted Build Systems > GitHub.com).
5. No projeto que a Foundation criar (ou em Projects > Add), conferir:
   - repositório `https://github.com/alexpmr/PT2VHF-APRS-Client`;
   - Trusted Build System **GitHub.com** ligado ao projeto;
   - uma configuração de artefato com o XML abaixo (o editor do SignPath valida o XML ao salvar);
   - a política de assinatura `release-signing`, com aprovação manual (Alex como aprovador) e origem restrita
     ao branch `main` deste repositório.
6. Criar um usuário de CI (Users > Add CI user) com permissão de **Submitter** na política e copiar o API token.
7. No GitHub, em Settings > Secrets and variables > Actions:
   - aba **Secrets**: `SIGNPATH_API_TOKEN` = o token do passo 6;
   - aba **Variables**: `SIGNPATH_ORGANIZATION_ID`, `SIGNPATH_PROJECT_SLUG`, `SIGNPATH_SIGNING_POLICY_SLUG`
     e `SIGNPATH_ARTIFACT_CONFIGURATION_SLUG` (os slugs aparecem nas páginas do projeto no SignPath).
8. Na próxima versão, acompanhar o job e aprovar os pedidos em https://app.signpath.io (chega e-mail a cada um).
9. Depois da primeira versão assinada: trocar "Current signing status" em `CODE_SIGNING_POLICY.md` e colocar a
   frase de atribuição e o link "Code signing policy" na página de download (pt2vhf.com/aprs), como a Foundation exige.

### Configuração de artefato (uma só, serve para as duas rodadas)

```xml
<?xml version="1.0" encoding="utf-8"?>
<artifact-configuration xmlns="http://signpath.io/artifact-configuration/v1">
  <parameters>
    <parameter name="version" />
  </parameters>
  <zip-file>
    <pe-file-set>
      <include path="PT2VHF_APRS_Client*.exe" max-matches="unbounded"
               product-name="PT2VHF APRS Client" product-version="${version}" />
      <for-each>
        <authenticode-sign hash-algorithm="sha256" description="PT2VHF APRS Client"
                           description-url="https://www.pt2vhf.com/aprs" />
      </for-each>
    </pe-file-set>
  </zip-file>
</artifact-configuration>
```

O `product-name` e o `product-version` vêm de `windows/version_info.txt` (programa e portátil) e do `AppName`/
`AppVersion` do Inno Setup (instalador). Os dois já gravam `PT2VHF APRS Client` e a versão de `VERSION`
(o `build-full-current` confere). O Inno grava os textos do instalador completados com espaços no fim; se a SignPath
recusar o instalador por causa dos metadados, separar um `<include path="PT2VHF_APRS_Client_Setup_*.exe">` e
pedir orientação ao suporte da SignPath Foundation.
Conferir a versão atual da action `signpath/github-action-submit-signing-request` antes do primeiro uso.

### Limites conhecidos

- O desinstalador do Inno (`unins000.exe`) e as bibliotecas `.pyd` do Python continuam sem assinatura. O que o
  Windows confere ao baixar e abrir (instalador, portátil e o programa instalado) fica assinado.
- O SmartScreen pode ainda avisar nas primeiras semanas: a reputação do certificado se forma com os downloads.
