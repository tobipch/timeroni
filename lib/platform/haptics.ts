/** Haptic feedback behind one function so a native bridge (Capacitor) can replace it. */
import { getSettings } from "@/lib/settings/settings";

export type HapticType = "ready" | "start" | "stop" | "warning" | "success" | "confirm";

const M_PATTERNS: Record<HapticType, number | number[]> = {
  ready: 15,
  start: 10,
  stop: 25,
  warning: [30, 60, 30],
  success: [10, 50, 10],
  confirm: 20,
};

/**
 * Whether this device can vibrate: phones and tablets with vibrate(). Chrome on a computer has the function but no motor.
 * False on iPhone and iPad (WebKit has no vibrate() in any browser or Home Screen app). The old iOS trick (click() on a
 * hidden <input type="checkbox" switch>) is gone on purpose: since iOS 26.5 only a real finger on the switch ticks.
 */
export function canVibrate(): boolean {
  return typeof navigator !== "undefined" && typeof navigator.vibrate === "function" && matchMedia("(pointer: coarse)").matches;
}

export function triggerHaptic(type: HapticType): void {
  // CubeTime "Haptic Feedback" setting.
  if (!canVibrate() || !getSettings().bHaptics) return;
  navigator.vibrate(M_PATTERNS[type]);
}
