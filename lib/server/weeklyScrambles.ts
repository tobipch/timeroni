import { randomInt } from "node:crypto";
import { and, asc, eq, lte, sql } from "drizzle-orm";
import { bld5Scramble, randomMoveScramble } from "@/lib/scramble/bigCubeMethods";
import { randomClockScramble } from "@/lib/scramble/clock";
import { longScramble2x2 } from "@/lib/scramble/solve2x2";
import { random2x2State } from "@/lib/scramble/subsets";
import * as schema from "@/lib/server/db/schema";
import type { Db } from "@/lib/server/sync";
import type { WeeklyEventId } from "@/lib/weekly/rules";

/** Cannot be predicted, unlike Math.random (people compete with these scrambles). */
const secureRandom = (): number => randomInt(2 ** 40) / 2 ** 40;

/**
 * One scramble, the same kinds as on the timer (lib/scramble/cubing.ts). cubing.js runs its search in a
 * worker thread here; it is not bundled (next.config.ts, serverExternalPackages).
 */
export async function generateWeeklyScramble(event: WeeklyEventId): Promise<string> {
  if (event === "222") return longScramble2x2(random2x2State("o222", secureRandom));
  if (event === "555" || event === "666" || event === "777") return randomMoveScramble(Number(event[0]), secureRandom);
  if (event === "555bf") return bld5Scramble(secureRandom);
  if (event === "clock") return randomClockScramble(secureRandom);
  const [{ setSearchDebug }, { randomScrambleForEvent }] = await Promise.all([import("cubing/search"), import("cubing/scramble")]);
  setSearchDebug({ logPerf: false });
  return (await randomScrambleForEvent(event === "333mbf" ? "333bf" : event)).toString();
}

const M_RUNNING = new Map<string, Promise<void>>();

/**
 * The first nCount scrambles of an event in a week, made when they are missing. Two servers may make them at the
 * same time: the row that is stored first counts for everyone.
 */
export async function weeklyScrambles(db: Db, nWeek: number, event: WeeklyEventId, nCount: number, generate: (event: WeeklyEventId) => Promise<string> = generateWeeklyScramble): Promise<string[]> {
  const t = schema.wcScrambles;
  const read = () => db.select({ n: t.n, scramble: t.scramble }).from(t).where(and(eq(t.week, nWeek), eq(t.event, event), lte(t.n, nCount))).orderBy(asc(t.n));
  const sKey = `${nWeek}:${event}`;
  for (;;) {
    const aRows = await read();
    if (aRows.length >= nCount) return aRows.map((row) => row.scramble);
    const running = M_RUNNING.get(sKey);
    if (running) {
      // A failure is reported to the request that made them; this one tries again itself.
      await running.catch(() => undefined);
      continue;
    }
    const setKnown = new Set(aRows.map((row) => row.n));
    const make = async () => {
      for (let n = 1; n <= nCount; n++) {
        if (setKnown.has(n)) continue;
        const scramble = await generate(event);
        await db
          .insert(t)
          .values({ week: nWeek, event, n, scramble })
          .onDuplicateKeyUpdate({ set: { scramble: sql`${t.scramble}` } });
      }
    };
    const made = make();
    M_RUNNING.set(sKey, made);
    try {
      await made;
    } finally {
      M_RUNNING.delete(sKey);
    }
  }
}
