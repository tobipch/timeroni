/**
 * Inspection alerts via Web Speech or a short beep. iOS only allows audio after
 * a user gesture, so unlockAudio() is called on presses and releases. If audio fails,
 * the visual warning still shows.
 */
export type AlertMode = "voice" | "beep" | "off";

let audioContext: AudioContext | null = null;
let bUnlocked = false;

function getAudioContext(): AudioContext | null {
  if (audioContext) return audioContext;
  if (typeof window === "undefined" || typeof window.AudioContext !== "function") return null;
  audioContext = new window.AudioContext();
  return audioContext;
}

/**
 * Called from every press and release: iOS counts only the end of a touch as a gesture, and it stops the audio
 * again whenever the app was in the background ("suspended" / "interrupted"), so one try is not enough.
 */
export function unlockAudio(): void {
  const ctx = getAudioContext();
  if (ctx && ctx.state !== "running") {
    ctx.resume().catch((error: unknown) => console.info("Audio unlock failed:", error));
  }
  if (bUnlocked || navigator.userActivation?.isActive === false) return;
  bUnlocked = true;
  if (typeof speechSynthesis !== "undefined") {
    // An empty utterance inside the gesture unlocks speech on iOS.
    const utterance = new SpeechSynthesisUtterance("");
    utterance.volume = 0;
    speechSynthesis.speak(utterance);
  }
}

function speak(sText: string): boolean {
  if (typeof speechSynthesis === "undefined") return false;
  speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(sText);
  utterance.lang = "en-US";
  speechSynthesis.speak(utterance);
  return true;
}

function beep(nFrequency: number): boolean {
  const ctx = getAudioContext();
  if (!ctx) return false;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.frequency.value = nFrequency;
  gain.gain.setValueAtTime(0.2, ctx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.15);
  osc.connect(gain).connect(ctx.destination);
  osc.start();
  osc.stop(ctx.currentTime + 0.15);
  return true;
}

/** Plays the alert for an inspection warning (8 s or 12 s). Never throws. */
export function playInspectionAlert(nWarningMs: 8000 | 12000, mode: AlertMode): void {
  if (mode === "off") return;
  try {
    if (mode === "voice" && speak(nWarningMs === 8000 ? "Eight seconds" : "Twelve seconds")) return;
    beep(nWarningMs === 8000 ? 660 : 880);
  } catch (error: unknown) {
    console.info("Inspection alert failed:", error);
  }
}

/** FMC / MultiBLD clock: one beep for "5 minutes left", a short series when the time is up. Never throws. */
export function playClockAlert(bEnd: boolean): void {
  try {
    if (!bEnd) {
      beep(660);
      return;
    }
    beep(880);
    window.setTimeout(() => beep(880), 250);
    window.setTimeout(() => beep(1100), 500);
  } catch (error: unknown) {
    console.info("Clock alert failed:", error);
  }
}
