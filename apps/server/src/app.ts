import { Hono, type MiddlewareHandler } from "hono";
import { secureHeaders } from "hono/secure-headers";

export interface AppOptions {
  /** Exact Host header values to accept, compared without case. */
  readonly allowedHosts: readonly string[];
  /** Receives unexpected errors for logging; the client never sees them. */
  readonly onError?: (error: unknown) => void;
}

export function createApp(options: AppOptions): Hono {
  const app = new Hono();

  // Outermost, so that every response gets the headers: 421, 404 and 500 too.
  app.use(noStore, securityHeaders);
  app.use(hostGuard(options.allowedHosts));

  app.get("/healthz", (c) => c.json({ status: "ok" }));

  app.notFound((c) => c.json({ error: "not_found" }, 404));
  app.onError((error, c) => {
    options.onError?.(error);
    return c.json({ error: "internal" }, 500);
  });

  return app;
}

const securityHeaders = secureHeaders({
  // Nothing is loaded from these responses yet; phase 2 opens what the web app
  // needs, still without 'unsafe-inline'.
  contentSecurityPolicy: {
    defaultSrc: ["'none'"],
    baseUri: ["'none'"],
    formAction: ["'none'"],
    frameAncestors: ["'none'"],
  },
  xFrameOptions: "DENY",
  referrerPolicy: "no-referrer",
  crossOriginOpenerPolicy: "same-origin",
  crossOriginResourcePolicy: "same-origin",
  permissionsPolicy: { camera: [], microphone: [], geolocation: [], payment: [] },
  // Plain HTTP on 127.0.0.1 until Tailscale serves HTTPS (phase 12).
  strictTransportSecurity: false,
});

const noStore: MiddlewareHandler = async (c, next) => {
  await next();
  c.res.headers.set("Cache-Control", "no-store");
};

/**
 * Refuses requests whose Host header is not on the list. Without it, a web
 * page could point a domain of its own at 127.0.0.1 (DNS rebinding) and talk
 * to the app through the owner's browser.
 */
function hostGuard(allowedHosts: readonly string[]): MiddlewareHandler {
  const allowed = new Set(allowedHosts.map((host) => host.toLowerCase()));
  return async (c, next) => {
    const host = c.req.header("host")?.toLowerCase();
    if (host === undefined || !allowed.has(host)) {
      return c.json({ error: "misdirected_request" }, 421);
    }
    return next();
  };
}
