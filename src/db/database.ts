import Dexie, { type EntityTable } from "dexie";
import type { AppLink, CachedExternal, Decision, Goal, Habit, HabitLog, Project, RepoClassification, Task } from "@/domain/schemas";

export interface KvRow {
  key: string;
  value: unknown;
}

export class LifeOsDatabase extends Dexie {
  tasks!: EntityTable<Task, "id">;
  projects!: EntityTable<Project, "id">;
  goals!: EntityTable<Goal, "id">;
  decisions!: EntityTable<Decision, "id">;
  apps!: EntityTable<AppLink, "id">;
  repoClasses!: EntityTable<RepoClassification, "fullName">;
  habits!: EntityTable<Habit, "id">;
  habitLogs!: EntityTable<HabitLog, "id">;
  external!: EntityTable<CachedExternal, "id">;
  kv!: EntityTable<KvRow, "key">;

  constructor(name = "lifeos") {
    super(name);

    /**
     * Schema history
     *  v1  tasks, projects, goals, decisions, apps, kv
     *  v2  + repoClasses, + external cache; tasks gain externalKey index and the
     *      localOverrides / lastSyncedAt / origin fields (backfilled below).
     *  v3  + indexes for lookups used by search and the weekly review.
     *  v4  + habits and habitLogs (resolutions). New tables only: existing rows need no upgrade.
     * Never edit an existing version; add a new one with an upgrade function.
     */
    this.version(1).stores({
      tasks: "id, status, due, projectId, updatedAt",
      projects: "id, status, updatedAt",
      goals: "id, status, area",
      decisions: "id, status",
      apps: "id, category, favourite",
      kv: "key",
    });

    this.version(2)
      .stores({
        tasks: "id, status, due, projectId, externalKey, updatedAt",
        projects: "id, status, updatedAt",
        goals: "id, status, area",
        decisions: "id, status",
        apps: "id, category, favourite",
        repoClasses: "fullName, status",
        external: "id",
        kv: "key",
      })
      .upgrade(async (tx) => {
        await tx
          .table("tasks")
          .toCollection()
          .modify((t: Record<string, unknown>) => {
            t.externalKey ??= null;
            t.localOverrides ??= [];
            t.lastSyncedAt ??= null;
            t.origin ??= "local";
            t.carriedCount ??= 0;
          });
      });

    this.version(3).stores({
      tasks: "id, status, due, scheduled, projectId, goalId, externalKey, updatedAt, completedAt, origin",
      projects: "id, status, category, updatedAt, origin",
      goals: "id, status, area, origin",
      decisions: "id, status, dueBy, origin",
      apps: "id, category, favourite, lastOpenedAt, origin",
      repoClasses: "fullName, status",
      external: "id",
      kv: "key",
    });

    this.version(4).stores({
      tasks: "id, status, due, scheduled, projectId, goalId, externalKey, updatedAt, completedAt, origin",
      projects: "id, status, category, updatedAt, origin",
      goals: "id, status, area, origin",
      decisions: "id, status, dueBy, origin",
      apps: "id, category, favourite, lastOpenedAt, origin",
      repoClasses: "fullName, status",
      external: "id",
      kv: "key",
      habits: "id, status, goalId, origin",
      habitLogs: "id, habitId, date, origin",
    });
  }
}

let instance: LifeOsDatabase | null = null;

/** The shared browser database. Only call from client code. */
export function getDb(): LifeOsDatabase {
  instance ??= new LifeOsDatabase();
  return instance;
}

export const CORE_TABLES = ["tasks", "projects", "goals", "decisions", "apps", "repoClasses", "habits", "habitLogs"] as const;
export type CoreTable = (typeof CORE_TABLES)[number];
