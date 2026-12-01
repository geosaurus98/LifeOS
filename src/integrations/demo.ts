/**
 * Demonstration data for integrations that are not connected.
 *
 * This is **not** a recording of any real API response. It is hand-written
 * sample content in the same shape the adapters produce, always cached with
 * `provenance.source = "demo"` and always labelled in the UI.
 */
import type { CachedExternal, CalendarEvent, IntegrationId, MailItem, NotionItem, RepoSummary } from "@/domain/schemas";
import { addDays, nzToInstant } from "@/lib/time";

export function demoCalendar(today: string): CalendarEvent[] {
  const ev = (id: string, title: string, day: number, from: string, to: string, extra: Partial<CalendarEvent> = {}): CalendarEvent => ({
    id: `demo:${id}`,
    calendarId: "demo-primary",
    calendarName: "Demo calendar",
    title,
    start: nzToInstant(addDays(today, day), from).toISOString(),
    end: nzToInstant(addDays(today, day), to).toISOString(),
    allDay: false,
    location: null,
    htmlLink: "https://example.com/demo/event",
    sourceTimeZone: "Pacific/Auckland",
    ...extra,
  });
  return [
    ev("standup", "Project check-in", 0, "09:30", "10:00"),
    ev("lecture", "Control systems lecture", 0, "11:00", "13:00", { location: "Engineering Core, Room 201" }),
    ev("clash", "Study group", 0, "12:30", "13:30"),
    ev("gym", "Gym", 0, "17:30", "18:30", { calendarName: "Demo personal" }),
    ev("interview", "Phone screen: graduate role", 1, "10:00", "10:45"),
    ev("hike", "Sunday hike", 3, "08:00", "15:00", { location: "Port Hills", calendarName: "Demo personal" }),
    ev("flight", "Flight to Lima (placeholder)", 75, "00:00", "00:00", { allDay: true, start: nzToInstant(addDays(today, 75)).toISOString(), end: nzToInstant(addDays(today, 76)).toISOString() }),
  ];
}

export function demoRepos(now: Date): RepoSummary[] {
  const ago = (days: number) => new Date(now.getTime() - days * 86_400_000).toISOString();
  const base = { homepage: null, private: false, fork: false, archived: false, latestRelease: null, buildStatus: "none" as const, recentCommits: [], openPullRequests: 0 };
  const r = (name: string, o: Partial<RepoSummary>): RepoSummary => ({
    ...base,
    fullName: `demo-user/${name}`,
    name,
    description: null,
    language: null,
    topics: [],
    htmlUrl: `https://example.com/demo/${name}`,
    pushedAt: null,
    openIssues: 0,
    stars: 0,
    ...o,
  });
  return [
    r("weather-node", { description: "Low-power weather station firmware", language: "C", topics: ["embedded", "agtech"], pushedAt: ago(2), openIssues: 4, openPullRequests: 1, buildStatus: "success", latestRelease: "v0.3.0", recentCommits: [{ sha: "a1b2c3d", message: "Add IMU calibration routine", date: ago(2), url: "https://example.com/demo/weather-node/commit/a1" }, { sha: "e4f5a6b", message: "Fix I2C timeout handling", date: ago(5), url: "https://example.com/demo/weather-node/commit/e4" }] }),
    r("meal-planner", { description: "Local-first meal planning", language: "TypeScript", topics: ["pwa"], pushedAt: ago(9), openIssues: 2, buildStatus: "success", recentCommits: [{ sha: "9c8d7e6", message: "Scale recipes by servings", date: ago(9), url: "https://example.com/demo/meal-planner/commit/9c" }] }),
    r("finance-lab", { description: "Spending analysis and projections", language: "TypeScript", pushedAt: ago(45), openIssues: 7, buildStatus: "failure" }),
    r("robot-arm", { description: "6-DoF arm controller", language: "C++", topics: ["experiment"], pushedAt: ago(120), openIssues: 1 }),
    r("portfolio-site", { description: "Engineering portfolio", language: "TypeScript", pushedAt: ago(200), homepage: "https://example.com/demo/portfolio" }),
    r("old-coursework", { description: "University coursework", language: "Python", archived: true, pushedAt: ago(700) }),
  ];
}

export function demoMail(now: Date): MailItem[] {
  const ago = (hours: number) => new Date(now.getTime() - hours * 3_600_000).toISOString();
  const m = (id: string, from: string, subject: string, snippet: string, hours: number, o: Partial<MailItem>): MailItem => ({
    id: `demo-${id}`, threadId: `demo-t-${id}`, from, subject, snippet, receivedAt: ago(hours), unread: false, starred: false, important: false, kinds: ["other"], webUrl: "https://example.com/demo/mail", ...o,
  });
  return [
    m("1", "Demo Recruiter <recruiter@example.com>", "Interview invitation: Graduate Mechatronics Engineer", "We would like to invite you to a phone screen on …", 3, { unread: true, important: true, kinds: ["unread", "commitment"] }),
    m("2", "Demo Airline <bookings@example.com>", "Booking confirmation: Christchurch → Lima", "Your itinerary and e-ticket are attached …", 30, { starred: true, kinds: ["starred", "travel"] }),
    m("3", "Demo Landlord <landlord@example.com>", "Please confirm inspection time", "Could you let me know which day works …", 52, { unread: true, kinds: ["unread", "followup"] }),
  ];
}

export function demoNotion(today: string, now: Date): NotionItem[] {
  const ago = (days: number) => new Date(now.getTime() - days * 86_400_000).toISOString();
  return [
    { id: "demo-n1", title: "Graduate applications tracker", url: "https://example.com/demo/notion/applications", kind: "page", status: null, done: false, due: null, lastEditedAt: ago(1), mappingId: null },
    { id: "demo-n2", title: "Trip packing list", url: "https://example.com/demo/notion/packing", kind: "page", status: null, done: false, due: null, lastEditedAt: ago(6), mappingId: null },
    { id: "demo-n3", title: "Review RTOS comparison notes", url: "https://example.com/demo/notion/rtos", kind: "tasks", status: "In progress", done: false, due: addDays(today, 4), lastEditedAt: ago(2), mappingId: "demo" },
    { id: "demo-n4", title: "Decide on laptop replacement", url: "https://example.com/demo/notion/laptop", kind: "decisions", status: "Open", done: false, due: addDays(today, 9), lastEditedAt: ago(3), mappingId: "demo" },
  ];
}

export function demoCache(id: IntegrationId, now: Date, today: string): CachedExternal {
  const items: unknown[] = id === "calendar" ? demoCalendar(today) : id === "github" ? demoRepos(now) : id === "gmail" ? demoMail(now) : demoNotion(today, now);
  return { id, provenance: { source: "demo", integration: id, fetchedAt: now.toISOString() }, items };
}
