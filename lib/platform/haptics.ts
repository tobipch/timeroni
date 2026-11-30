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

let elSwitchLabel: HTMLLabelElement | null = null;

/**
 * iOS Safari has no vibrate(). Since iOS 18 toggling an <input type="checkbox" switch> gives a system
 * haptic tick, also when the toggle comes from a click() inside a user gesture. Older iOS: no effect.
 */
function iosHapticTick(): void {
  if (typeof document === "undefined") return;
  if (!elSwitchLabel) {
    elSwitchLabel = document.createElement("label");
    elSwitchLabel.setAttribute("aria-hidden", "true");
    elSwitchLabel.style.cssText = "position:fixed;left:-9999px;width:1px;height:1px;overflow:hidden";
    const elInput = document.createElement("input");
    elInput.type = "checkbox";
    elInput.setAttribute("switch", "");
    elInput.tabIndex = -1;
    elSwitchLabel.append(elInput);
    document.body.append(elSwitchLabel);
  }
  elSwitchLabel.click();
}

export function triggerHaptic(type: HapticType): void {
  if (typeof navigator === "undefined") return;
  // CubeTime "Haptic Feedback" setting.
  if (!getSettings().bHaptics) return;
  if (typeof navigator.vibrate === "function") {
    navigator.vibrate(M_PATTERNS[type]);
    return;
  }
  // Only explicit confirmations use the iOS fallback: the timer's own haptics stay as they were.
  if (type === "confirm") iosHapticTick();
}
