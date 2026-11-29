/** Haptic feedback behind one function so a native bridge (Capacitor) can replace it. */
import { getSettings } from "@/lib/settings/settings";

export type HapticType = "ready" | "start" | "stop" | "warning" | "success";

const M_PATTERNS: Record<HapticType, number | number[]> = {
  ready: 15,
  start: 10,
  stop: 25,
  warning: [30, 60, 30],
  success: [10, 50, 10],
};

export function triggerHaptic(type: HapticType): void {
  // iOS Safari has no vibrate(); the feature check makes it a silent no-op there.
  if (typeof navigator === "undefined" || typeof navigator.vibrate !== "function") return;
  // CubeTime "Haptic Feedback" setting.
  if (!getSettings().bHaptics) return;
  navigator.vibrate(M_PATTERNS[type]);
}
