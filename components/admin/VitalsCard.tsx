import type { VitalsP75, VitalsStats } from "@/lib/vitals/protocol";
import { Fold, Panel } from "./parts";

/*
 * Speed of real visits (speed proposal V7): 75th percentiles as Google rates them (good / needs
 * improvement / poor); "Start to scramble" is our own value with our own limits.
 */

type MetricKey = Exclude<keyof VitalsP75, "nVisits">;
const A_METRICS: { key: MetricKey; sLabel: string; aLimits: [number, number]; bUnitless?: boolean }[] = [
  { key: "scramble", sLabel: "Start to scramble", aLimits: [1000, 2500] },
  { key: "lcp", sLabel: "LCP (largest paint)", aLimits: [2500, 4000] },
  { key: "inp", sLabel: "INP (tap to screen)", aLimits: [200, 500] },
  { key: "cls", sLabel: "CLS (layout shift)", aLimits: [0.1, 0.25], bUnitless: true },
  { key: "fcp", sLabel: "FCP (first paint)", aLimits: [1800, 3000] },
  { key: "ttfb", sLabel: "TTFB (server answer)", aLimits: [800, 1800] },
];

function Value({ nValue, aLimits, bUnitless = false }: { nValue: number | null; aLimits: [number, number]; bUnitless?: boolean }) {
  if (nValue === null) return <span className="text-muted">-</span>;
  const [sDot, sRating] = nValue <= aLimits[0] ? ["bg-ready", "good"] : nValue <= aLimits[1] ? ["bg-warn-12", "needs improvement"] : ["bg-holding", "poor"];
  const sText = bUnitless ? nValue.toFixed(3) : nValue >= 1000 ? `${(nValue / 1000).toFixed(2)} s` : `${Math.round(nValue)} ms`;
  // The colour is a dot (text colours like green on white would not be readable); the rating is in the label.
  return (
    <span className="inline-flex items-center gap-1.5 font-semibold tabular-nums" aria-label={`${sText}, ${sRating}`}>
      <span aria-hidden="true" className={`h-2 w-2 shrink-0 rounded-full ${sDot}`} />
      {sText}
    </span>
  );
}

const metric = (sKey: MetricKey) => A_METRICS.find((m) => m.key === sKey) as (typeof A_METRICS)[number];

function GroupTable({ sTitle, aRows, aKeys }: { sTitle: string; aRows: (VitalsP75 & { sName: string })[]; aKeys: MetricKey[] }) {
  if (aRows.length === 0) return null;
  return (
    <table className="w-full text-sm">
      <caption className="pb-1 text-left font-semibold">{sTitle}</caption>
      <thead>
        <tr className="text-left text-xs text-muted">
          <th className="py-1 font-normal" />
          <th className="py-1 font-normal">Visits</th>
          {aKeys.map((sKey) => (
            <th key={sKey} className="py-1 font-normal">
              {metric(sKey).sLabel.split(" ")[0] === "Start" ? "Scramble" : metric(sKey).sLabel.split(" ")[0]}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {aRows.map((row) => (
          <tr key={row.sName} className="border-t border-surface-2">
            <td className="py-1">{row.sName}</td>
            <td className="py-1 tabular-nums">{row.nVisits}</td>
            {aKeys.map((sKey) => (
              <td key={sKey} className="py-1">
                <Value nValue={row[sKey]} aLimits={metric(sKey).aLimits} bUnitless={metric(sKey).bUnitless} />
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function VitalsCard({ vitals }: { vitals: VitalsStats }) {
  return (
    <Panel sTitle="Speed" sTestId="admin-vitals">
      <p className="mb-2 text-xs text-muted">3 of 4 visits are at least this fast. In brackets: number of visits.</p>
      {vitals.last28.nVisits === 0 ? (
        <p className="text-sm text-muted">No visits measured yet.</p>
      ) : (
        <>
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-muted">
                <th className="py-1 font-normal" />
                <th className="py-1 font-normal">7 days ({vitals.last7.nVisits})</th>
                <th className="py-1 font-normal">28 days ({vitals.last28.nVisits})</th>
              </tr>
            </thead>
            <tbody>
              {A_METRICS.map((m) => (
                <tr key={m.key} className="border-t border-surface-2" data-testid={`admin-vitals-${m.key}`}>
                  <td className="py-1">{m.sLabel}</td>
                  <td className="py-1">
                    <Value nValue={vitals.last7[m.key]} aLimits={m.aLimits} bUnitless={m.bUnitless} />
                  </td>
                  <td className="py-1">
                    <Value nValue={vitals.last28[m.key]} aLimits={m.aLimits} bUnitless={m.bUnitless} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <Fold sTitle="By device, page and session size" sTestId="admin-vitals-groups">
            <div className="flex flex-col gap-4">
              <GroupTable sTitle="Device, 28 days" aRows={vitals.aDevices.map((r) => ({ ...r, sName: r.sDevice }))} aKeys={["lcp", "inp", "scramble"]} />
              <GroupTable sTitle="Start page, 28 days" aRows={vitals.aRoutes.map((r) => ({ ...r, sName: r.sRoute }))} aKeys={["lcp", "inp", "cls"]} />
              <GroupTable sTitle="Solves in the session, 28 days" aRows={vitals.aSolves.map((r) => ({ ...r, sName: r.sSolves }))} aKeys={["scramble", "inp"]} />
            </div>
          </Fold>
          <p className="mt-2 text-xs text-muted">Dots: green good, orange needs improvement, red poor (Google&apos;s limits; start to scramble: 1 s / 2.5 s).</p>
        </>
      )}
    </Panel>
  );
}
