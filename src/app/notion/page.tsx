"use client";

import { Search } from "lucide-react";
import { useState } from "react";
import { IntegrationBanner } from "@/components/IntegrationPanel";
import { Badge, Button, Card, CardHeader, EmptyState, Input, PageHeader } from "@/components/ui";
import { applyExternalTasks } from "@/db/repo";
import type { NotionItem } from "@/domain/schemas";
import { useSettings } from "@/hooks/useData";
import { useIntegration } from "@/hooks/useIntegration";
import { callServer } from "@/integrations/client";
import { notionItemsToIncomingTasks } from "@/integrations/transforms/notion";
import { describeDue } from "@/lib/time";
import { useToday } from "@/hooks/useData";
import { MappingsEditor } from "@/components/MappingsEditor";

export default function NotionPage() {
  const notion = useIntegration("notion");
  const settings = useSettings();
  const today = useToday();
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<NotionItem[] | null>(null);
  const [searchMsg, setSearchMsg] = useState<string | null>(null);
  const [syncMsg, setSyncMsg] = useState<string | null>(null);

  async function search(e: React.FormEvent) {
    e.preventDefault();
    setSearchMsg(null);
    const res = await callServer<NotionItem>("/api/integrations/notion", settings.serverAccessKey, { method: "POST", body: { action: "search", query } });
    if (res.status === "connected") setHits(res.items ?? []);
    else {
      setHits(null);
      setSearchMsg(res.message ?? "Search is unavailable.");
    }
  }

  async function syncTasks() {
    const plan = await applyExternalTasks(notionItemsToIncomingTasks(notion.items));
    setSyncMsg(`${plan.inserts.length} added, ${plan.updates.length} updated, ${plan.unchanged} unchanged${plan.conflicts.length ? `, ${plan.conflicts.length} kept your local edits` : ""}. Nothing was changed in Notion.`);
  }

  const grouped = (kind: NotionItem["kind"], title: string) => {
    const list = notion.items.filter((i) => i.kind === kind);
    if (!list.length) return null;
    return (
      <Card>
        <CardHeader title={title} action={kind === "tasks" ? <Button size="sm" onClick={syncTasks}>Sync into Plan</Button> : undefined} />
        <ul className="divide-y divide-line/60 pb-2">{list.map((i) => (
          <li key={i.id} className="flex items-center justify-between gap-2 px-4 py-2">
            <a href={i.url} target="_blank" rel="noopener noreferrer" className={`min-w-0 truncate text-sm hover:underline ${i.done ? "text-muted line-through" : ""}`}>{i.title} ↗</a>
            <span className="flex shrink-0 gap-1">{i.status ? <Badge>{i.status}</Badge> : null}{i.due ? <Badge tone={i.due < today ? "danger" : "neutral"}>{describeDue(i.due, today)}</Badge> : null}</span>
          </li>
        ))}</ul>
        {syncMsg && kind === "tasks" ? <p className="px-4 pb-3 text-xs text-muted">{syncMsg}</p> : null}
      </Card>
    );
  };

  return (
    <>
      <PageHeader title="Notion" subtitle="Notion stays your knowledge base. LifeOS reads selected items and links back to the source." />
      <IntegrationBanner id="notion" provenance={notion.provenance} result={notion.lastResult} loading={notion.loading} onRefresh={notion.refresh} onDemo={notion.loadDemo} />
      <div className="space-y-4">
        <Card className="p-3">
          <form onSubmit={search} className="flex gap-2" role="search">
            <div className="relative flex-1"><Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" aria-hidden /><Input className="pl-9" aria-label="Search Notion" placeholder="Search authorised Notion pages…" value={query} onChange={(e) => setQuery(e.target.value)} /></div>
            <Button type="submit" variant="primary">Search</Button>
          </form>
          {searchMsg ? <p role="alert" className="mt-2 text-xs text-muted">{searchMsg}</p> : null}
          {hits ? <ul className="mt-3 divide-y divide-line/60">{hits.length === 0 ? <li className="py-2 text-sm text-muted">No pages found.</li> : hits.map((h) => <li key={h.id} className="py-2"><a href={h.url} target="_blank" rel="noopener noreferrer" className="text-sm hover:underline">{h.title} ↗</a></li>)}</ul> : null}
        </Card>
        {grouped("tasks", "Outstanding actions")}
        {grouped("decisions", "Decisions")}
        {grouped("projects", "Projects")}
        {grouped("page", "Recent pages")}
        {notion.items.length === 0 ? <Card><EmptyState title="Nothing loaded">Map one or more Notion databases below, then Refresh. Without a mapping, Refresh lists your most recently edited pages.</EmptyState></Card> : null}
        <MappingsEditor />
      </div>
    </>
  );
}
