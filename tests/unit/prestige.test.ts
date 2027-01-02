import { describe, expect, it } from "vitest";
import { langIndex, M_MP_TEXTS } from "@/lib/prestige/i18n";
import { mpRequestSchema, mpResponseSchema, nameSchema } from "@/lib/prestige/protocol";
import { averageOf, formatMpTime, isMarokanner, isWiise, kindOf, N_MP_DNF, roundedSeconds, roundInfo, rosterKey, segment, segmentStats, stretchStart, sumOf, type MpRound } from "@/lib/prestige/rules";
import { A_MP_LEVELS, isUnlockLevel, journey, M_EVENTS, M_LEVELS, seededRandom, stageDef, stageParams, storyStarts, storyState, type EventKey, type MpLevel, type MpStory } from "@/lib/prestige/story";
import { M_SECRET_EVENTS, type SecretKey } from "@/lib/prestige/secret";
import { A_WALLIS_KEYS, M_WALLIS_EVENTS, WALLIS_TEXTS, type WallisKey } from "@/lib/prestige/wallis";
import { sceneSvg } from "@/components/tools/prestige/art";

const e = (ms: number, pid = "a") => ({ pid, name: pid, ms });
const round = (n: number, aMs: number[], roster = "x"): MpRound => ({ n, roster, entries: aMs.map((ms, i) => e(ms, `p${i}`)) });

describe("rules", () => {
  it("rounds half up to whole seconds, DNF has none", () => {
    expect(roundedSeconds(9490)).toBe(9);
    expect(roundedSeconds(9499)).toBe(9);
    expect(roundedSeconds(9500)).toBe(10);
    expect(roundedSeconds(N_MP_DNF)).toBeNull();
  });

  it("names Wiise and Marokanner for every second", () => {
    expect(kindOf(9500)).toBe("w0");
    expect(kindOf(12590)).toBe("w");
    expect(kindOf(9499)).toBe("m0");
    expect(kindOf(31400)).toBe("m");
    expect(kindOf(9600)).toBeNull();
    expect(kindOf(9390)).toBeNull();
    expect(kindOf(N_MP_DNF)).toBe("ws");
    expect(isWiise(9550)).toBe(true);
    expect(isWiise(N_MP_DNF)).toBe(false);
    expect(isMarokanner(9450)).toBe(true);
    expect(isMarokanner(9550)).toBe(false);
    expect(isMarokanner(N_MP_DNF)).toBe(false);
  });

  it("sums rounded times; one DNF is West Sahara", () => {
    expect(sumOf([e(9490), e(9500)])).toBe(19);
    expect(sumOf([e(9490), e(N_MP_DNF)])).toBeNull();
    expect(averageOf([e(9490), e(10500)])).toBe(10);
    expect(averageOf([e(N_MP_DNF)])).toBeNull();
    expect(averageOf([])).toBeNull();
  });

  it("keeps Root and PB per line-up", () => {
    expect(rosterKey(["b", "a"])).toBe("a,b");
    const aRounds = [round(1, [10000], "a"), round(2, [9000], "b"), round(3, [N_MP_DNF], "b"), round(4, [11000], "b"), round(5, [8000], "b")];
    expect(segment(aRounds, "b").map((r) => r.n)).toEqual([2, 3, 4, 5]);
    expect(segment(aRounds, "c")).toEqual([]);
    expect(segmentStats(segment(aRounds, "b"))).toEqual({ nRoot: 9, nPb: 8 });
    expect(segmentStats([])).toEqual({ nRoot: null, nPb: null });
  });

  it("tells what a round meant", () => {
    const aRounds = [round(1, [10000]), round(2, [N_MP_DNF]), round(3, [11000]), round(4, [10000]), round(5, [9000]), round(6, [12000])];
    expect(aRounds.map((_, i) => roundInfo(aRounds, i)?.event)).toEqual(["rootPlanted", "ws", null, "root", "pb", null]);
    expect(roundInfo(aRounds, 4)?.before).toEqual({ nRoot: 10, nPb: 10 });
    expect(roundInfo(aRounds, 4)?.after).toEqual({ nRoot: 10, nPb: 9 });
    expect(roundInfo(aRounds, 9)).toBeNull();
    // The first non-DNF sum is the Root, even after a West Sahara.
    expect(roundInfo([round(1, [N_MP_DNF]), round(2, [9000])], 1)?.event).toBe("rootPlanted");
  });

  it("starts Root and PB over with a new story", () => {
    const aRounds = [round(1, [10000]), round(2, [9000]), round(3, [12000]), round(4, [11000])];
    // Stories began in rounds 3 and 5: round 3 plants a new Root although the players stayed.
    expect(aRounds.map((_, i) => roundInfo(aRounds, i, [3, 5])?.event)).toEqual(["rootPlanted", "pb", "rootPlanted", "pb"]);
    expect(segmentStats(segment(aRounds, "x", 3))).toEqual({ nRoot: 12, nPb: 11 });
    expect(segment(aRounds, "x", 5)).toEqual([]);
    expect([1, 3, 4, 9].map((n) => stretchStart([3, 5], n))).toEqual([0, 3, 3, 5]);
    // Rooms from before the list only know the last start.
    const story: MpStory = { bOn: true, nStart: 3, nSeed: 1, level: "easy" };
    expect(storyStarts(story)).toEqual([3]);
    expect(storyStarts({ ...story, bOn: false, nStart: 0 })).toEqual([]);
    expect(storyStarts({ ...story, aStarts: [1, 3] })).toEqual([1, 3]);
    expect(storyStarts(null)).toEqual([]);
    // The story's own Root is the first sum since it began, not the older 10.
    expect(storyState(aRounds.slice(0, 3), story, 1)?.aLog).toHaveLength(1);
  });

  it("formats times with two decimals, truncated", () => {
    expect(formatMpTime(9499)).toBe("9.49");
    expect(formatMpTime(65432)).toBe("1:05.43");
    expect(formatMpTime(N_MP_DNF)).toBe("DNF");
  });
});

describe("story", () => {
  it("builds the same random journey from the same seed, always with a rest stop", () => {
    expect(journey(42, 10)).toEqual(journey(42, 10));
    for (let nSeed = 0; nSeed < 300; nSeed++) {
      const a = journey(nSeed, 8);
      expect(a).toHaveLength(10);
      expect(a[0]).toBe("start");
      expect(a[9]).toBe("end");
      expect(a.some((k) => k === "night" || k === "tents")).toBe(true);
    }
    expect(seededRandom(1)()).toBe(seededRandom(1)());
  });

  it("scales challenges with the group", () => {
    const aPrev = [round(1, [10000, 11000, 12000, 13000, N_MP_DNF])];
    const c = stageParams(aPrev, 10, 50, M_LEVELS.medium);
    expect(c.nRef).toBe(12);
    expect(c.nNeed).toBe(5);
    expect(c.nAllowed).toBe(1);
    expect(c.nS).toBe(6);
    expect(c.nB).toBe(11);
    expect(c.nA).toBe(11.6);
    expect(c.nT).toBe(12);
    const empty = stageParams([], 1, null, M_LEVELS.easy);
    expect([empty.nRef, empty.nT, empty.nA, empty.nNeed, empty.nAllowed]).toEqual([12, 12, 12.4, 1, 0]);
  });

  it("every event has texts in both languages and a water rule", () => {
    const c = stageParams([], 4, 40, M_LEVELS.hard);
    const cNoRoot = stageParams([], 4, null, M_LEVELS.hard);
    const cOne = stageParams([], 1, null, M_LEVELS.hard);
    const good = round(1, [9000, 9440, 9420, 10100]);
    const ws = round(1, [9000, N_MP_DNF, 9420, 9550]);
    const slow = round(1, [20550, 25510, 26520, 30530]);
    const allDnf = round(1, [N_MP_DNF]);
    for (const key of [...Object.keys(M_EVENTS), "start", "end"] as const) {
      const def = stageDef(key as keyof typeof M_EVENTS);
      for (const params of [c, cNoRoot, cOne]) {
        const [sDe, sEn] = def.challenge(params);
        expect(typeof sDe).toBe("string");
        expect(typeof sEn).toBe("string");
      }
      expect(def.title).toHaveLength(2);
      for (const r of [good, ws, slow, allDnf]) for (const bPb of [true, false]) expect(Number.isInteger(def.run(r, c, bPb))).toBe(true);
    }
    expect(M_EVENTS.storm.run(good, c, false)).toBe(0);
    expect(M_EVENTS.storm.run(slow, c, false)).toBe(-3);
    expect(M_EVENTS.carpet.run(good, c, false)).toBe(1);
    expect(M_EVENTS.oasis.run(good, c, false)).toBe(1);
    expect(M_EVENTS.kasbah.run(slow, c, false)).toBe(-2);
    expect(M_EVENTS.pass.run(slow, c, false)).toBe(-2);
    expect(M_EVENTS.pass.run(good, c, false)).toBe(0);
    expect(M_EVENTS.souk.run(good, c, false)).toBe(2);
    expect(M_EVENTS.cross.run(good, c, false)).toBe(1);
    expect(M_EVENTS.cross.run(round(1, [9010]), c, false)).toBe(-1);
    expect(M_EVENTS.cross.run(allDnf, c, false)).toBe(-1);
    expect(M_EVENTS.wish.run(good, c, true)).toBe(2);
    expect(M_EVENTS.dune.run(good, c, false)).toBe(1);
    expect(M_EVENTS.dune.run(ws, c, false)).toBe(0);
    expect(M_EVENTS.dune.run(round(1, [9000, 20000]), c, false)).toBe(0);
    expect(M_EVENTS.quicksand.run(ws, c, false)).toBe(-1);
    expect(M_EVENTS.well.run(good, c, false)).toBe(1);
    expect(M_EVENTS.djinn.run(round(1, [9000, 9000]), c, false)).toBe(1);
    expect(M_EVENTS.echo.run(round(1, [10000, 10000, 10000, 10000]), c, false)).toBe(1);
    expect(M_EVENTS.echo.run(good, cNoRoot, false)).toBe(0);
  });

  it("is off without a story", () => {
    expect(storyState([], null, 1)).toBeNull();
    expect(storyState([], { bOn: false, nStart: 1, nSeed: 1, level: "easy" }, 1)).toBeNull();
  });

  it("walks the journey: water, compasses, Root power, game over", () => {
    const story: MpStory = { bOn: true, nStart: 2, nSeed: 7, level: "easy" };
    const fresh = storyState([round(1, [10000])], story, 1);
    expect(fresh?.nIndex).toBe(0);
    expect(fresh?.stage).toBe("start");
    expect(fresh?.nWater).toBe(2);
    expect(fresh?.nCompass).toBe(0);
    // Ten players get compasses: the first West Sahara is forgiven.
    const aBig = (n: number, bDnf: boolean) => round(n, Array.from({ length: 10 }, (_, i) => (bDnf && i === 0 ? N_MP_DNF : 10000 + i * 7)));
    const big = storyState([aBig(1, false), aBig(2, true)], { ...story, nStart: 1, level: "extreme" }, 10);
    expect(big?.aLog[1]?.aExtra).toEqual([{ type: "compass" }]);
    // One player: a West Sahara costs water, and the Root hit brings some back.
    const solo = storyState([round(1, [10000]), round(2, [N_MP_DNF]), round(3, [10000])], { ...story, nStart: 1 }, 1);
    expect(solo?.aLog[1]?.aExtra[0]).toEqual({ type: "ws", nDelta: -1 });
    expect(solo?.aLog[2]?.aExtra.some((x) => x.type === "root")).toBe(true);
    // Running dry ends the journey.
    const aDry = Array.from({ length: 30 }, (_, i) => round(i + 1, [N_MP_DNF]));
    const over = storyState(aDry, { ...story, nStart: 1, level: "hard" }, 1);
    expect(over?.bOver).toBe(true);
    expect(over?.bWon).toBe(false);
    expect(over?.aLog.length).toBeLessThan(30);
  });

  it("quicksand: West Sahara costs one more, a compass forgives it all", () => {
    // Find a seed whose first event is quicksand.
    let nSeed = 0;
    while (journey(nSeed, 10)[1] !== "quicksand") nSeed++;
    const story: MpStory = { bOn: true, nStart: 1, nSeed, level: "medium" };
    const solo = storyState([round(1, [10000]), round(2, [N_MP_DNF])], story, 1);
    expect(solo?.aLog[1]).toEqual({ stage: "quicksand", nDelta: -2, aExtra: [{ type: "ws", nDelta: -2 }] });
    const aTen = (n: number, bDnf: boolean) => round(n, Array.from({ length: 10 }, (_, i) => (bDnf && i === 0 ? N_MP_DNF : 10000)));
    const big = storyState([aTen(1, false), aTen(2, true)], story, 10);
    expect(big?.aLog[1]).toEqual({ stage: "quicksand", nDelta: 0, aExtra: [{ type: "compass" }] });
  });

  it("reaches the sea and the win rates match the levels (1 to 10 players)", () => {
    const random = seededRandom(123);
    const gauss = () => Math.sqrt(-2 * Math.log(random() || 1e-9)) * Math.cos(2 * Math.PI * random());
    const M_RANGE: Record<MpLevel, [number, number]> = { easy: [0.78, 0.96], medium: [0.48, 0.76], hard: [0.16, 0.4], extreme: [0.01, 0.14], secret: [0.07, 0.4] };
    for (const level of [...A_MP_LEVELS, "secret"] as const) {
      for (const nPlayers of [1, 6, 10]) {
        const nGames = 300;
        let nWon = 0;
        for (let g = 0; g < nGames; g++) {
          const aRounds: MpRound[] = [];
          const story: MpStory = { bOn: true, nStart: 1, nSeed: Math.floor(random() * 2 ** 31), level };
          for (let n = 1; n < 40; n++) {
            aRounds.push(round(n, Array.from({ length: nPlayers }, () => (random() < 0.03 ? N_MP_DNF : Math.max(6000, Math.round((10.4 + gauss() * 1.1) * 1000))))));
            const state = storyState(aRounds, story, nPlayers);
            if (state?.bOver || state?.bWon) {
              if (state.bWon) nWon++;
              break;
            }
          }
        }
        const nRate = nWon / nGames;
        expect(nRate, `${level} with ${nPlayers}`).toBeGreaterThanOrEqual(M_RANGE[level][0]);
        expect(nRate, `${level} with ${nPlayers}`).toBeLessThanOrEqual(M_RANGE[level][1]);
      }
    }
  });
});

describe("another event", () => {
  const as = (event: string, r: MpRound): MpRound => ({ ...r, event });

  it("starts Root and PB over, and finds them again after a switch without a round", () => {
    const aRounds = [round(1, [10000]), round(2, [9000]), as("555", round(4, [95200])), as("555", round(5, [94000]))];
    expect(aRounds.map((_, i) => roundInfo(aRounds, i)?.event)).toEqual(["rootPlanted", "pb", "rootPlanted", "pb"]);
    expect(segmentStats(segment(aRounds, "x", 0, "555"))).toEqual({ nRoot: 95, nPb: 94 });
    expect(segment(aRounds, "x")).toEqual([]);
    expect(segment(aRounds.slice(0, 2), "x")).toHaveLength(2);
  });

  it("warms up before the journey goes on, with thresholds of the new event", () => {
    const story: MpStory = { bOn: true, nStart: 1, nSeed: 7, level: "hard" };
    const aRounds = [round(1, [10000])];
    const before = storyState(aRounds, story, 1);
    expect(before).toMatchObject({ nIndex: 1, bWarmUp: false });
    // Switched, nothing solved yet.
    expect(storyState(aRounds, story, 1, "555")).toMatchObject({ nIndex: 1, bWarmUp: true });
    // A DNF gives nothing to measure by: still warming up, and it costs no water.
    const dnf = storyState([...aRounds, as("555", round(3, [N_MP_DNF]))], story, 1, "555");
    expect(dnf).toMatchObject({ nIndex: 1, bWarmUp: true, nWarmUpRound: 3, nWater: before?.nWater });
    const warm = storyState([...aRounds, as("555", round(3, [95000]))], story, 1, "555");
    expect(warm).toMatchObject({ nIndex: 1, bWarmUp: false, nWarmUpRound: 3, nLastRound: 1, nWater: before?.nWater });
    expect(warm?.params).toMatchObject({ nRef: 95, nT: 95, nRoot: 95 });
    // Back in 3x3, where times are known: no second warm-up, and the 5x5 times do not count.
    expect(storyState([...aRounds, as("555", round(3, [95000]))], story, 1)?.params).toMatchObject({ nRef: 10, nT: 10 });
    expect(storyState([...aRounds, as("555", round(3, [95000]))], story, 1)?.bWarmUp).toBe(false);
    // The next round is the stage again.
    expect(storyState([...aRounds, as("555", round(3, [95000])), as("555", round(4, [60000]))], story, 1, "555")?.nIndex).toBe(2);
    // A 3x3 after a start in another event warms up, too.
    expect(storyState([as("555", round(1, [95000]))], story, 1)?.bWarmUp).toBe(true);
    // The start of a story is a warm-up by itself.
    expect(storyState([], story, 1, "777")?.bWarmUp).toBe(false);
  });

  it("widens the margins for long events, never for 3x3", () => {
    const aLong = [round(1, [60000, 61000, 62000])];
    expect(stageParams(aLong, 3, 183, M_LEVELS.easy, "minx")).toMatchObject({ nB: 55, nS: 19, nEcho: 18, nClean: 73, nA: 63.4 });
    expect(stageParams(aLong, 3, 183, M_LEVELS.easy)).toMatchObject({ nB: 60, nS: 3, nEcho: 3, nClean: 63, nA: 61.4 });
    expect(stageParams([round(1, [4000, 4000, 4000])], 3, 12, M_LEVELS.easy, "222")).toMatchObject({ nB: 3, nS: 3, nEcho: 3, nClean: 6 });
  });

  it("keeps the levels' order of difficulty in short and long events", () => {
    const random = seededRandom(77);
    const gauss = () => Math.sqrt(-2 * Math.log(random() || 1e-9)) * Math.cos(2 * Math.PI * random());
    // Medium stays playable and extreme hard, for times of 4 s, 1 min and 4 min.
    for (const [event, nMean] of [["222", 4000], ["minx", 62000], ["777", 240000]] as const) {
      const rate = (level: MpLevel) => {
        let nWon = 0;
        for (let g = 0; g < 300; g++) {
          const aRounds: MpRound[] = [];
          const story: MpStory = { bOn: true, nStart: 1, nSeed: Math.floor(random() * 2 ** 31), level };
          for (let n = 1; n < 40; n++) {
            aRounds.push(as(event, round(n, Array.from({ length: 3 }, () => (random() < 0.03 ? N_MP_DNF : Math.round(nMean * Math.max(0.6, 1 + gauss() * 0.106)))))));
            const state = storyState(aRounds, story, 3, event);
            if (state?.bWon) nWon++;
            if (state?.bWon || state?.bOver) break;
          }
        }
        return nWon / 300;
      };
      const aRates = A_MP_LEVELS.map(rate);
      const sRates = `${event}: ${aRates.join(" ")}`;
      expect(aRates[0], sRates).toBeGreaterThanOrEqual(0.7);
      expect(aRates[1], sRates).toBeGreaterThanOrEqual(0.42);
      expect(aRates[2], sRates).toBeGreaterThanOrEqual(0.12);
      expect(aRates[2], sRates).toBeLessThanOrEqual(0.45);
      expect(aRates[3], sRates).toBeLessThanOrEqual(0.16);
    }
  });
});

describe("texts", () => {
  it("has every text in both languages", () => {
    expect(Object.keys(M_MP_TEXTS.en).sort()).toEqual(Object.keys(M_MP_TEXTS.de).sort());
    for (const lang of ["de", "en"] as const) {
      const t = M_MP_TEXTS[lang];
      for (const value of Object.values(t)) if (typeof value === "function") expect((value as (a: number, b: number) => string)(1, 2)).toMatch(/\S/);
      expect(t.rules).toHaveLength(7);
    }
    expect(langIndex("de")).toBe(0);
    expect(langIndex("en")).toBe(1);
  });
});

describe("protocol", () => {
  const auth = { pid: "abcdefghijklmnop", token: "a".repeat(40) };
  it("validates requests", () => {
    expect(mpRequestSchema.safeParse({ action: "create", ...auth, name: "  Tobi\u0007  P " }).data).toMatchObject({ name: "Tobi P" });
    expect(mpRequestSchema.safeParse({ action: "create", ...auth, name: "   " }).success).toBe(false);
    expect(mpRequestSchema.safeParse({ action: "join", ...auth, code: "ABIO", name: "x" }).success).toBe(false);
    expect(mpRequestSchema.safeParse({ action: "poll", ...auth, code: "ABCD" }).data).toMatchObject({ nSinceRound: 0, nVersion: 0 });
    expect(mpRequestSchema.safeParse({ action: "submit", ...auth, code: "ABCD", nRound: 1, ms: -1 }).success).toBe(true);
    expect(mpRequestSchema.safeParse({ action: "submit", ...auth, code: "ABCD", nRound: 1, ms: 0 }).success).toBe(false);
    expect(mpRequestSchema.safeParse({ action: "story", ...auth, code: "ABCD", bOn: true, level: "nightmare" }).success).toBe(false);
    expect(nameSchema.safeParse("x".repeat(21)).success).toBe(false);
    expect(mpResponseSchema.safeParse({ bUnchanged: true, nVersion: 3 }).success).toBe(true);
  });
});

describe("secret journey", () => {
  const aSecretKeys = Object.keys(M_SECRET_EVENTS) as SecretKey[];

  it("keeps the songs' order, the fixed stages and a rest", () => {
    expect(isUnlockLevel("hard") && isUnlockLevel("extreme")).toBe(true);
    expect(isUnlockLevel("medium") || isUnlockLevel("secret")).toBe(false);
    for (let nSeed = 0; nSeed < 200; nSeed++) {
      const a = journey(nSeed, M_LEVELS.secret.nPicks, "secret");
      expect(a).toHaveLength(M_LEVELS.secret.nPicks + 2);
      expect(a[0]).toBe("secretStart");
      expect(a[a.length - 1]).toBe("secretEnd");
      const aMiddle = a.slice(1, -1) as SecretKey[];
      expect(aMiddle).toEqual([...aMiddle].sort((x, y) => aSecretKeys.indexOf(x) - aSecretKeys.indexOf(y)));
      for (const k of ["aarau", "lucas", "oensinge", "gletsch", "rhy", "mellau"] as const) expect(aMiddle).toContain(k);
      expect(aMiddle.some((k) => k === "schaffhuse" || k === "stadl")).toBe(true);
    }
    // Only the fixed stages fit: a rest is added anyway.
    expect(journey(5, 6, "secret").filter((k) => k === "schaffhuse" || k === "stadl")).toHaveLength(1);
    // Act 1 is "Walliselle", act 2 the way home.
    expect(stageDef("aarau").nAct).toBe(1);
    expect(stageDef("secretEnd").nAct).toBe(2);
  });

  it("every stage has a scene and texts in both languages", () => {
    for (const key of [...aSecretKeys, ...(Object.keys(M_EVENTS) as EventKey[]), "start", "end", "secretStart", "secretEnd"] as const) {
      const def = stageDef(key);
      expect(sceneSvg(def.sArt), key).toMatch(/^<svg[\s\S]*<\/svg>$/);
      expect(def.title[0] && def.title[1] && def.text[0] && def.text[1], key).toBeTruthy();
    }
    expect(sceneSvg("nowhere")).toMatch(/^<svg/);
  });

  it("challenges and outcomes of the stages", () => {
    const c = stageParams([round(1, [9000, 10000, 11000, 12000])], 4, 40, M_LEVELS.secret);
    const cNoRoot = { ...c, nRoot: null, nAllowed: 0 };
    for (const k of aSecretKeys) {
      for (const params of [c, cNoRoot]) expect(M_SECRET_EVENTS[k].challenge(params)[1].length, k).toBeGreaterThan(0);
    }
    const run = (k: SecretKey, aMs: number[], params = c) => M_SECRET_EVENTS[k].run(round(5, aMs), params, false);
    const fast = [8000, 8000, 9000, 9000];
    const slow = [14000, 15000, 16000, 17000];
    const dnf = [N_MP_DNF, 9000, 9000, 9000];
    expect([run("aarau", fast), run("aarau", slow)]).toEqual([0, -c.nHaz]);
    expect([run("olte", [10000, 10000, 10000, 10000]), run("olte", slow), run("olte", fast, cNoRoot)]).toEqual([1, 0, 0]);
    expect([run("lucas", fast), run("lucas", slow), run("lucas", [N_MP_DNF, N_MP_DNF])]).toEqual([2, 0, 0]);
    expect([run("hunzenschwil", [9400, 9410, 9420, 9000]), run("hunzenschwil", fast)]).toEqual([2, 0]);
    expect([run("oensinge", fast), run("oensinge", [9500, 9000])]).toEqual([1, -1]);
    expect([run("koellike", fast), run("blaase", dnf)]).toEqual([1, -1]);
    expect([run("zofinge", [10000, 11000]), run("zofinge", [8000, 20000]), run("zofinge", dnf)]).toEqual([1, 0, 0]);
    expect([run("muhe", fast), run("muhe", slow), run("muhe", dnf)]).toEqual([0, -c.nPen, -c.nPen]);
    expect([run("duerrenroth", fast), run("duerrenroth", slow)]).toEqual([1, 0]);
    expect([run("gletsch", [10000, 10000, 10000, 10000]), run("gletsch", slow), run("gletsch", fast, cNoRoot)]).toEqual([1, -1, 0]);
    expect([run("luzaern", slow), run("rhy", fast), run("mellau", slow)]).toEqual([-c.nHaz, 0, -c.nHaz]);
    expect([run("schaffhuse", slow), run("stadl", dnf)]).toEqual([c.nRest, c.nRest]);
    const cOne = { ...c, nAllowed: 1 };
    expect([run("moudi", [9500, 9000], cOne), run("moudi", [9500, 9550], cOne), run("egg", [9500], cNoRoot)]).toEqual([0, -c.nPen, -c.nPen]);
    expect([run("rolex", [11600, 9000]), run("rolex", fast)]).toEqual([2, 0]);
    expect([run("clio", fast), run("clio", slow)]).toEqual([1, 0]);
  });

  it("a story on the secret level ends in Schoppernau", () => {
    // A solo player getting faster every round wins some journeys (the Root stages can still cost water).
    const aWon = Array.from({ length: 30 }, (_, nSeed) => {
      const story: MpStory = { bOn: true, nStart: 1, nSeed, level: "secret" };
      const aRounds: MpRound[] = [];
      let state = storyState(aRounds, story, 1);
      for (let n = 1; state && !state.bWon && !state.bOver; n++) {
        aRounds.push(round(n, [10000 - n * 150]));
        state = storyState(aRounds, story, 1);
      }
      return state;
    }).filter((state) => state?.bWon);
    expect(aWon.length).toBeGreaterThan(0);
    expect(aWon[0]?.stage).toBe("secretEnd");
  });
});

describe("second secret journey: Ds Tanzu isch verbottu", () => {
  const wallis: MpStory = { bOn: true, nStart: 1, nSeed: 7, level: "secret", secret: "wallis" };
  /** Solo rounds with these times (ms), numbered from 1. */
  const solo = (...aMs: number[]) => aMs.map((nMs, i) => round(i + 1, [nMs]));

  it("has thirteen stages in a fixed order, with scenes, texts and acts; older rooms keep the first story", () => {
    const a = journey(1, M_LEVELS.secret.nPicks, "secret", "wallis");
    expect(a).toEqual([...A_WALLIS_KEYS, "wallisEnd"]);
    expect(A_WALLIS_KEYS).toHaveLength(13);
    for (const key of [...A_WALLIS_KEYS, "wallisEnd"] as const) {
      const def = stageDef(key);
      expect(sceneSvg(def.sArt), key).toMatch(/^<svg[\s\S]*<\/svg>$/);
      expect(sceneSvg(def.sArt), key).not.toBe(sceneSvg("nowhere"));
      expect(def.title[0] && def.title[1] && def.text[0] && def.text[1] && def.act?.[0], key).toBeTruthy();
    }
    for (const k of ["wallis-start", "wallis-over", "wallis-ticket"]) expect(sceneSvg(k)).not.toBe(sceneSvg("nowhere"));
    // The same picture on every render (a new one would restart its animations).
    expect(sceneSvg("wallis-end")).toBe(sceneSvg("wallis-end"));
    expect(WALLIS_TEXTS.spiritTitle).toEqual(["Spirit on our side!", "Spirit on our side!"]);
    const old = storyState([], { ...wallis, secret: undefined }, 1);
    expect([old?.secret, old?.stage, old?.aStars]).toEqual(["walliselle", "secretStart", null]);
  });

  it("challenges and outcomes of the stages", () => {
    const c = stageParams([round(1, [9000, 10000, 11000, 12000])], 4, 40, M_LEVELS.secret);
    const cSolo = { ...c, nPlayers: 1, nRoot: null, nAllowed: 1 };
    for (const k of A_WALLIS_KEYS) for (const params of [c, cSolo]) for (const n of [0, 1] as const) expect(M_WALLIS_EVENTS[k].challenge(params)[n].length, k).toBeGreaterThan(0);
    const run = (k: WallisKey, aMs: number[], params = c) => [M_WALLIS_EVENTS[k].run(round(5, aMs), params, false), M_WALLIS_EVENTS[k].star?.(round(5, aMs), params)];
    const fast = [8000, 8000, 9000, 9000];
    const slow = [14000, 15000, 16000, 17000];
    const dnf = [N_MP_DNF, 9000, 9000, 9000];
    expect([run("sunna", fast), run("sunna", slow), run("sunna", dnf)]).toEqual([[1, true], [0, false], [0, false]]);
    for (const k of ["rottu", "aletsch"] as const) expect([run(k, fast), run(k, slow)]).toEqual([[0, true], [-c.nHaz, false]]);
    expect([run("raebbaerg", [9400, 9410, 9420, 9000]), run("raebbaerg", fast)]).toEqual([[2, true], [0, false]]);
    expect([run("horu", fast), run("horu", slow)]).toEqual([[1, true], [0, false]]);
    // The delegate: nobody over the usual time + 2 seconds, no DNF.
    expect([run("pierroz", fast), run("pierroz", [8000, 8000, 8000, 14000]), run("pierroz", dnf)]).toEqual([[1, true], [-c.nPen, false], [-c.nPen, false]]);
    expect([run("safran", [10000, 10000, 10000, 10000]), run("safran", slow), run("safran", fast, cSolo), run("safran", dnf, cSolo)]).toEqual([[1, true], [0, false], [0, true], [0, false]]);
    expect([run("ringchue", fast), run("ringchue", slow)]).toEqual([[0, true], [-c.nPen, false]]);
    expect(run("schwarznasu", dnf)).toEqual([c.nRest, true]);
    expect([run("derfji", fast), run("derfji", [9500, 9510, 9000, 9000], { ...c, nAllowed: 1 })]).toEqual([[0, true], [-c.nPen, false]]);
    expect([run("hitta", fast), run("hitta", dnf)]).toEqual([[1, true], [-1, false]]);
    expect([run("giiger", fast), run("giiger", slow)]).toEqual([[0, true], [-c.nPen, false]]);
    expect([run("iisch", fast), run("iisch", slow)]).toEqual([[0, true], [-c.nHaz - 1, false]]);
  });

  it("the spirit helps once: the same stage again with 1 water", () => {
    // 13 s: no star at the first stage, then the Rhone takes the last water.
    const aRounds = solo(13000, 14000);
    const ask = storyState(aRounds, wallis, 1);
    expect(ask).toMatchObject({ bAsk: true, bOver: false, nWater: 0, nIndex: 1, stage: "rottu", nLastRound: 2 });
    expect(ask?.aStars?.slice(0, 3)).toEqual([false, null, null]);
    const up: MpStory = { ...wallis, spirit: { nRound: 2, bUp: true } };
    const back = storyState(aRounds, up, 1);
    expect(back).toMatchObject({ bAsk: false, bOver: false, nWater: 1, stage: "rottu" });
    expect(back?.aLog[1]?.aExtra).toEqual([{ type: "spirit" }]);
    // The second try is made; its star counts.
    const on = storyState([...aRounds, round(3, [9000])], up, 1);
    expect(on).toMatchObject({ stage: "raebbaerg", nWater: 1, nLastRound: 3 });
    expect(on?.aStars?.slice(0, 3)).toEqual([false, true, null]);
    // Out of water again: over, no second question.
    expect(storyState([...aRounds, round(3, [15000])], up, 1)).toMatchObject({ bAsk: false, bOver: true, stage: "rottu" });
    expect(storyState(aRounds, { ...wallis, spirit: { nRound: 2, bUp: false } }, 1)).toMatchObject({ bAsk: false, bOver: true });
    // Rounds solved before the answer do not count.
    const late = storyState([...aRounds, round(3, [15000]), round(4, [9000])], { ...wallis, spirit: { nRound: 3, bUp: true } }, 1);
    expect(late).toMatchObject({ stage: "raebbaerg", nWater: 1 });
    // The other stories have no spirit.
    expect(storyState(solo(13000, 14000, 30000, N_MP_DNF, N_MP_DNF), { ...wallis, level: "extreme", secret: undefined }, 1)?.bAsk).toBe(false);
  });

  it("the win rate stays in range with the spirit's help (1 to 10 players)", () => {
    const random = seededRandom(99);
    const gauss = () => Math.sqrt(-2 * Math.log(random() || 1e-9)) * Math.cos(2 * Math.PI * random());
    for (const nPlayers of [1, 2, 6, 10]) {
      let nWon = 0;
      const nGames = 300;
      for (let g = 0; g < nGames; g++) {
        const nStart = 6;
        let story: MpStory = { ...wallis, nStart };
        const aRounds: MpRound[] = [];
        for (let n = 1; n < 40; n++) {
          aRounds.push(round(n, Array.from({ length: nPlayers }, () => (random() < 0.03 ? N_MP_DNF : Math.max(6000, Math.round((10.4 + gauss() * 1.1) * 1000))))));
          const state = storyState(aRounds, story, nPlayers);
          if (state?.bAsk) story = { ...story, spirit: { nRound: n, bUp: true } };
          if (state?.bWon) nWon++;
          if (state?.bWon || state?.bOver) break;
        }
      }
      expect(nWon / nGames, `${nPlayers} players`).toBeGreaterThanOrEqual(0.07);
      expect(nWon / nGames, `${nPlayers} players`).toBeLessThanOrEqual(0.42);
    }
  });

  it("wins with the thirteenth star and ends the journey", () => {
    const aRounds = Array.from({ length: 13 }, (_, i) => round(i + 1, [Math.max(3000, 11400 - i * 700)]));
    const won = storyState(aRounds, { ...wallis, spirit: undefined }, 1);
    expect(won).toMatchObject({ bWon: true, stage: "wallisEnd", nLastRound: 13 });
    expect(won?.aStars).toHaveLength(13);
    expect(won?.aStars?.at(-1)).toBe(true);
  });
});
