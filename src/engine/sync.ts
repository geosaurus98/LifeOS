/**
 * Synchronisation of external records into local tasks.
 *
 * Rules
 *  1. Records are matched by `externalKey` (`source:id`), then by normalised URL
 *     link, so re-running a sync never creates duplicates.
 *  2. Externally owned fields (title, due, done) follow the source unless the
 *     user changed the task locally since the last sync; then the local value
 *     wins, the field is pinned in `localOverrides` and a conflict is reported.
 *  3. Locally owned fields (importance, estimate, energy, context, project,
 *     notes, dependencies) are never overwritten by a sync.
 */
import type { ExternalLink, Task } from "@/domain/schemas";

export interface IncomingTask {
  source: "notion" | "github" | "calendar" | "gmail";
  externalId: string;
  title: string;
  due: string | null;
  done: boolean;
  url: string;
  linkKind: ExternalLink["kind"];
}

export interface SyncConflict {
  taskId: string;
  field: "title" | "due" | "status";
  local: string | null;
  external: string | null;
}

export interface SyncPlan {
  inserts: Task[];
  updates: Task[];
  conflicts: SyncConflict[];
  unchanged: number;
}

export function externalKey(source: string, id: string): string {
  return `${source}:${id}`;
}

/** Lower-cases the host, strips hash, trailing slash and dashes in Notion ids. */
export function normaliseUrl(raw: string): string {
  try {
    const u = new URL(raw);
    u.hash = "";
    const path = u.pathname.replace(/\/+$/, "").replace(/-/g, "");
    return `${u.protocol}//${u.host.toLowerCase()}${path}${u.search}`;
  } catch {
    return raw.trim().toLowerCase();
  }
}

export function planExternalTaskSync(
  existing: readonly Task[],
  incoming: readonly IncomingTask[],
  now: string,
  makeId: () => string,
): SyncPlan {
  const byKey = new Map<string, Task>();
  const byUrl = new Map<string, Task>();
  for (const t of existing) {
    if (t.externalKey) byKey.set(t.externalKey, t);
    for (const l of t.links) byUrl.set(normaliseUrl(l.url), t);
  }

  const plan: SyncPlan = { inserts: [], updates: [], conflicts: [], unchanged: 0 };
  const seen = new Set<string>();

  for (const inc of incoming) {
    const key = externalKey(inc.source, inc.externalId);
    if (seen.has(key)) continue; // duplicate within the same payload
    seen.add(key);

    const match = byKey.get(key) ?? byUrl.get(normaliseUrl(inc.url));
    if (!match) {
      plan.inserts.push({
        id: makeId(),
        title: inc.title,
        notes: "",
        status: inc.done ? "done" : "inbox",
        importance: 2,
        due: inc.due,
        scheduled: null,
        estimateMin: null,
        energy: "medium",
        context: null,
        projectId: null,
        goalId: null,
        dependsOn: [],
        recurrence: null,
        links: [{ kind: inc.linkKind, url: inc.url }],
        externalKey: key,
        localOverrides: [],
        carriedCount: 0,
        completedAt: inc.done ? now : null,
        createdAt: now,
        updatedAt: now,
        origin: "external",
        lastSyncedAt: now,
      });
      byKey.set(key, plan.inserts[plan.inserts.length - 1]!);
      continue;
    }

    const next: Task = { ...match, externalKey: match.externalKey ?? key, localOverrides: [...match.localOverrides] };
    const editedLocally = match.lastSyncedAt !== null && match.updatedAt > match.lastSyncedAt;
    let changed = false;

    const apply = <F extends "title" | "due" | "status">(field: F, localValue: string | null, externalValue: string | null, set: () => void) => {
      if (localValue === externalValue) return;
      if (next.localOverrides.includes(field)) return;
      if (editedLocally) {
        plan.conflicts.push({ taskId: match.id, field, local: localValue, external: externalValue });
        next.localOverrides.push(field);
        changed = true;
        return;
      }
      set();
      changed = true;
    };

    apply("title", match.title, inc.title, () => (next.title = inc.title));
    apply("due", match.due, inc.due, () => (next.due = inc.due));
    const localDone = match.status === "done";
    if (localDone !== inc.done) {
      apply("status", match.status, inc.done ? "done" : "todo", () => {
        next.status = inc.done ? "done" : "todo";
        next.completedAt = inc.done ? now : null;
      });
    }

    if (!changed && match.lastSyncedAt !== null) {
      plan.unchanged++;
      continue;
    }
    next.lastSyncedAt = now;
    next.updatedAt = changed && !editedLocally ? now : match.updatedAt;
    // After a sync the task is "in sync": do not treat the sync itself as a local edit.
    if (next.updatedAt > now) next.updatedAt = now;
    plan.updates.push(next);
  }
  return plan;
}

/* ------------------------------ record merge ------------------------------ */

export interface MergeResult<T> {
  merged: T[];
  added: number;
  updated: number;
  keptLocal: number;
}

/** Merge two collections by id; the record with the newer `updatedAt` wins. */
export function mergeById<T extends { id: string; updatedAt: string }>(local: readonly T[], incoming: readonly T[]): MergeResult<T> {
  const map = new Map(local.map((r) => [r.id, r]));
  let added = 0;
  let updated = 0;
  let keptLocal = 0;
  for (const rec of incoming) {
    const cur = map.get(rec.id);
    if (!cur) {
      map.set(rec.id, rec);
      added++;
    } else if (rec.updatedAt > cur.updatedAt) {
      map.set(rec.id, rec);
      updated++;
    } else if (rec.updatedAt < cur.updatedAt) {
      keptLocal++;
    }
  }
  return { merged: [...map.values()], added, updated, keptLocal };
}
