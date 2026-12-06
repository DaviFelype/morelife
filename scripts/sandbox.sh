#!/usr/bin/env bash
# Runs a command that executes third-party code (anything from node_modules:
# Biome, tsc, Vitest, Vite, Playwright) inside bubblewrap:
#   - no network: dependencies are linked first, out here, with install
#     scripts disabled, so no package code runs with network access;
#   - the project is read-only except build and test output folders, so
#     nothing can plant git hooks, edit node_modules or change files that
#     later run on the host;
#   - HOME, /run and /tmp are empty (no SSH keys, gh token, agent sockets);
#   - a fixed list of environment variables (no tokens).
# The tests for this script come with phase 1 (docs/test-strategy/000).
#
# Usage: scripts/sandbox.sh <command> [args...]
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

# 125, like `env` and `docker run`: the sandbox failed, not the command.
fail() {
  printf 'sandbox.sh: %s\n' "$*" >&2
  exit 125
}

(($# > 0)) || fail "usage: scripts/sandbox.sh <command> [args...]"

# The initial user namespace maps every uid to itself. Anything else means we
# are already isolated by something (ai-jail, a container), where bubblewrap
# cannot nest. Read from the kernel, so an environment variable cannot fake it.
in_initial_user_namespace() {
  local inside outside count
  read -r inside outside count </proc/self/uid_map
  [[ $inside == 0 && $outside == 0 && $count == 4294967295 ]]
}

if ! in_initial_user_namespace; then
  printf 'sandbox.sh: already inside a user namespace (ai-jail, container); running without bubblewrap\n' >&2
  exec "$@"
fi

command -v bwrap >/dev/null || fail "bubblewrap (bwrap) not found; install it first"

# Tools pinned in mise.toml, resolved now: mise's own config stays hidden
# because users keep secrets in its [env] section.
path="$PATH"
if command -v mise >/dev/null; then
  mise_paths="$(cd "$root" && mise bin-paths 2>/dev/null | paste -sd: -)" || mise_paths=""
  if [[ -n $mise_paths ]]; then path="$mise_paths:$path"; fi
fi

# Download and link dependencies with every lifecycle script disabled: files
# land in node_modules, but no package code runs while the network is up.
# Packages that truly need a build step are listed in allowBuilds
# (pnpm-workspace.yaml) and rebuilt inside the sandbox.
if [[ -f $root/pnpm-lock.yaml ]]; then
  (cd "$root" && PATH="$path" pnpm install --frozen-lockfile --ignore-scripts --prefer-offline --silent) ||
    fail "pnpm install failed"
fi

mise_data="${MISE_DATA_DIR:-$HOME/.local/share/mise}"
playwright_browsers="${PLAYWRIGHT_BROWSERS_PATH:-$HOME/.cache/ms-playwright}"

args=(
  --ro-bind / /
  --dev /dev
  --proc /proc
  --tmpfs /tmp
  --tmpfs /run
  --tmpfs /home
  --tmpfs "$HOME"
  --unshare-all
  --unshare-user
  --disable-userns
  --die-with-parent
  --new-session
  --clearenv
)

for dir in /mnt /media /srv; do
  if [[ -d $dir ]]; then args+=(--tmpfs "$dir"); fi
done

# Node and pnpm (mise installs) and the Playwright browsers, read-only.
# Not the pnpm store or ~/.npmrc: they can hold registry tokens.
for dir in "$mise_data" "$playwright_browsers"; do
  if [[ -d $dir ]]; then args+=(--ro-bind "$dir" "$dir"); fi
done

args+=(--ro-bind "$root" "$root")

# Output folders, the only writable places. Tool caches go to .cache/
# (Vite and Vitest are pointed there in their configs, never node_modules).
writable=("$root/.cache" "$root/coverage" "$root/test-results" "$root/playwright-report")
for workspace in "$root"/apps/* "$root"/modules/* "$root"/packages/*; do
  if [[ -d $workspace ]]; then writable+=("$workspace/dist" "$workspace/coverage"); fi
done
for dir in "${writable[@]}"; do
  mkdir -p "$dir"
  args+=(--bind "$dir" "$dir")
done

args+=(
  --setenv PATH "$path"
  --setenv HOME "$HOME"
  --setenv XDG_CACHE_HOME "$root/.cache"
  --setenv PLAYWRIGHT_BROWSERS_PATH "$playwright_browsers"
  --setenv DO_NOT_TRACK 1
)
for name in USER LANG LC_ALL TERM CI NO_COLOR FORCE_COLOR TZ; do
  if [[ -n ${!name:-} ]]; then args+=(--setenv "$name" "${!name}"); fi
done

case "$PWD/" in
  "$root"/*) workdir="$PWD" ;;
  *) workdir="$root" ;;
esac
args+=(--chdir "$workdir")

exec bwrap "${args[@]}" -- "$@"
