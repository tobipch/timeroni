"use client";
import { useState } from "react";
import { A_DYNAMIC_GRADIENTS, STATIC_GRADIENT } from "@/lib/settings/gradient";

function Check() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" className="relative text-white" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
  );
}

/**
 * CubeTime's "Gradient" setting: a row that opens two choices, STATIC GRADIENT (the blue gradient)
 * and DYNAMIC GRADIENT (changes with the time of day; shown as stripes of all ten gradients).
 */
export function GradientSetting({ bStatic, onChange }: { bStatic: boolean; onChange: (bStatic: boolean) => void }) {
  const [bOpen, setOpen] = useState(false);
  const sStripes = A_DYNAMIC_GRADIENTS.map(([sFrom, sTo], i) => `${sFrom} ${i * 10}%, ${sTo} ${(i + 1) * 10}%`).join(", ");
  return (
    <div className="py-2">
      <button type="button" aria-expanded={bOpen} className="flex min-h-10 w-full items-center justify-between text-left font-medium" onClick={() => setOpen(!bOpen)}>
        Gradient
        <svg aria-hidden="true" viewBox="0 0 24 24" width="14" height="14" className={`text-muted transition-transform ${bOpen ? "rotate-90" : ""}`} fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round">
          <path d="M9 5l7 7-7 7" />
        </svg>
      </button>
      <p className="text-sm text-muted">The gradient of the statistics, charts and the timer tab. Static keeps the theme gradient; Dynamic changes it through the day.</p>
      {bOpen && (
        <div className="mt-3 grid grid-cols-2 gap-4" role="radiogroup" aria-label="Gradient">
          {[
            { sLabel: "STATIC GRADIENT", bValue: true, sBackground: `linear-gradient(to bottom right, var(--p-g1, ${STATIC_GRADIENT[0]}), var(--p-g2, ${STATIC_GRADIENT[1]}))` },
            { sLabel: "DYNAMIC GRADIENT", bValue: false, sBackground: `linear-gradient(115deg, ${sStripes})` },
          ].map(({ sLabel, bValue, sBackground }) => (
            <button key={sLabel} type="button" role="radio" aria-checked={bStatic === bValue} className="flex flex-col items-center gap-1" onClick={() => onChange(bValue)}>
              <span className="text-xs font-semibold">{sLabel}</span>
              <span className="relative flex h-[50px] w-full items-center justify-center overflow-hidden rounded-xl" style={{ background: sBackground }}>
                {bStatic === bValue && <Check />}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
