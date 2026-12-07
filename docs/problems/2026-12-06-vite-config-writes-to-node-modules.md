# 2026-12-06 — Vitest não sobe dentro do sandbox

- **Status:** resolvido
- **Commits/PRs:** `caf463a`, `887ab27` (PR #1)

## Sintoma

```
Error: ENOENT: no such file or directory, mkdir '/home/davis/Projects/morelife/node_modules/.vite-temp'
```

Depois de contornado esse, a cobertura falhou com:

```
Error: EROFS: read-only file system, rmdir '/home/davis/Projects/morelife/coverage'
```

## Causa raiz

1. O carregador padrão de configuração do Vite empacota o `vitest.config.ts` e grava
   a cópia em `node_modules/.vite-temp`. Dentro do `scripts/sandbox.sh`, o
   `node_modules` é só leitura de propósito (S24).
2. O Vitest apaga a pasta de relatórios inteira antes de escrever. No sandbox,
   `coverage/` é um ponto de montagem (`--bind`), e um ponto de montagem não pode
   ser removido.

## Solução

1. Os scripts rodam `vitest run --configLoader native`: o Node 26 importa o
   `vitest.config.ts` direto (remove os tipos), sem gravar nada.
2. Os relatórios vão para `coverage/report`, uma subpasta que pode ser apagada.

## Como evitar

O `tests/sandbox/run.sh` (T16) roda a suíte dentro do sandbox no CI. Ferramenta nova
que queira gravar em `node_modules` deve ser apontada para `.cache/`.
