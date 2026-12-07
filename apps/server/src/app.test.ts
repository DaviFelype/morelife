import fc from "fast-check";
import { describe, expect, it, vi } from "vitest";
import { createApp } from "./app.ts";

const ALLOWED_HOSTS = ["127.0.0.1:7400", "localhost:7400"];
const ALLOWED_HOST = "127.0.0.1:7400";

function request(
  path: string,
  host: string | null,
  app = createApp({ allowedHosts: ALLOWED_HOSTS }),
) {
  const headers = new Headers();
  if (host !== null) headers.set("host", host);
  return app.request(path, { headers });
}

function appWithFailingRoute(onError = vi.fn()) {
  const app = createApp({ allowedHosts: ALLOWED_HOSTS, onError });
  app.get("/boom", () => {
    throw new Error("secret detail at /home/someone/morelife/src/app.ts");
  });
  return app;
}

const SECURITY_HEADERS: Record<string, string> = {
  "content-security-policy":
    "default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
  "cross-origin-opener-policy": "same-origin",
  "cross-origin-resource-policy": "same-origin",
  "permissions-policy": "camera=(), microphone=(), geolocation=(), payment=()",
  "cache-control": "no-store",
};

describe("GET /healthz", () => {
  it("T01: answers 200 with a JSON status", async () => {
    const response = await request("/healthz", ALLOWED_HOST);

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toMatch(/^application\/json/);
    expect(await response.json()).toEqual({ status: "ok" });
  });
});

describe("errors", () => {
  it("T02: unknown routes answer 404 with a JSON error", async () => {
    const response = await request("/nothing-here", ALLOWED_HOST);

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: "not_found" });
  });

  it("T03: unexpected errors answer 500 without internal details", async () => {
    const onError = vi.fn();
    const response = await request("/boom", ALLOWED_HOST, appWithFailingRoute(onError));

    expect(response.status).toBe(500);
    const body = await response.text();
    expect(JSON.parse(body)).toEqual({ error: "internal" });
    expect(body).not.toContain("secret");
    expect(body).not.toContain("/home/");
  });

  it("hands unexpected errors to the onError callback for logging", async () => {
    const onError = vi.fn();
    await request("/boom", ALLOWED_HOST, appWithFailingRoute(onError));

    expect(onError).toHaveBeenCalledOnce();
    expect(onError.mock.calls[0]?.[0]).toBeInstanceOf(Error);
  });
});

describe("security headers", () => {
  const cases = [
    { status: 200, send: () => request("/healthz", ALLOWED_HOST) },
    { status: 404, send: () => request("/nothing-here", ALLOWED_HOST) },
    { status: 421, send: () => request("/healthz", "evil.example") },
    { status: 500, send: () => request("/boom", ALLOWED_HOST, appWithFailingRoute()) },
  ];

  it.each(cases)("T04: are present on a $status response", async ({ status, send }) => {
    const response = await send();

    expect(response.status).toBe(status);
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
      expect(response.headers.get(name), name).toBe(value);
    }
    expect(response.headers.get("x-powered-by")).toBeNull();
    expect(response.headers.get("server")).toBeNull();
  });
});

describe("Host guard (DNS rebinding)", () => {
  it.each(["127.0.0.1:7400", "localhost:7400", "LOCALHOST:7400"])(
    "T05: lets %s through",
    async (host) => {
      const response = await request("/healthz", host);

      expect(response.status).toBe(200);
    },
  );

  it.each([
    "evil.example",
    "127.0.0.1:7401",
    "127.0.0.1",
    "127.0.0.1.evil.example:7400",
    "localhost:7400.evil.example",
    "127.0.0.1:07400",
  ])("T06: answers 421 to Host %j", async (host) => {
    const response = await request("/healthz", host);

    expect(response.status).toBe(421);
    expect(await response.json()).toEqual({ error: "misdirected_request" });
  });

  it("T06: checks the Host before routing, so unknown routes also get 421", async () => {
    const response = await request("/nothing-here", "evil.example");

    expect(response.status).toBe(421);
  });

  it("T07: answers 421 when the Host header is missing", async () => {
    const response = await request("/healthz", null);

    expect(response.status).toBe(421);
  });

  it("T08: answers 421 to any Host that is not on the list", async () => {
    const app = createApp({ allowedHosts: ALLOWED_HOSTS });
    const allowed = new Set(ALLOWED_HOSTS);
    // Header values cannot hold control characters, so the generator skips them.
    const headerValue = fc
      .string({ minLength: 1, maxLength: 80 })
      .filter((value) => /^[\x21-\x7e][\x20-\x7e]*$/.test(value))
      .filter((value) => !allowed.has(value.toLowerCase()));

    await fc.assert(
      fc.asyncProperty(headerValue, async (host) => {
        const response = await request("/healthz", host, app);
        expect(response.status).toBe(421);
      }),
    );
  });
});
