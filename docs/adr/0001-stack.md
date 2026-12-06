# ADR-0001 — Stack de desenvolvimento

- **Status:** aceita
- **Data:** 2026-12-06
- **Decisões relacionadas:** D2, D12

## Contexto

O morelife é um app web de um usuário só, com servidor local, dashboards ricos,
um servidor MCP e, mais tarde, uma PWA no celular. Guarda dados financeiros, então
a segurança da cadeia de suprimentos pesa tanto quanto a produtividade. A prioridade
é ter a ferramenta funcionando, sem objetivo de aprender uma linguagem específica.

## Decisão

- **TypeScript `strict` de ponta a ponta**: servidor, web, CLI e MCP compartilham
  tipos e schemas Zod (`packages/contracts`).
- **Node 26 LTS**, fixado em `mise.toml`. Ele traz duas peças que evitam
  dependências nativas (código C/C++ compilado na instalação, o tipo de pacote mais
  arriscado):
  - `node:sqlite`: SQLite embutido (3.54.1 no Node 26.13.1);
  - `crypto.argon2`: hash de senha Argon2id, sem o pacote `argon2`.
- **pnpm 12** com as regras abaixo em `pnpm-workspace.yaml` (fase 1). Opções
  conferidas na documentação do pnpm em 2026-12-06:

  | Opção | Valor | Efeito |
  |---|---|---|
  | `minimumReleaseAge` | `10080` (7 dias) | A regra dos 7 dias vira automática, inclusive para dependências transitivas. O padrão do pnpm é 1 dia |
  | `trustPolicy` | `no-downgrade` | Falha se uma versão nova tiver menos evidência de confiança (ex.: deixou de ter proveniência) do que as anteriores. Pega o caso de uma conta de mantenedor roubada publicando à mão |
  | `strictDepBuilds` | `true` (padrão) | Instalação falha se algum pacote tiver script de build não revisado |
  | `allowBuilds` | vazio | Nenhum pacote roda script de instalação. Exceções só com aprovação |
  | `blockExoticSubdeps` | `true` (padrão) | Dependências transitivas não podem vir de git ou URL solta |

- **Servidor:** Hono (HTTP), Zod (validação), Drizzle ORM com migrations versionadas.
- **Web:** React, Vite, TanStack Router e Query, Tailwind v4, shadcn/ui. Gráficos com
  ECharts ou Recharts, escolhidos na estratégia do primeiro dashboard.
- **Qualidade:** Biome (lint + formatação) e `tsc --noEmit`.
- **Testes:** Vitest, fast-check (propriedades), MSW (HTTP falso), Playwright (e2e),
  OWASP ZAP (DAST).
- **Ferramentas de desenvolvimento** fixadas em `mise.toml` e instaladas por
  `scripts/bootstrap.sh`.
- **Regra de supply chain:** só fixar versões publicadas há pelo menos 7 dias.
  Vale para pacotes npm, ferramentas, imagens base e GitHub Actions.

## Questão aberta: driver do SQLite

O Drizzle estável (0.45.x) não tem driver para o `node:sqlite`; só a linha 1.0, que
em 2026-12-06 ainda é release candidate (`1.0.0-rc.6`). As opções:

1. Drizzle 1.0 RC com `node:sqlite`: sem dependência nativa, mas com uma versão
   ainda não estável.
2. Drizzle 0.45 com `better-sqlite3`: estável, mas compila C++ na instalação e
   precisaria entrar em `allowBuilds`.
3. Drizzle 0.45 só para schema e migrations, com as queries rodando no
   `node:sqlite` por um adaptador próprio pequeno.

A escolha fica para a estratégia de teste 001 (fase 2), com um teste de
compatibilidade das migrations e do modo WAL. Se a 1.0 sair estável até lá, a
opção 1 vence.

## Alternativas

- **Python (FastAPI) + React:** duas linguagens e nenhum tipo compartilhado entre
  front e back.
- **Go + HTMX:** binário único e rápido, mas fraco para dashboards ricos e para a
  PWA.
- **Rust (como no thedailybugle):** ótima cadeia de auditoria, mas o front continuaria
  em TypeScript, e a produtividade em telas de CRUD e gráficos é menor.

## Consequências

- Uma linguagem só; os schemas Zod validam a entrada no servidor e tipam o front.
- O ecossistema npm é a maior superfície de ataque do projeto. Mitigações: as regras
  do pnpm acima, o sandbox bwrap (`scripts/sandbox.sh`), poucas dependências, e
  `pnpm audit` + OSV-Scanner no CI.
- A regra dos 7 dias atrasa correções urgentes. Exceção permitida para correção de
  segurança, pelo `minimumReleaseAgeExclude` e registrada no PR.
