import { type ChildProcessWithoutNullStreams, spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:net";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";

const MAIN = fileURLToPath(new URL("../src/main.ts", import.meta.url));

const children: ChildProcessWithoutNullStreams[] = [];

afterEach(() => {
  for (const child of children.splice(0)) child.kill("SIGKILL");
});

async function freePort(): Promise<number> {
  const server = createServer().listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  server.close();
  if (address === null || typeof address === "string") throw new Error("no port");
  return address.port;
}

function startMain(env: Record<string, string>) {
  // A fixed environment: nothing from the test runner leaks into the server.
  const child = spawn(process.execPath, [MAIN], { env: { PATH: process.env.PATH ?? "", ...env } });
  children.push(child);
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk: Buffer) => {
    stdout += chunk.toString();
  });
  child.stderr.on("data", (chunk: Buffer) => {
    stderr += chunk.toString();
  });
  const exit = once(child, "exit") as Promise<[number | null, NodeJS.Signals | null]>;
  return { child, exit, output: () => ({ stdout, stderr }) };
}

async function waitForListening(server: ReturnType<typeof startMain>) {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    if (server.output().stdout.includes('"msg":"listening"')) return;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error(`server did not start: ${JSON.stringify(server.output())}`);
}

// Each test starts a real Node process, slower than the default 5 s budget.
describe("server process", { timeout: 15_000 }, () => {
  it("T11: starts and answers the health check", async () => {
    const port = await freePort();
    const server = startMain({ MORELIFE_PORT: String(port) });
    await waitForListening(server);

    const response = await fetch(`http://127.0.0.1:${port}/healthz`);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "ok" });
  });

  it("T12: exits with 1 and a short message on invalid configuration", async () => {
    const server = startMain({ MORELIFE_PORT: "abc" });

    const [code] = await server.exit;

    expect(code).toBe(1);
    const { stdout, stderr } = server.output();
    expect(stderr).toContain("MORELIFE_PORT");
    expect(stderr).not.toMatch(/^\s+at /m);
    expect(stdout).toBe("");
  });

  it("T13: exits with 0 on SIGTERM", async () => {
    const port = await freePort();
    const server = startMain({ MORELIFE_PORT: String(port) });
    await waitForListening(server);

    server.child.kill("SIGTERM");
    const [code] = await server.exit;

    expect(code).toBe(0);
  });
});
