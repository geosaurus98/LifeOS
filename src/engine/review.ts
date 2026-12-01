import type { CalendarEvent, Decision, Goal, Project, Task } from "@/domain/schemas";
import { addDays, endOfWeek, formatDay, nzDate, startOfWeek } from "@/lib/time";
import { upcomingEvents } from "./calendar";
import { goalPace, type GoalPace } from "./goals";
import { goalProgress } from "./goals";
import { isOpen, suggestDailyPriorities, type ScoredTask } from "./prioritise";
import { assessProject, projectProgress, type ProjectHealth } from "./projects";

export interface WeeklyReviewInput {
  /** Any date inside the week being reviewed. */
  today: string;
  tasks: readonly Task[];
  projects: readonly Project[];
  goals: readonly Goal[];
  decisions: readonly Decision[];
  events: readonly CalendarEvent[];
  inactivityDays: number;
  dailyCapacityMin: number;
}

export interface WeeklyReview {
  weekStart: string;
  weekEnd: string;
  completed: Task[];
  createdCount: number;
  overdue: Task[];
  projectActivity: { project: Project; completedTasks: number; progress: number }[];
  stalled: ProjectHealth[];
  upcomingDeadlines: Task[];
  upcomingEvents: CalendarEvent[];
  goals: { goal: Goal; progress: number; pace: GoalPace }[];
  decisions: Decision[];
  suggestedNextWeek: ScoredTask[];
  headline: string[];
}

export function computeWeeklyReview(input: WeeklyReviewInput): WeeklyReview {
  const weekStart = startOfWeek(input.today);
  const weekEnd = endOfWeek(input.today);
  const nextStart = addDays(weekStart, 7);
  const nextEnd = addDays(weekEnd, 7);

  const completed = input.tasks
    .filter((t) => t.status === "done" && t.completedAt && nzDate(t.completedAt) >= weekStart && nzDate(t.completedAt) <= weekEnd)
    .sort((a, b) => (b.completedAt ?? "").localeCompare(a.completedAt ?? ""));
  const createdCount = input.tasks.filter((t) => nzDate(t.createdAt) >= weekStart && nzDate(t.createdAt) <= weekEnd).length;
  const overdue = input.tasks.filter((t) => isOpen(t) && t.due !== null && t.due < input.today).sort((a, b) => (a.due ?? "").localeCompare(b.due ?? ""));

  const live = input.projects.filter((p) => p.status !== "archived");
  const projectActivity = live
    .map((project) => ({
      project,
      completedTasks: completed.filter((t) => t.projectId === project.id).length,
      progress: projectProgress(project, input.tasks),
    }))
    .filter((x) => x.completedTasks > 0 || x.project.status === "active")
    .sort((a, b) => b.completedTasks - a.completedTasks);

  const health = live.map((p) => assessProject(p, input.tasks, input.decisions, input.today, input.inactivityDays));
  const stalled = health.filter((h) => h.reasons.some((r) => r.code === "stalled"));

  const upcomingDeadlines = input.tasks
    .filter((t) => isOpen(t) && t.due !== null && t.due >= nextStart && t.due <= nextEnd)
    .sort((a, b) => (a.due ?? "").localeCompare(b.due ?? ""));

  const goals = input.goals
    .filter((g) => g.status === "active")
    .map((goal) => {
      const progress = goalProgress(goal, input.projects, input.tasks);
      return { goal, progress, pace: goalPace(goal, progress, input.today) };
    });

  const decisions = input.decisions
    .filter((d) => d.status === "open")
    .sort((a, b) => (a.dueBy ?? "9999").localeCompare(b.dueBy ?? "9999"));

  const projectMap = new Map(input.projects.map((p) => [p.id, p]));
  const suggestion = suggestDailyPriorities(input.tasks, {
    today: nextStart,
    availableMin: input.dailyCapacityMin * 5,
    maxTasks: 7,
    projects: projectMap,
  });

  const events = upcomingEvents(input.events, new Date(Date.parse(`${nextStart}T00:00:00Z`)), 7).filter((e) => nzDate(e.start) >= nextStart && nzDate(e.start) <= nextEnd);

  const headline: string[] = [];
  headline.push(`${completed.length} task${completed.length === 1 ? "" : "s"} completed, ${createdCount} added.`);
  if (overdue.length > 0) headline.push(`${overdue.length} overdue action${overdue.length === 1 ? "" : "s"} to clear or reschedule.`);
  if (stalled.length > 0) headline.push(`${stalled.length} project${stalled.length === 1 ? " has" : "s have"} stalled: ${stalled.slice(0, 3).map((s) => s.project.name).join(", ")}.`);
  const behind = goals.filter((g) => g.pace === "behind" || g.pace === "overdue");
  if (behind.length > 0) headline.push(`${behind.length} goal${behind.length === 1 ? " is" : "s are"} behind pace.`);
  if (decisions.length > 0) headline.push(`${decisions.length} decision${decisions.length === 1 ? "" : "s"} still open.`);
  if (upcomingDeadlines.length > 0) headline.push(`${upcomingDeadlines.length} deadline${upcomingDeadlines.length === 1 ? "" : "s"} next week, the first on ${formatDay(upcomingDeadlines[0]!.due!)}.`);

  return {
    weekStart,
    weekEnd,
    completed,
    createdCount,
    overdue,
    projectActivity,
    stalled,
    upcomingDeadlines,
    upcomingEvents: events,
    goals,
    decisions,
    suggestedNextWeek: suggestion.picks,
    headline,
  };
}

export interface DailyBriefingInput {
  today: string;
  tasks: readonly Task[];
  decisions: readonly Decision[];
  events: readonly CalendarEvent[];
}

/** One-line-per-fact summary of the day. Fully deterministic; AI is optional and separate. */
export function dailyBriefing(input: DailyBriefingInput): string[] {
  const lines: string[] = [];
  const open = input.tasks.filter(isOpen);
  const dueToday = open.filter((t) => t.due === input.today);
  const overdue = open.filter((t) => t.due !== null && t.due < input.today);
  const inbox = open.filter((t) => t.status === "inbox");
  const todays = input.events.filter((e) => nzDate(e.start) === input.today && !e.allDay);
  lines.push(
    todays.length === 0 ? "No timed events today." : `${todays.length} event${todays.length === 1 ? "" : "s"} today.`,
  );
  lines.push(`${dueToday.length} task${dueToday.length === 1 ? "" : "s"} due today${overdue.length ? `, ${overdue.length} overdue` : ""}.`);
  if (inbox.length > 0) lines.push(`${inbox.length} item${inbox.length === 1 ? "" : "s"} in the inbox to triage.`);
  const decisions = input.decisions.filter((d) => d.status === "open");
  if (decisions.length > 0) lines.push(`${decisions.length} open decision${decisions.length === 1 ? "" : "s"}.`);
  return lines;
}
