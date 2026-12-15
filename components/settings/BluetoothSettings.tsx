"use client";
import { useSyncExternalStore } from "react";
import { connectBtTimer, disconnectBtTimer, useBtTimer, type BtSupport } from "@/lib/platform/btTimer";

const S_BLUEFY_URL = "https://apps.apple.com/app/id1492822055";
const S_APP_URL = "timeroni.vercel.app";

type Platform = "ios" | "android" | "desktop";

function getPlatform(): Platform {
  const sUa = navigator.userAgent;
  // iPadOS reports itself as a Mac; the touch points give it away.
  if (/iPhone|iPad|iPod/.test(sUa) || (/Macintosh/.test(sUa) && navigator.maxTouchPoints > 1)) return "ios";
  return /Android/.test(sUa) ? "android" : "desktop";
}

const subscribeNothing = () => () => undefined;

/** What to do when this browser cannot connect: short steps for the user's platform. */
function Help({ support, platform }: { support: BtSupport; platform: Platform }) {
  if (support === "no-adapter") {
    return (
      <div data-testid="bt-help">
        <p className="font-semibold">Bluetooth is off or missing</p>
        <p className="mt-1 text-muted">Turn on Bluetooth on this device, then reload this page.</p>
      </div>
    );
  }
  if (platform === "ios") {
    return (
      <div data-testid="bt-help">
        <p className="font-semibold">Not available in Safari on iPhone and iPad</p>
        <p className="mt-1 text-muted">Apple does not let websites use Bluetooth in Safari or in apps added to the Home Screen. The free Bluefy browser can.</p>
        <ol className="mt-3 list-decimal space-y-1.5 pl-5">
          <li>
            Install{" "}
            <a href={S_BLUEFY_URL} target="_blank" rel="noopener noreferrer" className="text-accent-text underline">
              Bluefy - Web BLE Browser
            </a>{" "}
            from the App Store.
          </li>
          <li>Open Bluefy and go to {S_APP_URL}.</li>
          <li>Sign in with WCA Sync there, so your solves are in both places.</li>
          <li>Open Settings &gt; Bluetooth in Bluefy and tap Connect.</li>
        </ol>
      </div>
    );
  }
  return (
    <div data-testid="bt-help">
      <p className="font-semibold">Not available in this browser</p>
      <p className="mt-1 text-muted">
        {platform === "android"
          ? `Open ${S_APP_URL} in Chrome, Edge or Samsung Internet.`
          : `Open ${S_APP_URL} in Chrome or Edge. Safari and Firefox cannot use Bluetooth.`}{" "}
        Sign in with WCA Sync there to keep your solves.
      </p>
    </div>
  );
}

/** Settings > Bluetooth: connect a GAN timer, or (greyed out) why this browser cannot and what to do. */
export function BluetoothSettings({ bTypingMode }: { bTypingMode: boolean }) {
  const bt = useBtTimer();
  const platform = useSyncExternalStore(subscribeNothing, getPlatform, () => "desktop" as const);
  const bBlocked = bt.support === "no-api" || bt.support === "no-adapter";
  const bConnected = bt.status === "connected";
  let sStatus = "Not connected";
  if (bConnected) sStatus = `${bt.sDeviceName ?? "Timer"} connected`;
  else if (bt.status === "connecting") sStatus = "Connecting...";
  return (
    <>
      {bBlocked && (
        <section className="rounded-2xl bg-surface p-4 text-[15px]">
          <Help support={bt.support} platform={platform} />
        </section>
      )}
      <section className={`rounded-2xl bg-surface p-4 ${bBlocked ? "text-muted" : ""}`} data-testid="bt-section">
        <h2 className="mb-2 text-sm font-semibold tracking-wide text-muted uppercase">Bluetooth Timer</h2>
        <div className="flex min-h-12 items-center justify-between gap-4 py-1">
          <span data-testid="bt-status">{bBlocked ? "Unavailable" : sStatus}</span>
          {bConnected ? (
            <button type="button" className="text-accent-text" onClick={() => disconnectBtTimer(true)}>
              Disconnect
            </button>
          ) : (
            <button
              type="button"
              className="text-accent-text disabled:text-muted"
              disabled={bt.support !== "ok" || bt.status === "connecting"}
              onClick={() => void connectBtTimer()}
            >
              Connect
            </button>
          )}
        </div>
        <p className="py-2 text-sm text-muted" data-testid="bt-timer-info">
          {bConnected
            ? "Hands on the timer start an attempt; the time it measures is saved."
            : "Works with the GAN Smart Timer and the GAN Halo Smart Timer (Smart version). Switch the timer on, then tap Connect and pick it."}
          {bTypingMode && !bBlocked && <span className="block pt-1">Timer Mode is set to Typing in General: the timer is used only in Timer mode.</span>}
          {bt.sError && <span className="block pt-1 text-warn-12">{bt.sError}</span>}
        </p>
      </section>
    </>
  );
}
