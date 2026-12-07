import { afterEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.ts";
import { type RunningServer, startServer } from "../src/server.ts";

let running: RunningServer | undefined;

afterEach(async () => {
  await running?.close();
  running = undefined;
});

describe("startServer", () => {
  it("serves the app on the given host and reports the bound port", async () => {
    running = await startServer(createApp({ allowedHosts: [] }), { host: "127.0.0.1", port: 0 });

    expect(running.port).toBeGreaterThan(0);
  });

  it("reads the Host header from real HTTP requests", async () => {
    // No host is allowed, so a real request must be refused by the guard.
    running = await startServer(createApp({ allowedHosts: [] }), { host: "127.0.0.1", port: 0 });

    const response = await fetch(`http://127.0.0.1:${running.port}/healthz`);

    expect(response.status).toBe(421);
  });

  it("rejects when the port is already in use", async () => {
    running = await startServer(createApp({ allowedHosts: [] }), { host: "127.0.0.1", port: 0 });

    await expect(
      startServer(createApp({ allowedHosts: [] }), { host: "127.0.0.1", port: running.port }),
    ).rejects.toThrow(/EADDRINUSE/);
  });

  it("stops accepting connections after close", async () => {
    running = await startServer(createApp({ allowedHosts: [] }), { host: "127.0.0.1", port: 0 });
    const { port } = running;

    await running.close();
    running = undefined;

    await expect(fetch(`http://127.0.0.1:${port}/healthz`)).rejects.toThrow();
  });
});
