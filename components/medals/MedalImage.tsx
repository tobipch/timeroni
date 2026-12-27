import { useId, type ReactNode } from "react";
import type { Medal, MedalId } from "@/lib/medals/medals";

/*
 * A medal (own drawing, approved prototype 2026-12-27): ribbon, a ring with one arc per metal and the body, whose
 * edge gets richer with every metal. The next arc fills up with the progress. Colours as the flame tiers.
 */

const A_GRADIENTS = [
  ["#8a4b22", "#d08a4e", "#7a3f1a"],
  ["#8e9399", "#eef1f4", "#7d838a"],
  ["#a77a0b", "#ffe27a", "#9c6c00"],
  ["#7fa3b8", "#e9f6ff", "#6c8ea3"],
  ["#0d7a47", "#3fdc90", "#0a5c35"],
  ["#8f0f2a", "#ff5c7f", "#6e0a20"],
  ["#5ad1ff", "#ffffff", "#b98cff"],
] as const;
const A_SOLID = ["#b8743d", "#aeb5bd", "#dba921", "#9cc3da", "#1fae6b", "#e0315a", "#a68cff"] as const;
const A_INK = ["#ffffff", "#1a1c1f", "#2a1f00", "#0f1d26", "#ffffff", "#ffffff", "#14102a"] as const;
const S_OFF = "var(--medal-off)";

const N_CX = 60;
const N_CY = 134;
const N_RING = 52;
const N_TURN = Math.PI * 2;
const point = (nR: number, nAngle: number) => `${(N_CX + nR * Math.sin(nAngle)).toFixed(2)} ${(N_CY - nR * Math.cos(nAngle)).toFixed(2)}`;
const star = (n: number, nOuter: number, nInner: number) => `M${Array.from({ length: n * 2 }, (_, i) => point(i % 2 ? nInner : nOuter, (i * Math.PI) / n)).join("L")}Z`;
const A_EDGES = [null, null, star(12, 43, 39), star(18, 43.5, 39), star(4, 44, 41), star(8, 45, 37), star(12, 46, 35)] as const;

const S_CROWN = "M1.5 4.2 7 9 12 1.5 17 9l5.5-4.8L20.4 15H3.6Z";
const M_GLYPH: Partial<Record<MedalId, string>> = {
  x2: "M12 3a9 9 0 1 0 .01 0M3 12h18M12 3c3.2 3 3.2 15 0 18M12 3c-3.2 3-3.2 15 0 18",
  rival: "M8 7a3 3 0 1 0 .01 0M2.5 20c0-4 2.5-6 5.5-6M16 7a3 3 0 1 1-.01 0M21.5 20c0-4-2.5-6-5.5-6M12 4v17",
  all: "M4 4h6v6H4zM17 4l3.5 6h-7zM7 14a3.2 3.2 0 1 0 .01 0M17 13.5l3.5 2.6-1.3 4.2h-4.4l-1.3-4.2z",
  bld: "M2.5 9.5c5 6 14 6 19 0M5 12.5l-2 3M12 14v3.5M19 12.5l2 3M8.5 13.8l-1 3.2M15.5 13.8l1 3.2",
  fmc: "M4 20l1-4.5L16 4.5l3.5 3.5L8.5 19zM13.5 7l3.5 3.5",
  n: "M12 6.5a7.5 7.5 0 1 0 .01 0M12 14V10M9.5 2.5h5M12 2.5v4M18.5 6l1.5 1.5",
  h: "M12 3a9 9 0 1 0 .01 0M12 7v5l3.5 2.5",
  d: "M4 5.5h16v15H4zM4 10h16M8.5 3v4M15.5 3v4M9 15l2.2 2.2L15.5 13",
  f: "M12 2c1.4 4 6.5 6.8 6.5 12.5a6.5 6.5 0 0 1-13 0c0-3.2 1.9-4.8 3.2-6.5.3 2.1 1.3 3.1 2.7 3.4C10.6 8.5 10.9 5.2 12 2z",
  alg: "M4 5.5c3-1.2 5.5-1 8 .8v14c-2.5-1.8-5-2-8-.8zM20 5.5c-3-1.2-5.5-1-8 .8v14c2.5-1.8 5-2 8-.8z",
  week: "M7 4h10v6a5 5 0 0 1-10 0zM7 5.5H3.5c0 3 1 5 3.8 5M17 5.5h3.5c0 3-1 5-3.8 5M12 15v4M8 20.5h8",
};
/** What the record medals say per metal. */
const M_TAGS: Partial<Record<MedalId, readonly string[]>> = { rec: ["NR", "NR", "NR", "CR", "CR", "WR", "WR"], avg: ["NR AVG", "NR AVG", "NR AVG", "NR AVG", "CR AVG", "WR AVG", "WR AVG"] };

function Text({ nY, nSize, children }: { nY: number; nSize: number; children: ReactNode }) {
  return (
    <text x={N_CX} y={nY} fontSize={nSize} textAnchor="middle" className="font-mono" fontWeight="900">
      {children}
    </text>
  );
}

function Glyph({ id, nTier }: { id: MedalId; nTier: number }) {
  const sTag = M_TAGS[id]?.[nTier];
  if (sTag) {
    return (
      <>
        <path transform="translate(33 109) scale(2.25)" d={S_CROWN} />
        <Text nY={sTag.length > 3 ? 159 : 161} nSize={sTag.length > 3 ? 10.5 : 14}>
          {sTag}
        </Text>
      </>
    );
  }
  if (id === "k") return <Text nY={147} nSize={36}>1k</Text>;
  return <path transform="translate(36 110) scale(2)" d={M_GLYPH[id]} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />;
}

function Body({ nTier, ...props }: { nTier: number; fill: string; stroke?: string; strokeOpacity?: number; strokeWidth?: number }) {
  const sEdge = A_EDGES[nTier];
  return sEdge ? <path d={sEdge} strokeLinejoin="round" {...props} /> : <circle cx={N_CX} cy={N_CY} r="41" {...props} />;
}

/** nTier: the metal it shows (default: the one won, -1 = grey). */
export function MedalImage({ medal, nTier = medal.nTier, sClassName = "" }: { medal: Medal; nTier?: number; sClassName?: string }) {
  const sGradient = `medal-${useId().replace(/:/g, "")}`;
  const bWon = nTier >= 0;
  const nShown = bWon ? nTier : Math.max(0, medal.aSteps.findIndex((s) => s !== null));
  return (
    <svg viewBox="0 0 120 190" aria-hidden="true" className={`medal ${sClassName}`}>
      {bWon && (
        <linearGradient id={sGradient} x1="0" y1="0" x2="1" y2="1">
          {A_GRADIENTS[nTier]?.map((sColour, i) => <stop key={i} offset={i / 2} stopColor={sColour} />)}
        </linearGradient>
      )}
      <path d="M30 0H54L70 82H58Z" fill={bWon ? "#2b468f" : S_OFF} />
      <path d="M90 0H66L50 82H62Z" fill={bWon ? "#486ddd" : S_OFF} />
      {bWon && <path d="M81 0h-7L55 82h4z" fill={A_SOLID[nTier]} />}
      <g fill="none" strokeWidth="6">
        {medal.aSteps.map((step, i) => {
          const nFrom = (i * N_TURN) / 7 + 0.05;
          const nTo = ((i + 1) * N_TURN) / 7 - 0.05;
          const [nDotX, nDotY] = point(N_RING, (nFrom + nTo) / 2).split(" ");
          if (!step) return <circle key={i} cx={nDotX} cy={nDotY} r="2" fill={S_OFF} />;
          const arc = (nEnd: number) => `M${point(N_RING, nFrom)}A${N_RING} ${N_RING} 0 0 1 ${point(N_RING, nEnd)}`;
          const nPart = i <= nTier ? 1 : nTier === medal.nTier && i === medal.nNext && step.nProgress > 0.02 ? step.nProgress : 0;
          return (
            <g key={i}>
              <path d={arc(nTo)} stroke={S_OFF} />
              {nPart > 0 && <path d={arc(nFrom + (nTo - nFrom) * nPart)} stroke={A_SOLID[i]} />}
            </g>
          );
        })}
      </g>
      <Body nTier={Math.max(0, nTier)} fill={bWon ? `url(#${sGradient})` : S_OFF} />
      {nTier > 0 && (
        <g transform={`translate(${N_CX} ${N_CY}) scale(.86) translate(${-N_CX} ${-N_CY})`}>
          <Body nTier={nTier} fill="none" stroke="#fff" strokeOpacity={0.6} strokeWidth={1.6} />
        </g>
      )}
      <g style={{ color: bWon ? A_INK[nTier] : "var(--medal-ink-off)" }} fill="currentColor">
        <Glyph id={medal.id} nTier={nShown} />
      </g>
      {nTier === 6 && <path d="M92 92l2.5 7 7 2.5-7 2.5-2.5 7-2.5-7-7-2.5 7-2.5z" fill="#fff" />}
    </svg>
  );
}

/** A small disc in the colours of a metal. */
export function MetalDot({ nTier, nSize = 18, bOff = false }: { nTier: number; nSize?: number; bOff?: boolean }) {
  return <i aria-hidden="true" className={`inline-block shrink-0 rounded-full ${bOff ? "opacity-35" : ""}`} style={{ width: nSize, height: nSize, background: `linear-gradient(135deg, ${(A_GRADIENTS[nTier] ?? []).join(",")})`, boxShadow: "inset 0 0 0 1px rgb(0 0 0 / 0.2)" }} />;
}
