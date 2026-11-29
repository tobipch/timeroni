"use client";
import { useState } from "react";
import { averageOfValues, effectiveMs, meanOfValues } from "@/lib/stats/average";
import { parseManualTime } from "@/lib/timer/manualEntry";
import { formatStat } from "@/components/timer/TimerStats";
import { usePrecision } from "@/lib/settings/settings";

/** Five times in the manual entry format (1234 = 12.34, "+" suffix, DNF) -> ao5 and mean. */
export function AverageCalculator() {
  const nDp = usePrecision();
  const [aInputs, setInputs] = useState<string[]>(["", "", "", "", ""]);
  const aParsed = aInputs.map((s) => (s.trim() === "" ? null : parseManualTime(s)));
  const bComplete = aParsed.every((p) => p !== null);
  const aValues = bComplete ? aParsed.map((p) => (p ? effectiveMs({ timeMs: p.nTimeMs, penalty: p.penalty }) : 0)) : [];

  return (
    <div className="flex flex-col gap-3" data-testid="average-calculator">
      <div className="grid grid-cols-5 gap-2">
        {aInputs.map((sValue, i) => {
          const bInvalid = sValue.trim() !== "" && aParsed[i] === null;
          return (
            <input
              key={i}
              aria-label={`Time ${i + 1}`}
              inputMode="decimal"
              className="min-w-0 rounded-md bg-surface-2 px-2 py-2 text-center font-mono aria-invalid:outline aria-invalid:outline-holding"
              aria-invalid={bInvalid}
              value={sValue}
              onChange={(e) => setInputs(aInputs.map((s, j) => (j === i ? e.target.value : s)))}
            />
          );
        })}
      </div>
      <p className="font-mono text-sm" data-testid="calculator-result">
        ao5 {bComplete ? formatStat(averageOfValues(aValues), nDp) : "-"} &middot; mean {bComplete ? formatStat(meanOfValues(aValues), nDp) : "-"}
      </p>
    </div>
  );
}
