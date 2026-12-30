"use client";
import { useEffect, useState, useSyncExternalStore } from "react";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { fitFontSize } from "@/components/fitText";
import { PuzzleIcon } from "@/components/PuzzleIcon";
import { MedalsCard } from "@/components/medals/MedalsCard";
import { OfficialPrCard } from "@/components/official/OfficialPrCard";
import { RecapCard } from "@/components/recap/RecapCard";
import { AccountCard } from "@/components/settings/AccountCard";
import { WcaAvatar } from "@/components/settings/WcaAvatar";
import { getDataStore, useData } from "@/lib/data/client";
import type { Session, Solve } from "@/lib/db/schema";
import { getServerSettings, getSettings, subscribeSettings } from "@/lib/settings/settings";
import { dayKey } from "@/lib/stats/daily";
import { accountOverview, formatLongTime, type AccountOverview } from "@/lib/stats/overview";
import { getAccount, getServerAccount, subscribeAccount } from "@/lib/sync/client";
import { CubingClock } from "./CubingClock";
import { EventBests } from "./EventBests";
import { FlameCard } from "./FlameCard";
import { OddFactsCard } from "./OddFactsCard";
import { formatCount, monthText } from "./parts";
import { PracticeDays } from "./PracticeDays";

interface Loaded {
  overview: AccountOverview;
  /** What the overview was made of. */
  aSolves: Solve[];
  aSessions: readonly Session[];
  nDayStartHour: number;
  nNow: number;
}

/** The last overview: opening the page again without a new solve or change shows it at once. */
let last: { solves: readonly Solve[]; loaded: Loaded } | null = null;
const N_LAST_AGE_MS = 10 * 60_000;
const N_MEDALS_DELAY_MS = 100;

/** The kept overview, if it was made of exactly this data a moment ago (every change makes a new list of solves). */
function keptOverview(solves: readonly Solve[], sessions: readonly Session[], nDayStartHour: number): Loaded | null {
  if (last?.solves !== solves || last.loaded.aSessions !== sessions || last.loaded.nDayStartHour !== nDayStartHour) return null;
  const nNow = Date.now();
  return nNow - last.loaded.nNow < N_LAST_AGE_MS && dayKey(nNow, nDayStartHour) === last.loaded.overview.sToday ? last.loaded : null;
}

/** Computed on the device from every stored solve; again when solves or sessions change (sync, another tab). */
function useOverview(): { loaded: Loaded | null; bFailed: boolean } {
  const { status, bSolvesComplete, solves, sessions } = useData();
  const { nDayStartHour } = useSyncExternalStore(subscribeSettings, getSettings, getServerSettings);
  const [loaded, setLoaded] = useState<Loaded | null>(() => (status === "ready" && bSolvesComplete ? keptOverview(solves, sessions, nDayStartHour) : null));
  const [bFailed, setFailed] = useState(false);
  useEffect(() => {
    if (status !== "ready" || !bSolvesComplete || keptOverview(solves, sessions, nDayStartHour)) return;
    let bCurrent = true;
    getDataStore()
      .getAllSolves()
      .then((aSolves) => {
        if (!bCurrent) return;
        const nNow = Date.now();
        const next = { overview: accountOverview(aSolves, sessions, nDayStartHour, nNow), aSolves, aSessions: sessions, nDayStartHour, nNow };
        // Only if nothing changed while it was read.
        const snapshot = getDataStore().getSnapshot();
        if (snapshot.solves === solves && snapshot.sessions === sessions) last = { solves, loaded: next };
        setLoaded(next);
        setFailed(false);
      })
      .catch((error: unknown) => {
        getDataStore().logError("Account overview", String(error));
        if (bCurrent) setFailed(true);
      });
    return () => {
      bCurrent = false;
    };
  }, [status, bSolvesComplete, solves, sessions, nDayStartHour]);
  return { loaded, bFailed };
}

/** Name and lifetime numbers. The same height while the solves are read, so nothing below it moves. */
function Hero({ overview }: { overview: AccountOverview | null }) {
  const account = useSyncExternalStore(subscribeAccount, getAccount, getServerAccount);
  const user = account.status === "ready" ? account.user : null;
  const sTotal = overview ? formatCount(overview.nCount) : "-";
  const nDays = overview?.mDays.size ?? 0;
  const aNumbers = [
    { sValue: overview ? formatLongTime(overview.nSolvingMs) : "-", sText: "with the timer running" },
    { sValue: overview ? formatCount(overview.nMoves) : "-", sText: "scramble moves turned" },
    { sValue: overview ? formatCount(overview.nThisYear) : "-", sText: `solves in ${overview ? overview.sToday.slice(0, 4) : "this year"}` },
  ];
  return (
    <section
      aria-label="Overview"
      data-testid="account-hero"
      className="relative overflow-hidden rounded-[20px] bg-accent bg-linear-to-br from-accent to-[color-mix(in_srgb,var(--color-accent)_62%,black)] p-5 text-white md:p-7"
    >
      <PuzzleIcon event="333" nSize={300} sClassName="pointer-events-none absolute -top-12 -right-12 rotate-[14deg] opacity-10" />
      <div className="relative flex items-center gap-3.5">
        <span className="rounded-full bg-white text-black">
          <WcaAvatar sUrl={user?.image} sClassName="h-14 w-14" />
        </span>
        <div className="min-w-0">
          <p className="truncate text-2xl leading-tight font-bold" data-testid="account-name">
            {user?.name ?? "Your cubing"}
          </p>
          {user?.wcaId && <p className="text-sm">{user.wcaId}</p>}
          <p className="text-sm">{overview && overview.nFirstAt !== null ? `Solves since ${monthText(overview.nFirstAt)}` : overview ? "Your story starts with the first solve" : "Counting your solves..."}</p>
        </div>
      </div>
      <div className="@container relative mt-5">
        <p className="flex h-[104px] items-center font-mono leading-none font-extrabold tracking-tight tabular-nums" style={{ fontSize: fitFontSize(sTotal, 96) }} data-testid="account-total">
          {sTotal}
        </p>
        <p className="text-[17px]">{overview?.nCount === 1 ? "solve" : "solves"}{overview ? ` on ${nDays === 1 ? "1 day" : `${formatCount(nDays)} different days`}` : ""}</p>
      </div>
      <dl className="relative mt-5 grid grid-cols-3 gap-3">
        {aNumbers.map(({ sValue, sText }) => (
          <div key={sText} className="flex flex-col-reverse justify-end">
            <dt className="text-[13px] leading-snug">{sText}</dt>
            <dd className="font-mono text-[clamp(15px,4.6vw,26px)] leading-snug font-bold tracking-tight whitespace-nowrap tabular-nums">{sValue}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/**
 * Account overview (Settings, account row; user request 2026-12-26, approved prototype): name and lifetime
 * numbers, the WCA Sync card, then statistics over all sessions. Works without sign-in; nothing is sent.
 */
export function AccountPage() {
  const { loaded, bFailed } = useOverview();
  const overview = loaded?.overview ?? null;
  // The medals (last card) are worked out after the rest is on the screen.
  const [bMedals, setMedals] = useState(false);
  const bLoaded = loaded !== null;
  useEffect(() => {
    if (!bLoaded) return;
    const nTimeout = window.setTimeout(() => setMedals(true), N_MEDALS_DELAY_MS);
    return () => window.clearTimeout(nTimeout);
  }, [bLoaded]);
  return (
    <>
      <Hero overview={overview} />
      <AccountCard />
      {loaded && (
        <ErrorBoundary name="Official PRs" bCompact>
          <OfficialPrCard aSolves={loaded.aSolves} aSessions={loaded.aSessions} nDayStartHour={loaded.nDayStartHour} nNow={loaded.nNow} />
        </ErrorBoundary>
      )}
      {loaded && (
        <ErrorBoundary name="Recap" bCompact>
          <RecapCard aSolves={loaded.aSolves} aSessions={loaded.aSessions} nDayStartHour={loaded.nDayStartHour} nNow={loaded.nNow} />
        </ErrorBoundary>
      )}
      {bFailed && (
        <p role="alert" className="text-sm text-holding">
          Your solves could not be read. Close and open this page to try again.
        </p>
      )}
      {loaded && overview && overview.nCount > 0 && (
        <ErrorBoundary name="Account overview" bCompact>
          <div className="grid gap-4 md:grid-cols-2" data-testid="account-stats">
            <PracticeDays overview={overview} />
            {(overview.flames || overview.bldFlames) && <FlameCard flames={overview.flames} bldFlames={overview.bldFlames} />}
            <CubingClock overview={overview} />
            <EventBests aEvents={overview.aEvents} />
            <OddFactsCard facts={overview.facts} />
            {bMedals && <MedalsCard aSolves={loaded.aSolves} aSessions={loaded.aSessions} mDays={overview.mDays} />}
          </div>
        </ErrorBoundary>
      )}
    </>
  );
}
