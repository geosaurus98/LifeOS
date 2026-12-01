import type { IntegrationResponse } from "@/integrations/types";

/** Translate an upstream HTTP failure into a UI-friendly connection state. */
export function failureFromHttp<T>(status: number, headers: Headers, service: string): IntegrationResponse<T> {
  if (status === 401) {
    return { status: "expired", message: `${service} rejected the credentials. The token may have expired or been revoked; create a new one and update the server configuration.` };
  }
  const remaining = headers.get("x-ratelimit-remaining");
  if (status === 429 || (status === 403 && remaining === "0")) {
    const retryHeader = Number(headers.get("retry-after"));
    const reset = Number(headers.get("x-ratelimit-reset"));
    const retryAfterSec = Number.isFinite(retryHeader) && retryHeader > 0 ? retryHeader : Number.isFinite(reset) && reset > 0 ? Math.max(1, Math.ceil(reset - Date.now() / 1000)) : 60;
    return { status: "rate_limited", retryAfterSec, message: `${service} rate limit reached. Try again in about ${Math.ceil(retryAfterSec / 60)} min.` };
  }
  if (status === 403) return { status: "error", message: `${service} denied access. The credentials lack a required permission.` };
  if (status === 404) return { status: "error", message: `${service} could not find the requested resource. Check that it exists and is shared with the integration.` };
  if (status >= 500) return { status: "unavailable", message: `${service} is temporarily unavailable (HTTP ${status}).` };
  return { status: "error", message: `${service} returned an unexpected response (HTTP ${status}).` };
}

export function failureFromException<T>(err: unknown, service: string): IntegrationResponse<T> {
  const name = err instanceof Error ? err.name : "";
  if (name === "TimeoutError" || name === "AbortError") return { status: "unavailable", message: `${service} did not respond in time.` };
  return { status: "unavailable", message: `Could not reach ${service}.` };
}

export class UpstreamFailure extends Error {
  constructor(public readonly response: IntegrationResponse<never>) {
    super(response.message ?? "Upstream failure");
  }
}

/** fetch + JSON with timeout; throws UpstreamFailure for non-2xx responses. */
export async function getJson(fetchImpl: typeof fetch, url: string, init: RequestInit, service: string): Promise<unknown> {
  let res: Response;
  try {
    res = await fetchImpl(url, { ...init, signal: AbortSignal.timeout(12_000) });
  } catch (err) {
    throw new UpstreamFailure(failureFromException(err, service));
  }
  if (!res.ok) throw new UpstreamFailure(failureFromHttp(res.status, res.headers, service));
  try {
    return await res.json();
  } catch {
    throw new UpstreamFailure({ status: "error", message: `${service} returned malformed data.` });
  }
}
