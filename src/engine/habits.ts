/**
 * Resolutions (habit) logic. Pure: `today` is always passed in.
 *
 * A habit has a target of N logs per period, where a period is a Monday-start
 * week or a calendar month in Pacific/Auckland. Each period ends up as one of:
 *
 *  - `hit`     the target was reached
 *  - `open`    still in progress (the current period) and not yet hit
 *  - `skipped` not hit, but the habit was paused on at least one day of it
 *  - `missed`  not hit and not paused
 *  - `before`  ended before the habit's start date, so it is ignored
 *
 * Streak = consecutive hit periods ending at the latest one. Skipped periods
 * neither add to nor break it; an unfinished current period never breaks it.
 * The target currently set is applied to all history (changing it is not
 * recorded), which keeps "28 of 40 weeks" simple and explainable.
 */
import type { Habit, HabitLog, HabitPeriod, PauseRange } from "@/domain/schemas";
import { addDays, addMonths, endOfMonth, startOfMonth, startOfWeek } from "@/lib/time";

export type PeriodState = "hit" | "open" | "skipped" | "missed" | "before";

export interface PeriodRange {
  start: string;
  end: string;
}

export function periodRange(period: HabitPeriod, date: string): PeriodRange {
  return period === "week" ? { start: startOfWeek(date), end: addDays(startOfWeek(date), 6) } : { start: startOfMonth(date), end: endOfMonth(date) };
}

export function previousPeriodStart(period: HabitPeriod, start: string): string {
  return period === "week" ? addDays(start, -7) : addMonths(start, -1);
}

export function nextPeriodStart(period: HabitPeriod, start: string): string {
  return period === "week" ? addDays(start, 7) : addMonths(start, 1);
}

/** The ISO week-year: a week belongs to the year that contains its Thursday. */
export function weekYear(date: string): number {
  return Number(addDays(startOfWeek(date), 3).slice(0, 4));
}

/** Whether the habit is paused on a given day. An open-ended pause covers every later day. */
export function isPausedOn(pauses: readonly PauseRange[], date: string): boolean {
  return pauses.some((p) => date >= p.from && (p.to === null || date <= p.to));
}

function pausedDuringRange(pauses: readonly PauseRange[], range: PeriodRange): boolean {
  return pauses.some((p) => p.from <= range.end && (p.to === null || p.to >= range.start));
}

export function countInRange(logs: readonly HabitLog[], range: PeriodRange): number {
  let n = 0;
  for (const l of logs) if (l.date >= range.start && l.date <= range.end) n++;
  return n;
}

export function periodState(habit: Habit, logs: readonly HabitLog[], range: PeriodRange, today: string): PeriodState {
  if (range.end < habit.startDate) return "before";
  if (countInRange(logs, range) >= habit.target) return "hit";
  if (range.end >= today) return "open";
  return pausedDuringRange(habit.pauses, range) ? "skipped" : "missed";
}

/** Consecutive hit periods, counting back from the current one. */
export function currentStreak(habit: Habit, logs: readonly HabitLog[], today: string): number {
  let range = periodRange(habit.period, today);
  let streak = 0;
  // Bounded so that a corrupted start date can never loop for long.
  for (let i = 0; i < 600; i++) {
    const state = periodState(habit, logs, range, today);
    if (state === "hit") streak++;
    else if (state === "missed" || state === "before") break;
    // `open` (current, unfinished) and `skipped` pass through without changing the streak.
    const prev = previousPeriodStart(habit.period, range.start);
    range = periodRange(habit.period, prev);
  }
  return streak;
}

export interface YearTally {
  year: number;
  /** Periods in which the target was reached. */
  hit: number;
  /** Periods that count: hit, or finished without being hit and not paused. */
  total: number;
  /** Periods that were not hit but paused, so excluded from `total`. */
  skipped: number;
}

/** The periods that belong to a calendar (or, for weeks, ISO) year. */
function periodsInYear(period: HabitPeriod, year: number): PeriodRange[] {
  const out: PeriodRange[] = [];
  if (period === "month") {
    for (let m = 1; m <= 12; m++) out.push(periodRange("month", `${String(year).padStart(4, "0")}-${String(m).padStart(2, "0")}-01`));
    return out;
  }
  let start = startOfWeek(`${String(year).padStart(4, "0")}-01-04`); // week 1 always contains 4 January
  while (weekYear(start) === year) {
    out.push(periodRange("week", start));
    start = addDays(start, 7);
  }
  return out;
}

export function yearTally(habit: Habit, logs: readonly HabitLog[], today: string): YearTally {
  const year = habit.period === "week" ? weekYear(today) : Number(today.slice(0, 4));
  let hit = 0;
  let total = 0;
  let skipped = 0;
  for (const range of periodsInYear(habit.period, year)) {
    if (range.start > today) break;
    switch (periodState(habit, logs, range, today)) {
      case "hit":
        hit++;
        total++;
        break;
      case "missed":
        total++;
        break;
      case "skipped":
        skipped++;
        break;
      default:
        break; // open or before the start date: not counted yet
    }
  }
  return { year, hit, total, skipped };
}

export interface HabitSummary {
  habit: Habit;
  range: PeriodRange;
  count: number;
  target: number;
  /** Logs still needed this period (0 once met). */
  remaining: number;
  met: boolean;
  paused: boolean;
  streak: number;
  year: YearTally;
  lastLoggedOn: string | null;
  /** Days left in the period including today. */
  daysLeft: number;
  /** True when the target can no longer be reached by logging once a day. */
  atRisk: boolean;
}

export function summariseHabit(habit: Habit, allLogs: readonly HabitLog[], today: string): HabitSummary {
  const logs = allLogs.filter((l) => l.habitId === habit.id);
  const range = periodRange(habit.period, today);
  const count = countInRange(logs, range);
  const remaining = Math.max(0, habit.target - count);
  const paused = isPausedOn(habit.pauses, today);
  const daysLeft = Math.round((Date.parse(`${range.end}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000) + 1;
  const last = logs.reduce<string | null>((m, l) => (m === null || l.date > m ? l.date : m), null);
  return {
    habit,
    range,
    count,
    target: habit.target,
    remaining,
    met: remaining === 0,
    paused,
    streak: currentStreak(habit, logs, today),
    year: yearTally(habit, logs, today),
    lastLoggedOn: last,
    daysLeft,
    atRisk: !paused && remaining > daysLeft,
  };
}

/** e.g. "28 of 40 weeks at 3×" */
export function yearLine(s: HabitSummary): string {
  const noun = s.habit.period === "week" ? "week" : "month";
  const unit = s.year.total === 1 ? noun : `${noun}s`;
  const base = `${s.year.hit} of ${s.year.total} ${unit} at ${s.habit.target}×`;
  return s.year.skipped > 0 ? `${base} (${s.year.skipped} paused)` : base;
}

/** The earliest date a log may be backdated to: the start of the period the habit began in. */
export function earliestLogDate(habit: Habit): string {
  return periodRange(habit.period, habit.startDate).start;
}

/** Start a pause today, unless one is already running. */
export function startPause(pauses: readonly PauseRange[], today: string): PauseRange[] {
  return isPausedOn(pauses, today) ? [...pauses] : [...pauses, { from: today, to: null }];
}

/** End any pause that covers today, from today onwards. A pause that began today is removed. */
export function endPause(pauses: readonly PauseRange[], today: string): PauseRange[] {
  const yesterday = addDays(today, -1);
  const out: PauseRange[] = [];
  for (const p of pauses) {
    const coversToday = today >= p.from && (p.to === null || today <= p.to);
    if (!coversToday) {
      out.push(p);
    } else if (p.from <= yesterday) {
      out.push({ from: p.from, to: yesterday });
    }
    // else: started today, drop it entirely
  }
  return out;
}

/** Active habits first by title; archived ones are handled by the caller. */
export function sortHabits<T extends { title: string }>(habits: readonly T[]): T[] {
  return [...habits].sort((a, b) => a.title.localeCompare(b.title));
}
