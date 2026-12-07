import * as z from "zod/mini";
import { A_EVENT_IDS } from "@/lib/scramble/events";

/** Data model, validated with Zod wherever data crosses a boundary (DB reads, WAL, later import/sync). */

const N_MAX_TIME_MS = 24 * 60 * 60 * 1000;

const penaltySchema = z.enum(["none", "plus2", "dnf"]);

/** Maximum comment length (characters). */
export const N_COMMENT_MAX = 500;

export const solveSchema = z.object({
  id: z.uuid(),
  sessionId: z.uuid(),
  timeMs: z.number().check(z.int(), z.gte(0), z.lte(N_MAX_TIME_MS)),
  penalty: penaltySchema,
  /** 12000: MultiBLD keeps one 3BLD scramble per cube, up to 100 cubes (~80 characters each). */
  scramble: z.string().check(z.maxLength(12000)),
  event: z.enum(A_EVENT_IDS),
  /** Cumulative split points (ms from start), last one equals timeMs. */
  phasesMs: z.optional(z.array(z.number().check(z.int(), z.gte(0), z.lte(N_MAX_TIME_MS))).check(z.minLength(1), z.maxLength(10))),
  comment: z.optional(z.string().check(z.maxLength(N_COMMENT_MAX))),
  /** Comp sim: the round this solve belongs to. */
  roundId: z.optional(z.uuid()),
  /** MultiBLD: cubes solved / attempted (timeMs is the time, penalty "dnf" when the result is a DNF). */
  multi: z.optional(z.object({ solved: z.number().check(z.int(), z.gte(0), z.lte(200)), attempted: z.number().check(z.int(), z.gte(2), z.lte(200)) }).check(z.refine((m) => m.solved <= m.attempted))),
  /** Scramble type id (lib/scramble/scrambleTypes.ts); none = WCA. A plain string, so ids added later stay valid here. */
  scrambleType: z.optional(z.string().check(z.regex(/^[a-z0-9_]{1,32}$/))),
  createdAt: z.number().check(z.int(), z.gte(0)),
  updatedAt: z.number().check(z.int(), z.gte(0)),
  deleted: z.boolean(),
});

export type Solve = z.infer<typeof solveSchema>;

export const sessionSettingsSchema = z.object({
  nHoldMs: z.number().check(z.int(), z.gte(0), z.lte(1000)),
  bInspection: z.boolean(),
  bManualEntry: z.boolean(),
  /** Optional ao5 goal; added in Phase 3 (optional, so no schema version change). */
  nTargetAo5Ms: z.optional(z.number().check(z.int(), z.gte(10), z.lte(N_MAX_TIME_MS))),
});

export type SessionSettings = z.infer<typeof sessionSettingsSchema>;

export const defaultSessionSettings: SessionSettings = { nHoldMs: 500, bInspection: false, bManualEntry: false };

/** CubeTime's session types; playground changes its event from the timer, timeronly has no scrambles. */
const sessionTypeSchema = z.enum(["standard", "multiphase", "compsim", "playground", "timeronly"]);
export type SessionType = z.infer<typeof sessionTypeSchema>;

export const N_MIN_PHASES = 2;
export const N_MAX_PHASES = 10;

export const sessionSchema = z.object({
  id: z.uuid(),
  name: z.string().check(z.trim(), z.minLength(1), z.maxLength(50)),
  event: z.enum(A_EVENT_IDS),
  type: sessionTypeSchema,
  nPhases: z.optional(z.number().check(z.int(), z.gte(N_MIN_PHASES), z.lte(N_MAX_PHASES))),
  settings: sessionSettingsSchema,
  sortOrder: z.number(),
  /** Pinned sessions are listed first in the Sessions tab (CubeTime "Pin"). */
  bPinned: z.optional(z.boolean()),
  /** Custom stats (lib/stats/customAverages.ts, up to 5); none = the default for the event. Loose pattern: later ids stay valid. */
  stats: z.optional(z.array(z.string().check(z.regex(/^[a-z]{2,8}\d{0,4}$/))).check(z.maxLength(5))),
  /** Scramble type of new scrambles (lib/scramble/scrambleTypes.ts); none = WCA random state. */
  scrambleType: z.optional(z.string().check(z.regex(/^[a-z0-9_]{1,32}$/))),
  createdAt: z.number().check(z.int(), z.gte(0)),
  updatedAt: z.number().check(z.int(), z.gte(0)),
  deleted: z.boolean(),
});

export type Session = z.infer<typeof sessionSchema>;

export interface ErrorLogEntry {
  nId?: number;
  createdAt: number;
  source: string;
  message: string;
}
