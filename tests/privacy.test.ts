import { describe, expect, it } from "vitest";
import { authorise } from "@/server/auth";
import { buildAiPayload, canSendToAi } from "@/engine/privacy";
import { backupSchema, settingsSchema } from "@/domain/schemas";

describe("privacy and permission boundaries", () => {
  it("never sends data to an AI provider without per-category consent", () => {
    const sources = [
      { kind: "mail" as const, label: "Inbox", text: "private" },
      { kind: "tasks" as const, label: "Tasks", text: "fine" },
    ];
    const off = { mail: false, notion: false, tasks: false };
    expect(buildAiPayload(sources, off)).toEqual({ included: [], withheld: ["mail", "tasks"] });
    const some = buildAiPayload(sources, { ...off, tasks: true });
    expect(some.included.map((s) => s.kind)).toEqual(["tasks"]);
    expect(some.withheld).toEqual(["mail"]);
    expect(canSendToAi("mail", off)).toBe(false);
  });

  it("defaults all AI consent to off", () => {
    expect(settingsSchema.parse({ version: 1 }).aiConsent).toEqual({ mail: false, notion: false, tasks: false });
  });

  describe("server access key", () => {
    const h = (key?: string) => new Headers(key ? { "x-lifeos-key": key } : {});
    it("locks integration routes in production when no key is configured", () => {
      expect(authorise(h(), { NODE_ENV: "production" })).toEqual({ ok: false, reason: "no-key-configured" });
      expect(authorise(h("anything"), { NODE_ENV: "production" })).toEqual({ ok: false, reason: "no-key-configured" });
    });
    it("is open without a key only in local development", () => {
      expect(authorise(h(), { NODE_ENV: "development" })).toEqual({ ok: true });
    });
    it("requires the exact key when configured", () => {
      const env = { NODE_ENV: "production", LIFEOS_ACCESS_KEY: "s3cret-key" };
      expect(authorise(h("s3cret-key"), env)).toEqual({ ok: true });
      expect(authorise(h("wrong"), env)).toEqual({ ok: false, reason: "bad-key" });
      expect(authorise(h(), env)).toEqual({ ok: false, reason: "bad-key" });
      expect(authorise(h("s3cret-ke"), env)).toEqual({ ok: false, reason: "bad-key" });
    });
  });

  it("rejects non-LifeOS files as backups", () => {
    expect(backupSchema.safeParse({ format: "other" }).success).toBe(false);
  });
});
