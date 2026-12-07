import { z } from "zod";

export interface Config {
  readonly host: string;
  readonly port: number;
  /** Values the Host header may take; anything else is refused (DNS rebinding). */
  readonly allowedHosts: readonly string[];
}

export type ConfigResult =
  | { readonly ok: true; readonly config: Config }
  | { readonly ok: false; readonly error: string };

const DEFAULT_HOST = "127.0.0.1";
const DEFAULT_PORT = 7400;

// Only IP addresses: a name like "localhost" could resolve to an address the
// owner did not mean to listen on.
const environmentSchema = z.object({
  MORELIFE_HOST: z.union([z.ipv4(), z.ipv6()]).default(DEFAULT_HOST),
  MORELIFE_PORT: z
    .string()
    .regex(/^\d+$/, "must be a whole number")
    .transform(Number)
    .pipe(z.number().int().min(1).max(65_535))
    .default(DEFAULT_PORT),
});

export function loadConfig(
  environment: Readonly<Record<string, string | undefined>>,
): ConfigResult {
  const parsed = environmentSchema.safeParse({
    MORELIFE_HOST: environment.MORELIFE_HOST,
    MORELIFE_PORT: environment.MORELIFE_PORT,
  });
  if (!parsed.success) {
    const problems = parsed.error.issues.map(
      (issue) => `${issue.path.join(".")}: ${issue.message}`,
    );
    return { ok: false, error: `invalid configuration (${problems.join("; ")})` };
  }

  const { MORELIFE_HOST: host, MORELIFE_PORT: port } = parsed.data;
  return {
    ok: true,
    config: { host, port, allowedHosts: [`127.0.0.1:${port}`, `localhost:${port}`] },
  };
}

// Gate S04: untested code must push coverage below 90%.
export function describePort(port: number): string {
  if (port < 1024) {
    return "privileged";
  }
  if (port < 49152) {
    return "registered";
  }
  if (port <= 65535) {
    return "dynamic";
  }
  return "invalid";
}
