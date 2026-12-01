import { describe, expect, it } from "vitest";
import { completeTask } from "@/engine/recurrence";
import { nextOccurrence, nextOccurrenceOnOrAfter } from "@/engine/recurrence";
import { task, TODAY } from "./helpers";

describe("recurring tasks", () => {
  it("handles daily, weekly and monthly rules", () => {
    expect(nextOccurrence("2026-12-01", { freq: "daily", interval: 3 })).toBe("2026-12-04");
    expect(nextOccurrence("2026-12-01", { freq: "monthly", interval: 1 })).toBe("2027-01-01");
    expect(nextOccurrence("2026-01-31", { freq: "monthly", interval: 1 })).toBe("2026-02-28");
  });

  it("picks the next listed weekday", () => {
    // Tue → Thu in the same week, then Mon of the following week.
    const rule = { freq: "weekly" as const, interval: 1, weekdays: [1, 4] };
    expect(nextOccurrence("2026-12-01", rule)).toBe("2026-12-03");
    expect(nextOccurrence("2026-12-03", rule)).toBe("2026-12-07");
    expect(nextOccurrence("2026-12-01", { freq: "weekly", interval: 2 })).toBe("2026-12-15");
  });

  it("does not create a backlog of missed occurrences", () => {
    expect(nextOccurrenceOnOrAfter("2026-11-01", { freq: "daily", interval: 1 }, TODAY)).toBe(TODAY);
  });

  it("completing a recurring task creates the next one with a fresh identity", () => {
    const t = task({ id: "r", due: TODAY, recurrence: { freq: "weekly", interval: 1, weekdays: [2] }, externalKey: "notion:x", carriedCount: 3 });
    const { completed, next } = completeTask(t, "2026-12-01T01:00:00.000Z", TODAY, () => "new-id");
    expect(completed).toMatchObject({ status: "done", completedAt: "2026-12-01T01:00:00.000Z" });
    expect(next).toMatchObject({ id: "new-id", status: "todo", due: "2026-12-08", carriedCount: 0, externalKey: null });
  });

  it("completing a one-off task creates nothing", () => {
    expect(completeTask(task({ id: "x" }), "2026-12-01T01:00:00.000Z", TODAY, () => "n").next).toBeNull();
  });
});
