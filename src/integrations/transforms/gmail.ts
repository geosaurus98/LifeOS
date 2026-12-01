import { z } from "zod";
import { mailItemSchema, type MailItem, type MailKind } from "@/domain/schemas";

export const gMessageSchema = z.object({
  id: z.string(),
  threadId: z.string(),
  labelIds: z.array(z.string()).default([]),
  snippet: z.string().default(""),
  internalDate: z.string().optional(),
  payload: z.object({ headers: z.array(z.object({ name: z.string(), value: z.string() })).default([]) }).default({ headers: [] }),
});
export type GMessage = z.infer<typeof gMessageSchema>;

const TRAVEL = /\b(booking|reservation|itinerary|e-?ticket|boarding pass|flight|check-?in|hotel|hostel|airbnb|confirmation)\b/i;
const COMMITMENT = /\b(invitation|invited|appointment|interview|meeting|rsvp|reminder|due|deadline|scheduled)\b/i;

function header(msg: GMessage, name: string): string {
  return msg.payload.headers.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value ?? "";
}

/**
 * Deterministic, on-device classification from metadata only (subject, snippet,
 * labels). No message body is read and no AI is involved.
 */
export function classifyMail(subject: string, snippet: string, flags: { unread: boolean; starred: boolean; followup: boolean; travelLabel: boolean }): MailKind[] {
  const kinds: MailKind[] = [];
  if (flags.unread) kinds.push("unread");
  if (flags.starred) kinds.push("starred");
  if (flags.followup) kinds.push("followup");
  const text = `${subject} ${snippet}`;
  if (flags.travelLabel || TRAVEL.test(text)) kinds.push("travel");
  if (COMMITMENT.test(text)) kinds.push("commitment");
  return kinds.length ? kinds : ["other"];
}

export function transformMessage(raw: GMessage, opts: { followupLabelId?: string; travelLabelId?: string }): MailItem {
  const unread = raw.labelIds.includes("UNREAD");
  const starred = raw.labelIds.includes("STARRED");
  const subject = header(raw, "Subject") || "(No subject)";
  const dateHeader = header(raw, "Date");
  const received = raw.internalDate ? new Date(Number(raw.internalDate)) : dateHeader ? new Date(dateHeader) : new Date(NaN);
  return mailItemSchema.parse({
    id: raw.id,
    threadId: raw.threadId,
    from: header(raw, "From") || "Unknown sender",
    subject,
    snippet: raw.snippet,
    receivedAt: (Number.isNaN(received.getTime()) ? new Date(0) : received).toISOString(),
    unread,
    starred,
    important: raw.labelIds.includes("IMPORTANT"),
    kinds: classifyMail(subject, raw.snippet, {
      unread,
      starred,
      followup: opts.followupLabelId ? raw.labelIds.includes(opts.followupLabelId) : false,
      travelLabel: opts.travelLabelId ? raw.labelIds.includes(opts.travelLabelId) : false,
    }),
    webUrl: `https://mail.google.com/mail/u/0/#all/${raw.threadId}`,
  });
}
