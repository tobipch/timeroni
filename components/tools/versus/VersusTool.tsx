"use client";
import { useState } from "react";
import { TrashIcon, VersusIcon } from "@/components/Icons";
import { Modal } from "@/components/Modal";
import { ToolHeader } from "@/components/tools/ToolHeader";
import { A_TIMED_EVENTS, getEvent, type EventId } from "@/lib/scramble/events";
import { getScrambleType, scrambleTypesFor } from "@/lib/scramble/scrambleTypes";
import { score } from "@/lib/versus/model";
import { createVersusSession, deleteVersusSession, openVersusSession, useVersus } from "@/lib/versus/store";
import { VersusGame } from "./VersusGame";

const S_FIELD = "w-full rounded-lg bg-surface-2 px-3 py-2";

function NewVersusSheet({ bOpen, onClose }: { bOpen: boolean; onClose: () => void }) {
  const [sName, setName] = useState("");
  const [sPlayer1, setPlayer1] = useState("");
  const [sPlayer2, setPlayer2] = useState("");
  const [event, setEvent] = useState<EventId>("333");
  const [sType, setType] = useState("");
  const [sTarget, setTarget] = useState("");
  const aTypes = scrambleTypesFor(event);
  const create = () => {
    const players: [string, string] = [sPlayer1.trim() || "Player 1", sPlayer2.trim() || "Player 2"];
    const nTarget = Number(sTarget);
    createVersusSession({
      name: sName.trim() || `${players[0]} vs ${players[1]}`,
      players,
      event,
      ...(sType && aTypes.some((t) => t.id === sType) ? { scrambleType: sType } : {}),
      nTarget: Number.isInteger(nTarget) && nTarget >= 1 && nTarget <= 999 ? nTarget : null,
    });
    onClose();
  };
  return (
    <Modal sTitle="New Versus Session" bOpen={bOpen} onClose={onClose}>
      <form
        className="flex max-h-[70vh] flex-col gap-3 overflow-y-auto overscroll-contain *:shrink-0"
        onSubmit={(e) => {
          e.preventDefault();
          create();
        }}
      >
        <label className="flex flex-col gap-1 text-sm text-muted">
          Player 1 (top)
          <input className={`${S_FIELD} text-fg`} maxLength={20} placeholder="Player 1" value={sPlayer1} onChange={(e) => setPlayer1(e.target.value)} />
        </label>
        <label className="flex flex-col gap-1 text-sm text-muted">
          Player 2 (bottom)
          <input className={`${S_FIELD} text-fg`} maxLength={20} placeholder="Player 2" value={sPlayer2} onChange={(e) => setPlayer2(e.target.value)} />
        </label>
        <label className="flex flex-col gap-1 text-sm text-muted">
          Session Name
          <input className={`${S_FIELD} text-fg`} maxLength={50} placeholder="Player 1 vs Player 2" value={sName} onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="flex flex-col gap-1 text-sm text-muted">
          Event
          <select
            className={`${S_FIELD} text-fg`}
            value={event}
            onChange={(e) => {
              setEvent(e.target.value as EventId);
              setType("");
            }}
          >
            {A_TIMED_EVENTS.map((ev) => (
              <option key={ev.id} value={ev.id}>
                {ev.name}
              </option>
            ))}
          </select>
        </label>
        {aTypes.length > 0 && (
          <label className="flex flex-col gap-1 text-sm text-muted">
            Scramble Type
            <select className={`${S_FIELD} text-fg`} value={sType} onChange={(e) => setType(e.target.value)}>
              {/* A relay has no WCA scramble: no choice shows its first type, 2-4, the default. */}
              {event !== "relay" && <option value="">Random state (WCA)</option>}
              {aTypes.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.group}: {t.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="flex flex-col gap-1 text-sm text-muted">
          Play to (points, optional)
          <input className={`${S_FIELD} text-fg`} inputMode="numeric" placeholder="No end" value={sTarget} onChange={(e) => setTarget(e.target.value.replace(/\D/g, "").slice(0, 3))} />
        </label>
        <button type="submit" className="rounded-xl bg-accent px-4 py-2.5 font-semibold text-white">
          Create
        </button>
      </form>
    </Modal>
  );
}

/**
 * Tools -> Versus (user request, approved mock-up): the versus sessions with their scores; a tap
 * opens the game. Kept on this device only.
 */
export function VersusTool({ onClose }: { onClose: () => void }) {
  const versus = useVersus();
  const [bNew, setNew] = useState(false);
  const [sDeleteId, setDeleteId] = useState<string | null>(null);
  const active = versus.aSessions.find((s) => s.id === versus.sActiveId);
  if (active) return <VersusGame session={active} onClose={() => openVersusSession(null)} />;
  const toDelete = versus.aSessions.find((s) => s.id === sDeleteId);

  return (
    <div className="fixed inset-0 z-40 overflow-y-auto bg-bg" data-testid="versus-tool">
      <ToolHeader sName="Versus" icon={<VersusIcon />} onClose={onClose} />
      <div className="mx-auto flex max-w-xl flex-col gap-3 px-4 pt-4 pb-10">
        <p className="text-sm text-muted">Two players, one device, the same scramble. A round is decided when both have finished; a tie gives both a point. Stored on this device only.</p>
        {versus.bSaveFailed && (
          <p role="alert" className="rounded-lg bg-surface px-3 py-2 text-sm text-holding">
            Could not save on this device (storage full or blocked).
          </p>
        )}
        <ul className="flex flex-col gap-2" aria-label="Versus sessions">
          {versus.aSessions.map((s) => {
            const [nA, nB] = score(s.rounds);
            const type = getScrambleType(s.scrambleType);
            const nRounds = s.rounds.filter((r) => r.results[0] && r.results[1]).length;
            return (
              <li key={s.id} className="flex items-stretch gap-2">
                <button type="button" className="press-give flex min-w-0 flex-1 items-center justify-between gap-3 rounded-xl bg-surface px-4 py-3 text-left" onClick={() => openVersusSession(s.id)}>
                  <span className="min-w-0">
                    <span className="block truncate font-semibold">{s.name}</span>
                    <span className="block truncate text-sm text-muted">
                      {getEvent(s.event as EventId).name} &middot; {type ? type.name : "WCA"} &middot; {nRounds} {nRounds === 1 ? "round" : "rounds"}
                      {s.nTarget !== null ? ` · to ${s.nTarget}` : ""}
                    </span>
                  </span>
                  <span className="shrink-0 font-mono text-lg font-black">
                    {nA} : {nB}
                  </span>
                </button>
                <button type="button" aria-label={`Delete ${s.name}`} className="flex w-11 items-center justify-center rounded-xl bg-surface text-holding" onClick={() => setDeleteId(s.id)}>
                  <TrashIcon width="20" height="20" />
                </button>
              </li>
            );
          })}
        </ul>
        {versus.aSessions.length === 0 && <p className="py-6 text-center text-muted">No versus sessions yet.</p>}
        <button type="button" className="rounded-xl bg-accent px-4 py-3 font-semibold text-white" onClick={() => setNew(true)}>
          + New Versus Session
        </button>
      </div>
      <NewVersusSheet bOpen={bNew} onClose={() => setNew(false)} />
      <Modal sTitle="Delete versus session?" bOpen={toDelete !== undefined} onClose={() => setDeleteId(null)}>
        <p className="mb-4 text-muted">&quot;{toDelete?.name}&quot; and all its rounds will be deleted. This cannot be undone.</p>
        <div className="flex justify-end gap-2">
          <button type="button" className="rounded-xl px-4 py-2 font-semibold" onClick={() => setDeleteId(null)}>
            Cancel
          </button>
          <button
            type="button"
            className="rounded-xl bg-holding px-4 py-2 font-semibold text-white"
            onClick={() => {
              if (sDeleteId) deleteVersusSession(sDeleteId);
              setDeleteId(null);
            }}
          >
            Delete
          </button>
        </div>
      </Modal>
    </div>
  );
}
