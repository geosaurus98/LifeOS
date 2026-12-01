"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { useCallback, useState } from "react";
import { z } from "zod";
import { calendarEventSchema, mailItemSchema, notionItemSchema, repoSummarySchema, type CalendarEvent, type IntegrationId, type MailItem, type NotionItem, type Provenance, type RepoSummary } from "@/domain/schemas";
import { getDb } from "@/db/database";
import { cacheExternal, getSettings } from "@/db/repo";
import { demoCache } from "@/integrations/demo";
import { callServer, loadWithCache, type LoadResult } from "@/integrations/client";
import { addDays, nzDate } from "@/lib/time";

const itemSchemas = {
  github: repoSummarySchema,
  calendar: calendarEventSchema,
  gmail: mailItemSchema,
  notion: notionItemSchema,
} as const;

type ItemMap = { github: RepoSummary; calendar: CalendarEvent; gmail: MailItem; notion: NotionItem };

export interface IntegrationState<I extends IntegrationId> {
  items: ItemMap[I][];
  provenance: Provenance | null;
  loading: boolean;
  lastResult: LoadResult<ItemMap[I]> | null;
  refresh: () => Promise<void>;
  loadDemo: () => Promise<void>;
}

/** Cached items for an integration (validated), plus actions to refresh or load labelled demo data. */
export function useIntegration<I extends IntegrationId>(id: I): IntegrationState<I> {
  const [loading, setLoading] = useState(false);
  const [lastResult, setLastResult] = useState<LoadResult<ItemMap[I]> | null>(null);
  const cached = useLiveQuery(() => getDb().external.get(id), [id]);

  const items = (() => {
    if (!cached) return [] as ItemMap[I][];
    const parsed = z.array(itemSchemas[id]).safeParse(cached.items);
    return (parsed.success ? parsed.data : []) as ItemMap[I][];
  })();

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const settings = await getSettings();
      const key = settings.serverAccessKey;
      const today = nzDate();
      const fetcher = async () => {
        switch (id) {
          case "github":
            return callServer<RepoSummary>("/api/integrations/github", key);
          case "gmail":
            return callServer<MailItem>("/api/integrations/gmail", key);
          case "calendar":
            return callServer<CalendarEvent>(`/api/integrations/calendar?from=${addDays(today, -7)}&to=${addDays(today, 60)}`, key);
          case "notion": {
            // Pull every mapped database; one failure does not hide the others.
            const mappings = settings.notionMappings;
            if (mappings.length === 0) return callServer<NotionItem>("/api/integrations/notion", key, { method: "POST", body: { action: "search", query: "" } });
            const results = await Promise.all(mappings.map((m) => callServer<NotionItem>("/api/integrations/notion", key, { method: "POST", body: { action: "database", mapping: m } })));
            const bad = results.find((r) => r.status !== "connected");
            if (bad) return bad;
            return { status: "connected" as const, items: results.flatMap((r) => r.items ?? []) };
          }
        }
      };
      const result = await loadWithCache(
        id,
        fetcher as () => Promise<never>,
        { get: (i) => getDb().external.get(i), put: (e) => cacheExternal(e) },
      );
      setLastResult(result as unknown as LoadResult<ItemMap[I]>);
    } finally {
      setLoading(false);
    }
  }, [id]);

  const loadDemo = useCallback(async () => {
    await cacheExternal(demoCache(id, new Date(), nzDate()));
    setLastResult(null);
  }, [id]);

  return { items, provenance: cached?.provenance ?? null, loading, lastResult, refresh, loadDemo };
}

/** Read-only view of an integration's cached items (no fetching), for dashboard cards and search. */
export function useCached<I extends IntegrationId>(id: I): { items: ItemMap[I][]; provenance: Provenance | null } {
  const cached = useLiveQuery(() => getDb().external.get(id), [id]);
  if (!cached) return { items: [], provenance: null };
  const parsed = z.array(itemSchemas[id]).safeParse(cached.items);
  return { items: (parsed.success ? parsed.data : []) as ItemMap[I][], provenance: cached.provenance };
}
