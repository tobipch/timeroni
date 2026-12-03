import { z } from "zod";
import { codeSchema, msSchema, nameSchema, pidSchema, tokenSchema } from "@/lib/prestige/protocol";
import { A_EVENT_IDS } from "@/lib/scramble/events";
import { N_SCRAMBLE_MAX, RE_SCRAMBLE } from "@/lib/battle/rules";

/**
 * Wire format of /api/battle (Cube Battle rooms). Codes, device identity, names and results work as in
 * Manchester Prestige. The server is authoritative; every answer carries the room state (or only its
 * version when nothing changed).
 */

export const eventSchema = z.enum(A_EVENT_IDS);
export const scrambleSchema = z.string().min(1).max(N_SCRAMBLE_MAX).regex(RE_SCRAMBLE);

const auth = { pid: pidSchema, token: tokenSchema };
const inRoom = { ...auth, code: codeSchema };
const known = { nSinceRound: z.number().int().min(0).max(1e9).default(0), nVersion: z.number().int().min(0).default(0) };
const openRound = { nRound: z.number().int().min(1) };

export const cbRequestSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("create"), ...auth, name: nameSchema, event: eventSchema.default("333") }),
  z.object({ action: z.literal("join"), ...inRoom, name: nameSchema }),
  z.object({ action: z.literal("poll"), ...inRoom, ...known }),
  /** The scramble of the open round: the first one sent counts (every device then shows it). */
  z.object({ action: z.literal("scramble"), ...inRoom, ...known, ...openRound, event: eventSchema, scramble: scrambleSchema }),
  z.object({ action: z.literal("submit"), ...inRoom, ...known, ...openRound, ms: msSchema }),
  /** Everyone switches to another event: the open round starts over with a new scramble. */
  z.object({ action: z.literal("event"), ...inRoom, ...known, event: eventSchema }),
  z.object({ action: z.literal("leave"), ...inRoom, ...known, target: pidSchema.optional() }),
]);
export type CbRequest = z.input<typeof cbRequestSchema>;
export type CbParsedRequest = z.output<typeof cbRequestSchema>;

const entrySchema = z.object({ pid: z.string(), name: z.string(), ms: z.number().int() });
export const cbRoundSchema = z.object({ n: z.number().int(), event: z.string(), scramble: z.string(), entries: z.array(entrySchema) });
const memberSchema = z.object({ pid: z.string(), name: z.string(), bActive: z.boolean(), nSince: z.number().int() });
/** The last event switch: who, to what, and the round it started. */
export const noticeSchema = z.object({ pid: z.string(), name: z.string(), event: z.string(), nRound: z.number().int() });

export const cbRoomStateSchema = z.object({
  code: z.string(),
  nVersion: z.number().int(),
  nRound: z.number().int(),
  event: eventSchema,
  /** The open round's scramble (null until a device sent one). */
  sScramble: z.string().nullable(),
  notice: noticeSchema.nullable(),
  members: z.array(memberSchema),
  aSubmitted: z.array(z.string()),
  nMyMs: z.number().int().nullable(),
  /** Rounds after nSinceRound, oldest first. */
  rounds: z.array(cbRoundSchema),
});
export type CbRoomState = z.infer<typeof cbRoomStateSchema>;
export type CbNotice = z.infer<typeof noticeSchema>;

export const cbResponseSchema = z.union([
  z.object({ bUnchanged: z.literal(true), nVersion: z.number().int() }),
  z.object({ bUnchanged: z.literal(false), state: cbRoomStateSchema }),
]);
export type CbResponse = z.infer<typeof cbResponseSchema>;

export type CbErrorCode = "invalid" | "room" | "auth" | "rate" | "unavailable" | "server";

/** A scramble can be long (Megaminx, 7x7). */
export const N_CB_BODY_MAX_BYTES = 8192;
