/**
 * Browser-side integration client. Talks only to this app's own server routes
 * (never directly to third-party APIs, so no token ever reaches the browser) and
 * falls back to the on-device cache when the network or upstream fails.
 */
import type { CachedExternal, IntegrationId, Provenance } from "@/domain/schemas";
import type { ConnectionStatus, IntegrationResponse } from "./types";

export interface CacheStore {
  get(id: IntegrationId): Promise<CachedExternal | undefined>;
  put(entry: CachedExternal): Promise<void>;
}

export interface LoadResult<T> {
  status: ConnectionStatus | "demo";
  items: T[];
  /** Where `items` came from. Null when there is nothing to show. */
  provenance: Provenance | null;
  /** True when live fetching failed and we are showing older cached data. */
  stale: boolean;
  message?: string;
  notes?: string[];
  retryAfterSec?: number;
  missing?: string[];
}

/**
 * Fetch live data; on success refresh the cache, on failure serve the cache
 * (clearly flagged stale). Demonstration data is never presented as live.
 */
export async function loadWithCache<T>(
  id: IntegrationId,
  fetcher: () => Promise<IntegrationResponse<T>>,
  store: CacheStore,
  now: () => Date = () => new Date(),
): Promise<LoadResult<T>> {
  const res = await fetcher();
  if (res.status === "connected" && res.items) {
    const provenance: Provenance = { source: "live", integration: id, fetchedAt: now().toISOString() };
    await store.put({ id, provenance, items: res.items });
    return { status: "connected", items: res.items, provenance, stale: false, notes: res.notes };
  }
  const cached = await store.get(id);
  const meta = { message: res.message, retryAfterSec: res.retryAfterSec, missing: res.missing, notes: res.notes };
  if (cached && cached.items.length > 0) {
    const isDemo = cached.provenance.source === "demo";
    return { status: isDemo ? "demo" : res.status, items: cached.items as T[], provenance: cached.provenance, stale: !isDemo, ...meta };
  }
  return { status: res.status, items: [], provenance: null, stale: false, ...meta };
}

export async function callServer<T>(path: string, accessKey: string, init: { method?: "GET" | "POST"; body?: unknown } = {}): Promise<IntegrationResponse<T>> {
  try {
    const res = await fetch(path, {
      method: init.method ?? "GET",
      headers: { ...(accessKey ? { "x-lifeos-key": accessKey } : {}), ...(init.body ? { "Content-Type": "application/json" } : {}) },
      body: init.body ? JSON.stringify(init.body) : undefined,
      cache: "no-store",
    });
    const json = (await res.json().catch(() => null)) as IntegrationResponse<T> | null;
    if (!json || typeof json.status !== "string") return { status: "error", message: "Unexpected response from the LifeOS server." };
    return json;
  } catch {
    return { status: "offline", message: "Cannot reach the LifeOS server. Showing cached data if available." };
  }
}
