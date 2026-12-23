"use client";
import { useRouter } from "next/navigation";
import { ScrambleText } from "@/components/ScrambleText";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type RefObject } from "react";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { CheckIcon, ChevronRightIcon, CopyIcon } from "@/components/Icons";
import { PuzzleIcon } from "@/components/PuzzleIcon";
import { Modal } from "@/components/Modal";
import type { AverageRef } from "@/components/stats/StatsDetail";
import { ScramblePreview } from "@/components/timer/ScramblePreview";
import { getDataStore, useData } from "@/lib/data/client";
import { N_COMMENT_MAX, type Solve } from "@/lib/db/schema";
import { saveFiles, ShareNeedsTapError, type SaveResult } from "@/lib/platform/saveFiles";
import { loadTwisty } from "@/lib/scramble/cubing";
import { getEvent } from "@/lib/scramble/events";
import { requestRedo } from "@/lib/scramble/redo";
import { getServerSettings, getSettings, subscribeSettings } from "@/lib/settings/settings";
import { renderSolveCard } from "@/lib/share/solveImage";
import { DNF, effectiveMs } from "@/lib/stats/average";
import { parseStat, sessionStats, statLabel, windowStatAt } from "@/lib/stats/customAverages";
import { sessionData } from "@/lib/stats/sessionCache";
import { solveShareText } from "@/lib/stats/shareText";
import { fasterThanPercent, prRanks } from "@/lib/stats/timeGroups";
import { formatMs, type Penalty, type Precision } from "@/lib/timer/time";
import { formatStat, precisionFor, solveText } from "@/lib/stats/format";
import { multiPoints, isMultiDnf } from "@/lib/stats/multi";

interface Props {
  solve: Solve | null;
  onClose: () => void;
  onDeleted: (sId: string) => void;
  /** Tap on an average box: opens the Stats Detail of that window (the sheet closes first). */
  onOpenAverage?: (average: AverageRef) => void;
}

/** CubeTime's "Time Detail" sheet. */
export function SolveDetail({ solve, onClose, onDeleted, onOpenAverage }: Props) {
  // Pending comment edit; saved however the sheet is closed (Done, Escape, backdrop).
  const commitRef = useRef<(() => void) | null>(null);
  const close = () => {
    commitRef.current?.();
    onClose();
  };
  const openAverage = onOpenAverage
    ? (average: AverageRef) => {
        commitRef.current?.();
        onOpenAverage(average);
      }
    : undefined;
  return (
    <Modal sTitle="Time Detail" bOpen={solve !== null} onClose={close}>
      {solve && <DetailBody key={solve.id} solve={solve} commitRef={commitRef} onClose={close} onDeleted={onDeleted} onOpenAverage={openAverage} />}
    </Modal>
  );
}

/** "12.345" for today's solves shows the clock time, older ones the date (as in CubeTime). */
function formatWhen(nMs: number): string {
  const date = new Date(nMs);
  const bToday = date.toDateString() === new Date().toDateString();
  return bToday ? date.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" }) : date.toLocaleDateString();
}

function phaseRows(solve: Solve, nDp: Precision): { sSplit: string; sCumulative: string }[] {
  const aPhases = solve.phasesMs;
  if (!aPhases || aPhases.length < 2) return [];
  return aPhases.map((nEnd, i) => ({ sSplit: formatMs(nEnd - (aPhases[i - 1] ?? 0), nDp), sCumulative: formatMs(nEnd, nDp) }));
}

interface BodyProps extends Omit<Props, "solve"> {
  solve: Solve;
  commitRef: RefObject<(() => void) | null>;
}

interface AverageBox {
  sId: string;
  nValueMs: number;
  /** Set for ao / mo: opens the Stats Detail of the window ending at this solve. */
  ref: AverageRef | null;
}

/** What the solve meant in its session: share of slower solves, PR rank, averages then (Tobi's redesign 2026-12-17). */
interface SolveContext {
  nFasterThan: number | null;
  nPrRank: number | null;
  aAverages: AverageBox[];
}

const N_NO_CONTEXT: SolveContext = { nFasterThan: null, nPrRank: null, aAverages: [] };

function solveContext(sSolveId: string, aOldestFirst: readonly Solve[], aStatIds: readonly string[]): SolveContext {
  const nIndex = aOldestFirst.findIndex((s) => s.id === sSolveId);
  const current = aOldestFirst[nIndex];
  if (!current) return N_NO_CONTEXT;
  const aValues = aOldestFirst.map(effectiveMs);
  const aAverages: AverageBox[] = [];
  for (const sId of aStatIds) {
    const spec = parseStat(sId);
    if (!spec || !("nSize" in spec)) continue;
    const nValue = windowStatAt(spec, aOldestFirst, nIndex);
    if (nValue === null) continue;
    const bLink = spec.kind === "ao" || spec.kind === "mo";
    aAverages.push({
      sId,
      nValueMs: nValue,
      ref: bLink ? { sName: statLabel(sId), nValueMs: nValue, nEnd: nIndex, nSize: spec.nSize, bMean: spec.kind === "mo" } : null,
    });
  }
  return {
    nFasterThan: fasterThanPercent(aValues[nIndex] ?? DNF, aValues),
    nPrRank: prRanks(aOldestFirst, effectiveMs).get(current) ?? null,
    aAverages,
  };
}

/** "Faster than 76 % of your solves"; the ends in words ("Faster than 0 %" reads like an error). */
function fasterText(nPercent: number): string {
  if (nPercent === 100) return "Your fastest solve";
  if (nPercent === 0) return "Your slowest solve";
  return `Faster than ${nPercent} % of your solves`;
}

/** The drawing for the share image: the puzzle's own SVG (cubing.js keeps its drawing in a closed shadow root). */
async function drawingSvg(sPuzzle: string, sScramble: string, elPreview: HTMLElement | null): Promise<string | null> {
  // A relay's grid of puzzles is too small on the card: the text says it all.
  if (sPuzzle === "relay") return null;
  const elOwn = elPreview?.querySelector("svg");
  if (elOwn) return new XMLSerializer().serializeToString(elOwn);
  try {
    return await (await loadTwisty()).scrambleSvg(sPuzzle, sScramble);
  } catch (error: unknown) {
    // The image is still useful without the drawing.
    console.warn(error);
    return null;
  }
}

const S_CARD = "rounded-lg bg-surface-2 p-3";
const S_ACTION = "flex-1 rounded-lg bg-surface-2 px-3 py-2.5 text-sm font-semibold";
const S_PENALTY = "flex h-9 flex-1 items-center justify-center rounded-md text-sm font-semibold aria-pressed:bg-surface";

function DetailBody({ solve, commitRef, onClose, onDeleted, onOpenAverage }: BodyProps) {
  const settings = useSyncExternalStore(subscribeSettings, getSettings, getServerSettings);
  const nDp = precisionFor(solve.event, settings.nTimesDp);
  const data = useData();
  const router = useRouter();
  const [sComment, setComment] = useState(solve.comment ?? "");
  const [sStatus, setStatus] = useState<string | null>(null);
  const [bCopied, setCopied] = useState(false);
  const [bConfirm, setConfirm] = useState(false);
  const elPreviewRef = useRef<HTMLDivElement>(null);
  const event = getEvent(solve.event);
  const session = data.sessions.find((s) => s.id === solve.sessionId) ?? null;
  const aTargets = data.sessions.filter((s) => s.id !== solve.sessionId && s.event === solve.event && s.type !== "compsim");
  const aPhases = phaseRows(solve, nDp);
  const sTime = solveText(solve, nDp);
  const bActive = data.activeSession !== null && data.activeSession.id === solve.sessionId;

  // Only the active session's solves are in memory; comp sim and MultiBLD have their own results.
  const bContext = bActive && data.bSolvesComplete && !solve.multi && session?.type !== "compsim";
  const sStatIds = sessionStats(session?.stats, /^\d{3}bf$/.test(solve.event)).join(",");
  const aSessionSolves = data.solves;
  const sSolveId = solve.id;
  const context = useMemo(
    () => (bContext ? solveContext(sSolveId, sessionData(aSessionSolves).aOldestFirst, sStatIds.split(",")) : N_NO_CONTEXT),
    [bContext, sSolveId, aSessionSolves, sStatIds],
  );
  const bRedo = bActive && solve.scramble !== "" && !solve.multi && session?.type !== "timeronly";

  useEffect(() => {
    commitRef.current = () => {
      if (sComment.trim() !== (solve.comment ?? "")) void getDataStore().setComment(solve.id, sComment);
    };
    return () => {
      commitRef.current = null;
    };
  }, [commitRef, sComment, solve.comment, solve.id]);

  // The toast at the top goes away by itself.
  useEffect(() => {
    if (!sStatus) return;
    const nTimer = window.setTimeout(() => setStatus(null), 2500);
    return () => window.clearTimeout(nTimer);
  }, [sStatus]);
  useEffect(() => {
    if (!bCopied) return;
    const nTimer = window.setTimeout(() => setCopied(false), 1500);
    return () => window.clearTimeout(nTimer);
  }, [bCopied]);

  const setPenalty = (penalty: Penalty) => void getDataStore().setPenalty(solve.id, penalty);
  const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));
  const copyScramble = async () => {
    try {
      await navigator.clipboard.writeText(solve.scramble);
      setCopied(true);
      setStatus("Scramble copied");
    } catch (error: unknown) {
      setStatus(`Copy failed: ${errorText(error)}`);
    }
  };
  const copySolve = async () => {
    try {
      await navigator.clipboard.writeText(solveShareText(sTime, solve.scramble, aPhases, sComment));
      setStatus("Copied.");
    } catch (error: unknown) {
      setStatus(`Copy failed: ${errorText(error)}`);
    }
  };
  // The image is ready but the share sheet needed a fresh tap (iOS): the next tap shares it at once.
  const readyShareRef = useRef<(() => Promise<SaveResult>) | null>(null);
  const shareSolve = async () => {
    const ready = readyShareRef.current;
    readyShareRef.current = null;
    try {
      if (ready) {
        await ready();
        return;
      }
      const sAccent = getComputedStyle(document.documentElement).getPropertyValue("--color-accent-text").trim() || "#5f82ec";
      const png = await renderSolveCard(
        {
          sEvent: event.name,
          sDate: new Date(solve.createdAt).toLocaleString(undefined, { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }),
          sTime,
          sPr: context.nPrRank === null ? null : `PR ${context.nPrRank}`,
          // MultiBLD: the points instead of averages, and no scrambles (one per cube would fill the card).
          aAverages: solve.multi
            ? isMultiDnf(solve.multi)
              ? []
              : [{ sLabel: "points", sValue: String(multiPoints(solve.multi)) }]
            : context.aAverages.map((a) => ({ sLabel: a.sId, sValue: formatStat(a.nValueMs, nDp) })),
          sScramble: solve.multi ? "" : solve.scramble,
          sDrawingSvg: solve.scramble && !solve.multi ? await drawingSvg(event.puzzle, solve.scramble, elPreviewRef.current) : null,
          sFooter: location.host,
        },
        sAccent,
      );
      await saveFiles([{ sName: `timeroni-${sTime.replace(/[^\w.+-]/g, "_")}.png`, sMime: "image/png", data: png }]);
    } catch (error: unknown) {
      if (error instanceof ShareNeedsTapError) {
        readyShareRef.current = error.share;
        setStatus("Image ready: tap Share Solve again.");
        return;
      }
      setStatus(`Share failed: ${errorText(error)}`);
    }
  };
  const redo = () => {
    requestRedo(solve.sessionId, solve.scramble);
    onClose();
    router.push("/");
  };
  const remove = async () => {
    if (await getDataStore().deleteSolves([solve.id])) {
      commitRef.current = null;
      onDeleted(solve.id);
      onClose();
    }
  };

  return (
    <div className="flex max-h-[75vh] flex-col gap-5 overflow-y-auto overscroll-contain *:shrink-0" data-testid="solve-detail">
      {sStatus && (
        <p role="status" className="fixed top-4 left-1/2 z-10 -translate-x-1/2 rounded-full bg-surface px-4 py-2 text-sm font-semibold shadow-lg">
          {sStatus}
        </p>
      )}

      <div>
        <p className="flex items-baseline gap-2">
          <span className="font-mono text-[34px] leading-tight font-bold tabular-nums" data-testid="detail-time">
            {sTime}
          </span>
          {solve.multi ? (
            !isMultiDnf(solve.multi) && <span className="text-lg text-muted" data-testid="detail-points">{multiPoints(solve.multi)} points</span>
          ) : (
            solve.penalty !== "none" && solve.timeMs > 0 && <span className="font-mono text-lg text-muted">({formatMs(solve.timeMs, nDp)})</span>
          )}
        </p>
        <p className="mt-1 text-sm font-medium">
          <PuzzleIcon event={solve.event} nSize={16} sClassName="mr-1 align-[-2px]" />
          {event.name} <span className="text-muted">{"\u00b7"}</span> {formatWhen(solve.createdAt)}
        </p>
        {context.nFasterThan !== null && (
          <p className="mt-1 text-sm text-muted" data-testid="detail-faster">
            {fasterText(context.nFasterThan)}
          </p>
        )}
      </div>

      {/* MultiBLD: the result decides DNF; FMC has no +2 (a move count). */}
      {!solve.multi && (
        <div className="flex gap-1 rounded-lg bg-surface-2 p-1" role="group" aria-label="Penalty">
          <button type="button" aria-label="OK" aria-pressed={solve.penalty === "none"} className={`${S_PENALTY} text-ready`} onClick={() => setPenalty("none")}>
            OK
          </button>
          {solve.event !== "333fm" && (
            <button type="button" aria-label="+2" aria-pressed={solve.penalty === "plus2"} className={`${S_PENALTY} font-mono text-warn-12`} onClick={() => setPenalty("plus2")}>
              +2
            </button>
          )}
          <button type="button" aria-label="DNF" aria-pressed={solve.penalty === "dnf"} className={`${S_PENALTY} text-holding`} onClick={() => setPenalty("dnf")}>
            DNF
          </button>
        </div>
      )}

      {solve.scramble ? (
        <button
          type="button"
          aria-label="Copy scramble"
          className={`${S_CARD} relative w-full pr-9 text-left`}
          onClick={() => void copyScramble()}
          data-testid="detail-scramble"
        >
          {solve.multi ? (
            // MultiBLD: one scramble per cube, numbered and wrapped (fitting each on one line made them tiny).
            <ol className="flex list-inside list-decimal flex-col gap-1.5 font-mono text-[13px] font-semibold break-words marker:text-muted">
              {solve.scramble.split("\n").map((s, i) => (
                <li key={i}>{s}</li>
              ))}
            </ol>
          ) : (
            <span className="@container block font-mono text-[17px] font-semibold break-words whitespace-pre-line">
              <ScrambleText sScramble={solve.scramble} sWidth="100cqi" />
            </span>
          )}
          <span className={`absolute top-3 right-3 ${bCopied ? "text-ready" : "text-muted"}`}>{bCopied ? <CheckIcon /> : <CopyIcon />}</span>
        </button>
      ) : (
        // Timer Only sessions have no scrambles: nothing to say.
        session?.type !== "timeronly" && <p className={`${S_CARD} text-sm text-muted`}>Retrieving scramble failed.</p>
      )}

      {((solve.scramble && !solve.multi) || context.aAverages.length > 0) && (
        <div className="flex items-start justify-between gap-4">
          {solve.scramble && !solve.multi ? (
            <div ref={elPreviewRef} className="h-32 w-40">
              <ErrorBoundary name="Scramble image" bCompact>
                <ScramblePreview puzzle={event.puzzle} scramble={solve.scramble} />
              </ErrorBoundary>
            </div>
          ) : (
            <span />
          )}
          {context.aAverages.length > 0 && (
            <ul className="flex flex-col items-end gap-2" aria-label="Averages" data-testid="detail-averages">
              {context.aAverages.map((average) => {
                const content = (
                  <>
                    <span className="text-xs font-semibold text-muted">{average.sId}</span>
                    <span className="font-mono text-[15px] font-semibold tabular-nums">{formatStat(average.nValueMs, nDp)}</span>
                  </>
                );
                const ref = average.ref;
                return (
                  <li key={average.sId}>
                    {ref && onOpenAverage ? (
                      <button type="button" className="flex items-baseline gap-2 rounded-lg bg-surface-2 px-2.5 py-1.5" onClick={() => onOpenAverage(ref)}>
                        {content}
                        <ChevronRightIcon width="12" height="12" className="self-center text-muted" />
                      </button>
                    ) : (
                      <span className="flex items-baseline gap-2 rounded-lg bg-surface-2 px-2.5 py-1.5">{content}</span>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}

      <div className="flex flex-col gap-2">
        <div className="flex gap-2">
          <button type="button" className={`${S_ACTION} text-accent-text`} onClick={() => void copySolve()}>
            Copy Solve
          </button>
          <button type="button" className={`${S_ACTION} text-accent-text`} onClick={() => void shareSolve()}>
            Share Solve
          </button>
        </div>
        <div className="flex gap-2">
          {bRedo && (
            <button type="button" className={`${S_ACTION} text-accent-text`} onClick={redo}>
              Redo scramble
            </button>
          )}
          <button
            type="button"
            aria-label="Delete Solve"
            className={`${S_ACTION} text-holding`}
            onClick={() => (settings.bPromptDelete ? setConfirm(true) : void remove())}
          >
            Delete
          </button>
        </div>
      </div>
      {bConfirm && (
        <div role="alertdialog" aria-label="Delete solve" className={`${S_CARD} flex flex-col gap-2`}>
          <p className="text-sm">Are you sure you want to delete this solve?</p>
          <div className="flex justify-end gap-2">
            <button type="button" className="rounded-lg px-3 py-1.5 font-semibold" onClick={() => setConfirm(false)}>
              Cancel
            </button>
            <button type="button" className="rounded-lg bg-holding px-3 py-1.5 font-semibold text-white" onClick={() => void remove()}>
              Delete Solve
            </button>
          </div>
        </div>
      )}

      <div className={S_CARD}>
        <h3 className="text-sm font-semibold">SESSION</h3>
        <div className="mt-2 flex items-center justify-between gap-2">
          <span className="truncate">{session?.name ?? "Unknown session name"}</span>
          {aTargets.length > 0 && (
            <select
              aria-label="Move to"
              className="rounded-md bg-surface px-2 py-1 text-base"
              value=""
              onChange={(e) => {
                if (e.target.value) void getDataStore().moveSolves([solve.id], e.target.value).then((bOk) => bOk && onClose());
              }}
            >
              <option value="">Move to...</option>
              {aTargets.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      {aPhases.length > 0 && (
        <div className={S_CARD} data-testid="detail-phases">
          <h3 className="text-sm font-semibold">PHASES</h3>
          <ol className="mt-2 flex flex-col gap-1 font-mono text-sm">
            {aPhases.map((p, i) => (
              <li key={i}>
                {i + 1}: +{p.sSplit} <span className="text-muted">({p.sCumulative})</span>
              </li>
            ))}
          </ol>
        </div>
      )}

      <label className={`${S_CARD} flex flex-col gap-2`}>
        <span className="text-sm font-semibold">COMMENT</span>
        <textarea
          aria-label="Comment"
          rows={3}
          maxLength={N_COMMENT_MAX}
          placeholder="Comment something..."
          className="resize-none bg-transparent text-base select-text"
          value={sComment}
          onChange={(e) => setComment(e.target.value)}
          onBlur={() => commitRef.current?.()}
        />
      </label>

      <button type="button" className="self-end rounded-lg bg-accent px-4 py-2 font-semibold text-white" onClick={onClose}>
        Done
      </button>
    </div>
  );
}
