/**
 * Domain models. Zod schemas are the single source of truth; TypeScript types
 * are inferred from them so that persisted data, imports and API payloads are
 * validated with exactly the same rules.
 *
 * Conventions
 *  - Calendar dates are `YYYY-MM-DD` strings in Pacific/Auckland local time.
 *  - Instants are ISO-8601 UTC strings.
 *  - Every record carries `origin` so local, external and demonstration data
 *    can always be told apart.
 */
import { z } from "zod";

export const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
export const dateString = z.string().regex(ISO_DATE, "Expected YYYY-MM-DD");
export const instant = z.string().refine((v) => !Number.isNaN(Date.parse(v)), "Expected an ISO date-time");

export const originSchema = z.enum(["local", "demo", "external"]);
export type Origin = z.infer<typeof originSchema>;

export const CONTEXTS = ["work", "home", "engineering", "travel", "errands", "finance", "fitness", "social"] as const;
export const contextSchema = z.enum(CONTEXTS);
export type TaskContext = z.infer<typeof contextSchema>;

export const energySchema = z.enum(["low", "medium", "high"]);
export type Energy = z.infer<typeof energySchema>;

export const taskStatusSchema = z.enum(["inbox", "todo", "doing", "done", "cancelled"]);
export type TaskStatus = z.infer<typeof taskStatusSchema>;

export const linkKindSchema = z.enum(["notion", "calendar", "email", "github", "web", "decision", "app"]);
export type LinkKind = z.infer<typeof linkKindSchema>;

export const linkSchema = z.object({
  kind: linkKindSchema,
  url: z.url(),
  label: z.string().max(200).optional(),
});
export type ExternalLink = z.infer<typeof linkSchema>;

export const recurrenceSchema = z.object({
  freq: z.enum(["daily", "weekly", "monthly"]),
  interval: z.number().int().min(1).max(52).default(1),
  /** 1 = Monday … 7 = Sunday. Only used by weekly recurrences. */
  weekdays: z.array(z.number().int().min(1).max(7)).max(7).optional(),
});
export type Recurrence = z.infer<typeof recurrenceSchema>;

export const taskSchema = z.object({
  id: z.string().min(1),
  title: z.string().trim().min(1, "A task needs a title").max(300),
  notes: z.string().max(10_000).default(""),
  status: taskStatusSchema.default("inbox"),
  /** 1 (low) – 4 (critical). */
  importance: z.number().int().min(1).max(4).default(2),
  due: dateString.nullable().default(null),
  scheduled: dateString.nullable().default(null),
  estimateMin: z.number().int().min(1).max(60 * 24).nullable().default(null),
  energy: energySchema.default("medium"),
  context: contextSchema.nullable().default(null),
  projectId: z.string().nullable().default(null),
  goalId: z.string().nullable().default(null),
  dependsOn: z.array(z.string()).default([]),
  recurrence: recurrenceSchema.nullable().default(null),
  links: z.array(linkSchema).default([]),
  /** `source:id` of the external record this task mirrors, used for de-duplication. */
  externalKey: z.string().nullable().default(null),
  /** Fields the user edited locally; external sync will not overwrite these. */
  localOverrides: z.array(z.string()).default([]),
  carriedCount: z.number().int().min(0).default(0),
  completedAt: instant.nullable().default(null),
  createdAt: instant,
  updatedAt: instant,
  origin: originSchema.default("local"),
  lastSyncedAt: instant.nullable().default(null),
});
export type Task = z.infer<typeof taskSchema>;

export const milestoneSchema = z.object({
  id: z.string().min(1),
  title: z.string().trim().min(1).max(200),
  done: z.boolean().default(false),
  due: dateString.nullable().default(null),
  /** Relative weight when computing progress. */
  weight: z.number().min(1).max(10).default(1),
});
export type Milestone = z.infer<typeof milestoneSchema>;

export const projectStatusSchema = z.enum(["idea", "active", "paused", "blocked", "completed", "archived"]);
export type ProjectStatus = z.infer<typeof projectStatusSchema>;

export const PROJECT_CATEGORIES = ["engineering", "career", "finance", "travel", "fitness", "learning", "social", "personal", "agtech"] as const;

export const projectSchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(1, "A project needs a name").max(200),
  description: z.string().max(5_000).default(""),
  category: z.string().max(60).default("personal"),
  status: projectStatusSchema.default("active"),
  importance: z.number().int().min(1).max(4).default(2),
  deadline: dateString.nullable().default(null),
  milestones: z.array(milestoneSchema).default([]),
  blockers: z.array(z.string().max(300)).default([]),
  dependsOnProjectIds: z.array(z.string()).default([]),
  links: z.array(linkSchema).default([]),
  /** GitHub repositories as `owner/name`. */
  repos: z.array(z.string().regex(/^[\w.-]+\/[\w.-]+$/)).default([]),
  notionPageId: z.string().nullable().default(null),
  lastActivityAt: instant,
  createdAt: instant,
  updatedAt: instant,
  origin: originSchema.default("local"),
});
export type Project = z.infer<typeof projectSchema>;

export const GOAL_AREAS = ["career", "finance", "travel", "fitness", "engineering", "learning", "social", "personal"] as const;
export const goalAreaSchema = z.enum(GOAL_AREAS);
export type GoalArea = z.infer<typeof goalAreaSchema>;

export const goalSchema = z.object({
  id: z.string().min(1),
  title: z.string().trim().min(1, "A goal needs a title").max(200),
  description: z.string().max(5_000).default(""),
  area: goalAreaSchema,
  status: z.enum(["active", "achieved", "dropped"]).default("active"),
  targetDate: dateString.nullable().default(null),
  milestones: z.array(milestoneSchema).default([]),
  projectIds: z.array(z.string()).default([]),
  createdAt: instant,
  updatedAt: instant,
  origin: originSchema.default("local"),
});
export type Goal = z.infer<typeof goalSchema>;

export const decisionSchema = z.object({
  id: z.string().min(1),
  title: z.string().trim().min(1, "A decision needs a title").max(300),
  context: z.string().max(5_000).default(""),
  status: z.enum(["open", "decided", "dropped"]).default("open"),
  dueBy: dateString.nullable().default(null),
  outcome: z.string().max(2_000).default(""),
  /** Deep link to the analysis in DecisionLab (LifeOS never re-implements the analysis). */
  decisionLabUrl: z.url().nullable().default(null),
  projectId: z.string().nullable().default(null),
  goalId: z.string().nullable().default(null),
  createdAt: instant,
  updatedAt: instant,
  origin: originSchema.default("local"),
});
export type Decision = z.infer<typeof decisionSchema>;

/* ------------------------------- resolutions ------------------------------ */

export const habitPeriodSchema = z.enum(["week", "month"]);
export type HabitPeriod = z.infer<typeof habitPeriodSchema>;

/** A stretch of days (inclusive) during which a habit is paused. `to: null` means "until I resume". */
export const pauseRangeSchema = z
  .object({ from: dateString, to: dateString.nullable().default(null) })
  .refine((p) => p.to === null || p.to >= p.from, "A pause cannot end before it starts");
export type PauseRange = z.infer<typeof pauseRangeSchema>;

export const habitSchema = z.object({
  id: z.string().min(1),
  title: z.string().trim().min(1, "A habit needs a name").max(120),
  notes: z.string().max(1_000).default(""),
  /** Weeks start on Monday; months are calendar months. */
  period: habitPeriodSchema.default("week"),
  /** Times to log per period. */
  target: z.number().int().min(1).max(100).default(1),
  goalId: z.string().nullable().default(null),
  /** First day the habit counts. Earlier periods are ignored in streaks and yearly totals. */
  startDate: dateString,
  pauses: z.array(pauseRangeSchema).default([]),
  status: z.enum(["active", "archived"]).default("active"),
  createdAt: instant,
  updatedAt: instant,
  origin: originSchema.default("local"),
});
export type Habit = z.infer<typeof habitSchema>;

/** One completion. History lives here, so undo is deleting a row and nothing else is rewritten. */
export const habitLogSchema = z.object({
  id: z.string().min(1),
  habitId: z.string().min(1),
  date: dateString,
  createdAt: instant,
  origin: originSchema.default("local"),
});
export type HabitLog = z.infer<typeof habitLogSchema>;

export const appLinkSchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(1, "An app needs a name").max(100),
  description: z.string().max(300).default(""),
  /** Launch URL. May be empty when the app is only run locally. */
  url: z.union([z.url(), z.literal("")]).default(""),
  icon: z.string().max(8).default("🔗"),
  category: z.string().max(60).default("General"),
  favourite: z.boolean().default(false),
  repo: z.string().regex(/^[\w.-]+\/[\w.-]+$/).nullable().default(null),
  /** Free-text note on how the app exchanges data with LifeOS (e.g. "JSON export"). */
  integration: z.string().max(300).default(""),
  lastOpenedAt: instant.nullable().default(null),
  openCount: z.number().int().min(0).default(0),
  sortOrder: z.number().default(0),
  createdAt: instant,
  updatedAt: instant,
  origin: originSchema.default("local"),
});
export type AppLink = z.infer<typeof appLinkSchema>;

export const repoStatusSchema = z.enum(["active", "inactive", "experimental", "completed", "unclassified"]);
export type RepoStatus = z.infer<typeof repoStatusSchema>;

export const repoClassificationSchema = z.object({
  /** `owner/name` */
  fullName: z.string().regex(/^[\w.-]+\/[\w.-]+$/),
  status: repoStatusSchema,
  priority: z.boolean().default(false),
  category: z.string().max(60).default(""),
  updatedAt: instant,
});
export type RepoClassification = z.infer<typeof repoClassificationSchema>;

/* ------------------------------ dashboard ------------------------------ */

export const DASHBOARD_CARD_IDS = [
  "priorities",
  "calendar",
  "deadlines",
  "resolutions",
  "tasks",
  "projects",
  "attention",
  "decisions",
  "trips",
  "goals",
  "apps",
  "summary",
  "github",
  "mail",
] as const;
export const dashboardCardIdSchema = z.enum(DASHBOARD_CARD_IDS);
export type DashboardCardId = z.infer<typeof dashboardCardIdSchema>;

export const dashboardCardSchema = z.object({
  id: dashboardCardIdSchema,
  visible: z.boolean(),
  size: z.enum(["sm", "md", "lg"]),
  /** Whether the card is shown in focused mode. */
  focus: z.boolean().default(false),
});
export type DashboardCard = z.infer<typeof dashboardCardSchema>;

export const dashboardConfigSchema = z.object({
  version: z.literal(1),
  focusMode: z.boolean().default(false),
  cards: z.array(dashboardCardSchema),
});
export type DashboardConfig = z.infer<typeof dashboardConfigSchema>;

/* ------------------------------ settings ------------------------------- */

export const notionMappingSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1).max(100),
  databaseId: z.string().min(8).max(64),
  kind: z.enum(["tasks", "decisions", "projects"]),
  titleProperty: z.string().min(1),
  statusProperty: z.string().nullable().default(null),
  /** Status values that mean "finished". */
  doneValues: z.array(z.string()).default(["Done", "Complete", "Completed"]),
  dueProperty: z.string().nullable().default(null),
});
export type NotionMapping = z.infer<typeof notionMappingSchema>;

export const settingsSchema = z.object({
  version: z.literal(1),
  timeZone: z.literal("Pacific/Auckland").default("Pacific/Auckland"),
  theme: z.enum(["system", "light", "dark"]).default("system"),
  inactivityDays: z.number().int().min(7).max(365).default(21),
  workdayStart: z.string().regex(/^\d{2}:\d{2}$/).default("08:30"),
  workdayEnd: z.string().regex(/^\d{2}:\d{2}$/).default("17:30"),
  dailyCapacityMin: z.number().int().min(30).max(960).default(360),
  githubUser: z.string().default("geosaurus98"),
  notionMappings: z.array(notionMappingSchema).default([]),
  /** Access key sent to the LifeOS server routes. Stored only on this device. */
  serverAccessKey: z.string().default(""),
  /** Explicit consent to send email-derived content to an AI provider. Off by default. */
  aiConsent: z.object({ mail: z.boolean().default(false), notion: z.boolean().default(false), tasks: z.boolean().default(false) }).default({ mail: false, notion: false, tasks: false }),
  lastBackupAt: instant.nullable().default(null),
});
export type Settings = z.infer<typeof settingsSchema>;

/* --------------------------- external data cache ----------------------- */

export const integrationIdSchema = z.enum(["github", "notion", "calendar", "gmail"]);
export type IntegrationId = z.infer<typeof integrationIdSchema>;

export const provenanceSchema = z.object({
  /** Where the data came from. `demo` data is never live. */
  source: z.enum(["live", "demo"]),
  integration: integrationIdSchema,
  fetchedAt: instant,
});
export type Provenance = z.infer<typeof provenanceSchema>;

export const repoSummarySchema = z.object({
  fullName: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  language: z.string().nullable(),
  topics: z.array(z.string()),
  htmlUrl: z.url(),
  homepage: z.string().nullable(),
  pushedAt: instant.nullable(),
  openIssues: z.number().int().min(0),
  openPullRequests: z.number().int().min(0).nullable(),
  stars: z.number().int().min(0),
  archived: z.boolean(),
  fork: z.boolean(),
  private: z.boolean(),
  latestRelease: z.string().nullable(),
  buildStatus: z.enum(["success", "failure", "running", "none"]),
  recentCommits: z.array(z.object({ sha: z.string(), message: z.string(), date: instant, url: z.url() })).default([]),
});
export type RepoSummary = z.infer<typeof repoSummarySchema>;

export const calendarEventSchema = z.object({
  id: z.string(),
  calendarId: z.string(),
  calendarName: z.string(),
  title: z.string(),
  /** Instants. For all-day events `allDay` is true and the times are midnight NZ. */
  start: instant,
  end: instant,
  allDay: z.boolean().default(false),
  location: z.string().nullable().default(null),
  htmlLink: z.url().nullable().default(null),
  /** Per the source calendar, not necessarily Pacific/Auckland. */
  sourceTimeZone: z.string().nullable().default(null),
});
export type CalendarEvent = z.infer<typeof calendarEventSchema>;

export const mailKindSchema = z.enum(["unread", "starred", "followup", "travel", "commitment", "other"]);
export type MailKind = z.infer<typeof mailKindSchema>;

export const mailItemSchema = z.object({
  id: z.string(),
  threadId: z.string(),
  from: z.string(),
  subject: z.string(),
  snippet: z.string().default(""),
  receivedAt: instant,
  unread: z.boolean(),
  starred: z.boolean(),
  important: z.boolean(),
  kinds: z.array(mailKindSchema),
  webUrl: z.url(),
});
export type MailItem = z.infer<typeof mailItemSchema>;

export const notionItemSchema = z.object({
  id: z.string(),
  title: z.string(),
  url: z.url(),
  kind: z.enum(["page", "tasks", "decisions", "projects"]),
  status: z.string().nullable(),
  done: z.boolean(),
  due: dateString.nullable(),
  lastEditedAt: instant.nullable(),
  mappingId: z.string().nullable(),
});
export type NotionItem = z.infer<typeof notionItemSchema>;

export const externalPayloadSchema = z.discriminatedUnion("integration", [
  z.object({ integration: z.literal("github"), items: z.array(repoSummarySchema) }),
  z.object({ integration: z.literal("calendar"), items: z.array(calendarEventSchema) }),
  z.object({ integration: z.literal("gmail"), items: z.array(mailItemSchema) }),
  z.object({ integration: z.literal("notion"), items: z.array(notionItemSchema) }),
]);

export const cachedExternalSchema = z.object({
  /** `${integration}` — one cache row per integration. */
  id: integrationIdSchema,
  provenance: provenanceSchema,
  items: z.array(z.unknown()),
});
export type CachedExternal = z.infer<typeof cachedExternalSchema>;

/* -------------------------------- backup -------------------------------- */

export const BACKUP_FORMAT = "lifeos-backup";
/**
 * v1  tasks, projects, goals, decisions, apps, repoClasses, settings, dashboard
 * v2  same shape, newer task fields
 * v3  + habits, habitLogs (older files simply have none)
 */
export const BACKUP_VERSION = 3;

export const backupSchema = z.object({
  format: z.literal(BACKUP_FORMAT),
  version: z.number().int().min(1),
  exportedAt: instant,
  /** True when the backup includes demonstration records. */
  includesDemo: z.boolean().default(false),
  data: z.object({
    tasks: z.array(z.unknown()).default([]),
    projects: z.array(z.unknown()).default([]),
    goals: z.array(z.unknown()).default([]),
    decisions: z.array(z.unknown()).default([]),
    apps: z.array(z.unknown()).default([]),
    repoClasses: z.array(z.unknown()).default([]),
    habits: z.array(z.unknown()).default([]),
    habitLogs: z.array(z.unknown()).default([]),
    settings: z.unknown().optional(),
    dashboard: z.unknown().optional(),
  }),
});
export type Backup = z.infer<typeof backupSchema>;
