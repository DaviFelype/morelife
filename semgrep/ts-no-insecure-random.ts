import { randomUUID } from "node:crypto";

// ruleid: ts-no-insecure-random
export const sessionId = Math.random().toString(36);

// ok: ts-no-insecure-random
export const safeId = randomUUID();
