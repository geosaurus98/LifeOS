import { z } from "zod";
import { notionItemSchema, type NotionItem, type NotionMapping } from "@/domain/schemas";
import type { IncomingTask } from "@/engine/sync";
import { nzDate } from "@/lib/time";

const richText = z.array(z.object({ plain_text: z.string() })).default([]);

export const notionPageSchema = z.object({
  id: z.string(),
  url: z.url(),
  last_edited_time: z.string().optional(),
  archived: z.boolean().optional(),
  in_trash: z.boolean().optional(),
  properties: z.record(z.string(), z.unknown()).default({}),
});
export type NotionPage = z.infer<typeof notionPageSchema>;

export const notionListSchema = z.object({ results: z.array(z.unknown()).default([]) });

const titleProp = z.object({ type: z.literal("title"), title: richText });
const selectLike = z.object({ name: z.string() }).nullable();
const statusProp = z.object({ type: z.literal("status"), status: selectLike });
const selectProp = z.object({ type: z.literal("select"), select: selectLike });
const checkboxProp = z.object({ type: z.literal("checkbox"), checkbox: z.boolean() });
const dateProp = z.object({ type: z.literal("date"), date: z.object({ start: z.string() }).nullable() });

/** First `title`-typed property's text, for pages whose title property has an unknown name. */
export function pageTitle(page: NotionPage, preferred?: string): string {
  const candidates = preferred ? [page.properties[preferred], ...Object.values(page.properties)] : Object.values(page.properties);
  for (const c of candidates) {
    const t = titleProp.safeParse(c);
    if (t.success) {
      const text = t.data.title.map((x) => x.plain_text).join("").trim();
      if (text) return text;
    }
  }
  return "Untitled";
}

function statusOf(page: NotionPage, prop: string | null): { label: string | null; checkbox: boolean | null } {
  if (!prop) return { label: null, checkbox: null };
  const raw = page.properties[prop];
  const s = statusProp.safeParse(raw);
  if (s.success) return { label: s.data.status?.name ?? null, checkbox: null };
  const sel = selectProp.safeParse(raw);
  if (sel.success) return { label: sel.data.select?.name ?? null, checkbox: null };
  const cb = checkboxProp.safeParse(raw);
  if (cb.success) return { label: cb.data.checkbox ? "Done" : "Not done", checkbox: cb.data.checkbox };
  return { label: null, checkbox: null };
}

function dueOf(page: NotionPage, prop: string | null): string | null {
  if (!prop) return null;
  const d = dateProp.safeParse(page.properties[prop]);
  if (!d.success || !d.data.date) return null;
  const start = d.data.date.start;
  // Date-only values are already calendar dates; date-times are converted to NZ local.
  return /^\d{4}-\d{2}-\d{2}$/.test(start) ? start : nzDate(start);
}

/** Transform a page from a mapped database using the user's property mapping. */
export function transformMappedPage(page: NotionPage, mapping: NotionMapping): NotionItem | null {
  if (page.archived || page.in_trash) return null;
  const { label, checkbox } = statusOf(page, mapping.statusProperty);
  const done = checkbox ?? (label !== null && mapping.doneValues.some((v) => v.toLowerCase() === label.toLowerCase()));
  return notionItemSchema.parse({
    id: page.id,
    title: pageTitle(page, mapping.titleProperty),
    url: page.url,
    kind: mapping.kind,
    status: label,
    done,
    due: dueOf(page, mapping.dueProperty),
    lastEditedAt: page.last_edited_time ?? null,
    mappingId: mapping.id,
  });
}

/** Transform a plain search hit (no mapping available). */
export function transformSearchHit(page: NotionPage): NotionItem | null {
  if (page.archived || page.in_trash) return null;
  return notionItemSchema.parse({
    id: page.id,
    title: pageTitle(page),
    url: page.url,
    kind: "page",
    status: null,
    done: false,
    due: null,
    lastEditedAt: page.last_edited_time ?? null,
    mappingId: null,
  });
}

/** Items from a "tasks" mapped database that should appear as LifeOS tasks. */
export function notionItemsToIncomingTasks(items: readonly NotionItem[]): IncomingTask[] {
  return items
    .filter((i) => i.kind === "tasks")
    .map((i) => ({ source: "notion" as const, externalId: i.id.replace(/-/g, ""), title: i.title, due: i.due, done: i.done, url: i.url, linkKind: "notion" as const }));
}
