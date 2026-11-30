import type { Solve } from "@/lib/db/schema";

const N_ATTEMPTS = 12;

const M_COLOUR = { none: "bg-ready", plus2: "bg-warn-12", dnf: "bg-holding" } as const;

/**
 * The last 12 attempts as a thin segmented bar above the bottom cards (user request, mainly for BLD
 * accuracy): green = success, orange = +2, red = DNF, newest on the right; empty slots stay grey.
 */
export function RecentAttempts({ solves }: { solves: readonly Solve[] }) {
  const aRecent = solves.slice(0, N_ATTEMPTS).reverse();
  const nSuccess = aRecent.filter((s) => s.penalty !== "dnf").length;
  const aSlots = [...Array.from({ length: N_ATTEMPTS - aRecent.length }, () => null), ...aRecent];
  return (
    <div
      role="img"
      aria-label={aRecent.length === 0 ? "No attempts yet" : `Last ${aRecent.length} attempts: ${nSuccess} successful`}
      className="flex h-1.5 w-full gap-1"
      data-testid="recent-attempts"
    >
      {aSlots.map((solve, i) => (
        <span key={solve?.id ?? `empty-${i}`} className={`flex-1 rounded-full ${solve ? M_COLOUR[solve.penalty] : "bg-surface"}`} data-penalty={solve?.penalty} />
      ))}
    </div>
  );
}
