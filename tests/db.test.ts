import { afterEach, beforeEach, describe, expect, it } from "vitest";
import Dexie from "dexie";
import { LifeOsDatabase } from "@/db/database";
import { BackupError, exportBackup, importBackup, parseBackup } from "@/db/backup";
import { buildDemoWorkspace, loadDemoWorkspace } from "@/db/demo";
import {
  applyExternalTasks, cacheExternal, classifyRepo, clearDemoData, completeTaskById, createApp, createGoal, createProject, createTask, deleteProject, deleteTask,
  ensureInitialised, getCachedExternal, getDashboard, getSettings, hasDemoData, recordAppOpened, saveDashboard, saveSettings, updateTask,
} from "@/db/repo";
import { defaultDashboard, updateCard } from "@/engine/dashboard";
import { loadWithCache } from "@/integrations/client";
import { demoCache } from "@/integrations/demo";
import { TODAY } from "./helpers";

let db: LifeOsDatabase;
let n = 0;

beforeEach(async () => {
  db = new LifeOsDatabase(`test-${++n}-${Math.random()}`);
  await db.open();
});
afterEach(async () => {
  db.close();
  await Dexie.delete(db.name);
});

describe("local persistence", () => {
  it("validates before writing", async () => {
    await expect(createTask({ title: "   " }, db)).rejects.toThrow();
    await expect(createProject({ name: "" }, db)).rejects.toThrow();
    await expect(createTask({ title: "x", importance: 9 }, db)).rejects.toThrow();
    expect(await db.tasks.count()).toBe(0);
  });

  it("creates tasks with defaults and records project activity", async () => {
    const p = await createProject({ name: "P" }, db);
    await db.projects.update(p.id, { lastActivityAt: "2020-01-01T00:00:00.000Z" });
    const t = await createTask({ title: "Do it", projectId: p.id }, db);
    expect(t).toMatchObject({ status: "inbox", importance: 2, origin: "local" });
    expect((await db.projects.get(p.id))!.lastActivityAt > "2025").toBe(true);
  });

  it("completing a recurring task schedules the next occurrence", async () => {
    const t = await createTask({ title: "Weekly", due: TODAY, status: "todo", recurrence: { freq: "daily", interval: 1 } }, db);
    const { next } = await completeTaskById(t.id, db);
    expect(next).not.toBeNull();
    expect((await db.tasks.get(t.id))!.status).toBe("done");
    expect(await db.tasks.count()).toBe(2);
  });

  it("removes dangling references on delete", async () => {
    const a = await createTask({ title: "a" }, db);
    const b = await createTask({ title: "b", dependsOn: [a.id] }, db);
    await deleteTask(a.id, db);
    expect((await db.tasks.get(b.id))!.dependsOn).toEqual([]);

    const p = await createProject({ name: "P" }, db);
    const g = await createGoal({ title: "G", area: "career", projectIds: [p.id] }, db);
    const t = await createTask({ title: "t", projectId: p.id }, db);
    await deleteProject(p.id, db);
    expect((await db.goals.get(g.id))!.projectIds).toEqual([]);
    expect((await db.tasks.get(t.id))!.projectId).toBeNull();
  });

  it("persists settings and dashboard config, tolerating corrupt stored values", async () => {
    expect((await getSettings(db)).timeZone).toBe("Pacific/Auckland");
    await saveSettings({ inactivityDays: 30 }, db);
    expect((await getSettings(db)).inactivityDays).toBe(30);
    await expect(saveSettings({ inactivityDays: 1 }, db)).rejects.toThrow();
    await saveDashboard(updateCard(defaultDashboard(), "goals", { visible: false }), db);
    expect((await getDashboard(db)).cards.find((c) => c.id === "goals")?.visible).toBe(false);
    await db.kv.put({ key: "dashboard", value: "garbage" });
    expect(await getDashboard(db)).toEqual(defaultDashboard());
  });

  it("seeds the launcher once on first run and tracks opens", async () => {
    await ensureInitialised(db);
    await ensureInitialised(db);
    const count = await db.apps.count();
    expect(count).toBeGreaterThan(8);
    const formlab = (await db.apps.toArray()).find((a) => a.name === "FormLab")!;
    expect(formlab.repo).toBe("geosaurus98/FormLab");
    await recordAppOpened(formlab.id, db);
    expect((await db.apps.get(formlab.id))).toMatchObject({ openCount: 1 });
    expect(await createApp({ name: "New" }, db)).toMatchObject({ origin: "local", url: "" });
    await expect(createApp({ name: "Bad", url: "not a url" }, db)).rejects.toThrow();
  });

  it("stores manual repo classification separately from activity", async () => {
    await classifyRepo("geosaurus98/FormLab", { status: "active", priority: true }, db);
    await classifyRepo("geosaurus98/FormLab", { category: "health" }, db);
    expect(await db.repoClasses.get("geosaurus98/FormLab")).toMatchObject({ status: "active", priority: true, category: "health" });
    await expect(classifyRepo("not a repo", { status: "active" }, db)).rejects.toThrow();
  });
});

describe("schema migration", () => {
  it("upgrades a v1 database in place, backfilling new task fields", async () => {
    const name = `legacy-${Math.random()}`;
    const old = new Dexie(name);
    old.version(1).stores({ tasks: "id, status, due, projectId, updatedAt", projects: "id", goals: "id", decisions: "id", apps: "id", kv: "key" });
    await old.open();
    await old.table("tasks").add({ id: "t1", title: "Legacy", status: "todo", createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z" });
    old.close();

    const upgraded = new LifeOsDatabase(name);
    await upgraded.open();
    expect(upgraded.verno).toBe(3);
    expect(await upgraded.tasks.get("t1")).toMatchObject({ title: "Legacy", externalKey: null, localOverrides: [], origin: "local", carriedCount: 0 });
    upgraded.close();
    await Dexie.delete(name);
  });
});

describe("backup and restore", () => {
  async function seed() {
    const p = await createProject({ name: "Proj" }, db);
    await createTask({ title: "T1", projectId: p.id, status: "todo" }, db);
    await createGoal({ title: "G", area: "fitness" }, db);
    await ensureInitialised(db);
    await saveSettings({ serverAccessKey: "secret-key", inactivityDays: 40 }, db);
    await classifyRepo("a/b", { status: "completed" }, db);
  }

  it("round-trips all data through JSON", async () => {
    await seed();
    const text = JSON.stringify(await exportBackup({}, db));
    const fresh = new LifeOsDatabase(`restore-${Math.random()}`);
    await fresh.open();
    const report = await importBackup(parseBackup(text), "replace", fresh);
    expect(report.skippedInvalid).toBe(0);
    expect(await fresh.tasks.toArray()).toEqual(await db.tasks.toArray());
    expect(await fresh.projects.toArray()).toEqual(await db.projects.toArray());
    expect(await fresh.apps.count()).toBe(await db.apps.count());
    expect((await getSettings(fresh)).inactivityDays).toBe(40);
    fresh.close();
    await Dexie.delete(fresh.name);
  });

  it("never exports secrets or cached external data", async () => {
    await seed();
    await cacheExternal(demoCache("gmail", new Date(), TODAY), db);
    const text = JSON.stringify(await exportBackup({ includeDemo: true }, db));
    expect(text).not.toContain("secret-key");
    expect(text).not.toContain("demo-t-1"); // cached mail
    expect(JSON.parse(text).data.settings.serverAccessKey).toBe("");
  });

  it("excludes demonstration data unless asked", async () => {
    await seed();
    await loadDemoWorkspace(TODAY, db);
    const without = await exportBackup({}, db);
    expect(without.data.tasks.every((t) => (t as { origin: string }).origin !== "demo")).toBe(true);
    expect(without.includesDemo).toBe(false);
    const withDemo = await exportBackup({ includeDemo: true }, db);
    expect(withDemo.data.tasks.length).toBeGreaterThan(without.data.tasks.length);
  });

  it("replace is atomic: a failure mid-restore leaves existing data untouched", async () => {
    await seed();
    const before = await db.tasks.count();
    const backup = await exportBackup({}, db);
    const original = db.repoClasses.bulkPut.bind(db.repoClasses);
    db.repoClasses.bulkPut = (() => Promise.reject(new Error("disk full"))) as unknown as typeof db.repoClasses.bulkPut;
    await expect(importBackup({ ...backup, data: { ...backup.data, tasks: [] } }, "replace", db)).rejects.toThrow("disk full");
    db.repoClasses.bulkPut = original;
    expect(await db.tasks.count()).toBe(before);
  });

  it("keeps this device's access key when restoring", async () => {
    await seed();
    const backup = await exportBackup({}, db);
    await importBackup(backup, "replace", db);
    expect((await getSettings(db)).serverAccessKey).toBe("secret-key");
  });

  it("merge keeps the newer record and reports kept-local conflicts", async () => {
    const t = await createTask({ title: "Local edit" }, db);
    const backup = await exportBackup({}, db);
    const older = { ...backup, data: { ...backup.data, tasks: [{ ...t, title: "Stale", updatedAt: "2020-01-01T00:00:00.000Z" }, { ...t, id: "extra", title: "Extra" }] } };
    const report = await importBackup(older, "merge", db);
    expect(report.conflictsKeptLocal).toBe(1);
    expect((await db.tasks.get(t.id))!.title).toBe("Local edit");
    expect(await db.tasks.get("extra")).toBeTruthy();
  });

  it("skips invalid records and reports them", async () => {
    const backup = parseBackup(JSON.stringify({ format: "lifeos-backup", version: 2, exportedAt: "2026-12-01T00:00:00.000Z", data: { tasks: [{ id: "bad" }, { id: "ok", title: "OK", createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z" }] } }));
    const report = await importBackup(backup, "replace", db);
    expect(report).toMatchObject({ skippedInvalid: 1, imported: { tasks: 1 } });
  });

  it("accepts older backup versions and rejects bad or newer files", () => {
    expect(parseBackup(JSON.stringify({ format: "lifeos-backup", version: 1, exportedAt: "2026-01-01T00:00:00.000Z", data: {} })).version).toBe(1);
    expect(() => parseBackup("nope")).toThrow(BackupError);
    expect(() => parseBackup(JSON.stringify({ hello: 1 }))).toThrow("not a LifeOS backup");
    expect(() => parseBackup(JSON.stringify({ format: "lifeos-backup", version: 99, exportedAt: "2026-01-01T00:00:00.000Z", data: {} }))).toThrow("newer version");
  });
});

describe("demonstration workspace", () => {
  it("is self-consistent and fully labelled as demo", () => {
    const w = buildDemoWorkspace(TODAY);
    for (const rec of [...w.tasks, ...w.projects, ...w.goals, ...w.decisions]) {
      expect(rec.origin).toBe("demo");
      expect(rec.id.startsWith("demo_")).toBe(true);
    }
    const projectIds = new Set(w.projects.map((p) => p.id));
    expect(w.tasks.every((t) => !t.projectId || projectIds.has(t.projectId))).toBe(true);
    const taskIds = new Set(w.tasks.map((t) => t.id));
    expect(w.tasks.flatMap((t) => t.dependsOn).every((d) => taskIds.has(d))).toBe(true);
  });

  it("can be loaded repeatedly without duplicating and removed without touching user data", async () => {
    const mine = await createTask({ title: "Mine" }, db);
    await loadDemoWorkspace(TODAY, db);
    const count = await db.tasks.count();
    await loadDemoWorkspace(TODAY, db);
    expect(await db.tasks.count()).toBe(count);
    await cacheExternal(demoCache("calendar", new Date(), TODAY), db);
    expect(await hasDemoData(db)).toBe(true);
    await clearDemoData(db);
    expect(await hasDemoData(db)).toBe(false);
    expect((await db.tasks.toArray()).map((t) => t.id)).toEqual([mine.id]);
    expect(await getCachedExternal("calendar", db)).toBeUndefined();
  });
});

describe("external sync into the database", () => {
  it("is idempotent", async () => {
    const incoming = [{ source: "notion" as const, externalId: "n1", title: "From Notion", due: null, done: false, url: "https://www.notion.so/n1", linkKind: "notion" as const }];
    await applyExternalTasks(incoming, db);
    await applyExternalTasks(incoming, db);
    expect(await db.tasks.count()).toBe(1);
    // A local edit then a changed external title raises a conflict and keeps the local value.
    const t = (await db.tasks.toArray())[0]!;
    await new Promise((r) => setTimeout(r, 5));
    await updateTask(t.id, { title: "Local" }, db);
    const plan = await applyExternalTasks([{ ...incoming[0]!, title: "Remote" }], db);
    expect(plan.conflicts).toHaveLength(1);
    expect((await db.tasks.get(t.id))!.title).toBe("Local");
  });
});

describe("offline behaviour", () => {
  const store = () => ({ get: (id: Parameters<typeof getCachedExternal>[0]) => getCachedExternal(id, db), put: (e: Parameters<typeof cacheExternal>[0]) => cacheExternal(e, db) });

  it("caches live data and serves it, flagged stale, when the network later fails", async () => {
    const live = await loadWithCache("github", async () => ({ status: "connected", items: [{ name: "x" }] }), store(), () => new Date("2026-12-01T00:00:00Z"));
    expect(live).toMatchObject({ status: "connected", stale: false, provenance: { source: "live" } });
    const offline = await loadWithCache("github", async () => ({ status: "offline", message: "Cannot reach server" }), store());
    expect(offline).toMatchObject({ status: "offline", stale: true, items: [{ name: "x" }], provenance: { source: "live", fetchedAt: "2026-12-01T00:00:00.000Z" } });
  });

  it("reports failures honestly when there is nothing cached", async () => {
    const r = await loadWithCache("gmail", async () => ({ status: "not_configured", missing: ["GOOGLE_CLIENT_ID"] }), store());
    expect(r).toMatchObject({ status: "not_configured", items: [], provenance: null, missing: ["GOOGLE_CLIENT_ID"] });
  });

  it("never presents cached demonstration data as live", async () => {
    await cacheExternal(demoCache("calendar", new Date(), TODAY), db);
    const r = await loadWithCache("calendar", async () => ({ status: "not_configured" }), store());
    expect(r.status).toBe("demo");
    expect(r.provenance?.source).toBe("demo");
    expect(r.stale).toBe(false);
  });

  it("a failed refresh does not overwrite good cached data", async () => {
    await loadWithCache("github", async () => ({ status: "connected", items: [1, 2, 3] }), store());
    await loadWithCache("github", async () => ({ status: "rate_limited", retryAfterSec: 60 }), store());
    expect((await getCachedExternal("github", db))!.items).toEqual([1, 2, 3]);
  });
});

describe("launcher ordering", () => {
  it("keeps apps in their saved order", async () => {
    await createApp({ name: "B", sortOrder: 2 }, db);
    await createApp({ name: "A", sortOrder: 1 }, db);
    const ordered = (await db.apps.toArray()).sort((a, b) => a.sortOrder - b.sortOrder);
    expect(ordered.map((a) => a.name)).toEqual(["A", "B"]);
  });
});
