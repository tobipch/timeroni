import { after } from "next/server";
import { isAdmin } from "@/lib/server/admin";
import { auth } from "@/lib/server/auth";
import { getDb } from "@/lib/server/db/client";
import { isDbPaused, isSyncConfigured } from "@/lib/server/env";
import { ensureUser, takeRateLimit } from "@/lib/server/sync";
import { wcaLookup } from "@/lib/server/wca";
import { handleWeekly, N_WEEKLY_RATE_MAX, WeeklyRefused } from "@/lib/server/weekly";
import { weeklyScrambles } from "@/lib/server/weeklyScrambles";
import { weeklyRequestSchema, type WeeklyError } from "@/lib/weekly/protocol";
import { weekEndMs, weeklyFormat } from "@/lib/weekly/rules";

export const dynamic = "force-dynamic";
/** The first scrambles of a week may have to be made (a few seconds, 60 cubes of MultiBLD longer). */
export const maxDuration = 60;

const N_BODY_MAX = 4000;
const M_STATUS: Record<WeeklyError, number> = { unavailable: 503, signin: 401, rate: 429, over: 409, changed: 409, record: 422, impossible: 422, solution: 422, failed: 400 };

const refuse = (error: WeeklyError, nStatus = M_STATUS[error]): Response => Response.json({ error }, { status: nStatus, headers: { "Cache-Control": "no-store" } });

/** Weekly Competition: signed-in WCA accounts only (lib/server/weekly.ts). */
export async function POST(request: Request): Promise<Response> {
  if (!isSyncConfigured() || isDbPaused()) return refuse("unavailable");
  const session = await auth();
  const user = session?.user as { id?: string; name?: string | null; image?: string | null; wcaId?: string | null } | undefined;
  if (!user?.id) return refuse("signin");
  const sBody = await request.text();
  if (sBody.length > N_BODY_MAX) return refuse("failed", 413);
  let raw: unknown;
  try {
    raw = JSON.parse(sBody);
  } catch {
    // Not JSON: refused like any other invalid request.
    raw = null;
  }
  const parsed = weeklyRequestSchema.safeParse(raw);
  if (!parsed.success) return refuse("failed");
  const nNow = Date.now();
  const sWcaId = user.wcaId ?? null;
  try {
    const db = getDb();
    await ensureUser(db, { id: user.id, wcaId: sWcaId, name: user.name ?? "", avatarUrl: user.image ?? null }, nNow);
    if (!(await takeRateLimit(db, `wc:${user.id}`, nNow, N_WEEKLY_RATE_MAX))) return refuse("rate");
    const state = await handleWeekly(db, { wca: wcaLookup }, { sId: user.id, sWcaId, bAdmin: isAdmin(sWcaId) }, parsed.data, nNow);
    if (state.kind === "event" && nNow < weekEndMs(state.nWeek) && state.sValue === null) {
      // The scrambles of this event are ready before they are asked for.
      after(() => weeklyScrambles(db, state.nWeek, state.event, state.event === "333mbf" ? 10 : weeklyFormat(state.event).nAttempts).catch((error: unknown) => console.error("Weekly scrambles", error)));
    }
    return Response.json(state, { headers: { "Cache-Control": "no-store" } });
  } catch (error: unknown) {
    if (error instanceof WeeklyRefused) return refuse(error.code);
    console.error("Weekly", error instanceof Error ? error.message : String(error));
    return refuse("failed", 500);
  }
}
