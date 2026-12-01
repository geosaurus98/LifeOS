import { describe, expect, it } from "vitest";
import { addDays, addMonths, countdown, daysBetween, describeDue, endOfWeek, formatDay, monthGrid, nzDate, nzTime, nzToInstant, startOfWeek, weekday } from "@/lib/time";

describe("Pacific/Auckland time handling", () => {
  it("converts instants to the NZ calendar date, across the date line", () => {
    expect(nzDate("2026-11-30T11:30:00Z")).toBe("2026-12-01"); // 00:30 NZDT next day
    expect(nzDate("2026-11-30T10:59:00Z")).toBe("2026-11-30"); // 23:59 NZDT
  });

  it("uses 24-hour time", () => {
    expect(nzTime("2026-12-01T09:05:00Z")).toBe("22:05");
    expect(nzTime("2026-11-30T11:00:00Z")).toBe("00:00");
  });

  it("applies daylight saving: NZDT is UTC+13, NZST is UTC+12", () => {
    expect(nzToInstant("2026-12-01", "09:00").toISOString()).toBe("2026-11-30T20:00:00.000Z");
    expect(nzToInstant("2026-07-01", "12:00").toISOString()).toBe("2026-07-01T00:00:00.000Z");
  });

  it("handles the spring-forward transition day (27 Sep 2026)", () => {
    expect(nzToInstant("2026-09-27", "01:00").toISOString()).toBe("2026-09-26T13:00:00.000Z"); // NZST
    expect(nzToInstant("2026-09-27", "12:00").toISOString()).toBe("2026-09-26T23:00:00.000Z"); // NZDT
  });

  it("round-trips local date/time through an instant", () => {
    for (const [d, t] of [["2026-12-25", "18:45"], ["2027-04-04", "01:30"], ["2026-03-15", "23:59"]] as const) {
      const i = nzToInstant(d, t);
      expect(nzDate(i)).toBe(d);
      expect(nzTime(i)).toBe(t);
    }
  });

  it("starts weeks on Monday", () => {
    expect(weekday("2026-12-01")).toBe(2); // Tuesday
    expect(weekday("2026-12-06")).toBe(7); // Sunday
    expect(startOfWeek("2026-12-06")).toBe("2026-11-30");
    expect(endOfWeek("2026-12-01")).toBe("2026-12-06");
    expect(monthGrid("2026-12-15")[0]?.[0]).toBe("2026-11-30");
    expect(monthGrid("2026-12-15")).toHaveLength(6);
  });

  it("does date arithmetic on plain dates without time-zone drift", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
    expect(addMonths("2026-01-31", 1)).toBe("2026-02-28");
    expect(daysBetween("2026-12-01", "2027-01-01")).toBe(31);
  });

  it("describes due dates relative to today", () => {
    expect(describeDue("2026-12-01", "2026-12-01")).toBe("Today");
    expect(describeDue("2026-12-02", "2026-12-01")).toBe("Tomorrow");
    expect(describeDue("2026-11-28", "2026-12-01")).toBe("3 days overdue");
    expect(describeDue("2026-12-20", "2026-12-01")).toBe("Sun 20 Dec");
    expect(formatDay("2026-12-01")).toBe("Tue 1 Dec");
  });

  it("produces countdowns", () => {
    const now = new Date("2026-12-01T00:00:00Z");
    expect(countdown("2026-12-01T00:45:00Z", now)).toBe("in 45 min");
    expect(countdown("2026-12-01T03:10:00Z", now)).toBe("in 3 h 10 min");
    expect(countdown("2026-11-30T23:00:00Z", now)).toBe("Now");
  });
});
