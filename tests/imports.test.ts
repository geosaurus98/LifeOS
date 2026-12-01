import { afterEach, beforeEach, describe, expect, it } from "vitest";
import Dexie from "dexie";
import { LifeOsDatabase } from "@/db/database";
import { getFormLabSnapshot, importDecisionLabDecisions, saveFormLabSnapshot } from "@/db/repo";
import { extractDecisionLabDecisions } from "@/integrations/imports/decisionlab";
import { ImportError, summariseFormLab } from "@/integrations/imports/formlab";
import { nzDate } from "@/lib/time";
import { TODAY } from "./helpers";

const formlab = (tables: Record<string, unknown[]>) => ({ format: "formlab-backup", schemaVersion: 2, exportedAt: "2026-12-01T00:00:00.000Z", app: { name: "FormLab", version: "0.1.0" }, tables });
const summarise = (raw: unknown) => summariseFormLab(raw, TODAY, "2026-12-01T01:00:00.000Z", nzDate);

describe("FormLab import", () => {
  const raw = formlab({
    workouts: [
      { status: "completed", startedAt: "2026-11-30T20:00:00Z", extra: "ignored" }, // 1 Dec NZ
      { status: "completed", startedAt: "2026-11-20T08:00:00Z" },
      { status: "completed", startedAt: "2026-10-01T08:00:00Z" },
      { status: "discarded", startedAt: "2026-11-29T08:00:00Z" },
      { status: "completed", startedAt: "garbage" },
      { nonsense: true },
    ],
    foodLog: [{ date: "2026-12-01", name: "secret meal" }, { date: "2026-12-01" }, { date: "2026-11-28" }, { date: "2026-11-01" }, { date: "bad" }],
    body: [{ date: "2026-10-20", weightKg: 80 }, { date: "2026-11-30", weightKg: 78.4 }, { date: "2026-11-15", weightKg: null }],
  });

  it("derives a summary, counting only completed workouts and valid rows", () => {
    expect(summarise(raw)).toMatchObject({
      lastWorkoutDate: "2026-12-01",
      workoutsLast7Days: 1,
      workoutsLast28Days: 2,
      foodLogDaysLast7: 2,
      latestWeightKg: 78.4,
      latestWeightDate: "2026-11-30",
      weightChange28DaysKg: -1.6,
    });
  });

  it("keeps nothing but summary numbers", () => {
    expect(JSON.stringify(summarise(raw))).not.toContain("secret meal");
  });

  it("handles empty backups and rejects other files", () => {
    expect(summarise(formlab({}))).toMatchObject({ lastWorkoutDate: null, latestWeightKg: null, weightChange28DaysKg: null, workoutsLast28Days: 0 });
    expect(() => summarise({ format: "decisionlab-backup" })).toThrow(ImportError);
  });

  it("stores and reads the snapshot", async () => {
    const db = new LifeOsDatabase(`imp-${Math.random()}`);
    await db.open();
    expect(await getFormLabSnapshot(db)).toBeNull();
    await saveFormLabSnapshot(summarise(raw), db);
    expect((await getFormLabSnapshot(db))?.workoutsLast28Days).toBe(2);
    db.close();
    await Dexie.delete(db.name);
  });
});

describe("DecisionLab import", () => {
  const backup = {
    format: "decisionlab-backup",
    version: 4,
    exportedAt: "2026-12-01T00:00:00.000Z",
    data: {
      decisions: [
        { id: "a", title: "Buy or lease a car", status: "considering", options: [{ id: "o", name: "Buy", upfrontCost: 2500000, monthlyCost: 0 }] },
        { id: "b", title: "Old choice", status: "reviewed" },
        { id: "c", title: "Chosen", status: "decided" },
        { id: "d", title: "   ", status: "considering" },
      ],
      transactions: [{ id: "t1", description: "PRIVATE PAYMENT", amount: -12345 }],
      accounts: [{ id: "acc", name: "Everyday" }],
    },
  };

  it("extracts only decisions still being considered, never financial data", () => {
    const r = extractDecisionLabDecisions(backup);
    expect(r.decisions).toEqual([{ externalKey: "decisionlab:a", title: "Buy or lease a car" }]);
    expect(r.skipped).toBe(1);
    const text = JSON.stringify(r);
    expect(text).not.toContain("PRIVATE");
    expect(text).not.toContain("2500000");
  });

  it("explains encrypted and foreign files", () => {
    expect(() => extractDecisionLabDecisions({ format: "decisionlab-encrypted-backup" })).toThrow(/encrypted/);
    expect(() => extractDecisionLabDecisions({ format: "formlab-backup" })).toThrow(ImportError);
  });

  describe("into the database", () => {
    let db: LifeOsDatabase;
    beforeEach(async () => {
      db = new LifeOsDatabase(`imp2-${Math.random()}`);
      await db.open();
    });
    afterEach(async () => {
      db.close();
      await Dexie.delete(db.name);
    });

    it("is idempotent and never overwrites your edits", async () => {
      const items = extractDecisionLabDecisions(backup).decisions;
      expect(await importDecisionLabDecisions(items, "https://example.com/dl", db)).toEqual({ added: 1, alreadyPresent: 0 });
      const [d] = await db.decisions.toArray();
      expect(d).toMatchObject({ status: "open", origin: "external", externalKey: "decisionlab:a", decisionLabUrl: "https://example.com/dl" });
      await db.decisions.update(d!.id, { title: "My own title", status: "decided" });
      expect(await importDecisionLabDecisions(items, null, db)).toEqual({ added: 0, alreadyPresent: 1 });
      expect(await db.decisions.count()).toBe(1);
      expect(await db.decisions.get(d!.id)).toMatchObject({ title: "My own title", status: "decided" });
    });

    it("de-duplicates repeats within one file", async () => {
      const item = { externalKey: "decisionlab:z", title: "Z" };
      expect((await importDecisionLabDecisions([item, item], null, db)).added).toBe(1);
    });
  });
});
