import { useMemo } from "react";
import { clockState, type ClockDials } from "@/lib/scramble/clock";

/*
 * Rubik's Clock scramble image (user request with a CubeTime screenshot): the side facing the solver after the
 * scramble on the left (light body, dark dials), the other side on the right as seen from its own face (dark
 * body, light dials), no labels. Hands are yellow drops with a red outline, raised pins yellow, lowered pins brown.
 */
const S_LIGHT = "#55ccff";
const S_DARK = "#3375b2";
/** Dial spacing, dial radius, body radius, corner bump radius, gap between the two sides. */
const N_STEP = 58;
const N_DIAL = 21;
const N_BODY = 100;
const N_BUMP = 31;
const N_GAP = 24;
const N_HALF = N_BODY + 12;
const S_VIEWBOX = `${-N_HALF} ${-N_HALF} ${4 * N_HALF + N_GAP} ${2 * N_HALF}`;

const dialCentre = (nDial: number): [number, number] => [((nDial % 3) - 1) * N_STEP, (Math.floor(nDial / 3) - 1) * N_STEP];
/** Pins UL UR DL DR as seen from that side. */
const A_PIN_CENTRES: readonly [number, number][] = [
  [-N_STEP / 2, -N_STEP / 2],
  [N_STEP / 2, -N_STEP / 2],
  [-N_STEP / 2, N_STEP / 2],
  [N_STEP / 2, N_STEP / 2],
];

/** A drop from the dial centre to its tip at 12 o'clock (rotated per dial). */
const N_TIP = N_DIAL * 0.88;
const N_ROUND = N_DIAL * 0.22;
const N_SIN = Math.sqrt(1 - (N_ROUND / N_TIP) ** 2);
const S_HAND = `M 0 ${-N_TIP} L ${N_ROUND * N_SIN} ${(-N_ROUND * N_ROUND) / N_TIP} A ${N_ROUND} ${N_ROUND} 0 1 1 ${-N_ROUND * N_SIN} ${(-N_ROUND * N_ROUND) / N_TIP} Z`;

function Side({ nX, aDials, aPinsUp, bFront }: { nX: number; aDials: ClockDials; aPinsUp: readonly boolean[]; bFront: boolean }) {
  const sBody = bFront ? S_LIGHT : S_DARK;
  const sDial = bFront ? S_DARK : S_LIGHT;
  const aCorners = [0, 2, 6, 8].map(dialCentre);
  const body = (sStroke: string | undefined, nStroke: number) => (
    <>
      <circle r={N_BODY} fill={sBody} stroke={sStroke} strokeWidth={nStroke} />
      {aCorners.map(([nCx, nCy], i) => (
        <circle key={i} cx={nCx} cy={nCy} r={N_BUMP} fill={sBody} stroke={sStroke} strokeWidth={nStroke} />
      ))}
    </>
  );
  return (
    <g transform={`translate(${nX} 0)`}>
      {/* Outline of the joined shape: all parts stroked, then filled again without the inner lines. */}
      {body("#000", 6)}
      {body(undefined, 0)}
      {aDials.map((nHours, nDial) => {
        const [nCx, nCy] = dialCentre(nDial);
        return (
          <g key={nDial} transform={`translate(${nCx} ${nCy})`}>
            {Array.from({ length: 12 }, (_, i) => (
              <circle key={i} cx={Math.sin((i * Math.PI) / 6) * (N_DIAL + 5)} cy={-Math.cos((i * Math.PI) / 6) * (N_DIAL + 5)} r={i === 0 ? 1.8 : 1.3} fill={sDial} />
            ))}
            <circle r={N_DIAL} fill={sDial} stroke="#000" strokeWidth={3} />
            <path d={S_HAND} transform={`rotate(${nHours * 30})`} fill="#ffff00" stroke="#ff0000" strokeWidth={1.6} strokeLinejoin="round" />
          </g>
        );
      })}
      {A_PIN_CENTRES.map(([nCx, nCy], nPin) =>
        aPinsUp[nPin] ? (
          <g key={nPin} fill="#ffff00" stroke="#000" strokeWidth={1.8}>
            <circle cx={nCx} cy={nCy + 3} r={4.6} />
            <circle cx={nCx} cy={nCy - 3} r={4.6} />
          </g>
        ) : (
          <circle key={nPin} cx={nCx} cy={nCy} r={4.6} fill="#5c3a0a" stroke="#000" strokeWidth={1.8} />
        ),
      )}
    </g>
  );
}

export function ClockImage({ scramble }: { scramble: string }) {
  const state = useMemo(() => {
    try {
      return clockState(scramble);
    } catch (error: unknown) {
      // A scramble typed or imported by hand in another notation has no image; the text still shows.
      console.warn("Clock image:", error);
      return null;
    }
  }, [scramble]);
  if (!state) return <p className="text-xs text-muted">Scramble image unavailable.</p>;
  const [bUL, bUR, bDL, bDR] = state.aPinsUp;
  // Seen from the back, left and right swap and every pin is the other way up.
  const aBackPins = [!bUR, !bUL, !bDR, !bDL];
  return (
    <svg viewBox={S_VIEWBOX} className="h-full w-full" data-testid="scramble-preview" aria-hidden="true">
      <Side nX={0} aDials={state.aFront} aPinsUp={state.aPinsUp} bFront />
      <Side nX={2 * N_HALF + N_GAP} aDials={state.aBack} aPinsUp={aBackPins} bFront={false} />
    </svg>
  );
}
