"use client";
import { useState, type KeyboardEvent, type PointerEvent, type MouseEvent } from "react";
import type { AccountOverview, HourStat } from "@/lib/stats/overview";
import { Card, countText, Pills } from "./parts";

const N_CENTRE = 170;
const N_INNER = 66;
const N_LENGTH = 70;
const N_HOUR = Math.PI / 12;

const point = (nRadius: number, nAngle: number) => `${(N_CENTRE + nRadius * Math.sin(nAngle)).toFixed(1)} ${(N_CENTRE - nRadius * Math.cos(nAngle)).toFixed(1)}`;
const hourText = (n: number) => `${String(n).padStart(2, "0")}:00`;

function wedge(nHour: number, nShare: number): string {
  const nOuter = N_INNER + Math.max(2, nShare * N_LENGTH);
  const nFrom = (nHour + 0.09) * N_HOUR;
  const nTo = (nHour + 0.91) * N_HOUR;
  return `M${point(N_INNER, nFrom)}A${N_INNER} ${N_INNER} 0 0 1 ${point(N_INNER, nTo)}L${point(nOuter, nTo)}A${nOuter} ${nOuter} 0 0 0 ${point(nOuter, nFrom)}Z`;
}

function speedText(nSpeed: number | null): string {
  if (nSpeed === null) return "too few solves";
  const sPercent = Math.abs(nSpeed).toFixed(1);
  return sPercent === "0.0" ? "as usual" : `${sPercent}% ${nSpeed < 0 ? "faster" : "slower"}`;
}

const speedOf = (h: HourStat | undefined) => h?.nSpeed ?? null;

/** Solves per hour of the day on a 24-hour dial, or how fast each hour is against the usual time. */
export function CubingClock({ overview }: { overview: AccountOverview }) {
  const { aHours, nCount } = overview;
  const [mode, setMode] = useState<"solves" | "speed">("solves");
  const [nPicked, setPicked] = useState<number | null>(null);

  const aSpeeds = aHours.map(speedOf).filter((n) => n !== null);
  const nFastest = Math.min(...aSpeeds);
  const nSlowest = Math.max(...aSpeeds);
  const nMost = Math.max(...aHours.map((h) => h.nCount));
  const bSpeed = mode === "speed";
  const nBusiest = aHours.findIndex((h) => h.nCount === nMost);
  const nFastHour = aHours.findIndex((h) => h.nSpeed === nFastest);
  const nSlowHour = aHours.findIndex((h) => h.nSpeed === nSlowest);
  const nHour = nPicked ?? (bSpeed ? nFastHour : nBusiest);
  const hour = aHours[nHour];
  const share = (h: HourStat) => (!bSpeed ? h.nCount / nMost : h.nSpeed === null ? 0 : 0.12 + (0.88 * (nSlowest - h.nSpeed)) / (nSlowest - nFastest || 1));
  const sValue = bSpeed ? speedText(speedOf(hour)) : countText(hour?.nCount ?? 0, "solve");
  const nEvening = Math.round((aHours.slice(18).reduce((n, h) => n + h.nCount, 0) / nCount) * 100);

  const pick = (e: MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const nX = e.clientX - rect.left - rect.width / 2;
    const nY = e.clientY - rect.top - rect.height / 2;
    // Not on the text in the middle.
    if (Math.hypot(nX, nY) < rect.width * 0.17) return;
    setPicked(Math.floor(((Math.atan2(nX, -nY) + 2 * Math.PI) % (2 * Math.PI)) / N_HOUR) % 24);
  };
  const onKeyDown = (e: KeyboardEvent) => {
    const nStep = e.key === "ArrowRight" || e.key === "ArrowUp" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowDown" ? 23 : 0;
    if (nStep === 0) return;
    e.preventDefault();
    setPicked((nHour + nStep) % 24);
  };

  return (
    <Card
      sTitle="Your cubing clock"
      sTestId="account-clock"
      aside={
        aSpeeds.length >= 2 && (
          <Pills
            sLabel="Clock shows"
            aOptions={[
              { value: "solves", sText: "Solves" },
              { value: "speed", sText: "Speed" },
            ]}
            value={mode}
            onChange={(next) => {
              setMode(next);
              setPicked(null);
            }}
          />
        )
      }
    >
      <svg
        viewBox="0 0 340 340"
        role="slider"
        tabIndex={0}
        aria-label="Hour of the day"
        aria-valuemin={0}
        aria-valuemax={23}
        aria-valuenow={nHour}
        aria-valuetext={`${hourText(nHour)}, ${sValue}`}
        className="mx-auto block w-full max-w-[340px] cursor-pointer touch-pan-y rounded-full"
        onClick={pick}
        onPointerMove={(e: PointerEvent<SVGSVGElement>) => {
          if (e.pointerType === "mouse") pick(e);
        }}
        onKeyDown={onKeyDown}
      >
        <circle cx={N_CENTRE} cy={N_CENTRE} r="138" fill="none" stroke="var(--color-surface-2)" strokeWidth="1.5" />
        <circle cx={N_CENTRE} cy={N_CENTRE} r="60" fill="var(--color-surface-2)" />
        {aHours.map((h, i) => {
          const nShare = share(h);
          const sShade = nShare === 0 ? "var(--color-surface-2)" : `color-mix(in srgb, var(--color-accent) ${Math.round(38 + 62 * nShare)}%, var(--color-surface-2))`;
          return <path key={i} d={wedge(i, nShare)} fill={i === nHour ? "var(--color-fg)" : sShade} />;
        })}
        <g fill="var(--color-muted)" fontSize="13" fontWeight="500" textAnchor="middle" dominantBaseline="central">
          {[0, 3, 6, 9, 12, 15, 18, 21].map((n) => {
            const [sX, sY] = point(154, n * N_HOUR).split(" ");
            return (
              <text key={n} x={sX} y={sY}>
                {n}
              </text>
            );
          })}
          <text x={N_CENTRE} y={N_CENTRE - 9} fill="var(--color-fg)" fontSize="27" fontWeight="700" fontFamily="var(--font-mono)">
            {hourText(nHour)}
          </text>
          <text x={N_CENTRE} y={N_CENTRE + 17}>
            {sValue}
          </text>
        </g>
      </svg>
      <p className="mt-3 text-[15px]">
        {bSpeed ? (
          <>
            You are fastest at <b>{hourText(nFastHour)}</b> and slowest at <b>{hourText(nSlowHour)}</b>, compared with your mean of the same month.
          </>
        ) : (
          <>
            <b>{nEvening}%</b> of your solves happen after 18:00. Tap an hour to look closer.
          </>
        )}
      </p>
    </Card>
  );
}
