import { describe, expect, it } from "vitest";
import { goalPace, goalProgress } from "@/engine/goals";
import { assessProject, daysInactive, isStalled, milestoneProgress, projectOverview, projectProgress } from "@/engine/projects";
import { decision, goal, project, task, TODAY } from "./helpers";

describe("project progress", () => {
  it("weights milestones", () => {
    expect(milestoneProgress([{ done: true, weight: 1 }, { done: false, weight: 3 }])).toBe(25);
    expect(milestoneProgress([])).toBeNull();
  });

  it("blends milestones (70%) and tasks (30%)", () => {
    const p = project({ id: "p", milestones: [{ id: "m", title: "m", done: true, weight: 1, due: null }, { id: "n", title: "n", done: false, weight: 1, due: null }] });
    const tasks = [task({ id: "a", projectId: "p", status: "done" }), task({ id: "b", projectId: "p" }), task({ id: "c", projectId: "p" }), task({ id: "d", projectId: "p" })];
    expect(projectProgress(p, tasks)).toBe(Math.round(50 * 0.7 + 25 * 0.3));
  });

  it("falls back to whichever signal exists, ignores cancelled tasks and treats completed as 100", () => {
    const p = project({ id: "p" });
    expect(projectProgress(p, [])).toBe(0);
    expect(projectProgress(p, [task({ id: "a", projectId: "p", status: "done" }), task({ id: "b", projectId: "p" }), task({ id: "c", projectId: "p", status: "cancelled" })])).toBe(50);
    expect(projectProgress(project({ id: "q", status: "completed" }), [])).toBe(100);
  });
});

describe("inactivity and attention", () => {
  it("detects stalled live projects using a configurable threshold", () => {
    const p = project({ id: "p", lastActivityAt: "2026-11-01T00:00:00.000Z" });
    expect(daysInactive(p, TODAY)).toBe(30);
    expect(isStalled(p, TODAY, 21)).toBe(true);
    expect(isStalled(p, TODAY, 45)).toBe(false);
    expect(isStalled({ ...p, status: "paused" }, TODAY, 21)).toBe(false);
    expect(isStalled({ ...p, status: "completed" }, TODAY, 21)).toBe(false);
  });

  it("explains why a project needs attention", () => {
    const p = project({ id: "p", lastActivityAt: "2026-10-01T00:00:00.000Z", deadline: "2026-11-20", blockers: ["Waiting on parts"] });
    const h = assessProject(p, [task({ id: "t", projectId: "p", due: "2026-11-25" })], [decision({ id: "d", projectId: "p", dueBy: "2026-11-30" })], TODAY, 21);
    const codes = h.reasons.map((r) => r.code);
    expect(codes).toEqual(expect.arrayContaining(["stalled", "deadline-overdue", "blocked", "overdue-tasks", "decision-overdue"]));
    expect(h.needsAttention).toBe(true);
    expect(h.reasons[0]?.severity).toBe(3);
  });

  it("flags active projects with no next action but not completed ones", () => {
    expect(assessProject(project({ id: "p" }), [], [], TODAY, 21).reasons.map((r) => r.code)).toContain("no-next-action");
    expect(assessProject(project({ id: "p", status: "completed" }), [], [], TODAY, 21).reasons).toEqual([]);
  });

  it("warns about close deadlines only when progress is low", () => {
    const soon = project({ id: "p", deadline: "2026-12-05", milestones: [{ id: "m", title: "m", done: false, weight: 1, due: null }] });
    expect(assessProject(soon, [task({ id: "t", projectId: "p" })], [], TODAY, 21).reasons.map((r) => r.code)).toContain("deadline-soon");
  });

  it("builds an overview grouping started, progressing and attention", () => {
    const projects = [
      project({ id: "idea", status: "idea" }),
      project({ id: "fresh" }),
      project({ id: "going", milestones: [{ id: "m", title: "m", done: true, weight: 1, due: null }, { id: "n", title: "n", done: false, weight: 1, due: null }] }),
      project({ id: "stalled", lastActivityAt: "2026-09-01T00:00:00.000Z" }),
      project({ id: "paused", status: "paused" }),
      project({ id: "done", status: "completed" }),
      project({ id: "old", status: "archived" }),
    ];
    const tasks = [task({ id: "a", projectId: "going" }), task({ id: "b", projectId: "fresh" }), task({ id: "c", projectId: "stalled" })];
    const o = projectOverview(projects, tasks, [], TODAY, 21);
    expect(o.notStarted.map((h) => h.project.id).sort()).toEqual(["fresh", "idea"]);
    expect(o.progressing.map((h) => h.project.id)).toEqual(["going"]);
    expect(o.needsAttention.map((h) => h.project.id)).toEqual(["stalled"]);
    expect(o.paused).toHaveLength(1);
    expect(o.completed).toHaveLength(1);
    expect(o.archived).toHaveLength(1);
  });
});

describe("goals", () => {
  it("averages milestone progress and linked project progress", () => {
    const p = project({ id: "p", milestones: [{ id: "m", title: "m", done: true, weight: 1, due: null }] });
    const g = goal({ id: "g", projectIds: ["p"], milestones: [{ id: "m", title: "m", done: false, weight: 1, due: null }] });
    expect(goalProgress(g, [p], [])).toBe(50);
    expect(goalProgress(goal({ id: "x" }), [], [])).toBe(0);
    expect(goalProgress(goal({ id: "x", status: "achieved" }), [], [])).toBe(100);
  });

  it("judges pace against elapsed time", () => {
    const g = goal({ id: "g", targetDate: "2027-03-01", createdAt: "2026-09-01T00:00:00.000Z" });
    expect(goalPace(g, 10, TODAY)).toBe("behind");
    expect(goalPace(g, 60, TODAY)).toBe("on-track");
    expect(goalPace(goal({ id: "g", targetDate: "2026-11-01" }), 90, TODAY)).toBe("overdue");
    expect(goalPace(goal({ id: "g" }), 0, TODAY)).toBe("no-date");
  });
});
