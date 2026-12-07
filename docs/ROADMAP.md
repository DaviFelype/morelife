# Roadmap — morelife

Aplicação pessoal para organizar a vida: finanças, metas, conquistas e hábitos.
Roda no meu PC; eu digito `morelife` e ela abre com dashboards de progresso
(finanças, academia, leitura, estudo), avisos e metas. Depois, o celular passa a
acompanhar e registrar pelo mesmo servidor.

> Status: **aprovado em 2026-12-06** (decisões D1–D16 na seção 7).

---

## 1. Visão geral

| Item | Valor |
|---|---|
| Comando | `morelife` (abre o app) e `morelife status \| logs \| backup \| sync \| update` |
| Módulos, nesta ordem | finanças → metas → conquistas → hábitos |
| Onde os dados ficam | um arquivo SQLite num volume do contêiner, no meu PC (disco com LUKS) |
| Celular | fase 12: PWA servida pelo `tailscale serve` |
| Usuários | um só (eu). Nada de multiusuário |

**Regra inegociável:** nenhum dado bancário real entra antes de existirem
autenticação, sessões e backup criptografado (fases 3 e 5). Até a fase 6, só
dados sintéticos.

## 2. Arquitetura

### 2.1 Visão de implantação

```
 PC (Omarchy, disco LUKS)
 ┌───────────────────────────────────────────────────────────────────────────┐
 │                                                                           │
 │  `morelife` ──► chromium --app=http://127.0.0.1:PORT                      │
 │                        │                                                  │
 │                        ▼ HTTP só em 127.0.0.1                             │
 │  ┌─────────────────────────────────────────────┐   ┌──────────────────┐   │
 │  │ contêiner (Podman rootless + Quadlet)       │   │ apps/mcp (stdio) │   │
 │  │ read-only, cap-drop=ALL, usuário não-root   │◄──│ token com escopo │   │
 │  │                                             │   └──────────────────┘   │
 │  │  apps/server (Hono)                         │                          │
 │  │   ├─ serve apps/web (React, build estático) │                          │
 │  │   ├─ API /api/*                             │──► Meu Pluggy (HTTPS)    │
 │  │   └─ jobs: sync a cada 6h, avisos           │                          │
 │  │                                             │──► notify-send (desktop) │
 │  │  volume: morelife.db (SQLite, WAL)          │                          │
 │  └─────────────────────────────────────────────┘                          │
 │            ▲                                                              │
 │            │ fase 12: tailscale serve (HTTPS) ◄── celular (PWA)           │
 └───────────────────────────────────────────────────────────────────────────┘
```

- O servidor é um **serviço systemd de usuário** (gerado pelo Quadlet a partir de
  um arquivo `.container`): sobe no login, reinicia se cair e roda a sync mesmo com
  a janela fechada.
- `morelife` só abre a janela; se o serviço estiver parado, ele sobe antes.
- A porta escuta **só em `127.0.0.1`**. Nada na rede local alcança o app.

### 2.2 Visão lógica: monólito modular

Um processo, um banco, fronteiras rígidas entre módulos (ADR-0002).

```
apps/
  server/      → monta os módulos, HTTP (Hono), jobs, barramento de eventos
  web/         → React (vira PWA na fase 12)
  mcp/         → servidor MCP (stdio) que chama a API com token de escopo
  cli/         → o comando `morelife`
packages/
  contracts/   → schemas Zod compartilhados (validação + tipos front/back)
  kernel/      → tipos comuns: Money (centavos), Clock, Result, eventos
modules/
  finance/ | goals/ | achievements/ | habits/
    domain/       regras puras, sem I/O (saldos, faturas, regras de categoria)
    application/  casos de uso (RecordTransaction, SyncBank)
    infra/        repositórios SQLite, adapter do Pluggy
    http/         rotas: só traduz HTTP ↔ caso de uso
```

- **Regra de dependência:** `domain` não importa nada de fora; `application`
  depende só de `domain` e de portas (interfaces); `infra` e `http` implementam
  as portas. Um módulo nunca importa o interior de outro: só os contratos públicos.
- **Módulos conversam por eventos de domínio.** Exemplos: `finance` emite
  `TransactionRecorded`; `goals` reage atualizando o progresso e emite
  `GoalReached`; `achievements` reage registrando o marco no mural.
- **Integrações atrás de portas.** O Pluggy fica atrás de `BankFeed`; os testes
  usam uma implementação falsa, e trocar de provedor não toca o domínio.

## 3. Stack

| Camada | Escolha | Por quê |
|---|---|---|
| Linguagem | **TypeScript** (`strict`) de ponta a ponta | Tipos compartilhados entre front, back e MCP; o maior ecossistema de UI e gráficos. |
| Runtime | **Node 26 LTS** via `mise` | Traz `node:sqlite` e `crypto.argon2`, que evitam dependências nativas. |
| Pacotes | **pnpm 12** | Scripts de instalação bloqueados por padrão; `minimumReleaseAge` torna a regra dos 7 dias automática. |
| HTTP | **Hono** | Pequeno, sem dependências, middlewares de segurança prontos (CSP, CSRF). |
| Validação | **Zod** | Um schema vira validação de entrada e tipo TypeScript. |
| Banco | **SQLite** (WAL) + **Drizzle ORM** com migrations versionadas | Arquivo único: backup simples, migra para VPS sem mudar código. |
| Front | **React + Vite + TanStack Router/Query + Tailwind v4 + shadcn/ui** | shadcn consome design tokens em variáveis CSS: a identidade visual entra sem brigar com o framework. |
| Gráficos | ECharts ou Recharts (escolha na estratégia do primeiro dashboard) | Ambos cobrem o heatmap estilo GitHub. |
| Lint e formatação | **Biome** + `tsc --noEmit` | Um binário no lugar de ESLint + Prettier: menos dependências. |
| Testes | **Vitest**, **fast-check**, **MSW**, **Playwright** | Unidade, propriedade, HTTP falso e e2e no navegador. |
| DAST | **OWASP ZAP** contra o app rodando no CI | Aqui existe servidor web: DAST de verdade. |
| Contêiner | `Containerfile` multi-stage, imagem final **distroless**, **Podman rootless + Quadlet** | ADR-0005. |
| Commits | Conventional Commits verificados por **cocogitto** | Igual ao thedailybugle; gera CHANGELOG e versão. |
| Hooks locais | **lefthook** | gitleaks, Biome (no sandbox), actionlint, zizmor, hadolint, cog. |

Detalhes e alternativas: ADR-0001.

## 4. Segurança

### 4.1 Modelo de ameaças

O que protegemos: dados financeiros e o acesso de leitura às minhas contas pelo
Open Finance (credencial do Meu Pluggy).

| # | Ameaça | Defesa principal |
|---|---|---|
| A1 | Alguém na mesma rede tenta acessar o app | Servidor só em `127.0.0.1`; celular só via tailnet |
| A1b | Página web maliciosa alcança `127.0.0.1` pelo navegador (DNS rebinding) | Servidor recusa `Host` fora da lista permitida; login obrigatório |
| A2 | Celular perdido ou roubado | Login obrigatório mesmo dentro da tailnet; sessões revogáveis por dispositivo |
| A3 | Vazamento de backup | Backup criptografado antes de sair da máquina (restic) |
| A4 | Dependência npm maliciosa | pnpm com scripts bloqueados e versões com 7+ dias; sandbox bwrap; poucas dependências; OSV/audit no CI |
| A5 | XSS, CSRF, injeção de SQL | Zod em toda entrada, queries parametrizadas, CSP rígida, cookies `SameSite=Strict`, proteção CSRF |
| A6 | Imagem adulterada entre o CI e o PC | Assinatura cosign keyless + proveniência SLSA verificadas antes de rodar |
| A7 | Fuga do contêiner | Podman rootless: quem escapa vira meu usuário sem privilégio, nunca root |
| A8 | Vazamento por ferramentas de IA (MCP, LLM) | MCP com tokens por escopo, revogáveis e auditados; categorização por LLM só opt-in |

### 4.2 Defesa em camadas

| Camada | Medida |
|---|---|
| Disco | LUKS (já existe) |
| Rede | Só `127.0.0.1`; celular via `tailscale serve` com HTTPS (fase 12) |
| Autenticação | Passkey (WebAuthn, com o celular) como principal; reserva com senha Argon2id + TOTP (Microsoft Authenticator); códigos de recuperação offline |
| Sessão | Cookie `HttpOnly; Secure; SameSite=Strict`, 30 dias por dispositivo, rotação, revogação; reautenticação para conectar banco, gerar token do MCP e exportar dados |
| Web | Zod, Drizzle parametrizado, CSP sem `unsafe-inline`, CSRF, rate limit no login |
| Segredos | Credenciais do Pluggy fora do banco e do git (Podman secret ou arquivo `0600`); nunca chegam ao front |
| Backup | restic criptografado: HD externo, nuvem depois |
| Auditoria | Log de eventos de segurança (login, novo dispositivo, token criado, sync, exportação) |
| Push (fase 12) | Payload sem valores: só "você tem 1 aviso novo" |

Detalhes: ADR-0004.

### 4.3 Segurança no CI/CD

| Categoria | Ferramentas |
|---|---|
| Qualidade | Biome, `tsc --noEmit`, Vitest com cobertura ≥ 90% em `domain/` e `application/` |
| SAST | Semgrep (regras TS, segredos, Actions), CodeQL (JavaScript/TypeScript) |
| SCA | `pnpm audit`, OSV-Scanner, checagem de licenças, Dependabot com cooldown de 7 dias |
| Segredos | gitleaks (pre-commit e CI), secret scanning + push protection do GitHub |
| Workflows | zizmor, actionlint, actions fixadas por SHA, OpenSSF Scorecard |
| DAST | OWASP ZAP contra o app rodando; Playwright com casos de segurança (sessão, CSRF, CSP) |
| Contêiner | Hadolint, Trivy + Grype (CVE alta/crítica com correção reprova), segredos nas camadas, checagem de configuração |
| Proveniência | SBOM (Syft), assinatura cosign keyless, attestation SLSA, publicação no GHCR |
| Contínuo | Re-scan semanal da imagem publicada |

Detalhes: ADR-0005.

## 5. Processo de desenvolvimento

Igual ao thedailybugle.

### Ciclo de cada leva de trabalho
```
1. Estratégia de teste  →  docs/test-strategy/NNN-<tema>.md
2. Minha aprovação      →  (o agente só continua depois disso)
3. Testes falhando      →  commit `test(...)`             [RED]
4. Implementação mínima →  commit `feat(...)`/`fix(...)`  [GREEN]
5. Refatoração          →  commit `refactor(...)`
6. PR com CI verde      →  merge em main por rebase
```

### Documentação
| Pasta/arquivo | Conteúdo |
|---|---|
| `README.md` | O que é, como instalar e usar, arquitetura resumida. |
| `CLAUDE.md` | Regras curtas e imperativas para o agente. Menos de 100 linhas. |
| `CONTRIBUTING.md` | Ambiente, fluxo, commits, hooks, sandbox, testes. |
| `SECURITY.md` | Como reportar vulnerabilidades. |
| `CHANGELOG.md` | Gerado pelo cocogitto. |
| `docs/adr/` | Decisões de arquitetura, uma por arquivo. |
| `docs/test-strategy/` | Uma estratégia por leva de testes. |
| `docs/problems/` | Registro de problemas: sintoma, causa raiz, solução, como evitar. |

### Git
- `main` protegida: só via PR, histórico linear, merge por rebase. Checks
  obrigatórios entram no fim da fase 1.
- Branches: `feat/…`, `fix/…`, `chore/…`, `docs/…`, `test/…`, `ci/…`.
- Commits: `tipo(escopo): descrição`. Tipos `feat`, `fix`, `test`, `refactor`,
  `docs`, `ci`, `chore`, `build`, `perf`, `security`.
- Versões SemVer derivadas dos commits; tags imutáveis.

---

## 6. Fases

### Fase 0 — Decisões e ambiente (sem código de produto)
- [x] **0.1 Decisões** (seção 7), aprovadas em 2026-12-06.
- [x] **0.2 Ferramentas locais** (instaladas em 2026-12-06) via `scripts/bootstrap.sh`: node, pnpm, cocogitto,
  lefthook, gitleaks, actionlint, zizmor, hadolint (versões em `mise.toml`).
- [x] **0.3 Repositório GitHub** `DaviFelype/morelife`, público (configurado em 2026-12-06): LICENSE MIT,
  merge só por rebase, apagar branch após merge, secret scanning, push protection,
  private vulnerability reporting, alertas e correções do Dependabot, ruleset
  `protect-main` (versionado em `.github/rulesets/protect-main.json`).
  `dependabot.yml` entra na fase 1, junto com `package.json` e os workflows.
- [x] **0.4 Documentação base**: README, CLAUDE.md, CONTRIBUTING, SECURITY,
  ADR-0001 a ADR-0005, modelos de estratégia de teste e de problema.
- [x] **0.5 Hooks locais** (instalados pelo bootstrap): gitleaks, Biome, actionlint,
  zizmor, hadolint e `cog verify`.

**Pronto quando:** repositório público criado, `main` protegida e um commit
`chore: initial project scaffold` passando nos hooks.

Concluída em 2026-12-06 (commit `101010a`).

### Fase 1 — Pipeline de CI, CD e segurança (antes de qualquer funcionalidade)
- [x] Estratégia de teste 000 (aprovada em 2026-12-06).
- [x] Workspace pnpm mínimo (`pnpm-workspace.yaml` com as regras da ADR-0001) e
  um "hello world" HTTP só para o pipeline ter o que verificar.
- [x] `ci.yml`: Biome → tsc → Vitest + cobertura → checagem de commits → testes do sandbox.
- [x] `security.yml`: Semgrep, CodeQL, pnpm audit, OSV-Scanner, gitleaks, zizmor,
  actionlint, Scorecard.
- [x] `dast.yml`: ZAP contra o "hello world" rodando no contêiner.
- [x] `release.yml` (ensaio em PR; publicação só em tag): tag `v*` → imagem distroless → Hadolint, Trivy, Grype → SBOM
  → cosign + SLSA → GHCR.
- [x] `mise.ci.toml` e `dependabot.yml`.

**Pronto quando:** PRs com vulnerabilidades propositais (uma por gate) são
bloqueados, e os checks viram obrigatórios no ruleset.

Concluída em 2026-12-06 (PR #1). Resultado dos casos S01–S16 em
`docs/test-strategy/000-pipeline-ci.md` (PRs #2–#16 e #18).

### Fase 2 — Walking skeleton (ponta a ponta com dados falsos)
- [ ] Estratégia de teste 001 (inclui a escolha do driver SQLite, ver ADR-0001).
- [ ] Monorepo com `apps/server`, `apps/web`, `apps/cli`, `packages/contracts`,
  `packages/kernel` e um módulo de exemplo.
- [ ] SQLite + Drizzle + migrations; barramento de eventos.
- [ ] Contêiner endurecido rodando via Quadlet; `morelife` abre o Chromium em modo app.
- [ ] Tema neutro com design tokens (claro e escuro).

### Fase 3 — Autenticação
- [ ] Senha (Argon2id) + TOTP, passkey (WebAuthn), códigos de recuperação.
- [ ] Sessões por dispositivo (30 dias, rotação, revogação), reautenticação.
- [ ] Rate limit, CSRF, CSP, log de auditoria.

### Fase 4 — Núcleo do ledger
- [ ] Contas, partidas dobradas, categorias, lançamento manual (ADR-0003).
- [ ] Primeiro dashboard do mês. **A partir daqui já dá para usar o app no dia a dia**,
  com lançamentos manuais.

### Fase 5 — Backup
- [ ] Backup restic criptografado; `morelife backup` e `morelife restore` com teste
  de restauração.

### Fase 6 — Meu Pluggy (dados reais entram aqui)
- [ ] Adapter `BankFeed` para Inter, Nubank e Itaú; importação de todo o histórico.
- [ ] Sync a cada 6h + `morelife sync`.
- [ ] Regras de categorização que aprendem com as correções.
- [ ] Conciliação por sugestão (lançamento manual × transação do banco).
- [ ] Importação OFX/CSV como reserva.

### Fase 7 — Orçamentos e avisos
- [ ] Orçamento mensal por categoria.
- [ ] Avisos no app e no desktop: orçamento em 80% e 100%, transação incomum,
  fatura vencendo, falha na sync, consentimento expirando.

### Fase 8 — MCP
- [ ] `apps/mcp` com leitura via API e token de escopo.
- [ ] Escrita por escopo (`write:categorization`, `write:goals`…), sempre como
  proposta aprovada no app.

### Fase 9 — Metas
- [ ] Metas de qualquer área: alvo com prazo ou recorrentes, um nível de submetas.
- [ ] Progresso automático quando há fonte de dados (ledger), manual quando não há.
- [ ] Avisos de meta atingida e meta em risco.

### Fase 10 — Conquistas
- [ ] Mural sóbrio de marcos, sem gamificação, com avaliação retroativa.
- [ ] Heatmap estilo GitHub: geral no dashboard, por área em cada módulo;
  intensidade = % das metas e hábitos do dia cumpridos.

### Fase 11 — Hábitos
- [ ] Hábitos com métrica (sim/não, quantidade, tempo): academia, leitura, estudo.
- [ ] Hábitos alimentam metas e o heatmap.

### Fase 12 — Celular
- [ ] Tailscale + `tailscale serve`; PWA instalável.
- [ ] Passkey no celular; Web Push sem valores no payload.

---

## 7. Decisões (D1–D16 aprovadas em 2026-12-06; D17 herdada do processo do thedailybugle)

| # | Decisão | Resultado |
|---|---|---|
| D1 | Comando e módulos | Comando `morelife`. Módulos na ordem finanças → metas → conquistas → hábitos |
| D2 | Arquitetura e stack | Monólito modular TypeScript: Hono + SQLite/Drizzle + React/Vite/TanStack/Tailwind/shadcn. Módulos com domain/application/infra/http e comunicação por eventos de domínio (ADR-0001, ADR-0002) |
| D3 | Modelo contábil | Partidas dobradas, centavos inteiros, só BRL com a coluna de moeda já no schema (ADR-0003) |
| D4 | Automação bancária | Meu Pluggy com Inter, Nubank e Itaú, importando todo o histórico. Sync a cada 6h + manual. Categorização por regras que aprendem. LLM só opt-in. Conciliação por sugestão |
| D5 | Execução local | Servidor no PC como serviço de usuário; `morelife` abre `chromium --app`; subcomandos status, logs, backup, sync, update. Celular via Tailscale na fase 12 |
| D6 | Autenticação | Login sempre, inclusive no PC: passkey (com o celular) + reserva de senha Argon2id + TOTP (Microsoft Authenticator) + códigos de recuperação. Sessões de 30 dias, revogáveis. Reautenticação em ações sensíveis (ADR-0004) |
| D7 | Rede, segredos e backup | Só `127.0.0.1` + `tailscale serve`. Segredos fora do banco e do git. Backup restic criptografado (HD externo, nuvem depois) |
| D8 | MCP | `apps/mcp` acessa a API com tokens por escopo que eu libero (leitura e escrita), revogáveis e auditados |
| D9 | Avisos | Orçamento, transação incomum, fatura, sync, metas, consentimento. Canais: app + desktop; push sem valores na fase 12 |
| D10 | Metas | Qualquer área; alvo com prazo ou recorrentes; progresso automático ou manual; um nível de submetas |
| D11 | Conquistas | Mural sem gamificação, avaliação retroativa. Heatmap estilo GitHub: geral no dashboard e por área em cada módulo, intensidade = % das metas do dia cumpridas |
| D12 | Processo e ferramentas | Processo igual ao thedailybugle. pnpm (7 dias, scripts bloqueados), Biome, Vitest (≥ 90% em domain/application), fast-check, MSW, Playwright, ZAP, bwrap, ai-jail |
| D13 | Contêiner e CD | Podman rootless + Quadlet; imagem distroless fixada por digest; Hadolint, Trivy, Grype; SBOM; cosign keyless + SLSA; GHCR; `morelife update` verifica assinatura, faz backup e rollback automático; sem atualização automática (ADR-0005) |
| D14 | Repositório | Público: https://github.com/DaviFelype/morelife. Licença MIT. Fixtures sempre sintéticas, nunca de extratos reais |
| D15 | Identidade visual | Design tokens em variáveis CSS, claro e escuro desde o início. Tema neutro até eu entregar o design system |
| D16 | Autor dos commits | Meu nome e e-mail pessoal do git global, públicos no histórico (como no thedailybugle) |
| D17 | Idioma | Código, commits, CLAUDE.md, README e SECURITY em inglês; documentação de processo em pt-BR; conversa com o agente em pt-BR |
