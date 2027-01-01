import { taskSchema, projectSchema, goalSchema, decisionSchema, habitSchema, habitLogSchema, type Task, type Project, type Goal, type Decision, type Habit, type HabitLog } from "@/domain/schemas";

export const TODAY = "2026-12-01"; // a Tuesday
export const NOW_ISO = "2026-12-01T00:00:00.000Z"; // 13:00 NZDT

export function task(over: Partial<Task> & { id: string }): Task {
  return taskSchema.parse({ title: over.id, status: "todo", createdAt: "2026-11-20T00:00:00.000Z", updatedAt: "2026-11-20T00:00:00.000Z", ...over });
}
export function project(over: Partial<Project> & { id: string }): Project {
  return projectSchema.parse({ name: over.id, lastActivityAt: "2026-11-28T00:00:00.000Z", createdAt: "2026-10-01T00:00:00.000Z", updatedAt: "2026-11-28T00:00:00.000Z", ...over });
}
export function goal(over: Partial<Goal> & { id: string }): Goal {
  return goalSchema.parse({ title: over.id, area: "career", createdAt: "2026-09-01T00:00:00.000Z", updatedAt: "2026-11-01T00:00:00.000Z", ...over });
}
export function decision(over: Partial<Decision> & { id: string }): Decision {
  return decisionSchema.parse({ title: over.id, createdAt: "2026-11-01T00:00:00.000Z", updatedAt: "2026-11-01T00:00:00.000Z", ...over });
}

export function habit(over: Partial<Habit> & { id: string }): Habit {
  return habitSchema.parse({ title: over.id, startDate: "2026-01-05", createdAt: "2026-01-05T00:00:00.000Z", updatedAt: "2026-01-05T00:00:00.000Z", ...over });
}
let logSeq = 0;
export function habitLog(habitId: string, date: string): HabitLog {
  return habitLogSchema.parse({ id: `hl${++logSeq}`, habitId, date, createdAt: "2026-01-05T00:00:00.000Z" });
}
