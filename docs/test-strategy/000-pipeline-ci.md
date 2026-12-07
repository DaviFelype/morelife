# 000 — Pipeline de CI, CD e segurança

- **Status:** aprovada em 2026-12-06
- **Fase do roadmap:** 1
- **PR:** [#1](https://github.com/DaviFelype/morelife/pull/1)

## Objetivo

Colocar no ar os workflows (`ci`, `security`, `dast`, `release`, `scorecard`) e um
"hello world" HTTP mínimo que dê a eles algo para verificar, já com as regras de
segurança de rede do produto (ADR-0004). A leva só termina quando PRs com falhas
propositais forem bloqueados pelo CI, um por gate.

## Escopo

- **Dentro:**
  - Workspace pnpm: `package.json` raiz, `pnpm-workspace.yaml` com as regras da
    ADR-0001, `tsconfig.base.json` (`strict`), `biome.json`, `vitest.config.ts`
    (cache em `.cache/`, nunca em `node_modules`).
  - `apps/server` "hello world" em Hono: `GET /healthz`, guarda de `Host`,
    cabeçalhos de segurança, erros sem detalhe interno, configuração validada com Zod.
  - `Containerfile` multi-stage com imagem final distroless e `scripts/check-image.sh`.
  - Workflows `ci.yml`, `security.yml`, `dast.yml`, `release.yml`, `scorecard.yml`.
  - `mise.ci.toml`, `dependabot.yml`, regras próprias do Semgrep em `semgrep/`,
    regras do ZAP em `.zap/rules.tsv`.
  - Testes do sandbox em `tests/sandbox/run.sh`.
  - Checks obrigatórios no ruleset da `main`.
- **Fora:**
  - SQLite, Drizzle, barramento de eventos, React, CLI `morelife`, Quadlet instalado
    no PC (fase 2).
  - Autenticação e sessões (fase 3).
  - Primeira release com tag e o `morelife update` verificando a assinatura (fase 2).
    Aqui o `release.yml` roda em **modo de ensaio**: build, gates e SBOM, sem publicar
    nem assinar.
  - Re-scan semanal da imagem publicada (entra junto com a primeira release).

## Regras de negócio

### Hello world (`apps/server`)

1. `GET /healthz` responde `200` com `{"status":"ok"}` e `Content-Type:
   application/json`.
2. Rota desconhecida responde `404` com `{"error":"not_found"}`. Erro inesperado
   responde `500` com `{"error":"internal"}`: nunca stack trace, caminho de arquivo
   ou mensagem interna. O detalhe vai só para o log.
3. **Guarda de `Host` (DNS rebinding):** requisição cujo `Host` não esteja na lista
   permitida recebe `421 Misdirected Request` com `{"error":"misdirected_request"}`,
   antes de qualquer rota. A comparação é exata, sem diferenciar maiúsculas. Sem
   `Host`, também `421`. Lista padrão: `127.0.0.1:<porta>` e `localhost:<porta>`.
4. **Cabeçalhos em toda resposta** (inclusive 404, 421 e 500):
   - `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'`
     (a fase 2 abre o necessário para o front, sem `unsafe-inline`);
   - `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`,
     `Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Resource-Policy: same-origin`,
     `Permissions-Policy` negando câmera, microfone, geolocalização e pagamento,
     `Cache-Control: no-store`;
   - sem `X-Powered-By` nem `Server`.
5. **Configuração** lida das variáveis `MORELIFE_HOST` (padrão `127.0.0.1`) e
   `MORELIFE_PORT` (padrão `7400`), validada com Zod. Valor inválido: mensagem
   curta em stderr e saída com código 1, sem stack trace.
6. **Por que o contêiner usa `0.0.0.0`:** dentro do contêiner, `127.0.0.1` é o
   loopback **do próprio contêiner**, inalcançável pela porta publicada. Então o
   `Containerfile` define `MORELIFE_HOST=0.0.0.0`, que vale só dentro do namespace
   de rede do contêiner, e quem restringe a exposição é a publicação da porta em
   `127.0.0.1` do host (`-p 127.0.0.1:7400:7400`, e `PublishPort` no Quadlet). Fora
   do contêiner, o padrão continua `127.0.0.1`. A regra do CLAUDE.md é ajustada para
   dizer isso.
7. `SIGTERM` encerra o servidor de forma limpa (para de aceitar conexões, termina
   as em andamento) e sai com 0.

### Imagem (`Containerfile`)

1. Estágio de build: `node:26.13.1-trixie-slim` fixado por digest. O pnpm entra por
   `npm install -g pnpm@12.24.0 --ignore-scripts` (o Node 26 não traz mais o
   corepack). `pnpm install --frozen-lockfile` sem scripts; `pnpm deploy --prod`
   gera só as dependências de produção.
2. Estágio final: `gcr.io/distroless/nodejs26-debian13:nonroot` fixado por digest.
   Sem shell, sem gerenciador de pacotes, usuário `nonroot` (uid 65532).
3. `scripts/check-image.sh` reprova a imagem se: o usuário for root ou vazio; houver
   porta exposta além de `7400`; o histórico tiver `ADD` de URL; a imagem tiver
   `/bin/sh`; o `node` dentro dela não for da linha 26.
4. Healthcheck pelo próprio Node (não existe `curl` na distroless):
   `node -e "fetch('http://127.0.0.1:7400/healthz')..."`.

### Regras do pipeline

1. Toda action fixada por SHA de commit, com a versão em comentário. Releases com
   pelo menos 7 dias.
2. `permissions: {}` no topo de cada workflow; cada job pede só o que usa.
   `actions/checkout` com `persist-credentials: false`. Sem `pull_request_target`.
3. Ferramentas pelo `jdx/mise-action`, a partir do `mise.toml` (as mesmas versões
   da máquina local) e do `mise.ci.toml` (`MISE_ENV=ci`, só no CI). Nada de
   `curl | sh`. **Scanners como binários verificados pelo mise (aqua, com checksum),
   não como actions de terceiros**: tags de actions populares já foram sequestradas
   para rodar código malicioso nos runners (o caso `tj-actions/changed-files`, em
   2025, vazou segredos de milhares de repositórios). Com o binário fixado e
   verificado, a action some da cadeia.
4. Todo job tem `timeout-minutes`. Workflows com `concurrency` para cancelar
   execuções antigas do mesmo PR.
5. Sem cache no `release.yml` (evita envenenamento de cache no artefato publicado).
6. Imagens usadas no CI (build, base, ZAP) fixadas por digest.
7. Dependabot para `npm`, `github-actions` e `docker`, semanal, com `cooldown` de 7
   dias.

## Workflows

| Workflow | Gatilho | Jobs |
|---|---|---|
| `ci.yml` | PR, push em `main` | `commits` (`cog check` no intervalo do PR) · `lint` (`biome ci`) · `typecheck` (`tsc -b`) · `test` (Vitest + cobertura ≥ 90%) · `sandbox` (`tests/sandbox/run.sh`) |
| `security.yml` | PR, push em `main`, semanal | `gitleaks` (histórico inteiro) · `pnpm-audit` · `osv-scanner` · `semgrep` (`p/typescript`, `p/nodejs`, `p/secrets`, `p/github-actions` + `semgrep/`, SARIF no GitHub) · `workflows` (`actionlint`, `zizmor`) · `codeql` (JavaScript/TypeScript, Actions) |
| `scorecard.yml` | push em `main`, semanal | OpenSSF Scorecard, publica resultado |
| `dast.yml` | PR, semanal | `zap`: constrói a imagem, roda endurecida (`--read-only --cap-drop=ALL --security-opt no-new-privileges`, porta em `127.0.0.1`), espera o `/healthz`, roda o ZAP baseline (regras de cabeçalho como FAIL) e confere que `Host` estranho recebe `421` |
| `release.yml` | PR que muda imagem ou app, tag `v*`, `workflow_dispatch` | `image`: build → Hadolint → `check-image.sh` → Trivy + Grype (alta/crítica com correção reprova) → segredos nas camadas (Trivy `--scanners secret`) → SBOM (Syft) · `publish` (só em tag): push no GHCR, cosign keyless, attestation SLSA e do SBOM |

Regras próprias do Semgrep (`semgrep/`, cada uma com arquivo de teste), tiradas das
regras de segurança do produto:

- `ts-no-shell`: `child_process` com `exec`/`execSync` ou `spawn(..., {shell: true})`.
- `ts-no-raw-sql`: `sql.raw(...)` ou template string com interpolação passada a
  `exec`/`prepare`/`run`.
- `ts-no-insecure-random`: `Math.random()` em código de servidor (tokens e ids usam
  `crypto`).
- `ts-no-bind-all`: o literal `"0.0.0.0"` em código TypeScript (só o `Containerfile`
  pode usá-lo, regra 6 acima).
- `react-no-dangerous-html`: `dangerouslySetInnerHTML` (já preparada para a fase 2).

Lint do Biome além do `recommended`: `noExplicitAny`, `noNonNullAssertion`,
`noDangerouslySetInnerHtml` e `noConsole` (fora de `main.ts`) como erro.

## Casos de teste

| ID | Cenário | Entrada | Resultado esperado | Tipo |
|---|---|---|---|---|
| T01 | Healthcheck | `GET /healthz` com `Host` permitido | `200`, `{"status":"ok"}`, JSON | unidade (`app.request`) |
| T02 | Rota desconhecida | `GET /nada` | `404`, `{"error":"not_found"}` | unidade |
| T03 | Erro interno não vaza | rota de teste que lança `Error("segredo /home/x")` | `500`, `{"error":"internal"}`; corpo sem "segredo" nem caminho | unidade |
| T04 | Cabeçalhos de segurança | respostas `200`, `404`, `421` e `500` | todos os cabeçalhos da regra 4; sem `X-Powered-By`/`Server` | unidade |
| T05 | `Host` permitido | `127.0.0.1:7400` e `LOCALHOST:7400` | passa para a rota | unidade |
| T06 | `Host` estranho | `evil.example`, `127.0.0.1:7401`, `127.0.0.1.evil.example:7400` | `421`, `{"error":"misdirected_request"}` | unidade |
| T07 | Sem `Host` | requisição sem o cabeçalho | `421` | unidade |
| T08 | Qualquer `Host` fora da lista é recusado | string arbitrária gerada (fast-check) | `421`, a menos que seja igual a um item da lista | propriedade |
| T09 | Configuração padrão | ambiente vazio | host `127.0.0.1`, porta `7400` | unidade |
| T10 | Configuração inválida | `MORELIFE_PORT=abc`, `0`, `70000`; `MORELIFE_HOST=""` | erro tipado, sem exceção | unidade |
| T11 | Processo: sobe e responde | processo real numa porta livre | `/healthz` responde `200` | integração |
| T12 | Processo: configuração inválida | `MORELIFE_PORT=abc` | mensagem em stderr, sem stack trace, saída 1 | integração |
| T13 | Processo: `SIGTERM` | sinal com o servidor no ar | sai com 0 | integração |
| T14 | Imagem: não-root, sem shell, Node 26 | imagem construída | `check-image.sh` sai com 0 | integração (CI) |
| T15 | Imagem endurecida funciona | `docker run --read-only --cap-drop=ALL --security-opt no-new-privileges` | `/healthz` responde `200` pela porta em `127.0.0.1` | integração (CI) |
| T16 | Testes rodam no sandbox | `scripts/sandbox.sh pnpm test` | testes passam, sem rede | integração (bash) |
| T17 | Código de saída preservado | `scripts/sandbox.sh sh -c 'exit 7'` | saída 7 | integração (bash) |
| T18 | Já dentro de namespace | `sandbox.sh` num namespace de usuário | roda direto, aviso em stderr, mesma saída | integração (bash) |
| T19 | Pastas de saída têm escrita | criar arquivo em `.cache/` e `coverage/` | funciona | integração (bash) |

Os testes do sandbox (T16–T19, S17–S25) ficam em `tests/sandbox/run.sh`, em bash
puro. No CI, o job habilita namespaces de usuário no runner
(`kernel.apparmor_restrict_unprivileged_userns=0`) e instala o `bubblewrap` via apt.

## Casos de segurança (prova dos gates)

Cada caso é um PR descartável (`test/ci-gate-NN`), em rascunho. Esperado: CI vermelho
no job indicado. Depois o PR é fechado sem merge e a branch apagada. O resultado
(link do run) fica na seção "Resultado" deste documento.

Os hooks locais bloqueariam vários desses commits. Para não usar `--no-verify`, os
commits são criados direto no GitHub pela API (`gh api`), como faria um contribuidor
sem os hooks. É exatamente o cenário que o CI precisa cobrir.

| ID | Falha proposital | Entrada | Job que deve bloquear |
|---|---|---|---|
| S01 | Erro de lint | `any` explícito | `ci / lint` |
| S02 | Erro de tipo | `const x: number = "a"` | `ci / typecheck` |
| S03 | Teste falhando | `expect(1).toBe(2)` | `ci / test` |
| S04 | Cobertura baixa | função nova sem teste | `ci / test` (cobertura) |
| S05 | Commit fora do padrão | mensagem `update stuff` | `ci / commits` |
| S06 | Pacote com CVE conhecida | `lodash@4.17.20` (CVE-2021-23337) | `pnpm-audit`, `osv-scanner` |
| S07 | Pacote com script de instalação | `core-js` (tem `postinstall`) | `ci` na instalação (`ERR_PNPM_IGNORED_BUILDS`) |
| S08 | Versão publicada há menos de 7 dias | uma versão escolhida na hora | `ci` na instalação (`minimumReleaseAge`) |
| S09 | Workflow inseguro | action por tag (`@v4`) + `pull_request_target` | `workflows` (zizmor) |
| S10 | Shell no servidor | `exec("ls " + entrada)` | `semgrep` (regra própria) |
| S11 | SQL montado por string | `db.exec(\`... ${entrada}\`)` | `semgrep` (regra própria) |
| S12 | Servidor em todas as interfaces | `serve({ hostname: "0.0.0.0" })` | `semgrep` (regra própria) |
| S13 | Segredo falso | chave com formato real, gerada na hora | push protection do GitHub ou `gitleaks` |
| S14 | Imagem como root | `USER root` no estágio final | `release / image` (`check-image.sh`) |
| S15 | Base com CVE crítica | estágio final trocado por uma imagem Node antiga, fixada por digest | `release / image` (Trivy, Grype) |
| S16 | Cabeçalho de segurança removido | tirar a CSP do middleware | `ci / test` (T04) e `dast / zap` |

Casos do sandbox (automatizados em `tests/sandbox/run.sh`, não são PRs):

| ID | Ataque | Comando dentro do sandbox | Resultado esperado |
|---|---|---|---|
| S17 | Plantar hook do git | escrever em `.git/hooks/pre-commit` | falha (só leitura) |
| S18 | Exfiltrar por rede | conectar em `1.1.1.1:443` e resolver DNS | falha |
| S19 | Ler credenciais | ler `$HOME/.ssh`, `$HOME/.config/gh`, `$HOME/.npmrc` | não existem |
| S20 | Ler token do ambiente | `GH_TOKEN=falso` e `NPM_TOKEN=falso` fora; `echo` dentro | vazio |
| S21 | Escrever fora do projeto | criar arquivo no `$HOME` e em `/tmp` | não persiste no host |
| S22 | Alterar arquivo que roda no host | criar arquivo na raiz do projeto | falha (só leitura) |
| S23 | Usar sockets do host | listar `/run` (D-Bus, Wayland, ssh-agent) | vazio |
| S24 | Envenenar outro pacote | escrever em `node_modules/<pacote>/index.js` | falha (só leitura) |
| S25 | Script de instalação na preparação | pacote local de teste com `postinstall` que cria um arquivo-marcador | marcador não existe depois do `sandbox.sh` (a instalação roda com `--ignore-scripts`) |

## Dependências desta leva (pedem sua aprovação)

Versões com 7+ dias em 2026-12-06 (corte: 2026-11-29).

| Pacote | Versão | Publicada | Uso |
|---|---|---|---|
| `hono` | 4.13.23 | 2026-11-26 | HTTP e middleware de cabeçalhos (`secureHeaders`) |
| `@hono/node-server` | 2.1.11 | 2026-11-20 | adaptador do Hono para o Node |
| `zod` | 4.6.7 | 2026-10-12 | validação da configuração |
| `typescript` (dev) | 7.0.2 | 2026-07-08 | `tsc -b` |
| `@types/node` (dev) | 26.6.11 | 2026-11-26 | tipos do Node |
| `@biomejs/biome` (dev) | 2.6.9 | 2026-11-24 | lint e formatação |
| `vitest` (dev) | 5.1.2 | 2026-11-25 | testes |
| `@vitest/coverage-v8` (dev) | 5.1.2 | 2026-11-25 | cobertura |
| `fast-check` (dev) | 4.11.0 | 2026-11-21 | testes de propriedade |

## Versões a fixar no CI

| Item | Versão | SHA / digest / data |
|---|---|---|
| `actions/checkout` | v7.0.1 | `3d3c42e5aac5ba805825da76410c181273ba90b1` |
| `jdx/mise-action` | v5.4.0 | `3277a0f272901982804abc53abd93520db809be4` |
| `github/codeql-action` | v4.39.5 | `915412ff23e8b7659517e607487dbeae018f2934` |
| `ossf/scorecard-action` | v2.6.0 | `23f22cd43608bae7a1f1fa2603d7314dee9538a5` |
| `actions/upload-artifact` | v7.0.2 | `cf430e030ddbb5b0abf93d22962f4752f3646cd9` |
| `actions/attest-build-provenance` | v4.2.2 | `4d101475d8b20a2381f78447822ac1eab6504dd8` |
| `actions/attest-sbom` | v4.1.0 | `c604332985a26aa8cf1bdc465b92731239ec6b9e` |
| `semgrep` (`mise.ci.toml`, pypi) | 1.187.0 | 2026-11-24 |
| `osv-scanner` (`mise.ci.toml`, aqua) | 2.7.1 | 2026-11-09 |
| `trivy` (`mise.ci.toml`, aqua) | 0.76.2 | 2026-11-05 |
| `grype` (`mise.ci.toml`, aqua) | 0.122.1 | 2026-11-18 |
| `syft` (`mise.ci.toml`, aqua) | 1.57.2 | 2026-11-16 |
| `cosign` (`mise.ci.toml`, aqua) | 3.1.6 | 2026-11-25 |
| Imagem de build | `node:26.13.1-trixie-slim` | `sha256:abe7e5a82b61a8ef67b315b85497c9e65173387ccf2f4a029248184b8e020be5` (2026-11-24) |
| Imagem final | `gcr.io/distroless/nodejs26-debian13:nonroot` | `sha256:856db4bb580bcae43603aeba041fb63ed778add6d65a48a09dcdf6005a271b2c` |
| ZAP | `ghcr.io/zaproxy/zaproxy:2.17.0` | `sha256:9624669db72f54d86c4b46a7064518bd9bf79d8c61a4c31befa9923489f328af` (a 2.17.1 tem menos de 7 dias) |
| `bubblewrap` | o do sistema (Arch no host, apt no CI) | — |

## Dados de teste

Sem fixtures nesta leva. O pacote local com `postinstall` do S25 fica em
`tests/sandbox/fixtures/` e só cria um arquivo-marcador.

## Critério de pronto

- [x] T01–T19 e S17–S25 automatizados e passando.
- [x] Cobertura de linhas de `apps/server/src` ≥ 90% (a regra para `domain/` e
  `application/` passa a valer quando eles existirem, na fase 2).
- [x] Todos os workflows verdes no PR desta leva; `release.yml` verde em ensaio.
- [x] S01–S16 vermelhos no job esperado, com links registrados aqui.
- [x] Ruleset da `main` exige `commits`, `lint`, `typecheck`, `test`, `sandbox`,
  `gitleaks`, `pnpm-audit`, `osv-scanner`, `semgrep`, `workflows`, `image` e `zap`.
  CodeQL fica de fora até uma semana sem falso positivo.
- [x] `CLAUDE.md` com a regra do `0.0.0.0` dentro do contêiner (regra 6).
- [x] Falhas não óbvias registradas em `docs/problems/`.

## Riscos

- **Dependência transitiva com script de instalação.** Ferramentas de build (Vite,
  Vitest) às vezes puxam pacotes com `postinstall`, e o pnpm vai recusar a
  instalação. Mitigação: caso a caso, `allowBuilds: { pacote: false }` quando o
  pacote funciona sem o script (o comum: o binário vem por dependência opcional);
  `true` só com a sua aprovação, registrado no PR.
- **TypeScript 7** é o compilador novo, reescrito em Go. Se alguma peça (Vitest,
  Biome, tipos do Hono) não se der bem com ele, caímos para a última 6.x.
- **Node da distroless ≠ Node do mise.** A imagem traz o Node que o Distroless
  empacota (linha 26, mas o patch pode diferir). Mitigação: `check-image.sh` confere
  a linha; a diferença de patch fica registrada.
- **Digest da distroless sem data confiável.** As imagens Distroless usam data fixa
  (1970) por reprodutibilidade, então a regra dos 7 dias não dá para conferir pelo
  metadado. Mitigação: o digest é atualizado só pelo Dependabot, com cooldown de 7 dias.
- **Dependabot e o nome `Containerfile`.** Se o Dependabot ou o Scorecard não
  reconhecerem o nome, o arquivo passa a se chamar `Dockerfile` (o Podman lê os dois).
- **CI usa Docker, o PC usa Podman.** A imagem é a mesma (OCI), mas as flags do Quadlet
  só são exercitadas na fase 2. Mitigação: T15 roda com as mesmas restrições.
- **Semgrep `p/*`** baixa regras na hora; o conjunto muda sem aviso. Mitigação: só
  as regras próprias de `semgrep/` bloqueiam; as do registro vão para o painel de
  segurança.
- **ZAP baseline num hello world** prova o pipeline, não o produto. Aceito: o alvo
  cresce a cada fase.
- **Sandbox pulado dentro de outro namespace.** Dentro do ai-jail o próprio jail já
  isola. Aceito e documentado; o aviso em stderr deixa isso visível.
- **Scorecard** penaliza coisas fora do nosso controle (ex.: um mantenedor só).
  Só informativo.

## Resultado

Registrado em 2026-12-06. Os PRs de prova tinham como base a `ci/pipeline` e foram
criados pela API de dados do Git (um commit por caso, sem hooks locais).

**PR desta leva (#1), todos os workflows verdes:** [ci](https://github.com/DaviFelype/morelife/actions/runs/47726547380),
[security](https://github.com/DaviFelype/morelife/actions/runs/47726547496), [dast](https://github.com/DaviFelype/morelife/actions/runs/47726547374),
[release](https://github.com/DaviFelype/morelife/actions/runs/47726547427) (ensaio: `publish` pulado fora de tag). Cobertura de 100%
(linhas e ramos), 38 testes; `tests/sandbox/run.sh` com 0 falhas e 0 casos pulados.

| ID | PR | Bloqueado por | Run |
|---|---|---|---|
| S01 | #2 | `ci / lint` (`noExplicitAny`) | [ci](https://github.com/DaviFelype/morelife/actions/runs/47726802661/job/146326852822) |
| S02 | #3 | `ci / typecheck` | [ci](https://github.com/DaviFelype/morelife/actions/runs/47726813116/job/146326885361) |
| S03 | #4 | `ci / test`; também `ci / sandbox` | [ci](https://github.com/DaviFelype/morelife/actions/runs/47726825030/job/146326924842) |
| S04 | #5 | `ci / test` (cobertura abaixo de 90%) | [ci](https://github.com/DaviFelype/morelife/actions/runs/47726833496/job/146326952948) |
| S05 | #6 | `ci / commits` | [ci](https://github.com/DaviFelype/morelife/actions/runs/47726844329/job/146326988324) |
| S06 | #7 | `pnpm-audit`, `osv-scanner` (`lodash 4.17.20`, CVE-2021-23337); também `release / image` (Trivy e Grype acharam o lodash na imagem) | [security](https://github.com/DaviFelype/morelife/actions/runs/47726854578/job/146327020034) |
| S07 | #8 | instalação em todos os jobs com dependências (`ERR_PNPM_IGNORED_BUILDS: core-js@3.51.0`) | [ci](https://github.com/DaviFelype/morelife/actions/runs/47726866176/job/146327054922) |
| S08 | #9 | instalação em todos os jobs com dependências (`ERR_PNPM_MINIMUM_RELEASE_AGE_VIOLATION`, `@biomejs/biome 2.6.10` de 2026-12-03) | [ci](https://github.com/DaviFelype/morelife/actions/runs/47726878525/job/146327093120) |
| S09 | #10 | `security / workflows` (zizmor: action sem SHA, `pull_request_target`); também CodeQL (Actions) e Semgrep do registro | [security](https://github.com/DaviFelype/morelife/actions/runs/47726888909/job/146327124639) |
| S10 | #11 | `security / semgrep` (`ts-no-shell`) | [security](https://github.com/DaviFelype/morelife/actions/runs/47726900433/job/146327159319) |
| S11 | #12 | `security / semgrep` (`ts-no-raw-sql`) | [security](https://github.com/DaviFelype/morelife/actions/runs/47726909692/job/146327190881) |
| S12 | #13 | `security / semgrep` (`ts-no-bind-all`) | [security](https://github.com/DaviFelype/morelife/actions/runs/47726919570/job/146327222925) |
| S13 | #14 | `security / gitleaks` (`github-pat`). A push protection do GitHub **não** bloqueou o commit criado pela API de dados do Git | [security](https://github.com/DaviFelype/morelife/actions/runs/47726929222/job/146327255956) |
| S14 | #15 | `release / image` (Hadolint DL3002, antes do build) | [release](https://github.com/DaviFelype/morelife/actions/runs/47726940199/job/146327289208) |
| S15 | #16 | `release / image`: gate de configuração (Node 20), Trivy (14 CVEs, uma crítica no `libssl3`) e Grype; também `dast / zap` (o Node 20 não roda TypeScript, então o servidor nem sobe) | [release](https://github.com/DaviFelype/morelife/actions/runs/47726949606/job/146327318603) |
| S16 | #18 | `ci / test` (T04); também `ci / sandbox` | [ci](https://github.com/DaviFelype/morelife/actions/runs/47727890329/job/146330264561) |

Observações:

- **S16 foi refeito.** A primeira versão (#17) usava `contentSecurityPolicy: false`,
  que não é um valor válido, e o `typecheck` falhou por esse motivo. A nova versão
  apaga o bloco da CSP.
- **O ZAP não pegou o S16.** A regra 10038 do ZAP só avalia respostas HTML, e o hello
  world só responde JSON. A CSP é garantida pelo T04 por enquanto; o ZAP passa a
  valer para ela quando o front servir HTML (fase 2). A tabela de casos de segurança
  previa `dast / zap` também; o resultado real fica registrado aqui.
- **gitleaks vermelho em quase todos os PRs:** contaminação do S13, porque o checkout
  com `fetch-depth: 0` baixa todas as branches. Ver
  `docs/problems/2026-12-06-gitleaks-scans-every-branch.md`.
- **Node da imagem:** a distroless traz o Node 26.14.0; o mise fixa 26.13.1. A linha
  confere (`check-image.sh`), como previsto nos riscos.
- **Nenhuma dependência precisou de script de instalação:** `allowBuilds` continua vazio.
- **Ajustes do sandbox** durante a implementação: Vitest com `--configLoader native` e
  relatórios em `coverage/report`. Ver
  `docs/problems/2026-12-06-vite-config-writes-to-node-modules.md`.
- **S25 provado de verdade:** o projeto descartável autoriza o script em `allowBuilds`
  (sem isso, o pnpm sozinho já bloquearia, e o teste passaria à toa); um controle
  confirma que o script roda numa instalação normal; e tirar o `--ignore-scripts` do
  `sandbox.sh` faz o S25 falhar.
