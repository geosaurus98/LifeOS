import type { IntegrationId } from "@/domain/schemas";

/**
 * Connection states shown in the UI. None of them implies success except
 * `connected` (live data) — `demo` is always labelled as demonstration data.
 */
export type ConnectionStatus =
  | "connected"
  | "not_configured"
  | "locked" // server has no access key configured, or the key is wrong
  | "expired" // token rejected / revoked / expired
  | "rate_limited"
  | "unavailable" // upstream outage or timeout
  | "offline" // this device cannot reach the LifeOS server
  | "error";

export interface IntegrationResponse<T> {
  status: ConnectionStatus;
  items?: T[];
  message?: string;
  /** Seconds until the request may be retried (rate limits). */
  retryAfterSec?: number;
  /** Names of missing server configuration values. */
  missing?: string[];
  /** Extra non-fatal notes, e.g. "public repositories only". */
  notes?: string[];
}

/**
 * The contract every integration implements on the server. Adding a service
 * means adding one adapter plus a route; nothing else in the app changes.
 * `fetchImpl` is injectable so adapters can be tested without the network.
 */
export interface ServerAdapter<T, P = void> {
  id: IntegrationId;
  /** Environment variables required for live access. */
  requiredEnv: readonly string[];
  isConfigured(env: ServerEnv): boolean;
  fetch(env: ServerEnv, params: P, fetchImpl: typeof fetch): Promise<IntegrationResponse<T>>;
}

export type ServerEnv = Readonly<Record<string, string | undefined>>;

export interface IntegrationDescriptor {
  id: IntegrationId;
  label: string;
  summary: string;
  access: "read-only";
  /** The narrowest OAuth scopes / token permissions the integration needs. */
  scopes: string[];
  requiredEnv: string[];
  optionalEnv: string[];
  docs: string;
  privacy: string;
}

export const STATUS_LABEL: Record<ConnectionStatus | "demo", string> = {
  connected: "Connected",
  not_configured: "Not configured",
  locked: "Locked",
  expired: "Token expired",
  rate_limited: "Rate limited",
  unavailable: "Service unavailable",
  offline: "Offline",
  error: "Error",
  demo: "Demonstration data",
};
