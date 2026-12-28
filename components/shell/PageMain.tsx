import type { ReactNode } from "react";

/**
 * Root of a tab page, built like the timer screen: a fixed full-screen frame with an absolutely positioned
 * layer inside that holds the page (and scrolls). Installed iPhone apps (iOS 26+) pick the status bar fill
 * from the fixed element at the top centre; with the fixed frame itself scrolling, iOS painted a black band
 * there, while the timer's structure lets the background show through up to the camera. Without a background image the
 * frame is filled (.page-frame, globals.css): a see-through one left the colour of the timer's picture in the status bar.
 * iOS looks only once, when the frame appears, so it must be opaque from the start: only the layer inside fades in.
 */
export function PageMain({ sClassName = "overflow-y-auto", sTestId, children }: { sClassName?: string; sTestId?: string; children: ReactNode }) {
  return (
    <main className="page-frame fixed inset-0 overflow-hidden" data-testid={sTestId}>
      <div className={`page-pad absolute inset-0 ${sClassName}`}>{children}</div>
    </main>
  );
}
