import { z } from "zod";
import { notionMappingSchema, type NotionItem } from "@/domain/schemas";
import { notionListSchema, notionPageSchema, transformMappedPage, transformSearchHit } from "@/integrations/transforms/notion";
import type { IntegrationResponse, ServerAdapter } from "@/integrations/types";
import { failureFromException, getJson, UpstreamFailure } from "./errors";

const API = "https://api.notion.com/v1";

export const notionParamsSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("search"), query: z.string().max(200).default("") }),
  z.object({ action: z.literal("database"), mapping: notionMappingSchema }),
]);
export type NotionParams = z.infer<typeof notionParamsSchema>;

export const notionAdapter: ServerAdapter<NotionItem, NotionParams> = {
  id: "notion",
  requiredEnv: ["NOTION_TOKEN"],
  isConfigured: (env) => Boolean(env.NOTION_TOKEN),
  async fetch(env, params, fetchImpl): Promise<IntegrationResponse<NotionItem>> {
    if (!env.NOTION_TOKEN) return { status: "not_configured", missing: ["NOTION_TOKEN"], message: "NOTION_TOKEN is not configured on the server." };
    const init = (body: unknown): RequestInit => ({
      method: "POST",
      headers: { Authorization: `Bearer ${env.NOTION_TOKEN}`, "Notion-Version": "2022-06-28", "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    try {
      if (params.action === "search") {
        const raw = await getJson(fetchImpl, `${API}/search`, init({ query: params.query, page_size: 20, filter: { property: "object", value: "page" }, sort: { direction: "descending", timestamp: "last_edited_time" } }), "Notion");
        const list = notionListSchema.parse(raw);
        const items = list.results.flatMap((r) => {
          const p = notionPageSchema.safeParse(r);
          const item = p.success ? transformSearchHit(p.data) : null;
          return item ? [item] : [];
        });
        return { status: "connected", items };
      }
      const raw = await getJson(fetchImpl, `${API}/databases/${encodeURIComponent(params.mapping.databaseId)}/query`, init({ page_size: 50, sorts: [{ timestamp: "last_edited_time", direction: "descending" }] }), "Notion");
      const list = notionListSchema.parse(raw);
      const items = list.results.flatMap((r) => {
        const p = notionPageSchema.safeParse(r);
        const item = p.success ? transformMappedPage(p.data, params.mapping) : null;
        return item ? [item] : [];
      });
      return { status: "connected", items };
    } catch (err) {
      if (err instanceof UpstreamFailure) return err.response as IntegrationResponse<NotionItem>;
      if (err instanceof z.ZodError) return { status: "error", message: "Notion returned data in an unexpected format." };
      return failureFromException(err, "Notion");
    }
  },
};
