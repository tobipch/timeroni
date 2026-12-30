"use client";
import { useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { ChevronLeftIcon } from "@/components/Icons";
import { Modal } from "@/components/Modal";
import { useDayStart } from "@/components/stats/useDayStart";
import { useToolTimer } from "@/components/tools/useToolTimer";
import { A_GAP_DAYS, askLater, inDays, known, learnDay, learnKey, learnPlan, learnQueue, N_LEARNED_LEVEL, N_MAX_NEW_PER_DAY, N_TOP_LEVEL, nextLevel, planned, rate, shown, type LearnEntry, type LearnItem, type LearnRating } from "@/lib/algs/learn";
import { isFolded, type AlgCase, type AlgSet } from "@/lib/algs/sets";
import { getServerSettings, getSettings, subscribeSettings, updateSettings, usePrecision } from "@/lib/settings/settings";
import { formatMs } from "@/lib/timer/time";
import { algOf, AlgText, caseLabel, FoldedCases, GroupLine, GroupTag, groupLabel, learnOrder, SetupLine, shortName, type Edits } from "./algParts";
import { CaseDiagram } from "./CaseDiagram";

/* Learn tab of the Alg Trainer (user request, approved prototype "Learn mode", 2026-12-23). Rules: lib/algs/learn.ts. */

const today = () => learnDay(Date.now(), getSettings().nDayStartHour);
const entryOf = (sSetKey: string, sCase: string): LearnEntry | undefined => getSettings().algLearn[learnKey(sSetKey, sCase)];
const save = (sSetKey: string, sCase: string, entry: LearnEntry) => updateSettings({ algLearn: { ...getSettings().algLearn, [learnKey(sSetKey, sCase)]: entry } });

const S_MAIN_BUTTON = "h-14 w-full shrink-0 rounded-2xl text-lg font-bold";
const S_FOOTER = "mx-auto w-full max-w-xl shrink-0 px-4 pt-3 pb-[calc(env(safe-area-inset-bottom)+16px)]";

interface Props {
  set: AlgSet;
  /** Key of the set in the picker ("pll", "ohpll"). */
  sSetKey: string;
  edits: Edits;
}

/** Five dots: how well a case is known; green once it counts as learned. */
function Dots({ nLevel }: { nLevel: number }) {
  return (
    <span className="flex gap-[3px]" role="img" aria-label={`Level ${nLevel} of ${N_TOP_LEVEL}`}>
      {Array.from({ length: N_TOP_LEVEL }, (_, i) => (
        <i key={i} className={`h-1.5 w-1.5 rounded-full ${i >= nLevel ? "bg-muted/30" : nLevel >= N_LEARNED_LEVEL ? "bg-ready" : "bg-accent"}`} />
      ))}
    </span>
  );
}

function ProgressBar({ nPart }: { nPart: number }) {
  return (
    <div className="h-2 w-full shrink-0 overflow-hidden rounded-full bg-muted/25" aria-hidden="true">
      <div className="h-full rounded-full bg-accent transition-[width]" style={{ width: `${nPart * 100}%` }} />
    </div>
  );
}

export function LearnHome({ set, sSetKey, aCases, edits, onStart }: Props & { aCases: AlgCase[] | null; onStart: () => void }) {
  const settings = useSyncExternalStore(subscribeSettings, getSettings, getServerSettings);
  // A new day (also "Day Starts At") brings new cases: useDayStart renders again then.
  const nToday = learnDay(useDayStart(), 0);
  const [open, setOpen] = useState<AlgCase | null>(null);
  if (aCases === null) return <p className="py-8 text-center text-sm text-muted">Loading cases...</p>;
  const nPerDay = settings.nLearnPerDay;
  const plan = learnPlan(settings.algLearn, sSetKey, learnOrder(set, aCases), nPerDay, nToday);
  const aParts = [...(plan.aNew.length ? [`${plan.aNew.length} new`] : []), ...(plan.aRepeat.length ? [`${plan.aRepeat.length} to repeat`] : [])];
  const S_STEP = "grid h-11 w-11 place-items-center text-2xl font-semibold text-accent-text disabled:opacity-30";
  const levelOf = (c: AlgCase) => settings.algLearn[learnKey(sSetKey, c.sName)]?.[0] ?? 0;
  const grid = (aIn: AlgCase[]) => (
    <div className={`grid gap-2 ${isFolded(set) ? "grid-cols-[repeat(auto-fill,minmax(92px,1fr))]" : "grid-cols-[repeat(auto-fill,minmax(76px,1fr))]"}`}>
      {aIn.map((c) => (
        <button key={c.sName} type="button" aria-label={caseLabel(set, c)} className="flex flex-col items-center gap-1.5 rounded-xl bg-surface px-1 pt-2 pb-2.5" onClick={() => setOpen(c)} data-testid="learn-case">
          <CaseDiagram set={set} c={c} nSize={52} sAlg={algOf(edits, set, c)} />
          <span className="flex flex-1 items-center text-center text-sm leading-tight font-semibold">{shortName(c)}</span>
          <GroupLine set={set} c={c} />
          <Dots nLevel={levelOf(c)} />
        </button>
      ))}
    </div>
  );
  return (
    <>
      <div className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-4 overflow-y-auto px-4 pt-3 pb-4" data-testid="learn-home">
        <section className="flex flex-col gap-3 rounded-2xl bg-surface p-4">
          <p className="flex items-baseline justify-between gap-3">
            <b className="text-xl" data-testid="learn-count">
              {plan.nLearned} of {aCases.length} learned
            </b>
            <span className="text-[15px] text-muted">{plan.nFresh > 0 ? `${plan.nFresh} still new` : "all started"}</span>
          </p>
          <ProgressBar nPart={plan.nLearned / Math.max(1, aCases.length)} />
          <div className="flex items-center justify-between gap-3">
            <span>New cases per day</span>
            <span className="flex shrink-0 items-center rounded-xl bg-surface-2">
              <button type="button" aria-label="Fewer new cases" className={S_STEP} disabled={nPerDay <= 0} onClick={() => updateSettings({ nLearnPerDay: nPerDay - 1 })}>
                &minus;
              </button>
              <b className="min-w-6 text-center text-lg tabular-nums" data-testid="learn-per-day">
                {nPerDay}
              </b>
              <button type="button" aria-label="More new cases" className={S_STEP} disabled={nPerDay >= N_MAX_NEW_PER_DAY} onClick={() => updateSettings({ nLearnPerDay: nPerDay + 1 })}>
                +
              </button>
            </span>
          </div>
        </section>
        {isFolded(set) ? (
          <FoldedCases aCases={aCases} icon={(c) => <CaseDiagram set={set} c={c} nSize={36} bTopOnly />} side={(aIn) => `${aIn.filter((c) => levelOf(c) >= N_LEARNED_LEVEL).length} / ${aIn.length} learned`}>
            {grid}
          </FoldedCases>
        ) : (
          grid(aCases)
        )}
      </div>
      <footer className={S_FOOTER}>
        {aParts.length > 0 ? (
          <button type="button" className={`${S_MAIN_BUTTON} bg-accent text-white`} onClick={onStart} data-testid="learn-start">
            Start &middot; {aParts.join(", ")}
          </button>
        ) : (
          <p className="flex h-14 flex-col items-center justify-center text-center" data-testid="learn-done">
            <b className="text-lg">Done for today</b>
            {plan.nNextDay !== null && <span className="text-[15px] text-muted">Next cases {inDays(plan.nNextDay - nToday)}</span>}
          </p>
        )}
      </footer>
      {open && <CaseSheet key={open.sName} set={set} sSetKey={sSetKey} c={open} edits={edits} entry={settings.algLearn[learnKey(sSetKey, open.sName)]} nToday={nToday} onClose={() => setOpen(null)} />}
    </>
  );
}

/** A case of the grid: its algorithm, when it comes back, and a way to skip what is known already. */
function CaseSheet({ set, sSetKey, c, edits, entry, nToday, onClose }: Props & { c: AlgCase; entry: LearnEntry | undefined; nToday: number; onClose: () => void }) {
  const pick = (next: LearnEntry) => {
    save(sSetKey, c.sName, next);
    onClose();
  };
  const bLearned = entry !== undefined && entry[0] >= N_LEARNED_LEVEL;
  const bDue = entry !== undefined && entry[1] <= nToday;
  return (
    <Modal sTitle={caseLabel(set, c)} bOpen onClose={onClose}>
      <div className="flex flex-col items-center gap-3 text-center" data-testid="learn-sheet">
        <CaseDiagram set={set} c={c} nSize={120} sAlg={algOf(edits, set, c)} />
        <GroupTag set={set} c={c} />
        <div>
          <p className="font-mono text-[17px] font-semibold break-words"><AlgText sAlg={algOf(edits, set, c)} /></p>
          <SetupLine set={set} c={c} sAlg={algOf(edits, set, c)} sClass="text-[13px]" />
        </div>
        <p className="flex items-center gap-2 text-[15px] text-muted">
          <Dots nLevel={entry?.[0] ?? 0} />
          {entry === undefined ? "Not started yet" : `Comes ${bDue ? "today" : inDays(entry[1] - nToday)}`}
        </p>
        <div className="flex w-full gap-2 pt-1">
          {entry === undefined ? (
            <button type="button" className="h-12 flex-1 rounded-xl bg-surface-2 font-semibold" onClick={() => pick(planned(nToday))}>
              Learn it today
            </button>
          ) : (
            !(entry[0] === 0 && bDue) && (
              <button type="button" className="h-12 flex-1 rounded-xl bg-surface-2 font-semibold" onClick={() => pick(shown(entry, nToday))}>
                Start again
              </button>
            )
          )}
          {!bLearned && (
            <button type="button" className="h-12 flex-1 rounded-xl bg-accent font-semibold text-white" onClick={() => pick(known(entry, nToday))}>
              I know it already
            </button>
          )}
        </div>
      </div>
    </Modal>
  );
}

/** Today's cards one after the other: new cases with their algorithm, the others as a question. */
export function LearnSession({ set, sSetKey, aCases, edits, onBack }: Props & { aCases: AlgCase[]; onBack: () => void }) {
  const [aQueue, setQueue] = useState<LearnItem[]>(() => learnQueue(learnPlan(getSettings().algLearn, sSetKey, learnOrder(set, aCases), getSettings().nLearnPerDay, today())));
  const [nAt, setAt] = useState(0);
  /** Answered cases in the order of their first answer. */
  const [aDone, setDone] = useState<string[]>([]);
  const item = aQueue[nAt];
  const c = item && aCases.find((x) => x.sName === item.sCase);

  if (!item || !c) return <DoneToday edits={edits} set={set} sSetKey={sSetKey} aCases={aCases} aDone={aDone} onBack={onBack} />;

  const onSeen = () => {
    save(sSetKey, c.sName, shown(entryOf(sSetKey, c.sName), today()));
    setQueue(askLater(aQueue, nAt));
    setAt(nAt + 1);
  };
  const onRate = (rating: LearnRating) => {
    save(sSetKey, c.sName, rate(entryOf(sSetKey, c.sName), rating, today()));
    if (rating === "forgot") setQueue([...aQueue, { sCase: c.sName, bNew: false }]);
    if (!aDone.includes(c.sName)) setDone([...aDone, c.sName]);
    setAt(nAt + 1);
  };
  const top = (
    <>
      <div className="flex w-full items-center justify-between">
        <button type="button" className="pointer-events-auto flex h-11 items-center gap-0.5 pr-3 text-[17px] font-medium text-accent-text" onClick={onBack}>
          <ChevronLeftIcon />
          Cases
        </button>
        <span className="text-[15px] text-muted tabular-nums" data-testid="learn-progress">
          {nAt + 1} / {aQueue.length}
        </span>
      </div>
      <ProgressBar nPart={nAt / aQueue.length} />
    </>
  );
  return item.bNew ? (
    <NewCard key={nAt} set={set} c={c} edits={edits} top={top} onSeen={onSeen} />
  ) : (
    <AskCard key={nAt} set={set} c={c} edits={edits} top={top} nLevel={entryOf(sSetKey, c.sName)?.[0] ?? 0} onRate={onRate} />
  );
}

/** Phone on its side: the picture is smaller (it had shrunk away completely) and stands beside the timer. */
const S_PICTURE = "shrink-0 [@media(max-height:500px)]:[&>svg:not([data-wide])]:size-[120px] [@media(max-height:500px)]:[&>svg[data-wide]]:h-auto [@media(max-height:500px)]:[&>svg[data-wide]]:w-[190px]";
/** The picture above its texts, on a phone on its side next to them. */
const S_CARD_BODY = "flex flex-col items-center gap-4 [@media(max-height:500px)]:flex-row [@media(max-height:500px)]:gap-8";
const S_CARD_COLUMN = "mx-auto flex min-h-0 w-full max-w-xl flex-1 flex-col items-center gap-4 [@media(max-height:500px)]:gap-2 overflow-y-auto px-4 pt-1 pb-4 text-center";
const S_ALG = "font-mono text-[22px] leading-snug font-semibold text-balance break-words [word-spacing:2px]";

function NewCard({ set, c, edits, top, onSeen }: Omit<Props, "sSetKey"> & { c: AlgCase; top: ReactNode; onSeen: () => void }) {
  const sAlg = algOf(edits, set, c);
  return (
    <>
      <div className={S_CARD_COLUMN} data-testid="learn-new">
        {top}
        <div>
          <p className="text-[15px] text-muted [@media(max-height:500px)]:hidden">New case</p>
          <div className="flex flex-wrap items-center justify-center gap-x-2">
            <h2 className="text-[28px] leading-tight font-bold">{caseLabel(set, c)}</h2>
            <GroupTag set={set} c={c} />
          </div>
        </div>
        <div className={S_CARD_BODY}>
          <div className={S_PICTURE}>
            <CaseDiagram set={set} c={c} nSize={150} sAlg={sAlg} />
          </div>
          <div>
            <p className={S_ALG}><AlgText sAlg={sAlg} /></p>
            <SetupLine set={set} c={c} sAlg={sAlg} sClass="mt-2 text-[15px]" />
            <p className="mt-4 text-[15px] text-muted [@media(max-height:500px)]:mt-2">Do it slowly a few times until it feels right.</p>
          </div>
        </div>
      </div>
      <footer className={S_FOOTER}>
        <button type="button" className={`${S_MAIN_BUTTON} bg-accent text-white`} onClick={onSeen}>
          Ask me later today
        </button>
      </footer>
    </>
  );
}

/** Taps right after the stop were meant for the timer, not for an answer. */
const N_ANSWER_GUARD_MS = 350;

function AskCard({ set, c, edits, top, nLevel, onRate }: Omit<Props, "sSetKey"> & { c: AlgCase; top: ReactNode; nLevel: number; onRate: (rating: LearnRating) => void }) {
  const nDp = usePrecision();
  const elRoot = useRef<HTMLDivElement>(null);
  const elSurface = useRef<HTMLDivElement>(null);
  const elTime = useRef<HTMLDivElement>(null);
  /** Shown with its algorithm: after the stop (with a time) or on request. */
  const [answer, setAnswer] = useState<{ nMs: number | null; nAt: number } | null>(null);
  useToolTimer(elRoot, elSurface, elTime, {
    bKeyboard: true,
    bNoInspection: true,
    onResult: ({ nTimeMs }) => setAnswer({ nMs: nTimeMs, nAt: performance.now() }),
    sRestText: formatMs(0, nDp),
  });
  const sAlg = algOf(edits, set, c);
  const aRatings: readonly (readonly [LearnRating, string])[] = [
    ["forgot", "Forgot"],
    ["slow", "Slow"],
    ["knew", "Knew it"],
  ];

  if (answer) {
    return (
      <>
        <div className={S_CARD_COLUMN} data-testid="learn-answer">
          {top}
          <div className={S_CARD_BODY}>
            <div className={S_PICTURE}>
              <CaseDiagram set={set} c={c} nSize={150} sAlg={sAlg} />
            </div>
            <div className="flex flex-col gap-4">
              <div>
                <div className="flex flex-wrap items-center justify-center gap-x-2">
                  <h2 className="text-[28px] leading-tight font-bold">{caseLabel(set, c)}</h2>
                  <GroupTag set={set} c={c} />
                </div>
                {answer.nMs !== null && (
                  <p className="font-mono text-xl" data-testid="learn-time">
                    {formatMs(answer.nMs, nDp)}
                  </p>
                )}
              </div>
              <div>
                <p className={S_ALG}><AlgText sAlg={sAlg} /></p>
                <SetupLine set={set} c={c} sAlg={sAlg} sClass="mt-2 text-[15px]" />
              </div>
            </div>
          </div>
        </div>
        <footer className={S_FOOTER}>
          <p className="pb-2.5 text-center text-[15px] text-muted">How did it go?</p>
          <div className="grid grid-cols-3 gap-2" role="group" aria-label="How did it go?">
            {aRatings.map(([rating, sName]) => (
              <button
                key={rating}
                type="button"
                className="flex h-16 flex-col items-center justify-center rounded-2xl bg-surface"
                onClick={() => {
                  if (performance.now() - answer.nAt >= N_ANSWER_GUARD_MS) onRate(rating);
                }}
              >
                <b className="text-[17px]">{sName}</b>
                <span className="text-[13px] text-muted">{rating === "forgot" ? "again today" : inDays(A_GAP_DAYS[nextLevel(nLevel, rating)] ?? 0)}</span>
              </button>
            ))}
          </div>
        </footer>
      </>
    );
  }
  return (
    <div ref={elRoot} className="timer-root relative flex min-h-0 flex-1 flex-col overflow-hidden" data-phase="idle" data-testid="learn-ask">
      <div ref={elSurface} className="absolute inset-0" aria-hidden="true" data-testid="learn-surface" />
      <div className="pointer-events-none relative mx-auto flex min-h-0 w-full max-w-xl flex-1 flex-col items-center gap-3 px-4 pt-1 text-center">
        <div className="hide-when-active flex w-full flex-col items-center gap-4">{top}</div>
        <div className="flex min-h-0 w-full flex-1 flex-col items-center gap-3 [@media(max-height:500px)]:flex-row">
          <div className="hide-when-active flex flex-col items-center gap-4 [@media(max-height:500px)]:flex-1 [@media(max-height:500px)]:gap-2">
            <div className={S_PICTURE}>
              <CaseDiagram set={set} c={c} nSize={150} sAlg={sAlg} />
            </div>
            <SetupLine set={set} c={c} sAlg={sAlg} sClass="text-[15px]" bQuestion />
          </div>
          <div className="flex min-h-[110px] flex-1 flex-col items-center justify-center gap-2">
            <div ref={elTime} className="time-display leading-none">
              {formatMs(0, nDp)}
            </div>
            <p className="hide-when-active text-[15px] text-muted">Hold and release to start, tap to stop</p>
          </div>
        </div>
      </div>
      <footer className={`hide-when-active pointer-events-auto relative ${S_FOOTER}`}>
        <button type="button" className={`${S_MAIN_BUTTON} bg-surface text-accent-text`} onClick={() => setAnswer({ nMs: null, nAt: performance.now() })}>
          Show algorithm
        </button>
      </footer>
    </div>
  );
}

function DoneToday({ set, sSetKey, aCases, edits, aDone, onBack }: { edits: Edits; set: AlgSet; sSetKey: string; aCases: AlgCase[]; aDone: readonly string[]; onBack: () => void }) {
  const state = getSettings().algLearn;
  const nToday = today();
  const nLearned = aCases.filter((c) => (state[learnKey(sSetKey, c.sName)]?.[0] ?? 0) >= N_LEARNED_LEVEL).length;
  return (
    <>
      <div className="mx-auto flex min-h-0 w-full max-w-xl flex-1 flex-col gap-4 overflow-y-auto px-4 pt-4 pb-4" data-testid="learn-end">
        <div>
          <h2 className="text-[28px] leading-tight font-bold">Done for today</h2>
          <p className="text-muted">
            {nLearned} of {aCases.length} learned
          </p>
        </div>
        <ul className="rounded-2xl bg-surface px-4">
          {aDone.map((s) => {
            const c = aCases.find((x) => x.sName === s);
            const entry = state[learnKey(sSetKey, s)];
            return (
              c && (
                <li key={s} className="flex min-h-14 items-center gap-3 border-t border-muted/20 first:border-t-0">
                  <CaseDiagram set={set} c={c} nSize={34} sAlg={algOf(edits, set, c)} />
                  <span className="flex min-w-0 flex-col">
                    <b className="truncate">{caseLabel(set, c)}</b>
                    <span className="truncate text-xs text-muted">{groupLabel(set, c)}</span>
                  </span>
                  <Dots nLevel={entry?.[0] ?? 0} />
                  <span className="ml-auto shrink-0 text-[15px] text-muted">{inDays((entry?.[1] ?? nToday) - nToday)}</span>
                </li>
              )
            );
          })}
        </ul>
      </div>
      <footer className={S_FOOTER}>
        <button type="button" className={`${S_MAIN_BUTTON} bg-accent text-white`} onClick={onBack}>
          Back to the cases
        </button>
      </footer>
    </>
  );
}
