"use client";
import { useState } from "react";
import { CircleCheckIcon, CircleXIcon, FunctionIcon, PencilIcon, RestartIcon, TrashIcon } from "@/components/Icons";
import { ToolHeader } from "@/components/tools/ToolHeader";
import { usePrecision } from "@/lib/settings/settings";
import type { TimedResult } from "@/lib/stats/average";
import { calculatorResult, clampCalculatorCount, trimmedIndices, type CalculatorKind } from "@/lib/stats/calculator";
import { formatStat } from "@/lib/stats/format";
import { parseManualTime } from "@/lib/timer/manualEntry";
import { formatResult, type Penalty } from "@/lib/timer/time";

const S_ICON_BUTTON = "flex h-[35px] w-[35px] items-center justify-center";

/**
 * CubeTime's "Calculator" tool: Average or Mean of N typed times. Each time has an edit menu
 * (+2, DNF, OK, delete, edit); trimmed times are in parentheses; "Start Over" clears.
 */
export function CalculatorTool({ onClose }: { onClose: () => void }) {
  const nDp = usePrecision();
  const [kind, setKind] = useState<CalculatorKind>("average");
  const [sCount, setCountText] = useState("5");
  const [aSolves, setSolves] = useState<TimedResult[]>([]);
  const [sDraft, setDraft] = useState("");
  const [bInvalid, setInvalid] = useState(false);
  const [nMenuIndex, setMenuIndex] = useState<number | null>(null);
  const [nEditIndex, setEditIndex] = useState<number | null>(null);

  const nCount = clampCalculatorCount(kind, Number(sCount));
  const nResult = calculatorResult(kind, aSolves, nCount);
  const trimmed = trimmedIndices(kind, aSolves, nCount);
  const bEntering = aSolves.length < nCount || nEditIndex !== null;

  const setPenalty = (nIndex: number, penalty: Penalty) => {
    setSolves(aSolves.map((s, i) => (i === nIndex ? { ...s, penalty } : s)));
    setMenuIndex(null);
  };

  const submit = () => {
    const parsed = parseManualTime(sDraft);
    if (!parsed) {
      setInvalid(true);
      return;
    }
    if (nEditIndex !== null) {
      // As in CubeTime, editing changes the time; the penalty stays unless one was typed.
      setSolves(aSolves.map((s, i) => (i === nEditIndex ? { timeMs: parsed.nTimeMs, penalty: parsed.penalty === "none" ? s.penalty : parsed.penalty } : s)));
      setEditIndex(null);
    } else {
      setSolves([...aSolves, { timeMs: parsed.nTimeMs, penalty: parsed.penalty }]);
    }
    setDraft("");
    setInvalid(false);
  };

  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-bg" data-testid="calculator">
      <ToolHeader sName="Calculator" icon={<FunctionIcon />} onClose={onClose}>
        <select aria-label="Calculator type" className="bg-transparent text-[15px] text-accent-text" value={kind} onChange={(e) => setKind(e.target.value as CalculatorKind)}>
          <option value="average">Average</option>
          <option value="mean">Mean</option>
        </select>
        <input
          aria-label="Number of solves"
          inputMode="numeric"
          autoComplete="off"
          className="ml-1 w-12 bg-transparent pr-2 text-accent-text"
          value={sCount}
          onChange={(e) => setCountText(e.target.value.replace(/\D/g, ""))}
          onBlur={() => setCountText(String(nCount))}
        />
      </ToolHeader>

      <div className="flex min-h-0 flex-1 flex-col items-center gap-4 overflow-y-auto p-4 pb-[calc(env(safe-area-inset-bottom)+16px)]">
        {aSolves.length > 0 && (
          <ol className="flex w-full flex-col gap-2 rounded-lg bg-surface-2 p-2.5" aria-label="Times">
            {aSolves.map((solve, i) => {
              const sTime = formatResult(solve.timeMs, solve.penalty, nDp);
              const bMenu = nMenuIndex === i;
              return (
                <li key={i} className="flex items-center justify-between gap-2" data-testid="calculator-solve">
                  <span className={`font-semibold ${trimmed.has(i) ? "text-muted" : ""}`}>{trimmed.has(i) ? `(${sTime})` : sTime}</span>
                  <div className="flex h-[35px] items-center rounded-md bg-surface px-0.5">
                    {bMenu && (
                      <>
                        <button type="button" aria-label="+2" className={`${S_ICON_BUTTON} font-mono text-[17px] font-bold`} onClick={() => setPenalty(i, "plus2")}>
                          +2
                        </button>
                        <button type="button" aria-label="DNF" className={S_ICON_BUTTON} onClick={() => setPenalty(i, "dnf")}>
                          <CircleXIcon />
                        </button>
                        <button type="button" aria-label="OK" className={S_ICON_BUTTON} onClick={() => setPenalty(i, "none")}>
                          <CircleCheckIcon />
                        </button>
                        <span aria-hidden="true" className="mx-1 h-5 w-px bg-muted/40" />
                        <button
                          type="button"
                          aria-label="Delete time"
                          className={`${S_ICON_BUTTON} text-holding`}
                          onClick={() => {
                            setSolves(aSolves.filter((_s, j) => j !== i));
                            setMenuIndex(null);
                            setEditIndex(null);
                          }}
                        >
                          <TrashIcon />
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      aria-label={bMenu ? `Edit time ${i + 1}` : `Options for time ${i + 1}`}
                      aria-expanded={bMenu}
                      className={S_ICON_BUTTON}
                      onClick={() => {
                        if (bMenu) {
                          setEditIndex(i);
                          setMenuIndex(null);
                          setDraft("");
                        } else setMenuIndex(i);
                      }}
                    >
                      <PencilIcon />
                    </button>
                  </div>
                </li>
              );
            })}
          </ol>
        )}

        <div className="flex w-[min(50%,300px)] min-w-56 flex-col items-center gap-1.5 rounded-lg bg-surface px-2.5 pt-2.5 pb-2.5 shadow">
          {nEditIndex !== null ? (
            <p className="text-[15px] font-semibold">EDITING SOLVE {nEditIndex + 1}</p>
          ) : aSolves.length < nCount ? (
            <p className="text-[15px] font-semibold">SOLVE {aSolves.length + 1}</p>
          ) : (
            <p className="text-[28px] font-bold" data-testid="calculator-result">
              = {formatStat(nResult, nDp)}
            </p>
          )}
          {bEntering ? (
            <form
              className="flex w-full flex-col gap-1.5"
              onSubmit={(e) => {
                e.preventDefault();
                submit();
              }}
            >
              <input
                aria-label="Time"
                inputMode="decimal"
                autoComplete="off"
                placeholder="0.00"
                className="w-full rounded-md bg-indent-1 py-1.5 text-center font-mono text-xl font-semibold select-text aria-invalid:text-holding"
                aria-invalid={bInvalid}
                value={sDraft}
                onChange={(e) => {
                  setDraft(e.target.value);
                  setInvalid(false);
                }}
              />
              <div className="flex justify-between">
                {nEditIndex !== null ? (
                  <button
                    type="button"
                    className="px-2 font-semibold text-muted"
                    onClick={() => {
                      setEditIndex(null);
                      setDraft("");
                      setInvalid(false);
                    }}
                  >
                    Cancel
                  </button>
                ) : (
                  <span />
                )}
                <button type="submit" disabled={sDraft.trim() === ""} className="px-2 font-semibold text-accent-text disabled:opacity-40">
                  Done
                </button>
              </div>
            </form>
          ) : (
            <button
              type="button"
              className="flex h-[35px] w-full items-center justify-center gap-1.5 rounded-md bg-accent font-semibold text-white"
              onClick={() => {
                setSolves([]);
                setMenuIndex(null);
              }}
            >
              <RestartIcon />
              Start Over
            </button>
          )}
          {bInvalid && (
            <p role="alert" className="text-center text-sm text-holding">
              Not a valid time. Use 1234, 12.34, 1:23.45, 12.34+ or DNF.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
