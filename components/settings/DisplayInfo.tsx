"use client";
import { useEffect, useState } from "react";

interface Info {
  bStandalone: boolean;
  nViewportW: number;
  nViewportH: number;
  nScreenH: number;
  nSafeTop: number;
  nSafeBottom: number;
}

/** Reads the safe-area insets as the browser applies them (env() is not readable from script). */
function safeAreaInsets(): { nTop: number; nBottom: number } {
  const elProbe = document.createElement("div");
  elProbe.style.cssText = "position:fixed;visibility:hidden;padding-top:env(safe-area-inset-top);padding-bottom:env(safe-area-inset-bottom)";
  document.body.append(elProbe);
  const style = getComputedStyle(elProbe);
  const result = { nTop: parseFloat(style.paddingTop) || 0, nBottom: parseFloat(style.paddingBottom) || 0 };
  elProbe.remove();
  return result;
}

function readInfo(): Info {
  const { nTop, nBottom } = safeAreaInsets();
  const nav = navigator as Navigator & { standalone?: boolean };
  return {
    bStandalone: nav.standalone === true || window.matchMedia("(display-mode: standalone)").matches,
    nViewportW: window.innerWidth,
    nViewportH: window.innerHeight,
    nScreenH: window.screen.height,
    nSafeTop: nTop,
    nSafeBottom: nBottom,
  };
}

/** Screen and safe-area values of this device, to diagnose layout gaps on installed apps. */
export function DisplayInfo() {
  const [info, setInfo] = useState<Info | null>(null);
  useEffect(() => {
    const update = () => setInfo(readInfo());
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);
  if (!info) return null;
  return (
    <div className="flex min-h-12 items-center justify-between gap-4 py-1" data-testid="display-info">
      <span>Display</span>
      <span className="text-right font-mono text-xs text-muted">
        {info.bStandalone ? "installed" : "browser"} · {info.nViewportW}x{info.nViewportH} of {info.nScreenH} · safe {info.nSafeTop}/{info.nSafeBottom}
      </span>
    </div>
  );
}
