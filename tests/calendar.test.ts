import { describe, expect, it } from "vitest";
import { detectConflicts, eventsOnDate, freeBlocks, nextEvent } from "@/engine/calendar";
import { calendarEventSchema, type CalendarEvent } from "@/domain/schemas";
import { transformGoogleEvent } from "@/integrations/transforms/gcal";
import { nzToInstant } from "@/lib/time";
import { TODAY } from "./helpers";

const ev = (id: string, from: string, to: string, over: Partial<CalendarEvent> = {}): CalendarEvent =>
  calendarEventSchema.parse({ id, calendarId: "c", calendarName: "Cal", title: id, start: nzToInstant(TODAY, from).toISOString(), end: nzToInstant(TODAY, to).toISOString(), ...over });

describe("calendar logic", () => {
  const events = [ev("a", "09:00", "10:00"), ev("b", "09:30", "10:30"), ev("c", "12:00", "13:00"), ev("d", "13:00", "14:00")];

  it("detects overlaps but not back-to-back events", () => {
    const c = detectConflicts(events);
    expect(c).toHaveLength(1);
    expect(c[0]).toMatchObject({ overlapMin: 30 });
    expect([c[0]?.a.id, c[0]?.b.id]).toEqual(["a", "b"]);
  });

  it("ignores all-day events when detecting conflicts", () => {
    const allDay = ev("x", "00:00", "00:00", { allDay: true, end: nzToInstant("2026-12-02").toISOString(), start: nzToInstant(TODAY).toISOString() });
    expect(detectConflicts([allDay, events[0]!])).toEqual([]);
  });

  it("computes free blocks inside the working day", () => {
    const blocks = freeBlocks(events, TODAY, { dayStart: "08:30", dayEnd: "17:30", minMinutes: 30 });
    expect(blocks.map((b) => [b.minutes])).toEqual([[30], [90], [210]]);
  });

  it("clips events to the working day and merges overlaps", () => {
    const blocks = freeBlocks([ev("early", "07:00", "09:00"), ev("late", "17:00", "19:00")], TODAY, { dayStart: "08:30", dayEnd: "17:30", minMinutes: 30 });
    expect(blocks).toHaveLength(1);
    expect(blocks[0]?.minutes).toBe(480);
    expect(freeBlocks([], TODAY, { dayStart: "09:00", dayEnd: "09:00" })).toEqual([]);
  });

  it("selects events by NZ calendar date, including events crossing midnight", () => {
    const overnight = ev("night", "23:00", "23:59", { end: nzToInstant("2026-12-02", "01:00").toISOString() });
    expect(eventsOnDate([overnight], TODAY)).toHaveLength(1);
    expect(eventsOnDate([overnight], "2026-12-02")).toHaveLength(1);
    expect(eventsOnDate([overnight], "2026-12-03")).toHaveLength(0);
  });

  it("finds the next unfinished timed event", () => {
    const now = new Date(nzToInstant(TODAY, "09:15"));
    expect(nextEvent(events, now)?.id).toBe("a"); // still in progress
    expect(nextEvent(events, new Date(nzToInstant(TODAY, "20:00")))).toBeNull();
  });
});

describe("Google Calendar transformation", () => {
  const cal = { id: "primary", name: "Personal" };

  it("keeps exact instants for timed events in any source time zone", () => {
    const e = transformGoogleEvent({ id: "1", summary: "Call", start: { dateTime: "2026-12-01T09:00:00-05:00", timeZone: "America/New_York" }, end: { dateTime: "2026-12-01T10:00:00-05:00" } }, cal);
    expect(e?.start).toBe("2026-12-01T14:00:00.000Z");
    expect(e?.sourceTimeZone).toBe("America/New_York");
    expect(e?.id).toBe("primary:1");
  });

  it("anchors all-day events to NZ midnight so they stay on the right day", () => {
    const e = transformGoogleEvent({ id: "2", summary: "Holiday", start: { date: "2026-12-25" }, end: { date: "2026-12-26" } }, cal);
    expect(e?.allDay).toBe(true);
    expect(e?.start).toBe("2026-12-24T11:00:00.000Z");
    expect(eventsOnDate([e!], "2026-12-25")).toHaveLength(1);
    expect(eventsOnDate([e!], "2026-12-26")).toHaveLength(0);
  });

  it("drops cancelled and malformed events and titles untitled ones", () => {
    expect(transformGoogleEvent({ id: "3", status: "cancelled", start: { date: "2026-12-01" }, end: { date: "2026-12-02" } }, cal)).toBeNull();
    expect(transformGoogleEvent({ id: "4", start: {}, end: {} }, cal)).toBeNull();
    expect(transformGoogleEvent({ id: "5", start: { date: "2026-12-01" }, end: { date: "2026-12-02" } }, cal)?.title).toBe("(No title)");
  });
});
