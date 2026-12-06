# Como contribuir

## Ambiente

```sh
scripts/bootstrap.sh
```

Instala as versões fixadas em `mise.toml` (node, pnpm, cocogitto, lefthook,
gitleaks, actionlint, zizmor, hadolint) e ativa os hooks do git. Pode rodar de
novo quando quiser; ele só instala o que falta. Rode **no host**, fora do ai-jail.

## Fluxo de trabalho

1. **Estratégia de teste**: copie `docs/test-strategy/_template.md` para
   `docs/test-strategy/NNN-<tema>.md` e preencha. Ela precisa ser aprovada antes de
   qualquer código de produto.
2. **RED**: commit com os testes falhando (`test(escopo): ...`).
3. **GREEN**: commit com a implementação mínima (`feat(...)` ou `fix(...)`).
4. **Refatoração**: commits separados (`refactor(...)`).
5. **PR** para `main`. O merge só acontece com o CI verde e por **rebase**, para
   preservar os commits RED/GREEN.

## Branches

`feat/…`, `fix/…`, `chore/…`, `docs/…`, `test/…`, `ci/…`. Ninguém faz commit
direto em `main`.

## Commits

[Conventional Commits](https://www.conventionalcommits.org/), verificados pelo
`cog verify` no hook `commit-msg`:

```
tipo(escopo opcional): descrição curta no imperativo, em inglês
```

Tipos: `feat`, `fix`, `test`, `refactor`, `docs`, `ci`, `chore`, `build`, `perf`,
`security`. Escopos comuns: `finance`, `goals`, `achievements`, `habits`, `auth`,
`server`, `web`, `cli`, `mcp`, `container`. Mudanças incompatíveis usam `!`
(`feat!: ...`) ou o rodapé `BREAKING CHANGE:`.

## Hooks locais

| Hook | Verificações |
|---|---|
| `pre-commit` | `gitleaks`, Biome (dentro do sandbox, a partir da fase 2), `actionlint` e `zizmor` nos workflows, `hadolint` no `Containerfile` |
| `commit-msg` | `cog verify` |

Não use `--no-verify`. Se um hook falhar sem motivo claro, registre em
`docs/problems/`.

## Isolamento da máquina

Todo pacote npm é código de terceiros, e ferramentas como Biome, tsc, Vitest e
Vite executam esse código. Por isso:

- **Instalação sem scripts.** O pnpm 12 bloqueia scripts de instalação por padrão
  e só instala versões publicadas há 7 dias ou mais (`pnpm-workspace.yaml`, fase 1).
  Pacote que precise de script de build só entra em `allowBuilds` com aprovação.
- **Comandos que executam código de `node_modules` passam pelo sandbox**
  (bubblewrap: sem rede, `HOME` vazio, projeto só leitura exceto `.cache/`,
  `coverage/`, `test-results/`, `playwright-report/` e os `dist/` dos pacotes):

  ```sh
  scripts/sandbox.sh pnpm test
  scripts/sandbox.sh pnpm exec tsc --noEmit
  ```

  Antes de entrar no sandbox, o script roda `pnpm install --frozen-lockfile
  --ignore-scripts`: os arquivos são baixados com rede, mas nenhum código de
  pacote roda nesse momento. Dentro do ai-jail o sandbox não aninha; o script avisa
  e roda direto, e o isolamento fica com o jail.
- **`node_modules` é só leitura dentro do sandbox.** Assim, código de um pacote não
  consegue alterar outro pacote que depois roda no host. Caches de ferramentas vão
  para `.cache/`.

## Testes

Os comandos entram na fase 1, junto com o workspace pnpm:

```sh
scripts/sandbox.sh pnpm test              # Vitest
scripts/sandbox.sh pnpm test:coverage     # cobertura (≥ 90% em domain/ e application/)
scripts/sandbox.sh pnpm test:e2e          # Playwright
```

Fixtures ficam em `tests/fixtures/` e são **sempre sintéticas**. Nunca copie dados
de um extrato ou de uma conta real, nem "anonimizados".

## Dependências

Peça antes de adicionar uma dependência e justifique no PR. Prefira o que o Node
já oferece (`node:sqlite`, `node:crypto`, `fetch`). Versões fixas, e só releases
publicadas há pelo menos 7 dias. Exceção para correção de segurança urgente,
registrada no PR.

## Registro de problemas

Problema que levou tempo para entender vira um arquivo em `docs/problems/`, a partir
de `docs/problems/_template.md`.
