"use client";
import { connectStackmat, disconnectStackmat, useStackmat, type StackmatSnapshot } from "@/lib/platform/stackmat";

function statusText({ bSupported, status }: StackmatSnapshot): string {
  if (!bSupported) return "Unavailable";
  if (status === "connected") return "Stackmat connected";
  if (status === "waiting") return "No signal from the timer";
  return status === "connecting" ? "Connecting..." : "Not connected";
}

function infoText({ bSupported, status, bSound }: StackmatSnapshot): string {
  if (!bSupported) return "This browser cannot read an audio input.";
  if (status === "connected") return "Hands on the timer start an attempt; the time it measures is saved. Reset the timer before the next solve.";
  if (status !== "waiting") return "Connect the timer's data cable to the audio input of your computer, switch the timer on, then tap Connect and allow the microphone.";
  return bSound
    ? "There is sound, but not from a timer. Pick the audio input the cable is plugged into."
    : "The audio input is silent. Is the timer on, the cable plugged in, and the right audio input picked?";
}

/** Settings > Stackmat: a Stackmat timer on the audio input (data cable). */
export function StackmatSettings({ bTypingMode }: { bTypingMode: boolean }) {
  const stackmat = useStackmat();
  const { bSupported, status, aInputs, sInputId, sError } = stackmat;
  const bOpen = status === "waiting" || status === "connected";
  return (
    <section className={`rounded-2xl bg-surface p-4 ${bSupported ? "" : "text-muted"}`} data-testid="stackmat-section">
      <h2 className="mb-2 text-sm font-semibold tracking-wide text-muted uppercase">Stackmat Timer</h2>
      <div className="flex min-h-12 items-center justify-between gap-4 py-1">
        <span role="status" data-testid="stackmat-status">
          {statusText(stackmat)}
        </span>
        {bOpen ? (
          <button type="button" className="text-accent-text" onClick={() => disconnectStackmat(true)}>
            Disconnect
          </button>
        ) : (
          <button type="button" className="text-accent-text disabled:text-muted" disabled={!bSupported || status === "connecting"} onClick={() => void connectStackmat()}>
            Connect
          </button>
        )}
      </div>
      {aInputs.length > 0 && (
        <label className="flex min-h-12 items-center justify-between gap-4 py-1">
          <span className="shrink-0">Audio Input</span>
          <select
            aria-label="Audio Input"
            className="max-w-[60%] min-w-0 truncate rounded-md bg-surface-2 px-2 py-1"
            value={sInputId}
            disabled={status === "connecting"}
            onChange={(e) => void connectStackmat(e.target.value)}
          >
            <option value="">Default</option>
            {sInputId !== "" && !aInputs.some((i) => i.sId === sInputId) && <option value={sInputId}>Not plugged in</option>}
            {aInputs.map((i) => (
              <option key={i.sId} value={i.sId}>
                {i.sLabel}
              </option>
            ))}
          </select>
        </label>
      )}
      <p className="py-2 text-sm text-muted" data-testid="stackmat-info">
        {infoText(stackmat)}
        {bTypingMode && bSupported && <span className="block pt-1">Timer Mode is set to Typing in General: the timer is used only in Timer mode.</span>}
        {sError && <span className="block pt-1 text-warn-12">{sError}</span>}
      </p>
      <p className="py-2 text-sm text-muted">
        For the Speed Stacks G5 and other Stackmat timers with a data port. Computers with one shared headphone and microphone jack need a splitter or a
        USB audio adapter with a microphone input. The sound is only read on this device; nothing is recorded or sent.
      </p>
    </section>
  );
}
