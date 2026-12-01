import type { Recurrence, Task } from "@/domain/schemas";
import { addDays, addMonths, weekday } from "@/lib/time";

/** Next occurrence strictly after `from` according to the rule. */
export function nextOccurrence(from: string, rule: Recurrence): string {
  switch (rule.freq) {
    case "daily":
      return addDays(from, rule.interval);
    case "monthly":
      return addMonths(from, rule.interval);
    case "weekly": {
      const days = rule.weekdays && rule.weekdays.length > 0 ? [...rule.weekdays].sort((a, b) => a - b) : [weekday(from)];
      const current = weekday(from);
      const laterThisWeek = days.find((d) => d > current);
      if (laterThisWeek !== undefined) return addDays(from, laterThisWeek - current);
      // Jump to the first listed weekday of the next (interval-th) week.
      const first = days[0] ?? current;
      return addDays(from, 7 * rule.interval - (current - first));
    }
  }
}

/**
 * Next occurrence that is not in the past: if the task has been left for a
 * while we do not create a backlog of missed repeats.
 */
export function nextOccurrenceOnOrAfter(base: string, rule: Recurrence, today: string): string {
  let next = nextOccurrence(base, rule);
  for (let i = 0; i < 1000 && next < today; i++) next = nextOccurrence(next, rule);
  return next;
}

export interface CompletionResult {
  completed: Task;
  /** A fresh task for the next occurrence, when the task recurs. */
  next: Task | null;
}

export function completeTask(task: Task, now: string, today: string, makeId: () => string): CompletionResult {
  const completed: Task = { ...task, status: "done", completedAt: now, updatedAt: now };
  if (!task.recurrence) return { completed, next: null };
  const base = task.due ?? task.scheduled ?? today;
  const due = nextOccurrenceOnOrAfter(base, task.recurrence, today);
  const next: Task = {
    ...task,
    id: makeId(),
    status: "todo",
    due,
    scheduled: null,
    completedAt: null,
    carriedCount: 0,
    externalKey: null,
    localOverrides: [],
    createdAt: now,
    updatedAt: now,
    lastSyncedAt: null,
  };
  return { completed, next };
}
