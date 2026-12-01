import { NextResponse } from "next/server";
import { authorise, lockedMessage } from "./auth";
import type { IntegrationResponse } from "@/integrations/types";

/** Run the access-key check; returns a response when the request must be rejected. */
export function guard(request: Request): NextResponse | null {
  const auth = authorise(request.headers, process.env);
  if (auth.ok) return null;
  const body: IntegrationResponse<never> = { status: "locked", message: lockedMessage(auth.reason) };
  return NextResponse.json(body, { status: 401, headers: { "Cache-Control": "no-store" } });
}

export function respond<T>(body: IntegrationResponse<T>): NextResponse {
  return NextResponse.json(body, { headers: { "Cache-Control": "no-store" } });
}
