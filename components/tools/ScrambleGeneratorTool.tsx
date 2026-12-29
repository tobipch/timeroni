"use client";
import { ScrambleText } from "@/components/ScrambleText";
import { useEffect, useRef, useState } from "react";
import { StackIcon } from "@/components/Icons";
import { PuzzleSelect, ToolHeader } from "@/components/tools/ToolHeader";
import { generateBatch, parseScrambleCount, scramblesShareText } from "@/lib/scramble/batch";
import { generateScramble } from "@/lib/scramble/cubing";
import { S_DEFAULT_RELAY } from "@/lib/scramble/relay";
import { scrambleTypesFor } from "@/lib/scramble/scrambleTypes";

const A_RELAYS = scrambleTypesFor("relay");
const A_RELAY_GROUPS = [...new Set(A_RELAYS.map((t) => t.group))];

type Run = { status: "idle" } | { status: "running"; nDone: number } | { status: "done"; aScrambles: string[] } | { status: "error"; sMessage: string };

/**
 * CubeTime's "Scramble Generator": up to 5000 scrambles of one puzzle, progress bar, then
 * "Success!", Share and the numbered list. Closing cancels a running generation.
 */
export function ScrambleGeneratorTool({ onClose }: { onClose: () => void }) {
  const [sEvent, setEvent] = useState("333");
  const [sRelay, setRelay] = useState<string>(S_DEFAULT_RELAY);
  const [nCount, setCount] = useState<number | null>(null);
  const [run, setRun] = useState<Run>({ status: "idle" });
  const [sStatus, setStatus] = useState<string | null>(null);
  const bCancelledRef = useRef(false);

  useEffect(
    () => () => {
      bCancelledRef.current = true;
    },
    [],
  );

  const bStarted = run.status !== "idle";

  const start = (nTotal: number) => {
    setRun({ status: "running", nDone: 0 });
    // Only the count is rendered while generating (the list appears at the end, as in CubeTime).
    generateBatch(generateScramble, sEvent === "relay" ? `relay:${sRelay}` : sEvent, nTotal, (_s, nDone) => setRun({ status: "running", nDone }), () => bCancelledRef.current).then(
      (aScrambles) => {
        if (!bCancelledRef.current) setRun({ status: "done", aScrambles });
      },
      (error: unknown) => {
        if (!bCancelledRef.current) setRun({ status: "error", sMessage: error instanceof Error ? error.message : String(error) });
      },
    );
  };

  const share = async (aScrambles: string[]) => {
    const sText = scramblesShareText(aScrambles);
    try {
      if (typeof navigator.share === "function") await navigator.share({ text: sText });
      else {
        await navigator.clipboard.writeText(sText);
        setStatus("Copied.");
      }
    } catch (error: unknown) {
      // Closing the share sheet rejects with AbortError: nothing to report.
      if (!(error instanceof DOMException && error.name === "AbortError")) {
        setStatus(`Share failed: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
  };

  const nDone = run.status === "running" ? run.nDone : run.status === "done" ? run.aScrambles.length : 0;

  const sRelayNote = A_RELAYS.find((t) => t.id === sRelay)?.sNote;

  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-bg" data-testid="scramble-generator">
      <ToolHeader
        sName="Scramble Generator"
        icon={<StackIcon />}
        onClose={() => {
          bCancelledRef.current = true;
          onClose();
        }}
      >
        <PuzzleSelect sValue={sEvent} onChange={setEvent} bDisabled={bStarted} />
      </ToolHeader>
      <div className="flex min-h-0 flex-1 flex-col gap-3 p-4 pb-[calc(env(safe-area-inset-bottom)+16px)]">
        {sEvent === "relay" && (
          <div>
            <select
              aria-label="Relay type"
              className="h-[35px] w-full rounded-md bg-indent-1 px-3 text-base disabled:text-muted"
              value={sRelay}
              disabled={bStarted}
              onChange={(e) => setRelay(e.target.value)}
            >
              {A_RELAY_GROUPS.map((sGroup) => (
                <optgroup key={sGroup} label={sGroup}>
                  {A_RELAYS.filter((t) => t.group === sGroup).map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
            {sRelayNote && <p className="mt-1 px-3 text-xs text-balance text-muted">{sRelayNote}</p>}
          </div>
        )}
        <div className="flex gap-2">
          <input
            aria-label="Number of scrambles"
            placeholder="Number of Scrambles..."
            inputMode="numeric"
            autoComplete="off"
            className="h-[35px] min-w-0 flex-1 rounded-md bg-indent-1 px-3 disabled:text-muted"
            disabled={bStarted}
            value={nCount === null ? "" : String(nCount)}
            onChange={(e) => setCount(parseScrambleCount(e.target.value, nCount))}
          />
          {nCount !== null && nCount > 0 && !bStarted && (
            <button type="button" className="h-[35px] rounded-md bg-accent px-4 font-semibold text-white" onClick={() => start(nCount)}>
              Generate!
            </button>
          )}
        </div>
        {nCount !== null && nDone >= 1 && (
          <div
            role="progressbar"
            aria-label="Progress"
            aria-valuemin={0}
            aria-valuemax={nCount}
            aria-valuenow={nDone}
            className="h-1 w-full overflow-hidden rounded-full bg-indent-1"
            data-testid="generator-progress"
          >
            <div className="h-full rounded-full bg-accent" style={{ width: `${(100 * nDone) / Math.max(1, nCount)}%` }} />
          </div>
        )}
        {run.status === "error" && (
          <p role="alert" className="text-holding">
            Scramble failed: {run.sMessage}
          </p>
        )}
        {run.status === "done" && (
          <>
            <p className="font-semibold text-accent-text">Success!</p>
            <button type="button" className="h-[35px] rounded-md bg-surface-2 px-4 font-semibold text-accent-text" onClick={() => void share(run.aScrambles)}>
              Share
            </button>
            {sStatus && (
              <p role="status" className="text-sm text-muted">
                {sStatus}
              </p>
            )}
            <ol className="min-h-0 flex-1 overflow-y-auto rounded-lg bg-surface-2 p-3" data-testid="generated-scrambles">
              {run.aScrambles.map((sScramble, i) => (
                <li key={i} className="flex items-start gap-2 pb-1.5">
                  <span className="shrink-0 pt-px text-sm font-semibold text-accent-text">{i + 1}.</span>
                  <span className="font-mono text-[17px] font-medium break-words select-text">
                    {/* Page and list padding plus a number of up to four digits, so Megaminx lines never scroll sideways. */}
                    <ScrambleText sScramble={sScramble} sWidth="(min(100vw, 48rem) - 6.75rem)" />
                  </span>
                </li>
              ))}
            </ol>
          </>
        )}
      </div>
    </div>
  );
}
