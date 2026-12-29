"use client";
import { useState } from "react";
import { ChevronRightIcon } from "@/components/Icons";
import { Modal } from "@/components/Modal";
import { PuzzleIcon, SessionTypeIcon } from "@/components/PuzzleIcon";
import { mergeGroups, sessionTypeText } from "@/components/session/sessionList";
import { getDataStore } from "@/lib/data/client";
import type { SessionMerge } from "@/lib/data/dataStore";
import type { Session } from "@/lib/db/schema";
import { getEvent } from "@/lib/scramble/events";

/** What the sessions of a set have in common, e.g. "3x3, WCA" or "Playground". */
function groupName(session: Session): string {
  const { sScramble, sType } = sessionTypeText(session);
  return [...(sScramble === null ? [] : [getEvent(session.event).name, sScramble]), ...(sType ? [sType] : [])].join(" \u00b7 ");
}

const solves = (n: number) => `${n.toLocaleString("en-US")} ${n === 1 ? "solve" : "solves"}`;

interface Props {
  /** Opened from a session's menu: that session is chosen and kept; null: pick the set first. */
  initial: Session | null;
  sessions: readonly Session[];
  mCounts: Readonly<Record<string, number>>;
  onClose: () => void;
  onMerged: (merge: SessionMerge, nSessions: number) => void;
}

/** "Merge Sessions" (user request 2026-12-29): several sessions of one event and scramble type become one. */
export function MergeSheet({ initial, sessions, mCounts, onClose, onMerged }: Props) {
  const aGroups = mergeGroups(sessions);
  const [sPicked, setPicked] = useState<string | null>(initial?.id ?? null);
  const group = aGroups.find((g) => g.some((s) => s.id === sPicked)) ?? (aGroups.length === 1 ? aGroups[0] : undefined);
  return (
    <Modal sTitle="Merge Sessions" bOpen onClose={onClose}>
      {group ? (
        <MergeForm key={group[0]?.id} group={group} initial={initial} mCounts={mCounts} onMerged={onMerged} />
      ) : (
        <>
          <p className="mb-3 text-sm text-muted">Sessions with the same event and scramble type can become one.</p>
          <ul className="flex flex-col gap-2">
            {aGroups.map(
              ([first, ...rest]) =>
                first && (
                  <li key={first.id}>
                    <button type="button" className="flex min-h-11 w-full items-center gap-3 rounded-lg bg-surface-2 px-3 py-2.5 text-left font-medium" onClick={() => setPicked(first.id)}>
                      {first.type === "playground" || first.type === "timeronly" ? <SessionTypeIcon type={first.type} nSize={22} /> : <PuzzleIcon event={first.event} nSize={22} />}
                      <span className="flex-1">{groupName(first)}</span> <span className="text-sm text-muted">{rest.length + 1} sessions</span>
                      <ChevronRightIcon className="shrink-0 text-muted" />
                    </button>
                  </li>
                ),
            )}
          </ul>
        </>
      )}
    </Modal>
  );
}

function MergeForm({ group, initial, mCounts, onMerged }: Pick<Props, "initial" | "mCounts" | "onMerged"> & { group: readonly Session[] }) {
  // Two sessions: there is only one way to merge them.
  const [aIds, setIds] = useState<string[]>(() => (group.length === 2 ? group.map((s) => s.id) : initial ? [initial.id] : []));
  const [sKeepId, setKeepId] = useState<string | null>(initial?.id ?? null);
  const [status, setStatus] = useState<"idle" | "busy" | "failed">("idle");
  const count = (s: Session) => mCounts[s.id] ?? 0;
  const aChosen = group.filter((s) => aIds.includes(s.id));
  // Kept unless picked: the session with the most solves.
  const keep = aChosen.find((s) => s.id === sKeepId) ?? [...aChosen].sort((a, b) => count(b) - count(a))[0];
  const bReady = keep !== undefined && aChosen.length > 1;
  const nOthers = aChosen.length - 1;

  const merge = async () => {
    if (!bReady || status === "busy") return;
    setStatus("busy");
    const result = await getDataStore().mergeSessions(
      keep.id,
      aChosen.filter((s) => s !== keep).map((s) => s.id),
    );
    if (result) onMerged(result, aChosen.length);
    else setStatus("failed");
  };

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-muted">{group[0] && groupName(group[0])}. Choose the sessions that become one.</p>
      <ul className="flex flex-col divide-y divide-muted/20 rounded-lg bg-surface-2" aria-label="Sessions to merge">
        {group.map((session) => (
          <li key={session.id}>
            <label className="flex min-h-11 items-center gap-3 px-3 py-2">
              <input
                type="checkbox"
                className="h-5 w-5 shrink-0 accent-accent"
                checked={aIds.includes(session.id)}
                disabled={status === "busy"}
                onChange={(e) => setIds(e.target.checked ? [...aIds, session.id] : aIds.filter((s) => s !== session.id))}
              />
              <span className="min-w-0 flex-1 font-medium break-words">{session.name}</span> <span className="shrink-0 text-sm text-muted tabular-nums">{solves(count(session))}</span>
            </label>
          </li>
        ))}
      </ul>
      {bReady && (
        <>
          <label className="flex items-center justify-between gap-3">
            Keep
            <select aria-label="Session to keep" className="min-w-0 rounded-lg bg-surface-2 px-3 py-2" value={keep.id} disabled={status === "busy"} onChange={(e) => setKeepId(e.target.value)}>
              {aChosen.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
          <p className="text-sm text-muted" data-testid="merge-summary">
            &quot;{keep.name}&quot; gets all {solves(aChosen.reduce((n, s) => n + count(s), 0))}, sorted by date. {nOthers === 1 ? "The other session is" : `The other ${nOthers} sessions are`} removed. No solve is lost.
          </p>
        </>
      )}
      {status === "failed" && (
        <p role="alert" className="text-sm text-holding">
          Merging failed. Nothing was changed.
        </p>
      )}
      <button type="button" disabled={!bReady || status === "busy"} className="min-h-11 rounded-lg bg-accent px-4 py-2 font-semibold text-white disabled:opacity-40" onClick={() => void merge()}>
        {status === "busy" ? "Merging..." : bReady ? `Merge ${aChosen.length} Sessions` : "Merge"}
      </button>
    </div>
  );
}
