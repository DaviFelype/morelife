# morelife

A personal life manager that runs on your own machine: finances, goals,
achievements and habits, in one place.

> **Status:** phase 1 (CI, CD and security pipeline). There is only a hello
> world server so far. See [docs/ROADMAP.md](docs/ROADMAP.md) (in Portuguese)
> for the plan.

## What it will do

- **Finances**: a double-entry ledger in integer cents, synced from Brazilian
  banks through Open Finance (Meu Pluggy), with
  rule-based categorization, budgets and alerts.
- **Goals**: targets with deadlines or recurring goals, for any area of life,
  with progress taken from the ledger or entered by hand.
- **Achievements**: a plain wall of milestones and a GitHub-style activity
  heatmap. No points, no levels.
- **Habits**: gym, reading, study, tracked by hand.

## How it runs

```
morelife ──► chromium --app ──► 127.0.0.1 ──► server in a rootless Podman container
                                              (systemd user service, SQLite file)
```

- The server listens on `127.0.0.1` only. A phone reaches it later through
  Tailscale.
- You always log in, with a passkey or a password plus TOTP.
- Container images are signed with cosign and carry SLSA provenance;
  `morelife update` checks both before running a new image.

## Architecture

A modular monolith in TypeScript: Hono, SQLite with Drizzle, React with Vite,
TanStack, Tailwind and shadcn/ui. Each module (`finance`, `goals`,
`achievements`, `habits`) has `domain`, `application`, `infra` and `http`
layers, and modules talk to each other through domain events.

The decisions behind it are recorded in [docs/adr/](docs/adr/).

## Development

```sh
scripts/bootstrap.sh   # pinned tools and git hooks
```

See [CONTRIBUTING.md](CONTRIBUTING.md) (in Portuguese) and
[SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE)
