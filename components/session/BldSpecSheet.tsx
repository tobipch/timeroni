"use client";
import { useSyncExternalStore } from "react";
import { Modal } from "@/components/Modal";
import {
  A_BUFFER_STATES,
  A_CORNER_NAMES,
  A_EDGE_NAMES,
  countBldStates,
  defaultBldSpec,
  type BldPieceSpec,
  type BldSpec,
  type BufferState,
} from "@/lib/scramble/bldScrambles";
import { getServerSettings, getSettings, subscribeSettings, updateSettings } from "@/lib/settings/settings";

const M_BUFFER_LABELS: Record<BufferState, string> = {
  any: "any",
  ok: "solved",
  twisted: "twisted in place",
  moved: "in a cycle",
  notok: "not solved",
  oktwisted: "solved or twisted",
  okmoved: "solved or in a cycle",
};

/** csTimer's limits: twists, extra cycles, targets. */
const M_MAX = { corners: { nFlips: 7, nCycles: 3, nCodes: 10 }, edges: { nFlips: 11, nCycles: 5, nCodes: 16 } } as const;

const S_SELECT = "rounded-md bg-surface px-2 py-1.5";

function RangeRow({ sLabel, a, nMax, onChange }: { sLabel: string; a: readonly [number, number]; nMax: number; onChange: (a: [number, number]) => void }) {
  const options = Array.from({ length: nMax + 1 }, (_, i) => (
    <option key={i} value={i}>
      {i}
    </option>
  ));
  return (
    <div className="flex items-center justify-between gap-2 py-1">
      <span>{sLabel}</span>
      <span className="flex items-center gap-1.5">
        <select aria-label={`${sLabel} from`} className={S_SELECT} value={a[0]} onChange={(e) => onChange([Number(e.target.value), Math.max(a[1], Number(e.target.value))])}>
          {options}
        </select>
        <span className="text-muted">to</span>
        <select aria-label={`${sLabel} to`} className={S_SELECT} value={a[1]} onChange={(e) => onChange([Math.min(a[0], Number(e.target.value)), Number(e.target.value)])}>
          {options}
        </select>
      </span>
    </div>
  );
}

function PieceCard({ sKind, piece, onChange }: { sKind: "corners" | "edges"; piece: BldPieceSpec; onChange: (piece: BldPieceSpec) => void }) {
  const aNames: readonly string[] = sKind === "corners" ? A_CORNER_NAMES : A_EDGE_NAMES;
  const max = M_MAX[sKind];
  const sTitle = sKind === "corners" ? "Corners" : "Edges";
  const sTwist = sKind === "corners" ? "Twisted in place" : "Flipped in place";
  const set = (patch: Partial<BldPieceSpec>) => onChange({ ...piece, ...patch });
  // A tap cycles a piece: free -> solved -> twisted -> free.
  const cycle = (n: number) => {
    if (piece.aSolved.includes(n)) set({ aSolved: piece.aSolved.filter((x) => x !== n), aTwisted: [...piece.aTwisted, n] });
    else if (piece.aTwisted.includes(n)) set({ aTwisted: piece.aTwisted.filter((x) => x !== n) });
    else set({ aSolved: [...piece.aSolved, n] });
  };
  const solved = () => set({ buffer: "ok", aSolved: [], aTwisted: [], aFlips: [0, 0], aCycles: [0, 0], aCodes: [0, 0] });
  const any = () => set({ buffer: "any", aSolved: [], aTwisted: [], aFlips: [0, max.nFlips], aCycles: [0, max.nCycles], aCodes: [0, max.nCodes] });

  return (
    <section className="rounded-lg bg-surface-2 px-3 py-2" aria-label={sTitle} data-testid={`bld-${sKind}`}>
      <div className="mb-1 flex items-center justify-between">
        <h3 className="font-semibold">{sTitle}</h3>
        <span className="flex gap-1.5">
          <button type="button" className="rounded-full bg-surface px-3 py-1 text-sm text-accent-text" onClick={solved}>
            All solved
          </button>
          <button type="button" className="rounded-full bg-surface px-3 py-1 text-sm text-accent-text" onClick={any}>
            Any
          </button>
        </span>
      </div>
      <div className="flex items-center justify-between gap-2 py-1">
        <span>Buffer</span>
        <span className="flex items-center gap-1.5">
          <select aria-label={`${sTitle} buffer`} className={S_SELECT} value={piece.nBuffer} onChange={(e) => set({ nBuffer: Number(e.target.value) })}>
            {aNames.map((s, i) => (
              <option key={s} value={i}>
                {s}
              </option>
            ))}
          </select>
          <select aria-label={`${sTitle} buffer state`} className={S_SELECT} value={piece.buffer} onChange={(e) => set({ buffer: e.target.value as BufferState })}>
            {A_BUFFER_STATES.map((s) => (
              <option key={s} value={s}>
                {M_BUFFER_LABELS[s]}
              </option>
            ))}
          </select>
        </span>
      </div>
      <p className="mt-1 text-xs text-muted">Fixed pieces: tap once = solved, twice = {sKind === "corners" ? "twisted" : "flipped"} in place.</p>
      <div className="mt-1 flex flex-wrap gap-1.5" role="group" aria-label={`${sTitle} fixed pieces`}>
        {aNames.map((s, i) => {
          const bBuffer = i === piece.nBuffer;
          const state = piece.aTwisted.includes(i) ? "twisted" : piece.aSolved.includes(i) ? "solved" : "free";
          return (
            <button
              key={s}
              type="button"
              disabled={bBuffer}
              aria-label={`${s}: ${bBuffer ? "buffer" : state}`}
              className={`min-w-[3.25rem] rounded-md px-2 py-1 font-mono text-sm disabled:opacity-40 ${
                state === "solved" ? "bg-ready font-semibold text-black" : state === "twisted" ? "bg-warn-12 font-semibold text-black" : "bg-surface"
              }`}
              onClick={() => cycle(i)}
            >
              {s}
              {state === "twisted" ? "+" : ""}
            </button>
          );
        })}
      </div>
      <RangeRow sLabel={sTwist} a={piece.aFlips} nMax={max.nFlips} onChange={(a) => set({ aFlips: a })} />
      <RangeRow sLabel="Extra cycles" a={piece.aCycles} nMax={max.nCycles} onChange={(a) => set({ aCycles: a })} />
      <RangeRow sLabel="Targets" a={piece.aCodes} nMax={max.nCodes} onChange={(a) => set({ aCodes: a })} />
    </section>
  );
}

function formatShare(nProbability: number): string {
  if (nProbability === 0) return "0";
  if (nProbability >= 0.001) return `${(nProbability * 100).toFixed(nProbability >= 0.1 ? 1 : 3)} %`;
  return `${(nProbability * 100).toExponential(2)} %`;
}

/**
 * "BLD helper" (csTimer's tool, user request): the conditions of the BLD helper scramble type. Changes
 * apply at once (global setting, synced); the queue refills because its key carries the conditions.
 */
export function BldSpecSheet({ bOpen, onClose }: { bOpen: boolean; onClose: () => void }) {
  const settings = useSyncExternalStore(subscribeSettings, getSettings, getServerSettings);
  const spec = settings.bldScrambleSpec;
  const save = (next: BldSpec) => updateSettings({ bldScrambleSpec: next });
  const { nStates, nProbability } = countBldStates(spec);
  const example: BldSpec = {
    corners: { ...defaultBldSpec.corners, aSolved: [2], aTwisted: [4] },
    edges: { ...defaultBldSpec.edges, aSolved: [5], aTwisted: [4] },
    parity: "even",
  };

  return (
    <Modal sTitle="BLD helper" bOpen={bOpen} onClose={onClose}>
      <div className="flex max-h-[75vh] flex-col gap-3 overflow-y-auto overscroll-contain *:shrink-0" data-testid="bld-spec-sheet">
        <p className={`text-sm ${nStates === 0 ? "font-semibold text-holding" : "text-muted"}`} role="status" data-testid="bld-count">
          {nStates === 0 ? "No cube state meets these conditions." : `Matching states: ${nStates.toExponential(3)} (${formatShare(nProbability)} of all)`}
        </p>
        <div className="flex items-center justify-between gap-2">
          <span>Parity</span>
          <span className="flex gap-1" role="group" aria-label="Parity">
            {(["any", "even", "odd"] as const).map((p) => (
              <button
                key={p}
                type="button"
                aria-pressed={spec.parity === p}
                className={`rounded-full px-3 py-1 text-sm ${spec.parity === p ? "bg-accent font-semibold text-white" : "bg-surface-2"}`}
                onClick={() => save({ ...spec, parity: p })}
              >
                {p}
              </button>
            ))}
          </span>
        </div>
        <PieceCard sKind="corners" piece={spec.corners} onChange={(corners) => save({ ...spec, corners })} />
        <PieceCard sKind="edges" piece={spec.edges} onChange={(edges) => save({ ...spec, edges })} />
        <div className="flex gap-2">
          <button type="button" className="flex-1 rounded-lg bg-surface-2 px-3 py-2 text-accent-text" onClick={() => save(defaultBldSpec)}>
            Reset
          </button>
          <button type="button" className="flex-1 rounded-lg bg-surface-2 px-3 py-2 text-accent-text" onClick={() => save(example)}>
            Example
          </button>
          <button type="button" className="flex-1 rounded-lg bg-accent px-3 py-2 font-semibold text-white" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </Modal>
  );
}
