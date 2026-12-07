import { defineConfig } from "vitest/config";

export default defineConfig({
  // Caches stay in .cache/, the only writable cache folder inside
  // scripts/sandbox.sh; node_modules is read-only there. For the same reason
  // the scripts load this file with --configLoader native: the default loader
  // writes a bundled copy to node_modules/.vite-temp.
  cacheDir: ".cache/vite",
  test: {
    include: ["apps/*/src/**/*.test.ts", "apps/*/test/**/*.test.ts"],
    coverage: {
      provider: "v8",
      // A subfolder: coverage/ itself is a bind mount in the sandbox, and Vitest
      // removes the reports folder before writing.
      reportsDirectory: "coverage/report",
      include: ["apps/*/src/**/*.ts"],
      // main.ts only wires config, server and signals together; it runs in a
      // child process (test/process.test.ts), where v8 coverage cannot see it.
      exclude: ["**/*.test.ts", "apps/server/src/main.ts"],
      thresholds: { lines: 90, functions: 90, branches: 90, statements: 90 },
    },
  },
});
