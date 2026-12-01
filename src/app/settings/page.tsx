"use client";

import { useRef, useState } from "react";
import { Badge, Button, Card, CardHeader, Field, Input, PageHeader, Select } from "@/components/ui";
import { backupFilename, BackupError, exportBackup, importBackup, parseBackup, type ImportReport } from "@/db/backup";
import { loadDemoWorkspace } from "@/db/demo";
import { clearDemoData, clearFormLabSnapshot, importDecisionLabDecisions, saveFormLabSnapshot, saveSettings } from "@/db/repo";
import { getDb } from "@/db/database";
import { extractDecisionLabDecisions } from "@/integrations/imports/decisionlab";
import { ImportError, summariseFormLab } from "@/integrations/imports/formlab";
import { nzDate as toNz } from "@/lib/time";
import type { Backup } from "@/domain/schemas";
import { useHasDemo, useSettings, useToday } from "@/hooks/useData";
import { demoCache } from "@/integrations/demo";
import { cacheExternal } from "@/db/repo";
import { daysBetween, nzDate } from "@/lib/time";

export default function SettingsPage() {
  const settings = useSettings();
  const hasDemo = useHasDemo();
  const today = useToday();
  const fileRef = useRef<HTMLInputElement>(null);
  const [includeDemo, setIncludeDemo] = useState(false);
  const [pending, setPending] = useState<Backup | null>(null);
  const [report, setReport] = useState<ImportReport | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [appImportMsg, setAppImportMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function doExport() {
    const backup = await exportBackup({ includeDemo });
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = backupFilename();
    a.click();
    URL.revokeObjectURL(url);
    await saveSettings({ lastBackupAt: new Date().toISOString() });
    setMessage("Backup downloaded. Keep it somewhere safe: it contains your tasks, projects and goals in plain text.");
  }

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    setError(null); setReport(null); setPending(null);
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try { setPending(parseBackup(await file.text())); } catch (err) { setError(err instanceof BackupError ? err.message : "Could not read that file."); }
  }

  async function doImport(mode: "replace" | "merge") {
    if (!pending) return;
    if (mode === "replace" && !window.confirm("Replace ALL current data with this backup? Download a backup first if you are unsure.")) return;
    try { setReport(await importBackup(pending, mode)); setPending(null); } catch { setError("The backup could not be restored. Your existing data was not changed."); }
  }

  async function loadDemo() {
    await loadDemoWorkspace(nzDate());
    const now = new Date();
    for (const id of ["calendar", "github", "gmail", "notion"] as const) await cacheExternal(demoCache(id, now, nzDate(now)));
    setMessage("Demonstration workspace loaded. Everything marked “Demo” is sample content.");
  }

  async function onAppImport(e: React.ChangeEvent<HTMLInputElement>) {
    setAppImportMsg(null);
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const raw: unknown = JSON.parse(await file.text());
      const format = (raw as { format?: string } | null)?.format ?? "";
      if (format.startsWith("formlab")) {
        await saveFormLabSnapshot(summariseFormLab(raw, nzDate(), new Date().toISOString(), toNz));
        setAppImportMsg({ ok: true, text: "FormLab snapshot imported. Turn on the “Fitness & nutrition” card under Home → Customise. Nothing else from the file was kept." });
      } else if (format.startsWith("decisionlab")) {
        const { decisions, skipped } = extractDecisionLabDecisions(raw);
        const apps = await getDb().apps.toArray();
        const url = apps.find((a) => a.name === "DecisionLab")?.url || null;
        const r = await importDecisionLabDecisions(decisions, url);
        setAppImportMsg({ ok: true, text: `DecisionLab: ${r.added} open decision${r.added === 1 ? "" : "s"} added, ${r.alreadyPresent} already present${skipped ? `, ${skipped} unreadable skipped` : ""}. No financial data was imported. Delete the backup file when you are done.${url ? "" : " Set DecisionLab's URL in Apps to get deep links."}` });
      } else {
        setAppImportMsg({ ok: false, text: "Unrecognised file. Choose a FormLab or DecisionLab backup (.json)." });
      }
    } catch (err) {
      setAppImportMsg({ ok: false, text: err instanceof ImportError ? err.message : "Could not read that file as JSON." });
    }
  }

  const backupAge = settings.lastBackupAt ? daysBetween(nzDate(settings.lastBackupAt), today) : null;

  return (
    <>
      <PageHeader title="Settings" subtitle="Preferences, backups and privacy." />
      {message ? <p role="status" className="mb-4 rounded-lg bg-ok-soft p-3 text-sm text-ok">{message}</p> : null}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title="Preferences" />
          <div className="grid gap-3 px-4 pb-4 sm:grid-cols-2">
            <Field label="Theme"><Select value={settings.theme} onChange={(e) => saveSettings({ theme: e.target.value as "system" | "light" | "dark" })}><option value="system">Match device</option><option value="light">Light</option><option value="dark">Dark</option></Select></Field>
            <Field label="Stalled-project threshold (days)" hint="Projects with no activity for this long are flagged."><Input type="number" min={7} max={365} value={settings.inactivityDays} onChange={(e) => { const n = Number(e.target.value); if (n >= 7 && n <= 365) void saveSettings({ inactivityDays: n }); }} /></Field>
            <Field label="Workday starts"><Input type="time" value={settings.workdayStart} onChange={(e) => e.target.value && saveSettings({ workdayStart: e.target.value })} /></Field>
            <Field label="Workday ends"><Input type="time" value={settings.workdayEnd} onChange={(e) => e.target.value && saveSettings({ workdayEnd: e.target.value })} /></Field>
            <Field label="Daily capacity (minutes)" hint="Focused time you can realistically plan."><Input type="number" min={30} max={960} step={15} value={settings.dailyCapacityMin} onChange={(e) => { const n = Number(e.target.value); if (n >= 30 && n <= 960) void saveSettings({ dailyCapacityMin: n }); }} /></Field>
            <Field label="GitHub username"><Input value={settings.githubUser} onChange={(e) => saveSettings({ githubUser: e.target.value })} /></Field>
          </div>
          <p className="px-4 pb-4 text-xs text-muted">Time zone is fixed to Pacific/Auckland, weeks start on Monday, times are 24-hour and currency is NZD.</p>
        </Card>

        <Card>
          <CardHeader title="Backup & restore" action={backupAge === null ? <Badge tone="warn">Never backed up</Badge> : <Badge tone={backupAge > 14 ? "warn" : "ok"}>{backupAge === 0 ? "Backed up today" : `${backupAge} days ago`}</Badge>} />
          <div className="space-y-3 px-4 pb-4 text-sm">
            <p className="text-muted">LifeOS stores everything in this browser. A backup is a JSON file you control. It never includes your access key or cached external data.</p>
            <div className="flex flex-wrap items-center gap-3"><Button variant="primary" onClick={doExport}>Download backup</Button>{hasDemo ? <label className="flex items-center gap-2 text-xs"><input type="checkbox" className="size-4 accent-[var(--accent)]" checked={includeDemo} onChange={(e) => setIncludeDemo(e.target.checked)} /> Include demo data</label> : null}</div>
            <div>
              <input ref={fileRef} type="file" accept="application/json,.json" onChange={onFile} className="sr-only" id="restore-file" />
              <Button onClick={() => fileRef.current?.click()}>Restore from file…</Button>
            </div>
            {error ? <p role="alert" className="text-danger">{error}</p> : null}
            {pending ? (
              <div className="space-y-2 rounded-lg border border-line p-3">
                <p className="font-medium">Backup from {new Date(pending.exportedAt).toLocaleString("en-NZ", { timeZone: "Pacific/Auckland", hour12: false })}</p>
                <p className="text-xs text-muted">{pending.data.tasks.length} tasks · {pending.data.projects.length} projects · {pending.data.goals.length} goals · {pending.data.decisions.length} decisions · {pending.data.apps.length} apps{pending.includesDemo ? " · includes demo data" : ""}</p>
                <div className="flex flex-wrap gap-2"><Button variant="primary" size="sm" onClick={() => doImport("merge")}>Merge (newest wins)</Button><Button variant="danger" size="sm" onClick={() => doImport("replace")}>Replace everything</Button><Button variant="ghost" size="sm" onClick={() => setPending(null)}>Cancel</Button></div>
              </div>
            ) : null}
            {report ? <p role="status" className="rounded-lg bg-ok-soft p-2 text-xs text-ok">{report.mode === "replace" ? "Restored" : "Merged"}: {Object.entries(report.imported).map(([k, v]) => `${v} ${k}`).join(", ")}.{report.skippedInvalid ? ` ${report.skippedInvalid} invalid records were skipped.` : ""}{report.conflictsKeptLocal ? ` ${report.conflictsKeptLocal} local records were newer and kept.` : ""}</p> : null}
          </div>
        </Card>

        <Card>
          <CardHeader title="Import from your apps" />
          <div className="space-y-3 px-4 pb-4 text-sm">
            <p className="text-muted">Choose a backup exported from <strong className="text-fg">FormLab</strong> (adds a training and logging snapshot) or <strong className="text-fg">DecisionLab</strong> (adds decisions you are still considering). The file is read on this device and only a small summary is kept. Safe to repeat.</p>
            <input type="file" accept="application/json,.json" onChange={onAppImport} className="sr-only" id="app-import-file" />
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => document.getElementById("app-import-file")?.click()}>Choose backup file…</Button>
              <Button variant="ghost" onClick={async () => { await clearFormLabSnapshot(); setAppImportMsg({ ok: true, text: "FormLab snapshot removed." }); }}>Remove FormLab snapshot</Button>
            </div>
            {appImportMsg ? <p role={appImportMsg.ok ? "status" : "alert"} className={appImportMsg.ok ? "rounded-lg bg-ok-soft p-2 text-xs text-ok" : "text-danger"}>{appImportMsg.text}</p> : null}
          </div>
        </Card>

        <Card>
          <CardHeader title="Demonstration workspace" />
          <div className="space-y-3 px-4 pb-4 text-sm">
            <p className="text-muted">Load a realistic sample workspace to explore every screen. It is clearly labelled, excluded from backups by default and removable in one click without touching your own data.</p>
            <div className="flex flex-wrap gap-2"><Button onClick={loadDemo}>{hasDemo ? "Reload demo data" : "Load demo data"}</Button>{hasDemo ? <Button variant="danger" onClick={async () => { if (window.confirm("Remove all demonstration data?")) { await clearDemoData(); setMessage("Demonstration data removed."); } }}>Remove demo data</Button> : null}</div>
          </div>
        </Card>

        <Card>
          <CardHeader title="Privacy & AI" />
          <div className="space-y-3 px-4 pb-4 text-sm">
            <p className="text-muted">No AI provider is connected. These switches record your consent for the future, so nothing is ever shared by default. Email content stays off unless you turn it on here.</p>
            {(["tasks", "notion", "mail"] as const).map((k) => (
              <label key={k} className="flex items-start gap-2"><input type="checkbox" className="mt-0.5 size-4 accent-[var(--accent)]" checked={settings.aiConsent[k]} onChange={(e) => saveSettings({ aiConsent: { ...settings.aiConsent, [k]: e.target.checked } })} /><span>Allow {k === "mail" ? "email-derived" : k === "notion" ? "Notion" : "task and project"} content to be sent to an AI provider<span className="block text-xs text-muted">{k === "mail" ? "Most sensitive. Off by default." : "Off by default."}</span></span></label>
            ))}
          </div>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader title="Where your data lives" />
          <div className="space-y-2 px-4 pb-4 text-sm text-muted">
            <p><strong className="text-fg">Local-only (current):</strong> data is stored in this browser’s IndexedDB. It is private, fast and works offline, but it is tied to this device and browser profile. Use backups to move or protect it.</p>
            <p><strong className="text-fg">Cloud sync (planned):</strong> would share data across your phone and computer but needs an account, a server and careful access control. See the README for the trade-offs.</p>
            <p>Financial-services client data does not belong in LifeOS. Keep it in your work systems.</p>
          </div>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader title="Danger zone" />
          <div className="px-4 pb-4"><Button variant="danger" onClick={async () => { if (window.confirm("Erase ALL LifeOS data on this device? This cannot be undone. Download a backup first.") && window.confirm("Really erase everything?")) { getDb().close(); await getDb().delete(); window.location.reload(); } }}>Erase all local data</Button></div>
        </Card>
      </div>
    </>
  );
}
