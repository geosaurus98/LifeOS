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
  const [tasks, projects, goals, decisions, apps, repoClasses, settingsRow, dashRow] = await Promise.all([
    db.tasks.toArray(),
    db.projects.toArray(),
    db.goals.toArray(),
    db.decisions.toArray(),
    db.apps.toArray(),
    db.repoClasses.toArray(),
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
  const skippedInvalid = [tasks, projects, goals, decisions, apps, repoClasses].reduce((n, x) => n + x.invalid, 0);

  const settingsParsed = backup.data.settings === undefined ? null : settingsSchema.safeParse(backup.data.settings);
  const dashParsed = backup.data.dashboard === undefined ? null : dashboardConfigSchema.safeParse(backup.data.dashboard);

  let conflictsKeptLocal = 0;

  await db.transaction("rw", [db.tasks, db.projects, db.goals, db.decisions, db.apps, db.repoClasses, db.kv], async () => {
    if (mode === "replace") {
      await Promise.all([db.tasks.clear(), db.projects.clear(), db.goals.clear(), db.decisions.clear(), db.apps.clear(), db.repoClasses.clear()]);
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
    },
    skippedInvalid,
    conflictsKeptLocal,
  };
}

export function backupFilename(now: Date = new Date()): string {
  return `lifeos-backup-${now.toISOString().slice(0, 10)}.json`;
}
