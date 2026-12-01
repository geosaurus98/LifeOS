import { notionAdapter, notionParamsSchema } from "@/server/notion";
import { guard, respond } from "@/server/route-helpers";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const denied = guard(request);
  if (denied) return denied;
  const body = notionParamsSchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return respond({ status: "error", message: "Invalid request." });
  return respond(await notionAdapter.fetch(process.env, body.data, fetch));
}
