/**
 * Local persistence operations. Everything is validated with the domain schemas
 * before it is written, and activity timestamps are kept consistent here so the
 * UI never has to remember to do it.
 */
import {
  appLinkSchema,
  dashboardConfigSchema,
  decisionSchema,
  goalSchema,
  projectSchema,
  repoClassificationSchema,
  settingsSchema,
  taskSchema,
  type AppLink,
  type CachedExternal,
  type DashboardConfig,
  type Decision,
  type Goal,
  type IntegrationId,
  type Project,
  type RepoClassification,
  type RepoStatus,
  type Settings,
  type Task,
} from "@/domain/schemas";
import { defaultDashboard, normaliseDashboard } from "@/engine/dashboard";
import { completeTask } from "@/engine/recurrence";
import { planExternalTaskSync, type IncomingTask, type SyncPlan } from "@/engine/sync";
import { newId, nowIso } from "@/lib/id";
import { nzDate } from "@/lib/time";
import type { ImportedDecision } from "@/integrations/imports/decisionlab";
import { formLabSnapshotSchema, type FormLabSnapshot } from "@/integrations/imports/formlab";
import { getDb, type LifeOsDatabase } from "./database";
import { STARTER_APPS } from "./starter";

type Db = LifeOsDatabase;

/* --------------------------------- tasks --------------------------------- */

export type TaskInput = Partial<Omit<Task, "id" | "createdAt" | "updatedAt">> & { title: string };

export async function createTask(input: TaskInput, db: Db = getDb()): Promise<Task> {
  const now = nowIso();
  const task = taskSchema.parse({ ...input, id: newId("t"), createdAt: now, updatedAt: now });
  await db.transaction("rw", db.tasks, db.projects, async () => {
    await db.tasks.add(task);
    if (task.projectId) await touchProject(task.projectId, db);
  });
  return task;
}

export async function updateTask(id: string, patch: Partial<Omit<Task, "id" | "createdAt">>, db: Db = getDb()): Promise<Task> {
  return db.transaction("rw", db.tasks, db.projects, async () => {
    const cur = await db.tasks.get(id);
    if (!cur) throw new Error(`Task ${id} not found`);
    const next = taskSchema.parse({ ...cur, ...patch, updatedAt: nowIso() });
    await db.tasks.put(next);
    if (next.projectId) await touchProject(next.projectId, db);
    return next;
  });
}

export async function completeTaskById(id: string, db: Db = getDb()): Promise<{ next: Task | null }> {
  return db.transaction("rw", db.tasks, db.projects, async () => {
    const cur = await db.tasks.get(id);
    if (!cur) throw new Error(`Task ${id} not found`);
    const { completed, next } = completeTask(cur, nowIso(), nzDate(), () => newId("t"));
    await db.tasks.put(completed);
    if (next) await db.tasks.add(taskSchema.parse(next));
    if (cur.projectId) await touchProject(cur.projectId, db);
    return { next };
  });
}

export async function reopenTask(id: string, db: Db = getDb()): Promise<void> {
  await updateTask(id, { status: "todo", completedAt: null }, db);
}

export async function deleteTask(id: string, db: Db = getDb()): Promise<void> {
  await db.transaction("rw", db.tasks, async () => {
    await db.tasks.delete(id);
    // Remove dangling dependencies.
    await db.tasks
      .filter((t) => t.dependsOn.includes(id))
      .modify((t) => {
        t.dependsOn = t.dependsOn.filter((d) => d !== id);
      });
  });
}

export async function applyExternalTasks(incoming: readonly IncomingTask[], db: Db = getDb()): Promise<SyncPlan> {
  return db.transaction("rw", db.tasks, async () => {
    const existing = await db.tasks.toArray();
    const plan = planExternalTaskSync(existing, incoming, nowIso(), () => newId("t"));
    if (plan.inserts.length) await db.tasks.bulkAdd(plan.inserts.map((t) => taskSchema.parse(t)));
    if (plan.updates.length) await db.tasks.bulkPut(plan.updates.map((t) => taskSchema.parse(t)));
    return plan;
  });
}

/* -------------------------------- projects -------------------------------- */

export type ProjectInput = Partial<Omit<Project, "id" | "createdAt" | "updatedAt" | "lastActivityAt">> & { name: string };

export async function createProject(input: ProjectInput, db: Db = getDb()): Promise<Project> {
  const now = nowIso();
  const project = projectSchema.parse({ ...input, id: newId("p"), createdAt: now, updatedAt: now, lastActivityAt: now });
  await db.projects.add(project);
  return project;
}

export async function updateProject(id: string, patch: Partial<Omit<Project, "id" | "createdAt">>, db: Db = getDb()): Promise<Project> {
  const cur = await db.projects.get(id);
  if (!cur) throw new Error(`Project ${id} not found`);
  const now = nowIso();
  const next = projectSchema.parse({ ...cur, ...patch, updatedAt: now, lastActivityAt: patch.lastActivityAt ?? now });
  await db.projects.put(next);
  return next;
}

/** Record activity on a project (task changes, milestone progress). */
export async function touchProject(id: string, db: Db = getDb()): Promise<void> {
  const now = nowIso();
  await db.projects.where("id").equals(id).modify({ lastActivityAt: now });
}

export async function deleteProject(id: string, db: Db = getDb()): Promise<void> {
  await db.transaction("rw", [db.projects, db.tasks, db.goals, db.decisions], async () => {
    await db.projects.delete(id);
    await db.tasks.where("projectId").equals(id).modify({ projectId: null });
    await db.decisions.filter((d) => d.projectId === id).modify({ projectId: null });
    await db.goals.filter((g) => g.projectIds.includes(id)).modify((g) => {
      g.projectIds = g.projectIds.filter((p) => p !== id);
    });
  });
}

/* ---------------------------------- goals --------------------------------- */

export type GoalInput = Partial<Omit<Goal, "id" | "createdAt" | "updatedAt">> & Pick<Goal, "title" | "area">;

export async function createGoal(input: GoalInput, db: Db = getDb()): Promise<Goal> {
  const now = nowIso();
  const goal = goalSchema.parse({ ...input, id: newId("g"), createdAt: now, updatedAt: now });
  await db.goals.add(goal);
  return goal;
}

export async function updateGoal(id: string, patch: Partial<Omit<Goal, "id" | "createdAt">>, db: Db = getDb()): Promise<Goal> {
  const cur = await db.goals.get(id);
  if (!cur) throw new Error(`Goal ${id} not found`);
  const next = goalSchema.parse({ ...cur, ...patch, updatedAt: nowIso() });
  await db.goals.put(next);
  return next;
}

export async function deleteGoal(id: string, db: Db = getDb()): Promise<void> {
  await db.transaction("rw", [db.goals, db.tasks, db.decisions], async () => {
    await db.goals.delete(id);
    await db.tasks.where("goalId").equals(id).modify({ goalId: null });
    await db.decisions.filter((d) => d.goalId === id).modify({ goalId: null });
  });
}

/* -------------------------------- decisions ------------------------------- */

export type DecisionInput = Partial<Omit<Decision, "id" | "createdAt" | "updatedAt">> & { title: string };

export async function createDecision(input: DecisionInput, db: Db = getDb()): Promise<Decision> {
  const now = nowIso();
  const decision = decisionSchema.parse({ ...input, id: newId("d"), createdAt: now, updatedAt: now });
  await db.decisions.add(decision);
  return decision;
}

export async function updateDecision(id: string, patch: Partial<Omit<Decision, "id" | "createdAt">>, db: Db = getDb()): Promise<Decision> {
  const cur = await db.decisions.get(id);
  if (!cur) throw new Error(`Decision ${id} not found`);
  const next = decisionSchema.parse({ ...cur, ...patch, updatedAt: nowIso() });
  await db.decisions.put(next);
  return next;
}

export async function deleteDecision(id: string, db: Db = getDb()): Promise<void> {
  await db.decisions.delete(id);
}

/* ---------------------------------- apps ---------------------------------- */

export type AppInput = Partial<Omit<AppLink, "id" | "createdAt" | "updatedAt">> & { name: string };

export async function createApp(input: AppInput, db: Db = getDb()): Promise<AppLink> {
  const now = nowIso();
  const count = await db.apps.count();
  const app = appLinkSchema.parse({ sortOrder: count, ...input, id: newId("a"), createdAt: now, updatedAt: now });
  await db.apps.add(app);
  return app;
}

export async function updateApp(id: string, patch: Partial<Omit<AppLink, "id" | "createdAt">>, db: Db = getDb()): Promise<AppLink> {
  const cur = await db.apps.get(id);
  if (!cur) throw new Error(`App ${id} not found`);
  const next = appLinkSchema.parse({ ...cur, ...patch, updatedAt: nowIso() });
  await db.apps.put(next);
  return next;
}

export async function deleteApp(id: string, db: Db = getDb()): Promise<void> {
  await db.apps.delete(id);
}

export async function recordAppOpened(id: string, db: Db = getDb()): Promise<void> {
  await db.apps
    .where("id")
    .equals(id)
    .modify((a) => {
      a.lastOpenedAt = nowIso();
      a.openCount += 1;
    });
}

/* ------------------------------ repo classes ------------------------------ */

export async function classifyRepo(fullName: string, patch: { status?: RepoStatus; priority?: boolean; category?: string }, db: Db = getDb()): Promise<RepoClassification> {
  const cur = await db.repoClasses.get(fullName);
  const next = repoClassificationSchema.parse({
    status: "unclassified",
    priority: false,
    category: "",
    ...cur,
    ...patch,
    fullName,
    updatedAt: nowIso(),
  });
  await db.repoClasses.put(next);
  return next;
}

/* --------------------------- settings & dashboard -------------------------- */

const SETTINGS_KEY = "settings";
const DASHBOARD_KEY = "dashboard";
const INIT_KEY = "initialised";

export async function getSettings(db: Db = getDb()): Promise<Settings> {
  const row = await db.kv.get(SETTINGS_KEY);
  const parsed = settingsSchema.safeParse(row?.value ?? { version: 1 });
  return parsed.success ? parsed.data : settingsSchema.parse({ version: 1 });
}

export async function saveSettings(patch: Partial<Settings>, db: Db = getDb()): Promise<Settings> {
  const next = settingsSchema.parse({ ...(await getSettings(db)), ...patch });
  await db.kv.put({ key: SETTINGS_KEY, value: next });
  return next;
}

export async function getDashboard(db: Db = getDb()): Promise<DashboardConfig> {
  const row = await db.kv.get(DASHBOARD_KEY);
  return row ? normaliseDashboard(row.value) : defaultDashboard();
}

export async function saveDashboard(config: DashboardConfig, db: Db = getDb()): Promise<void> {
  await db.kv.put({ key: DASHBOARD_KEY, value: dashboardConfigSchema.parse(config) });
}

/* ----------------------------- external cache ----------------------------- */

export async function cacheExternal(entry: CachedExternal, db: Db = getDb()): Promise<void> {
  await db.external.put(entry);
}

export async function getCachedExternal(id: IntegrationId, db: Db = getDb()): Promise<CachedExternal | undefined> {
  return db.external.get(id);
}

export async function clearExternal(id: IntegrationId, db: Db = getDb()): Promise<void> {
  await db.external.delete(id);
}

/* ------------------------------ first-run setup ---------------------------- */

/** Seed the launcher with the user's existing apps the first time LifeOS opens. Idempotent. */
export async function ensureInitialised(db: Db = getDb()): Promise<void> {
  await db.transaction("rw", [db.kv, db.apps], async () => {
    if (await db.kv.get(INIT_KEY)) return;
    const now = nowIso();
    await db.apps.bulkAdd(
      STARTER_APPS.map((a, i) =>
        appLinkSchema.parse({ ...a, id: newId("a"), sortOrder: i, createdAt: now, updatedAt: now, origin: "local" }),
      ),
    );
    await db.kv.put({ key: INIT_KEY, value: now });
  });
}

/** Remove every record created by the demonstration workspace. User-created data is untouched. */
export async function clearDemoData(db: Db = getDb()): Promise<number> {
  return db.transaction("rw", [db.tasks, db.projects, db.goals, db.decisions, db.apps, db.external], async () => {
    let n = 0;
    for (const table of [db.tasks, db.projects, db.goals, db.decisions, db.apps] as const) {
      n += await (table as unknown as typeof db.tasks).where("origin").equals("demo").delete();
    }
    const demoCaches = await db.external.filter((c) => c.provenance.source === "demo").primaryKeys();
    await db.external.bulkDelete(demoCaches);
    n += demoCaches.length;
    return n;
  });
}

export async function hasDemoData(db: Db = getDb()): Promise<boolean> {
  const [t, p, c] = await Promise.all([
    db.tasks.where("origin").equals("demo").count(),
    db.projects.where("origin").equals("demo").count(),
    db.external.filter((x) => x.provenance.source === "demo").count(),
  ]);
  return t + p + c > 0;
}

/* --------------------------------- imports -------------------------------- */

export interface DecisionImportResult {
  added: number;
  alreadyPresent: number;
}

/**
 * Add DecisionLab decisions that are still being considered as open LifeOS
 * decisions. Idempotent: records are matched by `externalKey`, existing ones
 * are never modified (your edits win), and nothing is ever deleted.
 */
export async function importDecisionLabDecisions(items: readonly ImportedDecision[], decisionLabUrl: string | null, db: Db = getDb()): Promise<DecisionImportResult> {
  return db.transaction("rw", db.decisions, async () => {
    const existing = new Set((await db.decisions.toArray()).map((d) => d.externalKey).filter(Boolean));
    const now = nowIso();
    const fresh = items.filter((i, idx) => !existing.has(i.externalKey) && items.findIndex((x) => x.externalKey === i.externalKey) === idx);
    await db.decisions.bulkAdd(
      fresh.map((i) => decisionSchema.parse({ id: newId("d"), title: i.title, status: "open", externalKey: i.externalKey, decisionLabUrl, createdAt: now, updatedAt: now, origin: "external" })),
    );
    return { added: fresh.length, alreadyPresent: items.length - fresh.length };
  });
}

export async function saveFormLabSnapshot(snapshot: FormLabSnapshot, db: Db = getDb()): Promise<void> {
  await db.kv.put({ key: "snapshot:formlab", value: formLabSnapshotSchema.parse(snapshot) });
}

export async function getFormLabSnapshot(db: Db = getDb()): Promise<FormLabSnapshot | null> {
  const row = await db.kv.get("snapshot:formlab");
  const p = formLabSnapshotSchema.safeParse(row?.value);
  return p.success ? p.data : null;
}

export async function clearFormLabSnapshot(db: Db = getDb()): Promise<void> {
  await db.kv.delete("snapshot:formlab");
}
