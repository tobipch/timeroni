"use client";
import { useState } from "react";

/**
 * Temporary test area (user request 2026-12-16): finds out whether Bluefy can show Timeroni in full screen.
 * Bluefy documents only `bluefy://open?url=`; the other links guess parameters. Each link opens this page
 * again with `?bf=<n>`, so the diagnostics say which link was used. Remove once the answer is known.
 */

const A_LINKS: readonly { sLabel: string; make: (sUrl: string) => string }[] = [
  { sLabel: "open?url= (encoded)", make: (s) => `bluefy://open?url=${encodeURIComponent(s)}` },
  { sLabel: "open?url= (plain)", make: (s) => `bluefy://open?url=${s}` },
  { sLabel: "&fullscreen=1", make: (s) => `bluefy://open?url=${encodeURIComponent(s)}&fullscreen=1` },
  { sLabel: "&fullscreen=true", make: (s) => `bluefy://open?url=${encodeURIComponent(s)}&fullscreen=true` },
  { sLabel: "&fullScreen=1", make: (s) => `bluefy://open?url=${encodeURIComponent(s)}&fullScreen=1` },
  { sLabel: "&mode=fullscreen", make: (s) => `bluefy://open?url=${encodeURIComponent(s)}&mode=fullscreen` },
  { sLabel: "&toolbar=0", make: (s) => `bluefy://open?url=${encodeURIComponent(s)}&toolbar=0` },
  { sLabel: "&hideToolbar=1", make: (s) => `bluefy://open?url=${encodeURIComponent(s)}&hideToolbar=1` },
  { sLabel: "&kiosk=1", make: (s) => `bluefy://open?url=${encodeURIComponent(s)}&kiosk=1` },
  { sLabel: "fullscreen?url=", make: (s) => `bluefy://fullscreen?url=${encodeURIComponent(s)}` },
  { sLabel: "bluefy://host/path", make: (s) => s.replace(/^https?:/, "bluefy:") },
  { sLabel: "bluefys://host/path", make: (s) => s.replace(/^https?:/, "bluefys:") },
  // Not Bluefy: the WebBLE browser (paid) documents webble://host/path and can hide its toolbars.
  { sLabel: "WebBLE: webble://host/path", make: (s) => s.replace(/^https?:\/\//, "webble://") },
];

interface FullscreenDoc {
  fullscreenEnabled?: boolean;
  webkitFullscreenEnabled?: boolean;
  fullscreenElement?: Element | null;
  webkitFullscreenElement?: Element | null;
  exitFullscreen?: () => Promise<void>;
  webkitExitFullscreen?: () => void;
}
interface FullscreenEl {
  requestFullscreen?: () => Promise<void>;
  webkitRequestFullscreen?: () => void;
}

/** Globals this browser adds to the page: names on window that a fresh blank frame does not have. */
function extraGlobals(): string {
  const elFrame = document.createElement("iframe");
  elFrame.style.display = "none";
  document.body.appendChild(elFrame);
  try {
    const base = elFrame.contentWindow ? new Set(Object.getOwnPropertyNames(elFrame.contentWindow)) : new Set<string>();
    const aOwn = Object.getOwnPropertyNames(window).filter((s) => !base.has(s) && !/^(\d+$|__next|_N_E|next|webpack|__webpack|TURBOPACK|__zod|__timeroni|__REACT)/i.test(s));
    return base.size === 0 ? "(no frame)" : aOwn.slice(0, 40).join(", ") || "none";
  } finally {
    elFrame.remove();
  }
}

const A_HANDLER_GUESSES = ["bluefy", "Bluefy", "fullscreen", "fullScreen", "setFullscreen", "toolbar", "app", "native", "bridge", "ble", "bluetooth", "webBluetooth", "requestDevice", "gatt", "device", "console", "log", "pwa", "navigation", "settings", "ui", "browser"];

/** What Bluefy injects: the message handlers it answers to (guessed names) and the source of its Web Bluetooth functions. */
function bluefyInternals(): string {
  const handlers = (window as unknown as { webkit?: { messageHandlers?: Record<string, unknown> } }).webkit?.messageHandlers;
  const aFound = handlers ? A_HANDLER_GUESSES.filter((s) => handlers[s] !== undefined) : [];
  const bt = (navigator as Navigator & { bluetooth?: object }).bluetooth;
  const aLines = [`Message handlers found: ${aFound.join(", ") || "none of the guessed names"}`];
  if (bt) {
    const aNames = new Set<string>([...Object.getOwnPropertyNames(bt), ...Object.getOwnPropertyNames(Object.getPrototypeOf(bt) ?? {})]);
    aLines.push(`navigator.bluetooth keys: ${[...aNames].join(", ")}`);
    for (const sName of aNames) {
      try {
        const value: unknown = (bt as Record<string, unknown>)[sName];
        if (typeof value === "function" && sName !== "constructor") aLines.push(`--- ${sName}:\n${Function.prototype.toString.call(value).slice(0, 1500)}`);
      } catch (error: unknown) {
        aLines.push(`--- ${sName}: not readable (${error instanceof Error ? error.message : String(error)})`);
      }
    }
  }
  return aLines.join("\n");
}

function diagnostics(): string {
  const doc = document as unknown as FullscreenDoc;
  const nav = navigator as Navigator & { standalone?: boolean };
  const aModes = ["fullscreen", "standalone", "minimal-ui", "browser"].filter((s) => window.matchMedia(`(display-mode: ${s})`).matches);
  const webkit = (window as unknown as { webkit?: { messageHandlers?: unknown } }).webkit;
  const nTest = new URLSearchParams(window.location.search).get("bf");
  return [
    `Test link: ${nTest ?? "none (opened directly)"}`,
    `URL: ${window.location.href}`,
    `User agent: ${navigator.userAgent}`,
    `Web Bluetooth: ${(navigator as Navigator & { bluetooth?: unknown }).bluetooth ? "yes" : "no"}`,
    `display-mode: ${aModes.join(", ") || "none"}`,
    `navigator.standalone: ${String(nav.standalone)}`,
    `fullscreenEnabled: ${String(doc.fullscreenEnabled)} / webkit: ${String(doc.webkitFullscreenEnabled)}`,
    `In full screen now: ${doc.fullscreenElement || doc.webkitFullscreenElement ? "yes" : "no"}`,
    `Window: ${window.innerWidth} x ${window.innerHeight}, screen: ${screen.width} x ${screen.height}, visual viewport: ${Math.round(window.visualViewport?.height ?? 0)}`,
    `webkit.messageHandlers: ${webkit?.messageHandlers ? "yes" : "no"}`,
    `Extra globals: ${extraGlobals()}`,
    bluefyInternals(),
  ].join("\n");
}

async function enterFullscreen(): Promise<string> {
  const el = document.documentElement as unknown as FullscreenEl;
  try {
    if (el.requestFullscreen) {
      await el.requestFullscreen();
      return "requestFullscreen(): ok";
    }
    if (el.webkitRequestFullscreen) {
      el.webkitRequestFullscreen();
      return "webkitRequestFullscreen(): called (no error)";
    }
    return "No fullscreen function in this browser.";
  } catch (error: unknown) {
    return `requestFullscreen() failed: ${error instanceof Error ? `${error.name}: ${error.message}` : String(error)}`;
  }
}

async function leaveFullscreen(): Promise<string> {
  const doc = document as unknown as FullscreenDoc;
  try {
    if (doc.exitFullscreen && doc.fullscreenElement) await doc.exitFullscreen();
    else if (doc.webkitExitFullscreen) doc.webkitExitFullscreen();
    return "Left full screen.";
  } catch (error: unknown) {
    return `exitFullscreen() failed: ${error instanceof Error ? error.message : String(error)}`;
  }
}

interface BleHandler {
  postMessage: (message: unknown) => void;
}
interface BluefyBluetooth {
  getAvailability?: () => Promise<boolean>;
  setScreenDimEnabled?: (bEnabled: boolean) => Promise<unknown>;
}

let aPosted: unknown[] = [];
let bHooked = false;

function bleHandler(): BleHandler | null {
  const handlers = (window as unknown as { webkit?: { messageHandlers?: Record<string, BleHandler | undefined> } }).webkit?.messageHandlers;
  return handlers?.ble ?? null;
}

/** Records every message Bluefy's page script sends to its "ble" handler (to learn the format of its commands). */
function hookBle(): string {
  const handler = bleHandler();
  if (!handler) return "No ble handler.";
  if (bHooked) return "Already hooked.";
  const post = handler.postMessage.bind(handler);
  try {
    Object.defineProperty(handler, "postMessage", {
      configurable: true,
      value: (message: unknown) => {
        aPosted.push(message);
        post(message);
      },
    });
    bHooked = true;
    return "Hooked.";
  } catch (error: unknown) {
    return `Hook failed: ${error instanceof Error ? error.message : String(error)}`;
  }
}

const stringify = (value: unknown) => {
  try {
    return JSON.stringify(value);
  } catch (error: unknown) {
    return `(not JSON: ${error instanceof Error ? error.message : String(error)})`;
  }
};

/** Calls two harmless Bluefy functions and shows the messages they send. */
async function captureBle(): Promise<string> {
  const sHook = hookBle();
  aPosted = [];
  const bt = (navigator as Navigator & { bluetooth?: BluefyBluetooth }).bluetooth;
  const aOut = [sHook];
  const settle = (p: Promise<unknown> | undefined, sName: string) =>
    p ? Promise.race([p.then((v) => `${sName} -> ${stringify(v)}`, (e: unknown) => `${sName} failed: ${stringify(e)}`), new Promise<string>((r) => setTimeout(() => r(`${sName}: no answer in 2 s`), 2000))]) : Promise.resolve(`${sName}: missing`);
  aOut.push(await settle(bt?.getAvailability?.(), "getAvailability"));
  aOut.push(await settle(bt?.setScreenDimEnabled?.(true), "setScreenDimEnabled(true)"));
  aOut.push(...aPosted.map((m, i) => `Message ${i + 1}: ${stringify(m)}`));
  return aOut.join("\n");
}

/** Sends the first captured message again with another intent value (to find commands Bluefy has beyond Bluetooth). */
function sendIntent(nIntent: number, bWithData: boolean): string {
  const handler = bleHandler();
  const template = aPosted[0];
  if (!handler || typeof template !== "object" || template === null) return "Capture first.";
  const message: Record<string, unknown> = { ...(template as Record<string, unknown>) };
  if (!("intent" in message)) return `No "intent" field in ${stringify(template)}`;
  message.intent = typeof message.intent === "number" ? nIntent : String(nIntent);
  if ("requestId" in message) message.requestId = `lab-${nIntent}-${Date.now()}`;
  if (bWithData) message.data = { enable: true };
  else delete message.data;
  try {
    handler.postMessage(message);
    return `Sent intent ${nIntent}: ${stringify(message)}`;
  } catch (error: unknown) {
    return `Intent ${nIntent} failed: ${error instanceof Error ? error.message : String(error)}`;
  }
}

/**
 * Code the browser injects into the page: own window properties whose functions are not native, and plain objects
 * that look like TypeScript enums (number <-> name both ways), e.g. a list of Bluefy's command names.
 */
function injectedCode(): string {
  const aOut: string[] = [];
  for (const sName of Object.getOwnPropertyNames(window)) {
    if (/^(\d+$|__next|_N_E|webpack|__webpack|TURBOPACK|__zod|__timeroni|__REACT)/i.test(sName)) continue;
    let value: unknown;
    try {
      value = (window as unknown as Record<string, unknown>)[sName];
    } catch (error: unknown) {
      aOut.push(`${sName}: not readable (${error instanceof Error ? error.message : String(error)})`);
      continue;
    }
    if (typeof value === "function") {
      const sSource = Function.prototype.toString.call(value);
      if (!sSource.includes("[native code]")) aOut.push(`function ${sName}:\n${sSource.slice(0, 2000)}`);
    } else if (value && typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype) {
      const aKeys = Object.keys(value);
      const bEnum = aKeys.length > 0 && aKeys.some((k) => /^\d+$/.test(k));
      if (bEnum || /intent|bluefy|native|ble|uuid|message|request|status/i.test(sName)) aOut.push(`object ${sName}: ${stringify(value).slice(0, 3000)}`);
    }
  }
  return aOut.join("\n") || "Nothing injected found on window.";
}

export function BluefyLab() {
  const [sResult, setResult] = useState("");
  const [sCopied, setCopied] = useState("");
  const [nIntent, setIntent] = useState(0);
  const [bWithData, setWithData] = useState(false);
  const sPage = `${window.location.origin}/settings`;
  const run = (sAction: string) => setResult(`${sAction}\n\n${diagnostics()}`);
  return (
    <section className="rounded-2xl bg-surface p-4 text-[15px]" data-testid="bluefy-lab">
      <h2 className="mb-2 text-sm font-semibold tracking-wide text-muted uppercase">Bluefy Full Screen Test</h2>
      <p className="text-sm text-muted">
        Temporary. Each link opens Timeroni in Bluefy in another way. Note which one shows no address bar, then tap Check in Bluefy and copy the
        result.
      </p>
      <ol className="mt-3 space-y-1">
        {A_LINKS.map((link, i) => (
          <li key={link.sLabel}>
            <a className="text-accent-text underline" href={link.make(`${sPage}?bf=${i + 1}#bluetooth`)}>
              {i + 1}. {link.sLabel}
            </a>
          </li>
        ))}
      </ol>
      <div className="mt-4 flex flex-wrap gap-2">
        <button type="button" className="rounded-lg bg-accent px-3 py-2 text-white" onClick={() => run("Check")}>
          Check
        </button>
        <button type="button" className="rounded-lg bg-accent px-3 py-2 text-white" onClick={() => void enterFullscreen().then(run)}>
          Try full screen
        </button>
        <button type="button" className="rounded-lg bg-surface-2 px-3 py-2" onClick={() => void leaveFullscreen().then(run)}>
          Leave full screen
        </button>
      </div>
      <p className="mt-4 text-sm text-muted">
        Bluefy commands: Capture shows how Bluefy&apos;s page talks to the app. Then Send intent tries one command number after the
        other; watch whether the address bar disappears. Some numbers may open the Bluetooth chooser; cancel it.
      </p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <button type="button" className="rounded-lg bg-accent px-3 py-2 text-white" onClick={() => void captureBle().then(setResult)}>
          Capture
        </button>
        <button
          type="button"
          className="rounded-lg bg-accent px-3 py-2 text-white"
          onClick={() => {
            setResult((sPrev) => `${sendIntent(nIntent, bWithData)}\n${sPrev}`);
            setIntent(nIntent + 1);
          }}
        >
          Send intent {nIntent}
        </button>
        <button type="button" className="rounded-lg bg-accent px-3 py-2 text-white" onClick={() => setResult(injectedCode())}>
          Injected code
        </button>
        <button type="button" className="rounded-lg bg-surface-2 px-3 py-2" onClick={() => setIntent(0)}>
          Reset to 0
        </button>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={bWithData} onChange={(e) => setWithData(e.target.checked)} />
          with data {"{ enable: true }"}
        </label>
      </div>
      {sResult && (
        <>
          <pre className="mt-3 overflow-x-auto rounded-lg bg-surface-2 p-3 text-xs whitespace-pre-wrap" data-testid="bluefy-lab-result">
            {sResult}
          </pre>
          <button
            type="button"
            className="mt-2 text-accent-text"
            onClick={() =>
              void navigator.clipboard.writeText(sResult).then(
                () => setCopied("Copied."),
                (error: unknown) => setCopied(`Copy failed: ${error instanceof Error ? error.message : String(error)}`),
              )
            }
          >
            Copy result
          </button>
          {sCopied && <span className="ml-3 text-sm text-muted">{sCopied}</span>}
        </>
      )}
    </section>
  );
}
