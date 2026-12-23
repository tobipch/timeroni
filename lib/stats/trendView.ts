/*
 * The big time trend (Stats > tap on TIME TREND, user choice "E", 2026-12-23): periods, the summary and
 * list of a period, average lines, axes and the zoom between two periods. Pure; values are integer ms
 * oldest first (DNF = Infinity), indices are positions in the whole session.
 */
import { DNF } from "./average";
import type { TrendWindow } from "./charts";
import { dayKey, dayStartMs, shiftKey, weekdayOf } from "./daily";
import { rollingAverage, rollingMean } from "./rolling";
import { A_MONTHS } from "./timeGroups";

/** A part of the session, both ends included. */
export interface TrendRange {
  nFrom: number;
  nTo: number;
}

export interface TrendPeriod extends TrendRange {
  sLabel: string;
}

const A_DAY_PERIODS = [
  { sLabel: "30 days", nDays: 30 },
  { sLabel: "3 months", nDays: 90 },
  { sLabel: "1 year", nDays: 365 },
] as const;
const N_LAST_SOLVES = 100;

const keyParts = (sKey: string) => sKey.split("-").map(Number) as [number, number, number];

function countFinished(aValues: readonly number[], range: TrendRange): number {
  let n = 0;
  for (let i = range.nFrom; i <= range.nTo; i++) if (aValues[i] !== DNF) n++;
  return n;
}

/**
 * The periods to choose from: only those shorter than the session and with at least two finished solves,
 * "All" last. aTimes undefined (comp sim rounds) = "All" only; bLastSolves adds "100 solves".
 */
export function trendPeriods(
  aValues: readonly number[],
  aTimes: readonly number[] | undefined,
  nNowMs: number,
  nDayStartHour: number,
  bLastSolves: boolean,
): TrendPeriod[] {
  const nTo = aValues.length - 1;
  const aPeriods: TrendPeriod[] = [];
  if (aTimes) {
    if (bLastSolves && nTo >= N_LAST_SOLVES) aPeriods.push({ sLabel: `${N_LAST_SOLVES} solves`, nFrom: nTo + 1 - N_LAST_SOLVES, nTo });
    const sToday = dayKey(nNowMs, nDayStartHour);
    for (const { sLabel, nDays } of A_DAY_PERIODS) {
      const [nYear, nMonth, nDay] = keyParts(shiftKey(sToday, 1 - nDays));
      const nStartMs = new Date(nYear, nMonth - 1, nDay, nDayStartHour).getTime();
      const nFrom = aTimes.findIndex((nMs) => nMs >= nStartMs);
      if (nFrom > 0) aPeriods.push({ sLabel, nFrom, nTo });
    }
  }
  return [...aPeriods.filter((p) => countFinished(aValues, p) >= 2), { sLabel: "All", nFrom: 0, nTo }];
}

export interface TrendSummary {
  nCount: number;
  nFinished: number;
  /** Mean of the finished results, null when there is none. */
  nMean: number | null;
  /** Index of the best finished result (on ties the later one), -1 when there is none. */
  nBestIndex: number;
}

export function trendSummary(aValues: readonly number[], range: TrendRange): TrendSummary {
  let nFinished = 0;
  let nSum = 0;
  let nBestIndex = -1;
  for (let i = range.nFrom; i <= range.nTo; i++) {
    const n = aValues[i] as number;
    if (n === DNF) continue;
    nFinished++;
    nSum += n;
    if (nBestIndex < 0 || n <= (aValues[nBestIndex] as number)) nBestIndex = i;
  }
  return { nCount: range.nTo - range.nFrom + 1, nFinished, nMean: nFinished > 0 ? nSum / nFinished : null, nBestIndex };
}

const monthName = (nMonth: number) => A_MONTHS[nMonth - 1] as string;
function shortDay(sKey: string): string {
  const [, nMonth, nDay] = keyParts(sKey);
  return `${nDay} ${monthName(nMonth)}`;
}
const longDay = (sKey: string) => `${shortDay(sKey)} ${keyParts(sKey)[0]}`;
const thousands = (n: number) => n.toLocaleString("en-US");
/** "Solves 31 - 40" (positions in the whole session, from 1). */
const numbered = (range: TrendRange, sNoun: string) =>
  range.nFrom === range.nTo ? `${sNoun} ${thousands(range.nFrom + 1)}` : `${sNoun}s ${thousands(range.nFrom + 1)} - ${thousands(range.nTo + 1)}`;

/** "Solve", "Attempt" (BLD) or "Round" (comp sim). */
export type TrendNoun = "Solve" | "Attempt" | "Round";

interface DayContext {
  aTimes?: readonly number[];
  nDayStartHour: number;
  nNowMs: number;
  sNoun: TrendNoun;
}

/** What the head says about a period: "14 Jan 2024 - today", "Today", "Solves 31 - 40", "Rounds 1 - 12". */
export function rangeTitle(range: TrendRange, context: DayContext): string {
  const { aTimes, nDayStartHour, nNowMs, sNoun } = context;
  if (!aTimes) return numbered(range, sNoun);
  const keyAt = (i: number) => dayKey(aTimes[i] as number, nDayStartHour);
  const sFrom = keyAt(range.nFrom);
  const sTo = keyAt(range.nTo);
  const sToday = dayKey(nNowMs, nDayStartHour);
  if (sFrom === sTo) {
    const bWholeDay = (range.nFrom === 0 || keyAt(range.nFrom - 1) !== sFrom) && (range.nTo === aTimes.length - 1 || keyAt(range.nTo + 1) !== sTo);
    if (!bWholeDay) return numbered(range, sNoun);
    return sFrom === sToday ? "Today" : longDay(sFrom);
  }
  if (sTo === sToday) return `${longDay(sFrom)} - today`;
  return `${keyParts(sFrom)[0] === keyParts(sTo)[0] ? shortDay(sFrom) : longDay(sFrom)} - ${longDay(sTo)}`;
}

export interface TrendBucket extends TrendRange, TrendSummary {
  sLabel: string;
}

const N_DAY_MS = 86_400_000;
/** Longest span (days) listed by day / by week; longer ones go by month. */
const N_MAX_BY_DAY = 45;
const N_MAX_BY_WEEK = 130;

function blockSize(nCount: number): number {
  if (nCount <= 20) return 5;
  if (nCount <= 500) return 10;
  return nCount <= 2500 ? 50 : 100;
}

/**
 * The list under the chart, newest first: months, weeks (Monday to Sunday) or days depending on how long
 * the period is, blocks of solves within one day and for comp sim rounds.
 */
export function trendBuckets(aValues: readonly number[], range: TrendRange, context: DayContext): TrendBucket[] {
  const { aTimes, nDayStartHour, nNowMs, sNoun } = context;
  const aRanges: (TrendRange & { sLabel: string })[] = [];
  const sFirst = aTimes ? dayKey(aTimes[range.nFrom] as number, nDayStartHour) : "";
  const sLast = aTimes ? dayKey(aTimes[range.nTo] as number, nDayStartHour) : "";
  if (!aTimes || sFirst === sLast) {
    const nSize = blockSize(range.nTo - range.nFrom + 1);
    for (let nFrom = range.nFrom; nFrom <= range.nTo; nFrom += nSize) {
      const block = { nFrom, nTo: Math.min(range.nTo, nFrom + nSize - 1) };
      aRanges.push({ ...block, sLabel: numbered(block, sNoun) });
    }
  } else {
    const nSpan = Math.round((dayStartMs(aTimes[range.nTo] as number, nDayStartHour) - dayStartMs(aTimes[range.nFrom] as number, nDayStartHour)) / N_DAY_MS);
    const sUnit = nSpan <= N_MAX_BY_DAY ? "day" : nSpan <= N_MAX_BY_WEEK ? "week" : "month";
    const sToday = dayKey(nNowMs, nDayStartHour);
    // The first day of the unit names it, so equal keys belong together.
    const unitKey = (sKey: string) => (sUnit === "day" ? sKey : sUnit === "week" ? shiftKey(sKey, -weekdayOf(sKey)) : `${sKey.slice(0, 8)}01`);
    const label = (sKey: string) => {
      const [nYear, nMonth, nDay] = keyParts(sKey);
      if (sUnit === "month") return `${monthName(nMonth)} ${nYear}`;
      if (sUnit === "week") {
        const sEnd = shiftKey(sKey, 6);
        return `${keyParts(sEnd)[1] === nMonth ? nDay : shortDay(sKey)} - ${shortDay(sEnd)}`;
      }
      if (sKey === sToday) return "Today";
      return nYear === keyParts(sToday)[0] ? shortDay(sKey) : longDay(sKey);
    };
    let sOpen = "";
    for (let i = range.nFrom; i <= range.nTo; i++) {
      const sKey = unitKey(dayKey(aTimes[i] as number, nDayStartHour));
      const last = aRanges[aRanges.length - 1];
      if (last && sKey === sOpen) last.nTo = i;
      else {
        sOpen = sKey;
        aRanges.push({ nFrom: i, nTo: i, sLabel: label(sKey) });
      }
    }
  }
  return aRanges.reverse().map((r) => ({ ...r, ...trendSummary(aValues, r) }));
}

/** An average line: its value at every solve of the session (null = too few solves yet, DNF possible). */
export interface TrendSeries {
  sLabel: string;
  nSize: number;
  aValues: (number | null)[];
}

const isDrawable = (n: number | null | undefined): n is number => n !== null && n !== undefined && n !== DNF;

/** The session's averages that have at least two values to draw, largest window first. */
export function trendSeries(aValues: readonly number[], aWindows: readonly TrendWindow[]): TrendSeries[] {
  return aWindows
    .map((w) => ({ sLabel: w.sLabel, nSize: w.nSize, aValues: (w.bMean ? rollingMean : rollingAverage)(aValues, w.nSize) }))
    .filter((s) => s.aValues.filter(isDrawable).length > 1)
    .sort((a, b) => b.nSize - a.nSize);
}

const N_LINES = 3;
/** A window is drawn by itself while the period has at most this many times its size (the card: 100). */
const N_LINE_SPAN = 40;

/**
 * Which averages a period of nCount solves draws by itself (up to three, the largest always) and which
 * are offered in the legend: those plus the next smaller one, and every one the user switched on.
 */
export function legendSeries(
  aSeries: readonly TrendSeries[],
  nCount: number,
  M_choice: Readonly<Record<string, boolean>>,
): { sLabel: string; bOn: boolean }[] {
  const nAuto = Math.min(N_LINES, aSeries.filter((s, i) => i === 0 || nCount <= s.nSize * N_LINE_SPAN).length);
  return aSeries
    .map((s, i) => ({ sLabel: s.sLabel, bOn: M_choice[s.sLabel] ?? i < nAuto, bOffered: i <= nAuto || M_choice[s.sLabel] === true }))
    .filter((s) => s.bOffered)
    .map(({ sLabel, bOn }) => ({ sLabel, bOn }));
}

/** Lowest value of a series within the range (windows that end there); null when there is none. */
export function bestInRange(aValues: readonly (number | null)[], range: TrendRange): number | null {
  let nBest: number | null = null;
  for (let i = range.nFrom; i <= range.nTo; i++) {
    const n = aValues[i];
    if (isDrawable(n) && (nBest === null || n < nBest)) nBest = n;
  }
  return nBest;
}

/** Best result so far at every solve (DNF before the first finished one). */
export function bestSoFar(aValues: readonly number[]): number[] {
  let nBest = DNF;
  return aValues.map((n) => (nBest = Math.min(nBest, n)));
}

/** What the chart shows: solves nA .. nB (fractional while zooming) and values nLow .. nHigh. */
export interface TrendFrame {
  nA: number;
  nB: number;
  nLow: number;
  nHigh: number;
}

/**
 * The frame of a period: from the best result (with the best-single line: also the best so far) to the
 * 98.5th percentile, so a few very slow solves do not flatten the rest; the main line always fits.
 */
export function trendFrame(aValues: readonly number[], range: TrendRange, main: TrendSeries | undefined, aBest: readonly number[] | null): TrendFrame {
  const aSorted = aValues.slice(range.nFrom, range.nTo + 1).filter((n) => n !== DNF).sort((a, b) => a - b);
  const nLowest = Math.min(aSorted[0] ?? 0, aBest?.[range.nTo] ?? DNF);
  let nHighest = aSorted[Math.min(aSorted.length - 1, Math.floor(aSorted.length * 0.985))] ?? 1000;
  if (main) for (let i = range.nFrom; i <= range.nTo; i++) if (isDrawable(main.aValues[i])) nHighest = Math.max(nHighest, main.aValues[i] as number);
  const nPad = (nHighest - nLowest) * 0.05 || 500;
  return { nA: range.nFrom, nB: range.nTo, nLow: nLowest - nPad, nHigh: nHighest + nPad };
}

/** The frame between two periods (nK 0..1): the width changes by a constant factor, so the zoom looks even. */
export function mixFrames(from: TrendFrame, to: TrendFrame, nK: number): TrendFrame {
  const nWidthFrom = from.nB - from.nA;
  const nWidthTo = to.nB - to.nA;
  const nWidth = Math.exp(Math.log(nWidthFrom) * (1 - nK) + Math.log(nWidthTo) * nK);
  const nU = Math.abs(nWidthFrom - nWidthTo) < 1e-6 ? 1 - nK : (nWidth - nWidthTo) / (nWidthFrom - nWidthTo);
  const mix = (a: number, b: number) => b + (a - b) * nU;
  return { nA: mix(from.nA, to.nA), nB: mix(from.nB, to.nB), nLow: mix(from.nLow, to.nLow), nHigh: mix(from.nHigh, to.nHigh) };
}

const A_STEPS = [100, 200, 500, 1000, 2000, 5000, 10_000, 20_000, 30_000, 60_000, 120_000, 300_000, 600_000, 1_800_000, 3_600_000];

/** Round values inside the frame, at most nMax of them; nStep tells how precise their labels must be. */
export function axisTicks(nLow: number, nHigh: number, nMax: number, bMoves: boolean): { nStep: number; aTicks: number[] } {
  const nStep = A_STEPS.find((n) => (!bMoves || n >= 1000) && (nHigh - nLow) / n <= nMax) ?? (A_STEPS[A_STEPS.length - 1] as number);
  const aTicks: number[] = [];
  for (let n = Math.max(0, Math.ceil(nLow / nStep)) * nStep; n <= nHigh; n += nStep) aTicks.push(n);
  return { nStep, aTicks };
}

export interface TrendMark {
  nIndex: number;
  sLabel: string;
}

/** First solve of every year, month and day, for the labels under the chart. */
export interface TrendMarks {
  aYears: TrendMark[];
  aMonths: TrendMark[];
  aDays: TrendMark[];
}

export function trendMarks(aTimes: readonly number[], nDayStartHour: number): TrendMarks {
  const marks: TrendMarks = { aYears: [], aMonths: [], aDays: [] };
  let sPrevious = "";
  aTimes.forEach((nMs, nIndex) => {
    const sKey = dayKey(nMs, nDayStartHour);
    if (sKey === sPrevious) return;
    const [nYear, nMonth] = keyParts(sKey);
    const bYear = sKey.slice(0, 4) !== sPrevious.slice(0, 4);
    if (bYear) marks.aYears.push({ nIndex, sLabel: String(nYear) });
    // January carries the year, so a period over New Year stays readable.
    if (sKey.slice(0, 7) !== sPrevious.slice(0, 7)) marks.aMonths.push({ nIndex, sLabel: bYear && nIndex > 0 ? String(nYear) : monthName(nMonth) });
    marks.aDays.push({ nIndex, sLabel: shortDay(sKey) });
    sPrevious = sKey;
  });
  return marks;
}

/** Labels under the chart for solves nFrom .. nTo; marks undefined (comp sim) or one day = numbers. */
export function axisMarks(marks: TrendMarks | undefined, aTimes: readonly number[] | undefined, range: TrendRange): TrendMark[] {
  const inside = (a: readonly TrendMark[]) => a.filter((m) => m.nIndex > range.nFrom && m.nIndex <= range.nTo);
  if (marks && aTimes) {
    const nSpan = ((aTimes[range.nTo] as number) - (aTimes[range.nFrom] as number)) / N_DAY_MS;
    // The unit running at the left edge is named there; a unit starting soon after replaces it (see fitMarks).
    const withEdge = (a: readonly TrendMark[]) => {
      const running = a.filter((m) => m.nIndex <= range.nFrom).at(-1);
      return running ? [{ ...running, nIndex: range.nFrom }, ...inside(a)] : inside(a);
    };
    const aDays = withEdge(marks.aDays);
    if (aDays.length > 1) return nSpan > 700 ? withEdge(marks.aYears) : nSpan > 70 ? withEdge(marks.aMonths) : aDays;
  }
  const nCount = range.nTo - range.nFrom + 1;
  let nStep = 1;
  while (nCount / nStep > 6) nStep *= String(nStep).startsWith("2") ? 2.5 : 2;
  const nRound = Math.ceil((range.nFrom + 2) / nStep) * nStep;
  // The first solve keeps its number unless a round one follows at once.
  const aNumbers: TrendMark[] = nRound - range.nFrom - 1 > nStep / 2 || nStep === 1 ? [{ nIndex: range.nFrom, sLabel: thousands(range.nFrom + 1) }] : [];
  for (let n = nRound; n <= range.nTo + 1; n += nStep) aNumbers.push({ nIndex: n - 1, sLabel: thousands(n) });
  return aNumbers;
}

/** Width of one character of the 11 px axis labels (mono). */
const N_CHAR_PX = 6.7;

/**
 * Places labels centred under their solve, kept inside nLeft .. nRight (nX in: the solve, out: the left end
 * of the text), and drops those that would touch their neighbour: a crowded first one gives way.
 */
export function fitMarks(aMarks: readonly { nX: number; sLabel: string }[], nLeft: number, nRight: number): { nX: number; sLabel: string }[] {
  const aOut: { nX: number; sLabel: string }[] = [];
  for (const { nX, sLabel } of aMarks) {
    const nWidth = sLabel.length * N_CHAR_PX;
    const nStart = Math.max(nLeft, Math.min(nRight - nWidth, nX - nWidth / 2));
    const last = aOut[aOut.length - 1];
    if (last && nStart < last.nX + last.sLabel.length * N_CHAR_PX + 10) {
      if (aOut.length > 1) continue;
      aOut.pop();
    }
    aOut.push({ nX: nStart, sLabel });
  }
  return aOut;
}
