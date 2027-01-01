import { afterEach, beforeEach, describe, expect, it } from "vitest";
import Dexie from "dexie";
import { LifeOsDatabase } from "@/db/database";
import { BackupError, exportBackup, importBackup, parseBackup } from "@/db/backup";
import { buildDemoWorkspace, loadDemoWorkspace } from "@/db/demo";
import {
  applyExternalTasks, archiveHabit, cacheExternal, classifyRepo, clearDemoData, completeTaskById, createApp, createGoal, createHabit, createProject, createTask, deleteGoal, deleteHabit,
  deleteProject, deleteTask, ensureInitialised, getCachedExternal, getDashboard, getSettings, hasDemoData, HabitLogError, logHabit, pauseHabit, recordAppOpened, removeHabitLog, resumeHabit,
  saveDashboard, saveSettings, updateTask,
} from "@/db/repo";
import { summariseHabit } from "@/engine/habits";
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
    expect(upgraded.verno).toBe(4);
    expect(await upgraded.tasks.get("t1")).toMatchObject({ title: "Legacy", externalKey: null, localOverrides: [], origin: "local", carriedCount: 0 });
    upgraded.close();
    await Dexie.delete(name);
  });

  it("adds the habit tables in v4 without touching existing v3 data", async () => {
    const name = `v3-${Math.random()}`;
    // Exactly the stores shipped in v3. This must never be edited.
    const v3 = new Dexie(name);
    v3.version(3).stores({
      tasks: "id, status, due, scheduled, projectId, goalId, externalKey, updatedAt, completedAt, origin",
      projects: "id, status, category, updatedAt, origin",
      goals: "id, status, area, origin",
      decisions: "id, status, dueBy, origin",
      apps: "id, category, favourite, lastOpenedAt, origin",
      repoClasses: "fullName, status",
      external: "id",
      kv: "key",
    });
    await v3.open();
    const stamp = "2026-01-01T00:00:00.000Z";
    await v3.table("tasks").add({ id: "t1", title: "Kept", status: "todo", createdAt: stamp, updatedAt: stamp, origin: "local" });
    await v3.table("goals").add({ id: "g1", title: "Kept goal", area: "career", createdAt: stamp, updatedAt: stamp });
    await v3.table("kv").put({ key: "dashboard", value: { version: 1, focusMode: false, cards: [{ id: "priorities", visible: true, size: "lg", focus: true }] } });
    v3.close();

    const upgraded = new LifeOsDatabase(name);
    await upgraded.open();
    expect(upgraded.verno).toBe(4);
    expect(await upgraded.tasks.get("t1")).toMatchObject({ title: "Kept" });
    expect(await upgraded.goals.get("g1")).toMatchObject({ title: "Kept goal" });
    expect(await upgraded.habits.count()).toBe(0);
    expect(await upgraded.habitLogs.count()).toBe(0);
    // The new tables work, and a stored dashboard from before gains the Resolutions card (hidden until enabled).
    const h = await createHabit({ title: "Migrated", goalId: "g1" }, upgraded, "2026-12-01");
    await logHabit(h.id, "2026-12-01", upgraded, "2026-12-01");
    expect(await upgraded.habitLogs.where("habitId").equals(h.id).count()).toBe(1);
    const dash = await getDashboard(upgraded);
    expect(dash.cards.find((c) => c.id === "resolutions")).toMatchObject({ visible: false });
    expect(dash.cards.find((c) => c.id === "priorities")).toMatchObject({ visible: true });
    upgraded.close();
    await Dexie.delete(name);
  });
});

describe("resolutions", () => {
  it("validates before writing", async () => {
    await expect(createHabit({ title: "  " }, db, TODAY)).rejects.toThrow();
    await expect(createHabit({ title: "x", target: 0 }, db, TODAY)).rejects.toThrow();
    await expect(createHabit({ title: "x", target: 1.5 }, db, TODAY)).rejects.toThrow();
    await expect(createHabit({ title: "x", startDate: "1 Dec" }, db, TODAY)).rejects.toThrow();
    await expect(createHabit({ title: "x", pauses: [{ from: "2026-12-05", to: "2026-12-01" }] }, db, TODAY)).rejects.toThrow();
    expect(await db.habits.count()).toBe(0);
  });

  it("creates habits that start today by default and are never demo data", async () => {
    const h = await createHabit({ title: "Walk", target: 3 }, db, TODAY);
    expect(h).toMatchObject({ period: "week", target: 3, startDate: TODAY, status: "active", origin: "local", goalId: null });
  });

  it("logs today by default, allows backdating, and rejects future, too-early and unknown targets", async () => {
    const h = await createHabit({ title: "Walk", startDate: "2026-11-11" }, db, TODAY); // a Wednesday: its week starts 9 Nov
    const a = await logHabit(h.id, undefined, db, TODAY);
    expect(a.date).toBe(TODAY);
    await logHabit(h.id, "2026-11-09", db, TODAY); // start of the first counted week
    await expect(logHabit(h.id, "2026-11-08", db, TODAY)).rejects.toThrow(HabitLogError);
    await expect(logHabit(h.id, "2026-12-02", db, TODAY)).rejects.toThrow("future");
    await expect(logHabit(h.id, "yesterday", db, TODAY)).rejects.toThrow(HabitLogError);
    await expect(logHabit("nope", undefined, db, TODAY)).rejects.toThrow("no longer exists");
    expect(await db.habitLogs.count()).toBe(2);
  });

  it("undo removes only the chosen log", async () => {
    const h = await createHabit({ title: "Walk", target: 2 }, db, TODAY);
    const first = await logHabit(h.id, undefined, db, TODAY);
    const second = await logHabit(h.id, undefined, db, TODAY); // two on one day is allowed
    await removeHabitLog(second.id, db);
    expect((await db.habitLogs.toArray()).map((l) => l.id)).toEqual([first.id]);
    expect(summariseHabit(h, await db.habitLogs.toArray(), TODAY).count).toBe(1);
  });

  it("archiving keeps history and restoring brings it back; deleting removes the logs too", async () => {
    const h = await createHabit({ title: "Walk" }, db, TODAY);
    const other = await createHabit({ title: "Read" }, db, TODAY);
    await logHabit(h.id, undefined, db, TODAY);
    await logHabit(other.id, undefined, db, TODAY);
    expect((await archiveHabit(h.id, true, db)).status).toBe("archived");
    expect(await db.habitLogs.where("habitId").equals(h.id).count()).toBe(1);
    expect((await archiveHabit(h.id, false, db)).status).toBe("active");
    await deleteHabit(h.id, db);
    expect(await db.habits.get(h.id)).toBeUndefined();
    expect((await db.habitLogs.toArray()).map((l) => l.habitId)).toEqual([other.id]);
  });

  it("pausing and resuming edits the pause list", async () => {
    const h = await createHabit({ title: "Walk", startDate: "2026-11-01" }, db, "2026-11-01");
    expect((await pauseHabit(h.id, db, "2026-11-20")).pauses).toEqual([{ from: "2026-11-20", to: null }]);
    expect((await pauseHabit(h.id, db, "2026-11-21")).pauses).toHaveLength(1); // already paused
    expect((await resumeHabit(h.id, db, TODAY)).pauses).toEqual([{ from: "2026-11-20", to: "2026-11-30" }]);
  });

  it("unlinks the goal when a goal is deleted", async () => {
    const g = await createGoal({ title: "G", area: "fitness" }, db);
    const h = await createHabit({ title: "Walk", goalId: g.id }, db, TODAY);
    await deleteGoal(g.id, db);
    expect((await db.habits.get(h.id))!.goalId).toBeNull();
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

describe("resolutions in backups", () => {
  async function seedHabits(target: LifeOsDatabase) {
    const h = await createHabit({ title: "Walk", target: 3 }, target, TODAY);
    const l1 = await logHabit(h.id, undefined, target, TODAY);
    const l2 = await logHabit(h.id, TODAY, target, TODAY);
    await db.habits.update(h.id, { pauses: [{ from: "2026-12-10", to: null }] });
    return { h, logs: [l1, l2] };
  }

  it("round-trips habits, pauses and logs", async () => {
    await seedHabits(db);
    const text = JSON.stringify(await exportBackup({}, db));
    const fresh = new LifeOsDatabase(`restore-h-${Math.random()}`);
    await fresh.open();
    const report = await importBackup(parseBackup(text), "replace", fresh);
    expect(report).toMatchObject({ skippedInvalid: 0, imported: { habits: 1, habitLogs: 2 } });
    expect(await fresh.habits.toArray()).toEqual(await db.habits.toArray());
    expect((await fresh.habitLogs.toArray()).sort((a, b) => a.id.localeCompare(b.id))).toEqual((await db.habitLogs.toArray()).sort((a, b) => a.id.localeCompare(b.id)));
    expect((await fresh.habits.toArray())[0]!.pauses).toEqual([{ from: "2026-12-10", to: null }]);
    fresh.close();
    await Dexie.delete(fresh.name);
  });

  it("writes format v3", async () => {
    expect((await exportBackup({}, db)).version).toBe(3);
  });

  it("still loads v1 and v2 backups, and a replace from one leaves this device's habits alone", async () => {
    const { h } = await seedHabits(db);
    for (const version of [1, 2]) {
      const old = parseBackup(JSON.stringify({ format: "lifeos-backup", version, exportedAt: "2026-06-01T00:00:00.000Z", data: { tasks: [{ id: "old", title: "Old task", createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z" }] } }));
      const report = await importBackup(old, "replace", db);
      expect(report).toMatchObject({ skippedInvalid: 0, imported: { tasks: 1, habits: 0, habitLogs: 0 } });
      expect((await db.tasks.toArray()).map((t) => t.id)).toEqual(["old"]);
      expect((await db.habits.toArray()).map((x) => x.id)).toEqual([h.id]);
      expect(await db.habitLogs.count()).toBe(2);
    }
  });

  it("a v3 replace overwrites habits, including removing ones the backup lacks", async () => {
    await seedHabits(db);
    const empty = parseBackup(JSON.stringify({ format: "lifeos-backup", version: 3, exportedAt: "2026-06-01T00:00:00.000Z", data: {} }));
    await importBackup(empty, "replace", db);
    expect(await db.habits.count()).toBe(0);
    expect(await db.habitLogs.count()).toBe(0);
  });

  it("merge adds missing logs once, keeps the newer habit, and never duplicates", async () => {
    const { h } = await seedHabits(db);
    const backup = await exportBackup({}, db);
    const renamed = { ...backup, data: { ...backup.data, habits: [{ ...h, title: "Stale name", updatedAt: "2020-01-01T00:00:00.000Z" }], habitLogs: [...backup.data.habitLogs, { id: "extra", habitId: h.id, date: "2026-11-30", createdAt: "2026-11-30T00:00:00.000Z" }] } };
    const report = await importBackup(renamed, "merge", db);
    expect(report.conflictsKeptLocal).toBe(1);
    expect((await db.habits.get(h.id))!.title).toBe("Walk");
    expect(await db.habitLogs.count()).toBe(3);
    await importBackup(renamed, "merge", db);
    expect(await db.habitLogs.count()).toBe(3);
  });

  it("skips logs whose habit is unknown and reports them", async () => {
    const backup = parseBackup(JSON.stringify({ format: "lifeos-backup", version: 3, exportedAt: "2026-06-01T00:00:00.000Z", data: { habitLogs: [{ id: "x", habitId: "ghost", date: "2026-11-30", createdAt: "2026-11-30T00:00:00.000Z" }] } }));
    for (const mode of ["replace", "merge"] as const) {
      const report = await importBackup(backup, mode, db);
      expect(report).toMatchObject({ skippedInvalid: 1, imported: { habitLogs: 0 } });
    }
    expect(await db.habitLogs.count()).toBe(0);
  });

  it("skips invalid habits and leaves demonstration habits out unless asked", async () => {
    const { h } = await seedHabits(db);
    await db.habits.put({ ...h, id: "demo_h", title: "Demo", origin: "demo" });
    expect((await exportBackup({}, db)).data.habits).toHaveLength(1);
    expect((await exportBackup({ includeDemo: true }, db)).data.habits).toHaveLength(2);
    const bad = parseBackup(JSON.stringify({ format: "lifeos-backup", version: 3, exportedAt: "2026-06-01T00:00:00.000Z", data: { habits: [{ id: "bad", title: "" }] } }));
    expect(await importBackup(bad, "merge", db)).toMatchObject({ skippedInvalid: 1 });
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
