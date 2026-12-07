# CLAUDE.md

Rules for AI agents working in this repository. Keep this file under 100 lines.

## Before anything
- Read `docs/ROADMAP.md`. Decisions in section 7 are final unless the user reopens them.
- Talk to the user in Brazilian Portuguese. Code, comments, commits and this file are in English.
- Process docs (`docs/ROADMAP.md`, `docs/adr/`, `docs/test-strategy/`, `docs/problems/`, `CONTRIBUTING.md`) are in pt-BR.
- The user cares most about architecture and security: explain the reasoning behind those choices.

## Process (TDD, mandatory)
1. Write `docs/test-strategy/NNN-<topic>.md` from `docs/test-strategy/_template.md`.
2. Stop and wait for the user to approve it. Never write product code before that.
3. Commit failing tests: `test(scope): ...` (RED).
4. Commit the minimal implementation: `feat(scope): ...` or `fix(scope): ...` (GREEN).
5. Commit cleanups separately: `refactor(scope): ...`.
6. Open a PR; merge only with green CI, using rebase (linear history).

## Git
- Never commit to `main`. Branches: `feat/`, `fix/`, `chore/`, `docs/`, `test/`, `ci/`.
- Conventional Commits, checked by `cog verify`. Extra type: `security`.
- Never bypass hooks (`--no-verify`). Fix the cause instead.
- Commit only when the user asks or the approved plan says so.

## Architecture (ADR-0002)
- Modules live in `modules/<name>/{domain,application,infra,http}`.
- `domain` is pure: no I/O, no clock, no randomness, no imports from other layers.
- `application` depends only on `domain` and on ports (interfaces) it defines.
- A module never imports another module's internals. Modules talk through domain
  events and the public contracts in `packages/contracts`.
- External services (Pluggy, notifications) sit behind ports with fake adapters for tests.

## Money (ADR-0003)
- Amounts are integer cents. Never use floats for money, not even in the UI layer.
- Every transaction has at least two postings that sum to zero.
- Every amount carries a currency (only `BRL` for now).

## TypeScript style
- `strict` on. No `any`, no non-null `!`, no `@ts-ignore`; narrow types instead.
- Biome and `tsc --noEmit` must pass.
- Validate every input crossing a boundary (HTTP, files, Pluggy, env) with Zod.
- Expected failures return a typed result; throw only for programmer errors.
- Small modules with one job each; pure functions where possible.
- Name things for what they do. No abbreviations except well-known ones (`id`, `url`).

## Comments
- Explain *why*, not *what*. No commented-out code. No TODOs without an issue link.

## Tests
- Tests never touch the internet. Use MSW or fake adapters, and fixtures in `tests/fixtures/`.
- Fixtures are always synthetic. Never copy data from a real bank statement.
- One behavior per test; the test name says the behavior.
- Every bug fix starts with a test that reproduces it.
- Coverage of `domain/` and `application/` stays at 90% or more.
- Ledger invariants get property tests (fast-check).

## Dependencies
- Ask before adding a package. Justify it in the PR. Prefer what Node already ships.
- Pin exact versions. Only use releases published at least 7 days ago.
- No packages with install scripts unless the user approves them in `allowBuilds`.
- Run anything from `node_modules` through `scripts/sandbox.sh` on the host.

## Security (product rules, each one has tests)
- The server listens on `127.0.0.1` only and rejects requests whose `Host` is not
  allowlisted (DNS rebinding). Inside the container it binds `0.0.0.0` in the
  container's own network namespace, and the port is published on the host's
  `127.0.0.1` only. `"0.0.0.0"` appears nowhere else (Semgrep enforces it).
- Every route except login requires a session; sensitive actions require re-authentication.
- Cookies are `HttpOnly; Secure; SameSite=Strict`. CSP without `unsafe-inline`.
- SQL only through Drizzle or parameterized queries. Never build SQL from strings.
- Secrets (Pluggy credentials, session keys) never go to the database, the git
  repository, the logs or the frontend.
- Security events (login, new device, token created, sync, export) go to the audit log.
- No real bank data before authentication and encrypted backup exist (phases 3 and 5).
- No telemetry. No data leaves the machine except to Pluggy, or to an LLM the user enabled.

## Logging
- Structured logs to stdout (the container collects them).
- Never log secrets, tokens, session ids, amounts or transaction descriptions.

## Problems
- When something breaks in a non-obvious way, record it in `docs/problems/`
  using `docs/problems/_template.md`, and link the commits or PRs.

## Environment
- Agents run inside ai-jail: network is filtered and SSH is unavailable.
  Push over HTTPS (`gh auth git-credential`). Tools come from the host's mise
  installs, read-only; if one is missing, ask the user to run `scripts/bootstrap.sh`.
