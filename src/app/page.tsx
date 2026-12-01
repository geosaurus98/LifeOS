"use client";

import { Crosshair, LayoutGrid, RefreshCw } from "lucide-react";
import { useEffect, useState } from "react";
import { CustomiseDashboard } from "@/components/dashboard/Customise";
import { DashboardCardView } from "@/components/dashboard/Cards";
import { Button, PageHeader } from "@/components/ui";
import { saveDashboard } from "@/db/repo";
import { visibleCards } from "@/engine/dashboard";
import { useDashboardConfig, useWorkspace } from "@/hooks/useData";
import { useIntegration } from "@/hooks/useIntegration";
import { greeting, formatLongDay } from "@/lib/time";

const STALE_AFTER_MS = 15 * 60_000;

/** Quietly refresh integrations that were last fetched live and have gone stale. Never touches demo data. */
function useBackgroundRefresh() {
  const integrations = [useIntegration("github"), useIntegration("calendar"), useIntegration("gmail"), useIntegration("notion")];
  const keys = integrations.map((i) => `${i.provenance?.source}:${i.provenance?.fetchedAt}`).join("|");
  useEffect(() => {
    if (typeof navigator !== "undefined" && !navigator.onLine) return;
    for (const i of integrations) {
      if (i.provenance?.source === "live" && Date.now() - Date.parse(i.provenance.fetchedAt) > STALE_AFTER_MS) void i.refresh();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keys.split("|").filter((k) => k.startsWith("live")).length]);
  return integrations;
}

export default function HomePage() {
  const ws = useWorkspace();
  const config = useDashboardConfig();
  const [customising, setCustomising] = useState(false);
  const integrations = useBackgroundRefresh();
  const refreshing = integrations.some((i) => i.loading);

  if (!config) return null;
  const cards = visibleCards(config);
  const ctx = { now: ws.now, today: ws.today, tasks: ws.tasks, projects: ws.projects, goals: ws.goals, decisions: ws.decisions, settings: ws.settings };

  return (
    <>
      <PageHeader
        title={`${greeting(ws.now)}`}
        subtitle={formatLongDay(ws.today)}
        actions={
          <>
            <Button variant={config.focusMode ? "primary" : "secondary"} aria-pressed={config.focusMode} onClick={() => saveDashboard({ ...config, focusMode: !config.focusMode })}>
              <Crosshair className="size-4" aria-hidden /> Focus mode
            </Button>
            <Button onClick={() => void Promise.all(integrations.filter((i) => i.provenance?.source === "live").map((i) => i.refresh()))} disabled={refreshing} aria-label="Refresh connected services">
              <RefreshCw className={`size-4 ${refreshing ? "animate-spin" : ""}`} aria-hidden />
            </Button>
            <Button onClick={() => setCustomising(true)}>
              <LayoutGrid className="size-4" aria-hidden /> Customise
            </Button>
          </>
        }
      />
      {cards.length === 0 ? (
        <p className="py-16 text-center text-sm text-muted">All cards are hidden. Use Customise to bring some back.</p>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-12">
          {cards.map((c) => (
            <DashboardCardView key={c.id} id={c.id} size={c.size} ctx={ctx} />
          ))}
        </div>
      )}
      <CustomiseDashboard open={customising} onClose={() => setCustomising(false)} config={config} />
    </>
  );
}
