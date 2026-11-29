"use client";
import { useState, type ReactNode } from "react";
import { Modal } from "@/components/Modal";
import { updateSettings, type Settings } from "@/lib/settings/settings";

interface Props {
  bOpen: boolean;
  settings: Settings;
  onClose: () => void;
}

function Row({ sLabel, children }: { sLabel: string; children: ReactNode }) {
  return (
    <label className="flex min-h-11 items-center justify-between gap-4 py-1">
      <span>{sLabel}</span>
      {children}
    </label>
  );
}

function Toggle({ bChecked, onChange }: { bChecked: boolean; onChange: (b: boolean) => void }) {
  return <input type="checkbox" className="h-5 w-5 accent-accent" checked={bChecked} onChange={(e) => onChange(e.target.checked)} />;
}

export function SettingsDialog({ bOpen, settings, onClose }: Props) {
  const [bSaveFailed, setSaveFailed] = useState(false);
  const save = (patch: Partial<Settings>) => setSaveFailed(!updateSettings(patch));
  return (
    <Modal sTitle="Settings" bOpen={bOpen} onClose={onClose}>
      <div className="flex flex-col divide-y divide-surface-2">
        <Row sLabel={`Hold time: ${settings.nHoldMs} ms`}>
          <input
            type="range"
            min={0}
            max={1000}
            step={50}
            className="w-40 accent-accent"
            value={settings.nHoldMs}
            onChange={(e) => save({ nHoldMs: Number(e.target.value) })}
          />
        </Row>
        <Row sLabel="WCA inspection (15 s)">
          <Toggle bChecked={settings.bInspection} onChange={(b) => save({ bInspection: b })} />
        </Row>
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
        <Row sLabel="Hide time while solving">
          <Toggle bChecked={settings.bHideTimeWhileRunning} onChange={(b) => save({ bHideTimeWhileRunning: b })} />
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
      </div>
      {bSaveFailed && (
        <p role="alert" className="mt-3 text-sm text-warn-12">
          Settings could not be saved on this device. They apply until you reload.
        </p>
      )}
      <div className="mt-4 flex justify-end">
        <button type="button" className="rounded-lg bg-accent px-4 py-2 font-semibold text-bg" onClick={onClose}>
          Done
        </button>
      </div>
    </Modal>
  );
}
