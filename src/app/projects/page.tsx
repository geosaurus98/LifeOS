"use client";

import Link from "next/link";
import { Plus } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { ProjectDetail } from "@/components/ProjectDetail";
import { Badge, Button, Card, EmptyState, OriginBadge, PageHeader, ProgressBar, Segmented } from "@/components/ui";
import type { Project } from "@/domain/schemas";
import { projectOverview, type ProjectHealth } from "@/engine/projects";
import { useWorkspace } from "@/hooks/useData";
import { describeDue } from "@/lib/time";

function useHashId(): [string | null, (id: string | null) => void] {
  const [id, setId] = useState<string | null>(null);
  useEffect(() => {
    const read = () => setId(window.location.hash.slice(1) || null);
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);
  return [id, (next) => {
    history.replaceState(null, "", next ? `#${next}` : window.location.pathname);
    setId(next);
  }];
}

function ProjectCard({ h, today, onOpen }: { h: ProjectHealth; today: string; onOpen: () => void }) {
  const p = h.project;
  return (
    <button onClick={onOpen} className="w-full rounded-xl border border-line bg-surface p-3 text-left transition-colors hover:border-accent">
      <div className="flex items-start justify-between gap-2">
        <span className="min-w-0">
          <span className="block truncate text-sm font-semibold">{p.name}</span>
          <span className="mt-0.5 flex flex-wrap gap-1"><Badge>{p.category}</Badge><OriginBadge origin={p.origin} />{p.deadline ? <Badge tone={p.deadline < today ? "danger" : "neutral"}>{describeDue(p.deadline, today)}</Badge> : null}</span>
        </span>
        <span className="text-sm font-medium">{h.progress}%</span>
      </div>
      <div className="mt-2"><ProgressBar value={h.progress} label={`${p.name} progress`} tone={h.needsAttention ? "warn" : "accent"} /></div>
      {h.reasons.length > 0 ? <div className="mt-2 flex flex-wrap gap-1">{h.reasons.slice(0, 3).map((r) => <Badge key={r.code} tone={r.severity === 3 ? "danger" : "warn"}>{r.message}</Badge>)}</div> : null}
      {h.nextActions[0] ? <p className="mt-2 truncate text-xs text-muted">Next: {h.nextActions[0].title}</p> : <p className="mt-2 text-xs text-muted">{p.status === "idea" ? "Idea" : "No next action"}</p>}
    </button>
  );
}

export default function ProjectsPage() {
  const ws = useWorkspace();
  const [hashId, setHashId] = useHashId();
  const [creating, setCreating] = useState(false);
  const [view, setView] = useState<"overview" | "all">("overview");
  const [category, setCategory] = useState("all");

  const categories = useMemo(() => ["all", ...Array.from(new Set(ws.projects.map((p) => p.category))).sort()], [ws.projects]);
  const visible = ws.projects.filter((p) => category === "all" || p.category === category);
  const overview = useMemo(() => projectOverview(visible, ws.tasks, ws.decisions, ws.today, ws.settings.inactivityDays), [visible, ws.tasks, ws.decisions, ws.today, ws.settings.inactivityDays]);
  const selected: Project | null = ws.projects.find((p) => p.id === hashId) ?? null;

  const groups: { key: keyof typeof overview; title: string; hint: string }[] = [
    { key: "needsAttention", title: "Needs attention", hint: `Stalled for ${ws.settings.inactivityDays}+ days, blocked, late or without a next action` },
    { key: "progressing", title: "Progressing", hint: "Moving and healthy" },
    { key: "notStarted", title: "Not started", hint: "Ideas and projects with no progress yet" },
    { key: "paused", title: "Paused", hint: "Deliberately on hold" },
    { key: "completed", title: "Completed", hint: "Done" },
    { key: "archived", title: "Archived", hint: "Out of sight" },
  ];

  return (
    <>
      <PageHeader title="Projects" subtitle="What has started, what is moving and what needs you." actions={<>
        <Segmented label="Project view" value={view} onChange={setView} options={[{ value: "overview", label: "Overview" }, { value: "all", label: "List" }]} />
        <Button variant="primary" onClick={() => setCreating(true)}><Plus className="size-4" aria-hidden /> New project</Button>
      </>} />
      <div className="mb-4 flex flex-wrap gap-1.5" role="group" aria-label="Filter by category">
        {categories.map((c) => <button key={c} aria-pressed={category === c} onClick={() => setCategory(c)} className={`min-h-8 rounded-full border px-3 text-xs capitalize ${category === c ? "border-accent bg-accent-soft text-accent" : "border-line text-muted"}`}>{c}</button>)}
      </div>

      {ws.projects.length === 0 ? (
        <Card><EmptyState title="No projects yet" action={<Button variant="primary" onClick={() => setCreating(true)}>Create your first project</Button>}>Projects group goals, milestones, next actions and decisions. You can also load the demonstration workspace in <Link href="/settings" className="text-accent underline">Settings</Link>.</EmptyState></Card>
      ) : view === "overview" ? (
        <div className="space-y-6">
          {groups.map((g) => overview[g.key].length === 0 ? null : (
            <section key={g.key} aria-label={g.title}>
              <div className="mb-2 flex items-baseline gap-2"><h2 className="text-sm font-semibold">{g.title}</h2><span className="text-xs text-muted">{overview[g.key].length} · {g.hint}</span></div>
              <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{overview[g.key].map((h) => <ProjectCard key={h.project.id} h={h} today={ws.today} onOpen={() => setHashId(h.project.id)} />)}</div>
            </section>
          ))}
        </div>
      ) : (
        <Card><ul className="divide-y divide-line/60">{[...visible].sort((a, b) => b.lastActivityAt.localeCompare(a.lastActivityAt)).map((p) => (
          <li key={p.id}><button onClick={() => setHashId(p.id)} className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left hover:bg-surface2"><span className="min-w-0 truncate text-sm font-medium">{p.name}</span><span className="flex shrink-0 gap-1"><Badge>{p.status}</Badge><Badge>{p.category}</Badge><OriginBadge origin={p.origin} /></span></button></li>
        ))}</ul></Card>
      )}

      <ProjectDetail project={selected} open={Boolean(selected) || creating} onClose={() => { setCreating(false); setHashId(null); }} />
    </>
  );
}
