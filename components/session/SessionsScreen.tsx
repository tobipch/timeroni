"use client";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { MergeIcon, PinIcon, ShareIcon, WrenchIcon } from "@/components/Icons";
import { PuzzleIcon, SessionTypeIcon } from "@/components/PuzzleIcon";
import { Modal } from "@/components/Modal";
import { UndoToast } from "@/components/timer/UndoToast";
import { useLongPress } from "@/components/useLongPress";
import { getDataStore, useData } from "@/lib/data/client";
import type { SessionMerge } from "@/lib/data/dataStore";
import type { Session, SessionType } from "@/lib/db/schema";
import { eventsForSessionType, type EventId } from "@/lib/scramble/events";
import { MergeSheet } from "@/components/session/MergeSheet";
import { groupKey, groupSessions, mergeGroups, sessionTypeText, shortCount } from "@/components/session/sessionList";
import { parseManualTime } from "@/lib/timer/manualEntry";
import { formatMs } from "@/lib/timer/time";
import { snoozeBackup } from "@/lib/export/backupReminder";
import { checkBackupReminder, exportSessions } from "@/lib/export/run";
import { relinkGoals, type Goal } from "@/lib/goals/goals";
import { getSettings, updateSettings } from "@/lib/settings/settings";
import { countSignal } from "@/lib/signals/collect";
import { getAccount, getServerAccount, subscribeAccount } from "@/lib/sync/client";
import { PageMain } from "@/components/shell/PageMain";
import { onSessionsRequest } from "@/components/session/sessionsRequest";

/** CubeTime's session types: name in the list and bubbles, and what they are for (own wording). */
const M_TYPES: Record<SessionType, { sName: string; sDescription: string }> = {
  standard: { sName: "Standard Session", sDescription: "One puzzle for every solve: scrambles, statistics and averages for that event." },
  multiphase: {
    sName: "Multiphase",
    sDescription: "Split solves into phases, e.g. memo and execution: tap the timer during a solve to record the end of a phase.",
  },
  playground: {
    sName: "Playground",
    sDescription: "Switch the puzzle whenever you like, right from the timer. Each solve keeps the puzzle it was done on.",
  },
  compsim: {
    sName: "Compsim",
    sDescription: "Simulate a competition: solves are grouped into averages of 5 (mean of 3 for big cubes and BLD) and compared with a target.",
  },
  timeronly: { sName: "Timer Only", sDescription: "Just a timer: no scrambles are generated or saved." },
};
const A_NORMAL: readonly SessionType[] = ["standard", "multiphase", "playground"];
const A_OTHER: readonly SessionType[] = ["compsim", "timeronly"];
const N_PHASES_MIN = 2;
const N_PHASES_MAX = 8;

const S_INPUT = "w-full rounded-lg bg-surface-2 px-3 py-2";
const S_MENU_ITEM = "w-full py-2.5 text-left disabled:opacity-40";

interface FormState {
  sId: string | null;
  type: SessionType;
  sName: string;
  event: EventId;
  nPhases: number;
  sTarget: string;
  bPinned: boolean;
}

function newForm(type: SessionType): FormState {
  return { sId: null, type, sName: "", event: "333", nPhases: 2, sTarget: "", bPinned: false };
}

function formFor(session: Session): FormState {
  const nTarget = session.settings.nTargetAo5Ms;
  return {
    sId: session.id,
    type: session.type,
    sName: session.name,
    event: session.event,
    nPhases: session.nPhases ?? 2,
    sTarget: nTarget === undefined ? "" : formatMs(nTarget, 2),
    bPinned: session.bPinned === true,
  };
}

/** Pinned sessions first, then by name (as in CubeTime). */
export function sortSessions(aSessions: readonly Session[]): Session[] {
  return [...aSessions].sort((a, b) => Number(b.bPinned === true) - Number(a.bPinned === true) || a.name.localeCompare(b.name));
}

/** Spec: a subtle reminder when the last full backup is more than 30 days old (one tap backs up everything). */
function BackupReminder({ sLastBackup, sessions, onDone }: { sLastBackup: string; sessions: readonly Session[]; onDone: () => void }) {
  const [sError, setError] = useState<string | null>(null);
  const [bBusy, setBusy] = useState(false);
  const backUp = async () => {
    setBusy(true);
    try {
      if ((await exportSessions(sessions, ["backup"])) === "saved") onDone();
    } catch (error: unknown) {
      const sMessage = error instanceof Error ? error.message : String(error);
      getDataStore().logError("export", sMessage);
      setError(`Backup failed: ${sMessage}`);
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="flex flex-col gap-2 rounded-xl bg-surface p-3 text-sm shadow-sm" aria-label="Backup reminder" data-testid="backup-reminder">
      <p>
        Last backup: <span className="font-semibold">{sLastBackup}</span>. Your times are only stored on this device.
      </p>
      <div className="flex gap-2">
        <button type="button" disabled={bBusy} className="rounded-lg bg-accent px-3 py-1.5 font-semibold text-white disabled:opacity-60" onClick={() => void backUp()}>
          {bBusy ? "Backing up..." : "Back Up Now"}
        </button>
        <button
          type="button"
          className="rounded-lg px-3 py-1.5 font-semibold text-muted"
          onClick={() => {
            updateSettings(snoozeBackup(Date.now()));
            onDone();
          }}
        >
          Not Now
        </button>
      </div>
      {sError && (
        <p role="alert" className="text-holding">
          {sError}
        </p>
      )}
    </section>
  );
}

function GroupIcon({ session }: { session: Session }) {
  return session.type === "playground" || session.type === "timeronly" ? <SessionTypeIcon type={session.type} nSize={20} /> : <PuzzleIcon event={session.event} nSize={20} />;
}

function SessionRow({
  session,
  bActive,
  bIcon,
  sLine,
  nSolves,
  onTap,
  onMenu,
}: {
  session: Session;
  bActive: boolean;
  bIcon: boolean;
  sLine: "none" | "inset" | "group";
  nSolves: number | undefined;
  onTap: () => void;
  onMenu: () => void;
}) {
  const handlers = useLongPress(onMenu, onTap);
  const { sScramble, sType } = sessionTypeText(session);
  const bCustom = sScramble !== null && sScramble !== "WCA";
  return (
    <li className="relative">
      {/* Lines: inset inside an event group, full width (a bit stronger) where a new group starts. */}
      {sLine !== "none" && <span aria-hidden="true" className={`absolute top-0 right-0 border-t ${sLine === "group" ? "left-0 border-muted/35" : "left-11 border-muted/20"}`} />}
      <button
        type="button"
        aria-current={bActive ? "true" : undefined}
        // The accessible name lists the visible text in order (WCAG 2.5.3: label in name).
        aria-label={[session.name, ...(sScramble ? [sScramble] : []), ...(sType ? [sType] : []), ...(nSolves !== undefined ? [`${nSolves} ${nSolves === 1 ? "solve" : "solves"}`] : [])].join(", ")}
        className={`relative flex min-h-11 w-full items-center gap-2.5 px-3 py-2 text-left select-none ${bActive ? "bg-accent/10" : ""}`}
        {...handlers}
      >
        {bActive && <span aria-hidden="true" className="absolute inset-y-0 left-0 w-[3px] bg-accent" />}
        <span aria-hidden="true" className="flex w-[22px] shrink-0 justify-center">
          {bIcon && <GroupIcon session={session} />}
        </span>
        <span className="min-w-0 flex-1 text-[15px] leading-snug">
          <span className={bActive ? "font-bold" : "font-medium"}>{session.name}</span>{" "}
          <span className="text-xs font-medium whitespace-nowrap">
            {sScramble && <span className={bCustom ? "text-accent-text" : "text-muted"}>{sScramble}</span>}
            {sScramble && sType && <span className="text-muted">{" \u00b7 "}</span>}
            {sType && <span className="text-muted">{sType}</span>}
          </span>
        </span>
        {/* Whitespace between flex items does not render, but keeps the words apart in the accessible name check. */}
        {nSolves !== undefined && " "}
        {nSolves !== undefined && <span className="shrink-0 rounded-[5px] bg-surface-2 px-1.5 py-px text-[10.5px] text-muted tabular-nums">{shortCount(nSolves)}</span>}
      </button>
    </li>
  );
}

/** CubeTime's Sessions tab: pinned and other sessions, long-press menu, "New Session" flow. */
export function SessionsScreen() {
  const data = useData();
  const active = data.activeSession;
  const [bTypePicker, setTypePicker] = useState(false);
  const [form, setForm] = useState<FormState | null>(null);
  const [menuSession, setMenuSession] = useState<Session | null>(null);
  const [bImportExport, setImportExport] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<Session | null>(null);
  const [sDeletedId, setDeletedId] = useState<string | null>(null);
  const [mCounts, setCounts] = useState<Record<string, number>>({});
  const [sLastBackup, setLastBackup] = useState<string | null>(null);
  const [merging, setMerging] = useState<{ initial: Session | null } | null>(null);
  const [merged, setMerged] = useState<{ merge: SessionMerge; nSessions: number; goalsBefore: Goal[] | null } | null>(null);
  const dismissMerged = useCallback(() => setMerged(null), []);
  const dismissToast = useCallback(() => setDeletedId(null), []);
  // The backup reminder is for times kept only on this device (spec: "without an account"); a signed-in
  // account syncs them, so the card ("only stored on this device") would be wrong there.
  const account = useSyncExternalStore(subscribeAccount, getAccount, getServerAccount);
  const bSignedIn = account.status === "ready" && account.user !== null;
  const aSorted = useMemo(() => sortSessions(data.sessions), [data.sessions]);
  const aPinned = useMemo(() => aSorted.filter((s) => s.bPinned === true), [aSorted]);
  const aGroups = useMemo(() => groupSessions(aSorted.filter((s) => s.bPinned !== true)), [aSorted]);

  const aMergeable = useMemo(() => mergeGroups(data.sessions), [data.sessions]);

  // "New" in the quick switch (long press on the Sessions tab), "Merge Sessions" after an import.
  useEffect(() => onSessionsRequest((request) => (request === "new" ? setTypePicker(true) : setMerging({ initial: null }))), []);

  useEffect(() => {
    let bCancelled = false;
    void getDataStore()
      .getSolveCounts()
      .then((m) => {
        if (bCancelled) return;
        setCounts(m);
        setLastBackup(checkBackupReminder(Object.values(m).some((n) => n > 0)));
      });
    return () => {
      bCancelled = true;
    };
  }, [data]);

  const remove = async (session: Session) => {
    if (await getDataStore().deleteSession(session.id)) {
      setMerged(null);
      setDeletedId(session.id);
    }
  };

  const onMerged = (merge: SessionMerge, nSessions: number) => {
    const goals = getSettings().goals;
    const aIds = merge.aSources.map((s) => s.sId);
    const bLinked = goals.some((g) => g.aSessionIds.some((s) => aIds.includes(s)));
    if (bLinked) updateSettings({ goals: relinkGoals(goals, aIds, merge.sTargetId) });
    setMerging(null);
    setDeletedId(null);
    setMerged({ merge, nSessions, goalsBefore: bLinked ? goals : null });
  };

  const undoMerge = async () => {
    if (!merged) return;
    setMerged(null);
    if ((await getDataStore().undoMerge(merged.merge)) && merged.goalsBefore) updateSettings({ goals: merged.goalsBefore });
  };

  return (
    <PageMain>
      <div className="mx-auto flex max-w-xl flex-col gap-2.5 px-4 pt-[calc(env(safe-area-inset-top)+12px)] pb-24">
        {/* CubeTime's toolbar bubble above the large title. */}
        <div className="flex h-[30px] justify-between">
          <button type="button" className="flex h-[30px] items-center gap-1.5 rounded-full bg-surface px-3 text-[15px] font-medium text-accent-text shadow-sm" onClick={() => setImportExport(true)}>
            <ShareIcon />
            Import &amp; Export
          </button>
          <Link href="/tools" className="flex h-[30px] items-center gap-1.5 rounded-full bg-surface px-3 text-[15px] font-medium text-accent-text shadow-sm">
            <WrenchIcon />
            Tools
          </Link>
        </div>
        <h1 className="pb-1 text-[34px] font-bold">Sessions</h1>
        {sLastBackup !== null && !bSignedIn && <BackupReminder sLastBackup={sLastBackup} sessions={aSorted} onDone={() => setLastBackup(null)} />}
        <ul className="flex flex-col" aria-label="Sessions">
          {aPinned.length > 0 && (
            <li aria-hidden="true" className="flex items-center gap-1.5 pb-1.5 pl-1 text-[13px] font-medium text-muted">
              <PinIcon width={12} height={12} />
              Pinned
            </li>
          )}
          {[aPinned, aGroups.flat()].map(
            (aBlock, nBlock) =>
              aBlock.length > 0 && (
                <li key={nBlock} className={`overflow-hidden rounded-xl bg-surface ${nBlock === 1 && aPinned.length > 0 ? "mt-4" : ""}`}>
                  <ul>
                    {aBlock.map((session, i) => {
                      const bGroupStart = nBlock === 0 || i === 0 || groupKey(session) !== groupKey(aBlock[i - 1] ?? session);
                      return (
                        <SessionRow
                          key={session.id}
                          session={session}
                          bActive={session.id === active?.id}
                          bIcon={bGroupStart}
                          sLine={i === 0 ? "none" : bGroupStart && nBlock === 1 ? "group" : "inset"}
                          nSolves={mCounts[session.id]}
                          onTap={() => {
                            if (session.id !== active?.id) countSignal("switch_list");
                            void getDataStore().setActiveSession(session.id);
                          }}
                          onMenu={() => setMenuSession(session)}
                        />
                      );
                    })}
                  </ul>
                </li>
              ),
          )}
        </ul>
        {aMergeable.length > 0 && (
          <button type="button" className="flex min-h-11 items-center gap-1.5 self-center px-3 text-[15px] font-medium text-accent-text" onClick={() => setMerging({ initial: null })}>
            <MergeIcon />
            Merge Sessions
          </button>
        )}
      </div>

      {/* Floats above the end of the list, on its left edge at every width (the page padding leaves out the side navigation). */}
      <div className="page-pad pointer-events-none fixed inset-x-0 bottom-0 z-20">
        <div className="mx-auto flex max-w-xl px-4 pb-3">
          <button
            type="button"
            className="pointer-events-auto flex h-[35px] items-center gap-1.5 rounded-lg bg-surface px-3 font-semibold text-accent-text shadow ring-1 ring-muted/20"
            onClick={() => setTypePicker(true)}
          >
            <span aria-hidden="true" className="text-xl leading-none">
              +
            </span>
            New Session
          </button>
        </div>
      </div>

      <Modal sTitle="Add New Session" bOpen={bTypePicker} onClose={() => setTypePicker(false)}>
        <div className="flex flex-col gap-3">
          {[
            { sTitle: "Normal Sessions", aTypes: A_NORMAL },
            { sTitle: "Other Sessions", aTypes: A_OTHER },
          ].map((group) => (
            <section key={group.sTitle} className="flex flex-col gap-2">
              <h3 className="text-xs font-semibold tracking-wide text-muted uppercase">{group.sTitle}</h3>
              {group.aTypes.map((type) => (
                <button
                  key={type}
                  type="button"
                  className="flex items-center gap-3 rounded-lg bg-surface-2 px-3 py-2.5 text-left font-medium"
                  onClick={() => {
                    setTypePicker(false);
                    setForm(newForm(type));
                  }}
                >
                  <SessionTypeIcon type={type} nSize={22} />
                  {M_TYPES[type].sName}
                </button>
              ))}
            </section>
          ))}
        </div>
      </Modal>

      <Modal sTitle={form?.sId ? "Customise Session" : `New ${form ? M_TYPES[form.type].sName.replace(" Session", "") : ""} Session`} bOpen={form !== null} onClose={() => setForm(null)}>
        {form && <SessionForm state={form} onChange={setForm} onDone={() => setForm(null)} />}
      </Modal>

      <Modal sTitle="Import & Export" bOpen={bImportExport} onClose={() => setImportExport(false)}>
        <div className="flex flex-col divide-y divide-surface-2" data-testid="import-export-menu">
          <Link href="/export" className={`block ${S_MENU_ITEM}`}>
            Export Sessions
          </Link>
          <Link href="/import" className={`block ${S_MENU_ITEM}`}>
            Import Sessions
          </Link>
        </div>
      </Modal>

      <Modal sTitle={menuSession?.name ?? "Session"} bOpen={menuSession !== null} onClose={() => setMenuSession(null)}>
        {menuSession && (
          <div className="flex flex-col divide-y divide-surface-2" data-testid="session-menu">
            <button
              type="button"
              className={S_MENU_ITEM}
              onClick={() => {
                setForm(formFor(menuSession));
                setMenuSession(null);
              }}
            >
              Customise
            </button>
            <button
              type="button"
              className={S_MENU_ITEM}
              onClick={() => {
                void getDataStore().updateSession(menuSession.id, { bPinned: menuSession.bPinned !== true });
                setMenuSession(null);
              }}
            >
              {menuSession.bPinned === true ? "Unpin" : "Pin"}
            </button>
            {aMergeable.some((g) => g.some((s) => s.id === menuSession.id)) && (
              <button
                type="button"
                className={S_MENU_ITEM}
                onClick={() => {
                  setMerging({ initial: menuSession });
                  setMenuSession(null);
                }}
              >
                Merge With...
              </button>
            )}
            <button
              type="button"
              className={`${S_MENU_ITEM} text-holding`}
              disabled={data.sessions.length < 2}
              onClick={() => {
                setConfirmDelete(menuSession);
                setMenuSession(null);
              }}
            >
              Delete Session
            </button>
          </div>
        )}
      </Modal>

      <Modal sTitle="Delete session?" bOpen={confirmDelete !== null} onClose={() => setConfirmDelete(null)}>
        <p className="mb-4 text-sm text-muted">
          Are you sure you want to delete &quot;{confirmDelete?.name}&quot;? The session and its solves go to the trash (Times &gt; Sort and filter &gt; Trash).
        </p>
        <div className="flex justify-end gap-2">
          <button type="button" className="rounded-lg px-4 py-2" onClick={() => setConfirmDelete(null)}>
            Cancel
          </button>
          <button
            type="button"
            className="rounded-lg bg-holding px-4 py-2 font-semibold text-white"
            onClick={() => {
              if (confirmDelete) void remove(confirmDelete);
              setConfirmDelete(null);
            }}
          >
            Confirm
          </button>
        </div>
      </Modal>

      {merging && <MergeSheet initial={merging.initial} sessions={data.sessions} mCounts={mCounts} onClose={() => setMerging(null)} onMerged={onMerged} />}

      {merged && <UndoToast key={merged.merge.aSources[0]?.sId} sMessage={`${merged.nSessions} sessions merged.`} nDurationMs={10_000} onUndo={() => void undoMerge()} onDismiss={dismissMerged} />}

      {sDeletedId && (
        <UndoToast
          key={sDeletedId}
          sMessage="Session deleted."
          onUndo={() => {
            void getDataStore().restoreSession(sDeletedId);
            setDeletedId(null);
          }}
          onDismiss={dismissToast}
        />
      )}
    </PageMain>
  );
}

/** New session (per type) and "Customise Session" form. */
function SessionForm({ state, onChange, onDone }: { state: FormState; onChange: (s: FormState) => void; onDone: () => void }) {
  const bNew = state.sId === null;
  const [sError, setError] = useState<string | null>(null);
  const bTarget = state.type === "compsim";
  const bEvent = state.type !== "timeronly";
  const parsedTarget = bTarget && state.sTarget.trim() !== "" ? parseManualTime(state.sTarget) : null;
  const bValid = state.sName.trim() !== "" && (!bTarget || (parsedTarget !== null && parsedTarget.penalty === "none"));

  // A quick double tap on Create must not make two sessions (the first save is still running).
  const bBusyRef = useRef(false);
  const submit = async () => {
    if (bBusyRef.current) return;
    if (!bValid) {
      setError(bTarget ? "Enter a name and a valid target (e.g. 12.50)." : "Enter a name.");
      return;
    }
    bBusyRef.current = true;
    try {
      await save();
    } finally {
      bBusyRef.current = false;
    }
  };
  const save = async () => {
    const sName = state.sName.trim();
    const store = getDataStore();
    const target = parsedTarget ? { settings: { nTargetAo5Ms: parsedTarget.nTimeMs } } : {};
    if (state.sId) {
      const bOk = await store.updateSession(state.sId, { name: sName, event: state.event, bPinned: state.bPinned, ...target });
      if (bOk) onDone();
      return;
    }
    const created = await store.createSession({ name: sName, event: state.event, type: state.type, nPhases: state.nPhases });
    if (!created) return;
    if (state.bPinned || parsedTarget) await store.updateSession(created.id, { bPinned: state.bPinned, ...target });
    await store.setActiveSession(created.id);
    onDone();
  };

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <input aria-label="Session Name" className={S_INPUT} maxLength={50} placeholder="Session Name" value={state.sName} onChange={(e) => onChange({ ...state, sName: e.target.value })} />
      {bNew && <p className="text-sm text-muted">{M_TYPES[state.type].sDescription}</p>}
      {bNew && state.type === "multiphase" && (
        <div className="flex items-center justify-between">
          <span>Phases: {state.nPhases}</span>
          <span className="flex gap-2">
            <button type="button" aria-label="Fewer phases" disabled={state.nPhases <= N_PHASES_MIN} className="h-8 w-8 rounded-md bg-surface-2 disabled:opacity-40" onClick={() => onChange({ ...state, nPhases: state.nPhases - 1 })}>
              -
            </button>
            <button type="button" aria-label="More phases" disabled={state.nPhases >= N_PHASES_MAX} className="h-8 w-8 rounded-md bg-surface-2 disabled:opacity-40" onClick={() => onChange({ ...state, nPhases: state.nPhases + 1 })}>
              +
            </button>
          </span>
        </div>
      )}
      {bTarget && (
        <label className="flex items-center justify-between gap-3">
          Target
          <input aria-label="Target" inputMode="decimal" className="w-28 rounded-lg bg-surface-2 px-3 py-2 text-right font-mono" placeholder="0.00" value={state.sTarget} onChange={(e) => onChange({ ...state, sTarget: e.target.value })} />
        </label>
      )}
      {bEvent && (
        <div className="flex flex-col gap-2">
          {/* CubeTime's header image: the chosen puzzle, large. */}
          <PuzzleIcon event={state.event} nSize={100} sClassName="self-center py-2 drop-shadow-lg" />
          <label className="flex items-center justify-between gap-3">
            Session Event
            <select aria-label="Session Event" className="rounded-lg bg-surface-2 px-3 py-2" value={state.event} onChange={(e) => onChange({ ...state, event: e.target.value as EventId })}>
              {eventsForSessionType(state.type).map((ev) => (
                <option key={ev.id} value={ev.id}>
                  {ev.name}
                </option>
              ))}
            </select>
          </label>
          <div className="grid grid-cols-4 gap-2" role="group" aria-label="Puzzles">
            {eventsForSessionType(state.type).map((ev) => (
              <button
                key={ev.id}
                type="button"
                aria-label={ev.name}
                title={ev.name}
                aria-pressed={state.event === ev.id}
                className="flex aspect-square items-center justify-center rounded-lg bg-surface-2 aria-pressed:bg-accent/20 aria-pressed:text-accent-text"
                onClick={() => onChange({ ...state, event: ev.id })}
              >
                <PuzzleIcon event={ev.id} nSize={32} />
              </button>
            ))}
          </div>
        </div>
      )}
      <label className="flex items-center justify-between">
        Pin Session?
        <input type="checkbox" className="h-5 w-5 accent-warn-8" checked={state.bPinned} onChange={(e) => onChange({ ...state, bPinned: e.target.checked })} />
      </label>
      {sError && (
        <p role="alert" className="text-sm text-holding">
          {sError}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <button type="button" className="rounded-lg px-4 py-2" onClick={onDone}>
          Cancel
        </button>
        {/* Not disabled: a tap on an incomplete form says what is missing instead of doing nothing. */}
        <button type="submit" className={`rounded-lg bg-accent px-4 py-2 font-semibold text-white ${bValid ? "" : "opacity-40"}`}>
          {bNew ? "Create" : "Done"}
        </button>
      </div>
    </form>
  );
}
