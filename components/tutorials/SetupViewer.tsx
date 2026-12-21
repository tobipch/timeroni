"use client";
import { useEffect, useEffectEvent, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { CheckIcon, ChevronRightIcon, CloseIcon, CloudUpIcon, PlayCardIcon } from "@/components/Icons";
import { useBtTimer } from "@/lib/platform/btTimer";
import { getServerSettings, getSettings, subscribeSettings, updateSettings } from "@/lib/settings/settings";
import { getAccount, getServerAccount, subscribeAccount } from "@/lib/sync/client";
import { A_SETUP, setupOptions, type SetupOption, type SetupPreview } from "@/lib/tutorials/setup";
import { getTutorial, visibleCards } from "@/lib/tutorials/content";
import { getServerTutorialProgress, getTutorialProgress, markSeen, subscribeTutorialProgress } from "@/lib/tutorials/progress";
import { replaceGroup } from "@/components/settings/settingsGroup";
import { DpContext, N_SCENE_H, N_SCENE_W, Pill, Scramble, Screen, Tabs, Time, useDp } from "./scenes";
import { useTutorialView } from "./useTutorialView";

const N_SWIPE_CLOSE_PX = 80;

/** Colour sets for the theme previews: the tile shows that theme whatever the app's own theme is. */
const DARK_VARS = { "--color-bg": "#000000", "--color-surface": "#1e1f21", "--color-fg": "#ffffff", "--color-muted": "#909296" } as CSSProperties;
const LIGHT_VARS = { "--color-bg": "#f0f2fa", "--color-surface": "#ffffff", "--color-fg": "#000000", "--color-muted": "#656669" } as CSSProperties;

function StatsCells({ bRow = false }: { bRow?: boolean }) {
  const d = useDp();
  return (
    <div className={`grid gap-1 rounded-xl bg-surface p-2 ${bRow ? "grid-cols-4" : "flex-1 grid-cols-2"}`}>
      {[
        ["ao5", "11.421"],
        ["ao12", "11.873"],
        ["ao100", "12.302"],
        ["mean", "12.414"],
      ].map(([sLabel, sValue]) => (
        <div key={sLabel} className="text-[9px] font-bold text-muted uppercase">
          {sLabel}
          <b className="block font-mono text-[13px] text-fg">{d(sValue ?? "")}</b>
        </div>
      ))}
    </div>
  );
}

const S_IMAGE = "rounded-xl bg-surface bg-[repeating-linear-gradient(90deg,transparent_0_14px,rgb(128_128_128/.25)_14px_15px),repeating-linear-gradient(0deg,transparent_0_14px,rgb(128_128_128/.25)_14px_15px)]";

/** The bottom cards of the timer for each scramble picture size (as in `footerLayout`). */
function Footer({ size }: { size: "none" | "small" | "medium" | "large" }) {
  if (size === "large")
    return (
      <div className="absolute inset-x-2.5 bottom-[46px] flex h-[170px] flex-col gap-1.5">
        <div className={`flex-1 ${S_IMAGE}`} />
        <StatsCells bRow />
      </div>
    );
  return (
    <div className={`absolute inset-x-2.5 bottom-[46px] flex gap-2 ${size === "medium" ? "h-[110px]" : size === "none" ? "h-[52px]" : "h-[84px]"}`}>
      {size !== "none" && <div className={`${size === "medium" ? "flex-[0_0_55%]" : "flex-[0_0_46%]"} ${S_IMAGE}`} />}
      <StatsCells bRow={size === "none"} />
    </div>
  );
}

function TimerPreview({ preview }: { preview: Extract<SetupPreview, { kind: "timer" }> }) {
  const sColor = preview.sColor === "ready" ? "var(--color-ready)" : preview.sColor === "warn" ? "var(--color-warn-12)" : undefined;
  return (
    <>
      {preview.bChrome !== false && <Pill />}
      {preview.bChrome !== false && <Scramble />}
      <Time sText={preview.sTime} sColor={sColor} nSize={preview.sTime.length <= 3 ? 52 : 40} />
      {preview.sNote && <span className="absolute inset-x-0 top-[222px] text-center text-[20px] font-bold text-muted">{preview.sNote}</span>}
      {preview.footer !== "none" || preview.bChrome !== false ? <Footer size={preview.footer ?? "small"} /> : null}
      {preview.bChrome !== false && <Tabs />}
    </>
  );
}

function PreviewContent({ preview }: { preview: SetupPreview }) {
  switch (preview.kind) {
    case "timer":
      return <TimerPreview preview={preview} />;
    case "typing":
      return (
        <>
          <Pill />
          <Scramble />
          <div className="absolute inset-x-10 top-[150px] h-14 border-b-2 border-accent text-center font-mono text-[34px] font-bold">12.53</div>
          <Tabs />
        </>
      );
    case "bluetooth":
      return (
        <>
          <Pill />
          <Scramble />
          <Time sText="0.000" />
          <div className="absolute inset-x-8 top-[236px] flex h-10 items-center justify-between rounded-2xl bg-surface px-1.5">
            <span className="h-6 w-14 rounded-full bg-muted/30" />
            <span className="font-mono text-[13px] font-bold text-ready">0.000</span>
            <span className="h-6 w-14 rounded-full bg-muted/30" />
          </div>
          <Tabs />
        </>
      );
    case "theme":
      return <TimerPreview preview={{ kind: "timer", sTime: "0.000" }} />;
  }
}

/** A small timer screen showing one option (theme previews use their own colours). */
function Preview({ preview }: { preview: SetupPreview }) {
  if (preview.kind === "theme" && preview.theme === "auto")
    return (
      <div className="relative" style={{ width: N_SCENE_W, height: N_SCENE_H }}>
        <div className="absolute inset-0" style={DARK_VARS}>
          <Screen>
            <PreviewContent preview={preview} />
          </Screen>
        </div>
        <div className="absolute inset-0" style={{ ...LIGHT_VARS, clipPath: "polygon(100% 0, 100% 100%, 0 100%)" }}>
          <Screen>
            <PreviewContent preview={preview} />
          </Screen>
        </div>
      </div>
    );
  const style = preview.kind === "theme" ? (preview.theme === "dark" ? DARK_VARS : LIGHT_VARS) : undefined;
  return (
    <div style={style}>
      <Screen>
        <PreviewContent preview={preview} />
      </Screen>
    </div>
  );
}

function OptionTile({ option, nWidth, bChosen, onPick }: { option: SetupOption; nWidth: number; bChosen: boolean; onPick: () => void }) {
  const nScale = nWidth / N_SCENE_W;
  return (
    <button type="button" aria-pressed={bChosen} className="flex flex-col items-center" style={{ width: nWidth }} onClick={onPick} data-testid={`setup-option-${option.id}`}>
      <span
        aria-hidden="true"
        className={`relative block overflow-hidden rounded-[14px] ${bChosen ? "outline-3 outline-offset-3 outline-accent-text" : "outline-1 outline-fg/15"}`}
        style={{ width: nWidth, height: N_SCENE_H * nScale }}
      >
        <span className="absolute top-0 left-0 block origin-top-left" style={{ transform: `scale(${nScale})` }}>
          <Preview preview={option.preview} />
        </span>
      </span>
      <span className={`mt-3 flex items-center gap-1 text-[15px] font-bold ${bChosen ? "text-accent-text" : ""}`}>
        {bChosen && <CheckIcon width="14" height="14" />}
        {option.sLabel}
      </span>
      {option.sSub && <span className="text-[12px] text-muted">{option.sSub}</span>}
    </button>
  );
}

function Header({ nStep, nSteps, onClose }: { nStep: number; nSteps: number; onClose: () => void }) {
  return (
    <>
      <div className="flex gap-1 px-3.5 pt-1" aria-hidden="true">
        {Array.from({ length: nSteps }, (_, i) => (
          <span key={i} className={`h-[3px] flex-1 rounded-full ${i <= nStep ? "bg-fg" : "bg-fg/25"}`} />
        ))}
      </div>
      <div className="flex items-center justify-between px-4 pt-2">
        <span className="text-[15px] font-semibold text-fg/85">
          Setup <span className="font-normal text-muted">{nStep + 1} of {nSteps}</span>
        </span>
        <button type="button" aria-label="Close" className="-mr-1 flex h-9 w-9 items-center justify-center rounded-full text-fg/85" onClick={onClose}>
          <CloseIcon />
        </button>
      </div>
    </>
  );
}

const S_BUTTON = "h-[50px] flex-1 rounded-[14px] text-[16px] font-bold";

/**
 * Setup (user request 2026-12-21, variant B): one question per card, the options side by side as small timer
 * screens; a tap applies the setting at once. Then a summary (each line jumps back), when not signed in a WCA
 * Sync suggestion, and while Basics is not seen to the end the suggestion to watch it. Nothing moves on by itself.
 */
export function SetupViewer({ onClose }: { onClose: () => void }) {
  const settings = useSyncExternalStore(subscribeSettings, getSettings, getServerSettings);
  const account = useSyncExternalStore(subscribeAccount, getAccount, getServerAccount);
  const progress = useSyncExternalStore(subscribeTutorialProgress, getTutorialProgress, getServerTutorialProgress);
  const bt = useBtTimer();
  const bBluetooth = bt.support === "ok";
  const [nStep, setStep] = useState(0);
  const [bGan, setGan] = useState(false);
  const [bSaveFailed, setSaveFailed] = useState(false);
  const start = useRef<{ nX: number; nY: number } | null>(null);

  const bOfferSync = account.status === "ready" && account.bConfigured && account.user === null;
  const view = useTutorialView();
  const nBasicsCards = visibleCards(getTutorial("basics"), view).length;
  // Decided when the Setup opens, so the card does not vanish once Basics is watched elsewhere.
  const [bOfferBasics] = useState(() => (progress.basics ?? 0) < nBasicsCards);
  const nQuestions = A_SETUP.length;
  const nSyncStep = bOfferSync ? nQuestions + 1 : -1;
  const nSteps = nQuestions + 1 + (bOfferSync ? 1 : 0) + (bOfferBasics ? 1 : 0);
  const question = A_SETUP[nStep];

  useEffect(() => markSeen("setup", Math.min(nStep + 1, nQuestions + 1)), [nStep, nQuestions]);

  const go = (nTo: number) => {
    if (nTo >= nSteps) onClose();
    else setStep(Math.max(0, nTo));
  };
  const onKey = useEffectEvent((e: KeyboardEvent) => {
    if (e.key === "Escape") onClose();
  });
  useEffect(() => {
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const pick = (option: SetupOption) => {
    if (question?.id === "timing") setGan(option.id === "gan");
    setSaveFailed(!updateSettings(option.patch));
  };
  const chosenId = (q: (typeof A_SETUP)[number]): string | null => {
    if (q.id === "timing" && bGan) return "gan";
    return q.aOptions[q.current(settings)]?.id ?? null;
  };

  let body: ReactNode;
  if (question) {
    const aOptions = setupOptions(question, bBluetooth);
    const nWidth = aOptions.length === 2 ? 156 : aOptions.length === 4 ? 128 : 106;
    body = (
      <>
        <div className="px-7 pt-5">
          <h2 className="text-[28px] leading-tight font-bold">{question.sTitle}</h2>
          <p className="mt-1.5 text-[16px] leading-snug text-fg/70">{question.sText}</p>
        </div>
        <div className="mt-6 grid justify-center gap-x-4 gap-y-5" style={{ gridTemplateColumns: `repeat(${aOptions.length === 3 ? 3 : 2}, ${nWidth}px)` }}>
          {aOptions.map((option) => (
            // Previews follow "Times Displayed To"; the decimals question shows each option's own.
            <DpContext key={option.id} value={question.id === "decimals" ? (option.id === "2" ? 2 : 3) : view.nDp}>
              <OptionTile option={option} nWidth={nWidth} bChosen={chosenId(question) === option.id} onPick={() => pick(option)} />
            </DpContext>
          ))}
        </div>
      </>
    );
  } else if (nStep === nQuestions) {
    body = (
      <div className="px-5 pt-5">
        <h2 className="mx-2 text-[28px] leading-tight font-bold">Your setup</h2>
        <p className="mx-2 mt-1.5 mb-4 text-[16px] text-fg/70">Tap a line to change it. Everything is also in Settings.</p>
        <ul className="divide-y divide-fg/10 overflow-hidden rounded-[14px] bg-surface" data-testid="setup-summary">
          {A_SETUP.map((q, i) => (
            <li key={q.id}>
              <button type="button" className="flex min-h-12 w-full items-center justify-between gap-3 px-4 py-2.5 text-left text-[16px]" onClick={() => setStep(i)}>
                <span>{q.sTitle.replace(/\?$/, "")}</span>
                <span className="flex items-center gap-1 text-muted">
                  {q.aOptions.find((o) => o.id === chosenId(q))?.sLabel ?? "Custom"}
                  <ChevronRightIcon width="16" height="16" />
                </span>
              </button>
            </li>
          ))}
        </ul>
        {bGan && (
          <button type="button" className="mt-4 w-full rounded-[14px] bg-surface px-4 py-3 text-left text-[15px] text-accent-text" onClick={() => replaceGroup("bluetooth")}>
            Connect your GAN timer in Settings, Bluetooth
          </button>
        )}
      </div>
    );
  } else if (nStep === nSyncStep) {
    body = (
      <div className="flex flex-col items-center px-8 pt-16 text-center" data-testid="setup-sync">
        <span className="flex h-20 w-20 items-center justify-center rounded-full bg-muted/25 text-muted">
          <CloudUpIcon width="40" height="40" strokeWidth="1.75" />
        </span>
        <h2 className="mt-6 text-[28px] leading-tight font-bold">Keep your solves safe</h2>
        <p className="mt-2 text-[16px] leading-snug text-fg/70">
          Your solves live on this device. Sign in with your WCA account to back them up and use them on your other devices.
        </p>
        <button type="button" className={`${S_BUTTON} mt-8 w-full flex-none bg-accent text-white`} onClick={() => replaceGroup("sync")}>
          Set up WCA Sync
        </button>
      </div>
    );
  } else {
    body = (
      <div className="flex flex-col items-center px-8 pt-16 text-center" data-testid="setup-basics">
        <span className="flex h-20 w-20 items-center justify-center rounded-full bg-[#1f9a6a] text-white">
          <PlayCardIcon width="40" height="40" />
        </span>
        <h2 className="mt-6 text-[28px] leading-tight font-bold">Learn the basics</h2>
        <p className="mt-2 text-[16px] leading-snug text-fg/70">
          Timing, swipes, penalties, sessions and your solves. {nBasicsCards} short cards, about 1 min.
        </p>
        <button type="button" className={`${S_BUTTON} mt-8 w-full flex-none bg-accent text-white`} onClick={() => replaceGroup("tutorial-basics")}>
          Watch Basics
        </button>
      </div>
    );
  }

  const bLast = nStep === nSteps - 1;
  // The sync and Basics cards have their own main button; the footer then only skips.
  const bOffer = nStep > nQuestions;
  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Setup"
      data-testid="setup-viewer"
      className="fixed inset-0 z-[60] flex flex-col overflow-y-auto bg-bg pt-[calc(env(safe-area-inset-top)+10px)] pb-[calc(env(safe-area-inset-bottom)+16px)] text-fg"
      onPointerDown={(e) => {
        start.current = { nX: e.clientX, nY: e.clientY };
      }}
      onPointerUp={(e) => {
        const from = start.current;
        start.current = null;
        if (!from) return;
        const nDy = e.clientY - from.nY;
        if (nDy > N_SWIPE_CLOSE_PX && nDy > Math.abs(e.clientX - from.nX) * 1.5) onClose();
      }}
    >
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col">
        <Header nStep={nStep} nSteps={nSteps} onClose={onClose} />
        <div className="flex-1">{body}</div>
        {bSaveFailed && (
          <p role="alert" className="px-7 pt-2 text-sm text-warn-12">
            Settings could not be saved on this device. They apply until you reload.
          </p>
        )}
        <div className="flex gap-2.5 px-7 pt-4">
          {nStep > 0 && (
            <button type="button" className={`${S_BUTTON} bg-surface`} onClick={() => go(nStep - 1)}>
              Back
            </button>
          )}
          <button type="button" className={`${S_BUTTON} ${bOffer ? "bg-surface" : "bg-accent text-white"}`} onClick={() => go(nStep + 1)}>
            {bOffer ? "Not now" : bLast ? "Done" : "Next"}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
