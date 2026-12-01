"use client";

import { Star } from "lucide-react";
import { useMemo, useState } from "react";
import { IntegrationBanner } from "@/components/IntegrationPanel";
import { Badge, Card, EmptyState, Input, PageHeader, Select } from "@/components/ui";
import { classifyRepo } from "@/db/repo";
import type { RepoStatus, RepoSummary } from "@/domain/schemas";
import { useRepoClasses, useToday } from "@/hooks/useData";
import { useIntegration } from "@/hooks/useIntegration";
import { effectiveRepoStatus } from "@/integrations/transforms/github";
import { daysBetween, formatDay, nzDate } from "@/lib/time";

const STATUSES: { value: RepoStatus; label: string; tone: "ok" | "neutral" | "accent" | "warn" }[] = [
  { value: "active", label: "Active", tone: "ok" },
  { value: "experimental", label: "Experimental", tone: "accent" },
  { value: "inactive", label: "Inactive", tone: "warn" },
  { value: "completed", label: "Completed", tone: "neutral" },
];

export default function RepoPulsePage() {
  const gh = useIntegration("github");
  const classes = useRepoClasses();
  const today = useToday();
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<RepoStatus | "all" | "priority">("all");
  const classMap = new Map(classes.map((c) => [c.fullName, c]));

  const rows = useMemo(
    () =>
      gh.items
        .map((r) => ({ r, eff: effectiveRepoStatus(r, classMap.get(r.fullName)?.status, today), cls: classMap.get(r.fullName) }))
        .filter((x) => (filter === "all" ? true : filter === "priority" ? x.cls?.priority : x.eff.status === filter))
        .filter((x) => !q || `${x.r.fullName} ${x.r.description ?? ""} ${x.r.language ?? ""} ${x.r.topics.join(" ")}`.toLowerCase().includes(q.toLowerCase()))
        .sort((a, b) => Number(b.cls?.priority ?? false) - Number(a.cls?.priority ?? false) || (b.r.pushedAt ?? "").localeCompare(a.r.pushedAt ?? "")),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [gh.items, classes, today, q, filter],
  );
  const counts = STATUSES.map((s) => ({ ...s, n: gh.items.filter((r) => effectiveRepoStatus(r, classMap.get(r.fullName)?.status, today).status === s.value).length }));

  return (
    <>
      <PageHeader title="RepoPulse" subtitle="Which repositories are alive, parked, experimental or done. You decide; activity only suggests." />
      <IntegrationBanner id="github" provenance={gh.provenance} result={gh.lastResult} loading={gh.loading} onRefresh={gh.refresh} onDemo={gh.loadDemo} />
      {gh.items.length === 0 ? (
        <Card><EmptyState title="No repositories loaded">Refresh to fetch your public repositories (no token needed), or load labelled demonstration data. Read-only: LifeOS never writes to GitHub.</EmptyState></Card>
      ) : (
        <>
          <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
            {counts.map((c) => <button key={c.value} aria-pressed={filter === c.value} onClick={() => setFilter(filter === c.value ? "all" : c.value)} className={`rounded-xl border p-3 text-left ${filter === c.value ? "border-accent bg-accent-soft" : "border-line bg-surface"}`}><span className="block text-2xl font-semibold">{c.n}</span><span className="text-xs text-muted">{c.label}</span></button>)}
          </div>
          <div className="mb-3 grid gap-3 sm:grid-cols-[1fr_auto]">
            <Input type="search" aria-label="Search repositories" placeholder="Search repositories, languages, topics…" value={q} onChange={(e) => setQ(e.target.value)} />
            <Select aria-label="Filter" value={filter} onChange={(e) => setFilter(e.target.value as typeof filter)} className="sm:w-44"><option value="all">All</option><option value="priority">Starred only</option>{STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}</Select>
          </div>
          <div className="grid gap-3 lg:grid-cols-2">
            {rows.map(({ r, eff, cls }) => <RepoCard key={r.fullName} repo={r} eff={eff} priority={Boolean(cls?.priority)} today={today} />)}
          </div>
          {rows.length === 0 ? <p className="py-8 text-center text-sm text-muted">No repositories match.</p> : null}
        </>
      )}
    </>
  );
}

function RepoCard({ repo, eff, priority, today }: { repo: RepoSummary; eff: { status: RepoStatus; source: "manual" | "suggested" }; priority: boolean; today: string }) {
  const tone = STATUSES.find((s) => s.value === eff.status)?.tone ?? "neutral";
  const days = repo.pushedAt ? daysBetween(nzDate(repo.pushedAt), today) : null;
  const build = { success: ["ok", "Build passing"], failure: ["danger", "Build failing"], running: ["warn", "Build running"], none: null } as const;
  const b = build[repo.buildStatus];
  return (
    <Card className="p-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <a href={repo.htmlUrl} target="_blank" rel="noopener noreferrer" className="block truncate text-sm font-semibold hover:underline">{repo.fullName}</a>
          <p className="line-clamp-2 text-xs text-muted">{repo.description ?? "No description"}</p>
        </div>
        <button aria-pressed={priority} aria-label={priority ? `Unstar ${repo.name}` : `Star ${repo.name} as a priority`} onClick={() => classifyRepo(repo.fullName, { priority: !priority })} className="grid size-8 shrink-0 place-items-center rounded-lg text-muted hover:bg-surface2"><Star className={`size-4 ${priority ? "fill-current text-warn" : ""}`} /></button>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-1">
        <Badge tone={tone}>{eff.status}{eff.source === "suggested" ? " (suggested)" : ""}</Badge>
        {repo.language ? <Badge>{repo.language}</Badge> : null}
        {repo.private ? <Badge>Private</Badge> : null}
        {repo.topics.slice(0, 3).map((t) => <Badge key={t}>#{t}</Badge>)}
        {b ? <Badge tone={b[0]}>{b[1]}</Badge> : null}
        {repo.latestRelease ? <Badge tone="accent">{repo.latestRelease}</Badge> : null}
      </div>
      <p className="mt-2 text-xs text-muted">
        {days === null ? "No pushes" : days === 0 ? "Pushed today" : `Last push ${formatDay(nzDate(repo.pushedAt!))} (${days} d ago)`} · {repo.openIssues} issues{repo.openPullRequests !== null ? ` · ${repo.openPullRequests} PRs` : ""}
        {repo.homepage ? <> · <a href={repo.homepage} className="text-accent hover:underline" target="_blank" rel="noopener noreferrer">Deployment ↗</a></> : null}
      </p>
      {repo.recentCommits[0] ? <p className="mt-1 truncate text-xs"><span className="text-muted">Latest:</span> {repo.recentCommits[0].message}</p> : null}
      <div className="mt-3 flex items-center gap-2">
        <label className="text-xs text-muted" htmlFor={`cls-${repo.fullName}`}>Classify</label>
        <Select id={`cls-${repo.fullName}`} className="min-h-8 w-40 py-1 text-xs" value={eff.source === "manual" ? eff.status : "unclassified"} onChange={(e) => classifyRepo(repo.fullName, { status: e.target.value as RepoStatus })}>
          <option value="unclassified">Auto (suggested)</option>
          {STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
        </Select>
      </div>
    </Card>
  );
}
