"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { GridIcon, TargetIcon } from "@/components/Icons";
import { SessionIcon } from "@/components/PuzzleIcon";
import { ScrambleTypeSheet } from "@/components/session/ScrambleTypeSheet";
import { TargetInput } from "@/components/session/TargetInput";
import { getDataStore, useData } from "@/lib/data/client";
import type { SessionType } from "@/lib/db/schema";
import { A_EVENTS, getEvent, type EventId } from "@/lib/scramble/events";
import { effectiveScrambleType, scrambleTypesFor } from "@/lib/scramble/scrambleTypes";
import { buildRounds } from "@/lib/stats/compsim";

export const M_TYPE_NAME: Record<SessionType, string> = {
  standard: "Standard Session",
  multiphase: "Multiphase Session",
  compsim: "Compsim Session",
  playground: "Playground Session",
  timeronly: "Timer Only Session",
};

function Divider() {
  return <span aria-hidden="true" className="mx-1 h-5 w-px shrink-0 bg-muted/40" />;
}

/**
 * Header pill as in CubeTime: icon square (tap shows the session type), session name (opens the
 * sessions tab). On the timer it adds "PHASES: n" (multiphase) or "SOLVE n" and the target (comp sim).
 */
export function SessionPill({ bTimer = false }: { bTimer?: boolean }) {
  const data = useData();
  const session = data.activeSession;
  const [bShowType, setShowType] = useState(false);
  const [bTypeSheet, setTypeSheet] = useState(false);
  const bCompsim = bTimer && session?.type === "compsim";
  const nSolveInRound = useMemo(() => {
    if (!bCompsim) return 1;
    const round = buildRounds(data.solves)[0];
    return round && round.bCurrent && round.nResultMs === null ? round.solves.length + 1 : 1;
  }, [bCompsim, data.solves]);

  const event = session ? getEvent(session.event) : null;
  // Scramble types exist for some puzzles; comp sim (WCA only) and Timer Only (no scrambles) have none.
  const bScrambleTypes = bTimer && session !== null && session !== undefined && session.type !== "compsim" && session.type !== "timeronly" && scrambleTypesFor(session.event).length > 0;
  const scrambleType = session ? effectiveScrambleType(session.event, session.scrambleType) : null;
  // The event name is left out where the timer header needs the space (multiphase, comp sim).
  const bShowEvent = session !== null && session !== undefined && event !== null && session.name !== event.name && !(bTimer && session.type !== "standard") && session.type !== "timeronly";
  return (
    <div
      data-testid="session-pill"
      className="inline-flex h-[35px] max-w-[min(100%,calc(100vw-5rem))] items-center overflow-hidden rounded-md bg-surface-2 text-[17px] font-medium"
    >
      <button
        type="button"
        aria-label="Show session type"
        aria-pressed={bShowType}
        className="flex h-[35px] min-w-[35px] shrink-0 items-center justify-center gap-2 rounded-md bg-surface px-2"
        onClick={() => setShowType((b) => !b)}
      >
        {session ? <SessionIcon session={session} nSize={20} /> : <GridIcon width="18" height="18" />}
        {bShowType && session && <span className="text-[15px] whitespace-nowrap">{M_TYPE_NAME[session.type]}</span>}
      </button>
      <Link
        href="/sessions"
        data-testid="session-picker"
        // The accessible name repeats the visible text (WCAG 2.5.3); the comma keeps the two words apart.
        aria-label={session && event && bShowEvent ? `${session.name}, ${event.name}` : undefined}
        className="truncate px-2.5"
      >
        {session ? session.name : "Loading..."}
        {/* The space keeps the words apart for assistive technology (axe reads "Session 13x3" otherwise). */}
        {bShowEvent && event && <>{" "}<span className="ml-1 text-muted">{event.name}</span></>}
      </Link>
      {bScrambleTypes && session && (
        <>
          {/* Scramble type tag (user-approved mock-up 1): blue for a subset, grey "WCA" otherwise. */}
          <button
            type="button"
            aria-label={`Scramble type: ${scrambleType ? scrambleType.name : "WCA"}. Change`}
            data-testid="scramble-type"
            className={`mr-1.5 shrink-0 rounded-[5px] px-2 py-0.5 text-[13px] font-semibold whitespace-nowrap ${scrambleType ? "bg-accent/20 text-accent-text" : "bg-surface text-muted"}`}
            onClick={() => setTypeSheet(true)}
          >
            {scrambleType ? scrambleType.name : "WCA"}
          </button>
          <ScrambleTypeSheet session={session} bOpen={bTypeSheet} onClose={() => setTypeSheet(false)} />
        </>
      )}
      {bTimer && session?.type === "playground" && (
        <>
          <Divider />
          {/* Playground: the puzzle is changed right here (CubeTime's scramble type picker). */}
          <select
            aria-label="Puzzle"
            className="shrink-0 bg-transparent pr-1 text-[15px]"
            value={session.event}
            onChange={(e) => void getDataStore().updateSession(session.id, { event: e.target.value as EventId })}
          >
            {A_EVENTS.map((ev) => (
              <option key={ev.id} value={ev.id}>
                {ev.name}
              </option>
            ))}
          </select>
        </>
      )}
      {bTimer && session?.type === "multiphase" && (
        <>
          <Divider />
          <span className="shrink-0 pr-2.5 text-[15px]">PHASES: {session.nPhases ?? 2}</span>
        </>
      )}
      {bCompsim && session && (
        <>
          <Divider />
          <span className="shrink-0 px-1.5 text-[15px] whitespace-nowrap" data-testid="compsim-solve">
            SOLVE {nSolveInRound}
          </span>
          <Divider />
          <TargetIcon className="ml-1 shrink-0 text-accent-text" />
          <TargetInput
            key={`${session.id}:${session.settings.nTargetAo5Ms ?? ""}`}
            nTargetMs={session.settings.nTargetAo5Ms}
            onSave={(nMs) => void getDataStore().updateSession(session.id, { settings: { nTargetAo5Ms: nMs } })}
            sPlaceholder="0.00"
            sClassName="w-[4.5rem] shrink-0 bg-transparent px-1.5 font-mono text-[15px]"
          />
        </>
      )}
    </div>
  );
}
