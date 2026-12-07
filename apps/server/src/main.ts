import { createApp } from "./app.ts";
import { loadConfig } from "./config.ts";
import { startServer } from "./server.ts";

// Structured logs on stdout, one JSON object per line; the container collects
// them. Never log secrets, session ids, amounts or transaction descriptions.
function log(level: "info" | "error", msg: string, fields: Record<string, unknown> = {}): void {
  process.stdout.write(
    `${JSON.stringify({ time: new Date().toISOString(), level, msg, ...fields })}\n`,
  );
}

const result = loadConfig(process.env);
if (!result.ok) {
  process.stderr.write(`morelife-server: ${result.error}\n`);
  process.exit(1);
}
const { config } = result;

const app = createApp({
  allowedHosts: config.allowedHosts,
  onError: (error) => {
    log("error", "unexpected error", {
      error:
        error instanceof Error
          ? { name: error.name, message: error.message, stack: error.stack }
          : String(error),
    });
  },
});

const server = await startServer(app, config);
log("info", "listening", { host: config.host, port: server.port });

async function shutDown(signal: NodeJS.Signals): Promise<void> {
  log("info", "shutting down", { signal });
  await server.close();
  process.exit(0);
}

process.once("SIGTERM", (signal) => void shutDown(signal));
process.once("SIGINT", (signal) => void shutDown(signal));
