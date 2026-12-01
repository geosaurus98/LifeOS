import type { Goal, Project, Task } from "@/domain/schemas";
import { daysBetween, nzDate } from "@/lib/time";
import { milestoneProgress, projectProgress } from "./projects";

/** Goal progress: milestones and linked projects each contribute equally when both exist. */
export function goalProgress(goal: Goal, projects: readonly Project[], tasks: readonly Task[]): number {
  if (goal.status === "achieved") return 100;
  const parts: number[] = [];
  const m = milestoneProgress(goal.milestones);
  if (m !== null) parts.push(m);
  const linked = projects.filter((p) => goal.projectIds.includes(p.id));
  if (linked.length > 0) parts.push(linked.reduce((s, p) => s + projectProgress(p, tasks), 0) / linked.length);
  if (parts.length === 0) return 0;
  return Math.round(parts.reduce((s, n) => s + n, 0) / parts.length);
}

export type GoalPace = "achieved" | "dropped" | "no-date" | "on-track" | "behind" | "overdue";

/** Compare progress with the share of the goal's time window that has elapsed. */
export function goalPace(goal: Goal, progress: number, today: string): GoalPace {
  if (goal.status === "achieved") return "achieved";
  if (goal.status === "dropped") return "dropped";
  if (!goal.targetDate) return "no-date";
  if (goal.targetDate < today) return "overdue";
  const start = nzDate(goal.createdAt);
  const total = Math.max(1, daysBetween(start, goal.targetDate));
  const elapsed = Math.min(total, Math.max(0, daysBetween(start, today)));
  const expected = (elapsed / total) * 100;
  return progress + 15 >= expected ? "on-track" : "behind";
}
