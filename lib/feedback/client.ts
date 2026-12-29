import { getInstallTarget } from "@/lib/platform/install";
import { timeoutSignal } from "@/lib/platform/timeoutSignal";
import { feedbackDeviceId, markFeedbackSent } from "./hint";
import type { FeedbackDevice, FeedbackRequest } from "./protocol";

/** Coarse device type for the admin list (iPadOS reports itself as a Mac). */
export function feedbackDevice(sUa: string, nMaxTouchPoints: number): FeedbackDevice {
  if (/iPhone|iPod/.test(sUa)) return "iPhone";
  if (/iPad/.test(sUa) || (/Macintosh/.test(sUa) && nMaxTouchPoints > 1)) return "iPad";
  return /Android/.test(sUa) ? "Android" : "Computer";
}

const N_TIMEOUT_MS = 20_000;

/** Sends one feedback; the result is null, or the message to show (the text stays in the field). */
export async function sendFeedback(sText: string, bWithAccount: boolean): Promise<string | null> {
  const body: FeedbackRequest = {
    text: sText.trim(),
    device: feedbackDevice(navigator.userAgent, navigator.maxTouchPoints),
    bInstalled: getInstallTarget().kind === "installed",
    bWithAccount,
    sDeviceId: feedbackDeviceId(),
  };
  try {
    const response = await fetch("/api/feedback", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: timeoutSignal(N_TIMEOUT_MS) });
    if (response.ok) {
      markFeedbackSent(Date.now());
      return null;
    }
    return response.status === 429 ? "That's the limit for today. Please try again tomorrow." : "Could not send. Please try again later.";
  } catch {
    // fetch rejects only without a connection (or without an answer in time).
    return "No connection. Please try again when you are online.";
  }
}
