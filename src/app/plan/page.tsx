"use client";

import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { useMemo, useState } from "react";
import { TaskRow } from "@/components/TaskRow";
import { useShell } from "@/components/ShellContext";
import { Badge, Button, Card, CardHeader, EmptyState, Field, Input, PageHeader, Segmented, Select } from "@/components/ui";
import { updateTask } from "@/db/repo";
import { CONTEXTS, type Task } from "@/domain/schemas";
import { isBlocked, isOpen, rankTasks, suggestDailyPriorities } from "@/engine/prioritise";
import { useWorkspace } from "@/hooks/useData";
import { useCached } from "@/hooks/useIntegration";
import { addDays, addMonths, formatDay, formatMinutes, formatMonth, monthGrid, startOfMonth, weekDates } from "@/lib/time";
import { eventsOnDate, freeBlocks } from "@/engine/calendar";
import { nzTime } from "@/lib/time";

type Tab = "today" | "week" | "month" | "inbox" | "all";

export default function PlanPage() {
  const ws = useWorkspace();
  const shell = useShell();
  const [tab, setTab] = useState<Tab>("today");
  const projectMap = useMemo(() => new Map(ws.projects.map((p) => [p.id, p])), [ws.projects]);
  const byId = useMemo(() => new Map(ws.tasks.map((t) => [t.id, t])), [ws.tasks]);
  const inboxCount = ws.tasks.filter((t) => t.status === "inbox").length;

  const row = (t: Task, extra?: { reasons?: string[] }) => (
    <TaskRow key={t.id} task={t} today={ws.today} project={t.projectId ? projectMap.get(t.projectId) : undefined} blocked={isBlocked(t, byId)} reasons={extra?.reasons} />
  );

  return (
    <>
      <PageHeader
        title="Plan"
        subtitle="Decide what matters, then do it."
        actions={
          <>
            <Segmented
              label="Planning view"
              value={tab}
              onChange={setTab}
              options={[
                { value: "today", label: "Today" },
                { value: "week", label: "Week" },
                { value: "month", label: "Month" },
                { value: "inbox", label: `Inbox${inboxCount ? ` (${inboxCount})` : ""}` },
                { value: "all", label: "All" },
              ]}
            />
            <Button variant="primary" onClick={() => shell.editTask(undefined, { status: "todo" })}>
              <Plus className="size-4" aria-hidden /> New task
            </Button>
          </>
        }
      />
      {tab === "today" ? <TodayView ws={ws} row={row} /> : null}
      {tab === "week" ? <WeekView ws={ws} row={row} /> : null}
      {tab === "month" ? <MonthView ws={ws} row={row} /> : null}
      {tab === "inbox" ? <InboxView ws={ws} row={row} /> : null}
      {tab === "all" ? <AllView ws={ws} row={row} /> : null}
    </>
  );
}

type WS = ReturnType<typeof useWorkspace>;
type RowFn = (t: Task, extra?: { reasons?: string[] }) => React.ReactNode;

function Section({ title, count, children, empty }: { title: string; count?: number; children: React.ReactNode; empty?: string }) {
  return (
    <Card>
      <CardHeader title={title} action={count !== undefined ? <Badge>{count}</Badge> : undefined} />
      <div className="divide-y divide-line/60 pb-2">{children}</div>
      {empty && count === 0 ? <EmptyState title={empty} /> : null}
    </Card>
  );
}

function TodayView({ ws, row }: { ws: WS; row: RowFn }) {
  const { items: events, provenance } = useCached("calendar");
  const projectMap = new Map(ws.projects.map((p) => [p.id, p]));
  const todayEvents = eventsOnDate(events, ws.today);
  const free = freeBlocks(events, ws.today, { dayStart: ws.settings.workdayStart, dayEnd: ws.settings.workdayEnd, minMinutes: 30 });
  const availableMin = Math.max(60, free.length ? free.reduce((s, b) => s + b.minutes, 0) : ws.settings.dailyCapacityMin);
  const suggestion = suggestDailyPriorities(ws.tasks, { today: ws.today, availableMin: Math.min(availableMin, ws.settings.dailyCapacityMin), projects: projectMap });
  const overdue = ws.tasks.filter((t) => isOpen(t) && t.due && t.due < ws.today);
  const dueToday = ws.tasks.filter((t) => isOpen(t) && (t.due === ws.today || t.scheduled === ws.today));
  const done = ws.tasks.filter((t) => t.status === "done" && t.completedAt && t.completedAt.slice(0, 10) >= addDays(ws.today, -1) && new Date(t.completedAt).toDateString() === new Date().toDateString());

  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <div className="space-y-4 lg:col-span-2">
        <Section title="Suggested priorities" count={suggestion.picks.length} empty="No suggestions yet. Add tasks with due dates or importance.">
          {suggestion.picks.map((p) => row(p.task, { reasons: p.reasons }))}
        </Section>
        <Section title="Due or scheduled today" count={dueToday.length} empty="Nothing due today.">
          {dueToday.map((t) => row(t))}
        </Section>
        {overdue.length > 0 ? (
          <Section title="Overdue" count={overdue.length}>
            {overdue.sort((a, b) => a.due!.localeCompare(b.due!)).map((t) => row(t))}
          </Section>
        ) : null}
        {done.length > 0 ? <Section title="Completed today" count={done.length}>{done.map((t) => row(t))}</Section> : null}
      </div>
      <Card className="h-fit">
        <CardHeader title="Your time today" hint={`Planned ${formatMinutes(suggestion.plannedMin)} · capacity ${formatMinutes(ws.settings.dailyCapacityMin)}`} />
        <div className="space-y-3 px-4 pb-4 text-sm">
          {!provenance ? (
            <p className="text-muted">Connect a calendar to see free time. Until then, capacity is {formatMinutes(ws.settings.dailyCapacityMin)}.</p>
          ) : (
            <>
              <div>
                <h3 className="mb-1 text-xs font-semibold text-muted">EVENTS</h3>
                {todayEvents.length === 0 ? <p className="text-muted">None</p> : todayEvents.map((e) => <p key={e.id} className="flex justify-between gap-2"><span className="truncate">{e.title}</span><span className="text-muted">{e.allDay ? "All day" : nzTime(e.start)}</span></p>)}
              </div>
              <div>
                <h3 className="mb-1 text-xs font-semibold text-muted">FREE BLOCKS</h3>
                {free.length === 0 ? <p className="text-muted">None of 30+ min</p> : free.map((b) => <p key={b.start} className="flex justify-between"><span>{nzTime(b.start)}–{nzTime(b.end)}</span><span className="text-muted">{formatMinutes(b.minutes)}</span></p>)}
              </div>
            </>
          )}
        </div>
      </Card>
    </div>
  );
}

function WeekView({ ws, row }: { ws: WS; row: RowFn }) {
  const shell = useShell();
  const [anchor, setAnchor] = useState(ws.today);
  const days = weekDates(anchor);
  const open = ws.tasks.filter(isOpen);
  const placed = (d: string) => open.filter((t) => (t.scheduled ?? t.due) === d);
  const unscheduled = rankTasks(open, { today: ws.today }).filter((s) => !s.task.scheduled && (!s.task.due || s.task.due > days[6]!)).slice(0, 8);
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <Button size="sm" aria-label="Previous week" onClick={() => setAnchor(addDays(anchor, -7))}><ChevronLeft className="size-4" /></Button>
        <span className="min-w-40 text-center text-sm font-medium">{formatDay(days[0]!)} – {formatDay(days[6]!)}</span>
        <Button size="sm" aria-label="Next week" onClick={() => setAnchor(addDays(anchor, 7))}><ChevronRight className="size-4" /></Button>
        <Button size="sm" variant="ghost" onClick={() => setAnchor(ws.today)}>This week</Button>
      </div>
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        {days.map((d) => {
          const list = placed(d);
          return (
            <Card key={d} className={d === ws.today ? "border-accent" : ""}>
              <CardHeader title={formatDay(d)} action={<button className="rounded p-1 text-muted hover:bg-surface2" aria-label={`Add task on ${formatDay(d)}`} onClick={() => shell.editTask(undefined, { status: "todo", scheduled: d })}><Plus className="size-4" /></button>} />
              <div className="divide-y divide-line/60 pb-2">{list.length ? list.map((t) => row(t)) : <p className="px-4 py-2 text-xs text-muted">Free</p>}</div>
            </Card>
          );
        })}
      </div>
      <Card>
        <CardHeader title="Unscheduled — assign to a day" hint="Highest-scoring open tasks without a day this week." />
        {unscheduled.length === 0 ? <EmptyState title="Everything has a day." /> : (
          <ul className="divide-y divide-line/60 pb-2">
            {unscheduled.map((s) => (
              <li key={s.task.id} className="flex items-center gap-2">
                <div className="min-w-0 flex-1">{row(s.task, { reasons: s.reasons })}</div>
                <Select aria-label={`Schedule “${s.task.title}”`} className="mr-4 w-28" value="" onChange={(e) => e.target.value && updateTask(s.task.id, { scheduled: e.target.value, status: s.task.status === "inbox" ? "todo" : s.task.status })}>
                  <option value="">Schedule…</option>
                  {days.map((d) => <option key={d} value={d}>{formatDay(d)}</option>)}
                </Select>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

function MonthView({ ws, row }: { ws: WS; row: RowFn }) {
  const [anchor, setAnchor] = useState(startOfMonth(ws.today));
  const [selected, setSelected] = useState(ws.today);
  const grid = monthGrid(anchor);
  const open = ws.tasks.filter(isOpen);
  const on = (d: string) => open.filter((t) => (t.scheduled ?? t.due) === d);
  const dayList = on(selected);
  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <Card className="lg:col-span-2">
        <div className="flex items-center justify-between px-4 pt-3">
          <h2 className="text-sm font-semibold">{formatMonth(anchor)}</h2>
          <div className="flex gap-1">
            <Button size="sm" aria-label="Previous month" onClick={() => setAnchor(addMonths(anchor, -1))}><ChevronLeft className="size-4" /></Button>
            <Button size="sm" variant="ghost" onClick={() => { setAnchor(startOfMonth(ws.today)); setSelected(ws.today); }}>Today</Button>
            <Button size="sm" aria-label="Next month" onClick={() => setAnchor(addMonths(anchor, 1))}><ChevronRight className="size-4" /></Button>
          </div>
        </div>
        <div className="grid grid-cols-7 px-2 pt-2 text-center text-[11px] font-medium text-muted">{["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => <div key={d}>{d}</div>)}</div>
        <div className="grid grid-cols-7 gap-1 p-2">
          {grid.flat().map((d) => {
            const n = on(d).length;
            const inMonth = d.slice(0, 7) === anchor.slice(0, 7);
            return (
              <button key={d} onClick={() => setSelected(d)} aria-label={`${formatDay(d)}, ${n} tasks`} aria-pressed={selected === d}
                className={`flex min-h-14 flex-col items-start rounded-lg border p-1.5 text-left text-xs ${selected === d ? "border-accent bg-accent-soft" : "border-line"} ${inMonth ? "" : "opacity-40"} ${d === ws.today ? "font-bold" : ""}`}>
                <span>{Number(d.slice(8))}</span>
                {n > 0 ? <Badge tone={n > 3 ? "warn" : "accent"} className="mt-auto">{n}</Badge> : null}
              </button>
            );
          })}
        </div>
      </Card>
      <Section title={formatDay(selected)} count={dayList.length} empty="Nothing planned.">
        {dayList.map((t) => row(t))}
      </Section>
    </div>
  );
}

function InboxView({ ws, row }: { ws: WS; row: RowFn }) {
  const inbox = ws.tasks.filter((t) => t.status === "inbox");
  return (
    <Card>
      <CardHeader title="Inbox" hint="Triage: give each item a day, make it a to-do, or delete it." />
      {inbox.length === 0 ? <EmptyState title="Inbox zero">New and synced items land here. Press Ctrl K and type to capture something.</EmptyState> : (
        <ul className="divide-y divide-line/60 pb-2">
          {inbox.map((t) => (
            <li key={t.id} className="flex flex-wrap items-center gap-2">
              <div className="min-w-0 flex-1 basis-60">{row(t)}</div>
              <span className="mr-4 flex gap-1.5 pb-2 pl-12 sm:p-0">
                <Button size="sm" onClick={() => updateTask(t.id, { status: "todo", scheduled: ws.today })}>Today</Button>
                <Button size="sm" onClick={() => updateTask(t.id, { status: "todo", scheduled: addDays(ws.today, 1) })}>Tomorrow</Button>
                <Button size="sm" onClick={() => updateTask(t.id, { status: "todo" })}>To do</Button>
              </span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function AllView({ ws, row }: { ws: WS; row: RowFn }) {
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<"open" | "done" | "all">("open");
  const [context, setContext] = useState("");
  const [project, setProject] = useState("");
  const ranked = useMemo(() => {
    const scored = new Map(rankTasks(ws.tasks, { today: ws.today }).map((s, i) => [s.task.id, i]));
    return ws.tasks
      .filter((t) => (status === "all" ? true : status === "done" ? t.status === "done" || t.status === "cancelled" : isOpen(t)))
      .filter((t) => !context || t.context === context)
      .filter((t) => !project || t.projectId === project)
      .filter((t) => !q || `${t.title} ${t.notes}`.toLowerCase().includes(q.toLowerCase()))
      .sort((a, b) => (scored.get(a.id) ?? 9999) - (scored.get(b.id) ?? 9999) || (a.due ?? "9999").localeCompare(b.due ?? "9999"));
  }, [ws.tasks, ws.today, q, status, context, project]);
  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-4">
        <Field label="Search"><Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter tasks" /></Field>
        <Field label="Show"><Select value={status} onChange={(e) => setStatus(e.target.value as typeof status)}><option value="open">Open</option><option value="done">Done / cancelled</option><option value="all">All</option></Select></Field>
        <Field label="Context"><Select value={context} onChange={(e) => setContext(e.target.value)}><option value="">Any</option>{CONTEXTS.map((c) => <option key={c} value={c}>{c}</option>)}</Select></Field>
        <Field label="Project"><Select value={project} onChange={(e) => setProject(e.target.value)}><option value="">Any</option>{ws.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></Field>
      </div>
      <Section title="Tasks" count={ranked.length} empty="No tasks match.">{ranked.map((t) => row(t))}</Section>
    </div>
  );
}
