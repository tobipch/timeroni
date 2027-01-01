"use client";
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { ChevronLeftIcon, GridIcon } from "@/components/Icons";
import { Modal } from "@/components/Modal";
import { PuzzleIcon } from "@/components/PuzzleIcon";
import { ToolHeader } from "@/components/tools/ToolHeader";
import { useDayStart } from "@/components/stats/useDayStart";
import { useToolTimer } from "@/components/tools/useToolTimer";
import { getDataStore } from "@/lib/data/client";
import { dueCount, learnDay } from "@/lib/algs/learn";
import { checkAlg } from "@/lib/algs/check";
import { A_PUZZLES, caseSetup, getAlgSet, groupsOf, isFolded, joinTurns, pickerPuzzleOf, setsOf, type AlgCase, type AlgSet, type PickerPuzzle } from "@/lib/algs/sets";
import { trainSetName } from "@/lib/algs/setNames";
import { addAttempt, dropLastAttempt, isLastOfRound, lastAttempt, loadTrainer, newRound, onTrainerSavedElsewhere, openRound, pickCase, recentMean, roundRedo, roundSolved, roundSummary, saveTrainer, selectedOf, timesKey, withRound, withRoundCases, withSelected, type Round, type TrainerState } from "@/lib/algs/trainer";
import { scrambleForCase } from "@/lib/scramble/cubing";
import { algOf, AlgText, caseLabel, editKey, FoldedCases, GroupLine, GroupTag, SetupLine, shortName, spelledOut, useEdits, type Edits } from "./algParts";
import { BldSettings } from "./BldSettings";
import { CaseDiagram } from "./CaseDiagram";
import { LearnHome, LearnSession } from "./LearnView";
import { getSettings, subscribeSettings, updateSettings, usePrecision } from "@/lib/settings/settings";
import { ScrambleText } from "@/components/ScrambleText";
import { formatAverageMs, formatMs } from "@/lib/timer/time";
import { triggerHaptic } from "@/lib/platform/haptics";
import { onSmartCubeEvent, setSmartCubeScramble, useSmartCube } from "@/lib/platform/smartCube";
import { algGoal } from "@/lib/smartcube/goals";
import { SmartCubeLine, TrackedScramble } from "@/components/timer/SmartCubeLine";

/** No scramble (the search worker failed to load): the next try. */
const N_SCRAMBLE_RETRY_MS = 5000;

interface Attempt {
  sCase: string;
  sScramble: string | null;
}

const bldText = () => JSON.stringify(getSettings().bldTrainer);
/** The cases of a set, loaded on demand (ZBLL and the others are separate chunks). */
function useCases(set: AlgSet): AlgCase[] | null {
  const [loaded, setLoaded] = useState<{ sId: string; aCases: AlgCase[] } | null>(null);
  // Buffers and letters can change here and by a sync. As text: every change of any setting makes a new object.
  const sBld = useSyncExternalStore(subscribeSettings, bldText, () => "");
  const sUsed = set.puzzle === "bld" ? sBld : "";
  useEffect(() => {
    let bLive = true;
    set
      .load(sUsed ? getSettings().bldTrainer : undefined)
      .then((aCases) => {
        if (bLive) setLoaded({ sId: set.sId, aCases });
      })
      .catch((error: unknown) => getDataStore().logError("Alg Trainer cases", String(error)));
    return () => {
      bLive = false;
    };
  }, [set, sUsed]);
  return loaded?.sId === set.sId ? loaded.aCases : null;
}

type Level = "puzzles" | "sets" | "cases";

/**
 * Alg Trainer (user request; rebuilt after the approved prototype "Alg Trainer rebuild"): pick the puzzle,
 * then the set, then the cases. Train: each attempt shows a scramble that sets up one of the chosen cases;
 * the case and its algorithm are revealed after the stop. Learn: a few new cases a day, asked again just
 * before they would be forgotten (LearnView). Algs: every case with its algorithm; pick
 * another one or type your own (checked on a virtual puzzle), kept in the synced settings.
 */
export function AlgTrainerTool({ onClose }: { onClose: () => void }) {
  const [state, setState] = useState<TrainerState>(() => loadTrainer());
  // Opens on the puzzle list (user request), the last set stays marked there.
  const [level, setLevel] = useState<Level>("puzzles");
  const [tab, setTab] = useState<"train" | "learn" | "algs">("train");
  const [bTraining, setTraining] = useState(false);
  const [bLearning, setLearning] = useState(false);
  const set = getAlgSet(state.sSet);
  const [puzzle, setPuzzle] = useState<PickerPuzzle>(() => pickerPuzzleOf(state.sSet));
  const aCases = useCases(set);
  const edits = useEdits(state.sSet);
  const update = (next: TrainerState) => {
    setState(next);
    saveTrainer(next);
  };
  // The set stays the one open here.
  useEffect(() => onTrainerSavedElsewhere(() => setState((own) => ({ ...loadTrainer(), sSet: own.sSet }))), []);
  const sPuzzleName = A_PUZZLES.find((p) => p.puzzle === puzzle)?.sName ?? "";

  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-bg" data-testid="alg-trainer">
      <ToolHeader sName="Alg Trainer" icon={<GridIcon width="18" height="18" />} onClose={onClose}>
        {level === "cases" && (
          <span className="mr-2 rounded bg-accent px-1.5 text-sm font-semibold text-white" data-testid="alg-set-badge">
            {trainSetName(state.sSet)}
          </span>
        )}
      </ToolHeader>
      {bTraining && aCases ? (
        <TrainView set={set} aCases={aCases} state={state} edits={edits} onState={update} onBack={() => setTraining(false)} />
      ) : bLearning && aCases ? (
        <LearnSession set={set} sSetKey={state.sSet} aCases={aCases} edits={edits} onBack={() => setLearning(false)} />
      ) : (
        <>
          {level !== "puzzles" && (
            // A labelled way back (user report: "I can't exit from an event, I'm stuck").
            <nav className="mx-auto flex w-full max-w-xl items-center gap-1 px-2 pt-2 text-[17px]" aria-label="Breadcrumb" data-testid="alg-crumb">
              <button
                type="button"
                aria-label={`Back to ${level === "cases" ? sPuzzleName : "Puzzles"}`}
                className="flex h-11 items-center gap-0.5 rounded-lg pr-3 pl-1 font-medium text-accent-text"
                onClick={() => setLevel(level === "cases" ? "sets" : "puzzles")}
                data-testid="alg-back"
              >
                <ChevronLeftIcon />
                {level === "cases" ? sPuzzleName : "Puzzles"}
              </button>
              {level === "cases" && (
                <>
                  <span className="text-muted">&rsaquo;</span>
                  <span className="pl-2 font-semibold">{trainSetName(state.sSet)}</span>
                </>
              )}
            </nav>
          )}
          {level === "cases" && (
            <div className="mx-auto mt-1 flex w-full max-w-xl gap-1 px-4" role="group" aria-label="View">
              {(["train", "learn", "algs"] as const).map((s) => (
                <button key={s} type="button" aria-pressed={tab === s} className={`flex-1 rounded-lg py-1.5 text-[15px] font-semibold ${tab === s ? "bg-accent text-white" : "bg-surface text-muted"}`} onClick={() => setTab(s)}>
                  {s === "train" ? "Train" : s === "learn" ? "Learn" : "Algs"}
                </button>
              ))}
            </div>
          )}
          {level === "puzzles" && (
            <PuzzleList
              onPick={(p) => {
                setPuzzle(p);
                setLevel("sets");
              }}
            />
          )}
          {level === "sets" && (
            <SetList
              puzzle={puzzle}
              sCurrent={state.sSet}
              onPick={(sKey) => {
                update({ ...state, sSet: sKey });
                setLevel("cases");
              }}
            />
          )}
          {level === "cases" &&
            (tab === "train" ? (
              <PickView set={set} aCases={aCases} edits={edits} state={state} onState={update} onStart={() => setTraining(true)} />
            ) : tab === "learn" ? (
              <LearnHome set={set} sSetKey={state.sSet} aCases={aCases} edits={edits} onStart={() => setLearning(true)} />
            ) : (
              <AlgsView set={set} sSetKey={state.sSet} aCases={aCases} edits={edits} />
            ))}
        </>
      )}
    </div>
  );
}

function PuzzleList({ onPick }: { onPick: (p: PickerPuzzle) => void }) {
  return (
    <div className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-2 overflow-y-auto px-4 pt-4 pb-[calc(env(safe-area-inset-bottom)+24px)]">
      <p className="text-[13px] font-medium text-muted">PUZZLE</p>
      <div className="grid grid-cols-2 gap-2">
        {A_PUZZLES.map(({ puzzle, sName }) => (
          <button key={puzzle} type="button" aria-label={sName} className="flex flex-col items-start gap-1 rounded-xl bg-surface p-3 text-left" onClick={() => onPick(puzzle)}>
            <PuzzleIcon event={puzzle === "oh" ? "333oh" : puzzle === "bld" ? "333bf" : puzzle} nSize={30} />
            <b className="text-[17px]">{sName}</b>
            <span className="text-xs text-muted">
              {setsOf(puzzle)
                .map(({ set }) => set.sName)
                .join(" \u00b7 ")}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

function SetList({ puzzle, sCurrent, onPick }: { puzzle: PickerPuzzle; sCurrent: string; onPick: (sKey: string) => void }) {
  // Learn mode: how many cases of the set are due today.
  const nToday = learnDay(useDayStart(), 0);
  const dueOf = (sKey: string) => dueCount(getSettings().algLearn, nToday, sKey);
  return (
    <div className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-2 overflow-y-auto px-4 pt-2 pb-[calc(env(safe-area-inset-bottom)+24px)]">
      <p className="text-[13px] font-medium text-muted">SET</p>
      {setsOf(puzzle).map(({ sKey, set: s }) => (
        <button
          key={sKey}
          type="button"
          aria-label={s.sName}
          aria-current={sKey === sCurrent}
          className={`flex items-center gap-3 rounded-xl bg-surface px-4 py-3 text-left ${sKey === sCurrent ? "outline-2 outline-accent" : ""}`}
          onClick={() => onPick(sKey)}
        >
          <span className="min-w-0 flex-1">
            <b className="block text-[17px]">{s.sName}</b>
            <span className="block text-sm text-muted">{s.sDesc}</span>
          </span>
          <span className="shrink-0 text-right text-sm text-muted">
            {s.nCases} cases
            {dueOf(sKey) > 0 && <b className="block text-accent-text">{dueOf(sKey)} to repeat</b>}
          </span>
        </button>
      ))}
      {puzzle === "bld" && <BldSettings />}
    </div>
  );
}

function Switch({ sLabel, bOn, bDisabled = false, onChange }: { sLabel: string; bOn: boolean; bDisabled?: boolean; onChange: (b: boolean) => void }) {
  return (
    <label className={`flex items-center gap-2 text-sm ${bDisabled ? "opacity-40" : ""}`}>
      <input type="checkbox" role="switch" className="h-4 w-4 accent-[var(--color-accent)]" checked={bOn} disabled={bDisabled} onChange={(e) => onChange(e.target.checked)} />
      <span>{sLabel}</span>
    </label>
  );
}

function PickView({ set, aCases, edits, state, onState, onStart }: { set: AlgSet; aCases: AlgCase[] | null; edits: Edits; state: TrainerState; onState: (s: TrainerState) => void; onStart: () => void }) {
  const nDp = usePrecision();
  const aAll = aCases ?? [];
  const aSelected = new Set(selectedOf(state, state.sSet, aAll));
  const setSelected = (a: Iterable<string>) => {
    const next = new Set(a);
    const aNames = aAll.map((c) => c.sName).filter((s) => next.has(s));
    const aAdded = aNames.filter((s) => !aSelected.has(s));
    onState(withRoundCases(withSelected(state, state.sSet, aNames), state.sSet, aAdded));
  };
  const toggle = (sName: string) => {
    const next = new Set(aSelected);
    if (next.has(sName)) next.delete(sName);
    else next.add(sName);
    setSelected(next);
  };
  const toggleGroup = (aGroup: readonly string[]) => {
    const bAll = aGroup.every((s) => aSelected.has(s));
    const next = new Set(aSelected);
    for (const s of aGroup) {
      if (bAll) next.delete(s);
      else next.add(s);
    }
    setSelected(next);
  };
  const namesOf = (f: (c: AlgCase) => boolean) => aAll.filter(f).map((c) => c.sName);
  const aSelectedNames = aAll.map((c) => c.sName).filter((s) => aSelected.has(s));
  const round = aCases === null ? null : openRound(state, state.sSet, aSelectedNames);
  /** Each case once: a new round of the chosen cases, or the running one. */
  const startRound = (next: Round) => {
    onState(withRound(state, state.sSet, next));
    onStart();
  };
  // Sections: the subgroups (ZBLL: one per COLL case), else one grid.
  const aSections = [...new Set(aAll.map((c) => c.sSub ?? ""))];

  const caseButton = (c: AlgCase) => {
    const bOn = aSelected.has(c.sName);
    const aTimes = state.mTimes[timesKey(state.sSet, c.sName)];
    const nMean = recentMean(aTimes);
    return (
      <button
        key={c.sName}
        type="button"
        aria-pressed={bOn}
        aria-label={caseLabel(set, c)}
        className={`flex flex-col items-center gap-1 rounded-xl p-2 transition-opacity ${bOn ? "bg-surface outline-2 outline-accent" : "bg-surface opacity-45"}`}
        onClick={() => toggle(c.sName)}
        data-testid="alg-case"
      >
        <CaseDiagram set={set} c={c} nSize={56} sAlg={algOf(edits, set, c)} />
        <span className="text-center text-sm leading-tight font-semibold">{shortName(c)}</span>
        <GroupLine set={set} c={c} />
        <span className="font-mono text-xs text-muted">{nMean !== null ? `${formatAverageMs(nMean, nDp)} (${aTimes?.length ?? 0})` : "-"}</span>
      </button>
    );
  };

  const grid = (aIn: AlgCase[]) => <div className="grid grid-cols-[repeat(auto-fill,minmax(88px,1fr))] gap-2">{aIn.map(caseButton)}</div>;
  const chosenIn = (aIn: AlgCase[]) => aIn.filter((c) => aSelected.has(c.sName)).length;

  return (
    <>
      <div className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-3 overflow-y-auto px-4 pt-2 pb-4">
        {aCases === null ? (
          <p className="py-8 text-center text-sm text-muted">Loading cases...</p>
        ) : (
          <>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Select cases">
              <button type="button" className="rounded-full bg-surface px-3 py-1 text-sm font-medium" onClick={() => setSelected(aAll.map((c) => c.sName))}>
                All
              </button>
              <button type="button" className="rounded-full bg-surface px-3 py-1 text-sm font-medium" onClick={() => setSelected([])}>
                None
              </button>
              {(set.aGroups ?? groupsOf(aAll)).map((sGroup) => {
                const aGroup = namesOf((c) => c.sGroup === sGroup);
                const bAll = aGroup.every((s) => aSelected.has(s));
                return (
                  <button
                    key={sGroup}
                    type="button"
                    aria-pressed={bAll}
                    className={`rounded-full px-3 py-1 text-sm font-medium ${bAll ? "bg-accent text-white" : "bg-surface text-muted"}`}
                    onClick={() => toggleGroup(aGroup)}
                  >
                    {sGroup}
                  </button>
                );
              })}
            </div>
            <p className="text-[13px] font-medium text-muted" data-testid="alg-selected-count">
              {aSelected.size} OF {aAll.length} CASES
            </p>
            {isFolded(set) && (
              <FoldedCases
                aCases={aAll}
                icon={(c) => <CaseDiagram set={set} c={c} nSize={36} bTopOnly />}
                side={(aIn) => `${chosenIn(aIn)} / ${aIn.length}`}
                action={(aIn) => {
                  const bAll = chosenIn(aIn) === aIn.length;
                  return (
                    <button
                      type="button"
                      aria-label={`${bAll ? "Deselect" : "Select"} ${aIn[0]?.sSub ?? ""}`}
                      className={`h-14 w-16 shrink-0 rounded-xl text-[15px] font-semibold ${bAll ? "bg-accent text-white" : "bg-surface text-accent-text"}`}
                      onClick={() => toggleGroup(aIn.map((c) => c.sName))}
                    >
                      {bAll ? "None" : "All"}
                    </button>
                  );
                }}
              >
                {grid}
              </FoldedCases>
            )}
            {!isFolded(set) && aSections.map((sSection) => {
              const aIn = aAll.filter((c) => (c.sSub ?? "") === sSection);
              const aNames = aIn.map((c) => c.sName);
              return (
                <section key={sSection} className="flex flex-col gap-2">
                  {sSection && (
                    <button type="button" className="flex items-baseline justify-between text-left" onClick={() => toggleGroup(aNames)} aria-label={`Select ${sSection}`}>
                      <b className="text-[15px]">{sSection}</b>
                      <span className="text-xs text-muted">
                        {aNames.filter((s) => aSelected.has(s)).length} / {aNames.length}
                      </span>
                    </button>
                  )}
                  {grid(aIn)}
                </section>
              );
            })}
            <p className="px-1 text-xs text-muted">Each scramble sets up one of the chosen cases. Times are kept on this device only, apart from your sessions.</p>
          </>
        )}
      </div>
      <footer className="mx-auto flex w-full max-w-xl shrink-0 flex-col gap-2 border-t border-surface-2 px-4 pt-2 pb-[calc(env(safe-area-inset-bottom)+12px)]">
        <div className="flex flex-wrap gap-x-5 gap-y-1">
          {set.puzzle !== "skewb" && set.puzzle !== "bld" && <Switch sLabel={set.puzzle === "pyram" ? "Random top turn" : "Random AUF"} bOn={state.bAuf} onChange={(b) => onState({ ...state, bAuf: b })} />}
          <Switch sLabel="Each case once" bOn={state.bOnce} onChange={(b) => onState({ ...state, bOnce: b })} />
          {/* A round has no weighting: every case comes once. */}
          <Switch sLabel="Slower cases more often" bOn={state.bWeighted} bDisabled={state.bOnce} onChange={(b) => onState({ ...state, bWeighted: b })} />
        </div>
        {state.bOnce && round ? (
          <div className="flex gap-2">
            <button type="button" className="flex-1 rounded-xl bg-surface-2 py-3 text-lg font-semibold" onClick={() => startRound(newRound(aSelectedNames))}>
              Start over
            </button>
            <button type="button" className="flex-1 rounded-xl bg-accent py-3 text-lg font-semibold text-white" onClick={() => startRound(round)}>
              Continue &middot; {round.aDone.length + 1} / {round.aDone.length + round.aLeft.length}
            </button>
          </div>
        ) : (
          <button type="button" disabled={aSelected.size === 0 || aCases === null} className="rounded-xl bg-accent py-3 text-lg font-semibold text-white disabled:opacity-40" onClick={() => (state.bOnce ? startRound(newRound(aSelectedNames)) : onStart())}>
            Start &middot; {aSelected.size} {aSelected.size === 1 ? "case" : "cases"}
          </button>
        )}
      </footer>
    </>
  );
}

function AlgsView({ set, sSetKey, aCases, edits }: { set: AlgSet; sSetKey: string; aCases: AlgCase[] | null; edits: Edits }) {
  const [sQuery, setQuery] = useState("");
  const [bEdited, setEdited] = useState(false);
  const [open, setOpen] = useState<AlgCase | null>(null);
  const aAll = aCases ?? [];
  const bIsEdited = (c: AlgCase) => c.sName in edits;
  const sQ = sQuery.trim().toLowerCase();
  const aShown = aAll.filter((c) => (!bEdited || bIsEdited(c)) && (!sQ || (c.bld ? `${c.bld.sLabel} ${c.bld.sPieces}` : c.sName).toLowerCase().includes(sQ) || algOf(edits, set, c).toLowerCase().includes(sQ)));
  const nEdited = aAll.filter(bIsEdited).length;
  const row = (c: AlgCase) => (
    <button key={c.sName} type="button" aria-label={caseLabel(set, c)} className="flex items-center gap-3 rounded-xl bg-surface p-2 text-left" onClick={() => setOpen(c)} data-testid="alg-row">
      <CaseDiagram set={set} c={c} nSize={48} sAlg={algOf(edits, set, c)} />
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
          <b>{caseLabel(set, c)}</b>
          <GroupTag set={set} c={c} />
          {bIsEdited(c) && <span className="rounded bg-accent px-1 text-[11px] font-semibold text-white">EDITED</span>}
        </span>
        {c.sNote && <span className="block text-xs text-muted">{c.sNote}</span>}
        <code className="block font-mono text-[13px] break-words"><AlgText sAlg={algOf(edits, set, c)} /></code>
        <SetupLine set={set} c={c} sAlg={algOf(edits, set, c)} sClass="text-xs" />
      </span>
    </button>
  );
  return (
    <div className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-2 overflow-y-auto px-4 pt-2 pb-[calc(env(safe-area-inset-bottom)+24px)]">
      <input
        type="search"
        aria-label="Search cases or moves"
        placeholder="Search cases or moves"
        className="rounded-lg bg-surface px-3 py-2 text-base"
        value={sQuery}
        onChange={(e) => setQuery(e.target.value)}
        autoComplete="off"
      />
      <div className="flex gap-1.5" role="group" aria-label="Filter">
        <button type="button" aria-pressed={!bEdited} className={`rounded-full px-3 py-1 text-sm font-medium ${!bEdited ? "bg-accent text-white" : "bg-surface text-muted"}`} onClick={() => setEdited(false)}>
          All {aAll.length}
        </button>
        <button type="button" aria-pressed={bEdited} className={`rounded-full px-3 py-1 text-sm font-medium ${bEdited ? "bg-accent text-white" : "bg-surface text-muted"}`} onClick={() => setEdited(true)}>
          Edited {nEdited}
        </button>
      </div>
      {aCases === null && <p className="py-8 text-center text-sm text-muted">Loading cases...</p>}
      {isFolded(set) && (
        <FoldedCases aCases={aShown} icon={(c) => <CaseDiagram set={set} c={c} nSize={36} bTopOnly />} side={(aIn) => `${aIn.length} ${aIn.length === 1 ? "case" : "cases"}`} bOpenAll={bEdited || sQ !== ""}>
          {(aIn) => aIn.map(row)}
        </FoldedCases>
      )}
      {!isFolded(set) && groupsOf(aShown).map((sGroup) => (
        <section key={sGroup} className="flex flex-col gap-1.5">
          <h3 className="pt-2 text-[13px] font-medium text-muted">{sGroup.toUpperCase()}</h3>
          {aShown
            .filter((c) => c.sGroup === sGroup)
            .map(row)}
        </section>
      ))}
      {aCases !== null && aShown.length === 0 && <p className="py-6 text-center text-sm text-muted">No case matches.</p>}
      {open && <AlgSheet key={open.sName} set={set} sSetKey={sSetKey} c={open} edits={edits} onClose={() => setOpen(null)} />}
    </div>
  );
}

/** Pick one of the listed algorithms or type your own; saved in the synced settings. */
function AlgSheet({ set, sSetKey, c, edits, onClose }: { set: AlgSet; sSetKey: string; c: AlgCase; edits: Edits; onClose: () => void }) {
  const sKey = editKey(sSetKey, c);
  const sEdit = edits[c.sName];
  const nListed = c.aAlgs.indexOf(algOf(edits, set, c));
  const [pick, setPick] = useState<number | "own">(nListed >= 0 ? nListed : "own");
  const [sOwn, setOwn] = useState(nListed >= 0 ? "" : (sEdit ?? ""));
  const check = pick === "own" ? checkAlg(set, c, sOwn) : null;
  const write = (sAlg: string | null) => {
    const next: Record<string, string> = { ...getSettings().algEdits };
    if (sAlg === null || sAlg === c.sAlg) delete next[sKey];
    else next[sKey] = sAlg;
    updateSettings({ algEdits: next });
    onClose();
  };
  const option = (bOn: boolean, onPick: () => void, content: ReactNode) => (
    <button type="button" aria-pressed={bOn} className={`flex w-full items-center gap-3 rounded-xl bg-surface-2 px-3 py-2.5 text-left ${bOn ? "outline-2 outline-accent" : ""}`} onClick={onPick}>
      <span className={`h-4 w-4 shrink-0 rounded-full border-2 ${bOn ? "border-accent bg-accent" : "border-muted"}`} aria-hidden="true" />
      {content}
    </button>
  );
  return (
    <Modal sTitle={caseLabel(set, c)} bOpen onClose={onClose}>
      <div className="flex flex-col gap-2" data-testid="alg-sheet">
        <div className="flex items-center gap-3">
          <CaseDiagram set={set} c={c} nSize={76} sAlg={algOf(edits, set, c)} />
          <p className="text-sm text-muted">
            {trainSetName(sSetKey)} &middot; {c.sGroup}
            {c.sNote ? ` \u00b7 ${c.sNote}` : ""}
          </p>
        </div>
        <p className="pt-1 text-[13px] font-medium text-muted">ALGORITHM</p>
        {c.aAlgs.map((sAlg, i) => (
          <div key={sAlg}>
            {option(
              pick === i,
              () => setPick(i),
              <>
                {set.puzzle === "sq1" && <CaseDiagram set={set} c={c} nSize={44} sAlg={sAlg} />}
                <code className="min-w-0 flex-1 font-mono text-[14px] break-words">
                  <AlgText sAlg={sAlg} />
                  {c.bld && /[:,]/.test(sAlg) && <span className="block text-xs text-muted">{spelledOut(c, sAlg)}</span>}
                </code>
                {i === 0 && c.bSourced && <span className="shrink-0 rounded bg-accent px-1.5 text-[11px] font-semibold text-white">{set.sSource}</span>}
              </>,
            )}
          </div>
        ))}
        {option(pick === "own", () => setPick("own"), <span className="flex-1">Your own</span>)}
        {pick === "own" && (
          <>
            <textarea
              aria-label="Your algorithm"
              rows={2}
              className="rounded-lg bg-surface-2 px-3 py-2 font-mono text-base"
              value={sOwn}
              onChange={(e) => setOwn(e.target.value)}
              spellCheck={false}
              autoComplete="off"
              autoCapitalize="off"
            />
            <p role="status" className={`text-sm ${check?.bOk ? "text-[#30d158]" : "text-[#ff453a]"}`} data-testid="alg-check">
              {check?.bOk ? "\u2713 Solves this case" : `\u2717 ${check?.sWhy ?? ""}`}
            </p>
          </>
        )}
        <div className="flex gap-2 pt-2">
          <button type="button" className="flex-1 rounded-xl bg-surface-2 py-2.5 font-semibold disabled:opacity-40" disabled={sEdit === undefined} onClick={() => write(null)}>
            Reset to default
          </button>
          <button
            type="button"
            className="flex-1 rounded-xl bg-accent py-2.5 font-semibold text-white disabled:opacity-40"
            disabled={check !== null && !check.bOk}
            onClick={() => write(pick === "own" ? sOwn.trim().replace(/\s+/g, " ") : (c.aAlgs[pick] ?? c.sAlg))}
          >
            Save
          </button>
        </div>
      </div>
    </Modal>
  );
}

function TrainView({ set, aCases, state, edits, onState, onBack }: { set: AlgSet; aCases: AlgCase[]; state: TrainerState; edits: Edits; onState: (s: TrainerState) => void; onBack: () => void }) {
  const nDp = usePrecision();
  const elRoot = useRef<HTMLDivElement>(null);
  const elSurface = useRef<HTMLDivElement>(null);
  const elTime = useRef<HTMLDivElement>(null);
  const stateRef = useRef(state);
  const [attempt, setAttempt] = useState<Attempt | null>(null);
  const attemptRef = useRef<Attempt | null>(null);
  // As on the timer: the newest attempt shows, also after coming back; once deleted, the one before it.
  const last = lastAttempt(state);
  /** Smart cube: the turns of the attempt just made. */
  const [sLastMoves, setLastMoves] = useState<string | null>(null);
  /** What became of the attempt just deleted. */
  const [sDeleted, setDeleted] = useState<string | null>(null);
  const [bConfirmDelete, setConfirmDelete] = useState(false);
  /** Each case once: the round just finished (summary on screen). */
  const [finished, setFinished] = useState<Round | null>(null);
  const nRequest = useRef(0);
  // Smart cube (3x3 sets): follows the case's scramble, the first turn starts, the case solved stops.
  const cube = useSmartCube();
  const bBld = set.puzzle === "bld";
  const goal = set.puzzle === "333" || bBld ? algGoal(set.sId) : null;
  const bCube = cube.status === "connected" && goal !== null;
  const bCubeRef = useRef(bCube);
  /** The turns of the solve the cube just stopped (shown with the case). */
  const cubeMovesRef = useRef<readonly string[] | null>(null);
  useEffect(() => {
    stateRef.current = state;
    attemptRef.current = attempt;
  });
  const caseOf = (sName: string) => aCases.find((c) => c.sName === sName);

  const next = (trainer: TrainerState, sPrevious: string | null) => {
    const sCase = trainer.bOnce ? (trainer.mRounds[trainer.sSet]?.aLeft[0] ?? null) : pickCase(trainer, trainer.sSet, selectedOf(trainer, trainer.sSet, aCases), sPrevious);
    const c = sCase ? caseOf(sCase) : undefined;
    if (!sCase || !c) return;
    const nId = ++nRequest.current;
    setAttempt({ sCase, sScramble: null });
    const make = () => {
      if (nId !== nRequest.current) return;
      const setup = caseSetup(set, c, trainer.bAuf, Math.random, algOf(edits, set, c));
      scrambleForCase(setup)
        .then((sScramble) => {
          if (nId === nRequest.current) setAttempt({ sCase, sScramble: "sAfter" in setup && setup.sAfter ? joinTurns(sScramble, setup.sAfter) : sScramble });
        })
        .catch((error: unknown) => {
          getDataStore().logError("Alg Trainer scramble", String(error));
          window.setTimeout(make, N_SCRAMBLE_RETRY_MS);
        });
    };
    make();
  };
  const nextRef = useRef(next);
  useEffect(() => {
    nextRef.current = next;
  });
  useEffect(() => {
    // Not the case that is still on screen with its algorithm.
    nextRef.current(stateRef.current, lastAttempt(stateRef.current)?.sCase ?? null);
  }, []);

  const sCubeScramble = bCube ? (attempt?.sScramble ?? null) : null;
  useEffect(() => {
    bCubeRef.current = bCube;
    if (bCube && goal !== null) setSmartCubeScramble(sCubeScramble, { bYellowTop: !bBld, goal });
  }, [bCube, bBld, goal, sCubeScramble]);

  const { dispatch } = useToolTimer(elRoot, elSurface, elTime, {
    bKeyboard: true,
    canStart: () => attemptRef.current?.sScramble != null,
    bNoInspection: true,
    onResult: (result) => {
      const current = attemptRef.current;
      if (!current) return;
      // Without inspection there is no penalty; a DNF cannot happen here, +2 is counted all the same.
      if (result.penalty === "dnf") return;
      const nMs = result.nTimeMs + (result.penalty === "plus2" ? 2000 : 0);
      let updated = addAttempt(stateRef.current, current.sCase, nMs);
      const round = updated.bOnce ? updated.mRounds[updated.sSet] : undefined;
      if (round) {
        const after = roundSolved(round, current.sCase, nMs);
        updated = withRound(updated, updated.sSet, after.aLeft.length > 0 ? after : null);
        if (after.aLeft.length === 0) setFinished(after);
      }
      onState(updated);
      setLastMoves(cubeMovesRef.current ? cubeMovesRef.current.join(" ") : null);
      setDeleted(null);
      cubeMovesRef.current = null;
      if (round && !updated.mRounds[updated.sSet]) {
        // Round done: no next scramble, the summary shows.
        nRequest.current++;
        setAttempt(null);
      } else nextRef.current(updated, current.sCase);
    },
    sRestText: last ? formatMs(last.nMs, nDp) : formatMs(0, nDp),
    // As on the timer (user request): swipe left deletes the last attempt, after the deletion prompt. The
    // one before it shows then, so more swipes delete more.
    onSwipe: (direction) => {
      if (direction !== "left" || !last) return;
      triggerHaptic("stop");
      if (getSettings().bPromptDelete) setConfirmDelete(true);
      else deleteLast();
    },
    onDeleteKey: () => deleteLast(),
  });

  useEffect(
    () =>
      onSmartCubeEvent((event) => {
        if (!bCubeRef.current) return;
        if (event.type === "start" && attemptRef.current?.sScramble != null) dispatch({ type: "cube-start", t: event.t });
        else if (event.type === "solved") {
          cubeMovesRef.current = event.aMoves;
          dispatch({ type: "cube-stop", t: event.t });
          cubeMovesRef.current = null;
        }
      }),
    [dispatch],
  );

  const lastCase = last ? caseOf(last.sCase) : undefined;
  const aLastTimes = last ? state.mTimes[timesKey(state.sSet, last.sCase)] : undefined;
  const nLastMean = recentMean(aLastTimes);
  const bOwn = lastCase !== undefined && lastCase.sName in edits;
  const round = state.bOnce ? (state.mRounds[state.sSet] ?? null) : null;
  /** The last attempt belongs to the round: deleting it brings its case back. */
  const bInRound = last !== null && isLastOfRound(finished ?? round, last);

  /**
   * Deletes the last attempt's time (user request). In a round it is "Redo later": the case also comes
   * again at the end of the round.
   */
  const deleteLast = () => {
    if (!last) return;
    const dropped = dropLastAttempt(state);
    const from = bInRound ? (finished ?? round) : null;
    const updated = from ? withRound(dropped, state.sSet, roundRedo(from)) : dropped;
    onState(updated);
    setLastMoves(null);
    setDeleted(`${lastCase ? caseLabel(set, lastCase) : last.sCase} ${formatMs(last.nMs, nDp)} deleted${bInRound ? ", comes again later" : ""}`);
    if (finished) {
      setFinished(null);
      nextRef.current(updated, null);
    }
  };
  const again = (aNames: readonly string[]) => {
    const updated = withRound(state, state.sSet, newRound(aNames));
    onState(updated);
    setFinished(null);
    setDeleted(null);
    nextRef.current(updated, null);
  };

  const reveal =
    lastCase && last ? (
      <section className="hide-when-active flex items-center gap-3 rounded-xl bg-surface p-3" data-testid="alg-reveal">
        <CaseDiagram set={set} c={lastCase} nSize={64} sAlg={algOf(edits, set, lastCase)} />
        <div className="min-w-0 flex-1">
          <p className="flex items-baseline justify-between gap-2">
            <span className="flex min-w-0 flex-wrap items-center gap-x-2">
              <b className="text-lg" data-testid="alg-reveal-name">
                {caseLabel(set, lastCase)}
              </b>
              <GroupTag set={set} c={lastCase} />
              {bOwn && <span className="rounded bg-accent px-1 text-[11px] font-semibold text-white">YOUR ALG</span>}
            </span>
            <span className="font-mono font-semibold" data-testid="alg-reveal-time">{formatMs(last.nMs, nDp)}</span>
          </p>
          {lastCase.sNote && <p className="text-xs text-muted">{lastCase.sNote}</p>}
          <p className="font-mono text-[15px] break-words [word-spacing:2px]" data-testid="alg-reveal-alg">
            <AlgText sAlg={algOf(edits, set, lastCase)} />
          </p>
          <SetupLine set={set} c={lastCase} sAlg={algOf(edits, set, lastCase)} sClass="mb-1 text-[13px]" />
          {sLastMoves !== null && (
            <p className="font-mono text-xs break-words text-muted" data-testid="alg-reveal-moves">
              Your turns ({sLastMoves.split(" ").length}): {sLastMoves}
            </p>
          )}
          <p className="flex items-center justify-between gap-2 text-xs text-muted">
            <span>
              Mean {nLastMean !== null ? formatAverageMs(nLastMean, nDp) : "-"} of the last {Math.min(12, aLastTimes?.length ?? 0)}
            </span>
            <button type="button" className="pointer-events-auto rounded-full bg-surface-2 px-3 py-1 text-sm font-semibold text-accent-text" onClick={deleteLast}>
              {bInRound ? "Redo later" : "Delete"}
            </button>
          </p>
        </div>
      </section>
    ) : null;

  // Laid out as the timer tab (user request): scramble and the last case with its algorithm on top, the
  // rest of the screen is the start / stop area (the surface lies under everything, as on the timer).
  return (
    <div ref={elRoot} className="timer-root relative flex min-h-0 flex-1 flex-col overflow-hidden" data-phase="idle" data-testid="alg-timer">
      <div ref={elSurface} className="absolute inset-0" aria-hidden="true" data-testid="alg-surface" />
      <div className="pointer-events-none relative mx-auto flex min-h-0 w-full max-w-xl flex-1 flex-col gap-2 px-4 pt-1 pb-[calc(env(safe-area-inset-bottom)+16px)]">
        <button type="button" className="hide-when-active pointer-events-auto flex h-11 items-center gap-0.5 self-start pr-3 text-[17px] font-medium text-accent-text" onClick={onBack}>
          <ChevronLeftIcon />
          Cases
        </button>
        <div className="hide-when-active flex flex-col items-center gap-1">
          <p className="text-center font-mono text-[19px] leading-snug font-semibold" data-testid="alg-scramble">
            {bCube && attempt?.sScramble && cube.view.aTokens.length > 0 ? <TrackedScramble view={cube.view} /> : (attempt?.sScramble ? <ScrambleText sScramble={attempt.sScramble} /> : "Generating scramble...")}
          </p>
          <p className="text-center text-xs text-muted">{pickerPuzzleOf(state.sSet) === "oh" ? `One-handed. ${set.sHint}` : set.sHint}</p>
          {round && (
            <p className="text-[13px] font-semibold text-muted" data-testid="alg-progress">
              {round.aDone.length + 1} / {round.aDone.length + round.aLeft.length}
            </p>
          )}
          {bCube && attempt?.sScramble && (
            <div className="pointer-events-auto">
              <SmartCubeLine view={cube.view} mode="timed" />
            </div>
          )}
        </div>
        {reveal ?? (
          <p className="hide-when-active px-1 text-center text-sm text-muted">Hold the screen, release to start, solve the case, tap to stop. The case and its algorithm show up here after the stop.</p>
        )}
        {sDeleted && (
          <p className="hide-when-active text-center text-sm text-muted" role="status" data-testid="alg-redone">
            {sDeleted}
          </p>
        )}
        <div className="flex min-h-[180px] flex-1 flex-col items-center justify-center">
          <div ref={elTime} className="time-display leading-none">
            {formatMs(0, nDp)}
          </div>
        </div>
      </div>
      <Modal sTitle="Delete attempt?" bOpen={bConfirmDelete} onClose={() => setConfirmDelete(false)}>
        <p className="mb-5 text-muted">{bInRound ? "Its time is deleted and the case comes again at the end of the round." : "Are you sure you want to delete this attempt?"}</p>
        <div className="flex justify-end gap-2">
          <button type="button" className="rounded-xl px-4 py-2 font-semibold" onClick={() => setConfirmDelete(false)}>
            Cancel
          </button>
          <button
            type="button"
            className="rounded-xl bg-holding px-4 py-2 font-semibold text-white"
            onClick={() => {
              setConfirmDelete(false);
              deleteLast();
            }}
          >
            Delete
          </button>
        </div>
      </Modal>
      {finished && <RoundSummary set={set} aCases={aCases} edits={edits} round={finished} reveal={reveal} onAgain={again} onBack={onBack} />}
    </div>
  );
}

/** End of an "each case once" round: every case with its time, slowest first. */
function RoundSummary({ set, aCases, edits, round, reveal, onAgain, onBack }: { set: AlgSet; aCases: AlgCase[]; edits: Edits; round: Round; reveal: ReactNode; onAgain: (aNames: readonly string[]) => void; onBack: () => void }) {
  const nDp = usePrecision();
  const aRows = roundSummary(round);
  const nMean = aRows.reduce((n, r) => n + r.n, 0) / Math.max(1, aRows.length);
  const N_SLOWEST = 5;
  return (
    <div className="absolute inset-0 z-10 flex flex-col bg-bg" data-testid="alg-summary">
      <div className="mx-auto flex min-h-0 w-full max-w-xl flex-1 flex-col gap-2 overflow-y-auto px-4 pt-3 pb-4">
        <h2 className="text-xl font-bold">Round done</h2>
        <p className="text-sm text-muted">
          {aRows.length} {aRows.length === 1 ? "case" : "cases"} &middot; mean {formatAverageMs(nMean, nDp)}
        </p>
        {reveal}
        <p className="pt-2 text-[13px] font-medium text-muted">SLOWEST FIRST</p>
        {aRows.map((r) => {
          const c = aCases.find((x) => x.sName === r.s);
          return (
            <div key={r.s} className="flex items-center gap-3 rounded-xl bg-surface p-2" data-testid="alg-summary-row">
              {c && <CaseDiagram set={set} c={c} nSize={40} sAlg={algOf(edits, set, c)} />}
              <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2">
                <b>{c ? caseLabel(set, c) : r.s}</b>
                {c && <GroupTag set={set} c={c} />}
              </span>
              <span className="font-mono font-semibold">{formatMs(r.n, nDp)}</span>
            </div>
          );
        })}
      </div>
      <footer className="mx-auto flex w-full max-w-xl shrink-0 flex-col gap-2 border-t border-surface-2 px-4 pt-2 pb-[calc(env(safe-area-inset-bottom)+12px)]">
        <div className="flex gap-2">
          <button type="button" className="flex-1 rounded-xl bg-surface-2 py-3 font-semibold" onClick={onBack}>
            Cases
          </button>
          {aRows.length > N_SLOWEST && (
            <button type="button" className="flex-1 rounded-xl bg-surface-2 py-3 font-semibold" onClick={() => onAgain(aRows.slice(0, N_SLOWEST).map((r) => r.s))}>
              Slowest {N_SLOWEST} again
            </button>
          )}
          <button type="button" className="flex-1 rounded-xl bg-accent py-3 font-semibold text-white" onClick={() => onAgain(aRows.map((r) => r.s))}>
            Again
          </button>
        </div>
      </footer>
    </div>
  );
}
