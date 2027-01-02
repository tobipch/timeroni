"use client";
import { useEffect, useSyncExternalStore } from "react";
import { getServerSettings, getSettings, subscribeSettings } from "@/lib/settings/settings";

/** Easter egg "13 Sterne": numbers as emojis while it is on (docs/ui.md); its code loads only then. */
export function StarsGate() {
  const bOn = useSyncExternalStore(subscribeSettings, getSettings, getServerSettings).bThirteenStars;
  useEffect(() => {
    if (!bOn) return;
    let stop: (() => void) | null = null;
    let bCancelled = false;
    import("@/lib/stars/emojiDigits")
      .then((m) => {
        if (!bCancelled) stop = m.startEmojiDigits();
      })
      // Offline before it was ever loaded: the numbers just stay numbers.
      .catch((error: unknown) => console.error("Could not load 13 Sterne:", error));
    return () => {
      bCancelled = true;
      stop?.();
    };
  }, [bOn]);
  return null;
}
