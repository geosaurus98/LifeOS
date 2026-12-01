import type { Energy, Project, Task } from "@/domain/schemas";
import { daysBetween } from "@/lib/time";

export const DEFAULT_ESTIMATE_MIN = 30;

export function isOpen(task: Task): boolean {
  return task.status !== "done" && task.status !== "cancelled";
}

/** A task is blocked while any task it depends on is still open. Unknown ids do not block. */
export function isBlocked(task: Task, byId: ReadonlyMap<string, Task>): boolean {
  return task.dependsOn.some((id) => {
    const dep = byId.get(id);
    return dep !== undefined && isOpen(dep);
  });
}

export interface ScoredTask {
  task: Task;
  score: number;
  reasons: string[];
}

export interface ScoreOptions {
  today: string;
  projects?: ReadonlyMap<string, Project>;
  /** The user's current energy, if known; mismatching tasks are nudged down. */
  energy?: Energy;
}

const ENERGY_RANK: Record<Energy, number> = { low: 0, medium: 1, high: 2 };

/**
 * Deterministic task score combining urgency, importance, project weight,
 * momentum and energy fit. Higher means "do sooner". Reasons are human readable
 * so the UI can explain every suggestion.
 */
export function scoreTask(task: Task, opts: ScoreOptions): ScoredTask {
  const reasons: string[] = [];
  let score = 0;

  score += (task.importance - 1) * 12;
  if (task.importance >= 3) reasons.push(task.importance === 4 ? "Critical importance" : "High importance");

  if (task.due) {
    const n = daysBetween(opts.today, task.due);
    let urgency: number;
    if (n < 0) {
      urgency = 40 + Math.min(-n, 14) * 1.5;
      reasons.push(`Overdue by ${-n} day${-n === 1 ? "" : "s"}`);
    } else if (n === 0) {
      urgency = 38;
      reasons.push("Due today");
    } else if (n === 1) {
      urgency = 30;
      reasons.push("Due tomorrow");
    } else if (n <= 3) {
      urgency = 24;
      reasons.push(`Due in ${n} days`);
    } else if (n <= 7) {
      urgency = 16;
      reasons.push(`Due in ${n} days`);
    } else if (n <= 14) {
      urgency = 8;
    } else {
      urgency = 2;
    }
    score += urgency;
  }

  if (task.scheduled && task.scheduled <= opts.today) {
    score += 10;
    reasons.push("Scheduled for today");
  }
  if (task.status === "doing") {
    score += 5;
    reasons.push("Already in progress");
  }
  if (task.carriedCount > 0) {
    score += Math.min(task.carriedCount, 3) * 2;
    reasons.push(`Carried forward ${task.carriedCount}×`);
  }
  const project = task.projectId ? opts.projects?.get(task.projectId) : undefined;
  if (project) {
    score += (project.importance - 1) * 3;
    if (project.status === "blocked" || project.status === "paused") score -= 10;
  }
  if (task.estimateMin !== null && task.estimateMin <= 15) score += 2;

  if (opts.energy) {
    const gap = ENERGY_RANK[task.energy] - ENERGY_RANK[opts.energy];
    if (gap > 0) score -= gap * 6;
  }

  return { task, score, reasons };
}

export function rankTasks(tasks: readonly Task[], opts: ScoreOptions): ScoredTask[] {
  const byId = new Map(tasks.map((t) => [t.id, t]));
  return tasks
    .filter((t) => isOpen(t) && !isBlocked(t, byId))
    .map((t) => scoreTask(t, opts))
    .sort((a, b) => b.score - a.score || a.task.createdAt.localeCompare(b.task.createdAt));
}

export interface SuggestOptions extends ScoreOptions {
  availableMin: number;
  maxTasks?: number;
}

export interface Suggestion {
  picks: ScoredTask[];
  plannedMin: number;
  availableMin: number;
  /** Candidates that scored well but did not fit the available time. */
  deferred: ScoredTask[];
}

/**
 * Pick today's priorities: highest scoring unblocked tasks that fit in the
 * available time. The top task is always included even if it exceeds capacity.
 */
export function suggestDailyPriorities(tasks: readonly Task[], opts: SuggestOptions): Suggestion {
  const max = opts.maxTasks ?? 5;
  const ranked = rankTasks(tasks, opts).filter((s) => s.task.status !== "inbox" || s.task.due !== null || s.task.importance >= 3);
  const picks: ScoredTask[] = [];
  const deferred: ScoredTask[] = [];
  let planned = 0;
  for (const s of ranked) {
    const est = s.task.estimateMin ?? DEFAULT_ESTIMATE_MIN;
    if (picks.length >= max) {
      deferred.push(s);
      continue;
    }
    if (picks.length === 0 || planned + est <= opts.availableMin) {
      picks.push(s);
      planned += est;
    } else {
      deferred.push(s);
    }
  }
  return { picks, plannedMin: planned, availableMin: opts.availableMin, deferred: deferred.slice(0, 5) };
}

/** Open tasks that were scheduled or due before `today` and are not finished — candidates to carry forward. */
export function carryForwardCandidates(tasks: readonly Task[], today: string): Task[] {
  return tasks.filter((t) => isOpen(t) && t.scheduled !== null && t.scheduled < today);
}

/** Move unfinished scheduled tasks to a new date, counting how many times they were carried. */
export function carryForward(tasks: readonly Task[], today: string, now: string): Task[] {
  return carryForwardCandidates(tasks, today).map((t) => ({
    ...t,
    scheduled: today,
    carriedCount: t.carriedCount + 1,
    updatedAt: now,
  }));
}
