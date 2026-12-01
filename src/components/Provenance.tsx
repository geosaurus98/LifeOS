import type { Provenance as P } from "@/domain/schemas";
import { nzDate, nzTime } from "@/lib/time";
import { Badge } from "./ui";

/** Always states where data came from: live, stale-live or demonstration. */
export function ProvenanceBadge({ provenance, stale }: { provenance: P | null; stale?: boolean }) {
  if (!provenance) return null;
  if (provenance.source === "demo") return <Badge tone="demo">Demo data · not live</Badge>;
  const when = `${nzDate(provenance.fetchedAt).slice(5)} ${nzTime(provenance.fetchedAt)}`;
  return stale ? <Badge tone="warn">Cached · {when}</Badge> : <Badge tone="ok">Live · {when}</Badge>;
}
