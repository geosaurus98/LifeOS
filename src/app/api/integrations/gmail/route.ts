import { gmailAdapter } from "@/server/google";
import { guard, respond } from "@/server/route-helpers";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const denied = guard(request);
  if (denied) return denied;
  return respond(await gmailAdapter.fetch(process.env, undefined, fetch));
}
