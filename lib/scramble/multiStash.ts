import * as z from "zod/mini";
import { N_MULTI_MAX_CUBES, N_MULTI_MIN_CUBES } from "@/lib/stats/multi";

/*
 * The scrambles of the open MultiBLD attempt, kept in localStorage like its clock (eventClock.ts): the cubes are
 * scrambled long before the result is entered, and the app may be closed or another tab opened in between.
 */

const S_KEY = "timeroni.multiScrambles.v1";

const attemptSchema = z.object({
  sSessionId: z.string().check(z.minLength(1), z.maxLength(64)),
  nCubes: z.number().check(z.int(), z.gte(N_MULTI_MIN_CUBES), z.lte(N_MULTI_MAX_CUBES)),
  aScrambles: z.array(z.string()).check(z.maxLength(N_MULTI_MAX_CUBES)),
});
export type MultiAttempt = z.infer<typeof attemptSchema>;

export function loadMultiAttempt(sSessionId: string): MultiAttempt | null {
  try {
    const parsed = attemptSchema.safeParse(JSON.parse(localStorage.getItem(S_KEY) ?? "null"));
    return parsed.success && parsed.data.sSessionId === sSessionId ? parsed.data : null;
  } catch (error) {
    // Unreadable storage: new scrambles are made.
    console.warn("MultiBLD scrambles not readable", error);
    return null;
  }
}

export function saveMultiAttempt(attempt: MultiAttempt): void {
  try {
    localStorage.setItem(S_KEY, JSON.stringify(attempt));
  } catch (error) {
    // Storage full or blocked: the scrambles last as long as the page stays open.
    console.warn("MultiBLD scrambles not saved", error);
  }
}
