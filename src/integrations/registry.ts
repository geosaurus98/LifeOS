import type { IntegrationDescriptor } from "./types";

export const INTEGRATIONS: IntegrationDescriptor[] = [
  {
    id: "github",
    label: "GitHub",
    summary: "Repository inventory, recent commits, issues, pull requests, releases and build status.",
    access: "read-only",
    scopes: ["Fine-grained token: Metadata (read)", "Contents (read)", "Issues (read)", "Pull requests (read)", "Actions (read)"],
    requiredEnv: [],
    optionalEnv: ["GITHUB_TOKEN", "GITHUB_USER"],
    docs: "Works without a token for public repositories (60 requests/hour, no pull request or build detail). Add GITHUB_TOKEN for private repositories and full detail.",
    privacy: "Only repository metadata is fetched. Nothing is written to GitHub.",
  },
  {
    id: "notion",
    label: "Notion",
    summary: "Search authorised pages and surface selected database items as tasks, decisions or projects.",
    access: "read-only",
    scopes: ["Internal integration with 'Read content' capability, shared only with the pages/databases you choose"],
    requiredEnv: ["NOTION_TOKEN"],
    optionalEnv: [],
    docs: "Create an internal integration at notion.so/profile/integrations, share the pages or databases you want with it, then map each database's properties under Connections → Notion mappings.",
    privacy: "Only pages shared with the integration are visible. Notion content is never modified or sent to an AI provider without consent.",
  },
  {
    id: "calendar",
    label: "Google Calendar",
    summary: "Multiple calendars, upcoming events, conflicts and free time, with deep links.",
    access: "read-only",
    scopes: ["https://www.googleapis.com/auth/calendar.calendarlist.readonly", "https://www.googleapis.com/auth/calendar.events.readonly"],
    requiredEnv: ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "GOOGLE_REFRESH_TOKEN"],
    optionalEnv: [],
    docs: "Create an OAuth client (Desktop app) in Google Cloud, then run `node scripts/google-auth.mjs` once to obtain a refresh token.",
    privacy: "Read-only. Event data is cached on this device for offline use.",
  },
  {
    id: "gmail",
    label: "Gmail",
    summary: "Optional overview of unread, starred, important and follow-up messages, with links to the originals.",
    access: "read-only",
    scopes: ["https://www.googleapis.com/auth/gmail.metadata"],
    requiredEnv: ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "GOOGLE_REFRESH_TOKEN"],
    optionalEnv: ["GMAIL_FOLLOWUP_LABEL", "GMAIL_TRAVEL_LABEL"],
    docs: "Uses the metadata-only scope: sender, subject, date, labels and snippet. Message bodies are never read and nothing is ever sent.",
    privacy: "Metadata only. Email-derived text is never sent to an AI provider unless you enable consent in Settings.",
  },
];

export function descriptorFor(id: IntegrationDescriptor["id"]): IntegrationDescriptor {
  const d = INTEGRATIONS.find((i) => i.id === id);
  if (!d) throw new Error(`Unknown integration ${id}`);
  return d;
}
