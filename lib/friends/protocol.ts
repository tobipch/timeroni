import * as z from "zod/mini";
import { scrambleSchema } from "@/lib/battle/protocol";
import { A_FAIR, A_RACE_POINTS } from "@/lib/play/game";
import { A_REACTIONS, eventSchema, feedEntrySchema, penaltySchema, pbsSchema, solveIdSchema, timeSchema } from "@/lib/play/protocol";
import { codeSchema } from "@/lib/prestige/protocol";

/**
 * Wire format of /api/friends (signed in with WCA). Every request can carry what the own timer does, every answer
 * carries what the friends do right now: one poll for everything. The feed only grows (lib/play/feed.ts folds it).
 */

const A_ASK_KINDS = ["race", "royale", "battle", "prestige"] as const;
export type AskKind = (typeof A_ASK_KINDS)[number];
export const N_FRIENDS_MAX = 100;
/** Times shown per person (the bars, the list of a person). */
export const N_TIMES_MAX = 12;

const intSchema = z.number().check(z.int());
const idSchema = z.string().check(z.regex(/^[A-Za-z0-9_-]{1,64}$/));
const wcaIdSchema = z.string().check(z.regex(/^[0-9]{4}[A-Z]{4}[0-9]{2}$/));
export const friendCodeSchema = z.string().check(z.regex(/^[A-Za-z0-9_-]{12}$/));
const kindSchema = z.enum(A_ASK_KINDS);

/** What friends may see. `hide`: nothing at all (`nUntil`: only until then). */
const prefsSchema = z.object({
  hide: z.enum(["", "day", "on"]),
  nUntil: z.nullable(intSchema),
  /** When the person is online. */
  bOnline: z.boolean(),
  /** Event and times while solving. */
  bSolving: z.boolean(),
  bPbs: z.boolean(),
  bNumbers: z.boolean(),
  /** Friends may invite and challenge. */
  bAsks: z.boolean(),
  /** Sessions that stay private (ids). */
  aPrivate: z.array(z.string().check(z.maxLength(64))).check(z.maxLength(200)),
  /** Not null: only these sessions are shared, whatever aPrivate says (lib/friends/sharing.ts). */
  aShared: z._default(z.nullable(z.array(z.string().check(z.maxLength(64))).check(z.maxLength(200))), null),
});
export type FriendPrefs = z.infer<typeof prefsSchema>;
export const OPEN_PREFS: FriendPrefs = { hide: "", nUntil: null, bOnline: true, bSolving: true, bPbs: true, bNumbers: true, bAsks: true, aPrivate: [], aShared: null };

const roomSchema = z.object({ kind: kindSchema, code: codeSchema });
export type FriendRoom = z.infer<typeof roomSchema>;
/** Averages shown beside each time. */
export const N_STATS_MAX = 2;
const ownTimeSchema = z.object({
  id: solveIdSchema,
  ms: timeSchema,
  pen: penaltySchema,
  bPb: z.boolean(),
  /** The averages of aStats right after this solve; null = too few solves. Older versions of the app tell none. */
  aAvg: z._default(z.array(z.nullable(z.union([z.number().check(z.gte(0), z.lte(3_600_000)), z.literal("dnf")]))).check(z.maxLength(N_STATS_MAX)), []),
  /** null = none that can be shown, or an older version of the app. */
  scramble: z._default(z.nullable(scrambleSchema), null),
});
const doingSchema = z.object({
  /** null = nothing with a time, or a private session. */
  event: z.nullable(eventSchema),
  /** Scramble type id (lib/scramble/scrambleTypes.ts) when it is not WCA; "" = WCA. Older versions of the app tell none. */
  type: z._default(z.string().check(z.regex(/^[a-z0-9_]{0,32}$/)), ""),
  best: z.nullable(timeSchema),
  /** Newest last. */
  log: z.array(ownTimeSchema).check(z.maxLength(N_TIMES_MAX)),
  /** The averages the person chose for the session ("ao5", "mo3", "wo50"). */
  aStats: z._default(z.array(z.string().check(z.regex(/^(ao|mo|wo)\d{1,4}$/))).check(z.maxLength(N_STATS_MAX)), []),
  /** No longer told, each time has its own; older versions of the app still expect it. */
  scramble: z.nullable(scrambleSchema),
  /** A room friends can join. */
  room: z.nullable(roomSchema),
});
export type Doing = z.infer<typeof doingSchema>;
/** Without what the server would refuse (a typed scramble, a time of hours): the rest still goes. */
export function cleanDoing(doing: Doing): Doing {
  const clean = <T>(schema: z.ZodMiniType<T>, value: T | null): T | null => (schema.safeParse(value).success ? value : null);
  return { event: clean(eventSchema, doing.event), type: doing.type, best: clean(timeSchema, doing.best), aStats: doing.aStats, log: doing.log.map((s) => ({ ...s, scramble: clean(scrambleSchema, s.scramble) })).filter((s) => ownTimeSchema.safeParse(s).success).slice(-N_TIMES_MAX), scramble: clean(scrambleSchema, doing.scramble), room: doing.room };
}

export const N_MESSAGE_MAX = 500;
/** Line breaks and runs of spaces become one space. */
const messageSchema = z.pipe(
  z.pipe(
    z.string().check(z.maxLength(2000)),
    z.transform((s: string) =>
      s
        .replace(/[\u0000-\u001f\u007f]/g, " ")
        .replace(/\s+/g, " ")
        .trim(),
    ),
  ),
  z.string().check(z.minLength(1), z.maxLength(N_MESSAGE_MAX)),
);

const numberSchema = z.nullable(z.number().check(z.int(), z.gte(0), z.lte(36_000_000)));
export const A_NUMBERS = ["single", "ao5", "month", "official"] as const;
export type NumberKind = (typeof A_NUMBERS)[number];
const numbersSchema = z.object({
  /** Event -> the bests in milliseconds. */
  events: z.partialRecord(eventSchema, z.object({ single: numberSchema, ao5: numberSchema, month: numberSchema, official: numberSchema })),
  /** Solves of the last seven days, today last. */
  aWeek: z.array(z.number().check(z.int(), z.gte(0), z.lte(100_000))).check(z.length(7)),
});
export type Numbers = z.infer<typeof numbersSchema>;

const raceSchema = z.object({ event: eventSchema, n: z.union(A_RACE_POINTS.map((n) => z.literal(n))), fair: z.enum(A_FAIR) });
export type RaceRules = z.infer<typeof raceSchema>;

const known = {
  nSince: z._default(z.number().check(z.int(), z.gte(0)), 0),
  /** Only when it changed. */
  doing: z.optional(doingSchema),
  /** The own timer runs. */
  bRunning: z._default(z.boolean(), false),
  /** Somebody looks at the menu here. */
  bWatch: z._default(z.boolean(), false),
};

export const friendsRequestSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("poll"), ...known }),
  z.object({ action: z.literal("prefs"), ...known, prefs: prefsSchema }),
  z.object({ action: z.literal("numbers"), ...known, numbers: numbersSchema }),
  /** The PBs of a solve; none = they no longer count (penalty, deleted, hidden by hand). */
  z.object({ action: z.literal("pb"), ...known, id: solveIdSchema, event: eventSchema, pbs: pbsSchema }),
  z.object({ action: z.literal("win"), ...known, id: solveIdSchema, event: eventSchema, nPeople: z.number().check(z.int(), z.gte(2), z.lte(64)) }),
  z.object({ action: z.literal("react"), ...known, id: solveIdSchema, word: z.nullable(z.enum(A_REACTIONS)) }),
  /** A private message (`id` is its own). */
  z.object({ action: z.literal("say"), ...known, id: solveIdSchema, to: idSchema, text: messageSchema }),
  /** The chat with one friend; what it brings counts as read. */
  z.object({ action: z.literal("chat"), ...known, id: idSchema }),
  /** Asks for a friendship; with somebody's link both are friends at once. */
  z.object({ action: z.literal("add"), ...known, wcaId: z.optional(wcaIdSchema), code: z.optional(friendCodeSchema) }),
  z.object({ action: z.literal("accept"), ...known, id: idSchema, bYes: z.boolean() }),
  z.object({ action: z.literal("remove"), ...known, id: idSchema }),
  z.object({ action: z.literal("blind"), ...known, id: idSchema, bOn: z.boolean() }),
  z.object({ action: z.literal("ask"), ...known, to: z.array(idSchema).check(z.minLength(1), z.maxLength(N_FRIENDS_MAX)), kind: kindSchema, code: codeSchema, race: z.optional(raceSchema) }),
  /** Takes the own question back, from one person or from all. */
  z.object({ action: z.literal("unask"), ...known, id: z.optional(idSchema) }),
  z.object({ action: z.literal("answer"), ...known, id: idSchema, bYes: z.boolean() }),
  /** Everybody's bests (ranking, comparison). */
  z.object({ action: z.literal("ranking"), ...known }),
  /** Whose link is this? */
  z.object({ action: z.literal("who"), ...known, code: friendCodeSchema }),
]);
type RequestInput = z.input<typeof friendsRequestSchema>;
/** This version always sends whole preferences; only older ones leave aShared out. */
export type FriendsRequest = Exclude<RequestInput, { action: "prefs" }> | (Extract<RequestInput, { action: "prefs" }> & { prefs: FriendPrefs });
export type FriendsParsed = z.output<typeof friendsRequestSchema>;

const personSchema = z.object({
  id: z.string(),
  name: z.string(),
  /** Keeps the activity private: nothing else is known. */
  bHidden: z.boolean(),
  /** Takes invitations and challenges. */
  bAsks: z.boolean(),
  /** The own activity is hidden from this person. */
  bBlind: z.boolean(),
  bOnline: z.boolean(),
  /** null = not told. */
  nSeenAt: z.nullable(intSchema),
  doing: z.nullable(doingSchema),
  nStartedAt: z.nullable(intSchema),
});
export type Friend = z.infer<typeof personSchema>;
const askSchema = z.object({ id: z.string(), name: z.string(), kind: kindSchema, code: z.string(), race: z.nullable(raceSchema), answer: z.enum(["", "yes", "no"]), at: intSchema });
/** A question: `id` and `name` are the other person's. */
export type Ask = z.infer<typeof askSchema>;
const strangerSchema = z.object({ id: z.string(), name: z.string() });
const chatMessageSchema = z.object({ n: intSchema, id: z.string(), bMine: z.boolean(), text: z.string(), at: intSchema });
export type ChatMessage = z.infer<typeof chatMessageSchema>;
/** The newest message with a friend (`id`), and how many of theirs are not read yet. */
const chatSchema = z.object({ id: z.string(), last: chatMessageSchema, nUnread: intSchema });
export type Chat = z.infer<typeof chatSchema>;
const feedSchema = z.object({ at: intSchema, entry: feedEntrySchema });
export type FriendsFeed = z.infer<typeof feedSchema>;

export const friendsStateSchema = z.object({
  /** Server time of this answer. */
  nNow: intSchema,
  sMe: z.string(),
  /** Of the own friend link. */
  sCode: z.string(),
  prefs: z.nullable(prefsSchema),
  friends: z.array(personSchema),
  /** Who wants to be friends, and whom this person asked. */
  aRequests: z.array(strangerSchema),
  asked: z.array(strangerSchema),
  asksIn: z.array(askSchema),
  asksOut: z.array(askSchema),
  /** After nSince, oldest first. */
  feed: z.array(feedSchema),
  /** Answer of "ranking": id -> bests. */
  numbers: z.optional(z.record(z.string(), numbersSchema)),
  /** With whom this person writes, the newest first. */
  chats: z._default(z.array(chatSchema), []),
  /** A friend who may see this person's activity looks at the menu right now: what the own timer does is told at once. */
  bWatched: z.optional(z.boolean()),
  /** Answer of "chat" and "say", oldest first. */
  messages: z.optional(z.array(chatMessageSchema)),
  /** Answer of "who"; null = no such link. */
  who: z.optional(z.nullable(strangerSchema)),
});
export type FriendsState = z.infer<typeof friendsStateSchema>;
export type FriendsError = "unavailable" | "signin" | "rate" | "invalid" | "full" | "gone" | "server";
/** Room for the scrambles of 12 times, also of a long relay. */
export const N_FRIENDS_BODY_MAX = 64_000;
