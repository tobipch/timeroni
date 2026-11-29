"use client";
import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { AverageCalculator } from "@/components/stats/AverageCalculator";
import { getDataStore, useData } from "@/lib/data/client";
import type { ErrorLogEntry, SessionSettings } from "@/lib/db/schema";
import { parseManualTime } from "@/lib/timer/manualEntry";
import { formatMs } from "@/lib/timer/time";
import { getServerSettings, getSettings, subscribeSettings, updateSettings, type Settings } from "@/lib/settings/settings";

function Section({ sTitle, children }: { sTitle: string; children: ReactNode }) {
  return (
    <section className="rounded-2xl bg-surface p-4">
      <h2 className="mb-2 text-sm font-semibold tracking-wide text-muted uppercase">{sTitle}</h2>
      <div className="flex flex-col divide-y divide-surface-2">{children}</div>
    </section>
  );
}

function Row({ sLabel, children }: { sLabel: string; children: ReactNode }) {
  return (
    <label className="flex min-h-12 items-center justify-between gap-4 py-1">
      <span>{sLabel}</span>
      {children}
    </label>
  );
}

function Toggle({ bChecked, onChange }: { bChecked: boolean; onChange: (b: boolean) => void }) {
  return <input type="checkbox" className="h-5 w-5 accent-accent" checked={bChecked} onChange={(e) => onChange(e.target.checked)} />;
}

/** Target ao5 in the manual entry format ("1000" = 10.00); empty clears it. Saved on blur / Enter. */
function TargetRow({ nTargetMs, onSave }: { nTargetMs: number | undefined; onSave: (nMs: number | undefined) => void }) {
  const [sDraft, setDraft] = useState(nTargetMs === undefined ? "" : formatMs(nTargetMs));
  const [bInvalid, setInvalid] = useState(false);
  const commit = () => {
    if (sDraft.trim() === "") {
      setInvalid(false);
      if (nTargetMs !== undefined) onSave(undefined);
      return;
    }
    const parsed = parseManualTime(sDraft);
    if (!parsed || parsed.penalty !== "none") {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    if (parsed.nTimeMs !== nTargetMs) onSave(parsed.nTimeMs);
  };
  return (
    <label className="flex min-h-12 items-center justify-between gap-4 py-1">
      <span>Target ao5{bInvalid ? " (invalid)" : ""}</span>
      <input
        aria-label="Target ao5"
        inputMode="decimal"
        placeholder="e.g. 12.50"
        className="w-28 rounded-md bg-surface-2 px-2 py-1 text-right font-mono aria-invalid:outline aria-invalid:outline-holding"
        aria-invalid={bInvalid}
        value={sDraft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") commit();
        }}
      />
    </label>
  );
}

function formatDate(nMs: number): string {
  return new Date(nMs).toISOString().replace("T", " ").slice(0, 19);
}

export function SettingsScreen() {
  const settings = useSyncExternalStore(subscribeSettings, getSettings, getServerSettings);
  const data = useData();
  const session = data.activeSession;
  const [bSaveFailed, setSaveFailed] = useState(false);
  const [aLog, setLog] = useState<ErrorLogEntry[]>([]);
  const [nLogVersion, setLogVersion] = useState(0);
  const [sCopyState, setCopyState] = useState<string | null>(null);

  useEffect(() => {
    let bCancelled = false;
    void getDataStore().getErrorLog().then((aEntries) => {
      if (!bCancelled) setLog(aEntries);
    });
    return () => {
      bCancelled = true;
    };
  }, [nLogVersion, data]);

  const save = (patch: Partial<Settings>) => setSaveFailed(!updateSettings(patch));
  const saveSession = (patch: Partial<SessionSettings>) => {
    if (session) void getDataStore().updateSession(session.id, { settings: patch });
  };

  const copyLog = async () => {
    const sText = aLog.map((e) => `${formatDate(e.createdAt)} [${e.source}] ${e.message}`).join("\n");
    try {
      await navigator.clipboard.writeText(sText || "(empty)");
      setCopyState("Copied.");
    } catch (error: unknown) {
      setCopyState(`Copy failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  };

  return (
    <main className="page-pad h-dvh overflow-y-auto">
      <div className="mx-auto flex max-w-xl flex-col gap-4 p-4 pt-[calc(env(safe-area-inset-top)+16px)]">
        <h1 className="text-2xl font-semibold">Settings</h1>

        {session && (
          <Section sTitle={`Session: ${session.name}`}>
            <Row sLabel={`Hold time: ${session.settings.nHoldMs} ms`}>
              <input
                type="range"
                min={0}
                max={1000}
                step={50}
                className="w-40 accent-accent"
                value={session.settings.nHoldMs}
                onChange={(e) => saveSession({ nHoldMs: Number(e.target.value) })}
              />
            </Row>
            <Row sLabel="WCA inspection (15 s)">
              <Toggle bChecked={session.settings.bInspection} onChange={(b) => saveSession({ bInspection: b })} />
            </Row>
            <Row sLabel="Manual time entry">
              <Toggle bChecked={session.settings.bManualEntry} onChange={(b) => saveSession({ bManualEntry: b })} />
            </Row>
            <TargetRow key={`${session.id}:${session.settings.nTargetAo5Ms ?? ""}`} nTargetMs={session.settings.nTargetAo5Ms} onSave={(nMs) => saveSession({ nTargetAo5Ms: nMs })} />
          </Section>
        )}

        <Section sTitle="Timer">
          <Row sLabel="Inspection counts down">
            <Toggle bChecked={settings.bInspectionCountdown} onChange={(b) => save({ bInspectionCountdown: b })} />
          </Row>
          <Row sLabel="Inspection alerts">
            <select
              className="rounded-md bg-surface-2 px-2 py-1"
              value={settings.inspectionAlert}
              onChange={(e) => save({ inspectionAlert: e.target.value as Settings["inspectionAlert"] })}
            >
              <option value="voice">Voice</option>
              <option value="beep">Beep</option>
              <option value="off">Off</option>
            </select>
          </Row>
          <Row sLabel="Show Cancel Inspection">
            <Toggle bChecked={settings.bShowCancelInspection} onChange={(b) => save({ bShowCancelInspection: b })} />
          </Row>
          <Row sLabel="Hide time while solving">
            <Toggle bChecked={settings.bHideTimeWhileRunning} onChange={(b) => save({ bHideTimeWhileRunning: b })} />
          </Row>
          <Row sLabel="Times Displayed To">
            <select
              className="rounded-md bg-surface-2 px-2 py-1"
              value={settings.nTimesDp}
              onChange={(e) => save({ nTimesDp: e.target.value === "2" ? 2 : 3 })}
            >
              <option value="2">2 d.p.</option>
              <option value="3">3 d.p.</option>
            </select>
          </Row>
          <Row sLabel="Statistics on the timer screen">
            <Toggle bChecked={settings.bShowStatsOnTimer} onChange={(b) => save({ bShowStatsOnTimer: b })} />
          </Row>
          <Row sLabel="Scramble image">
            <Toggle bChecked={settings.bShowScrambleImage} onChange={(b) => save({ bShowScrambleImage: b })} />
          </Row>
          <Row sLabel={`Scramble size: ${settings.nScrambleFontSize}px`}>
            <input
              type="range"
              min={12}
              max={40}
              step={1}
              className="w-40 accent-accent"
              value={settings.nScrambleFontSize}
              onChange={(e) => save({ nScrambleFontSize: Number(e.target.value) })}
            />
          </Row>
          {bSaveFailed && (
            <p role="alert" className="py-2 text-sm text-warn-12">
              Settings could not be saved on this device. They apply until you reload.
            </p>
          )}
        </Section>

        <Section sTitle="Appearance">
          <Row sLabel="Override System Appearance">
            <Toggle bChecked={settings.bOverrideAppearance} onChange={(b) => save({ bOverrideAppearance: b })} />
          </Row>
          {settings.bOverrideAppearance && (
            <Row sLabel="Dark Mode">
              <Toggle bChecked={settings.bDarkMode} onChange={(b) => save({ bDarkMode: b })} />
            </Row>
          )}
        </Section>

        <Section sTitle="Tools">
          <div className="py-3">
            <h3 className="mb-2 text-sm">Average calculator</h3>
            <AverageCalculator />
          </div>
        </Section>

        <Section sTitle="Storage">
          <div className="flex min-h-12 items-center justify-between py-1" data-testid="persist-status">
            <span>Persistent storage</span>
            <span className="text-muted">{data.bPersisted === null ? "unknown" : data.bPersisted ? "yes" : "no"}</span>
          </div>
          <div className="flex min-h-12 items-center justify-between py-1">
            <span>Solves in this session</span>
            <span className="text-muted">{data.solves.length}</span>
          </div>
          <div className="flex min-h-12 items-center justify-between py-1">
            <span>Unsaved changes</span>
            <span className={data.pending.length > 0 ? "text-holding" : "text-muted"}>{data.pending.length}</span>
          </div>
        </Section>

        <Section sTitle="Error log">
          <div className="flex gap-2 py-2">
            <button type="button" className="rounded-lg bg-surface-2 px-3 py-2 text-sm" onClick={() => void copyLog()}>
              Copy
            </button>
            <button
              type="button"
              className="rounded-lg bg-surface-2 px-3 py-2 text-sm"
              onClick={() => void getDataStore().clearErrorLog().then(() => setLogVersion((n) => n + 1))}
            >
              Clear
            </button>
            {sCopyState && <span className="self-center text-sm text-muted">{sCopyState}</span>}
          </div>
          {aLog.length === 0 ? (
            <p className="py-2 text-sm text-muted">No errors recorded.</p>
          ) : (
            <ul className="max-h-80 overflow-y-auto py-2 font-mono text-xs select-text" data-testid="error-log">
              {aLog.map((entry, i) => (
                <li key={entry.nId ?? i} className="py-1 break-words">
                  <span className="text-muted">{formatDate(entry.createdAt)}</span> [{entry.source}] {entry.message}
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>
    </main>
  );
}
