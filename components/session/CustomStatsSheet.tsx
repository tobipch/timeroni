"use client";
import { useState } from "react";
import { Modal } from "@/components/Modal";
import type { Session } from "@/lib/db/schema";
import { getDataStore } from "@/lib/data/client";
import { N_MAX_CUSTOM_STATS, N_MAX_STAT_SIZE, parseStat, sessionStats, statLabel, statNote, type StatSpec } from "@/lib/stats/customAverages";

const A_PRESETS = ["ao5", "ao12", "ao25", "ao50", "ao100", "ao1000", "mo3", "wo50", "best", "mean"];
/** Weighted of (user request) is offered for every event; the success rate only for BLD. */
const A_BLD_PRESETS = ["success", "wo100"];
const S_ICON_BUTTON = "flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-accent-text disabled:opacity-30";

/**
 * "Customise averages" (user-approved mock-up 3): the session's up to 5 stats with up / down / remove,
 * preset chips (greyed out when already in the list), a field for any AoN / MoN / WoN and a reset
 * to the default. Changes apply at once; Done closes.
 */
export function CustomStatsSheet({ session, nOnTimer, bOpen, onClose }: { session: Session; /** How many of the list the timer card shows. */ nOnTimer: number; bOpen: boolean; onClose: () => void }) {
  const bBld = /^\d{3}bf$/.test(session.event);
  const aIds = sessionStats(session.stats, bBld);
  const [sKind, setKind] = useState<"ao" | "mo" | "wo">("ao");
  const [sSize, setSize] = useState("");
  const [sError, setError] = useState<string | null>(null);
  const bFull = aIds.length >= N_MAX_CUSTOM_STATS;

  const save = (aNext: string[]) => void getDataStore().updateSession(session.id, { stats: aNext });
  const move = (i: number, nBy: number) => {
    const aNext = [...aIds];
    const [sItem] = aNext.splice(i, 1);
    aNext.splice(i + nBy, 0, sItem as string);
    save(aNext);
  };
  const add = (sId: string) => {
    if (bFull || aIds.includes(sId)) return;
    save([...aIds, sId]);
  };
  const addCustom = () => {
    const sId = `${sKind}${Number(sSize)}`;
    if (!parseStat(sId)) {
      setError(`${sKind.toUpperCase()} needs a number from ${sKind === "ao" ? 3 : 2} to ${N_MAX_STAT_SIZE}.`);
      return;
    }
    if (aIds.includes(sId)) {
      setError(`${statLabel(sId)} is already in the list.`);
      return;
    }
    setError(null);
    setSize("");
    add(sId);
  };

  return (
    <Modal sTitle="Customise averages" bOpen={bOpen} onClose={onClose}>
      <div className="flex max-h-[70vh] flex-col gap-3 overflow-y-auto overscroll-contain *:shrink-0" data-testid="custom-stats-sheet">
        <p className="text-sm text-muted">
          For this session &middot; {aIds.length} of {N_MAX_CUSTOM_STATS}. The first {nOnTimer} are on the timer, all of them in Stats.
        </p>
        <ul className="overflow-hidden rounded-lg" aria-label="Shown stats">
          {aIds.map((sId, i) => (
            <li key={sId} className="flex min-h-[48px] items-center gap-2 border-b border-surface bg-surface-2 px-3 last:border-b-0">
              <span className="w-[5.5rem] shrink-0 font-mono font-bold">{statLabel(sId)}</span>
              <span className="min-w-0 flex-1 text-xs leading-tight text-muted">
                {statNote(parseStat(sId) as StatSpec)}
                {i < nOnTimer && <span className="block font-semibold text-accent-text">on the timer</span>}
              </span>
              <button type="button" aria-label={`Move ${statLabel(sId)} up`} className={S_ICON_BUTTON} disabled={i === 0} onClick={() => move(i, -1)}>
                &#8593;
              </button>
              <button type="button" aria-label={`Move ${statLabel(sId)} down`} className={S_ICON_BUTTON} disabled={i === aIds.length - 1} onClick={() => move(i, 1)}>
                &#8595;
              </button>
              <button
                type="button"
                aria-label={`Remove ${statLabel(sId)}`}
                className={`${S_ICON_BUTTON} text-holding`}
                disabled={aIds.length === 1}
                onClick={() => save(aIds.filter((s) => s !== sId))}
              >
                &#10005;
              </button>
            </li>
          ))}
        </ul>

        <h3 className="mt-1 text-xs font-semibold text-muted">ADD</h3>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Presets">
          {[...A_PRESETS, ...(bBld ? A_BLD_PRESETS : [])].map((sId) => (
            <button
              key={sId}
              type="button"
              className="rounded-full bg-surface-2 px-3 py-1.5 font-mono text-sm disabled:opacity-35"
              disabled={bFull || aIds.includes(sId)}
              onClick={() => add(sId)}
            >
              {statLabel(sId)}
            </button>
          ))}
        </div>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            addCustom();
          }}
        >
          <select aria-label="Kind" className="rounded-lg bg-surface-2 px-2" value={sKind} onChange={(e) => setKind(e.target.value as "ao" | "mo" | "wo")} disabled={bFull}>
            <option value="ao">Ao</option>
            <option value="mo">Mo</option>
            <option value="wo">Wo</option>
          </select>
          <input
            aria-label="Number of solves"
            inputMode="numeric"
            placeholder="e.g. 67"
            className="min-w-0 flex-1 rounded-lg bg-surface-2 px-3 py-2 font-mono"
            value={sSize}
            disabled={bFull}
            onChange={(e) => setSize(e.target.value.replace(/\D/g, "").slice(0, 4))}
          />
          <button type="submit" className="rounded-lg bg-accent px-4 font-semibold text-white disabled:bg-surface-2 disabled:text-muted" disabled={bFull || sSize === ""}>
            Add
          </button>
        </form>
        {sError && (
          <p role="alert" className="text-sm text-holding">
            {sError}
          </p>
        )}
        {bFull && <p className="text-sm text-muted">Five is the most; remove one to add another.</p>}

        <h3 className="mt-1 text-xs font-semibold text-muted">RESET</h3>
        <button type="button" className="rounded-lg bg-surface-2 px-3 py-2.5 text-left text-accent-text" onClick={() => void getDataStore().updateSession(session.id, { stats: undefined })}>
          Back to {sessionStats(undefined, bBld).map(statLabel).join(" / ")}
        </button>
      </div>
    </Modal>
  );
}
