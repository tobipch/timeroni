import * as z from "zod/mini";
import { scrambleSchema } from "@/lib/battle/protocol";
import { codeSchema, nameSchema, pidSchema, tokenSchema } from "@/lib/prestige/protocol";
import { A_TIMED_EVENTS, type EventId } from "@/lib/scramble/events";
import { A_BASE_SOURCES, A_FAIR, A_HEARTS, A_RACE_POINTS } from "./game";
import { A_PB_KINDS } from "./history";

/**
 * Wire format of /api/play: Playground rooms (everyone solves what they like, messages, PBs, races) and Battle royale
 * rooms. Codes, device identity and names work as in the other rooms tools. The server owns the state; every answer
 * carries it (or only its version when nothing changed). The feed is a log: it only grows, reactions and a PB that was
 * taken back are entries of their own (lib/play/feed.ts puts them together).
 */

const A_ROOM_KINDS = ["playground", "royale"] as const;
export type RoomKind = (typeof A_ROOM_KINDS)[number];
export const N_MESSAGE_MAX = 200;
export const A_REACTIONS = ["Nice", "Wow", "How?"] as const;
/** Solves kept per person (the bars in the list, ao5 and ao12 now). */
export const N_LOG_MAX = 12;
/** Rooms a device asks about in the lobby. */
export const N_MY_ROOMS_MAX = 12;

const A_EVENT_KEYS = A_TIMED_EVENTS.map((e) => e.id);
const eventSchema = z.enum(A_EVENT_KEYS as [EventId, ...EventId[]]);
const kindSchema = z.enum(A_ROOM_KINDS);
const intSchema = z.number().check(z.int());
const timeSchema = z.number().check(z.int(), z.gte(0), z.lte(3_600_000));
const penaltySchema = z.enum(["none", "plus2", "dnf"]);
const solveIdSchema = z.string().check(z.regex(/^[A-Za-z0-9_-]{8,40}$/));
const baseSchema = z.nullable(z.object({ ms: z.number().check(z.int(), z.gte(100), z.lte(3_600_000)), src: z.enum(A_BASE_SOURCES) }));
const messageSchema = z.pipe(
  z.pipe(
    z.string().check(z.maxLength(1000)),
    z.transform((s: string) =>
      s
        .replace(/[\u0000-\u001f\u007f]/g, " ")
        .replace(/\s+/g, " ")
        .trim(),
    ),
  ),
  z.string().check(z.minLength(1), z.maxLength(N_MESSAGE_MAX)),
);
const pbSchema = z.object({ kind: z.enum(A_PB_KINDS), ms: timeSchema, before: timeSchema });
const pbsSchema = z.array(pbSchema).check(z.maxLength(A_PB_KINDS.length));

const auth = { pid: pidSchema, token: tokenSchema };
const inRoom = { ...auth, code: codeSchema };
const known = { nSinceRound: z._default(z.number().check(z.int(), z.gte(0), z.lte(1e9)), 0), nVersion: z._default(z.number().check(z.int(), z.gte(0)), 0) };
const pointsSchema = z.union(A_RACE_POINTS.map((n) => z.literal(n)));
const heartsSchema = z.union(A_HEARTS.map((n) => z.literal(n)));
const gameId = { nId: z.number().check(z.int(), z.gte(1)) };
const rules = { event: eventSchema, fair: z.enum(A_FAIR), base: baseSchema };

export const pgRequestSchema = z.discriminatedUnion("action", [
  /** `event`: what the player solves (null = only hanging out), `best` its single. `royale`: the first game's options. */
  z.object({ action: z.literal("create"), ...auth, name: nameSchema, kind: kindSchema, event: z.nullable(eventSchema), royale: z.optional(z.object({ ...rules, n: heartsSchema })) }),
  z.object({ action: z.literal("join"), ...inRoom, name: nameSchema, event: z.optional(z.nullable(eventSchema)) }),
  z.object({ action: z.literal("poll"), ...inRoom, ...known }),
  z.object({ action: z.literal("leave"), ...inRoom, ...known, target: z.optional(pidSchema) }),
  /** The rooms this device has been in: which are still there, and who is in them. */
  z.object({ action: z.literal("rooms"), ...auth, kind: kindSchema, codes: z.array(codeSchema).check(z.maxLength(N_MY_ROOMS_MAX)) }),
  z.object({ action: z.literal("event"), ...inRoom, ...known, event: z.nullable(eventSchema), best: z.nullable(timeSchema) }),
  /** The own timer runs (or was cancelled): the others see it counting. */
  z.object({ action: z.literal("live"), ...inRoom, ...known, bOn: z.boolean() }),
  /** A solve: in the own event, or (nId) the result of the open round of a game. `dare`: somebody else's scramble. */
  z.object({
    action: z.literal("solve"),
    ...inRoom,
    ...known,
    id: solveIdSchema,
    event: eventSchema,
    scramble: scrambleSchema,
    ms: timeSchema,
    pen: penaltySchema,
    pbs: pbsSchema,
    dare: z.optional(z.object({ pid: pidSchema, id: solveIdSchema })),
    game: z.optional(z.object({ ...gameId, nRound: z.number().check(z.int(), z.gte(1)), next: z.optional(scrambleSchema) })),
  }),
  /** The penalty of an own solve changed; the PBs are the ones it has now. */
  z.object({ action: z.literal("penalty"), ...inRoom, ...known, id: solveIdSchema, pen: penaltySchema, pbs: pbsSchema }),
  /** An own solve was deleted. */
  z.object({ action: z.literal("unsolve"), ...inRoom, ...known, id: solveIdSchema }),
  z.object({ action: z.literal("say"), ...inRoom, ...known, id: solveIdSchema, text: messageSchema }),
  z.object({ action: z.literal("react"), ...inRoom, ...known, id: solveIdSchema, word: z.nullable(z.enum(A_REACTIONS)) }),
  z.object({ action: z.literal("race"), ...inRoom, ...known, ...rules, n: pointsSchema, asked: z.array(pidSchema).check(z.minLength(1), z.maxLength(64)) }),
  z.object({ action: z.literal("answer"), ...inRoom, ...known, ...gameId, bYes: z.boolean(), base: baseSchema }),
  z.object({ action: z.literal("start"), ...inRoom, ...known, ...gameId }),
  z.object({ action: z.literal("scramble"), ...inRoom, ...known, ...gameId, nRound: z.number().check(z.int(), z.gte(1)), scramble: scrambleSchema }),
  /** A race without a limit: stop it, or go on after all. */
  z.object({ action: z.literal("stop"), ...inRoom, ...known, ...gameId }),
  z.object({ action: z.literal("more"), ...inRoom, ...known, ...gameId }),
  /** The same game once more. */
  z.object({ action: z.literal("again"), ...inRoom, ...known, ...gameId, base: baseSchema }),
  z.object({ action: z.literal("quit"), ...inRoom, ...known, ...gameId }),
]);
export type PgRequest = z.input<typeof pgRequestSchema>;
export type PgParsedRequest = z.output<typeof pgRequestSchema>;

const personSolveSchema = z.object({ id: z.string(), ms: intSchema, pen: penaltySchema, bPb: z.boolean() });
const memberSchema = z.object({
  pid: z.string(),
  name: z.string(),
  bActive: z.boolean(),
  /** What the person solves; null = only hanging out. */
  event: z.nullable(z.string()),
  /** Best single in the event. */
  best: z.nullable(intSchema),
  /** Newest last. */
  log: z.array(personSolveSchema),
  /** Scramble of the newest solve ("Try this scramble"). */
  sScramble: z.nullable(z.string()),
  /** The timer has been running since (server time). */
  nStartedAt: z.nullable(intSchema),
});
export type PgMember = z.infer<typeof memberSchema>;
export type PersonSolve = z.infer<typeof personSolveSchema>;

const who = { n: intSchema, pid: z.string(), name: z.string() };
const feedSchema = z.discriminatedUnion("k", [
  /** Something happened; the text goes on after the name ("Mia" + "joined"). */
  z.object({ k: z.literal("sys"), ...who, text: z.string() }),
  z.object({ k: z.literal("msg"), ...who, id: z.string(), text: z.string() }),
  z.object({ k: z.literal("pb"), ...who, id: z.string(), event: z.string(), pbs: z.array(pbSchema) }),
  z.object({ k: z.literal("win"), ...who, id: z.string(), text: z.string() }),
  z.object({ k: z.literal("re"), ...who, id: z.string(), word: z.nullable(z.string()) }),
  /** A PB (penalty changed) or a win (the race goes on) that no longer counts. */
  z.object({ k: z.literal("gone"), ...who, id: z.string() }),
]);
export type FeedEntry = z.infer<typeof feedSchema>;

const resultSchema = z.object({ id: z.string(), ms: intSchema, pen: penaltySchema });
const playerSchema = z.object({ pid: z.string(), name: z.string(), base: baseSchema, nHearts: intSchema, nPoints: intSchema, nOut: intSchema, bLeft: z.boolean() });
const gameSchema = z.object({
  nId: intSchema,
  type: z.enum(["race", "royale"]),
  by: z.string(),
  event: eventSchema,
  n: intSchema,
  fair: z.enum(A_FAIR),
  st: z.enum(["join", "solve", "result", "end"]),
  aAsked: z.array(z.string()),
  aNo: z.array(z.string()),
  players: z.array(playerSchema),
  nRound: intSchema,
  /** The others' results stay secret until the own one is in (aDone says who is done). */
  cur: z.object({ scramble: z.nullable(z.string()), res: z.record(z.string(), resultSchema), bDone: z.boolean() }),
  sNext: z.nullable(z.string()),
  nUntil: z.nullable(intSchema),
  bLast: z.boolean(),
  bStopped: z.boolean(),
  aDone: z.array(z.string()),
});
export type PgGame = z.infer<typeof gameSchema>;

const roomStateSchema = z.object({
  code: z.string(),
  kind: kindSchema,
  nVersion: intSchema,
  /** Server time of this answer. */
  nNow: intSchema,
  members: z.array(memberSchema),
  game: z.nullable(gameSchema),
  /** Feed entries after nSinceRound, oldest first (named as the rounds of the other rooms, so they merge the same way). */
  rounds: z.array(feedSchema),
});
export type PgState = z.infer<typeof roomStateSchema>;

const myRoomSchema = z.object({ code: z.string(), names: z.array(z.string()), nClosesAt: z.nullable(intSchema) });
export type MyRoom = z.infer<typeof myRoomSchema>;

export const pgResponseSchema = z.union([
  z.object({ bUnchanged: z.literal(true), nVersion: intSchema }),
  z.object({ bUnchanged: z.literal(false), state: roomStateSchema }),
]);
export const pgRoomsSchema = z.object({ rooms: z.array(myRoomSchema), nNow: intSchema });
export type PgResponse = z.infer<typeof pgResponseSchema>;
export type PgRooms = z.infer<typeof pgRoomsSchema>;

export const N_PG_BODY_MAX_BYTES = 8192;
