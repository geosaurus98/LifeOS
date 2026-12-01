"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useMemo, useState } from "react";
import { IntegrationBanner } from "@/components/IntegrationPanel";
import { Badge, Button, Card, CardHeader, EmptyState, PageHeader, Segmented } from "@/components/ui";
import type { CalendarEvent } from "@/domain/schemas";
import { detectConflicts, eventsOnDate, freeBlocks, nextEvent } from "@/engine/calendar";
import { useWorkspace } from "@/hooks/useData";
import { useIntegration } from "@/hooks/useIntegration";
import { safeHref } from "@/lib/links";
import { addDays, addMonths, countdown, formatDay, formatLongDay, formatMinutes, formatMonth, monthGrid, nzDate, nzTime, startOfMonth, weekDates } from "@/lib/time";

type View = "day" | "week" | "month";

function EventLine({ e, clash, now }: { e: CalendarEvent; clash: boolean; now: Date }) {
  const href = e.htmlLink && safeHref(e.htmlLink);
  return (
    <li className="flex items-start gap-3 px-4 py-2">
      <span className="w-24 shrink-0 text-xs text-muted">{e.allDay ? "All day" : `${nzTime(e.start)}–${nzTime(e.end)}`}</span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm">{href ? <a href={href} target="_blank" rel="noopener noreferrer" className="hover:underline">{e.title} ↗</a> : e.title}</span>
        <span className="block truncate text-xs text-muted">{e.calendarName}{e.location ? ` · ${e.location}` : ""}{e.sourceTimeZone && e.sourceTimeZone !== "Pacific/Auckland" ? ` · ${e.sourceTimeZone}` : ""}</span>
      </span>
      {clash ? <Badge tone="danger">Clash</Badge> : null}
      {!e.allDay && new Date(e.start) > now ? <Badge>{countdown(e.start, now)}</Badge> : null}
    </li>
  );
}

export default function CalendarPage() {
  const ws = useWorkspace();
  const cal = useIntegration("calendar");
  const [view, setView] = useState<View>("day");
  const [date, setDate] = useState(ws.today);
  const events = cal.items;
  const conflicts = useMemo(() => detectConflicts(events), [events]);
  const clashing = new Set(conflicts.flatMap((c) => [c.a.id, c.b.id]));
  const step = view === "day" ? 1 : view === "week" ? 7 : 0;
  const move = (dir: 1 | -1) => setDate(view === "month" ? addMonths(date, dir) : addDays(date, dir * step));
  const heading = view === "day" ? formatLongDay(date) : view === "week" ? `${formatDay(weekDates(date)[0]!)} – ${formatDay(weekDates(date)[6]!)}` : formatMonth(date);
  const upcoming = nextEvent(events, ws.now);

  return (
    <>
      <PageHeader title="Calendar" subtitle="Read-only · Pacific/Auckland · 24-hour time" actions={
        <Segmented label="Calendar view" value={view} onChange={setView} options={[{ value: "day", label: "Day" }, { value: "week", label: "Week" }, { value: "month", label: "Month" }]} />
      } />
      <IntegrationBanner id="calendar" provenance={cal.provenance} result={cal.lastResult} loading={cal.loading} onRefresh={cal.refresh} onDemo={cal.loadDemo} />
      {upcoming ? <p className="mb-3 text-sm">Next: <strong>{upcoming.title}</strong> <span className="text-muted">{countdown(upcoming.start, ws.now)} · {formatDay(nzDate(upcoming.start))}</span></p> : null}
      <div className="mb-3 flex items-center gap-2">
        <Button size="sm" aria-label="Previous" onClick={() => move(-1)}><ChevronLeft className="size-4" /></Button>
        <span className="min-w-52 text-center text-sm font-medium">{heading}</span>
        <Button size="sm" aria-label="Next" onClick={() => move(1)}><ChevronRight className="size-4" /></Button>
        <Button size="sm" variant="ghost" onClick={() => setDate(ws.today)}>Today</Button>
      </div>

      {!cal.provenance ? <Card><EmptyState title="No calendar data">Connect Google Calendar in Connections, or load labelled demonstration data from the banner above.</EmptyState></Card> : view === "day" ? (
        <DayView date={date} events={events} clashing={clashing} ws={ws} />
      ) : view === "week" ? (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          {weekDates(date).map((d) => {
            const list = eventsOnDate(events, d);
            return <Card key={d} className={d === ws.today ? "border-accent" : ""}><CardHeader title={formatDay(d)} />{list.length ? <ul className="divide-y divide-line/60 pb-2">{list.map((e) => <EventLine key={e.id} e={e} clash={clashing.has(e.id)} now={ws.now} />)}</ul> : <p className="px-4 pb-3 text-xs text-muted">Nothing</p>}</Card>;
          })}
        </div>
      ) : (
        <Card className="p-2">
          <div className="grid grid-cols-7 text-center text-[11px] font-medium text-muted">{["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => <div key={d}>{d}</div>)}</div>
          <div className="mt-1 grid grid-cols-7 gap-1">
            {monthGrid(startOfMonth(date)).flat().map((d) => {
              const list = eventsOnDate(events, d);
              return <button key={d} onClick={() => { setDate(d); setView("day"); }} aria-label={`${formatDay(d)}, ${list.length} events`} className={`flex min-h-16 flex-col items-start rounded-lg border p-1.5 text-left text-xs ${d === ws.today ? "border-accent" : "border-line"} ${d.slice(0, 7) === date.slice(0, 7) ? "" : "opacity-40"}`}><span>{Number(d.slice(8))}</span>{list.slice(0, 2).map((e) => <span key={e.id} className="w-full truncate text-[10px] text-muted">{e.title}</span>)}{list.length > 2 ? <span className="text-[10px] text-muted">+{list.length - 2}</span> : null}</button>;
            })}
          </div>
        </Card>
      )}
      {conflicts.length > 0 && cal.provenance ? (
        <Card className="mt-4"><CardHeader title="Conflicts" /><ul className="space-y-1 px-4 pb-3 text-sm">{conflicts.slice(0, 8).map((c) => <li key={c.a.id + c.b.id}>{formatDay(c.a.start.slice(0, 10))} {nzTime(c.b.start)}: <strong>{c.a.title}</strong> overlaps <strong>{c.b.title}</strong> by {c.overlapMin} min</li>)}</ul></Card>
      ) : null}
    </>
  );
}

function DayView({ date, events, clashing, ws }: { date: string; events: CalendarEvent[]; clashing: Set<string>; ws: ReturnType<typeof useWorkspace> }) {
  const list = eventsOnDate(events, date);
  const free = freeBlocks(events, date, { dayStart: ws.settings.workdayStart, dayEnd: ws.settings.workdayEnd, minMinutes: 30 });
  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <Card className="lg:col-span-2"><CardHeader title="Events" />{list.length ? <ul className="divide-y divide-line/60 pb-2">{list.map((e) => <EventLine key={e.id} e={e} clash={clashing.has(e.id)} now={ws.now} />)}</ul> : <EmptyState title="Nothing scheduled" />}</Card>
      <Card className="h-fit"><CardHeader title="Available time" hint={`${ws.settings.workdayStart}–${ws.settings.workdayEnd}`} />{free.length ? <ul className="space-y-1 px-4 pb-3 text-sm">{free.map((b) => <li key={b.start} className="flex justify-between"><span>{nzTime(b.start)}–{nzTime(b.end)}</span><span className="text-muted">{formatMinutes(b.minutes)}</span></li>)}</ul> : <p className="px-4 pb-3 text-sm text-muted">No free blocks of 30+ minutes.</p>}</Card>
    </div>
  );
}
