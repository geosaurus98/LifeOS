import { INTEGRATIONS } from "@/integrations/registry";
import { guard } from "@/server/route-helpers";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/** Reports which integrations have server configuration. Never returns any secret values. */
export async function GET(request: Request) {
  const denied = guard(request);
  if (denied) return denied;
  const env = process.env;
  const out = INTEGRATIONS.map((i) => {
    const missing = i.requiredEnv.filter((k) => !env[k]);
    return { id: i.id, configured: missing.length === 0, missing, hasOptionalToken: i.optionalEnv.some((k) => Boolean(env[k])) };
  });
  return NextResponse.json({ integrations: out }, { headers: { "Cache-Control": "no-store" } });
}
