import { calendarAdapter, calendarParamsSchema } from "@/server/google";
import { guard, respond } from "@/server/route-helpers";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const denied = guard(request);
  if (denied) return denied;
  const url = new URL(request.url);
  const params = calendarParamsSchema.safeParse({ from: url.searchParams.get("from"), to: url.searchParams.get("to") });
  if (!params.success) return respond({ status: "error", message: "from and to must be YYYY-MM-DD dates." });
  return respond(await calendarAdapter.fetch(process.env, params.data, fetch));
}
