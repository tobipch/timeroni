import * as z from "zod/mini";
import { codeSchema, msSchema, nameSchema, pidSchema, tokenSchema } from "@/lib/prestige/protocol";
import { A_EVENT_IDS } from "@/lib/scramble/events";
import { A_CUP_DRAWS, A_CUP_WINS, N_CUP_MAX_PLAYERS } from "@/lib/battle/tournament";
import { A_CB_MODES, N_SCRAMBLE_MAX, RE_SCRAMBLE } from "@/lib/battle/rules";

/**
 * Wire format of /api/battle (Cube Battle rooms). Codes, device identity, names and results work as in
 * Manchester Prestige. The server is authoritative; every answer carries the room state (or only its
 * version when nothing changed).
 */

const eventSchema = z.enum(A_EVENT_IDS);
const modeSchema = z.enum(A_CB_MODES);
export const scrambleSchema = z.string().check(z.minLength(1), z.maxLength(N_SCRAMBLE_MAX), z.regex(RE_SCRAMBLE));

const auth = { pid: pidSchema, token: tokenSchema };
const inRoom = { ...auth, code: codeSchema };
const known = { nSinceRound: z._default(z.number().check(z.int(), z.gte(0), z.lte(1e9)), 0), nVersion: z._default(z.number().check(z.int(), z.gte(0)), 0) };
const cupWinsSchema = z.union(A_CUP_WINS.map((n) => z.literal(n)));
const cupPlace = {
  nId: z.number().check(z.int(), z.gte(1)),
  nCupRound: z.number().check(z.int(), z.gte(0), z.lte(8)),
  nIndex: z.number().check(z.int(), z.gte(0), z.lt(N_CUP_MAX_PLAYERS)),
  nSolve: z.number().check(z.int(), z.gte(1)),
};
/** With a result: the scramble this device has ready, for the next round if the result finishes this one. */
const nextSchema = z.object({ event: eventSchema, scramble: scrambleSchema });
export type CbNextScramble = z.infer<typeof nextSchema>;
const openRound = { nRound: z.number().check(z.int(), z.gte(1)) };

export const cbRequestSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("create"), ...auth, name: nameSchema, event: z._default(eventSchema, "333"), mode: z._default(modeSchema, "battle") }),
  z.object({ action: z.literal("join"), ...inRoom, name: nameSchema }),
  z.object({ action: z.literal("poll"), ...inRoom, ...known }),
  /** The scramble of the open round: the first one sent counts (every device then shows it). */
  z.object({ action: z.literal("scramble"), ...inRoom, ...known, ...openRound, event: eventSchema, scramble: scrambleSchema }),
  z.object({ action: z.literal("submit"), ...inRoom, ...known, ...openRound, ms: msSchema, next: z.optional(nextSchema) }),
  /** Everyone switches to another event: the open round starts over with a new scramble. */
  z.object({ action: z.literal("event"), ...inRoom, ...known, event: eventSchema }),
  /** Battle (fastest wins) or together (the sum of everyone's times): for everyone, from the open round on. */
  z.object({ action: z.literal("mode"), ...inRoom, ...known, mode: modeSchema }),
  /** Tournament: the caller's average in the event (its own session), for the draw. */
  z.object({ action: z.literal("cupAverage"), ...inRoom, ...known, event: eventSchema, ms: z.number().check(z.int(), z.gte(1), z.lte(3_600_000)) }),
  /** Everyone who is in the room now takes part. */
  z.object({ action: z.literal("cupStart"), ...inRoom, ...known, nTo: cupWinsSchema, draw: z.enum(A_CUP_DRAWS) }),
  z.object({ action: z.literal("cupScramble"), ...inRoom, ...known, ...cupPlace, scramble: scrambleSchema }),
  z.object({ action: z.literal("cupSubmit"), ...inRoom, ...known, ...cupPlace, ms: msSchema, next: z.optional(nextSchema) }),
  /** Ends a tournament (also a finished one): back to its settings, for everyone. */
  z.object({ action: z.literal("cupEnd"), ...inRoom, ...known, nId: z.number().check(z.int(), z.gte(1)) }),
  z.object({ action: z.literal("leave"), ...inRoom, ...known, target: z.optional(pidSchema) }),
]);
export type CbRequest = z.input<typeof cbRequestSchema>;
export type CbParsedRequest = z.output<typeof cbRequestSchema>;

const entrySchema = z.object({ pid: z.string(), name: z.string(), ms: z.number().check(z.int()) });
const cbRoundSchema = z.object({ n: z.number().check(z.int()), event: z.string(), scramble: z.string(), entries: z.array(entrySchema), mode: z.catch(modeSchema, "battle") });
const memberSchema = z.object({ pid: z.string(), name: z.string(), bActive: z.boolean(), nSince: z.number().check(z.int()) });
/** The last event switch: who, to what, and the round it started. */
const noticeSchema = z.object({ pid: z.string(), name: z.string(), event: z.string(), nRound: z.number().check(z.int()) });

const cupMatchSchema = z.object({
  a: z.nullable(z.string()),
  b: z.nullable(z.string()),
  bFree: z.boolean(),
  nA: z.number(),
  nB: z.number(),
  nSolve: z.number(),
  last: z.nullable(z.object({ nSolve: z.number(), nAMs: z.number(), nBMs: z.number(), winner: z.nullable(z.string()) })),
  winner: z.nullable(z.string()),
  bLeft: z.boolean(),
  sScramble: z.nullable(z.string()),
  aDone: z.array(z.string()),
  nMyMs: z.nullable(z.number()),
});
const cupSchema = z.object({
  nId: z.number(),
  event: eventSchema,
  nTo: cupWinsSchema,
  aPlayers: z.array(z.object({ pid: z.string(), name: z.string() })),
  aRounds: z.array(z.array(cupMatchSchema)),
});

const cbRoomStateSchema = z.object({
  code: z.string(),
  nVersion: z.number().check(z.int()),
  nRound: z.number().check(z.int()),
  event: eventSchema,
  mode: z.catch(modeSchema, "battle"),
  /** The open round's scramble (null until a device sent one). */
  sScramble: z.nullable(z.string()),
  notice: z.nullable(noticeSchema),
  /** The tournament, running or finished; it stays while the room is in another mode. */
  cup: z._default(z.nullable(cupSchema), null),
  /** Averages in the room's event for the draw (own session of each player, else the rounds of this room). */
  mAverages: z._default(z.record(z.string(), z.number()), {}),
  members: z.array(memberSchema),
  aSubmitted: z.array(z.string()),
  nMyMs: z.nullable(z.number().check(z.int())),
  /** Rounds after nSinceRound, oldest first. */
  rounds: z.array(cbRoundSchema),
});
export type CbRoomState = z.infer<typeof cbRoomStateSchema>;
export type CbNotice = z.infer<typeof noticeSchema>;

export const cbResponseSchema = z.union([
  z.object({ bUnchanged: z.literal(true), nVersion: z.number().check(z.int()) }),
  z.object({ bUnchanged: z.literal(false), state: cbRoomStateSchema }),
]);
export type CbResponse = z.infer<typeof cbResponseSchema>;

/** A scramble can be long (Megaminx, 7x7). */
export const N_CB_BODY_MAX_BYTES = 8192;
