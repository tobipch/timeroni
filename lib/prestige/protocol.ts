import { z } from "zod";
import { N_MP_DNF } from "@/lib/prestige/rules";
import type { MpLevel } from "@/lib/prestige/story";

/**
 * Wire format of /api/prestige (Manchester Prestige rooms). The server is authoritative: clients send
 * actions, every answer carries the room state (or only its version when nothing changed).
 */

/** Room codes: 4 letters without I and O (easy to read out loud). */
export const S_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ";
export const codeSchema = z.string().regex(/^[A-HJ-NP-Z]{4}$/);
/** Device identity (random, localStorage): the player id is public, the token proves it. */
export const pidSchema = z.string().regex(/^[A-Za-z0-9_-]{16,32}$/);
export const tokenSchema = z.string().regex(/^[A-Za-z0-9_-]{32,64}$/);
export const N_NAME_MAX = 20;
export const nameSchema = z
  .string()
  // Control characters out, whitespace collapsed.
  .transform((s) =>
    s
      .replace(/[\u0000-\u001f\u007f]/g, "")
      .replace(/\s+/g, " ")
      .trim(),
  )
  .pipe(z.string().min(1).max(N_NAME_MAX));
/** A result: DNF or up to one hour (+2 included). */
export const N_MS_MAX = 3_600_000;
export const msSchema = z.union([z.literal(N_MP_DNF), z.number().int().min(1).max(N_MS_MAX)]);
export const levelSchema = z.enum(["easy", "medium", "hard", "extreme", "secret"]) satisfies z.ZodType<MpLevel>;

const auth = { pid: pidSchema, token: tokenSchema };
const inRoom = { ...auth, code: codeSchema };
/** Rounds the client already has (it gets only newer ones) and the room version it knows. */
const known = { nSinceRound: z.number().int().min(0).max(1e9).default(0), nVersion: z.number().int().min(0).default(0) };

export const mpRequestSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("create"), ...auth, name: nameSchema }),
  z.object({ action: z.literal("join"), ...inRoom, name: nameSchema }),
  z.object({ action: z.literal("poll"), ...inRoom, ...known }),
  z.object({ action: z.literal("submit"), ...inRoom, ...known, nRound: z.number().int().min(1), ms: msSchema }),
  z.object({ action: z.literal("leave"), ...inRoom, ...known, target: pidSchema.optional() }),
  z.object({ action: z.literal("story"), ...inRoom, ...known, bOn: z.boolean(), level: levelSchema.optional() }),
]);
export type MpRequest = z.input<typeof mpRequestSchema>;
export type MpParsedRequest = z.output<typeof mpRequestSchema>;

const entrySchema = z.object({ pid: z.string(), name: z.string(), ms: z.number().int() });
export const roundSchema = z.object({ n: z.number().int(), roster: z.string(), entries: z.array(entrySchema) });
export const memberSchema = z.object({ pid: z.string(), name: z.string(), bActive: z.boolean(), nSince: z.number().int() });
export const storySchema = z.object({ bOn: z.boolean(), nStart: z.number().int(), nSeed: z.number().int(), level: levelSchema });

export const roomStateSchema = z.object({
  code: z.string(),
  nVersion: z.number().int(),
  nRound: z.number().int(),
  story: storySchema.nullable(),
  members: z.array(memberSchema),
  /** Players who sent a result for the open round. */
  aSubmitted: z.array(z.string()),
  /** The caller's result in the open round (null if none). */
  nMyMs: z.number().int().nullable(),
  /** Rounds after nSinceRound, oldest first. */
  rounds: z.array(roundSchema),
});
export type MpRoomState = z.infer<typeof roomStateSchema>;

export const mpResponseSchema = z.union([
  z.object({ bUnchanged: z.literal(true), nVersion: z.number().int() }),
  z.object({ bUnchanged: z.literal(false), state: roomStateSchema }),
]);
export type MpResponse = z.infer<typeof mpResponseSchema>;

/** Error codes of the API (the client shows its own texts). */
export type MpErrorCode = "invalid" | "room" | "auth" | "rate" | "unavailable" | "server";

export const N_MP_BODY_MAX_BYTES = 4096;
