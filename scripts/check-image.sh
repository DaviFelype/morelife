#!/usr/bin/env bash
# Configuration gate for the server image (strategy 000, image rule 3).
# Fails if the image runs as root, exposes ports other than 7400, was built
# with ADD from a URL, ships a shell, or does not run Node 26.
#
# Usage: scripts/check-image.sh <image>
# Uses docker when available (CI), podman otherwise (the owner's PC);
# override with CONTAINER_ENGINE.
set -euo pipefail

readonly EXPECTED_PORTS="7400/tcp"
readonly EXPECTED_NODE_MAJOR="26"

(($# == 1)) || { echo "usage: scripts/check-image.sh <image>" >&2; exit 2; }
image="$1"

engine="${CONTAINER_ENGINE:-}"
if [[ -z $engine ]]; then
  if command -v docker >/dev/null && docker info >/dev/null 2>&1; then engine=docker; else engine=podman; fi
fi

failures=0
pass() { printf 'ok   %s\n' "$1"; }
fail() { printf 'FAIL %s\n' "$1"; failures=$((failures + 1)); }

user="$("$engine" image inspect --format '{{.Config.User}}' "$image")"
case "$user" in
  "" | root | 0 | 0:* | root:*) fail "runs as a non-root user (got '${user:-<empty>}')" ;;
  *) pass "runs as a non-root user ($user)" ;;
esac

ports="$("$engine" image inspect --format '{{range $port, $_ := .Config.ExposedPorts}}{{$port}} {{end}}' "$image" | xargs)"
if [[ $ports == "$EXPECTED_PORTS" ]]; then
  pass "exposes only $EXPECTED_PORTS"
else
  fail "exposes only $EXPECTED_PORTS (got '${ports:-<none>}')"
fi

if "$engine" image history --no-trunc --format '{{.CreatedBy}}' "$image" | grep -Eiq 'ADD .*https?://'; then
  fail "no ADD from a URL in the build history"
else
  pass "no ADD from a URL in the build history"
fi

# The checks below run the image itself, always without network.
run=("$engine" run --rm --network=none --cap-drop=ALL --security-opt no-new-privileges)

if "${run[@]}" --entrypoint /bin/sh "$image" -c true >/dev/null 2>&1; then
  fail "has no shell (/bin/sh runs)"
else
  pass "has no shell"
fi

node_version="$("${run[@]}" "$image" -e 'process.stdout.write(process.versions.node)' 2>/dev/null || true)"
if [[ ${node_version%%.*} == "$EXPECTED_NODE_MAJOR" ]]; then
  pass "runs Node $EXPECTED_NODE_MAJOR ($node_version)"
else
  fail "runs Node $EXPECTED_NODE_MAJOR (got '${node_version:-<none>}')"
fi

printf '\n%d failed\n' "$failures"
[[ $failures == 0 ]]
