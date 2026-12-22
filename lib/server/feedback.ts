import { desc, eq, sql } from "drizzle-orm";
import { N_FEEDBACK_DEVICE_MAX, N_FEEDBACK_IP_MAX, type FeedbackAction, type FeedbackList, type FeedbackRequest } from "@/lib/feedback/protocol";
import * as schema from "@/lib/server/db/schema";
import { pruneRateLimits, S_DAY_LIMIT_PREFIX, takeRateLimit, type Db } from "@/lib/server/sync";

const N_DAY_MS = 86_400_000;
/** At most this many on the admin page (the newest). */
const N_LIST_MAX = 200;

/** Stores a feedback; false when today's limit is reached. IP address first: device ids are made up by the client. */
export async function addFeedback(db: Db, request: FeedbackRequest, sIpKey: string, nNow: number): Promise<boolean> {
  await pruneRateLimits(db, nNow);
  if (!(await takeRateLimit(db, `${S_DAY_LIMIT_PREFIX}ip:${sIpKey}`, nNow, N_FEEDBACK_IP_MAX, N_DAY_MS))) return false;
  if (!(await takeRateLimit(db, `${S_DAY_LIMIT_PREFIX}dev:${request.sDeviceId}`, nNow, N_FEEDBACK_DEVICE_MAX, N_DAY_MS))) return false;
  await db.insert(schema.feedback).values({ at: nNow, text: request.text, device: request.device, installed: request.bInstalled, done: false });
  return true;
}

export async function listFeedback(db: Db): Promise<FeedbackList> {
  const f = schema.feedback;
  const [counts] = await db.select({ nTotal: sql<number>`count(*)`, nOpen: sql<number>`count(case when not ${f.done} then 1 end)` }).from(f);
  const aRows = await db.select().from(f).orderBy(desc(f.at), desc(f.id)).limit(N_LIST_MAX);
  return {
    nTotal: Number(counts?.nTotal ?? 0),
    nOpen: Number(counts?.nOpen ?? 0),
    aItems: aRows.map((row) => ({ id: row.id, at: row.at, text: row.text, device: row.device, bInstalled: row.installed, bDone: row.done })),
  };
}

export async function changeFeedback(db: Db, id: number, action: FeedbackAction): Promise<void> {
  if (action === "delete") await db.delete(schema.feedback).where(eq(schema.feedback.id, id));
  else await db.update(schema.feedback).set({ done: action === "done" }).where(eq(schema.feedback.id, id));
}
