"use client";
import { useRef, useState, type ReactNode } from "react";
import { clearBackground, prepareBackground, saveBackground, type PrepareProblem } from "@/lib/platform/backgroundImage";
import { A_BACKGROUND_KEYS, defaultsFor, type Settings } from "@/lib/settings/settings";

const M_PROBLEM: Record<PrepareProblem | "store", string> = {
  type: "That file is not a picture.",
  size: "That picture is too large (at most 40 MB).",
  decode: "This picture could not be read. Try a JPG, PNG or WebP.",
  store: "The picture could not be saved on this device (storage full or blocked).",
};

function SliderRow({ sLabel, sValue, children }: { sLabel: string; sValue: string; children: ReactNode }) {
  return (
    <label className="flex min-h-12 items-center justify-between gap-4 py-1">
      <span>
        {sLabel}: <span className="text-muted">{sValue}</span>
      </span>
      {children}
    </label>
  );
}

/**
 * "Background Image" (user request, as csTimer): a picture behind the timer (or every tab), stored on
 * this device only; darken, blur, card opacity and where it shows.
 */
export function BackgroundSetting({ settings, save }: { settings: Settings; save: (patch: Partial<Settings>) => void }) {
  const elFile = useRef<HTMLInputElement>(null);
  const [problem, setProblem] = useState<keyof typeof M_PROBLEM | null>(null);
  const [bBusy, setBusy] = useState(false);
  const bOn = settings.bBgImage;

  const choose = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    setProblem(null);
    const result = await prepareBackground(file);
    if (!result.bOk) {
      setProblem(result.problem);
      setBusy(false);
      return;
    }
    try {
      await saveBackground(result.blob);
      save({ bBgImage: true });
    } catch (cause: unknown) {
      console.warn("Background image not saved:", cause);
      setProblem("store");
    }
    setBusy(false);
  };
  const remove = async () => {
    setProblem(null);
    save({ bBgImage: false });
    try {
      await clearBackground();
    } catch (cause: unknown) {
      // The picture stays stored but is no longer shown; the next one replaces it.
      console.warn("Background image not removed:", cause);
    }
  };

  const slider = (nMin: number, nMax: number, nValue: number, onChange: (n: number) => void) => (
    <input type="range" min={nMin} max={nMax} step={1} className="w-40 accent-accent" value={nValue} disabled={!bOn} onChange={(e) => onChange(Number(e.target.value))} />
  );

  return (
    <>
      <div className="py-2">
        <p className="text-sm text-muted">Your own picture behind the timer, as in csTimer. It stays on this device: not synced and not in backups.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" disabled={bBusy} className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-white disabled:opacity-60" onClick={() => elFile.current?.click()}>
            {bBusy ? "Loading..." : bOn ? "Change Image" : "Choose Image"}
          </button>
          {bOn && (
            <button type="button" className="rounded-lg bg-surface-2 px-4 py-2 text-sm font-semibold" onClick={() => void remove()}>
              Remove Image
            </button>
          )}
        </div>
        <input
          ref={elFile}
          type="file"
          accept="image/*"
          className="hidden"
          aria-label="Background image file"
          data-testid="bg-file"
          onChange={(e) => {
            void choose(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
        {problem && (
          <p role="alert" className="mt-2 text-sm text-holding">
            {M_PROBLEM[problem]}
          </p>
        )}
      </div>
      {bOn && (
        <>
          <SliderRow sLabel="Darken" sValue={`${settings.nBgDim}%`}>
            {slider(0, 85, settings.nBgDim, (n) => save({ nBgDim: n }))}
          </SliderRow>
          <SliderRow sLabel="Blur" sValue={`${settings.nBgBlur} px`}>
            {slider(0, 24, settings.nBgBlur, (n) => save({ nBgBlur: n }))}
          </SliderRow>
          <SliderRow sLabel="Card Opacity" sValue={`${settings.nBgCardOpacity}%`}>
            {slider(20, 100, settings.nBgCardOpacity, (n) => save({ nBgCardOpacity: n }))}
          </SliderRow>
          <label className="flex min-h-12 items-center justify-between gap-4 py-1">
            <span>Show On</span>
            <select className="rounded-md bg-surface-2 px-2 py-1" value={settings.bgScope} onChange={(e) => save({ bgScope: e.target.value === "all" ? "all" : "timer" })}>
              <option value="timer">Timer</option>
              <option value="all">All Tabs</option>
            </select>
          </label>
          <button type="button" className="my-2 self-start rounded-lg bg-surface-2 px-3 py-2 text-sm font-semibold text-accent-text" onClick={() => save(defaultsFor(A_BACKGROUND_KEYS))}>
            Reset Background Options
          </button>
        </>
      )}
    </>
  );
}
