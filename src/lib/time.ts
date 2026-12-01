/**
 * Date and time helpers pinned to Pacific/Auckland, Monday-start weeks and
 * 24-hour time. Calendar dates are plain `YYYY-MM-DD` strings so that they never
 * shift when the device is in another time zone (for example while travelling).
 */
export const NZ_TZ = "Pacific/Auckland";

const partsFormatter = new Intl.DateTimeFormat("en-NZ", {
  timeZone: NZ_TZ,
  hourCycle: "h23",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});

export interface NzParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

export function nzParts(input: Date | string | number): NzParts {
  const d = input instanceof Date ? input : new Date(input);
  const out: Record<string, number> = {};
  for (const p of partsFormatter.formatToParts(d)) {
    if (p.type !== "literal") out[p.type] = Number(p.value);
  }
  return {
    year: out.year ?? 0,
    month: out.month ?? 0,
    day: out.day ?? 0,
    hour: (out.hour ?? 0) % 24,
    minute: out.minute ?? 0,
    second: out.second ?? 0,
  };
}

const pad = (n: number, len = 2) => String(n).padStart(len, "0");

/** The NZ calendar date (`YYYY-MM-DD`) of an instant. */
export function nzDate(input: Date | string | number = new Date()): string {
  const p = nzParts(input);
  return `${pad(p.year, 4)}-${pad(p.month)}-${pad(p.day)}`;
}

/** The NZ wall-clock time (`HH:mm`, 24-hour) of an instant. */
export function nzTime(input: Date | string | number = new Date()): string {
  const p = nzParts(input);
  return `${pad(p.hour)}:${pad(p.minute)}`;
}

function parseDate(date: string): { y: number; m: number; d: number } {
  const [y, m, d] = date.split("-").map(Number);
  return { y: y ?? 1970, m: m ?? 1, d: d ?? 1 };
}

/** Offset of Pacific/Auckland from UTC, in ms, at the given instant. */
function offsetMs(utcMs: number): number {
  const p = nzParts(utcMs);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return asUtc - Math.floor(utcMs / 1000) * 1000;
}

/** Convert an NZ wall-clock date and time to the instant it denotes (DST-safe). */
export function nzToInstant(date: string, time = "00:00"): Date {
  const { y, m, d } = parseDate(date);
  const [hh, mm] = time.split(":").map(Number);
  const naive = Date.UTC(y, m - 1, d, hh ?? 0, mm ?? 0);
  let guess = naive - offsetMs(naive);
  guess = naive - offsetMs(guess);
  return new Date(guess);
}

export function addDays(date: string, days: number): string {
  const { y, m, d } = parseDate(date);
  const t = new Date(Date.UTC(y, m - 1, d + days));
  return `${pad(t.getUTCFullYear(), 4)}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

export function addMonths(date: string, months: number): string {
  const { y, m, d } = parseDate(date);
  const first = new Date(Date.UTC(y, m - 1 + months, 1));
  const lastDay = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  const day = Math.min(d, lastDay);
  return `${pad(first.getUTCFullYear(), 4)}-${pad(first.getUTCMonth() + 1)}-${pad(day)}`;
}

export function daysBetween(from: string, to: string): number {
  const a = parseDate(from);
  const b = parseDate(to);
  return Math.round((Date.UTC(b.y, b.m - 1, b.d) - Date.UTC(a.y, a.m - 1, a.d)) / 86_400_000);
}

/** ISO weekday: 1 = Monday … 7 = Sunday. */
export function weekday(date: string): number {
  const { y, m, d } = parseDate(date);
  const w = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return w === 0 ? 7 : w;
}

export function startOfWeek(date: string): string {
  return addDays(date, 1 - weekday(date));
}

export function endOfWeek(date: string): string {
  return addDays(startOfWeek(date), 6);
}

export function startOfMonth(date: string): string {
  const { y, m } = parseDate(date);
  return `${pad(y, 4)}-${pad(m)}-01`;
}

export function endOfMonth(date: string): string {
  return addDays(addMonths(startOfMonth(date), 1), -1);
}

export function isBetween(date: string, from: string, to: string): boolean {
  return date >= from && date <= to;
}

/** The six-week Monday-start grid covering a month, as an array of weeks. */
export function monthGrid(date: string): string[][] {
  const start = startOfWeek(startOfMonth(date));
  const weeks: string[][] = [];
  for (let w = 0; w < 6; w++) {
    const row: string[] = [];
    for (let d = 0; d < 7; d++) row.push(addDays(start, w * 7 + d));
    weeks.push(row);
  }
  return weeks;
}

export function weekDates(date: string): string[] {
  const s = startOfWeek(date);
  return Array.from({ length: 7 }, (_, i) => addDays(s, i));
}

/** Minutes since midnight for `HH:mm`. */
export function toMinutes(time: string): number {
  const [h, m] = time.split(":").map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
}

export function formatMinutes(total: number): string {
  const h = Math.floor(total / 60);
  const m = Math.round(total % 60);
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}

const dayFmt = new Intl.DateTimeFormat("en-NZ", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" });
const longDayFmt = new Intl.DateTimeFormat("en-NZ", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long", year: "numeric" });
const monthFmt = new Intl.DateTimeFormat("en-NZ", { timeZone: "UTC", month: "long", year: "numeric" });

function utcNoon(date: string): Date {
  const { y, m, d } = parseDate(date);
  return new Date(Date.UTC(y, m - 1, d, 12));
}

/** e.g. "Mon 1 Dec" */
export function formatDay(date: string): string {
  return dayFmt.format(utcNoon(date)).replace(/,/g, "");
}
export function formatLongDay(date: string): string {
  return longDayFmt.format(utcNoon(date));
}
export function formatMonth(date: string): string {
  return monthFmt.format(utcNoon(date));
}

/** Human description of how far a date is from today. */
export function describeDue(date: string, today: string): string {
  const n = daysBetween(today, date);
  if (n === 0) return "Today";
  if (n === 1) return "Tomorrow";
  if (n === -1) return "Yesterday";
  if (n < 0) return `${-n} days overdue`;
  if (n < 7) return `In ${n} days`;
  return formatDay(date);
}

/** Countdown label for an event start. */
export function countdown(startIso: string, now: Date = new Date()): string {
  const ms = new Date(startIso).getTime() - now.getTime();
  if (ms <= 0) return "Now";
  const min = Math.round(ms / 60_000);
  if (min < 60) return `in ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `in ${h} h ${min % 60} min`;
  const days = daysBetween(nzDate(now), nzDate(startIso));
  return days === 1 ? "tomorrow" : `in ${days} days`;
}

export function formatTimeRange(startIso: string, endIso: string): string {
  return `${nzTime(startIso)}–${nzTime(endIso)}`;
}

export function greeting(now: Date = new Date()): string {
  const h = nzParts(now).hour;
  if (h < 12) return "Good morning";
  if (h < 17) return "Good afternoon";
  return "Good evening";
}
