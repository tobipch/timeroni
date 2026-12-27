import * as z from "zod/mini";
import { N_FMC_MAX_MOVES } from "@/lib/scramble/fmc";
import { A_WEEKLY_EVENTS, N_WEEKLY_MULTI_MAX } from "./rules";

/** Wire format of the Weekly Competition (POST /api/weekly, /api/admin/weekly). */

const eventSchema = z.enum(A_WEEKLY_EVENTS);
const weekSchema = z.number().check(z.int(), z.gte(20_260_000), z.lte(99_991_231));
const attemptSchema = z.number().check(z.int(), z.gte(1), z.lte(5));
const penaltySchema = z.enum(["none", "plus2", "dnf"]);
const N_TIME_MAX_MS = 6 * 3_600_000;

export const weeklyRequestSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("list"), week: z.optional(weekSchema) }),
  z.object({ action: z.literal("event"), week: weekSchema, event: eventSchema }),
  /** Own places of the finished weeks from `since` on (medals). */
  z.object({ action: z.literal("medals"), since: z.optional(weekSchema) }),
  /** Shows the scramble of attempt n, which counts from then on (it stays open until it has a result). nCubes: MultiBLD. */
  z.object({ action: z.literal("start"), week: weekSchema, event: eventSchema, n: attemptSchema, nCubes: z.optional(z.number().check(z.int(), z.gte(2), z.lte(N_WEEKLY_MULTI_MAX))) }),
  z.object({
    action: z.literal("result"),
    week: weekSchema,
    event: eventSchema,
    n: attemptSchema,
    /** Times; MultiBLD: the time of the attempt. FMC sends the solution instead (its moves are counted). */
    nTimeMs: z.number().check(z.int(), z.gte(0), z.lte(N_TIME_MAX_MS)),
    penalty: penaltySchema,
    nSolved: z.optional(z.number().check(z.int(), z.gte(0), z.lte(N_WEEKLY_MULTI_MAX))),
    sSolution: z.optional(z.string().check(z.maxLength(N_FMC_MAX_MOVES * 6))),
  }),
]);
export type WeeklyRequest = z.infer<typeof weeklyRequestSchema>;
export type WeeklyResultRequest = Extract<WeeklyRequest, { action: "result" }>;

/** ok; review = waits for an admin; removed = taken out by an admin. */
const statusSchema = z.enum(["ok", "review", "removed"]);
export type WeeklyStatus = z.infer<typeof statusSchema>;

const overviewSchema = z.object({
  kind: z.literal("list"),
  nWeek: weekSchema,
  nNow: z.number(),
  events: z.array(
    z.object({
      event: eventSchema,
      nDone: z.number(),
      /** Only once all own attempts are done (or the week is over). */
      nPlace: z.nullable(z.number()),
      status: statusSchema,
      /** Finished weeks. */
      sWinner: z.nullable(z.string()),
    }),
  ),
});
export type WeeklyOverview = z.infer<typeof overviewSchema>;

const rankingSchema = z.object({
  nPlace: z.number(),
  sName: z.string(),
  sWcaId: z.nullable(z.string()),
  sValue: z.string(),
  aAttempts: z.array(z.string()),
  bMe: z.boolean(),
  /** Admins only: the account, to remove a result. */
  sUserId: z.optional(z.string()),
});
export type WeeklyRankingRow = z.infer<typeof rankingSchema>;

const eventStateSchema = z.object({
  kind: z.literal("event"),
  nWeek: weekSchema,
  nNow: z.number(),
  event: eventSchema,
  /** Own finished attempts, in order. */
  aAttempts: z.array(z.string()),
  sValue: z.nullable(z.string()),
  sOfficial: z.nullable(z.string()),
  status: statusSchema,
  /** The attempt whose scramble was shown and that has no result yet. */
  open: z.nullable(z.object({ n: attemptSchema, nStartedAt: z.number(), nCubes: z.nullable(z.number()), aScrambles: z.array(z.string()) })),
  /** Hidden (null) until all own attempts are done or the week is over. */
  aRanking: z.nullable(z.array(rankingSchema)),
});
export type WeeklyEventState = z.infer<typeof eventStateSchema>;

/** Finished weeks with a result of this person. */
export const medalWeekSchema = z.object({ nWeek: weekSchema, nTop3: z.number().check(z.int(), z.gte(0)), nWins: z.number().check(z.int(), z.gte(0)) });
export type MedalWeek = z.infer<typeof medalWeekSchema>;
const medalsSchema = z.object({ kind: z.literal("medals"), aWeeks: z.array(medalWeekSchema) });
export type WeeklyMedals = z.infer<typeof medalsSchema>;

export const weeklyResponseSchema = z.discriminatedUnion("kind", [overviewSchema, eventStateSchema, medalsSchema]);

/** Why a request was refused; "record" and "solution" can be corrected and sent again. */
const A_WEEKLY_ERRORS = ["unavailable", "signin", "rate", "over", "changed", "record", "impossible", "solution", "failed"] as const;
export type WeeklyError = (typeof A_WEEKLY_ERRORS)[number];
export const weeklyErrorSchema = z.object({ error: z.enum(A_WEEKLY_ERRORS) });

/** Admin page: results that wait for a look, and removed ones. */
export const weeklyAdminSchema = z.object({
  aItems: z.array(
    z.object({
      nWeek: weekSchema,
      event: eventSchema,
      sUserId: z.string(),
      sName: z.string(),
      sWcaId: z.nullable(z.string()),
      status: statusSchema,
      sValue: z.string(),
      aAttempts: z.array(z.string()),
      sOfficial: z.nullable(z.string()),
      sUsual: z.nullable(z.string()),
    }),
  ),
});
export type WeeklyAdminList = z.infer<typeof weeklyAdminSchema>;
export const weeklyAdminActionSchema = z.object({ nWeek: weekSchema, event: eventSchema, sUserId: z.string().check(z.minLength(1), z.maxLength(64)), action: z.enum(["approve", "remove"]) });
export type WeeklyAdminAction = z.infer<typeof weeklyAdminActionSchema>;
