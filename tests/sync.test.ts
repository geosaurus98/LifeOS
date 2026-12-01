import { describe, expect, it } from "vitest";
import { mergeById, normaliseUrl, planExternalTaskSync, type IncomingTask } from "@/engine/sync";
import { notionItemsToIncomingTasks } from "@/integrations/transforms/notion";
import { task } from "./helpers";

const NOW = "2026-12-01T00:00:00.000Z";
let n = 0;
const id = () => `new${++n}`;
const inc = (over: Partial<IncomingTask> = {}): IncomingTask => ({ source: "notion", externalId: "abc", title: "Write report", due: "2026-12-10", done: false, url: "https://www.notion.so/Write-report-abc", linkKind: "notion", ...over });

describe("external task synchronisation", () => {
  it("creates a task once and never duplicates on re-sync", () => {
    const first = planExternalTaskSync([], [inc()], NOW, id);
    expect(first.inserts).toHaveLength(1);
    expect(first.inserts[0]).toMatchObject({ origin: "external", externalKey: "notion:abc", status: "inbox" });
    const second = planExternalTaskSync(first.inserts, [inc()], NOW, id);
    expect(second.inserts).toHaveLength(0);
    expect(second.unchanged).toBe(1);
  });

  it("de-duplicates repeated records within one payload", () => {
    expect(planExternalTaskSync([], [inc(), inc()], NOW, id).inserts).toHaveLength(1);
  });

  it("matches an existing task by linked URL, even without an external key", () => {
    const existing = task({ id: "local", title: "Write report", links: [{ kind: "notion", url: "https://notion.so/Write-report-abc/" }] });
    const plan = planExternalTaskSync([existing], [inc({ url: "https://www.notion.so/Write-report-abc" })], NOW, id);
    // Different host (notion.so vs www.notion.so) is a different page URL: no false match.
    expect(plan.inserts).toHaveLength(1);
    const same = task({ id: "local2", links: [{ kind: "notion", url: "https://www.notion.so/Write-report-abc/#section" }] });
    const plan2 = planExternalTaskSync([same], [inc()], NOW, id);
    expect(plan2.inserts).toHaveLength(0);
    expect(plan2.updates[0]?.externalKey).toBe("notion:abc");
  });

  it("updates external fields when the task has not been edited locally", () => {
    const synced = task({ id: "t", title: "Old", due: "2026-12-05", externalKey: "notion:abc", lastSyncedAt: "2026-11-25T00:00:00.000Z", updatedAt: "2026-11-25T00:00:00.000Z" });
    const plan = planExternalTaskSync([synced], [inc({ title: "New title", due: "2026-12-12", done: true })], NOW, id);
    expect(plan.conflicts).toEqual([]);
    expect(plan.updates[0]).toMatchObject({ title: "New title", due: "2026-12-12", status: "done", lastSyncedAt: NOW });
  });

  it("keeps local edits and reports a conflict when both sides changed", () => {
    const edited = task({ id: "t", title: "My title", externalKey: "notion:abc", due: "2026-12-10", lastSyncedAt: "2026-11-25T00:00:00.000Z", updatedAt: "2026-11-28T00:00:00.000Z" });
    const plan = planExternalTaskSync([edited], [inc({ title: "Their title" })], NOW, id);
    expect(plan.conflicts).toEqual([{ taskId: "t", field: "title", local: "My title", external: "Their title" }]);
    expect(plan.updates[0]?.title).toBe("My title");
    expect(plan.updates[0]?.localOverrides).toContain("title");
    // Once pinned, later syncs leave the title alone and raise no further conflict.
    const again = planExternalTaskSync(plan.updates, [inc({ title: "Their title" })], "2026-12-02T00:00:00.000Z", id);
    expect(again.conflicts).toEqual([]);
    expect(again.updates[0]?.title ?? "My title").toBe("My title");
  });

  it("never overwrites locally owned fields", () => {
    const t = task({ id: "t", externalKey: "notion:abc", title: "Write report", due: "2026-12-10", importance: 4, estimateMin: 90, context: "work", projectId: "p", notes: "mine", lastSyncedAt: "2026-11-25T00:00:00.000Z", updatedAt: "2026-11-25T00:00:00.000Z" });
    const plan = planExternalTaskSync([t], [inc({ due: "2026-12-20" })], NOW, id);
    expect(plan.updates[0]).toMatchObject({ importance: 4, estimateMin: 90, context: "work", projectId: "p", notes: "mine", due: "2026-12-20" });
  });

  it("normalises URLs", () => {
    expect(normaliseUrl("https://WWW.Notion.so/My-Page-1234/#x")).toBe("https://www.notion.so/MyPage1234");
  });

  it("only turns tasks-kind Notion items into tasks", () => {
    const items = [
      { id: "aaaa-bbbb", title: "T", url: "https://notion.so/t", kind: "tasks" as const, status: "Done", done: true, due: null, lastEditedAt: null, mappingId: "m" },
      { id: "cccc", title: "D", url: "https://notion.so/d", kind: "decisions" as const, status: null, done: false, due: null, lastEditedAt: null, mappingId: "m" },
    ];
    const out = notionItemsToIncomingTasks(items);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ externalId: "aaaabbbb", done: true });
  });
});

describe("record merging", () => {
  const r = (id: string, updatedAt: string) => ({ id, updatedAt });
  it("keeps the newest version of each record", () => {
    const res = mergeById([r("a", "2026-01-02"), r("b", "2026-01-01")], [r("a", "2026-01-01"), r("b", "2026-01-05"), r("c", "2026-01-01")]);
    expect(res).toMatchObject({ added: 1, updated: 1, keptLocal: 1 });
    expect(Object.fromEntries(res.merged.map((x) => [x.id, x.updatedAt]))).toEqual({ a: "2026-01-02", b: "2026-01-05", c: "2026-01-01" });
  });
});
