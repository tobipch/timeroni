import { useEffect, type RefObject } from "react";

/** Less than this is browser bars or a hardware keyboard's suggestion strip, not a screen keyboard. */
const N_MIN_KEYBOARD_PX = 120;

/**
 * Typing mode: while a screen keyboard is open, the element takes only the part of the screen that is still
 * visible (user feedback 2026-12-28: the keyboard covered the Save button). Browsers lay the page out behind
 * the keyboard; only `visualViewport` knows its height. `data-keyboard` drives the compact layout (globals.css).
 */
export function useAboveKeyboard(elRoot: RefObject<HTMLElement | null>, bActive: boolean) {
  useEffect(() => {
    const viewport = window.visualViewport;
    const el = elRoot.current;
    if (!bActive || !viewport || !el) return;
    const clear = () => {
      el.removeAttribute("data-keyboard");
      for (const sName of ["top", "height", "bottom"]) el.style.removeProperty(sName);
    };
    const update = () => {
      const bOpen = viewport.scale < 1.05 && document.documentElement.clientHeight - viewport.height >= N_MIN_KEYBOARD_PX;
      if (!bOpen) return clear();
      // A sheet's own field opened the keyboard: the timer behind it stays as it is.
      if (!el.hasAttribute("data-keyboard") && !el.contains(document.activeElement)) return;
      el.setAttribute("data-keyboard", "");
      el.style.setProperty("top", `${viewport.offsetTop}px`);
      el.style.setProperty("height", `${viewport.height}px`);
      el.style.setProperty("bottom", "auto");
    };
    update();
    viewport.addEventListener("resize", update);
    viewport.addEventListener("scroll", update);
    return () => {
      viewport.removeEventListener("resize", update);
      viewport.removeEventListener("scroll", update);
      clear();
    };
  }, [elRoot, bActive]);
}
