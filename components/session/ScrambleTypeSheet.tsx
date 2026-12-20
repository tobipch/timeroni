"use client";
import { useState } from "react";
import { Modal } from "@/components/Modal";
import { BldSpecSheet } from "@/components/session/BldSpecSheet";
import { StepSpecSheet } from "@/components/session/StepSpecSheet";
import type { Session } from "@/lib/db/schema";
import { getDataStore, useData } from "@/lib/data/client";
import { getEvent } from "@/lib/scramble/events";
import { effectiveScrambleType, scrambleTypesFor, type ScrambleType } from "@/lib/scramble/scrambleTypes";
import { stepPuzzleOfType, type StepPuzzle } from "@/lib/scramble/stepSpec";

const S_ROW = "flex min-h-[44px] w-full items-center justify-between gap-3 bg-surface-2 px-3 py-2 text-left";

/**
 * "Scramble Type" sheet (user-approved mock-up 2): search, group chips, the WCA random state and the
 * types of the session's puzzle; the check marks the current one. Changing it while the session already
 * has solves of another type asks first (mock-up 3): switch this session or start a new one for the type.
 */
export function ScrambleTypeSheet({ session, bOpen, onClose }: { session: Session; bOpen: boolean; onClose: () => void }) {
  const data = useData();
  const [sQuery, setQuery] = useState("");
  const [sGroup, setGroup] = useState<string | null>(null);
  const [pending, setPending] = useState<{ type: ScrambleType | null; nOther: number } | null>(null);
  const [bBldSpec, setBldSpec] = useState(false);
  const [stepPuzzle, setStepPuzzle] = useState<StepPuzzle | null>(null);
  const current = effectiveScrambleType(session.event, session.scrambleType);
  const aTypes = scrambleTypesFor(session.event);
  const aGroups = [...new Set(aTypes.map((t) => t.group))];
  const sNeedle = sQuery.trim().toLowerCase();
  const aShown = aTypes.filter((t) => (!sGroup || t.group === sGroup) && (!sNeedle || `${t.name} ${t.sNote ?? ""} ${t.group}`.toLowerCase().includes(sNeedle)));

  const close = () => {
    setQuery("");
    setPending(null);
    onClose();
  };
  // The BLD helper and the step types are only useful with their choices: show them right away.
  const openChoices = (type: ScrambleType | null): boolean => {
    if (type?.id === "bldspec") setBldSpec(true);
    else if (stepPuzzleOfType(type?.id)) setStepPuzzle(stepPuzzleOfType(type?.id));
    else return false;
    return true;
  };
  const apply = (type: ScrambleType | null) => {
    void getDataStore().updateSession(session.id, { scrambleType: type?.id });
    setPending(null);
    if (!openChoices(type)) close();
  };
  const choose = (type: ScrambleType | null) => {
    if ((type?.id ?? null) === (current?.id ?? null)) return openChoices(type) ? undefined : close();
    // Solves of another type in this session would mix in its averages: ask first.
    const nOther = data.solves.filter((s) => (s.scrambleType ?? null) !== (type?.id ?? null)).length;
    if (nOther > 0) setPending({ type, nOther });
    else apply(type);
  };
  const newSession = async (type: ScrambleType | null) => {
    const store = getDataStore();
    const created = await store.createSession({
      name: `${getEvent(session.event).name} ${type ? type.name : "WCA"}`.slice(0, 50),
      event: session.event,
      type: "standard",
      ...(type ? { scrambleType: type.id } : {}),
    });
    if (created) await store.setActiveSession(created.id);
    close();
  };

  const row = (type: ScrambleType | null, bLast: boolean) => (
    <li key={type?.id ?? "wca"}>
      <button
        type="button"
        aria-pressed={(type?.id ?? null) === (current?.id ?? null)}
        className={`${S_ROW} ${bLast ? "rounded-b-lg" : "border-b border-surface"}`}
        onClick={() => choose(type)}
      >
        <span>
          {type ? type.name : "Random state (WCA)"}
          {(type?.sNote || !type) && <span className="ml-2 text-xs text-muted">{type ? type.sNote : "official"}</span>}
        </span>
        {(type?.id ?? null) === (current?.id ?? null) && (
          <span aria-hidden="true" className="font-bold text-accent-text">
            &#10003;
          </span>
        )}
      </button>
    </li>
  );

  return (
    <>
      {/* Handing over to the question closes this dialog too: that close must not drop the question. */}
      <Modal sTitle="Scramble Type" bOpen={bOpen && !pending && !bBldSpec && !stepPuzzle} onClose={() => (pending || bBldSpec || stepPuzzle ? undefined : close())}>
        <div className="flex max-h-[70vh] flex-col gap-3 overflow-y-auto overscroll-contain *:shrink-0" data-testid="scramble-type-sheet">
          <input aria-label="Search scramble types" placeholder="Search..." className="rounded-lg bg-surface-2 px-3 py-2" value={sQuery} onChange={(e) => setQuery(e.target.value)} />
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Groups">
            {[null, ...aGroups].map((g) => (
              <button
                key={g ?? "all"}
                type="button"
                aria-pressed={sGroup === g}
                className={`rounded-full px-3 py-1.5 text-sm ${sGroup === g ? "bg-accent font-semibold text-white" : "bg-surface-2"}`}
                onClick={() => setGroup(g)}
              >
                {g ?? "All"}
              </button>
            ))}
          </div>
          {/* A relay has no WCA scramble (it falls back to 2-4). */}
          {!sQuery && !sGroup && session.event !== "relay" && (
            <section>
              <h3 className="mb-1 text-xs font-semibold text-muted">STANDARD</h3>
              <ul className="overflow-hidden rounded-lg">{row(null, true)}</ul>
            </section>
          )}
          {aGroups
            .filter((g) => aShown.some((t) => t.group === g))
            .map((g) => {
              const aInGroup = aShown.filter((t) => t.group === g);
              return (
                <section key={g}>
                  <h3 className="mb-1 text-xs font-semibold text-muted">{g.toUpperCase()}</h3>
                  <ul className="overflow-hidden rounded-lg">{aInGroup.map((t, i) => row(t, i === aInGroup.length - 1))}</ul>
                  {g === "BLD" && (
                    <button type="button" className="mt-1.5 w-full rounded-lg bg-surface-2 px-3 py-2 text-left text-accent-text" onClick={() => setBldSpec(true)}>
                      Configure BLD helper...
                    </button>
                  )}
                  {g === "Step trainer" && aInGroup[0] && (
                    <button type="button" className="mt-1.5 w-full rounded-lg bg-surface-2 px-3 py-2 text-left text-accent-text" onClick={() => setStepPuzzle(stepPuzzleOfType(aInGroup[0]?.id))}>
                      Configure steps and moves...
                    </button>
                  )}
                </section>
              );
            })}
          {aShown.length === 0 && sQuery && <p className="text-sm text-muted">No scramble type matches.</p>}
        </div>
      </Modal>
      <BldSpecSheet
        bOpen={bOpen && bBldSpec}
        onClose={() => {
          setBldSpec(false);
          close();
        }}
      />
      <StepSpecSheet
        puzzle={stepPuzzle}
        bOpen={bOpen && stepPuzzle !== null}
        onClose={() => {
          setStepPuzzle(null);
          close();
        }}
      />
      <Modal sTitle={`Switch to ${pending?.type ? pending.type.name : "WCA"}?`} bOpen={pending !== null} onClose={close}>
        <p className="mb-4 text-muted">
          This session already has {pending?.nOther} solve{pending?.nOther === 1 ? "" : "s"} of another scramble type. Its averages would mix both types.
        </p>
        <div className="flex flex-col gap-2">
          <button type="button" className="rounded-xl bg-accent px-4 py-2.5 font-semibold text-white" onClick={() => apply(pending?.type ?? null)}>
            Switch this session
          </button>
          <button type="button" className="rounded-xl bg-surface-2 px-4 py-2.5 font-semibold text-accent-text" onClick={() => void newSession(pending?.type ?? null)}>
            New session for {pending?.type ? pending.type.name : "WCA"}
          </button>
          <button type="button" className="rounded-xl px-4 py-2 text-muted" onClick={close}>
            Cancel
          </button>
        </div>
      </Modal>
    </>
  );
}
