# Server image (ADR-0005). Base images are pinned by digest; Dependabot bumps
# them with a 7-day cooldown.

# --- Build: resolve production dependencies -----------------------------------
FROM docker.io/library/node:26.13.1-trixie-slim@sha256:abe7e5a82b61a8ef67b315b85497c9e65173387ccf2f4a029248184b8e020be5 AS build

# Node 26 no longer ships corepack. pnpm has no dependencies, and npm checks
# the registry integrity hash; --ignore-scripts keeps its install inert.
RUN npm install --global --ignore-scripts --no-audit --no-fund pnpm@12.24.0

WORKDIR /src
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/server/package.json apps/server/
COPY apps/server/src apps/server/src

# Lockfile only, no install scripts, production dependencies only.
RUN pnpm --filter @morelife/server deploy --prod --frozen-lockfile --ignore-scripts /out

# --- Runtime: distroless, no shell, no package manager, non-root -------------
FROM gcr.io/distroless/nodejs26-debian13:nonroot@sha256:856db4bb580bcae43603aeba041fb63ed778add6d65a48a09dcdf6005a271b2c

WORKDIR /app
# Owned by root and not writable by the nonroot user that runs the server.
COPY --from=build /out /app

# 0.0.0.0 only inside the container's own network namespace: exposure is
# limited by publishing the port on the host's 127.0.0.1 (strategy 000, rule 6).
ENV NODE_ENV=production \
    MORELIFE_HOST=0.0.0.0 \
    MORELIFE_PORT=7400

EXPOSE 7400
# 65532 is the distroless "nonroot" user; numeric so it never depends on a passwd entry.
USER 65532:65532

# No curl in a distroless image: the check uses Node itself.
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD ["/nodejs/bin/node", "-e", "fetch('http://127.0.0.1:7400/healthz').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]

# The base image's entrypoint is node; Node 26 runs the TypeScript sources.
CMD ["src/main.ts"]
