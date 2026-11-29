"use client";
import { useCallback, useState } from "react";
import { Modal } from "@/components/Modal";
import { UndoToast } from "@/components/timer/UndoToast";
import { getDataStore, useData } from "@/lib/data/client";
import { N_MAX_PHASES, N_MIN_PHASES, type Session, type SessionType } from "@/lib/db/schema";
import { A_EVENTS, getEvent, type EventId } from "@/lib/scramble/events";

const A_TYPES: { type: SessionType; sLabel: string }[] = [
  { type: "standard", sLabel: "Standard" },
  { type: "multiphase", sLabel: "Multiphase" },
  { type: "compsim", sLabel: "Comp sim" },
];

function typeLabel(session: Session): string {
  if (session.type === "multiphase") return `Multiphase (${session.nPhases ?? 2})`;
  return session.type === "compsim" ? "Comp sim" : "Standard";
}

interface EditorState {
  sId: string | null;
  sName: string;
  event: EventId;
  type: SessionType;
  nPhases: number;
}

function editorFor(session: Session | null): EditorState {
  return session
    ? { sId: session.id, sName: session.name, event: session.event, type: session.type, nPhases: session.nPhases ?? 2 }
    : { sId: null, sName: "", event: "333", type: "standard", nPhases: 2 };
}

const S_INPUT = "w-full rounded-lg bg-surface-2 px-3 py-2";

/** Sessions tab: switch, create, edit, reorder and delete sessions. */
export function SessionsScreen() {
  const data = useData();
  const [editor, setEditor] = useState<EditorState | null>(null);
  const [sDeletedId, setDeletedId] = useState<string | null>(null);
  const dismissToast = useCallback(() => setDeletedId(null), [setDeletedId]);
  const active = data.activeSession;

  const save = async (state: EditorState) => {
    const sName = state.sName.trim() || "Session";
    if (state.sId) {
      const bOk = await getDataStore().updateSession(state.sId, {
        name: sName,
        event: state.event,
        ...(state.type === "multiphase" ? { nPhases: state.nPhases } : {}),
      });
      if (bOk) setEditor(null);
      return;
    }
    const created = await getDataStore().createSession({ name: sName, event: state.event, type: state.type, nPhases: state.nPhases });
    if (created) {
      await getDataStore().setActiveSession(created.id);
      setEditor(null);
    }
  };

  const remove = async (sId: string) => {
    if (await getDataStore().deleteSession(sId)) {
      setDeletedId(sId);
      setEditor(null);
    }
  };

  return (
    <main className="page-pad h-dvh overflow-y-auto">
      <div className="mx-auto flex max-w-xl flex-col gap-4 p-4 pt-[calc(env(safe-area-inset-top)+16px)]">
        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-semibold">Sessions</h1>
          <button type="button" className="rounded-xl bg-accent px-4 py-2 font-semibold text-white" onClick={() => setEditor(editorFor(null))}>
            New session
          </button>
        </div>
        <ul className="flex flex-col gap-2" aria-label="Sessions">
          {data.sessions.map((session, nIndex) => (
            <li key={session.id} className="flex items-center gap-1 rounded-2xl bg-surface p-1">
              <button
                type="button"
                aria-current={session.id === active?.id ? "true" : undefined}
                className="flex-1 rounded-xl px-3 py-3 text-left aria-[current=true]:bg-surface-2"
                onClick={() => void getDataStore().setActiveSession(session.id)}
              >
                <span className="block font-medium">{session.name}</span>
                <span className="block text-xs text-muted">
                  {getEvent(session.event).name} &middot; {typeLabel(session)}
                </span>
              </button>
              <button type="button" aria-label={`Move ${session.name} up`} disabled={nIndex === 0} className="px-2 py-2 text-muted disabled:opacity-30" onClick={() => void getDataStore().moveSession(session.id, -1)}>
                &uarr;
              </button>
              <button type="button" aria-label={`Move ${session.name} down`} disabled={nIndex === data.sessions.length - 1} className="px-2 py-2 text-muted disabled:opacity-30" onClick={() => void getDataStore().moveSession(session.id, 1)}>
                &darr;
              </button>
              <button type="button" aria-label={`Edit ${session.name}`} className="px-3 py-2 text-sm text-accent" onClick={() => setEditor(editorFor(session))}>
                Edit
              </button>
            </li>
          ))}
        </ul>
      </div>

      <Modal sTitle={editor?.sId ? "Edit session" : "New session"} bOpen={editor !== null} onClose={() => setEditor(null)}>
        {editor && (
          <SessionEditor
            state={editor}
            bCanDelete={editor.sId !== null && data.sessions.length > 1}
            onChange={setEditor}
            onSave={() => void save(editor)}
            onCancel={() => setEditor(null)}
            onDelete={() => editor.sId && void remove(editor.sId)}
          />
        )}
      </Modal>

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
    </main>
  );
}

interface EditorProps {
  state: EditorState;
  bCanDelete: boolean;
  onChange: (state: EditorState) => void;
  onSave: () => void;
  onCancel: () => void;
  onDelete: () => void;
}

function SessionEditor({ state, bCanDelete, onChange, onSave, onCancel, onDelete }: EditorProps) {
  const bNew = state.sId === null;
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        onSave();
      }}
    >
      <label className="flex flex-col gap-1 text-sm">
        Name
        <input className={S_INPUT} maxLength={50} value={state.sName} placeholder="Session" onChange={(e) => onChange({ ...state, sName: e.target.value })} />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        Event
        <select className={S_INPUT} value={state.event} onChange={(e) => onChange({ ...state, event: e.target.value as EventId })}>
          {A_EVENTS.map((ev) => (
            <option key={ev.id} value={ev.id}>
              {ev.name}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-sm">
        Type
        <select
          className={S_INPUT}
          value={state.type}
          disabled={!bNew}
          onChange={(e) => onChange({ ...state, type: e.target.value as SessionType })}
        >
          {A_TYPES.map((t) => (
            <option key={t.type} value={t.type}>
              {t.sLabel}
            </option>
          ))}
        </select>
      </label>
      {state.type === "multiphase" && (
        <label className="flex flex-col gap-1 text-sm">
          Phases
          <input
            type="number"
            className={S_INPUT}
            min={N_MIN_PHASES}
            max={N_MAX_PHASES}
            value={state.nPhases}
            onChange={(e) => onChange({ ...state, nPhases: Math.min(N_MAX_PHASES, Math.max(N_MIN_PHASES, Number(e.target.value) || N_MIN_PHASES)) })}
          />
        </label>
      )}
      <div className="mt-2 flex items-center gap-2">
        {bCanDelete && (
          <button type="button" className="rounded-lg px-3 py-2 text-holding" onClick={onDelete}>
            Delete
          </button>
        )}
        <span className="flex-1" />
        <button type="button" className="rounded-lg px-4 py-2" onClick={onCancel}>
          Cancel
        </button>
        <button type="submit" className="rounded-lg bg-accent px-4 py-2 font-semibold text-white">
          Save
        </button>
      </div>
    </form>
  );
}
