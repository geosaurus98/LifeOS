import { beforeEach, describe, expect, it, vi } from "vitest";
import { githubAdapter } from "@/server/github";
import { accessToken, calendarAdapter, clearTokenCache, gmailAdapter } from "@/server/google";
import { notionAdapter } from "@/server/notion";
import { failureFromHttp } from "@/server/errors";
import { transformRepo, ghRepoSchema, suggestRepoStatus, effectiveRepoStatus, buildStatusFromRuns } from "@/integrations/transforms/github";
import { classifyMail, transformMessage } from "@/integrations/transforms/gmail";
import { transformMappedPage, transformSearchHit, notionPageSchema } from "@/integrations/transforms/notion";
import { notionMappingSchema, repoSummarySchema, calendarEventSchema, mailItemSchema, notionItemSchema } from "@/domain/schemas";
import { demoCalendar, demoMail, demoNotion, demoRepos } from "@/integrations/demo";
import { TODAY } from "./helpers";

const json = (body: unknown, init: ResponseInit = {}) => new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" }, ...init });
type Route = (url: string, init?: RequestInit) => Response | Promise<Response>;
function mockFetch(routes: [RegExp, Route][]) {
  return vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const hit = routes.find(([re]) => re.test(url));
    if (!hit) return new Response("not mocked: " + url, { status: 500 });
    return hit[1](url, init);
  }) as unknown as typeof fetch;
}

const rawRepo = { full_name: "me/app", name: "app", description: "An app", language: "TypeScript", topics: ["pwa"], html_url: "https://github.com/me/app", homepage: "https://me.github.io/app/", pushed_at: "2026-11-28T00:00:00Z", open_issues_count: 5, stargazers_count: 2, archived: false, fork: false, private: false };

describe("GitHub transformation", () => {
  it("separates pull requests from issues when the PR count is known", () => {
    const repo = transformRepo(ghRepoSchema.parse(rawRepo), { openPullRequests: 2, latestRelease: "v1", buildStatus: "success" });
    expect(repo).toMatchObject({ fullName: "me/app", openIssues: 3, openPullRequests: 2, latestRelease: "v1", buildStatus: "success", homepage: "https://me.github.io/app/" });
    expect(transformRepo(ghRepoSchema.parse(rawRepo)).openPullRequests).toBeNull();
  });
  it("rejects non-http homepages and validates output", () => {
    expect(transformRepo(ghRepoSchema.parse({ ...rawRepo, homepage: "javascript:alert(1)" })).homepage).toBeNull();
    expect(() => ghRepoSchema.parse({ name: "x" })).toThrow();
  });
  it("maps workflow runs to a build status", () => {
    expect(buildStatusFromRuns({ workflow_runs: [] })).toBe("none");
    expect(buildStatusFromRuns({ workflow_runs: [{ status: "in_progress", conclusion: null }] })).toBe("running");
    expect(buildStatusFromRuns({ workflow_runs: [{ status: "completed", conclusion: "success" }] })).toBe("success");
    expect(buildStatusFromRuns({ workflow_runs: [{ status: "completed", conclusion: "failure" }] })).toBe("failure");
  });
  it("only suggests a status; a manual classification always wins", () => {
    const repo = repoSummarySchema.parse(transformRepo(ghRepoSchema.parse(rawRepo)));
    expect(suggestRepoStatus(repo, TODAY)).toBe("active");
    expect(suggestRepoStatus({ ...repo, pushedAt: "2026-01-01T00:00:00Z" }, TODAY)).toBe("inactive");
    expect(suggestRepoStatus({ ...repo, archived: true }, TODAY)).toBe("completed");
    expect(suggestRepoStatus({ ...repo, topics: ["experiment"] }, TODAY)).toBe("experimental");
    expect(effectiveRepoStatus(repo, "completed", TODAY)).toEqual({ status: "completed", source: "manual" });
    expect(effectiveRepoStatus(repo, undefined, TODAY)).toEqual({ status: "active", source: "suggested" });
    expect(effectiveRepoStatus(repo, "unclassified", TODAY).source).toBe("suggested");
  });
});

describe("GitHub adapter", () => {
  it("works unauthenticated for public repositories and says so", async () => {
    const f = mockFetch([[/api\.github\.com\/users\/geosaurus98\/repos/, () => json([rawRepo])]]);
    const res = await githubAdapter.fetch({}, undefined, f);
    expect(res.status).toBe("connected");
    expect(res.items).toHaveLength(1);
    expect(res.notes?.[0]).toMatch(/Public repositories only/);
    const [, init] = (f as unknown as ReturnType<typeof vi.fn>).mock.calls[0]!;
    expect((init as RequestInit).headers).not.toHaveProperty("Authorization");
  });

  it("with a token, adds PRs, releases, builds and commits, tolerating missing releases", async () => {
    const f = mockFetch([
      [/user\/repos/, () => json([rawRepo])],
      [/commits\?per_page=3/, () => json([{ sha: "abc", html_url: "https://github.com/me/app/commit/abc", commit: { message: "Fix bug\n\nlong body", author: { date: "2026-11-28T00:00:00Z" } } }])],
      [/pulls\?state=open/, () => json([{}, {}])],
      [/releases\/latest/, () => new Response("{}", { status: 404 })],
      [/actions\/runs/, () => json({ workflow_runs: [{ status: "completed", conclusion: "success" }] })],
    ]);
    const res = await githubAdapter.fetch({ GITHUB_TOKEN: "ghp_test" }, undefined, f);
    expect(res.status).toBe("connected");
    expect(res.items?.[0]).toMatchObject({ openPullRequests: 2, openIssues: 3, latestRelease: null, buildStatus: "success" });
    expect(res.items?.[0]?.recentCommits[0]?.message).toBe("Fix bug");
    const auth = ((f as unknown as ReturnType<typeof vi.fn>).mock.calls[0]![1] as RequestInit).headers as Record<string, string>;
    expect(auth.Authorization).toBe("Bearer ghp_test");
  });

  it("reports expired tokens, rate limits and outages distinctly", async () => {
    expect((await githubAdapter.fetch({ GITHUB_TOKEN: "x" }, undefined, mockFetch([[/./, () => new Response("{}", { status: 401 })]]))).status).toBe("expired");
    const rl = await githubAdapter.fetch({}, undefined, mockFetch([[/./, () => new Response("{}", { status: 403, headers: { "x-ratelimit-remaining": "0", "x-ratelimit-reset": String(Math.floor(Date.now() / 1000) + 120) } })]]));
    expect(rl.status).toBe("rate_limited");
    expect(rl.retryAfterSec).toBeGreaterThan(60);
    expect((await githubAdapter.fetch({}, undefined, mockFetch([[/./, () => new Response("down", { status: 503 })]]))).status).toBe("unavailable");
    const net = await githubAdapter.fetch({}, undefined, (async () => { throw new TypeError("fetch failed"); }) as typeof fetch);
    expect(net.status).toBe("unavailable");
  });

  it("does not hide a rate limit hit while fetching optional detail", async () => {
    const f = mockFetch([[/user\/repos/, () => json([rawRepo])], [/./, () => new Response("{}", { status: 429, headers: { "retry-after": "30" } })]]);
    const res = await githubAdapter.fetch({ GITHUB_TOKEN: "x" }, undefined, f);
    expect(res).toMatchObject({ status: "rate_limited", retryAfterSec: 30 });
  });

  it("rejects malformed upstream data instead of guessing", async () => {
    const res = await githubAdapter.fetch({}, undefined, mockFetch([[/./, () => json([{ nope: true }])]]));
    expect(res.status).toBe("error");
  });
});

describe("HTTP failure mapping", () => {
  it("maps statuses to connection states", () => {
    const h = new Headers();
    expect(failureFromHttp(401, h, "X").status).toBe("expired");
    expect(failureFromHttp(429, new Headers({ "retry-after": "10" }), "X")).toMatchObject({ status: "rate_limited", retryAfterSec: 10 });
    expect(failureFromHttp(403, h, "X").status).toBe("error");
    expect(failureFromHttp(404, h, "X").status).toBe("error");
    expect(failureFromHttp(502, h, "X").status).toBe("unavailable");
  });
});

const GOOGLE_ENV = { GOOGLE_CLIENT_ID: "id", GOOGLE_CLIENT_SECRET: "secret", GOOGLE_REFRESH_TOKEN: "refresh" };
const tokenRoute: [RegExp, Route] = [/oauth2\.googleapis\.com\/token/, () => json({ access_token: "at-1", expires_in: 3600 })];

describe("Google adapters", () => {
  beforeEach(() => clearTokenCache());

  it("report missing configuration by name, without calling the network", async () => {
    const f = vi.fn() as unknown as typeof fetch;
    const res = await calendarAdapter.fetch({}, { from: "2026-12-01", to: "2026-12-31" }, f);
    expect(res).toMatchObject({ status: "not_configured", missing: ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "GOOGLE_REFRESH_TOKEN"] });
    expect(f).not.toHaveBeenCalled();
    expect(gmailAdapter.isConfigured(GOOGLE_ENV)).toBe(true);
  });

  it("caches the access token and refreshes it after expiry", async () => {
    const f = mockFetch([tokenRoute]);
    await accessToken(GOOGLE_ENV, f, 0);
    await accessToken(GOOGLE_ENV, f, 1000);
    expect((f as unknown as ReturnType<typeof vi.fn>).mock.calls).toHaveLength(1);
    await accessToken(GOOGLE_ENV, f, 4_000_000);
    expect((f as unknown as ReturnType<typeof vi.fn>).mock.calls).toHaveLength(2);
  });

  it("treats a revoked refresh token as expired", async () => {
    const res = await calendarAdapter.fetch(GOOGLE_ENV, { from: "2026-12-01", to: "2026-12-31" }, mockFetch([[/token/, () => json({ error: "invalid_grant" }, { status: 400 })]]));
    expect(res.status).toBe("expired");
    expect(res.message).toMatch(/google-auth/);
  });

  it("fetches events from every selected calendar, converting to instants and skipping bad rows", async () => {
    const f = mockFetch([
      tokenRoute,
      [/calendarList/, () => json({ items: [{ id: "primary", summary: "Me" }, { id: "work", summary: "Uni", selected: true }, { id: "hidden", summary: "Hidden", selected: false }] })],
      [/calendars\/primary\/events/, () => json({ items: [{ id: "e1", summary: "Standup", start: { dateTime: "2026-12-01T09:30:00+13:00" }, end: { dateTime: "2026-12-01T10:00:00+13:00" }, htmlLink: "https://calendar.google.com/e1" }, { bogus: true }] })],
      [/calendars\/work\/events/, () => json({ items: [{ id: "e2", summary: "Lecture", start: { dateTime: "2026-12-01T11:00:00+13:00" }, end: { dateTime: "2026-12-01T13:00:00+13:00" } }] })],
    ]);
    const res = await calendarAdapter.fetch(GOOGLE_ENV, { from: "2026-12-01", to: "2026-12-07" }, f);
    expect(res.status).toBe("connected");
    expect(res.items?.map((e) => [e.title, e.calendarName])).toEqual([["Standup", "Me"], ["Lecture", "Uni"]]);
    const calls = (f as unknown as ReturnType<typeof vi.fn>).mock.calls.map((c) => String(c[0]));
    expect(calls.some((u) => u.includes("hidden"))).toBe(false);
    expect(calls.find((u) => u.includes("calendars/primary/events"))).toContain("timeMin=2026-11-30T11%3A00%3A00.000Z");
    // Read-only: only GET (and the token POST).
    expect((f as unknown as ReturnType<typeof vi.fn>).mock.calls.every((c) => !(c[1] as RequestInit | undefined)?.method || (c[1] as RequestInit).method === "POST" && String(c[0]).includes("oauth2"))).toBe(true);
  });

  it("reads Gmail metadata only and de-duplicates messages across labels", async () => {
    const msg = (id: string, labels: string[], subject: string) => ({ id, threadId: `t${id}`, labelIds: labels, snippet: "Your itinerary", internalDate: "1764547200000", payload: { headers: [{ name: "From", value: "Air <a@example.com>" }, { name: "Subject", value: subject }] } });
    const f = mockFetch([
      tokenRoute,
      [/gmail\/v1\/users\/me\/labels/, () => json({ labels: [{ id: "Label_1", name: "Follow up" }] })],
      [/messages\?maxResults=15&labelIds=UNREAD/, () => json({ messages: [{ id: "1" }] })],
      [/messages\?maxResults=15&labelIds=STARRED/, () => json({ messages: [{ id: "1" }, { id: "2" }] })],
      [/messages\?maxResults=15&labelIds=IMPORTANT/, () => json({})],
      [/messages\?maxResults=15&labelIds=Label_1/, () => json({ messages: [{ id: "3" }] })],
      [/messages\/1\?/, () => json(msg("1", ["UNREAD", "STARRED"], "Booking confirmation"))],
      [/messages\/2\?/, () => json(msg("2", ["STARRED"], "Hello"))],
      [/messages\/3\?/, () => json(msg("3", ["Label_1"], "Please reply"))],
    ]);
    const res = await gmailAdapter.fetch(GOOGLE_ENV, undefined, f);
    expect(res.status).toBe("connected");
    expect(res.items).toHaveLength(3);
    const urls = (f as unknown as ReturnType<typeof vi.fn>).mock.calls.map((c) => String(c[0]));
    expect(urls.filter((u) => /messages\/\d/.test(u)).every((u) => u.includes("format=metadata"))).toBe(true);
    expect(urls.some((u) => u.includes("format=full") || u.includes("format=raw") || u.includes("/send"))).toBe(false);
    expect(res.items?.find((m) => m.id === "1")?.kinds).toEqual(expect.arrayContaining(["unread", "starred", "travel"]));
    expect(res.items?.find((m) => m.id === "3")?.kinds).toContain("followup");
  });
});

describe("Gmail classification", () => {
  it("is deterministic and metadata based", () => {
    const flags = { unread: false, starred: false, followup: false, travelLabel: false };
    expect(classifyMail("Your e-ticket and itinerary", "", flags)).toContain("travel");
    expect(classifyMail("Interview invitation", "", flags)).toContain("commitment");
    expect(classifyMail("Weekly newsletter", "", flags)).toEqual(["other"]);
    expect(classifyMail("Hi", "", { ...flags, travelLabel: true })).toContain("travel");
  });
  it("tolerates missing headers and links to the original thread", () => {
    const m = mailItemSchema.parse(transformMessage({ id: "1", threadId: "abc", labelIds: [], snippet: "", payload: { headers: [] } }, {}));
    expect(m).toMatchObject({ subject: "(No subject)", from: "Unknown sender", webUrl: "https://mail.google.com/mail/u/0/#all/abc" });
  });
});

describe("Notion transformation and adapter", () => {
  const mapping = notionMappingSchema.parse({ id: "m1", label: "Tasks", databaseId: "12345678abcd", kind: "tasks", titleProperty: "Name", statusProperty: "Status", dueProperty: "Due", doneValues: ["Done"] });
  const page = (props: Record<string, unknown>, extra = {}) => notionPageSchema.parse({ id: "p1", url: "https://www.notion.so/p1", last_edited_time: "2026-11-30T00:00:00.000Z", properties: props, ...extra });
  const title = (t: string) => ({ type: "title", title: [{ plain_text: t }] });

  it("applies the user's property mapping, whatever the workspace structure", () => {
    const item = transformMappedPage(page({ Name: title("Write report"), Status: { type: "status", status: { name: "Done" } }, Due: { type: "date", date: { start: "2026-12-10" } } }), mapping);
    expect(notionItemSchema.parse(item)).toMatchObject({ title: "Write report", done: true, due: "2026-12-10", status: "Done", kind: "tasks" });
  });
  it("supports select and checkbox status and converts date-times to NZ dates", () => {
    expect(transformMappedPage(page({ Name: title("A"), Status: { type: "select", select: { name: "Doing" } } }), mapping)?.done).toBe(false);
    expect(transformMappedPage(page({ Name: title("B"), Status: { type: "checkbox", checkbox: true } }), mapping)?.done).toBe(true);
    expect(transformMappedPage(page({ Name: title("C"), Due: { type: "date", date: { start: "2026-12-10T20:00:00.000Z" } } }), mapping)?.due).toBe("2026-12-11");
  });
  it("falls back gracefully when mapped properties are missing and skips archived pages", () => {
    expect(transformMappedPage(page({}), mapping)).toMatchObject({ title: "Untitled", done: false, due: null });
    expect(transformMappedPage(page({ Name: title("x") }, { archived: true }), mapping)).toBeNull();
    expect(transformSearchHit(page({ Anything: title("Found by title type") }))?.title).toBe("Found by title type");
  });

  it("requires a token, sends read-only requests and handles an unshared database", async () => {
    expect(await notionAdapter.fetch({}, { action: "search", query: "" }, vi.fn() as unknown as typeof fetch)).toMatchObject({ status: "not_configured", missing: ["NOTION_TOKEN"] });
    const f = mockFetch([[/databases\/12345678abcd\/query/, () => json({ results: [{ id: "p1", url: "https://www.notion.so/p1", properties: { Name: title("Task") } }, { junk: 1 }] })], [/search/, () => json({ results: [] })]]);
    const ok = await notionAdapter.fetch({ NOTION_TOKEN: "secret_x" }, { action: "database", mapping }, f);
    expect(ok.items).toHaveLength(1);
    const init = (f as unknown as ReturnType<typeof vi.fn>).mock.calls[0]![1] as RequestInit;
    expect((init.headers as Record<string, string>)["Notion-Version"]).toBe("2022-06-28");
    const missing = await notionAdapter.fetch({ NOTION_TOKEN: "x" }, { action: "database", mapping }, mockFetch([[/./, () => json({ object: "error" }, { status: 404 })]]));
    expect(missing.status).toBe("error");
    expect(missing.message).toMatch(/shared/);
    expect((await notionAdapter.fetch({ NOTION_TOKEN: "x" }, { action: "search", query: "q" }, mockFetch([[/./, () => new Response("{}", { status: 429, headers: { "retry-after": "5" } })]]))).status).toBe("rate_limited");
  });
});

describe("demonstration integration data", () => {
  it("is schema-valid and clearly not a real account", () => {
    const now = new Date("2026-12-01T00:00:00Z");
    for (const e of demoCalendar(TODAY)) calendarEventSchema.parse(e);
    for (const r of demoRepos(now)) { repoSummarySchema.parse(r); expect(r.fullName.startsWith("demo-user/")).toBe(true); }
    for (const m of demoMail(now)) mailItemSchema.parse(m);
    for (const n of demoNotion(TODAY, now)) notionItemSchema.parse(n);
  });
});
