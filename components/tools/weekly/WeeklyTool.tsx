"use client";
import { signIn } from "next-auth/react";
import { useCallback, useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { ChevronLeftIcon, ChevronRightIcon, CrownSolidIcon, LockIcon } from "@/components/Icons";
import { PuzzleIcon } from "@/components/PuzzleIcon";
import { RoomPage, S_PRIMARY, S_ROOM_COLUMN } from "@/components/tools/RoomParts";
import { ToolHeader } from "@/components/tools/ToolHeader";
import { getEvent } from "@/lib/scramble/events";
import { getAccount, getServerAccount, subscribeAccount } from "@/lib/sync/client";
import { callWeekly, eventsDone, problemText, rememberOverview, type WeeklyProblem } from "@/lib/weekly/client";
import type { WeeklyOverview } from "@/lib/weekly/protocol";
import { A_WEEKLY_EVENTS, isoWeekNumber, N_FIRST_WEEK, shiftWeek, timeLeftText, weekDatesText, weekEndMs, weeklyFormat, weekOf, type WeeklyEventId } from "@/lib/weekly/rules";
import { WeeklyEvent } from "./WeeklyEvent";

function Message({ sTitle, children, action }: { sTitle: string; children: ReactNode; action?: ReactNode }) {
  return (
    <>
      <div className="flex flex-1 flex-col items-center justify-center gap-3 text-center">
        <LockIcon width="40" height="40" className="text-muted" />
        <h3 className="text-[26px] leading-tight font-bold">{sTitle}</h3>
        <p className="max-w-[300px] text-[15px] text-muted">{children}</p>
      </div>
      {action}
    </>
  );
}

function SignIn() {
  const [bBusy, setBusy] = useState(false);
  const [sError, setError] = useState<string | null>(null);
  const start = async () => {
    setBusy(true);
    try {
      await signIn("wca", { redirectTo: "/tools?tool=weekly" });
    } catch (error: unknown) {
      setError(error instanceof Error ? error.message : String(error));
      setBusy(false);
    }
  };
  return (
    <Message
      sTitle="Sign in to take part"
      action={
        <button type="button" className={S_PRIMARY} disabled={bBusy} onClick={() => void start()}>
          Sign in with WCA
        </button>
      }
    >
      {sError ?? "The ranking uses your WCA name, so every result belongs to a real cuber."}
    </Message>
  );
}

const S_STEP = "grid h-11 w-9 place-items-center rounded-xl text-accent-text disabled:opacity-30";

/** What a tile says: how far one is, one's place, or (finished weeks) who won. */
function tileStatus(entry: WeeklyOverview["events"][number], bOver: boolean): { sText: string; bPlace?: boolean } {
  const { nAttempts } = weeklyFormat(entry.event);
  if (entry.status === "review") return { sText: "Being checked" };
  if (entry.status === "removed") return { sText: "Not counted" };
  if (entry.nPlace !== null) return { sText: `Place ${entry.nPlace}`, bPlace: true };
  if (bOver) return { sText: entry.sWinner ? `Won by ${entry.sWinner.split(" ")[0]}` : "No results" };
  return { sText: entry.nDone === 0 ? "Not started" : `${entry.nDone} of ${nAttempts}` };
}

function EventGrid({ overview, onOpen, onWeek }: { overview: WeeklyOverview; onOpen: (event: WeeklyEventId) => void; onWeek: (nWeek: number | null) => void }) {
  const { nWeek, nNow } = overview;
  const bOver = nNow >= weekEndMs(nWeek);
  const nCurrent = weekOf(nNow);
  return (
    <>
      <div className="flex items-center justify-between gap-2 px-1 pt-1">
        <div className="min-w-0">
          <h3 className="text-[28px] leading-tight font-extrabold" data-testid="wc-week">
            Week {isoWeekNumber(nWeek)}
          </h3>
          <p className="text-sm text-muted">
            {weekDatesText(nWeek)}, {timeLeftText(nWeek, nNow).toLowerCase()}
          </p>
        </div>
        <div className="flex shrink-0 items-center">
          {nCurrent > N_FIRST_WEEK && (
            <button type="button" className={S_STEP} aria-label="Week before" disabled={nWeek <= N_FIRST_WEEK} onClick={() => onWeek(shiftWeek(nWeek, -1))}>
              <ChevronLeftIcon />
            </button>
          )}
          <p className="px-1 text-right" data-testid="wc-done">
            <span className="block text-xl leading-tight font-extrabold tabular-nums">
              {eventsDone(overview)} / {A_WEEKLY_EVENTS.length}
            </span>
            <span className="text-sm text-muted">events done</span>
          </p>
          {nCurrent > N_FIRST_WEEK && (
            <button type="button" className={S_STEP} aria-label="Week after" disabled={nWeek >= nCurrent} onClick={() => onWeek(shiftWeek(nWeek, 1) >= nCurrent ? null : shiftWeek(nWeek, 1))}>
              <ChevronRightIcon />
            </button>
          )}
        </div>
      </div>
      <ul className="grid grid-cols-3 gap-2 sm:gap-2.5">
        {overview.events.map((entry) => {
          const { sText, bPlace } = tileStatus(entry, bOver);
          return (
            <li key={entry.event}>
              <button type="button" className="press-give flex min-h-[92px] w-full flex-col items-center justify-center gap-1 rounded-2xl bg-surface px-1 py-2 shadow-sm" data-testid={`wc-event-${entry.event}`} onClick={() => onOpen(entry.event)}>
                <PuzzleIcon event={entry.event} nSize={28} />
                <span className="mt-0.5 text-[15px] leading-tight font-semibold">{getEvent(entry.event).name}</span>
                <span className={`w-full truncate text-[13px] leading-tight ${bPlace ? "font-semibold text-[color-mix(in_srgb,var(--color-ready),black_45%)] dark:text-ready" : "text-muted"}`}>{sText}</span>
              </button>
            </li>
          );
        })}
      </ul>
      <p className="px-2 pt-1 text-center text-[13px] text-muted">Everyone gets the same scrambles. Your WCA name and your times are visible to all who take part.</p>
    </>
  );
}

/**
 * Weekly Competition (Tools, user request, approved prototype 2026-12-24): the same scrambles for everyone, Monday
 * to Sunday, all WCA events and FTO, for people signed in with WCA. The rules live on the server (lib/server/weekly.ts).
 */
export function WeeklyTool({ onClose }: { onClose: () => void }) {
  const account = useSyncExternalStore(subscribeAccount, getAccount, getServerAccount);
  const user = account.status === "ready" ? account.user : null;
  // null: the running week.
  const [nWeek, setWeek] = useState<number | null>(null);
  const [overview, setOverview] = useState<WeeklyOverview | null>(null);
  const [problem, setProblem] = useState<WeeklyProblem | null>(null);
  const [event, setEvent] = useState<WeeklyEventId | null>(null);
  const bSignedIn = user !== null;

  const load = useCallback(async (nNext: number | null) => {
    setWeek(nNext);
    const result = await callWeekly({ action: "list", ...(nNext === null ? {} : { week: nNext }) });
    setProblem(result.bOk ? null : result.code);
    if (!result.bOk) return;
    setOverview(result.state);
    rememberOverview(result.state);
  }, []);
  useEffect(() => {
    // Loading is the point of opening the tool; the state is set after the answer.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (bSignedIn) void load(null);
  }, [bSignedIn, load]);

  let body: ReactNode;
  if (account.status === "ready" && !account.bConfigured) body = <Message sTitle="Not available">Sign-in with WCA is not set up on this server.</Message>;
  else if (account.status === "ready" && !user) body = <SignIn />;
  else if (account.status === "unknown" || problem)
    body = (
      <Message
        sTitle={problem && problem !== "offline" ? "That did not work" : "No connection"}
        action={
          user && (
            <button type="button" className={S_PRIMARY} onClick={() => void load(nWeek)}>
              Try again
            </button>
          )
        }
      >
        {problemText(problem ?? "offline")}
      </Message>
    );
  else if (!overview)
    body = (
      <p className="flex-1 pt-10 text-center text-muted" role="status">
        Loading...
      </p>
    );
  else if (event)
    body = (
      <WeeklyEvent
        key={`${overview.nWeek}:${event}`}
        nWeek={overview.nWeek}
        event={event}
        bAdmin={user?.bAdmin ?? false}
        onClose={() => {
          setEvent(null);
          void load(nWeek);
        }}
      />
    );
  else body = <EventGrid overview={overview} onOpen={setEvent} onWeek={(n) => void load(n)} />;

  return (
    <RoomPage sTestId="weekly">
      <div className={S_ROOM_COLUMN}>
        {!(event && overview && !problem) && <ToolHeader sName="Weekly Competition" icon={<CrownSolidIcon />} onClose={onClose} sClassName="!px-0 !pt-0" />}
        {body}
      </div>
    </RoomPage>
  );
}
