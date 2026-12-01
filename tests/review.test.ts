import { describe, expect, it } from "vitest";
import { computeWeeklyReview, dailyBriefing } from "@/engine/review";
import { decision, goal, project, task, TODAY } from "./helpers";

describe("weekly review", () => {
  const tasks = [
    task({ id: "done-this-week", status: "done", completedAt: "2026-11-30T20:00:00.000Z", projectId: "p" }), // Tue 1 Dec 09:00 NZ
    task({ id: "done-last-week", status: "done", completedAt: "2026-11-25T00:00:00.000Z", projectId: "p" }),
    task({ id: "overdue", due: "2026-11-20" }),
    task({ id: "next-week", due: "2026-12-09" }),
    task({ id: "later", due: "2027-01-30" }),
  ];
  const input = {
    today: TODAY,
    tasks,
    projects: [project({ id: "p" }), project({ id: "stalled", lastActivityAt: "2026-09-01T00:00:00.000Z" })],
    goals: [goal({ id: "g", targetDate: "2027-06-01" })],
    decisions: [decision({ id: "d" })],
    events: [],
    inactivityDays: 21,
    dailyCapacityMin: 360,
  };

  it("summarises the week deterministically", () => {
    const r = computeWeeklyReview(input);
    expect(r.weekStart).toBe("2026-11-30");
    expect(r.weekEnd).toBe("2026-12-06");
    expect(r.completed.map((t) => t.id)).toEqual(["done-this-week"]);
    expect(r.overdue.map((t) => t.id)).toEqual(["overdue"]);
    expect(r.stalled.map((s) => s.project.id)).toEqual(["stalled"]);
    expect(r.upcomingDeadlines.map((t) => t.id)).toEqual(["next-week"]);
    expect(r.decisions).toHaveLength(1);
    expect(r.projectActivity.find((a) => a.project.id === "p")?.completedTasks).toBe(1);
    expect(r.headline.join(" ")).toMatch(/1 task completed/);
    expect(computeWeeklyReview(input)).toEqual(r); // pure
  });

  it("suggests priorities for next week, starting with overdue work", () => {
    const r = computeWeeklyReview(input);
    expect(r.suggestedNextWeek[0]?.task.id).toBe("overdue");
  });

  it("writes a daily briefing", () => {
    const lines = dailyBriefing({ today: TODAY, tasks: [task({ id: "a", due: TODAY }), task({ id: "b", due: "2026-11-01" }), task({ id: "c", status: "inbox" })], decisions: [decision({ id: "d" })], events: [] });
    expect(lines).toEqual(["No timed events today.", "1 task due today, 1 overdue.", "1 item in the inbox to triage.", "1 open decision."]);
  });
});
