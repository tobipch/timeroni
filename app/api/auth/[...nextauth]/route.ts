import type { NextRequest } from "next/server";
import { handlers } from "@/lib/server/auth";
import { isSyncConfigured } from "@/lib/server/env";

export const dynamic = "force-dynamic";

function notConfigured(): Response {
  return Response.json({ error: "Sign-in is not set up on this server." }, { status: 503 });
}

export function GET(request: NextRequest): Promise<Response> | Response {
  return isSyncConfigured() ? handlers.GET(request) : notConfigured();
}

export function POST(request: NextRequest): Promise<Response> | Response {
  return isSyncConfigured() ? handlers.POST(request) : notConfigured();
}
