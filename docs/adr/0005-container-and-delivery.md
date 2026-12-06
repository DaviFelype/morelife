# ADR-0005 — Contêiner e cadeia de entrega

- **Status:** aceita
- **Data:** 2026-12-06
- **Decisões relacionadas:** D5, D13

## Contexto

O servidor roda no meu PC como serviço de usuário (D5). Quero um pipeline de CD com
foco em SecOps: a imagem que roda no PC tem que ser comprovadamente a que o CI
construiu a partir deste repositório, sem nada a mais. Docker e Podman já estão
instalados; o daemon do Docker está parado e meu usuário não está no grupo `docker`.

## Decisão

### Quem roda o contêiner: Podman rootless + Quadlet

A imagem é OCI padrão: o mesmo `Containerfile` serve para Docker e Podman, e o CI
constrói com as ferramentas usuais. Muda só **quem executa** no PC:

| | Docker (padrão) | Podman rootless |
|---|---|---|
| Arquitetura | daemon `dockerd` rodando como root o tempo todo | sem daemon: cada contêiner é um processo do meu usuário |
| Permissão | o grupo `docker` equivale a root | o "root" do contêiner é mapeado para meu usuário sem privilégios |
| Fuga do contêiner | cai como root no host | cai como `davis`, sem sudo |
| systemd | precisa de uma unit em volta do compose | **Quadlet**: um arquivo `.container` vira serviço systemd de usuário |

O Docker tem modo rootless, mas não é o padrão e dá mais trabalho. Como segurança é
prioridade, fica o Podman.

### Contêiner endurecido (arquivo Quadlet)

- `ReadOnly=true`: sistema de arquivos só leitura; só o volume de dados é gravável.
- `DropCapability=ALL` e `NoNewPrivileges=true`.
- Usuário não-root dentro da imagem.
- `PublishPort=127.0.0.1:PORT:PORT`: nunca em todas as interfaces.
- Seccomp padrão, limites de memória e CPU, healthcheck.
- Segredos como Podman secrets, montados só leitura (ADR-0004).
- Sem `AutoUpdate`: atualizar é sempre uma decisão minha.

### Imagem

- `Containerfile` multi-stage. O build instala com `pnpm install --frozen-lockfile`
  e sem scripts (ADR-0001).
- Imagem final **distroless** com Node (sem shell e sem gerenciador de pacotes),
  **base fixada por digest**, atualizada pelo Dependabot com cooldown de 7 dias.
- Só o necessário: o servidor compilado, o build estático do front e as migrations.

### Pipeline de release (tag `v*`)

1. **Build** da imagem.
2. **Gates** (qualquer falha bloqueia):
   - Hadolint no `Containerfile`;
   - Trivy e Grype: CVE alta ou crítica com correção disponível reprova;
   - busca de segredos nas camadas da imagem;
   - checagem de configuração: usuário não-root, sem portas extras, sem `ADD` de URL.
3. **Proveniência:**
   - SBOM com Syft, anexado à imagem;
   - **assinatura keyless com cosign**: o GitHub Actions prova sua identidade por
     OIDC, o Sigstore emite um certificado de curta duração e registra a assinatura
     no log público de transparência (Rekor). Não existe chave privada para vazar;
   - **attestation SLSA de proveniência**: diz de qual repositório, workflow e commit
     a imagem saiu.
4. Publicação no **GHCR**.

### Deploy no PC: puxado, verificado, reversível

`morelife update`:

1. Baixa a imagem nova pelo digest.
2. **Verifica a assinatura e a proveniência** contra a identidade esperada (este
   repositório, o workflow de release, uma tag `v*`). Se falhar, para aqui e não roda
   nada.
3. Faz **backup do banco** antes das migrations.
4. Troca o contêiner e espera o healthcheck.
5. Se o healthcheck falhar: **rollback automático** para a imagem anterior e restauração
   do backup.

Nada de atualização automática (Watchtower, `podman auto-update`).

### Contínuo

Re-scan semanal da imagem publicada: CVEs novas aparecem depois da release.
Dependabot com cooldown de 7 dias para a imagem base e as actions.

## Alternativas

- **Docker rootful:** daemon root e grupo `docker` equivalente a root. Vetado.
- **Docker rootless + compose + unit systemd:** funciona, com mais peças móveis.
- **Sem contêiner** (Node direto no systemd): menos camadas, mas sem o isolamento do
  contêiner e sem a imagem assinada como unidade de entrega.
- **Chave cosign própria:** mais uma chave para guardar e rotacionar. Keyless elimina
  esse risco.

## Consequências

- O `morelife update` depende do `cosign` no PC (instalado pelo bootstrap a partir
  da fase em que o update existir).
- Debugar uma imagem distroless é mais difícil (sem shell). Quando precisar, usa-se
  localmente a variante `:debug` da imagem base, nunca a que roda no PC.
- A verificação de assinatura depende do Sigstore público estar no ar na hora do
  update. Se não estiver, o update espera; a versão atual continua rodando.
