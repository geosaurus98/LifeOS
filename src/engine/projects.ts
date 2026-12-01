import type { Decision, Project, Task } from "@/domain/schemas";
import { daysBetween, nzDate } from "@/lib/time";
import { isBlocked, isOpen, scoreTask } from "./prioritise";

const clamp = (n: number) => Math.max(0, Math.min(100, n));

/** Weighted milestone completion, 0–100, or null when there are no milestones. */
export function milestoneProgress(milestones: readonly { done: boolean; weight: number }[]): number | null {
  if (milestones.length === 0) return null;
  const total = milestones.reduce((s, m) => s + m.weight, 0);
  const done = milestones.reduce((s, m) => s + (m.done ? m.weight : 0), 0);
  return clamp((done / total) * 100);
}

/** Share of linked, non-cancelled tasks that are complete, 0–100, or null when there are none. */
export function taskProgress(tasks: readonly Task[]): number | null {
  const counted = tasks.filter((t) => t.status !== "cancelled");
  if (counted.length === 0) return null;
  return clamp((counted.filter((t) => t.status === "done").length / counted.length) * 100);
}

/**
 * Project progress. Milestones are the primary signal (70 %) with linked tasks
 * as a secondary signal (30 %); whichever exists alone is used on its own.
 */
export function projectProgress(project: Project, tasks: readonly Task[]): number {
  if (project.status === "completed") return 100;
  const m = milestoneProgress(project.milestones);
  const t = taskProgress(tasks.filter((x) => x.projectId === project.id));
  if (m !== null && t !== null) return Math.round(m * 0.7 + t * 0.3);
  if (m !== null) return Math.round(m);
  if (t !== null) return Math.round(t);
  return 0;
}

export function daysInactive(project: Pick<Project, "lastActivityAt">, today: string): number {
  return Math.max(0, daysBetween(nzDate(project.lastActivityAt), today));
}

const LIVE_STATUSES: ReadonlySet<Project["status"]> = new Set(["active", "blocked"]);

export function isStalled(project: Project, today: string, thresholdDays: number): boolean {
  return LIVE_STATUSES.has(project.status) && daysInactive(project, today) >= thresholdDays;
}

export interface AttentionReason {
  code: "stalled" | "deadline-overdue" | "deadline-soon" | "blocked" | "no-next-action" | "overdue-tasks" | "decision-overdue";
  message: string;
  severity: 1 | 2 | 3;
}

export interface ProjectHealth {
  project: Project;
  progress: number;
  reasons: AttentionReason[];
  needsAttention: boolean;
  nextActions: Task[];
  openTasks: number;
  inactiveDays: number;
}

export function nextActions(project: Project, tasks: readonly Task[], today: string, limit = 3): Task[] {
  const byId = new Map(tasks.map((t) => [t.id, t]));
  return tasks
    .filter((t) => t.projectId === project.id && isOpen(t) && !isBlocked(t, byId))
    .map((t) => scoreTask(t, { today }))
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((s) => s.task);
}

export function assessProject(
  project: Project,
  tasks: readonly Task[],
  decisions: readonly Decision[],
  today: string,
  inactivityDays: number,
): ProjectHealth {
  const mine = tasks.filter((t) => t.projectId === project.id);
  const open = mine.filter(isOpen);
  const reasons: AttentionReason[] = [];
  const live = LIVE_STATUSES.has(project.status);
  const inactive = daysInactive(project, today);
  const progress = projectProgress(project, tasks);

  if (live && inactive >= inactivityDays) {
    reasons.push({ code: "stalled", message: `No activity for ${inactive} days`, severity: 2 });
  }
  if (project.deadline && project.status !== "completed" && project.status !== "archived") {
    const n = daysBetween(today, project.deadline);
    if (n < 0) reasons.push({ code: "deadline-overdue", message: `Deadline passed ${-n} days ago`, severity: 3 });
    else if (n <= 7 && progress < 80) reasons.push({ code: "deadline-soon", message: `Due in ${n} days at ${progress}% complete`, severity: 3 });
  }
  if (project.status === "blocked" || (live && project.blockers.length > 0)) {
    reasons.push({ code: "blocked", message: project.blockers[0] ?? "Marked as blocked", severity: 2 });
  }
  if (project.status === "active" && open.length === 0) {
    reasons.push({ code: "no-next-action", message: "No next action defined", severity: 1 });
  }
  const overdue = open.filter((t) => t.due !== null && t.due < today);
  if (overdue.length > 0) {
    reasons.push({ code: "overdue-tasks", message: `${overdue.length} overdue task${overdue.length === 1 ? "" : "s"}`, severity: 2 });
  }
  const lateDecisions = decisions.filter((d) => d.projectId === project.id && d.status === "open" && d.dueBy !== null && d.dueBy < today);
  if (lateDecisions.length > 0) {
    reasons.push({ code: "decision-overdue", message: `${lateDecisions.length} decision${lateDecisions.length === 1 ? "" : "s"} overdue`, severity: 2 });
  }

  reasons.sort((a, b) => b.severity - a.severity);
  return {
    project,
    progress,
    reasons,
    needsAttention: reasons.some((r) => r.severity >= 2) || reasons.length >= 2,
    nextActions: nextActions(project, tasks, today),
    openTasks: open.length,
    inactiveDays: inactive,
  };
}

export interface ProjectOverview {
  notStarted: ProjectHealth[];
  progressing: ProjectHealth[];
  needsAttention: ProjectHealth[];
  paused: ProjectHealth[];
  completed: ProjectHealth[];
  archived: ProjectHealth[];
}

/** Group projects into: not started, progressing, needing attention, paused, completed and archived. */
export function projectOverview(
  projects: readonly Project[],
  tasks: readonly Task[],
  decisions: readonly Decision[],
  today: string,
  inactivityDays: number,
): ProjectOverview {
  const out: ProjectOverview = { notStarted: [], progressing: [], needsAttention: [], paused: [], completed: [], archived: [] };
  for (const p of projects) {
    const h = assessProject(p, tasks, decisions, today, inactivityDays);
    if (p.status === "archived") out.archived.push(h);
    else if (p.status === "completed") out.completed.push(h);
    else if (p.status === "paused") out.paused.push(h);
    else if (p.status === "idea") out.notStarted.push(h);
    else if (h.needsAttention) out.needsAttention.push(h);
    else if (h.progress === 0 && !tasks.some((t) => t.projectId === p.id && t.status === "done")) out.notStarted.push(h);
    else out.progressing.push(h);
  }
  const bySeverity = (a: ProjectHealth, b: ProjectHealth) => (b.reasons[0]?.severity ?? 0) - (a.reasons[0]?.severity ?? 0) || b.inactiveDays - a.inactiveDays;
  out.needsAttention.sort(bySeverity);
  return out;
}
