import * as z from "zod/mini";
import { N_MP_DNF } from "@/lib/prestige/rules";
import { A_SECRET_STORIES, type MpLevel } from "@/lib/prestige/story";
import { A_EVENT_IDS, A_TIMED_EVENTS } from "@/lib/scramble/events";

/**
 * Wire format of /api/prestige (Manchester Prestige rooms). The server is authoritative: clients send
 * actions, every answer carries the room state (or only its version when nothing changed).
 */

/** Room codes: 4 letters without I and O (easy to read out loud). */
export const S_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ";
export const codeSchema = z.string().check(z.regex(/^[A-HJ-NP-Z]{4}$/));
/** Device identity (random, localStorage): the player id is public, the token proves it. */
export const pidSchema = z.string().check(z.regex(/^[A-Za-z0-9_-]{16,32}$/));
export const tokenSchema = z.string().check(z.regex(/^[A-Za-z0-9_-]{32,64}$/));
export const N_NAME_MAX = 20;
// Control characters out, whitespace collapsed.
export const nameSchema = z.pipe(
  z.pipe(
    z.string(),
    z.transform((s: string) =>
      s
        .replace(/[\u0000-\u001f\u007f]/g, "")
        .replace(/\s+/g, " ")
        .trim(),
    ),
  ),
  z.string().check(z.minLength(1), z.maxLength(N_NAME_MAX)),
);
/** A result: DNF or up to one hour (+2 included). */
const N_MS_MAX = 3_600_000;
export const msSchema = z.union([z.literal(N_MP_DNF), z.number().check(z.int(), z.gte(1), z.lte(N_MS_MAX))]);
const levelSchema = z.enum(["easy", "medium", "hard", "extreme", "secret"]) satisfies z.ZodMiniType<MpLevel>;
const secretSchema = z.enum(A_SECRET_STORIES);
const eventSchema = z.enum(A_EVENT_IDS).check(z.refine((s) => A_TIMED_EVENTS.some((e) => e.id === s)));

const auth = { pid: pidSchema, token: tokenSchema };
const inRoom = { ...auth, code: codeSchema };
/** Rounds the client already has (it gets only newer ones) and the room version it knows. */
const known = { nSinceRound: z._default(z.number().check(z.int(), z.gte(0), z.lte(1e9)), 0), nVersion: z._default(z.number().check(z.int(), z.gte(0)), 0) };

export const mpRequestSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("create"), ...auth, name: nameSchema }),
  z.object({ action: z.literal("join"), ...inRoom, name: nameSchema }),
  z.object({ action: z.literal("poll"), ...inRoom, ...known }),
  z.object({ action: z.literal("submit"), ...inRoom, ...known, nRound: z.number().check(z.int(), z.gte(1)), ms: msSchema }),
  z.object({ action: z.literal("leave"), ...inRoom, ...known, target: z.optional(pidSchema) }),
  /** secret: only admins choose the secret story, for everyone else the server draws one. */
  z.object({ action: z.literal("story"), ...inRoom, ...known, bOn: z.boolean(), level: z.optional(levelSchema), secret: z.optional(secretSchema) }),
  /** Everyone switches to another event: the open round starts over, Root and PB too. */
  z.object({ action: z.literal("event"), ...inRoom, ...known, event: eventSchema }),
  /** Out of water, "Spirit on our side!": get up (bUp) or give up; the first answer counts for the room. */
  z.object({ action: z.literal("spirit"), ...inRoom, ...known, bUp: z.boolean() }),
]);
export type MpRequest = z.input<typeof mpRequestSchema>;
export type MpParsedRequest = z.output<typeof mpRequestSchema>;

const entrySchema = z.object({ pid: z.string(), name: z.string(), ms: z.number().check(z.int()) });
const roundSchema = z.object({ n: z.number().check(z.int()), roster: z.string(), entries: z.array(entrySchema), event: z.optional(z.string()) });
/** The last switch of the event: who, to what, and the round it started. */
const noticeSchema = z.object({ name: z.string(), pid: z.string(), event: z.string(), nRound: z.number().check(z.int()) });
export type MpNotice = z.infer<typeof noticeSchema>;
const memberSchema = z.object({ pid: z.string(), name: z.string(), bActive: z.boolean(), nSince: z.number().check(z.int()) });
const storySchema = z.object({
  bOn: z.boolean(),
  nStart: z.number().check(z.int()),
  nSeed: z.number().check(z.int()),
  level: levelSchema,
  aStarts: z.optional(z.array(z.number().check(z.int()))),
  bTicket: z.optional(z.boolean()),
  secret: z.optional(secretSchema),
  spirit: z.optional(z.object({ nRound: z.number().check(z.int()), bUp: z.boolean() })),
});

const roomStateSchema = z.object({
  code: z.string(),
  nVersion: z.number().check(z.int()),
  nRound: z.number().check(z.int()),
  story: z.nullable(storySchema),
  /** The event everyone solves. */
  event: z._default(eventSchema, "333"),
  notice: z.optional(z.nullable(noticeSchema)),
  members: z.array(memberSchema),
  /** Players who sent a result for the open round. */
  aSubmitted: z.array(z.string()),
  /** The caller's result in the open round (null if none). */
  nMyMs: z.nullable(z.number().check(z.int())),
  /** Rounds after nSinceRound, oldest first. */
  rounds: z.array(roundSchema),
});
export type MpRoomState = z.infer<typeof roomStateSchema>;

export const mpResponseSchema = z.union([
  z.object({ bUnchanged: z.literal(true), nVersion: z.number().check(z.int()) }),
  z.object({ bUnchanged: z.literal(false), state: roomStateSchema }),
]);
export type MpResponse = z.infer<typeof mpResponseSchema>;

/** Error codes of the API (the client shows its own texts). */
export type MpErrorCode = "invalid" | "room" | "auth" | "rate" | "unavailable" | "server";

export const N_MP_BODY_MAX_BYTES = 4096;
