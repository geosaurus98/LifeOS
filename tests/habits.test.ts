import { describe, expect, it } from "vitest";
import {
  currentStreak, earliestLogDate, endPause, isPausedOn, periodRange, periodState, startPause, summariseHabit, weekYear, yearLine, yearTally,
} from "@/engine/habits";
import { habit, habitLog, TODAY } from "./helpers";

// TODAY is Tuesday 2026-12-01, in the Monday-start week 2026-11-30 .. 2026-12-06 (ISO week 49).

describe("periods", () => {
  it("weeks start on Monday and months are calendar months", () => {
    expect(periodRange("week", TODAY)).toEqual({ start: "2026-11-30", end: "2026-12-06" });
    expect(periodRange("week", "2026-12-06")).toEqual({ start: "2026-11-30", end: "2026-12-06" }); // Sunday belongs to the same week
    expect(periodRange("week", "2026-12-07")).toEqual({ start: "2026-12-07", end: "2026-12-13" });
    expect(periodRange("month", TODAY)).toEqual({ start: "2026-12-01", end: "2026-12-31" });
    expect(periodRange("month", "2028-02-10")).toEqual({ start: "2028-02-01", end: "2028-02-29" });
  });

  it("assigns weeks to the year that holds their Thursday", () => {
    expect(weekYear("2026-12-31")).toBe(2026);
    expect(weekYear("2027-01-01")).toBe(2026); // Friday in the week of Thursday 31 Dec
    expect(weekYear("2024-12-30")).toBe(2025); // Monday whose Thursday is 2 Jan 2025
    expect(weekYear("2021-01-03")).toBe(2020); // Sunday
  });
});

describe("pause ranges", () => {
  it("treat an open-ended pause as covering every later day", () => {
    const pauses = [{ from: "2026-12-01", to: null }];
    expect(isPausedOn(pauses, "2026-11-30")).toBe(false);
    expect(isPausedOn(pauses, "2026-12-01")).toBe(true);
    expect(isPausedOn(pauses, "2027-06-01")).toBe(true);
    expect(isPausedOn([{ from: "2026-12-01", to: "2026-12-03" }], "2026-12-04")).toBe(false);
  });

  it("start is idempotent and end closes the pause the day before", () => {
    const started = startPause([], TODAY);
    expect(startPause(started, TODAY)).toEqual(started);
    expect(endPause(started, TODAY)).toEqual([]); // began today: nothing to keep
    expect(endPause([{ from: "2026-11-20", to: null }], TODAY)).toEqual([{ from: "2026-11-20", to: "2026-11-30" }]);
    // A planned future pause is untouched, and a pause covering today is cut short.
    expect(endPause([{ from: "2026-11-28", to: "2026-12-10" }, { from: "2027-01-05", to: "2027-01-12" }], TODAY)).toEqual([
      { from: "2026-11-28", to: "2026-11-30" },
      { from: "2027-01-05", to: "2027-01-12" },
    ]);
  });
});

describe("period state", () => {
  const h = habit({ id: "walk", target: 2, startDate: "2026-11-09" });
  const wk = (start: string) => periodRange("week", start);

  it("is hit once the target is reached, even mid-period", () => {
    const logs = [habitLog("walk", "2026-11-30"), habitLog("walk", "2026-12-01")];
    expect(periodState(h, logs, wk("2026-11-30"), TODAY)).toBe("hit");
  });

  it("is open while the period is running and unfinished", () => {
    expect(periodState(h, [habitLog("walk", "2026-12-01")], wk("2026-11-30"), TODAY)).toBe("open");
  });

  it("is missed when a finished period falls short", () => {
    expect(periodState(h, [habitLog("walk", "2026-11-17")], wk("2026-11-16"), TODAY)).toBe("missed");
  });

  it("is skipped, not missed, when the habit was paused on any day of a finished period", () => {
    const paused = habit({ id: "walk", target: 2, startDate: "2026-11-09", pauses: [{ from: "2026-11-18", to: "2026-11-18" }] });
    expect(periodState(paused, [], wk("2026-11-16"), TODAY)).toBe("skipped");
    // ...but a pause never turns a hit into anything else.
    expect(periodState(paused, [habitLog("walk", "2026-11-16"), habitLog("walk", "2026-11-17")], wk("2026-11-16"), TODAY)).toBe("hit");
  });

  it("ignores periods that ended before the start date", () => {
    expect(periodState(h, [], wk("2026-11-02"), TODAY)).toBe("before");
    expect(periodState(h, [], wk("2026-11-09"), TODAY)).toBe("missed"); // the start week itself counts
  });
});

describe("streaks", () => {
  const two = (over: Partial<Parameters<typeof habit>[0]> = {}) => habit({ id: "walk", target: 2, startDate: "2026-10-05", ...over });
  const twice = (monday: string) => [habitLog("walk", monday), habitLog("walk", monday)];

  it("counts consecutive hit weeks and does not let an unfinished current week break it", () => {
    const logs = [...twice("2026-11-16"), ...twice("2026-11-23"), habitLog("walk", "2026-12-01")];
    expect(currentStreak(two(), logs, TODAY)).toBe(2);
    expect(currentStreak(two(), [...logs, habitLog("walk", "2026-12-02")], TODAY)).toBe(3);
  });

  it("stops at the first missed week", () => {
    const logs = [...twice("2026-11-09"), ...twice("2026-11-23")]; // week of 16 Nov missed
    expect(currentStreak(two(), logs, TODAY)).toBe(1);
  });

  it("passes over paused weeks without counting or breaking them", () => {
    const logs = [...twice("2026-11-09"), ...twice("2026-11-23")];
    const travel = two({ pauses: [{ from: "2026-11-16", to: "2026-11-22" }] });
    expect(currentStreak(travel, logs, TODAY)).toBe(2);
  });

  it("is zero for a brand new habit and never reaches back before the start date", () => {
    expect(currentStreak(two({ startDate: TODAY }), [], TODAY)).toBe(0);
    const logs = [...twice("2026-11-23")];
    expect(currentStreak(two({ startDate: "2026-11-23" }), logs, TODAY)).toBe(1);
  });

  it("works for monthly targets", () => {
    const m = habit({ id: "read", period: "month", target: 3, startDate: "2026-09-01" });
    const sepOct = ["2026-09-03", "2026-09-10", "2026-09-20", "2026-10-02", "2026-10-09", "2026-10-30"];
    const nov = ["2026-11-05", "2026-11-06", "2026-11-07"];
    // December is still running and unfinished, so it is passed over; Sep, Oct and Nov are hit.
    expect(currentStreak(m, [...sepOct, ...nov].map((d) => habitLog("read", d)), TODAY)).toBe(3);
    // Only two logs in November: that month is over and missed, so the streak is broken.
    expect(currentStreak(m, [...sepOct, ...nov.slice(0, 2)].map((d) => habitLog("read", d)), TODAY)).toBe(0);
  });
});

describe("yearly tally", () => {
  const start = "2026-01-05"; // Monday of ISO week 2 (week 1 is 29 Dec 2025 - 4 Jan 2026)
  const weeklyLogs = (count: number) => Array.from({ length: count }, (_, i) => habitLog("walk", `${new Date(Date.UTC(2026, 0, 5 + 7 * i)).toISOString().slice(0, 10)}`));

  it("counts hit weeks out of elapsed weeks, leaving out paused weeks and the unfinished current week", () => {
    const h = habit({ id: "walk", target: 1, startDate: start, pauses: [{ from: "2026-03-16", to: "2026-03-29" }] });
    const tally = yearTally(h, weeklyLogs(10), TODAY);
    // Weeks 2..48 have finished (47). Ten were logged; two were paused with no log; the rest were missed.
    expect(tally).toEqual({ year: 2026, hit: 10, total: 45, skipped: 2 });
    expect(yearTally(h, [...weeklyLogs(10), habitLog("walk", TODAY)], TODAY)).toMatchObject({ hit: 11, total: 46 });
  });

  it("formats the headline the way it is shown on the card", () => {
    const h = habit({ id: "walk", target: 3, startDate: start });
    const s = summariseHabit(h, weeklyLogs(0), TODAY);
    expect(yearLine(s)).toBe("0 of 47 weeks at 3×");
    const paused = summariseHabit(habit({ id: "walk", target: 1, startDate: start, pauses: [{ from: "2026-03-16", to: "2026-03-29" }] }), weeklyLogs(10), TODAY);
    expect(yearLine(paused)).toBe("10 of 45 weeks at 1× (2 paused)");
  });

  it("uses the singular for a single period", () => {
    const h = habit({ id: "walk", target: 1, startDate: "2026-11-30" });
    expect(yearLine(summariseHabit(h, [habitLog("walk", TODAY)], TODAY))).toBe("1 of 1 week at 1×");
  });

  it("uses the 53-week ISO year and keeps early January in the year it belongs to", () => {
    const h = habit({ id: "walk", target: 1, startDate: "2026-01-01" });
    // Thursday 31 Dec 2026 is in week 53, which is still running: weeks 1..52 are finished and missed.
    expect(yearTally(h, [], "2026-12-31")).toEqual({ year: 2026, hit: 0, total: 52, skipped: 0 });
    // Friday 1 Jan 2027 is still in that week, so the tally is still for 2026.
    expect(yearTally(h, [], "2027-01-01").year).toBe(2026);
    // Monday 4 Jan 2027 begins week 1 of 2027.
    expect(yearTally(habit({ id: "walk", startDate: "2026-12-01" }), [], "2027-01-04")).toEqual({ year: 2027, hit: 0, total: 0, skipped: 0 });
  });

  it("uses calendar months for monthly habits", () => {
    const m = habit({ id: "read", period: "month", target: 2, startDate: "2026-01-15" });
    const logs = ["2026-01-20", "2026-01-21", "2026-03-01", "2026-03-02"].map((d) => habitLog("read", d));
    // Jan hit, Feb missed, Mar hit, Apr-Nov missed (8), Dec open.
    expect(yearTally(m, logs, TODAY)).toEqual({ year: 2026, hit: 2, total: 11, skipped: 0 });
    expect(yearLine(summariseHabit(m, logs, TODAY))).toBe("2 of 11 months at 2×");
  });
});

describe("summary", () => {
  it("reports progress, remaining logs and the last log date for the current period", () => {
    const h = habit({ id: "walk", target: 3 });
    const s = summariseHabit(h, [habitLog("walk", "2026-12-01"), habitLog("walk", "2026-11-20"), habitLog("other", "2026-12-02")], TODAY);
    expect(s).toMatchObject({ count: 1, target: 3, remaining: 2, met: false, lastLoggedOn: "2026-12-01", daysLeft: 6, paused: false, atRisk: false });
  });

  it("flags a habit that can no longer reach its target, unless it is paused", () => {
    const sunday = "2026-12-06";
    const h = habit({ id: "walk", target: 3 });
    expect(summariseHabit(h, [], sunday)).toMatchObject({ daysLeft: 1, atRisk: true });
    const paused = habit({ id: "walk", target: 3, pauses: [{ from: "2026-12-01", to: null }] });
    expect(summariseHabit(paused, [], sunday)).toMatchObject({ paused: true, atRisk: false });
  });

  it("allows more than one log per day", () => {
    const h = habit({ id: "walk", target: 2 });
    expect(summariseHabit(h, [habitLog("walk", TODAY), habitLog("walk", TODAY)], TODAY).met).toBe(true);
  });
});

describe("backdating limits", () => {
  it("starts at the beginning of the period the habit started in", () => {
    expect(earliestLogDate(habit({ id: "a", startDate: "2026-12-03" }))).toBe("2026-11-30");
    expect(earliestLogDate(habit({ id: "a", period: "month", startDate: "2026-12-03" }))).toBe("2026-12-01");
  });
});
