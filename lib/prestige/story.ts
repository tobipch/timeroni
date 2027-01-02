import { averageOf, countUnder as under, eventOf, fastestMs as fastest, isMarokanner, isWiise, N_MP_DNF, roundedSeconds, segment, segmentStats, S_MP_EVENT, sumOf, type MpRound } from "@/lib/prestige/rules";
import { M_SECRET_EVENTS, SECRET_END, SECRET_START, secretJourney, type SecretKey } from "@/lib/prestige/secret";
import { A_WALLIS_KEYS, M_WALLIS_EVENTS, WALLIS_END, type WallisKey } from "@/lib/prestige/wallis";

/**
 * Story mode of Manchester Prestige (user request, approved prototype v3): a random journey through the
 * desert to the sea, one stage per round. Challenges scale with the number of players; water is the
 * caravan's life. Everything is derived from the rounds and the room's story settings, so every device
 * computes the same journey.
 */

/** "secret" needs a ticket: one try, won with hard or extreme (lib/prestige/secret.ts and wallis.ts). */
export type MpLevel = "easy" | "medium" | "hard" | "extreme" | "secret";
/** The levels everyone sees; the secret one only with a ticket (or for admins). */
export const A_MP_LEVELS: readonly MpLevel[] = ["easy", "medium", "hard", "extreme"];
/** Winning one of these brings the room a ticket for one secret journey. */
export const isUnlockLevel = (level: MpLevel): boolean => level === "hard" || level === "extreme";

/** The secret stories; the server draws one when a ticket is opened (user decision: random). */
export const A_SECRET_STORIES = ["walliselle", "wallis"] as const;
export type SecretStory = (typeof A_SECRET_STORIES)[number];

export interface MpStory {
  bOn: boolean;
  /** First round of the journey; kept after "End story", so Root and PB do not fall back to older rounds. */
  nStart: number;
  nSeed: number;
  level: MpLevel;
  /** First rounds of every story of the room, oldest first (missing in rooms from before 2026-12-22). */
  aStarts?: number[] | undefined;
  /** The room holds a ticket for one secret journey; used up when it is opened. */
  bTicket?: boolean | undefined;
  /** Which secret story (level "secret"); missing in rooms from before the second one: "walliselle". */
  secret?: SecretStory | undefined;
  /** The group's answer to the spirit and the last closed round at that moment (rounds up to it no longer count). */
  spirit?: { nRound: number; bUp: boolean } | undefined;
}

/** Where Root and PB started over because of a new story (oldest first). */
export const storyStarts = (story: MpStory | null): number[] => story?.aStarts ?? (story && story.nStart > 0 ? [story.nStart] : []);

interface Level {
  /** Start water, percentile for "half of you under T", average margin, hazard / penalty / West Sahara costs,
   * rest gain, Root bonus, number of random stages, water capacity. */
  nWater: number;
  nQ: number;
  nDA: number;
  nHaz: number;
  nPen: number;
  nWs: number;
  nRest: number;
  nRootBonus: number;
  nPicks: number;
  nCap: number;
}

/**
 * Simulated win rates (bots: 10.4 +- 1.1 s, 3 % DNF): about 88 / 62 / 28 / 6 % (user: easy ~85 %,
 * extreme 6-7 %), similar for 1 to 10 players (tests/unit/prestige.test.ts keeps them in range).
 */
export const M_LEVELS: Record<MpLevel, Level> = {
  easy: { nWater: 2, nQ: 0.65, nDA: 0.4, nHaz: 2, nPen: 1, nWs: 1, nRest: 1, nRootBonus: 1, nPicks: 8, nCap: 6 },
  medium: { nWater: 1, nQ: 0.5, nDA: 0.1, nHaz: 2, nPen: 1, nWs: 1, nRest: 1, nRootBonus: 1, nPicks: 10, nCap: 3 },
  hard: { nWater: 1, nQ: 0.5, nDA: 0, nHaz: 3, nPen: 2, nWs: 2, nRest: 1, nRootBonus: 0, nPicks: 11, nCap: 3 },
  extreme: { nWater: 1, nQ: 0.47, nDA: -0.2, nHaz: 3, nPen: 2, nWs: 2, nRest: 1, nRootBonus: 0, nPicks: 14, nCap: 2 },
  // Between hard and extreme (~17 % with 1-3 players, up to ~28 % with 6).
  secret: { nWater: 1, nQ: 0.5, nDA: 0, nHaz: 2, nPen: 2, nWs: 2, nRest: 1, nRootBonus: 0, nPicks: 12, nCap: 3 },
};

/** Thresholds of a stage, from the group's last rounds and the player count. */
export interface StageParams extends Level {
  nPlayers: number;
  /** Median rounded single of the last 5 rounds (12 without any). */
  nRef: number;
  /** "At least nNeed of you under nT seconds". */
  nNeed: number;
  nT: number;
  /** Average threshold (mean of the recent rounded singles + margin). */
  nA: number;
  /** Wiise allowed on the pass. */
  nAllowed: number;
  /** Largest spread (slowest - fastest) for the dune. */
  nS: number;
  /** The well: fastest under nB seconds. */
  nB: number;
  /** Largest distance from the Root that still counts as near it. */
  nEcho: number;
  /** Slowest rounded time that still counts as clean (second secret journey). */
  nClean: number;
  /** The segment's Root sum (the level's bonus for hitting it is nRootBonus). */
  nRoot: number | null;
}

/** aPrev: the earlier rounds of the same event. */
export function stageParams(aPrev: readonly MpRound[], nPlayers: number, nRoot: number | null, level: Level, sEvent: string = S_MP_EVENT): StageParams {
  const aLast = aPrev.slice(-5).flatMap((r) => r.entries.filter((e) => e.ms !== N_MP_DNF).map((e) => e.ms));
  const aSeconds = aLast.map((nMs) => roundedSeconds(nMs) ?? 0).sort((a, b) => a - b);
  const nRef = aSeconds.length ? (aSeconds[Math.floor(aSeconds.length / 2)] ?? 12) : 12;
  // Averages use the mean: a big group's average sits close to it, a median would make them fail every time.
  const nMean = aSeconds.length ? aSeconds.reduce((a, b) => a + b, 0) / aSeconds.length : 12;
  // "At least half of you under T": T is a percentile of the recent raw singles, so the chance is about the
  // same for 1 or 10 players.
  const aRaw = [...aLast].sort((a, b) => a - b);
  const nT = aRaw.length ? Math.round((aRaw[Math.min(aRaw.length - 1, Math.floor(aRaw.length * level.nQ))] ?? 12000) / 100) / 10 : 12;
  // The margins in seconds are made for 3x3 (about 10 s); times in longer events lie further apart.
  const nScale = sEvent === S_MP_EVENT ? 1 : Math.max(1, nRef / 10);
  return {
    ...level,
    nPlayers,
    nRef,
    nNeed: Math.ceil(nPlayers * 0.5),
    nT,
    nA: Math.round((nMean + level.nDA * nScale) * 10) / 10,
    nAllowed: Math.floor(nPlayers * 0.1 + 0.5),
    nS: Math.ceil((2 + nPlayers / 3) * nScale),
    nB: nRef - Math.round(nScale),
    nEcho: Math.round(nPlayers * nScale),
    nClean: nRef + Math.round(2 * nScale),
    nRoot,
  };
}

/** Swiss German / English pair. */
export type Texts = readonly [string, string];

export interface StageDef {
  /** Illustration (components/tools/prestige/art.ts). */
  sArt: string;
  title: Texts;
  text: Texts;
  challenge: (c: StageParams) => Texts;
  /** Water change of the round; bPb = the round set a new PB. */
  run: (round: MpRound, c: StageParams, bPb: boolean) => number;
  /** A West Sahara costs one more water here (and the stage's own -1 is forgiven by a compass). */
  bQuicksand?: boolean;
  /** Act of the first secret journey (1 = "Walliselle", 2 = "Vo Mello bis ge Schoppernau"). */
  nAct?: 1 | 2;
  /** The act's name (second secret journey). */
  act?: Texts;
  /** The stage's star is found (second secret journey: thirteen stars, one per stage). */
  star?: (round: MpRound, c: StageParams) => boolean;
}

export type EventKey = "storm" | "scorpion" | "carpet" | "oasis" | "kasbah" | "pass" | "souk" | "night" | "tents" | "cross" | "wish" | "dune" | "quicksand" | "well" | "djinn" | "echo";
export type StageKey = EventKey | SecretKey | WallisKey | "start" | "end" | "secretStart" | "secretEnd" | "wallisEnd";

const isEndStage = (key: StageKey): boolean => key === "end" || key === "secretEnd" || key === "wallisEnd";

/** The random events (the order matters: the seeded shuffle runs over it). */
export const M_EVENTS: Record<EventKey, StageDef> = {
  storm: {
    sArt: "storm",
    title: ["Sandsturm!", "Sandstorm!"],
    text: ["Ou, jetz chunnd en Sandsturm!", "Oh no, here comes a sandstorm!"],
    challenge: (c) => [`Wenn mindestens ${c.nNeed} vo eu under ${c.nT} Sekunde sind, schaffed ihrs use. Suscht -${c.nHaz} Wasser.`, `If at least ${c.nNeed} of you are under ${c.nT} seconds, you make it out. Otherwise -${c.nHaz} water.`],
    run: (r, c) => (under(r, c.nT) >= c.nNeed ? 0 : -c.nHaz),
  },
  scorpion: {
    sArt: "scorpion",
    title: ["Skorpion im Schueh", "Scorpion in the boot"],
    text: ["\u00d6pper het en Skorpion im Schueh. Schnell sii!", "Someone has a scorpion in their boot. Be quick!"],
    challenge: (c) => [`Mindestens ${c.nNeed} under ${c.nT} Sekunde, suscht -${c.nHaz} Wasser.`, `At least ${c.nNeed} under ${c.nT} seconds, otherwise -${c.nHaz} water.`],
    run: (r, c) => (under(r, c.nT) >= c.nNeed ? 0 : -c.nHaz),
  },
  carpet: {
    sArt: "carpet",
    title: ["De Teppichh\u00e4ndler", "The carpet dealer"],
    text: ["Er wott eu en fliegende Teppich verchaufe.", "He wants to sell you a flying carpet."],
    challenge: (c) => [`Mindestens ${c.nNeed} vo eu under ${c.nT} Sekunde: de Teppich fl\u00fcgt eu wiiter (+1 Wasser).`, `At least ${c.nNeed} of you under ${c.nT} seconds: the carpet flies you ahead (+1 water).`],
    run: (r, c) => (under(r, c.nT) >= c.nNeed ? 1 : 0),
  },
  oasis: {
    sArt: "oasis",
    title: ["D Oase", "The oasis"],
    text: ["Palme am Horizont. Isch das e Fata Morgana?", "Palm trees on the horizon. Is it a mirage?"],
    challenge: (c) => [`Average under ${c.nA}: ihr finded d Quelle (+1 Wasser).`, `Average under ${c.nA}: you find the spring (+1 water).`],
    run: (r, c) => {
      const nAvg = averageOf(r.entries);
      return nAvg !== null && nAvg < c.nA ? 1 : 0;
    },
  },
  kasbah: {
    sArt: "kasbah",
    title: ["D Kasbah", "The kasbah"],
    text: ["Es riesigs Tor us Lehm. De W\u00e4chter wott Tempo gseh.", "A huge mud-brick gate. The guard wants to see speed."],
    challenge: (c) => [`Average under ${c.nA}: s Tor goht uf. Suscht -${c.nPen} Wasser.`, `Average under ${c.nA}: the gate opens. Otherwise -${c.nPen} water.`],
    run: (r, c) => {
      const nAvg = averageOf(r.entries);
      return nAvg !== null && nAvg < c.nA ? 0 : -c.nPen;
    },
  },
  pass: {
    sArt: "pass",
    title: ["De Pass im Atlas", "The Atlas pass"],
    text: ["Schmal, stotzig, rutschig. Jetz nur n\u00f6d ufrunde.", "Narrow, steep, slippery. Whatever you do, don't round up."],
    challenge: (c) =>
      c.nAllowed
        ? [`H\u00f6chstens ${c.nAllowed} Wiise, suscht rutscht \u00f6pper ab (-${c.nPen} Wasser).`, `At most ${c.nAllowed} Wiise, or someone slips (-${c.nPen} water).`]
        : [`Kei Wiise, suscht rutscht \u00f6pper ab (-${c.nPen} Wasser).`, `No Wiise, or someone slips (-${c.nPen} water).`],
    run: (r, c) => (r.entries.filter((e) => isWiise(e.ms)).length <= c.nAllowed ? 0 : -c.nPen),
  },
  souk: {
    sArt: "souk",
    title: ["Im Souk", "In the souk"],
    text: ["Lampe, Gw\u00fcrz und Teppich, so wit mer gseht.", "Lamps, spices and carpets as far as the eye can see."],
    challenge: () => ["De H\u00e4ndler zahlt f\u00fcr jede Marokanner +1 Wasser (max. +2).", "The trader pays +1 water per Marokanner (max +2)."],
    run: (r) => Math.min(2, r.entries.filter((e) => isMarokanner(e.ms)).length),
  },
  night: {
    sArt: "night",
    title: ["Nacht under de Sterne", "A night under the stars"],
    text: ["F\u00fc\u00fcr, Pfefferminztee und e Himmel volle Stern.", "Fire, mint tea and a sky full of stars."],
    challenge: (c) => [`Ruehpause: +${c.nRest} Wasser, egal was.`, `Rest: +${c.nRest} water, whatever happens.`],
    run: (r, c) => c.nRest,
  },
  tents: {
    sArt: "tents",
    title: ["D Karawanserei", "The caravanserai"],
    text: ["E Wirt sch\u00e4nkt eu Wasser und Datle.", "A host gives you water and dates."],
    challenge: (c) => [`+${c.nRest} Wasser, eifach so.`, `+${c.nRest} water, just like that.`],
    run: (r, c) => c.nRest,
  },
  cross: {
    sArt: "cross",
    title: ["D Wegchr\u00fc\u00fczig", "The crossroads"],
    text: ["Zwei W\u00e4g, kei Schild. Di schnellst Person entscheidet.", "Two paths, no sign. The fastest solver decides."],
    challenge: () => ["Grad Hundertstel bim Schnellste: guete W\u00e4g (+1). Ungrad: Umweg (-1).", "Fastest solver's hundredths even: good path (+1). Odd: detour (-1)."],
    run: (r) => {
      const nFast = fastest(r);
      return nFast === null ? -1 : Math.floor(nFast / 10) % 2 === 0 ? 1 : -1;
    },
  },
  wish: {
    sArt: "stars",
    title: ["Sternschnuppe", "Shooting star"],
    text: ["E Sternschnuppe zieht \u00fcber de Himmel. W\u00fcnsched eu \u00f6ppis.", "A shooting star crosses the sky. Make a wish."],
    challenge: () => ["Neui PB i dere Rundi: +2 Wasser.", "New PB this round: +2 water."],
    run: (r, c, bPb) => (bPb ? 2 : 0),
  },
  dune: {
    sArt: "dune",
    title: ["Di gross D\u00fcne", "The great dune"],
    text: ["Nur wer z\u00e4me bliibt, chunnt \u00fcber d D\u00fcne.", "Only if you stay together do you get over the dune."],
    challenge: (c) => [`Langsamsti minus schnellsti Zit h\u00f6chstens ${c.nS} Sekunde: +1 Wasser.`, `Slowest minus fastest at most ${c.nS} seconds: +1 water.`],
    run: (r, c) => {
      const a = r.entries.map((e) => roundedSeconds(e.ms));
      const aSeconds = a.filter((n): n is number => n !== null);
      return aSeconds.length !== a.length ? 0 : Math.max(...aSeconds) - Math.min(...aSeconds) <= c.nS ? 1 : 0;
    },
  },
  quicksand: {
    sArt: "quicksand",
    bQuicksand: true,
    title: ["Triibsand", "Quicksand"],
    text: ["De Bode gitt noh. Jetz bloss kei DNF.", "The ground gives way. No DNF now."],
    challenge: (c) => [`Bi West Sahara -${c.nWs + 1} Wasser statt -${c.nWs}. Ohni DNF: +1.`, `West Sahara costs -${c.nWs + 1} water instead of -${c.nWs}. No DNF: +1.`],
    run: (r) => (sumOf(r.entries) === null ? -1 : 1),
  },
  well: {
    sArt: "well",
    title: ["De alt Brunne", "The old well"],
    text: ["Eine mues abe klettere und Wasser hole.", "Someone has to climb down for water."],
    challenge: (c) => [`Wenn di schnellst Person under ${c.nB} Sekunde isch: +1 Wasser.`, `If the fastest solver is under ${c.nB} seconds: +1 water.`],
    run: (r, c) => {
      const nFast = fastest(r);
      return nFast !== null && (roundedSeconds(nFast) ?? 0) < c.nB ? 1 : 0;
    },
  },
  djinn: {
    sArt: "djinn",
    title: ["De Dschinn", "The djinn"],
    text: ["Us ere alte Lampe stiigt en Dschinn.", "A djinn rises from an old lamp."],
    challenge: () => ["Grad Summe: er sch\u00e4nkt eu +1 Wasser. Ungrad: er lacht nume.", "Even sum: he gives you +1 water. Odd: he just laughs."],
    run: (r) => {
      const nSum = sumOf(r.entries);
      return nSum !== null && nSum % 2 === 0 ? 1 : 0;
    },
  },
  echo: {
    sArt: "canyon",
    title: ["S Echo vo de Root", "Echo of the Root"],
    text: ["Im Canyon hallt eui allererst Summe wider.", "Your very first sum echoes through the canyon."],
    challenge: (c) =>
      c.nRoot === null
        ? ["Na kei Root: s Echo blibt stumm.", "No Root yet: the echo stays silent."]
        : [`Summe h\u00f6chstens ${c.nEcho} weg vo de Root (${c.nRoot}): +1 Wasser.`, `Sum within ${c.nEcho} of the Root (${c.nRoot}): +1 water.`],
    run: (r, c) => {
      const nSum = sumOf(r.entries);
      return c.nRoot !== null && nSum !== null && Math.abs(nSum - c.nRoot) <= c.nEcho ? 1 : 0;
    },
  },
};

const START_STAGE: StageDef = {
  sArt: "start",
  title: ["Ufbruch i de D\u00e4mmerig", "Setting off at dawn"],
  text: ["D Karawane stoht parat, d Kamel schnaubed. De W\u00e4g zum Meer isch jedes Mal en anderi.", "The caravan is ready, the camels snort. The road to the sea is different every time."],
  challenge: () => ["Ufw\u00e4rme: eifach mal l\u00f6se.", "Warm-up: just solve."],
  run: () => 0,
};
const END_STAGE: StageDef = {
  sArt: "sea",
  title: ["S Meer!", "The sea!"],
  text: ["D Muure vo de Hafestadt, M\u00f6we, Salzluft. Ihr hends gschafft.", "The harbour walls, gulls, salty air. You made it."],
  challenge: () => ["", ""],
  run: () => 0,
};

export function stageDef(key: StageKey): StageDef {
  if (key === "start") return START_STAGE;
  if (key === "end") return END_STAGE;
  if (key === "secretStart") return SECRET_START;
  if (key === "secretEnd") return SECRET_END;
  if (key === "wallisEnd") return WALLIS_END;
  if (key in M_WALLIS_EVENTS) return M_WALLIS_EVENTS[key as WallisKey];
  return key in M_EVENTS ? M_EVENTS[key as EventKey] : M_SECRET_EVENTS[key as SecretKey];
}

/** mulberry32: small seeded random numbers (the same journey on every device). */
export function seededRandom(nSeed: number): () => number {
  let a = nSeed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let x = Math.imul(a ^ (a >>> 15), 1 | a);
    x ^= x + Math.imul(x ^ (x >>> 7), 61 | x);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

/** Start, nPicks random events (at least one rest stop), the sea; a secret journey for the secret level. */
export function journey(nSeed: number, nPicks: number, level: MpLevel = "easy", secret: SecretStory = "walliselle"): StageKey[] {
  const random = seededRandom(nSeed);
  if (level === "secret" && secret === "wallis") return [...A_WALLIS_KEYS, "wallisEnd"];
  if (level === "secret") return ["secretStart", ...secretJourney(random, nPicks), "secretEnd"];
  const aKeys = Object.keys(M_EVENTS) as EventKey[];
  for (let i = aKeys.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [aKeys[i], aKeys[j]] = [aKeys[j] as EventKey, aKeys[i] as EventKey];
  }
  const aPicks = aKeys.slice(0, nPicks);
  if (!aPicks.some((k) => k === "night" || k === "tents")) aPicks[Math.floor(random() * nPicks)] = random() < 0.5 ? "night" : "tents";
  return ["start", ...aPicks, "end"];
}

/** Extra lines of a log entry. */
type LogExtra = { type: "compass" } | { type: "ws"; nDelta: number } | { type: "root"; nDelta: number } | { type: "spirit" };

export interface LogEntry {
  stage: StageKey;
  nDelta: number;
  aExtra: LogExtra[];
  /** Second secret journey: whether the stage's star was found. */
  bStar?: boolean;
}

export interface StoryState {
  level: MpLevel;
  /** The secret story of a secret journey. */
  secret: SecretStory | null;
  aStages: StageKey[];
  /** Index of the current stage. */
  nIndex: number;
  stage: StageKey;
  nWater: number;
  nCap: number;
  /** Compasses left (each saves the group from one West Sahara). */
  nCompass: number;
  aLog: LogEntry[];
  /** The round that decided the newest log entry (0 without one). */
  nLastRound: number;
  /** The next round is the first one in a new event: a warm-up, the journey waits. */
  bWarmUp: boolean;
  /** The newest warm-up round (0 without one). */
  nWarmUpRound: number;
  /** Second secret journey: one entry per stage, null = still to come. */
  aStars: (boolean | null)[] | null;
  /** The water is gone and the spirit asks: get up or give up? */
  bAsk: boolean;
  bOver: boolean;
  bWon: boolean;
  /** Thresholds of the current stage. */
  params: StageParams;
}

/** About 3 % DNF per solve: bigger groups get compasses for the extra West Saharas they will see. */
const N_DNF_RATE = 0.03;

/** Rounds before the journey that set its first thresholds (the server reads no older ones). */
export const N_ROUNDS_BEFORE = 5;

/**
 * After a switch of the event the group has no times to measure a challenge by: its first round is a warm-up. Not on
 * the first stage, which asks for nothing, and not in a room that begins with 3x3 (stageParams knows usual times).
 */
function needsWarmUp(stage: StageKey, aPrev: readonly MpRound[], sEvent: string): boolean {
  if (stage === "start" || stage === "secretStart") return false;
  if (sEvent === S_MP_EVENT) return aPrev.length > 0 && !aPrev.some((r) => eventOf(r) === sEvent);
  return !aPrev.some((r) => eventOf(r) === sEvent && r.entries.some((e) => e.ms !== N_MP_DNF));
}

/**
 * The journey so far (null without story mode). aRounds oldest first; nPlayersNow = current required players, sEventNow =
 * the event of the open round.
 */
export function storyState(aRounds: readonly MpRound[], story: MpStory | null, nPlayersNow: number, sEventNow: string = S_MP_EVENT): StoryState | null {
  if (!story || !story.bOn) return null;
  const level = M_LEVELS[story.level];
  const secret = story.level === "secret" ? (story.secret ?? "walliselle") : null;
  const bSpirit = secret === "wallis";
  const aStages = journey(story.nSeed, level.nPicks, story.level, secret ?? undefined);
  const aStars = secret === "wallis" ? A_WALLIS_KEYS.map((): boolean | null => null) : null;
  const aPrev = aRounds.filter((r) => r.n < story.nStart && r.n >= story.nStart - N_ROUNDS_BEFORE);
  const sameEvent = (sEvent: string) => aPrev.filter((r) => eventOf(r) === sEvent);
  const aStory = aRounds.filter((r) => r.n >= story.nStart);
  const nP0 = aStory[0]?.entries.length ?? nPlayersNow;
  let nCompass = Math.round((1 - (1 - N_DNF_RATE) ** nP0 - N_DNF_RATE) * (aStars ?? aStages).length);
  let nWater = Math.min(level.nCap, level.nWater);
  let nIndex = 0;
  let nLastRound = 0;
  let nWarmUpRound = 0;
  const aLog: LogEntry[] = [];
  // Out of water, the spirit helps once: back up with 1 water, the same stage again.
  const getUp = () => {
    if (nWater <= 0 && story.spirit?.bUp === true && nLastRound <= story.spirit.nRound) {
      nWater = 1;
      aLog.at(-1)?.aExtra.push({ type: "spirit" });
    }
  };
  for (const round of aStory) {
    const key = aStages[nIndex];
    if (key === undefined || isEndStage(key)) break;
    if (nWater <= 0) {
      // Rounds solved before the group answered do not count.
      if (story.spirit && round.n <= story.spirit.nRound) continue;
      getUp();
      if (nWater <= 0) break;
    }
    const sEvent = eventOf(round);
    if (needsWarmUp(key, aPrev, sEvent)) {
      nWarmUpRound = round.n;
      aPrev.push(round);
      continue;
    }
    const aSegment = segment(
      aRounds.filter((r) => r.n <= round.n),
      round.roster,
      story.nStart,
      sEvent,
    );
    const before = segmentStats(aSegment.slice(0, -1));
    const nSum = sumOf(round.entries);
    const bRoot = nSum !== null && before.nRoot !== null && nSum === before.nRoot;
    const bPb = nSum !== null && before.nPb !== null && nSum < before.nPb;
    const params = stageParams(sameEvent(sEvent), round.entries.length, before.nRoot, level, sEvent);
    const def = stageDef(key);
    let nDelta = def.run(round, params, bPb);
    const aExtra: LogExtra[] = [];
    if (nSum === null && nCompass > 0) {
      nCompass--;
      // The quicksand's -1 is forgiven too.
      if (def.bQuicksand) nDelta += 1;
      aExtra.push({ type: "compass" });
    } else if (nSum === null) {
      const nWs = -(level.nWs + (def.bQuicksand ? 1 : 0));
      nDelta = def.bQuicksand ? nWs : nDelta + nWs;
      aExtra.push({ type: "ws", nDelta: nWs });
    }
    if (bRoot && level.nRootBonus) {
      nDelta += level.nRootBonus;
      aExtra.push({ type: "root", nDelta: level.nRootBonus });
    }
    nWater = Math.max(0, Math.min(level.nCap, nWater + nDelta));
    nLastRound = round.n;
    aPrev.push(round);
    if (!aStars) {
      aLog.push({ stage: key, nDelta, aExtra });
      nIndex++;
      continue;
    }
    const bStar = nWater > 0 && def.star?.(round, params) === true;
    aLog.push({ stage: key, nDelta, aExtra, bStar });
    // Without water the group stays where it is: the spirit gives it the same stage again.
    if (nWater > 0) aStars[nIndex++] = bStar;
  }
  getUp();
  const bAsk = bSpirit && nWater <= 0 && story.spirit === undefined;
  const stage = aStages[nIndex] ?? "end";
  const last = aRounds[aRounds.length - 1];
  const nRootNow = last ? segmentStats(segment(aRounds, last.roster, story.nStart, sEventNow)).nRoot : null;
  return {
    level: story.level,
    secret,
    aStages,
    nIndex,
    stage,
    nWater,
    nCap: level.nCap,
    nCompass,
    aLog,
    nLastRound,
    bWarmUp: needsWarmUp(stage, aPrev, sEventNow),
    nWarmUpRound,
    aStars,
    bAsk,
    bOver: nWater <= 0 && !bAsk,
    bWon: isEndStage(stage) && nWater > 0,
    params: stageParams(sameEvent(sEventNow), nPlayersNow, nRootNow, level, sEventNow),
  };
}
