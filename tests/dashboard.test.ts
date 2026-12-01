import { describe, expect, it } from "vitest";
import { DASHBOARD_CARD_IDS } from "@/domain/schemas";
import { defaultDashboard, moveCard, normaliseDashboard, updateCard, visibleCards } from "@/engine/dashboard";
import { parseQuickAdd } from "@/engine/quickadd";
import { searchEntries, type SearchEntry } from "@/engine/search";
import { TODAY } from "./helpers";

describe("dashboard configuration", () => {
  it("defaults to every card present exactly once", () => {
    const cfg = defaultDashboard();
    expect(cfg.cards.map((c) => c.id)).toEqual([...DASHBOARD_CARD_IDS]);
  });

  it("reorders, hides and resizes cards immutably", () => {
    const cfg = defaultDashboard();
    const moved = moveCard(cfg, "calendar", -1);
    expect(moved.cards[0]?.id).toBe("calendar");
    expect(cfg.cards[0]?.id).toBe("priorities");
    expect(moveCard(cfg, "priorities", -1)).toBe(cfg); // no-op at the edge
    const hidden = updateCard(moved, "tasks", { visible: false });
    expect(visibleCards(hidden).map((c) => c.id)).not.toContain("tasks");
    expect(updateCard(cfg, "goals", { size: "lg" }).cards.find((c) => c.id === "goals")?.size).toBe("lg");
  });

  it("focused mode shows only cards flagged for focus", () => {
    const focused = { ...defaultDashboard(), focusMode: true };
    expect(visibleCards(focused).map((c) => c.id)).toEqual(["priorities", "calendar", "deadlines", "attention"]);
    // A hidden card stays hidden even in focus mode.
    expect(visibleCards(updateCard(focused, "calendar", { visible: false })).map((c) => c.id)).not.toContain("calendar");
  });

  it("repairs stored configuration: bad input resets, unknown/duplicate cards dropped, new cards appended hidden", () => {
    expect(normaliseDashboard({ nonsense: true })).toEqual(defaultDashboard());
    const stored = { version: 1, focusMode: false, cards: [{ id: "goals", visible: true, size: "md", focus: false }, { id: "goals", visible: false, size: "sm", focus: false }, { id: "retired", visible: true, size: "md", focus: false }] };
    const out = normaliseDashboard(stored);
    expect(out.cards.filter((c) => c.id === "goals")).toHaveLength(1);
    expect(out.cards).toHaveLength(DASHBOARD_CARD_IDS.length);
    expect(out.cards.find((c) => c.id === "mail")?.visible).toBe(false);
  });
});

describe("quick add parsing", () => {
  it("extracts due date, context, importance and estimate", () => {
    expect(parseQuickAdd("Book flights fri #travel !3 ~45m", TODAY)).toEqual({ title: "Book flights", due: "2026-12-04", context: "travel", importance: 3, estimateMin: 45 });
    expect(parseQuickAdd("Call bank tomorrow ~1h30m", TODAY)).toMatchObject({ title: "Call bank", due: "2026-12-02", estimateMin: 90 });
  });
  it("picks the next occurrence of today's weekday a week ahead and leaves unknown tags in the title", () => {
    expect(parseQuickAdd("Review tue", TODAY).due).toBe("2026-12-08");
    expect(parseQuickAdd("Fix #unknown thing", TODAY)).toMatchObject({ title: "Fix #unknown thing", context: null });
    expect(parseQuickAdd("Pay rent 2026-12-15", TODAY).due).toBe("2026-12-15");
  });
});

describe("global search", () => {
  const entries: SearchEntry[] = [
    { id: "1", kind: "project", title: "Weather node firmware", href: "/projects" },
    { id: "2", kind: "task", title: "Order PCBs for weather station", href: "/plan" },
    { id: "3", kind: "app", title: "FormLab", subtitle: "Nutrition and gym", href: "https://x.test", external: true },
    { id: "4", kind: "mail", title: "Booking confirmation", subtitle: "Airline", href: "https://x.test", demo: true },
  ];
  it("requires every term to match and ranks prefix matches first", () => {
    expect(searchEntries(entries, "weather").map((e) => e.id)).toEqual(["1", "2"]);
    expect(searchEntries(entries, "weather pcb").map((e) => e.id)).toEqual(["2"]);
    expect(searchEntries(entries, "gym").map((e) => e.id)).toEqual(["3"]);
    expect(searchEntries(entries, "nothing")).toEqual([]);
    expect(searchEntries(entries, "   ")).toEqual([]);
  });
});

import { inferLinkKind, parseLinks, safeHref } from "@/lib/links";
describe("link safety and validation", () => {
  it("infers link kinds and rejects non-http URLs", () => {
    expect(inferLinkKind("https://www.notion.so/x")).toBe("notion");
    expect(inferLinkKind("https://github.com/a/b/issues/1")).toBe("github");
    expect(parseLinks("javascript:alert(1)\nhttps://calendar.google.com/e\nnot a url").map((l) => l.kind)).toEqual(["calendar"]);
    expect(safeHref("javascript:alert(1)")).toBeNull();
    expect(safeHref("https://x.test")).toBe("https://x.test");
  });
});
