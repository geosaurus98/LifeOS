"use client";

import { useEffect, useState } from "react";
import { ProvenanceBadge } from "@/components/Provenance";
import { Badge, Button, Card, Field, Input, PageHeader } from "@/components/ui";
import { clearExternal, saveSettings } from "@/db/repo";
import type { IntegrationId } from "@/domain/schemas";
import { useSettings } from "@/hooks/useData";
import { useIntegration } from "@/hooks/useIntegration";
import { callServer } from "@/integrations/client";
import { INTEGRATIONS } from "@/integrations/registry";
import { STATUS_LABEL } from "@/integrations/types";

interface ServerStatus { id: IntegrationId; configured: boolean; missing: string[]; hasOptionalToken: boolean }

function ConnectionCard({ id, server }: { id: IntegrationId; server: ServerStatus | undefined }) {
  const d = INTEGRATIONS.find((i) => i.id === id)!;
  const it = useIntegration(id);
  const status = it.lastResult?.status;
  return (
    <Card className="p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold">{d.label} <Badge className="ml-1">{d.access}</Badge></h2>
          <p className="text-sm text-muted">{d.summary}</p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <ProvenanceBadge provenance={it.provenance} stale={it.lastResult?.stale} />
          {status && status !== "connected" && status !== "demo" ? <Badge tone="danger">{STATUS_LABEL[status]}</Badge> : null}
          {server ? <Badge tone={server.configured ? "ok" : "neutral"}>{server.configured ? (d.requiredEnv.length ? "Server configured" : "Ready") : "Server not configured"}</Badge> : null}
        </div>
      </div>
      <dl className="mt-3 grid gap-x-6 gap-y-2 text-xs sm:grid-cols-2">
        <div><dt className="font-medium text-muted">Access requested</dt><dd><ul className="list-disc pl-4">{d.scopes.map((s) => <li key={s} className="break-all">{s}</li>)}</ul></dd></div>
        <div><dt className="font-medium text-muted">Server environment</dt><dd>{d.requiredEnv.length ? d.requiredEnv.map((k) => <code key={k} className={`mr-1 rounded bg-surface2 px-1 ${server?.missing.includes(k) ? "text-danger" : ""}`}>{k}</code>) : "None required"}{d.optionalEnv.length ? <><br /><span className="text-muted">Optional: </span>{d.optionalEnv.map((k) => <code key={k} className="mr-1 rounded bg-surface2 px-1">{k}</code>)}</> : null}</dd></div>
        <div className="sm:col-span-2"><dt className="font-medium text-muted">How to connect</dt><dd>{d.docs}</dd></div>
        <div className="sm:col-span-2"><dt className="font-medium text-muted">Privacy</dt><dd>{d.privacy}</dd></div>
      </dl>
      {it.lastResult?.message && status && status !== "connected" ? <p role="alert" className="mt-3 rounded-lg bg-surface2 p-2 text-xs">{it.lastResult.message}{it.lastResult.retryAfterSec ? ` Retry in ~${Math.ceil(it.lastResult.retryAfterSec / 60)} min.` : ""}</p> : null}
      {status === "connected" ? <p className="mt-3 text-xs text-ok">Connected: {it.items.length} items cached on this device.</p> : null}
      <div className="mt-3 flex flex-wrap gap-2">
        <Button variant="primary" size="sm" onClick={it.refresh} disabled={it.loading}>{it.loading ? "Testing…" : "Test connection & refresh"}</Button>
        {it.provenance?.source !== "live" ? <Button size="sm" onClick={it.loadDemo}>Load demonstration data</Button> : null}
        {it.provenance ? <Button size="sm" variant="danger" onClick={() => clearExternal(id)}>Clear cached data</Button> : null}
      </div>
    </Card>
  );
}

export default function ConnectionsPage() {
  const settings = useSettings();
  const [draft, setDraft] = useState<string | null>(null);
  const key = draft ?? settings.serverAccessKey;
  const [saved, setSaved] = useState(false);
  const [server, setServer] = useState<ServerStatus[] | null>(null);
  const [serverMsg, setServerMsg] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    callServer<never>("/api/integrations/status", settings.serverAccessKey).then((res) => {
      if (cancelled) return;
      const body = res as unknown as { integrations?: ServerStatus[] };
      if (body.integrations) {
        setServer(body.integrations);
        setServerMsg(null);
      } else {
        setServer(null);
        setServerMsg(res.message ?? "Server status unavailable.");
      }
    });
    return () => {
      cancelled = true;
    };
  }, [settings.serverAccessKey]);

  return (
    <>
      <PageHeader title="Connections" subtitle="Optional, read-only integrations. LifeOS works fully without any of them." />
      <Card className="mb-4 p-4">
        <h2 className="text-base font-semibold">Server access key</h2>
        <p className="mb-3 text-sm text-muted">Integration requests use tokens held on the server, never in this browser. A shared access key (<code>LIFEOS_ACCESS_KEY</code>) stops anyone else using them. The key is stored only on this device and is excluded from backups.</p>
        <form className="flex flex-wrap items-end gap-2" onSubmit={async (e) => { e.preventDefault(); await saveSettings({ serverAccessKey: key }); setDraft(null); setSaved(true); setTimeout(() => setSaved(false), 2000); }}>
          <Field label="Access key" className="min-w-64 flex-1"><Input type="password" autoComplete="off" value={key} onChange={(e) => setDraft(e.target.value)} /></Field>
          <Button type="submit" variant="primary">{saved ? "Saved" : "Save key"}</Button>
        </form>
        {serverMsg ? <p role="alert" className="mt-2 text-xs text-muted">{serverMsg}</p> : null}
      </Card>
      <div className="space-y-4">{INTEGRATIONS.map((i) => <ConnectionCard key={i.id} id={i.id} server={server?.find((s) => s.id === i.id)} />)}</div>
    </>
  );
}
