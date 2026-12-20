import * as z from "zod/mini";
import { codeSchema, msSchema, nameSchema, pidSchema, tokenSchema } from "@/lib/prestige/protocol";
import { A_EVENT_IDS } from "@/lib/scramble/events";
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
const openRound = { nRound: z.number().check(z.int(), z.gte(1)) };

export const cbRequestSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("create"), ...auth, name: nameSchema, event: z._default(eventSchema, "333"), mode: z._default(modeSchema, "battle") }),
  z.object({ action: z.literal("join"), ...inRoom, name: nameSchema }),
  z.object({ action: z.literal("poll"), ...inRoom, ...known }),
  /** The scramble of the open round: the first one sent counts (every device then shows it). */
  z.object({ action: z.literal("scramble"), ...inRoom, ...known, ...openRound, event: eventSchema, scramble: scrambleSchema }),
  z.object({ action: z.literal("submit"), ...inRoom, ...known, ...openRound, ms: msSchema }),
  /** Everyone switches to another event: the open round starts over with a new scramble. */
  z.object({ action: z.literal("event"), ...inRoom, ...known, event: eventSchema }),
  /** Battle (fastest wins) or together (the sum of everyone's times): for everyone, from the open round on. */
  z.object({ action: z.literal("mode"), ...inRoom, ...known, mode: modeSchema }),
  z.object({ action: z.literal("leave"), ...inRoom, ...known, target: z.optional(pidSchema) }),
]);
export type CbRequest = z.input<typeof cbRequestSchema>;
export type CbParsedRequest = z.output<typeof cbRequestSchema>;

const entrySchema = z.object({ pid: z.string(), name: z.string(), ms: z.number().check(z.int()) });
const cbRoundSchema = z.object({ n: z.number().check(z.int()), event: z.string(), scramble: z.string(), entries: z.array(entrySchema), mode: z.catch(modeSchema, "battle") });
const memberSchema = z.object({ pid: z.string(), name: z.string(), bActive: z.boolean(), nSince: z.number().check(z.int()) });
/** The last event switch: who, to what, and the round it started. */
const noticeSchema = z.object({ pid: z.string(), name: z.string(), event: z.string(), nRound: z.number().check(z.int()) });

const cbRoomStateSchema = z.object({
  code: z.string(),
  nVersion: z.number().check(z.int()),
  nRound: z.number().check(z.int()),
  event: eventSchema,
  mode: z.catch(modeSchema, "battle"),
  /** The open round's scramble (null until a device sent one). */
  sScramble: z.nullable(z.string()),
  notice: z.nullable(noticeSchema),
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
