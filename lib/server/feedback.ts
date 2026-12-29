import { desc, eq, sql } from "drizzle-orm";
import { N_FEEDBACK_DEVICE_MAX, N_FEEDBACK_IP_MAX, type FeedbackList, type FeedbackRequest } from "@/lib/feedback/protocol";
import * as schema from "@/lib/server/db/schema";
import { pruneRateLimits, S_DAY_LIMIT_PREFIX, takeRateLimit, type Db } from "@/lib/server/sync";

const N_DAY_MS = 86_400_000;
/** At most this many on the admin page (the newest). */
const N_LIST_MAX = 200;

/** Stores a feedback; false when today's limit is reached. IP address first: device ids are made up by the client. */
export async function addFeedback(db: Db, request: FeedbackRequest, sIpKey: string, nNow: number, sUserId: string | null = null): Promise<boolean> {
  await pruneRateLimits(db, nNow);
  if (!(await takeRateLimit(db, `${S_DAY_LIMIT_PREFIX}ip:${sIpKey}`, nNow, N_FEEDBACK_IP_MAX, N_DAY_MS))) return false;
  if (!(await takeRateLimit(db, `${S_DAY_LIMIT_PREFIX}dev:${request.sDeviceId}`, nNow, N_FEEDBACK_DEVICE_MAX, N_DAY_MS))) return false;
  await db.insert(schema.feedback).values({ at: nNow, text: request.text, device: request.device, installed: request.bInstalled, userId: sUserId, done: false });
  return true;
}

/** The inbox or the archive, newest first. "done" is the column's name from before the archive. */
export async function listFeedback(db: Db, bArchive = false): Promise<FeedbackList> {
  const f = schema.feedback;
  const [counts] = await db.select({ nTotal: sql<number>`count(*)`, nOpen: sql<number>`count(case when not ${f.done} then 1 end)` }).from(f);
  const aRows = await db
    .select({ id: f.id, at: f.at, text: f.text, device: f.device, bInstalled: f.installed, sName: schema.users.name, sWcaId: schema.users.wcaId })
    .from(f)
    .leftJoin(schema.users, eq(schema.users.id, f.userId))
    .where(eq(f.done, bArchive))
    .orderBy(desc(f.at), desc(f.id))
    .limit(N_LIST_MAX);
  const nOpen = Number(counts?.nOpen ?? 0);
  return {
    nOpen,
    nArchived: Number(counts?.nTotal ?? 0) - nOpen,
    aItems: aRows,
  };
}

export async function archiveFeedback(db: Db, id: number): Promise<void> {
  await db.update(schema.feedback).set({ done: true }).where(eq(schema.feedback.id, id));
}
