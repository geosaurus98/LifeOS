import { z } from "zod";
import { calendarEventSchema, type CalendarEvent } from "@/domain/schemas";
import { addDays, nzToInstant } from "@/lib/time";

const timeSchema = z.object({ dateTime: z.string().optional(), date: z.string().optional(), timeZone: z.string().optional() });

export const gEventSchema = z.object({
  id: z.string(),
  status: z.string().optional(),
  summary: z.string().optional(),
  location: z.string().optional(),
  htmlLink: z.url().optional(),
  start: timeSchema,
  end: timeSchema,
});
export type GEvent = z.infer<typeof gEventSchema>;

export const gCalendarListSchema = z.object({
  items: z.array(z.object({ id: z.string(), summary: z.string().default("Calendar"), selected: z.boolean().optional(), accessRole: z.string().optional() })).default([]),
});

/**
 * Convert a Google Calendar event to a LifeOS event. All-day events carry a
 * plain `date` (no time zone) and are anchored to midnight in Pacific/Auckland so
 * they never drift onto the wrong day. Timed events carry an offset and are exact instants.
 * Cancelled events return null.
 */
export function transformGoogleEvent(raw: GEvent, calendar: { id: string; name: string }): CalendarEvent | null {
  if (raw.status === "cancelled") return null;
  const allDay = raw.start.date !== undefined && raw.start.dateTime === undefined;
  let start: Date;
  let end: Date;
  if (allDay) {
    start = nzToInstant(raw.start.date!);
    // Google's all-day end date is exclusive, which matches the half-open interval we use.
    end = nzToInstant(raw.end.date ?? addDays(raw.start.date!, 1));
  } else {
    if (!raw.start.dateTime || !raw.end.dateTime) return null;
    start = new Date(raw.start.dateTime);
    end = new Date(raw.end.dateTime);
  }
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return null;
  return calendarEventSchema.parse({
    id: `${calendar.id}:${raw.id}`,
    calendarId: calendar.id,
    calendarName: calendar.name,
    title: raw.summary?.trim() || "(No title)",
    start: start.toISOString(),
    end: end.toISOString(),
    allDay,
    location: raw.location ?? null,
    htmlLink: raw.htmlLink ?? null,
    sourceTimeZone: raw.start.timeZone ?? null,
  });
}
