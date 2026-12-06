#!/usr/bin/env bash
# Installs every developer tool pinned in mise.toml and the git hooks.
# Safe to run again: each step skips work that is already done.
#
# Run it on the host, not inside ai-jail. The sandbox blocks the download
# hosts, and it maps the host's mise installs read-only.
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$root"

info() { printf '\033[1;34m==>\033[0m %s\n' "$*"; }
warn() { printf '\033[1;33mwarning:\033[0m %s\n' "$*" >&2; }
fail() { printf '\033[1;31merror:\033[0m %s\n' "$*" >&2; exit 1; }

for cmd in mise git bwrap curl; do
  command -v "$cmd" >/dev/null || fail "'$cmd' not found; install it first"
done

if ! curl -fsS -m 10 -o /dev/null https://nodejs.org/dist/index.json; then
  fail "cannot reach nodejs.org (running inside ai-jail?)"
fi

info "Trusting mise.toml"
mise trust --quiet "$root/mise.toml"

info "Installing the pinned tools"
mise install

info "Installed versions"
mise exec -- bash -c '
  set -e
  node --version
  pnpm --version
  cog --version
  lefthook version
  gitleaks version
  actionlint -version | head -n1
  zizmor --version
  hadolint --version
'

# Needed later, not by the tools above: warn instead of failing.
command -v podman >/dev/null || warn "podman not found; the server runs on rootless Podman from phase 2 on"
command -v chromium >/dev/null || warn "chromium not found; 'morelife' opens the app with chromium --app"

# Pushing files under .github/workflows/ needs the `workflow` scope.
if command -v gh >/dev/null && gh auth status >/dev/null 2>&1; then
  if ! gh auth status 2>&1 | grep -q "'workflow'"; then
    warn "gh token lacks the workflow scope; run: gh auth refresh -h github.com -s workflow"
  fi
else
  warn "gh is missing or not logged in; run: gh auth login"
fi

if [[ -f lefthook.yml ]]; then
  info "Installing git hooks"
  mise exec -- lefthook install
fi

info "Done"
