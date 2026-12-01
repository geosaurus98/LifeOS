import { createHash, timingSafeEqual } from "node:crypto";
import type { ServerEnv } from "@/integrations/types";

export type AuthResult = { ok: true } | { ok: false; reason: "no-key-configured" | "bad-key" };

function digest(value: string): Buffer {
  return createHash("sha256").update(value).digest();
}

/**
 * Integration routes use the owner's tokens, so they must never be open to the
 * public internet. A shared secret (`LIFEOS_ACCESS_KEY`) is required; without
 * one the routes only answer in local development.
 */
export function authorise(headers: Headers, env: ServerEnv): AuthResult {
  const expected = env.LIFEOS_ACCESS_KEY;
  if (!expected) {
    return env.NODE_ENV === "development" ? { ok: true } : { ok: false, reason: "no-key-configured" };
  }
  const given = headers.get("x-lifeos-key") ?? "";
  return timingSafeEqual(digest(given), digest(expected)) ? { ok: true } : { ok: false, reason: "bad-key" };
}

export function lockedMessage(reason: "no-key-configured" | "bad-key"): string {
  return reason === "no-key-configured"
    ? "Integrations are locked: set LIFEOS_ACCESS_KEY on the server, then enter the same key in Settings."
    : "The access key was not accepted. Check the key in Settings matches LIFEOS_ACCESS_KEY on the server.";
}
