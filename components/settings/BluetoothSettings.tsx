"use client";
import { useState, useSyncExternalStore } from "react";
import { connectBtTimer, disconnectBtTimer, useBtTimer, type BtSupport } from "@/lib/platform/btTimer";
import { answerMacRequest, connectSmartCube, disconnectSmartCube, normalizeMac, resetSmartCube, useSmartCube } from "@/lib/platform/smartCube";
import { BluefyLab } from "./BluefyLab";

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
      <SmartCubeSection bBlocked={bBlocked} bTypingMode={bTypingMode} />
      {platform === "ios" && <BluefyLab />}
    </>
  );
}

/** GAN cubes need their MAC address for the encryption; most browsers cannot read it from the cube. */
function MacField({ sDeviceName }: { sDeviceName: string }) {
  const [sMac, setMac] = useState("");
  const bValid = normalizeMac(sMac) !== null;
  return (
    <form
      className="mt-2 rounded-xl bg-surface-2 p-3 text-sm"
      data-testid="smart-cube-mac"
      onSubmit={(e) => {
        e.preventDefault();
        if (bValid) answerMacRequest(sMac);
      }}
    >
      <label className="block font-semibold" htmlFor="smart-cube-mac-input">
        Bluetooth address of {sDeviceName}
      </label>
      <p className="mt-1 text-muted">
        The browser cannot read it from this cube. GAN&apos;s app shows it in the cube&apos;s details. It is asked only once. (Chrome reads it by itself
        when &quot;Experimental Web Platform features&quot; is on in chrome://flags.)
      </p>
      <input
        id="smart-cube-mac-input"
        className="mt-2 w-full rounded-md bg-surface px-2 py-1.5 font-mono"
        placeholder="AB:CD:EF:12:34:56"
        autoComplete="off"
        spellCheck={false}
        value={sMac}
        onChange={(e) => setMac(e.target.value)}
      />
      <div className="mt-2 flex justify-end gap-4">
        <button type="button" className="text-accent-text" onClick={() => answerMacRequest(null)}>
          Cancel
        </button>
        <button type="submit" className="font-semibold text-accent-text disabled:text-muted" disabled={!bValid}>
          Connect
        </button>
      </div>
    </form>
  );
}

/** Settings > Bluetooth > Smart Cube: GAN and MoYu cubes for 3x3, OH and 3BLD sessions. */
function SmartCubeSection({ bBlocked, bTypingMode }: { bBlocked: boolean; bTypingMode: boolean }) {
  const cube = useSmartCube();
  const bt = useBtTimer();
  const bConnected = cube.status === "connected";
  let sStatus = "Not connected";
  if (bConnected) sStatus = `${cube.sDeviceName ?? "Smart cube"} connected${cube.nBattery !== null ? ` (${cube.nBattery} %)` : ""}`;
  else if (cube.status === "connecting") sStatus = "Connecting...";
  return (
    <section className={`rounded-2xl bg-surface p-4 ${bBlocked ? "text-muted" : ""}`} data-testid="smart-cube-section">
      <h2 className="mb-2 text-sm font-semibold tracking-wide text-muted uppercase">Smart Cube</h2>
      <div className="flex min-h-12 items-center justify-between gap-4 py-1">
        <span data-testid="smart-cube-status">{bBlocked ? "Unavailable" : sStatus}</span>
        {bConnected ? (
          <button type="button" className="text-accent-text" onClick={() => disconnectSmartCube(true)}>
            Disconnect
          </button>
        ) : (
          <button
            type="button"
            className="text-accent-text disabled:text-muted"
            disabled={bt.support !== "ok" || cube.status === "connecting"}
            onClick={() => void connectSmartCube()}
          >
            Connect
          </button>
        )}
      </div>
      {cube.sMacRequest !== null && <MacField sDeviceName={cube.sMacRequest} />}
      {bConnected && (
        <div className="flex min-h-12 items-center justify-between gap-4 py-1">
          <span>Cube is solved but shown as not solved?</span>
          <button type="button" className="text-accent-text" onClick={resetSmartCube}>
            Reset
          </button>
        </div>
      )}
      <p className="py-2 text-sm text-muted" data-testid="smart-cube-info">
        GAN (Gen 2 to 4, e.g. GAN356 i3, i Carry, 12 ui, 14 ui) and MoYu (WCU MY32, AI 2023) smart cubes. In 3x3, OH and 3BLD sessions the
        scramble is followed on the cube and the timer stops when the cube is solved. 3x3 and OH: your first turn after the scramble starts the
        timer. 3BLD: start the timer on the screen as usual.
        {bTypingMode && !bBlocked && <span className="block pt-1">Timer Mode is set to Typing in General: the cube is used only in Timer mode.</span>}
        {cube.sError && <span className="block pt-1 text-warn-12">{cube.sError}</span>}
      </p>
    </section>
  );
}
