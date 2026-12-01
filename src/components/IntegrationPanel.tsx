"use client";

import { RefreshCw } from "lucide-react";
import Link from "next/link";
import type { IntegrationId } from "@/domain/schemas";
import { INTEGRATIONS } from "@/integrations/registry";
import { STATUS_LABEL } from "@/integrations/types";
import type { LoadResult } from "@/integrations/client";
import type { Provenance } from "@/domain/schemas";
import { ProvenanceBadge } from "./Provenance";
import { Badge, Button, Card } from "./ui";

/**
 * Shown at the top of every integration screen: what the data is (live, cached
 * or demonstration), when it was fetched, and any connection problem.
 */
export function IntegrationBanner({ id, provenance, result, loading, onRefresh, onDemo }: {
  id: IntegrationId;
  provenance: Provenance | null;
  result: LoadResult<unknown> | null;
  loading: boolean;
  onRefresh: () => void;
  onDemo: () => void;
}) {
  const d = INTEGRATIONS.find((i) => i.id === id)!;
  const status = result?.status;
  const problem = status && status !== "connected" && status !== "demo";
  return (
    <Card className="mb-4 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-semibold">{d.label}</span>
          <ProvenanceBadge provenance={provenance} stale={result?.stale} />
          {problem ? <Badge tone={status === "rate_limited" || status === "offline" ? "warn" : "danger"}>{STATUS_LABEL[status]}</Badge> : null}
          {!provenance && !problem ? <Badge>Not connected</Badge> : null}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={onRefresh} disabled={loading}><RefreshCw className={`size-3.5 ${loading ? "animate-spin" : ""}`} aria-hidden /> {loading ? "Refreshing…" : "Refresh"}</Button>
          {provenance?.source !== "live" ? <Button size="sm" variant="ghost" onClick={onDemo}>Load demonstration data</Button> : null}
          <Link href="/connections" className="inline-flex min-h-8 items-center rounded-lg px-2.5 text-xs font-medium text-accent hover:underline">Setup</Link>
        </div>
      </div>
      {result?.message && problem ? <p role="alert" className="mt-2 text-xs text-muted">{result.message}{result.retryAfterSec ? ` Retry in ~${Math.ceil(result.retryAfterSec / 60)} min.` : ""}</p> : null}
      {result?.missing?.length ? <p className="mt-1 text-xs text-muted">Missing server configuration: <code>{result.missing.join(", ")}</code></p> : null}
      {result?.notes?.map((n) => <p key={n} className="mt-1 text-xs text-muted">{n}</p>)}
      {provenance?.source === "demo" ? <p className="mt-2 text-xs text-demo">This is sample content for exploring LifeOS. It does not come from your account and is not live.</p> : null}
    </Card>
  );
}
