"use client";

import { useState } from "react";
import { IntegrationBanner } from "@/components/IntegrationPanel";
import { Badge, Card, EmptyState, PageHeader, Segmented } from "@/components/ui";
import type { MailKind } from "@/domain/schemas";
import { useIntegration } from "@/hooks/useIntegration";
import { formatDay, nzDate, nzTime } from "@/lib/time";

const FILTERS: { value: MailKind | "all"; label: string }[] = [
  { value: "all", label: "All" }, { value: "unread", label: "Unread" }, { value: "starred", label: "Starred" },
  { value: "followup", label: "Follow up" }, { value: "travel", label: "Travel" }, { value: "commitment", label: "Commitments" },
];

export default function MailPage() {
  const mail = useIntegration("gmail");
  const [filter, setFilter] = useState<MailKind | "all">("all");
  const items = mail.items.filter((m) => filter === "all" || m.kinds.includes(filter));
  return (
    <>
      <PageHeader title="Email" subtitle="Optional overview. Read-only metadata; LifeOS never sends or reads message bodies." actions={<Segmented label="Filter" value={filter} onChange={setFilter} options={FILTERS} />} />
      <IntegrationBanner id="gmail" provenance={mail.provenance} result={mail.lastResult} loading={mail.loading} onRefresh={mail.refresh} onDemo={mail.loadDemo} />
      <Card>
        {items.length === 0 ? <EmptyState title={mail.provenance ? "No messages in this view" : "Email is not connected"}>This screen only lists unread, starred, important and follow-up messages, plus anything in your Travel label. Nothing is sent to an AI provider.</EmptyState> : (
          <ul className="divide-y divide-line/60">
            {items.map((m) => (
              <li key={m.id} className="px-4 py-3">
                <div className="flex items-start justify-between gap-3">
                  <a href={m.webUrl} target="_blank" rel="noopener noreferrer" className={`min-w-0 truncate text-sm hover:underline ${m.unread ? "font-semibold" : ""}`}>{m.subject} ↗</a>
                  <span className="shrink-0 text-xs text-muted">{formatDay(nzDate(m.receivedAt))} {nzTime(m.receivedAt)}</span>
                </div>
                <p className="truncate text-xs text-muted">{m.from}</p>
                {m.snippet ? <p className="mt-0.5 line-clamp-1 text-xs text-muted">{m.snippet}</p> : null}
                <div className="mt-1 flex flex-wrap gap-1">{m.kinds.filter((k) => k !== "other").map((k) => <Badge key={k} tone={k === "travel" ? "accent" : k === "followup" ? "warn" : "neutral"}>{k}</Badge>)}</div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
