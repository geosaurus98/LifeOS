"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useMemo, useState } from "react";
import { TaskRow } from "@/components/TaskRow";
import { Badge, Button, Card, CardHeader, EmptyState, OriginBadge, PageHeader, ProgressBar } from "@/components/ui";
import { carryForward } from "@/engine/prioritise";
import { computeWeeklyReview } from "@/engine/review";
import { getDb } from "@/db/database";
import { useWorkspace } from "@/hooks/useData";
import { useCached } from "@/hooks/useIntegration";
import { addDays, describeDue, formatDay, nzTime } from "@/lib/time";

export default function ReviewPage() {
  const ws = useWorkspace();
  const { items: events } = useCached("calendar");
  const [anchor, setAnchor] = useState(ws.today);
  const review = useMemo(
    () => computeWeeklyReview({ today: anchor, tasks: ws.tasks, projects: ws.projects, goals: ws.goals, decisions: ws.decisions, events, inactivityDays: ws.settings.inactivityDays, dailyCapacityMin: ws.settings.dailyCapacityMin }),
    [anchor, ws.tasks, ws.projects, ws.goals, ws.decisions, events, ws.settings.inactivityDays, ws.settings.dailyCapacityMin],
  );
  const projectMap = new Map(ws.projects.map((p) => [p.id, p]));
  const isCurrent = review.weekStart <= ws.today && ws.today <= review.weekEnd;

  return (
    <>
      <PageHeader title="Weekly review" subtitle="A deterministic summary: every line is computed from your data, nothing is guessed." actions={<>
        <Button size="sm" aria-label="Previous week" onClick={() => setAnchor(addDays(anchor, -7))}><ChevronLeft className="size-4" /></Button>
        <span className="text-sm font-medium">{formatDay(review.weekStart)} – {formatDay(review.weekEnd)}</span>
        <Button size="sm" aria-label="Next week" onClick={() => setAnchor(addDays(anchor, 7))}><ChevronRight className="size-4" /></Button>
        {!isCurrent ? <Button size="sm" variant="ghost" onClick={() => setAnchor(ws.today)}>This week</Button> : null}
      </>} />

      <Card className="mb-4 p-4">
        <h2 className="mb-2 text-xs font-semibold tracking-wide text-muted uppercase">Headline</h2>
        <ul className="space-y-1 text-sm">{review.headline.map((l) => <li key={l}>{l}</li>)}</ul>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title="Completed" action={<Badge tone="ok">{review.completed.length}</Badge>} />
          {review.completed.length === 0 ? <EmptyState title="Nothing completed yet this week" /> : <div className="divide-y divide-line/60 pb-2">{review.completed.map((t) => <TaskRow key={t.id} task={t} today={ws.today} project={t.projectId ? projectMap.get(t.projectId) : undefined} compact />)}</div>}
        </Card>

        <Card>
          <CardHeader title="Overdue actions" action={<Badge tone={review.overdue.length ? "danger" : "neutral"}>{review.overdue.length}</Badge>} />
          {review.overdue.length === 0 ? <EmptyState title="Nothing overdue" /> : <div className="divide-y divide-line/60 pb-2">{review.overdue.slice(0, 10).map((t) => <TaskRow key={t.id} task={t} today={ws.today} project={t.projectId ? projectMap.get(t.projectId) : undefined} compact />)}</div>}
        </Card>

        <Card>
          <CardHeader title="Project progress" />
          {review.projectActivity.length === 0 ? <EmptyState title="No active projects" /> : <ul className="space-y-3 px-4 pb-4">{review.projectActivity.map((a) => <li key={a.project.id}><div className="flex items-center justify-between gap-2"><span className="truncate text-sm font-medium">{a.project.name}</span><span className="flex items-center gap-1"><OriginBadge origin={a.project.origin} /><Badge>{a.completedTasks} done</Badge><span className="text-xs text-muted">{a.progress}%</span></span></div><ProgressBar value={a.progress} label={`${a.project.name} progress`} /></li>)}</ul>}
        </Card>

        <Card>
          <CardHeader title="Stalled projects" action={<Badge tone={review.stalled.length ? "warn" : "neutral"}>{review.stalled.length}</Badge>} hint={`No activity for ${ws.settings.inactivityDays}+ days`} />
          {review.stalled.length === 0 ? <EmptyState title="Nothing has stalled" /> : <ul className="divide-y divide-line/60 pb-2">{review.stalled.map((h) => <li key={h.project.id} className="flex items-center justify-between gap-2 px-4 py-2 text-sm"><a className="truncate hover:underline" href={`/projects#${h.project.id}`}>{h.project.name}</a><Badge tone="warn">{h.inactiveDays} days</Badge></li>)}</ul>}
        </Card>

        <Card>
          <CardHeader title="Goals" />
          {review.goals.length === 0 ? <EmptyState title="No active goals" /> : <ul className="space-y-3 px-4 pb-4">{review.goals.map(({ goal, progress, pace }) => <li key={goal.id}><div className="flex items-center justify-between gap-2"><span className="truncate text-sm font-medium">{goal.title}</span><Badge tone={pace === "behind" || pace === "overdue" ? "warn" : pace === "on-track" ? "ok" : "neutral"}>{pace === "no-date" ? `${progress}%` : pace.replace("-", " ")}</Badge></div><ProgressBar value={progress} label={`${goal.title} progress`} /></li>)}</ul>}
        </Card>

        <Card>
          <CardHeader title="Decisions to make" action={<Badge>{review.decisions.length}</Badge>} />
          {review.decisions.length === 0 ? <EmptyState title="No open decisions" /> : <ul className="divide-y divide-line/60 pb-2">{review.decisions.map((d) => <li key={d.id} className="flex items-center justify-between gap-2 px-4 py-2 text-sm"><span className="truncate">{d.title}</span>{d.dueBy ? <Badge tone={d.dueBy < ws.today ? "danger" : "neutral"}>{describeDue(d.dueBy, ws.today)}</Badge> : null}</li>)}</ul>}
        </Card>

        <Card>
          <CardHeader title="Next week: commitments" hint="Deadlines and events" />
          {review.upcomingDeadlines.length + review.upcomingEvents.length === 0 ? <EmptyState title="Nothing fixed yet" /> : (
            <ul className="divide-y divide-line/60 pb-2">
              {review.upcomingDeadlines.map((t) => <li key={t.id} className="flex items-center justify-between gap-2 px-4 py-2 text-sm"><span className="truncate">{t.title}</span><Badge>{formatDay(t.due!)}</Badge></li>)}
              {review.upcomingEvents.map((e) => <li key={e.id} className="flex items-center justify-between gap-2 px-4 py-2 text-sm"><span className="truncate">{e.title}</span><Badge>{formatDay(e.start.slice(0, 10))} {e.allDay ? "" : nzTime(e.start)}</Badge></li>)}
            </ul>
          )}
        </Card>

        <Card>
          <CardHeader title="Suggested priorities for next week" action={isCurrent ? <Button size="sm" onClick={() => getDb().tasks.bulkPut(carryForward(ws.tasks, ws.today, new Date().toISOString()))}>Carry forward unfinished</Button> : undefined} />
          {review.suggestedNextWeek.length === 0 ? <EmptyState title="No suggestions" /> : <div className="divide-y divide-line/60 pb-2">{review.suggestedNextWeek.map((s) => <TaskRow key={s.task.id} task={s.task} today={ws.today} reasons={s.reasons} project={s.task.projectId ? projectMap.get(s.task.projectId) : undefined} compact />)}</div>}
        </Card>
      </div>
    </>
  );
}
