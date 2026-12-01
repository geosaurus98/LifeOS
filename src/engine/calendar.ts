import type { CalendarEvent } from "@/domain/schemas";
import { addDays, nzDate, nzToInstant, toMinutes } from "@/lib/time";

/** Events that overlap the given NZ calendar date. */
export function eventsOnDate(events: readonly CalendarEvent[], date: string): CalendarEvent[] {
  const dayStart = nzToInstant(date).getTime();
  const dayEnd = nzToInstant(addDays(date, 1)).getTime();
  return events
    .filter((e) => new Date(e.start).getTime() < dayEnd && new Date(e.end).getTime() > dayStart)
    .sort((a, b) => Number(b.allDay) - Number(a.allDay) || a.start.localeCompare(b.start));
}

export interface Conflict {
  a: CalendarEvent;
  b: CalendarEvent;
  overlapMin: number;
}

/** Overlapping timed events. All-day events never conflict. */
export function detectConflicts(events: readonly CalendarEvent[]): Conflict[] {
  const timed = events.filter((e) => !e.allDay).sort((x, y) => x.start.localeCompare(y.start));
  const out: Conflict[] = [];
  for (let i = 0; i < timed.length; i++) {
    for (let j = i + 1; j < timed.length; j++) {
      const a = timed[i]!;
      const b = timed[j]!;
      if (new Date(b.start).getTime() >= new Date(a.end).getTime()) break;
      const overlap = Math.min(new Date(a.end).getTime(), new Date(b.end).getTime()) - new Date(b.start).getTime();
      if (overlap > 0) out.push({ a, b, overlapMin: Math.round(overlap / 60_000) });
    }
  }
  return out;
}

export interface FreeBlock {
  start: string;
  end: string;
  minutes: number;
}

/** Free gaps inside the working day, at least `minMinutes` long. */
export function freeBlocks(
  events: readonly CalendarEvent[],
  date: string,
  opts: { dayStart: string; dayEnd: string; minMinutes?: number },
): FreeBlock[] {
  const min = opts.minMinutes ?? 30;
  const windowStart = nzToInstant(date, opts.dayStart).getTime();
  const windowEnd = nzToInstant(date, opts.dayEnd).getTime();
  if (toMinutes(opts.dayEnd) <= toMinutes(opts.dayStart)) return [];

  const busy = eventsOnDate(events, date)
    .filter((e) => !e.allDay)
    .map((e) => [Math.max(windowStart, new Date(e.start).getTime()), Math.min(windowEnd, new Date(e.end).getTime())] as const)
    .filter(([s, e]) => e > s)
    .sort((a, b) => a[0] - b[0]);

  const merged: [number, number][] = [];
  for (const [s, e] of busy) {
    const last = merged[merged.length - 1];
    if (last && s <= last[1]) last[1] = Math.max(last[1], e);
    else merged.push([s, e]);
  }

  const blocks: FreeBlock[] = [];
  let cursor = windowStart;
  const push = (s: number, e: number) => {
    const minutes = Math.round((e - s) / 60_000);
    if (minutes >= min) blocks.push({ start: new Date(s).toISOString(), end: new Date(e).toISOString(), minutes });
  };
  for (const [s, e] of merged) {
    if (s > cursor) push(cursor, s);
    cursor = Math.max(cursor, e);
  }
  if (cursor < windowEnd) push(cursor, windowEnd);
  return blocks;
}

export function nextEvent(events: readonly CalendarEvent[], now: Date): CalendarEvent | null {
  const t = now.getTime();
  return (
    events
      .filter((e) => !e.allDay && new Date(e.end).getTime() > t)
      .sort((a, b) => a.start.localeCompare(b.start))[0] ?? null
  );
}

export function upcomingEvents(events: readonly CalendarEvent[], now: Date, days: number): CalendarEvent[] {
  const end = nzToInstant(addDays(nzDate(now), days)).getTime();
  return events
    .filter((e) => new Date(e.end).getTime() > now.getTime() && new Date(e.start).getTime() < end)
    .sort((a, b) => a.start.localeCompare(b.start));
}
