"use client";

import clsx from "clsx";
import Link from "next/link";
import { useMemo, type ReactNode } from "react";
import type { CalendarEvent, DashboardCardId, Decision, Goal, MailItem, Project, RepoSummary, Settings, Task } from "@/domain/schemas";
import { CARD_META } from "@/engine/dashboard";
import { carryForwardCandidates, isBlocked, isOpen, rankTasks, suggestDailyPriorities } from "@/engine/prioritise";
import { assessProject, projectProgress } from "@/engine/projects";
import { goalPace, goalProgress } from "@/engine/goals";
import { dailyBriefing, computeWeeklyReview } from "@/engine/review";
import { detectConflicts, eventsOnDate, freeBlocks, nextEvent } from "@/engine/calendar";
import { carryForward } from "@/engine/prioritise";
import { getDb } from "@/db/database";
import { recordAppOpened } from "@/db/repo";
import { useApps, useFormLabSnapshot } from "@/hooks/useData";
import { useCached } from "@/hooks/useIntegration";
import { safeHref } from "@/lib/links";
import { addDays, countdown, daysBetween, describeDue, formatMinutes, nzDate, nzTime, formatDay } from "@/lib/time";
import { ProvenanceBadge } from "../Provenance";
import { TaskRow } from "../TaskRow";
import { Badge, Button, Card, CardHeader, EmptyState, OriginBadge, ProgressBar } from "../ui";

export interface CardContext {
  now: Date;
  today: string;
  tasks: Task[];
  projects: Project[];
  goals: Goal[];
  decisions: Decision[];
  settings: Settings;
}

const SPAN = { sm: "xl:col-span-4", md: "xl:col-span-6", lg: "md:col-span-2 xl:col-span-12" } as const;

export function CardFrame({ id, size, children, action }: { id: DashboardCardId; size: "sm" | "md" | "lg"; children: ReactNode; action?: ReactNode }) {
  return (
    <Card className={clsx("flex min-w-0 flex-col", SPAN[size])} aria-label={CARD_META[id].title}>
      <CardHeader title={CARD_META[id].title} action={action} />
      <div className="flex-1 pb-3">{children}</div>
    </Card>
  );
}

function More({ href, children }: { href: string; children: ReactNode }) {
  return (
    <div className="px-4 pt-1">
      <Link href={href} className="text-xs font-medium text-accent hover:underline">
        {children}
      </Link>
    </div>
  );
}

function Empty({ title, children, href, cta }: { title: string; children?: ReactNode; href?: string; cta?: string }) {
  return (
    <EmptyState
      title={title}
      action={
        href ? (
          <Link href={href} className="inline-flex min-h-9 items-center rounded-lg border border-line px-3 text-xs font-medium hover:bg-surface2">
            {cta}
          </Link>
        ) : undefined
      }
    >
      {children}
    </EmptyState>
  );
}

/* ----------------------------- individual cards ----------------------------- */

function busyMinutesToday(events: CalendarEvent[], today: string, settings: Settings): number {
  const free = freeBlocks(events, today, { dayStart: settings.workdayStart, dayEnd: settings.workdayEnd, minMinutes: 1 }).reduce((s, b) => s + b.minutes, 0);
  const [sh, sm] = settings.workdayStart.split(":").map(Number);
  const [eh, em] = settings.workdayEnd.split(":").map(Number);
  const window = (eh! * 60 + em!) - (sh! * 60 + sm!);
  return Math.max(0, window - free);
}

function PrioritiesCard({ c, size }: { c: CardContext; size: "sm" | "md" | "lg" }) {
  const { items: events } = useCached("calendar");
  const projectMap = useMemo(() => new Map(c.projects.map((p) => [p.id, p])), [c.projects]);
  const byId = useMemo(() => new Map(c.tasks.map((t) => [t.id, t])), [c.tasks]);
  const busy = busyMinutesToday(events, c.today, c.settings);
  const available = Math.max(60, c.settings.dailyCapacityMin - busy);
  const s = useMemo(() => suggestDailyPriorities(c.tasks, { today: c.today, availableMin: available, projects: projectMap }), [c.tasks, c.today, available, projectMap]);
  const carry = carryForwardCandidates(c.tasks, c.today);
  return (
    <CardFrame id="priorities" size={size} action={<span className="pr-1 text-xs text-muted">{formatMinutes(s.plannedMin)} of {formatMinutes(available)}</span>}>
      {s.picks.length === 0 ? (
        <Empty title="Nothing pressing" href="/plan" cta="Open Plan">
          Add tasks with due dates or importance and LifeOS will suggest what to focus on.
        </Empty>
      ) : (
        <div className="divide-y divide-line/60">
          {s.picks.map((p) => (
            <TaskRow key={p.task.id} task={p.task} today={c.today} project={p.task.projectId ? projectMap.get(p.task.projectId) : undefined} blocked={isBlocked(p.task, byId)} reasons={p.reasons} />
          ))}
        </div>
      )}
      {carry.length > 0 ? (
        <div className="flex items-center justify-between gap-2 px-4 pt-2 text-xs text-muted">
          <span>{carry.length} unfinished from earlier days</span>
          <Button size="sm" onClick={() => getDb().tasks.bulkPut(carryForward(c.tasks, c.today, new Date().toISOString()))}>
            Carry forward to today
          </Button>
        </div>
      ) : null}
    </CardFrame>
  );
}

function CalendarCard({ c, size }: { c: CardContext; size: "sm" | "md" | "lg" }) {
  const { items, provenance } = useCached("calendar");
  const today = eventsOnDate(items, c.today);
  const conflicts = detectConflicts(today);
  const free = freeBlocks(items, c.today, { dayStart: c.settings.workdayStart, dayEnd: c.settings.workdayEnd, minMinutes: 45 });
  const next = nextEvent(today, c.now);
  return (
    <CardFrame id="calendar" size={size} action={<ProvenanceBadge provenance={provenance} />}>
      {!provenance ? (
        <Empty title="Calendar not connected" href="/connections" cta="Connect calendar">
          Connect Google Calendar (read-only) or load labelled demonstration data.
        </Empty>
      ) : today.length === 0 ? (
        <Empty title="Nothing scheduled today" />
      ) : (
        <ul className="divide-y divide-line/60">
          {today.map((e) => {
            const clash = conflicts.some((x) => x.a.id === e.id || x.b.id === e.id);
            return (
              <li key={e.id} className="flex items-start gap-3 px-4 py-2">
                <span className="w-24 shrink-0 text-xs text-muted tabular-nums">{e.allDay ? "All day" : `${nzTime(e.start)}–${nzTime(e.end)}`}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm">{safeHref(e.htmlLink ?? "") ? <a href={e.htmlLink!} target="_blank" rel="noopener noreferrer" className="hover:underline">{e.title}</a> : e.title}</span>
                  {e.location ? <span className="block truncate text-xs text-muted">{e.location}</span> : null}
                </span>
                {clash ? <Badge tone="danger">Clash</Badge> : null}
                {next?.id === e.id ? <Badge tone="accent">{countdown(e.start, c.now)}</Badge> : null}
              </li>
            );
          })}
        </ul>
      )}
      {provenance && today.length > 0 ? (
        <p className="px-4 pt-2 text-xs text-muted">{free.length ? `Free: ${free.slice(0, 3).map((b) => `${nzTime(b.start)}–${nzTime(b.end)}`).join(", ")}` : "No free blocks of 45+ min in the workday."}</p>
      ) : null}
      <More href="/calendar">Open calendar</More>
    </CardFrame>
  );
}

function DeadlinesCard({ c, size }: { c: CardContext; size: "sm" | "md" | "lg" }) {
  const horizon = addDays(c.today, 14);
  const items = [
    ...c.tasks.filter((t) => isOpen(t) && t.due && t.due <= horizon).map((t) => ({ key: t.id, date: t.due!, node: t })),
    ...c.projects.filter((p) => p.deadline && p.deadline <= addDays(c.today, 30) && p.status !== "completed" && p.status !== "archived").map((p) => ({ key: p.id, date: p.deadline!, node: p })),
  ].sort((a, b) => a.date.localeCompare(b.date)).slice(0, 8);
  const projectMap = new Map(c.projects.map((p) => [p.id, p]));
  return (
    <CardFrame id="deadlines" size={size}>
      {items.length === 0 ? (
        <Empty title="No deadlines in the next two weeks" />
      ) : (
        <div className="divide-y divide-line/60">
          {items.map((i) =>
            "title" in i.node ? (
              <TaskRow key={i.key} task={i.node} today={c.today} project={i.node.projectId ? projectMap.get(i.node.projectId) : undefined} compact />
            ) : (
              <div key={i.key} className="flex items-center justify-between gap-2 px-4 py-1.5">
                <Link href={`/projects#${i.node.id}`} className="min-w-0 truncate text-sm hover:underline">
                  {i.node.name}
                </Link>
                <span className="flex shrink-0 items-center gap-1">
                  <Badge tone="accent">Project</Badge>
                  <Badge tone={i.date < c.today ? "danger" : "neutral"}>{describeDue(i.date, c.today)}</Badge>
                </span>
              </div>
            ),
          )}
        </div>
      )}
    </CardFrame>
  );
}

function TasksCard({ c, size }: { c: CardContext; size: "sm" | "md" | "lg" }) {
  const projectMap = new Map(c.projects.map((p) => [p.id, p]));
  const inbox = c.tasks.filter((t) => t.status === "inbox");
  const overdue = c.tasks.filter((t) => isOpen(t) && t.due && t.due < c.today).sort((a, b) => a.due!.localeCompare(b.due!));
  const shown = [...overdue, ...inbox.filter((t) => !overdue.includes(t))].slice(0, 6);
  return (
    <CardFrame id="tasks" size={size} action={<span className="flex gap-1 pr-1"><Badge tone={overdue.length ? "danger" : "neutral"}>{overdue.length} overdue</Badge><Badge>{inbox.length} inbox</Badge></span>}>
      {shown.length === 0 ? (
        <Empty title="Inbox zero" href="/plan" cta="Open Plan">Nothing overdue and nothing waiting to be triaged.</Empty>
      ) : (
        <div className="divide-y divide-line/60">
          {shown.map((t) => (
            <TaskRow key={t.id} task={t} today={c.today} project={t.projectId ? projectMap.get(t.projectId) : undefined} compact />
          ))}
        </div>
      )}
      <More href="/plan">All tasks</More>
    </CardFrame>
  );
}

function ProjectsCard({ c, size }: { c: CardContext; size: "sm" | "md" | "lg" }) {
  const live = c.projects.filter((p) => p.status === "active" || p.status === "blocked").sort((a, b) => b.importance - a.importance || b.lastActivityAt.localeCompare(a.lastActivityAt)).slice(0, 6);
  return (
    <CardFrame id="projects" size={size}>
      {live.length === 0 ? (
        <Empty title="No active projects" href="/projects" cta="Add a project" />
      ) : (
        <ul className="space-y-3 px-4">
          {live.map((p) => {
            const pr = projectProgress(p, c.tasks);
            return (
              <li key={p.id}>
                <div className="flex items-center justify-between gap-2">
                  <Link href={`/projects#${p.id}`} className="truncate text-sm font-medium hover:underline">{p.name}</Link>
                  <span className="flex items-center gap-1"><OriginBadge origin={p.origin} /><span className="text-xs text-muted">{pr}%</span></span>
                </div>
                <ProgressBar value={pr} label={`${p.name} progress`} />
              </li>
            );
          })}
        </ul>
      )}
      <More href="/projects">All projects</More>
    </CardFrame>
  );
}

function AttentionCard({ c, size }: { c: CardContext; size: "sm" | "md" | "lg" }) {
  const flagged = c.projects
    .filter((p) => p.status !== "archived" && p.status !== "completed" && p.status !== "idea")
    .map((p) => assessProject(p, c.tasks, c.decisions, c.today, c.settings.inactivityDays))
    .filter((h) => h.needsAttention)
    .sort((a, b) => (b.reasons[0]?.severity ?? 0) - (a.reasons[0]?.severity ?? 0))
    .slice(0, 5);
  return (
    <CardFrame id="attention" size={size}>
      {flagged.length === 0 ? (
        <Empty title="Everything is moving">No stalled, blocked or late projects.</Empty>
      ) : (
        <ul className="divide-y divide-line/60">
          {flagged.map((h) => (
            <li key={h.project.id} className="px-4 py-2">
              <Link href={`/projects#${h.project.id}`} className="text-sm font-medium hover:underline">{h.project.name}</Link>
              <div className="mt-1 flex flex-wrap gap-1">
                {h.reasons.slice(0, 3).map((r) => (
                  <Badge key={r.code} tone={r.severity === 3 ? "danger" : "warn"}>{r.message}</Badge>
                ))}
              </div>
            </li>
          ))}
        </ul>
      )}
    </CardFrame>
  );
}

function DecisionsCard({ c, size }: { c: CardContext; size: "sm" | "md" | "lg" }) {
  const open = c.decisions.filter((d) => d.status === "open").sort((a, b) => (a.dueBy ?? "9999").localeCompare(b.dueBy ?? "9999")).slice(0, 5);
  return (
    <CardFrame id="decisions" size={size}>
      {open.length === 0 ? (
        <Empty title="No open decisions" href="/goals#decisions" cta="Record a decision" />
      ) : (
        <ul className="divide-y divide-line/60">
          {open.map((d) => (
            <li key={d.id} className="flex items-start justify-between gap-2 px-4 py-2">
              <span className="min-w-0">
                <span className="block truncate text-sm">{d.title}</span>
                <span className="mt-0.5 flex gap-1"><OriginBadge origin={d.origin} />{d.dueBy ? <Badge tone={d.dueBy < c.today ? "danger" : "neutral"}>{describeDue(d.dueBy, c.today)}</Badge> : null}</span>
              </span>
              {d.decisionLabUrl && safeHref(d.decisionLabUrl) ? <a href={d.decisionLabUrl} target="_blank" rel="noopener noreferrer" className="shrink-0 text-xs text-accent hover:underline">DecisionLab ↗</a> : null}
            </li>
          ))}
        </ul>
      )}
      <More href="/goals#decisions">All decisions</More>
    </CardFrame>
  );
}

function TripsCard({ c, size }: { c: CardContext; size: "sm" | "md" | "lg" }) {
  const { items: mail, provenance } = useCached("gmail");
  const trips = c.projects.filter((p) => p.category === "travel" && p.status !== "archived" && p.status !== "completed");
  const bookings = mail.filter((m) => m.kinds.includes("travel")).slice(0, 2);
  return (
    <CardFrame id="trips" size={size}>
      {trips.length === 0 && bookings.length === 0 ? (
        <Empty title="No trips planned">Create a project in the “travel” category.</Empty>
      ) : (
        <ul className="divide-y divide-line/60">
          {trips.map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-2 px-4 py-2">
              <Link href={`/projects#${p.id}`} className="truncate text-sm hover:underline">{p.name}</Link>
              {p.deadline ? <Badge>{daysBetween(c.today, p.deadline)} days</Badge> : null}
            </li>
          ))}
          {bookings.map((m) => (
            <li key={m.id} className="px-4 py-2 text-sm">
              <span className="truncate">{m.subject}</span> <ProvenanceBadge provenance={provenance} />
            </li>
          ))}
        </ul>
      )}
    </CardFrame>
  );
}

function GoalsCard({ c, size }: { c: CardContext; size: "sm" | "md" | "lg" }) {
  const goals = c.goals.filter((g) => g.status === "active").slice(0, 5);
  return (
    <CardFrame id="goals" size={size}>
      {goals.length === 0 ? (
        <Empty title="No goals yet" href="/goals" cta="Add a goal" />
      ) : (
        <ul className="space-y-3 px-4">
          {goals.map((g) => {
            const pr = goalProgress(g, c.projects, c.tasks);
            const pace = goalPace(g, pr, c.today);
            return (
              <li key={g.id}>
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-sm font-medium">{g.title}</span>
                  <Badge tone={pace === "behind" || pace === "overdue" ? "warn" : pace === "on-track" ? "ok" : "neutral"}>{pace === "on-track" ? "On track" : pace === "behind" ? "Behind" : pace === "overdue" ? "Overdue" : `${pr}%`}</Badge>
                </div>
                <ProgressBar value={pr} label={`${g.title} progress`} tone={pace === "behind" || pace === "overdue" ? "warn" : "accent"} />
              </li>
            );
          })}
        </ul>
      )}
      <More href="/goals">All goals</More>
    </CardFrame>
  );
}

function AppsCard({ c: _c, size }: { c: CardContext; size: "sm" | "md" | "lg" }) {
  const apps = useApps();
  const favs = apps.filter((a) => a.favourite).slice(0, 8);
  return (
    <CardFrame id="apps" size={size}>
      {favs.length === 0 ? (
        <Empty title="No favourite apps" href="/apps" cta="Open launcher" />
      ) : (
        <div className="grid grid-cols-4 gap-2 px-3">
          {favs.map((a) => {
            const href = safeHref(a.url) ?? (a.repo ? `https://github.com/${a.repo}` : null);
            return (
              <a key={a.id} href={href ?? "/apps"} {...(href ? { target: "_blank", rel: "noopener noreferrer" } : {})} onClick={() => void recordAppOpened(a.id)} className="flex min-h-16 flex-col items-center justify-center gap-1 rounded-lg p-1 text-center hover:bg-surface2">
                <span className="text-xl" aria-hidden>{a.icon}</span>
                <span className="line-clamp-1 w-full text-[11px]">{a.name}</span>
              </a>
            );
          })}
        </div>
      )}
    </CardFrame>
  );
}

function SummaryCard({ c, size }: { c: CardContext; size: "sm" | "md" | "lg" }) {
  const { items: events } = useCached("calendar");
  const daily = dailyBriefing({ today: c.today, tasks: c.tasks, decisions: c.decisions, events });
  const week = useMemo(
    () => computeWeeklyReview({ today: c.today, tasks: c.tasks, projects: c.projects, goals: c.goals, decisions: c.decisions, events, inactivityDays: c.settings.inactivityDays, dailyCapacityMin: c.settings.dailyCapacityMin }),
    [c, events],
  );
  return (
    <CardFrame id="summary" size={size}>
      <div className="grid gap-4 px-4 md:grid-cols-2">
        <div>
          <h3 className="mb-1 text-xs font-semibold text-muted">TODAY</h3>
          <ul className="space-y-1 text-sm">{daily.map((l) => <li key={l}>{l}</li>)}</ul>
        </div>
        <div>
          <h3 className="mb-1 text-xs font-semibold text-muted">THIS WEEK</h3>
          <ul className="space-y-1 text-sm">{week.headline.slice(0, 4).map((l) => <li key={l}>{l}</li>)}</ul>
        </div>
      </div>
      <More href="/review">Open weekly review</More>
    </CardFrame>
  );
}

function GithubCard({ c: _c, size }: { c: CardContext; size: "sm" | "md" | "lg" }) {
  const { items, provenance } = useCached("github");
  const commits = (items as RepoSummary[]).flatMap((r) => r.recentCommits.map((cm) => ({ ...cm, repo: r.name }))).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 6);
  return (
    <CardFrame id="github" size={size} action={<ProvenanceBadge provenance={provenance} />}>
      {commits.length === 0 ? (
        <Empty title={provenance ? "No recent commits cached" : "GitHub not connected"} href="/connections" cta="Connections">
          {provenance ? "Commit detail needs a GITHUB_TOKEN on the server." : "Public repositories work without a token."}
        </Empty>
      ) : (
        <ul className="divide-y divide-line/60">
          {commits.map((cm) => (
            <li key={cm.sha + cm.repo} className="flex items-center justify-between gap-2 px-4 py-1.5">
              <a href={cm.url} target="_blank" rel="noopener noreferrer" className="min-w-0 truncate text-sm hover:underline">{cm.message}</a>
              <span className="shrink-0 text-xs text-muted">{cm.repo} · {formatDay(nzDate(cm.date))}</span>
            </li>
          ))}
        </ul>
      )}
      <More href="/repos">RepoPulse</More>
    </CardFrame>
  );
}

function MailCard({ c: _c, size }: { c: CardContext; size: "sm" | "md" | "lg" }) {
  const { items, provenance } = useCached("gmail");
  const shown = (items as MailItem[]).filter((m) => m.unread || m.starred || m.kinds.includes("followup")).slice(0, 5);
  return (
    <CardFrame id="mail" size={size} action={<ProvenanceBadge provenance={provenance} />}>
      {shown.length === 0 ? (
        <Empty title={provenance ? "Nothing needs you" : "Email not connected"} href="/connections" cta="Connections">
          Optional. Metadata only: bodies are never read.
        </Empty>
      ) : (
        <ul className="divide-y divide-line/60">
          {shown.map((m) => (
            <li key={m.id} className="px-4 py-2">
              <a href={m.webUrl} target="_blank" rel="noopener noreferrer" className="block truncate text-sm font-medium hover:underline">{m.subject}</a>
              <span className="block truncate text-xs text-muted">{m.from}</span>
            </li>
          ))}
        </ul>
      )}
      <More href="/mail">Email overview</More>
    </CardFrame>
  );
}

function FormLabCard({ c, size }: { c: CardContext; size: "sm" | "md" | "lg" }) {
  const snap = useFormLabSnapshot();
  const age = snap ? daysBetween(nzDate(snap.importedAt), c.today) : 0;
  return (
    <CardFrame id="formlab" size={size} action={snap ? <Badge tone={age > 14 ? "warn" : "neutral"}>Imported {age === 0 ? "today" : `${age} d ago`}</Badge> : undefined}>
      {!snap ? (
        <Empty title="No FormLab snapshot" href="/settings" cta="Import a backup">
          Import a FormLab backup in Settings to see recent training and logging here.
        </Empty>
      ) : (
        <dl className="grid grid-cols-2 gap-3 px-4 text-sm">
          <div><dt className="text-xs text-muted">Last workout</dt><dd>{snap.lastWorkoutDate ? formatDay(snap.lastWorkoutDate) : "None"}</dd></div>
          <div><dt className="text-xs text-muted">Workouts (7 / 28 days)</dt><dd>{snap.workoutsLast7Days} / {snap.workoutsLast28Days}</dd></div>
          <div><dt className="text-xs text-muted">Food logged (last 7 days)</dt><dd>{snap.foodLogDaysLast7} of 7 days</dd></div>
          <div><dt className="text-xs text-muted">Weight</dt><dd>{snap.latestWeightKg !== null ? `${snap.latestWeightKg.toFixed(1)} kg` : "—"}{snap.weightChange28DaysKg !== null ? ` (${snap.weightChange28DaysKg > 0 ? "+" : ""}${snap.weightChange28DaysKg} kg / 28 d)` : ""}</dd></div>
        </dl>
      )}
      <p className="px-4 pt-2 text-[11px] text-muted">A snapshot as of the backup, not live. Re-import to refresh.</p>
    </CardFrame>
  );
}

export function DashboardCardView({ id, size, ctx }: { id: DashboardCardId; size: "sm" | "md" | "lg"; ctx: CardContext }) {
  switch (id) {
    case "priorities": return <PrioritiesCard c={ctx} size={size} />;
    case "calendar": return <CalendarCard c={ctx} size={size} />;
    case "deadlines": return <DeadlinesCard c={ctx} size={size} />;
    case "tasks": return <TasksCard c={ctx} size={size} />;
    case "projects": return <ProjectsCard c={ctx} size={size} />;
    case "attention": return <AttentionCard c={ctx} size={size} />;
    case "decisions": return <DecisionsCard c={ctx} size={size} />;
    case "trips": return <TripsCard c={ctx} size={size} />;
    case "goals": return <GoalsCard c={ctx} size={size} />;
    case "apps": return <AppsCard c={ctx} size={size} />;
    case "summary": return <SummaryCard c={ctx} size={size} />;
    case "github": return <GithubCard c={ctx} size={size} />;
    case "mail": return <MailCard c={ctx} size={size} />;
    case "formlab": return <FormLabCard c={ctx} size={size} />;
  }
}

export { rankTasks };
