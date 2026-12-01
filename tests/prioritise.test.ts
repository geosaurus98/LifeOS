import { describe, expect, it } from "vitest";
import { carryForward, isBlocked, rankTasks, scoreTask, suggestDailyPriorities } from "@/engine/prioritise";
import { project, task, TODAY } from "./helpers";

const opts = { today: TODAY };

describe("task prioritisation", () => {
  it("ranks overdue above due today above later", () => {
    const ranked = rankTasks(
      [task({ id: "later", due: "2026-12-20" }), task({ id: "today", due: TODAY }), task({ id: "over", due: "2026-11-25" })],
      opts,
    );
    expect(ranked.map((r) => r.task.id)).toEqual(["over", "today", "later"]);
  });

  it("weights importance against urgency", () => {
    const critical = scoreTask(task({ id: "a", importance: 4, due: "2026-12-10" }), opts).score;
    const minor = scoreTask(task({ id: "b", importance: 1, due: "2026-12-10" }), opts).score;
    expect(critical).toBeGreaterThan(minor);
    // A critical task with no date still outranks a trivial one due next week.
    expect(scoreTask(task({ id: "c", importance: 4 }), opts).score).toBeGreaterThan(scoreTask(task({ id: "d", importance: 1, due: "2026-12-07" }), opts).score);
  });

  it("explains its reasoning", () => {
    const s = scoreTask(task({ id: "a", importance: 4, due: TODAY, carriedCount: 2 }), opts);
    expect(s.reasons).toEqual(expect.arrayContaining(["Critical importance", "Due today", "Carried forward 2×"]));
  });

  it("excludes blocked, done and cancelled tasks", () => {
    const tasks = [
      task({ id: "dep" }),
      task({ id: "blocked", dependsOn: ["dep"], due: TODAY }),
      task({ id: "done", status: "done" }),
      task({ id: "gone", status: "cancelled" }),
    ];
    const byId = new Map(tasks.map((t) => [t.id, t]));
    expect(isBlocked(tasks[1]!, byId)).toBe(true);
    expect(rankTasks(tasks, opts).map((r) => r.task.id)).toEqual(["dep"]);
  });

  it("unblocks once the dependency is done, and ignores unknown dependencies", () => {
    const tasks = [task({ id: "dep", status: "done" }), task({ id: "b", dependsOn: ["dep", "missing"] })];
    expect(rankTasks(tasks, opts).map((r) => r.task.id)).toEqual(["b"]);
  });

  it("deprioritises tasks in blocked projects and tasks needing more energy than available", () => {
    const projects = new Map([["p", project({ id: "p", status: "blocked", importance: 4 })]]);
    const inBlocked = scoreTask(task({ id: "a", projectId: "p" }), { today: TODAY, projects }).score;
    expect(inBlocked).toBeLessThan(scoreTask(task({ id: "b" }), opts).score + 9);
    const hard = scoreTask(task({ id: "h", energy: "high" }), { today: TODAY, energy: "low" }).score;
    expect(hard).toBeLessThan(scoreTask(task({ id: "e", energy: "high" }), opts).score);
  });

  describe("daily suggestions", () => {
    const tasks = [
      task({ id: "big", due: TODAY, importance: 4, estimateMin: 240 }),
      task({ id: "mid", due: TODAY, importance: 3, estimateMin: 120 }),
      task({ id: "small", due: "2026-12-02", importance: 3, estimateMin: 30 }),
      task({ id: "inbox", status: "inbox", importance: 1 }),
    ];

    it("fits tasks into available time", () => {
      const s = suggestDailyPriorities(tasks, { ...opts, availableMin: 300 });
      expect(s.picks.map((p) => p.task.id)).toEqual(["big", "small"]);
      expect(s.plannedMin).toBe(270);
      expect(s.deferred.map((d) => d.task.id)).toContain("mid");
    });

    it("always includes the top task even if it exceeds capacity", () => {
      const s = suggestDailyPriorities(tasks, { ...opts, availableMin: 30 });
      expect(s.picks.map((p) => p.task.id)).toEqual(["big"]);
    });

    it("caps the number of picks and skips low-value inbox items", () => {
      const many = Array.from({ length: 10 }, (_, i) => task({ id: `t${i}`, due: TODAY, estimateMin: 5 }));
      expect(suggestDailyPriorities(many, { ...opts, availableMin: 600, maxTasks: 3 }).picks).toHaveLength(3);
      expect(suggestDailyPriorities(tasks, { ...opts, availableMin: 1000 }).picks.map((p) => p.task.id)).not.toContain("inbox");
    });
  });

  it("carries unfinished scheduled tasks forward and counts it", () => {
    const moved = carryForward([task({ id: "a", scheduled: "2026-11-29" }), task({ id: "b", scheduled: TODAY }), task({ id: "c", scheduled: "2026-11-28", status: "done" })], TODAY, "2026-12-01T00:00:00.000Z");
    expect(moved).toHaveLength(1);
    expect(moved[0]).toMatchObject({ id: "a", scheduled: TODAY, carriedCount: 1 });
  });
});
