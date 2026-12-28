"use client";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";

/**
 * A short fade-in of the page after a tab change (tester request). Opacity only: a transform here would
 * make the wrapper the containing block of the pages' fixed layouts. Not on the first load, so the
 * first paint (and LCP) is not delayed. The CSS fades what is inside the page's frame, never the frame (PageMain).
 */
export function PageTransition({ children }: { children: ReactNode }) {
  const sPath = usePathname();
  const [sFirstPath] = useState(sPath);
  const [bNavigated, setNavigated] = useState(false);
  if (!bNavigated && sPath !== sFirstPath) setNavigated(true);
  return (
    <div key={sPath} className={bNavigated ? "page-enter" : undefined}>
      {children}
    </div>
  );
}
