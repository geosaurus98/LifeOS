/**
 * Backup and restoration.
 *
 * - Backups are plain JSON, validated on the way in with the domain schemas.
 * - Demonstration records are excluded unless explicitly requested.
 * - Secrets (the server access key) and cached external data are never exported.
 * - Restoring is atomic: it either fully applies or leaves the database untouched.
 * - Older backup versions are accepted and upgraded by schema defaults.
 */
import { z } from "zod";
import {
  appLinkSchema,
  BACKUP_FORMAT,
  BACKUP_VERSION,
  backupSchema,
  dashboardConfigSchema,
  decisionSchema,
  goalSchema,
  habitLogSchema,
  habitSchema,
  projectSchema,
  repoClassificationSchema,
  settingsSchema,
  taskSchema,
  type Backup,
} from "@/domain/schemas";
import { normaliseDashboard } from "@/engine/dashboard";
import { mergeById } from "@/engine/sync";
import { nowIso } from "@/lib/id";
import { getDb, type LifeOsDatabase } from "./database";

type Db = LifeOsDatabase;

export interface ExportOptions {
  includeDemo?: boolean;
}

export async function exportBackup(opts: ExportOptions = {}, db: Db = getDb()): Promise<Backup> {
  const keep = <T extends { origin?: string }>(rows: T[]) => (opts.includeDemo ? rows : rows.filter((r) => r.origin !== "demo"));
  const [tasks, projects, goals, decisions, apps, repoClasses, habits, habitLogs, settingsRow, dashRow] = await Promise.all([
    db.tasks.toArray(),
    db.projects.toArray(),
    db.goals.toArray(),
    db.decisions.toArray(),
    db.apps.toArray(),
    db.repoClasses.toArray(),
    db.habits.toArray(),
    db.habitLogs.toArray(),
    db.kv.get("settings"),
    db.kv.get("dashboard"),
  ]);
  const settings = settingsRow ? settingsSchema.safeParse(settingsRow.value) : null;
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: nowIso(),
    includesDemo: Boolean(opts.includeDemo),
    data: {
      tasks: keep(tasks),
      projects: keep(projects),
      goals: keep(goals),
      decisions: keep(decisions),
      apps: keep(apps),
      repoClasses,
      habits: keep(habits),
      habitLogs: keep(habitLogs),
      // Secrets never leave the device in a backup.
      settings: settings?.success ? { ...settings.data, serverAccessKey: "" } : undefined,
      dashboard: dashRow?.value,
    },
  };
}

export class BackupError extends Error {}

export function parseBackup(text: string): Backup {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new BackupError("This file is not valid JSON.");
  }
  const parsed = backupSchema.safeParse(json);
  if (!parsed.success) throw new BackupError("This file is not a LifeOS backup.");
  if (parsed.data.version > BACKUP_VERSION) {
    throw new BackupError(`This backup was made by a newer version of LifeOS (format v${parsed.data.version}). Update the app first.`);
  }
  return parsed.data;
}

export interface ImportReport {
  mode: "replace" | "merge";
  imported: Record<string, number>;
  skippedInvalid: number;
  conflictsKeptLocal: number;
}

function validate<T>(schema: z.ZodType<T>, rows: unknown[]): { valid: T[]; invalid: number } {
  const valid: T[] = [];
  let invalid = 0;
  for (const r of rows) {
    const p = schema.safeParse(r);
    if (p.success) valid.push(p.data);
    else invalid++;
  }
  return { valid, invalid };
}

export async function importBackup(backup: Backup, mode: "replace" | "merge", db: Db = getDb()): Promise<ImportReport> {
  const tasks = validate(taskSchema, backup.data.tasks);
  const projects = validate(projectSchema, backup.data.projects);
  const goals = validate(goalSchema, backup.data.goals);
  const decisions = validate(decisionSchema, backup.data.decisions);
  const apps = validate(appLinkSchema, backup.data.apps);
  const repoClasses = validate(repoClassificationSchema, backup.data.repoClasses);
  const habits = validate(habitSchema, backup.data.habits);
  // A log is only meaningful next to its habit; the merge case is checked again inside the transaction.
  const rawLogs = validate(habitLogSchema, backup.data.habitLogs);
  const importedHabitIds = new Set(habits.valid.map((h) => h.id));
  const orphanedInBackup = rawLogs.valid.filter((l) => !importedHabitIds.has(l.habitId));
  const skippedInvalid = [tasks, projects, goals, decisions, apps, repoClasses, habits, rawLogs].reduce((n, x) => n + x.invalid, 0);
  // Backups older than v3 never contained habits, so a "replace" must not erase the ones on this device.
  const backupHasHabits = backup.version >= 3;
  let habitLogsImported = 0;
  let orphanLogs = 0;

  const settingsParsed = backup.data.settings === undefined ? null : settingsSchema.safeParse(backup.data.settings);
  const dashParsed = backup.data.dashboard === undefined ? null : dashboardConfigSchema.safeParse(backup.data.dashboard);

  let conflictsKeptLocal = 0;

  await db.transaction("rw", [db.tasks, db.projects, db.goals, db.decisions, db.apps, db.repoClasses, db.habits, db.habitLogs, db.kv], async () => {
    if (mode === "replace") {
      await Promise.all([db.tasks.clear(), db.projects.clear(), db.goals.clear(), db.decisions.clear(), db.apps.clear(), db.repoClasses.clear()]);
      if (backupHasHabits) {
        await Promise.all([db.habits.clear(), db.habitLogs.clear()]);
        await db.habits.bulkPut(habits.valid);
        const keepLogs = rawLogs.valid.filter((l) => importedHabitIds.has(l.habitId));
        await db.habitLogs.bulkPut(keepLogs);
        habitLogsImported = keepLogs.length;
        orphanLogs = orphanedInBackup.length;
      }
      await db.tasks.bulkPut(tasks.valid);
      await db.projects.bulkPut(projects.valid);
      await db.goals.bulkPut(goals.valid);
      await db.decisions.bulkPut(decisions.valid);
      await db.apps.bulkPut(apps.valid);
      await db.repoClasses.bulkPut(repoClasses.valid);
      if (settingsParsed?.success) {
        // Keep this device's access key; backups never carry one.
        const cur = await db.kv.get("settings");
        const curKey = cur ? settingsSchema.safeParse(cur.value) : null;
        await db.kv.put({ key: "settings", value: { ...settingsParsed.data, serverAccessKey: curKey?.success ? curKey.data.serverAccessKey : "" } });
      }
      if (dashParsed?.success) await db.kv.put({ key: "dashboard", value: normaliseDashboard(dashParsed.data) });
    } else {
      const apply = async <T extends { id: string; updatedAt: string }>(existing: T[], incoming: T[], write: (rows: T[]) => Promise<unknown>) => {
        const res = mergeById(existing, incoming);
        conflictsKeptLocal += res.keptLocal;
        await write(res.merged);
      };
      await apply(await db.tasks.toArray(), tasks.valid, (r) => db.tasks.bulkPut(r));
      await apply(await db.projects.toArray(), projects.valid, (r) => db.projects.bulkPut(r));
      await apply(await db.goals.toArray(), goals.valid, (r) => db.goals.bulkPut(r));
      await apply(await db.decisions.toArray(), decisions.valid, (r) => db.decisions.bulkPut(r));
      await apply(await db.apps.toArray(), apps.valid, (r) => db.apps.bulkPut(r));
      // Habits merge like other records; logs are added when their habit exists and the log is new.
      const habitsMerge = mergeById(await db.habits.toArray(), habits.valid);
      conflictsKeptLocal += habitsMerge.keptLocal;
      await db.habits.bulkPut(habitsMerge.merged);
      const knownHabits = new Set(habitsMerge.merged.map((h) => h.id));
      const existingLogIds = new Set(await db.habitLogs.toCollection().primaryKeys());
      const addLogs = rawLogs.valid.filter((l) => knownHabits.has(l.habitId) && !existingLogIds.has(l.id));
      await db.habitLogs.bulkPut(addLogs);
      habitLogsImported = addLogs.length;
      orphanLogs = rawLogs.valid.filter((l) => !knownHabits.has(l.habitId)).length;
      for (const rc of repoClasses.valid) {
        const cur = await db.repoClasses.get(rc.fullName);
        if (!cur || rc.updatedAt > cur.updatedAt) await db.repoClasses.put(rc);
        else conflictsKeptLocal++;
      }
    }
  });

  return {
    mode,
    imported: {
      tasks: tasks.valid.length,
      projects: projects.valid.length,
      goals: goals.valid.length,
      decisions: decisions.valid.length,
      apps: apps.valid.length,
      repoClasses: repoClasses.valid.length,
      habits: backupHasHabits || mode === "merge" ? habits.valid.length : 0,
      habitLogs: habitLogsImported,
    },
    skippedInvalid: skippedInvalid + orphanLogs,
    conflictsKeptLocal,
  };
}

export function backupFilename(now: Date = new Date()): string {
  return `lifeos-backup-${now.toISOString().slice(0, 10)}.json`;
}
