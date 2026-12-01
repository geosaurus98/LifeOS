import { z } from "zod";
import type { CalendarEvent, MailItem } from "@/domain/schemas";
import { addDays, nzToInstant } from "@/lib/time";
import { gCalendarListSchema, gEventSchema, transformGoogleEvent } from "@/integrations/transforms/gcal";
import { gMessageSchema, transformMessage } from "@/integrations/transforms/gmail";
import type { IntegrationResponse, ServerAdapter, ServerEnv } from "@/integrations/types";
import { failureFromException, failureFromHttp, getJson, UpstreamFailure } from "./errors";

const GOOGLE_ENV = ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "GOOGLE_REFRESH_TOKEN"] as const;

function missing(env: ServerEnv): string[] {
  return GOOGLE_ENV.filter((k) => !env[k]);
}

const tokenCache = new Map<string, { token: string; expiresAt: number }>();

/** Exchange the long-lived refresh token for a short-lived access token (cached in memory only). */
export async function accessToken(env: ServerEnv, fetchImpl: typeof fetch, now = Date.now()): Promise<string> {
  const key = env.GOOGLE_REFRESH_TOKEN ?? "";
  const cached = tokenCache.get(key);
  if (cached && cached.expiresAt - 30_000 > now) return cached.token;

  let res: Response;
  try {
    res = await fetchImpl("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: env.GOOGLE_CLIENT_ID ?? "",
        client_secret: env.GOOGLE_CLIENT_SECRET ?? "",
        refresh_token: key,
        grant_type: "refresh_token",
      }),
      signal: AbortSignal.timeout(12_000),
    });
  } catch (err) {
    throw new UpstreamFailure(failureFromException(err, "Google"));
  }
  if (!res.ok) {
    // `invalid_grant` means the refresh token was revoked or expired.
    if (res.status === 400 || res.status === 401) {
      throw new UpstreamFailure({ status: "expired", message: "Google rejected the refresh token. Re-run scripts/google-auth.mjs to authorise again." });
    }
    throw new UpstreamFailure(failureFromHttp(res.status, res.headers, "Google"));
  }
  const body = z.object({ access_token: z.string(), expires_in: z.number().default(3600) }).safeParse(await res.json().catch(() => null));
  if (!body.success) throw new UpstreamFailure({ status: "error", message: "Google returned an unexpected token response." });
  tokenCache.set(key, { token: body.data.access_token, expiresAt: now + body.data.expires_in * 1000 });
  return body.data.access_token;
}

export function clearTokenCache(): void {
  tokenCache.clear();
}

export const calendarParamsSchema = z.object({
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});
export type CalendarParams = z.infer<typeof calendarParamsSchema>;

export const calendarAdapter: ServerAdapter<CalendarEvent, CalendarParams> = {
  id: "calendar",
  requiredEnv: GOOGLE_ENV,
  isConfigured: (env) => missing(env).length === 0,
  async fetch(env, params, fetchImpl): Promise<IntegrationResponse<CalendarEvent>> {
    const gaps = missing(env);
    if (gaps.length) return { status: "not_configured", missing: gaps, message: "Google credentials are not configured on the server." };
    try {
      const token = await accessToken(env, fetchImpl);
      const auth = { headers: { Authorization: `Bearer ${token}` } };
      const list = gCalendarListSchema.parse(await getJson(fetchImpl, "https://www.googleapis.com/calendar/v3/users/me/calendarList?minAccessRole=reader", auth, "Google Calendar"));
      const calendars = list.items.filter((c) => c.selected !== false).slice(0, 10);
      const timeMin = nzToInstant(params.from).toISOString();
      const timeMax = nzToInstant(addDays(params.to, 1)).toISOString();
      const events: CalendarEvent[] = [];
      await Promise.all(
        calendars.map(async (cal) => {
          const url = `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(cal.id)}/events?singleEvents=true&orderBy=startTime&maxResults=250&timeMin=${encodeURIComponent(timeMin)}&timeMax=${encodeURIComponent(timeMax)}`;
          const body = z.object({ items: z.array(z.unknown()).default([]) }).parse(await getJson(fetchImpl, url, auth, "Google Calendar"));
          for (const raw of body.items) {
            const parsed = gEventSchema.safeParse(raw);
            if (!parsed.success) continue;
            const ev = transformGoogleEvent(parsed.data, { id: cal.id, name: cal.summary });
            if (ev) events.push(ev);
          }
        }),
      );
      events.sort((a, b) => a.start.localeCompare(b.start));
      return { status: "connected", items: events };
    } catch (err) {
      if (err instanceof UpstreamFailure) return err.response as IntegrationResponse<CalendarEvent>;
      if (err instanceof z.ZodError) return { status: "error", message: "Google Calendar returned data in an unexpected format." };
      return failureFromException(err, "Google Calendar");
    }
  },
};

const GMAIL = "https://gmail.googleapis.com/gmail/v1/users/me";

export const gmailAdapter: ServerAdapter<MailItem, void> = {
  id: "gmail",
  requiredEnv: GOOGLE_ENV,
  isConfigured: (env) => missing(env).length === 0,
  async fetch(env, _params, fetchImpl): Promise<IntegrationResponse<MailItem>> {
    const gaps = missing(env);
    if (gaps.length) return { status: "not_configured", missing: gaps, message: "Google credentials are not configured on the server." };
    try {
      const token = await accessToken(env, fetchImpl);
      const auth = { headers: { Authorization: `Bearer ${token}` } };

      const labels = z
        .object({ labels: z.array(z.object({ id: z.string(), name: z.string() })).default([]) })
        .parse(await getJson(fetchImpl, `${GMAIL}/labels`, auth, "Gmail"));
      const find = (name: string | undefined) => (name ? labels.labels.find((l) => l.name.toLowerCase() === name.toLowerCase())?.id : undefined);
      const followupLabelId = find(env.GMAIL_FOLLOWUP_LABEL ?? "Follow up");
      const travelLabelId = find(env.GMAIL_TRAVEL_LABEL ?? "Travel");

      // The metadata scope does not allow free-text search, so we list by label only.
      const wanted = ["UNREAD", "STARRED", "IMPORTANT", followupLabelId, travelLabelId].filter((x): x is string => Boolean(x));
      const ids = new Set<string>();
      await Promise.all(
        wanted.map(async (label) => {
          const body = z
            .object({ messages: z.array(z.object({ id: z.string() })).default([]) })
            .parse(await getJson(fetchImpl, `${GMAIL}/messages?maxResults=15&labelIds=${encodeURIComponent(label)}`, auth, "Gmail"));
          for (const m of body.messages) ids.add(m.id);
        }),
      );

      const items: MailItem[] = [];
      await Promise.all(
        [...ids].slice(0, 40).map(async (id) => {
          const raw = await getJson(fetchImpl, `${GMAIL}/messages/${id}?format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Date`, auth, "Gmail");
          const parsed = gMessageSchema.safeParse(raw);
          if (parsed.success) items.push(transformMessage(parsed.data, { followupLabelId, travelLabelId }));
        }),
      );
      items.sort((a, b) => b.receivedAt.localeCompare(a.receivedAt));
      return { status: "connected", items, notes: ["Metadata only: message bodies are never read."] };
    } catch (err) {
      if (err instanceof UpstreamFailure) return err.response as IntegrationResponse<MailItem>;
      if (err instanceof z.ZodError) return { status: "error", message: "Gmail returned data in an unexpected format." };
      return failureFromException(err, "Gmail");
    }
  },
};
