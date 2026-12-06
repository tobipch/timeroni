import { z } from "zod";
import { A_EVENT_IDS } from "@/lib/scramble/events";

/** Data model, validated with Zod wherever data crosses a boundary (DB reads, WAL, later import/sync). */

const N_MAX_TIME_MS = 24 * 60 * 60 * 1000;

export const penaltySchema = z.enum(["none", "plus2", "dnf"]);

/** Maximum comment length (characters). */
export const N_COMMENT_MAX = 500;

export const solveSchema = z.object({
  id: z.uuid(),
  sessionId: z.uuid(),
  timeMs: z.number().int().min(0).max(N_MAX_TIME_MS),
  penalty: penaltySchema,
  /** 12000: MultiBLD keeps one 3BLD scramble per cube, up to 100 cubes (~80 characters each). */
  scramble: z.string().max(12000),
  event: z.enum(A_EVENT_IDS),
  /** Cumulative split points (ms from start), last one equals timeMs. */
  phasesMs: z.array(z.number().int().min(0).max(N_MAX_TIME_MS)).min(1).max(10).optional(),
  comment: z.string().max(N_COMMENT_MAX).optional(),
  /** Comp sim: the round this solve belongs to. */
  roundId: z.uuid().optional(),
  /** MultiBLD: cubes solved / attempted (timeMs is the time, penalty "dnf" when the result is a DNF). */
  multi: z.object({ solved: z.number().int().min(0).max(200), attempted: z.number().int().min(2).max(200) }).refine((m) => m.solved <= m.attempted).optional(),
  /** Scramble type id (lib/scramble/scrambleTypes.ts); none = WCA. A plain string, so ids added later stay valid here. */
  scrambleType: z.string().regex(/^[a-z0-9_]{1,32}$/).optional(),
  createdAt: z.number().int().min(0),
  updatedAt: z.number().int().min(0),
  deleted: z.boolean(),
});

export type Solve = z.infer<typeof solveSchema>;

export const sessionSettingsSchema = z.object({
  nHoldMs: z.number().int().min(0).max(1000),
  bInspection: z.boolean(),
  bManualEntry: z.boolean(),
  /** Optional ao5 goal; added in Phase 3 (optional, so no schema version change). */
  nTargetAo5Ms: z.number().int().min(10).max(N_MAX_TIME_MS).optional(),
});

export type SessionSettings = z.infer<typeof sessionSettingsSchema>;

export const defaultSessionSettings: SessionSettings = { nHoldMs: 500, bInspection: false, bManualEntry: false };

/** CubeTime's session types; playground changes its event from the timer, timeronly has no scrambles. */
export const sessionTypeSchema = z.enum(["standard", "multiphase", "compsim", "playground", "timeronly"]);
export type SessionType = z.infer<typeof sessionTypeSchema>;

export const N_MIN_PHASES = 2;
export const N_MAX_PHASES = 10;

export const sessionSchema = z.object({
  id: z.uuid(),
  name: z.string().trim().min(1).max(50),
  event: z.enum(A_EVENT_IDS),
  type: sessionTypeSchema,
  nPhases: z.number().int().min(N_MIN_PHASES).max(N_MAX_PHASES).optional(),
  settings: sessionSettingsSchema,
  sortOrder: z.number().finite(),
  /** Pinned sessions are listed first in the Sessions tab (CubeTime "Pin"). */
  bPinned: z.boolean().optional(),
  /** Custom stats (lib/stats/customAverages.ts, up to 5); none = the default for the event. Loose pattern: later ids stay valid. */
  stats: z.array(z.string().regex(/^[a-z]{2,8}\d{0,4}$/)).max(5).optional(),
  /** Scramble type of new scrambles (lib/scramble/scrambleTypes.ts); none = WCA random state. */
  scrambleType: z.string().regex(/^[a-z0-9_]{1,32}$/).optional(),
  createdAt: z.number().int().min(0),
  updatedAt: z.number().int().min(0),
  deleted: z.boolean(),
});

export type Session = z.infer<typeof sessionSchema>;

export interface ErrorLogEntry {
  nId?: number;
  createdAt: number;
  source: string;
  message: string;
}
