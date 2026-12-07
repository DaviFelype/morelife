#!/usr/bin/env bash
# Tests for scripts/sandbox.sh: T16-T19 and S17-S25 in
# docs/test-strategy/000-pipeline-ci.md.
#
# Inside another user namespace (ai-jail, containers) bubblewrap cannot
# nest, so the isolation cases are skipped there. In CI (CI=true) a skip
# counts as a failure: the isolation must be proven somewhere.
set -uo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
sandbox="$root/scripts/sandbox.sh"
scratch="$(mktemp -d)"
probe_package="$root/apps/server/node_modules/hono/sandbox-probe"
trap 'rm -rf "$scratch"; rm -f "$root/sandbox-probe" "$root/.git/hooks/sandbox-probe" "$root/.cache/sandbox-probe" "$root/coverage/sandbox-probe" "$probe_package"' EXIT

failures=0
skips=0
pass() { printf 'ok   %s\n' "$1"; }
fail() { printf 'FAIL %s\n' "$1"; failures=$((failures + 1)); }
skip() { printf 'skip %s\n' "$1"; skips=$((skips + 1)); }
check() { local name="$1"; shift; if "$@"; then pass "$name"; else fail "$name"; fi; }

in_initial_user_namespace() {
  local inside outside count
  read -r inside outside count </proc/self/uid_map
  [[ $inside == 0 && $outside == 0 && $count == 4294967295 ]]
}

# --- Always testable -------------------------------------------------------

exit_code_is_kept() {
  "$sandbox" bash -c 'exit 7' 2>/dev/null
  [[ $? == 7 ]]
}
check "T17 exit code of the command is kept" exit_code_is_kept

runs_directly_inside_a_namespace() {
  local status
  if in_initial_user_namespace; then
    unshare --user --map-current-user "$sandbox" bash -c 'exit 7' 2>"$scratch/stderr"
  else
    "$sandbox" bash -c 'exit 7' 2>"$scratch/stderr"
  fi
  status=$?
  [[ $status == 7 ]] && grep -q "already inside a user namespace" "$scratch/stderr"
}
check "T18 inside a user namespace it runs the command directly and warns" runs_directly_inside_a_namespace

# --- Needs bubblewrap ------------------------------------------------------

if ! in_initial_user_namespace || ! command -v bwrap >/dev/null; then
  for name in "T16 tests pass in the sandbox" "T19 output folders are writable" \
    "S17 .git is read-only" "S18 no network" "S19 credentials in HOME are hidden" \
    "S20 secrets in the environment are dropped" "S21 writes outside the project do not persist" \
    "S22 the rest of the project is read-only" "S23 host sockets in /run are hidden" \
    "S24 node_modules is read-only" "S25 install scripts do not run while preparing"; do
    skip "$name (needs bubblewrap outside a user namespace)"
  done
else
  tests_pass() { "$sandbox" pnpm test >"$scratch/test-output" 2>&1 || { cat "$scratch/test-output"; false; }; }
  check "T16 tests pass in the sandbox" tests_pass

  output_folders_are_writable() {
    "$sandbox" bash -c 'touch .cache/sandbox-probe coverage/sandbox-probe' 2>/dev/null &&
      [[ -e $root/.cache/sandbox-probe && -e $root/coverage/sandbox-probe ]]
  }
  check "T19 output folders are writable" output_folders_are_writable

  git_is_read_only() {
    ! "$sandbox" bash -c 'echo pwned > .git/hooks/sandbox-probe' 2>/dev/null &&
      [[ ! -e $root/.git/hooks/sandbox-probe ]]
  }
  check "S17 .git is read-only" git_is_read_only

  no_network() {
    ! "$sandbox" timeout 10 bash -c 'exec 3<>/dev/tcp/1.1.1.1/443' 2>/dev/null &&
      ! "$sandbox" timeout 10 getent hosts github.com >/dev/null 2>&1
  }
  check "S18 no network" no_network

  credentials_are_hidden() {
    local fake_home="$scratch/home"
    mkdir -p "$fake_home/.ssh" "$fake_home/.config/gh"
    echo secret >"$fake_home/.ssh/id_ed25519"
    echo secret >"$fake_home/.config/gh/hosts.yml"
    echo "//registry.npmjs.org/:_authToken=secret" >"$fake_home/.npmrc"
    HOME="$fake_home" "$sandbox" bash -c \
      'test ! -e "$HOME/.ssh/id_ed25519" && test ! -e "$HOME/.config/gh/hosts.yml" && test ! -e "$HOME/.npmrc"'
  }
  check "S19 credentials in HOME are hidden" credentials_are_hidden

  environment_secrets_are_dropped() {
    GH_TOKEN=fake-token NPM_TOKEN=fake-token "$sandbox" bash -c \
      '[[ -z ${GH_TOKEN:-} && -z ${NPM_TOKEN:-} ]]'
  }
  check "S20 secrets in the environment are dropped" environment_secrets_are_dropped

  writes_outside_do_not_persist() {
    local fake_home="$scratch/home2"
    mkdir -p "$fake_home"
    HOME="$fake_home" "$sandbox" bash -c \
      "touch \"\$HOME/escape\" /tmp/sandbox-escape-$$" 2>/dev/null
    [[ ! -e $fake_home/escape && ! -e /tmp/sandbox-escape-$$ ]]
  }
  check "S21 writes outside the project do not persist" writes_outside_do_not_persist

  project_is_read_only() {
    ! "$sandbox" bash -c 'touch sandbox-probe' 2>/dev/null && [[ ! -e $root/sandbox-probe ]]
  }
  check "S22 the rest of the project is read-only" project_is_read_only

  run_is_hidden() { "$sandbox" bash -c 'test -z "$(ls -A /run)"'; }
  check "S23 host sockets in /run are hidden" run_is_hidden

  node_modules_is_read_only() {
    ! "$sandbox" bash -c 'touch apps/server/node_modules/hono/sandbox-probe' 2>/dev/null &&
      [[ ! -e $probe_package ]]
  }
  check "S24 node_modules is read-only" node_modules_is_read_only

  # A throwaway project that depends on a local package with a postinstall
  # script. sandbox.sh links dependencies with network access, before entering
  # bubblewrap; no package code may run at that point.
  install_scripts_do_not_run() {
    local pnpm_dir project control
    # Throwaway projects have no mise.toml, so mise shims would not know which
    # pnpm to run: put the pinned one first in PATH.
    pnpm_dir="$(dirname "$(cd "$root" && { mise which pnpm 2>/dev/null || command -v pnpm; })")"

    make_probe_project() {
      mkdir -p "$1/scripts"
      cp "$sandbox" "$1/scripts/sandbox.sh"
      cp -r "$root/tests/sandbox/fixtures/postinstall-probe" "$1/postinstall-probe"
      printf '{"name":"probe-project","private":true,"dependencies":{"postinstall-probe":"file:./postinstall-probe"}}\n' \
        >"$1/package.json"
      # The build is allowed on purpose, so only sandbox.sh's --ignore-scripts
      # stands between the script and the host (pnpm alone would block it).
      printf 'allowBuilds:\n  "postinstall-probe@file:postinstall-probe": true\n' >"$1/pnpm-workspace.yaml"
      (cd "$1" && PATH="$pnpm_dir:$PATH" pnpm install --lockfile-only --ignore-scripts --silent)
    }

    # Control: a plain install does run the script, so the check below can fail.
    control="$scratch/control"
    make_probe_project "$control" || return 1
    (cd "$control" && PATH="$pnpm_dir:$PATH" pnpm install --frozen-lockfile --silent) || return 1
    [[ -e $control/postinstall-ran ]] || { echo "control: the probe script never ran" >&2; return 1; }

    project="$scratch/project"
    make_probe_project "$project" || return 1
    PATH="$pnpm_dir:$PATH" "$project/scripts/sandbox.sh" true 2>/dev/null &&
      [[ -d $project/node_modules/postinstall-probe && ! -e $project/postinstall-ran ]]
  }
  check "S25 install scripts do not run while preparing" install_scripts_do_not_run
fi

if [[ ${CI:-} == true && $skips -gt 0 ]]; then
  echo "error: $skips case(s) skipped in CI; the sandbox must be tested here" >&2
  failures=$((failures + skips))
fi

printf '\n%d failed, %d skipped\n' "$failures" "$skips"
[[ $failures == 0 ]]
