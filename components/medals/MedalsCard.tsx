"use client";
import { useState } from "react";
import { Card } from "@/components/account/parts";
import { Modal } from "@/components/Modal";
import { PuzzleIcon } from "@/components/PuzzleIcon";
import { CheckIcon } from "@/components/Icons";
import type { Session, Solve } from "@/lib/db/schema";
import { useMedals } from "@/lib/medals/client";
import { A_MEDAL_TIERS, progressText, type Medal, type MedalGroup, type MedalId } from "@/lib/medals/medals";
import { getEvent } from "@/lib/scramble/events";
import type { DaySummary } from "@/lib/stats/daily";
import { MedalImage, MetalDot } from "./MedalImage";

const N_RAIL = 6;
const N_NEXT = 3;

const tierName = (nTier: number) => A_MEDAL_TIERS[nTier] ?? "Not won yet";
const nextText = (m: Medal) => (m.nNext < 0 ? (m.nTier === A_MEDAL_TIERS.length - 1 ? "The highest metal there is" : "Complete") : `${tierName(m.nNext)}: ${m.aSteps[m.nNext]?.sText ?? ""}`);

function Bar({ nShare }: { nShare: number }) {
  return (
    <span className="mt-1.5 block h-2 overflow-hidden rounded-full bg-(--medal-off)">
      <span className="block h-full rounded-full bg-accent" style={{ width: `${nShare * 100}%` }} />
    </span>
  );
}

/** Empty places, so the rail runs to the end of its last row (phones have half the columns). */
function Fill({ nItems, nColumns }: { nItems: number; nColumns: number }) {
  const nPhone = Math.ceil(nItems / (nColumns / 2)) * (nColumns / 2);
  return Array.from({ length: (nColumns - (nItems % nColumns)) % nColumns }, (_, i) => <li key={i} aria-hidden="true" className={nItems + i >= nPhone ? "max-md:hidden" : ""} />);
}

/** The big list: every medal with its next step. */
function AllMedals({ aGroups, onPick }: { aGroups: readonly MedalGroup[]; onPick: (id: MedalId) => void }) {
  return (
    <div className="-mx-4 min-h-0 flex-1 overflow-y-auto px-4 pb-4" data-testid="medals-all">
      <p className="max-w-[60ch] text-[15px] text-muted">Reach a goal and the medal turns into the next metal. Tap one to see all its steps.</p>
      <ul className="mt-3 flex flex-wrap gap-x-3.5 gap-y-1.5 text-sm" aria-label="Metals">
        {A_MEDAL_TIERS.map((sName, i) => (
          <li key={sName} className="flex items-center gap-1.5">
            <MetalDot nTier={i} /> {sName}
          </li>
        ))}
      </ul>
      {aGroups.map((group) => (
        <section key={group.sName} className="mt-7">
          <h3 className="mb-3 text-xl font-bold">{group.sName}</h3>
          <ul className="medal-rail grid-cols-2 md:grid-cols-4">
            {group.aMedals.map((m) => {
              const step = m.aSteps[m.nNext];
              return (
                <li key={m.id}>
                  <button type="button" className="block w-full px-2 text-center" data-testid={`medal-${m.id}`} data-tier={m.nTier} onClick={() => onPick(m.id)}>
                    <MedalImage medal={m} sClassName="mx-auto max-w-[150px]" />
                    <span className="mt-1.5 block text-[17px] leading-tight font-bold">{m.sName}</span>
                    <span className={`block text-[15px] font-semibold ${m.nTier < 0 ? "text-muted" : ""}`}>{tierName(m.nTier)}</span>
                    <span className="mt-1.5 block text-sm leading-snug text-balance text-muted">{nextText(m)}</span>
                    {step && !m.sHint && <Bar nShare={step.nProgress} />}
                    {step && <span className="mt-1 block text-[13px] leading-snug text-balance text-muted">{progressText(m, step)}</span>}
                  </button>
                </li>
              );
            })}
            <Fill nItems={group.aMedals.length} nColumns={4} />
          </ul>
        </section>
      ))}
    </div>
  );
}

/** One medal: its steps (tap a metal to see the medal in it) and, for the record medals, every event. */
function MedalDetail({ medal }: { medal: Medal }) {
  const [nShown, setShown] = useState(medal.nTier);
  const nFirst = medal.aSteps.findIndex((s) => s !== null);
  const score = (row: { aCells: { bDone: boolean }[]; sYou: string }) => row.aCells.filter((c) => c.bDone).length * 2 + (row.sYou === "-" ? 0 : 1);
  return (
    <div className="max-h-[78dvh] overflow-y-auto pb-1 text-center" data-testid="medal-detail">
      <MedalImage medal={medal} nTier={nShown} sClassName="mx-auto w-[132px]" />
      <p className="mx-auto mt-2 max-w-[40ch] text-[15px] text-balance text-muted">{medal.sText}</p>
      <ul className="mt-4 text-left text-[15px]">
        {medal.aSteps.map((step, i) =>
          step ? (
            <li key={i}>
              <button type="button" aria-pressed={i === nShown} className={`grid min-h-[46px] w-full grid-cols-[28px_82px_1fr_auto] items-center gap-2 rounded-xl px-2 py-1 text-left ${i === nShown ? "bg-surface-2" : ""}`} onClick={() => setShown(i)}>
                <MetalDot nTier={i} nSize={26} bOff={i > medal.nTier} />
                <b className="font-semibold">{A_MEDAL_TIERS[i]}</b>
                <span>
                  {step.sText}
                  {i === medal.nNext && <span className="block text-sm text-muted">{progressText(medal, step)}</span>}
                </span>
                {i <= medal.nTier && (
                  <span className="text-(--medal-done)">
                    <CheckIcon width="18" height="18" />
                    <span className="sr-only">reached</span>
                  </span>
                )}
              </button>
            </li>
          ) : i < nFirst ? (
            <li key={i} className="grid grid-cols-[28px_82px_1fr] items-center gap-2 px-2 py-1.5 text-sm text-muted">
              <i aria-hidden="true" className="mx-auto h-2.5 w-2.5 rounded-full bg-(--medal-off)" />
              <span>{A_MEDAL_TIERS[i]}</span>
              <span>starts higher</span>
            </li>
          ) : null,
        )}
      </ul>
      {medal.table && (
        <table className="mt-5 w-full text-right text-sm max-[379px]:text-[13px]" data-testid="medal-table">
          <thead className="text-muted">
            <tr>
              <th className="py-1 text-left font-medium">Event</th>
              <th className="py-1 font-medium">You</th>
              {medal.table.aHeads.map((s) => (
                <th key={s} className="py-1 font-medium">
                  {s}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {[...medal.table.aRows]
              .sort((a, b) => score(b) - score(a))
              .map((row) => (
                <tr key={row.event} className="h-10 border-t border-surface-2">
                  <td className="text-left">
                    <span className="flex items-center gap-2">
                      <PuzzleIcon event={row.event} nSize={19} sClassName="max-[379px]:hidden" />
                      {getEvent(row.event).name}
                    </span>
                  </td>
                  <td className="pl-1.5 font-mono font-extrabold tracking-tight whitespace-nowrap">{row.sYou}</td>
                  {row.aCells.map((cell, i) => (
                    <td key={i} className={`pl-1.5 font-mono font-semibold tracking-tight whitespace-nowrap ${cell.bDone ? "text-(--medal-done)" : ""}`}>
                      {cell.sValue}
                      {cell.bDone && (
                        <>
                          <span aria-hidden="true"> &#10003;</span>
                          <span className="sr-only"> reached</span>
                        </>
                      )}
                    </td>
                  ))}
                </tr>
              ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

/** Medals on the account page (user request 2026-12-27): the best ones on a rail, the next upgrades, and all of them. */
export function MedalsCard({ aSolves, aSessions, mDays }: { aSolves: readonly Solve[]; aSessions: readonly Session[]; mDays: ReadonlyMap<string, DaySummary> }) {
  const aGroups = useMedals(aSolves, aSessions, mDays);
  const [bAll, setAll] = useState(false);
  const [sOpen, setOpen] = useState<MedalId | null>(null);
  const aMedals = aGroups.flatMap((g) => g.aMedals);
  const open = aMedals.find((m) => m.id === sOpen) ?? null;
  const aWon = aMedals.filter((m) => m.nTier >= 0).sort((a, b) => b.nTier - a.nTier);
  const aNext = aMedals
    .flatMap((m) => {
      const step = m.aSteps[m.nNext];
      return step && !m.sHint ? [{ m, step }] : [];
    })
    .sort((a, b) => b.step.nProgress - a.step.nProgress)
    .slice(0, N_NEXT);
  return (
    <Card sTitle="Medals" bWide sTestId="account-medals">
      {aWon.length > 0 && (
        <>
          <ul className="flex flex-wrap gap-x-3.5 gap-y-1 text-[15px]" data-testid="medal-counts">
            {A_MEDAL_TIERS.map((sName, i) => ({ sName, i, n: aWon.filter((m) => m.nTier === i).length }))
              .filter(({ n }) => n > 0)
              .reverse()
              .map(({ sName, i, n }) => (
                <li key={sName} className="flex items-center gap-1.5">
                  <MetalDot nTier={i} /> {n} {sName}
                </li>
              ))}
          </ul>
          <ul className="medal-rail mt-4 mb-5 grid-cols-3 md:grid-cols-6">
            {aWon.slice(0, N_RAIL).map((m) => (
              <li key={m.id}>
                <button type="button" className="block w-full px-1.5 text-center" onClick={() => setOpen(m.id)}>
                  <MedalImage medal={m} sClassName="mx-auto max-w-[118px]" />
                  <b className="mt-1.5 block text-sm leading-tight font-semibold">
                    {m.sName}
                    <span className="sr-only">, {tierName(m.nTier)}</span>
                  </b>
                </button>
              </li>
            ))}
            <Fill nItems={Math.min(N_RAIL, aWon.length)} nColumns={6} />
          </ul>
        </>
      )}
      <h3 className="font-bold">{aWon.length > 0 ? "Next upgrades" : "Your first medals"}</h3>
      <ul className="mt-1">
        {aNext.map(({ m, step }) => (
          <li key={m.id}>
            <button type="button" className="grid w-full grid-cols-[46px_1fr] items-center gap-3 py-2 text-left" onClick={() => setOpen(m.id)}>
              <MedalImage medal={m} sClassName="w-[46px]" />
              <span className="min-w-0">
                <b className="block leading-tight font-semibold">{m.sName}</b>
                <span className="block text-sm text-muted">{nextText(m)}</span>
                <Bar nShare={step.nProgress} />
                <span className="mt-1 block text-[13px] text-muted">{progressText(m, step)}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      <button type="button" className="mt-3 min-h-11 rounded-xl bg-accent px-5 font-semibold text-white" onClick={() => setAll(true)}>
        All medals
      </button>
      <Modal sTitle="Medals" bOpen={bAll} onClose={() => setAll(false)} bFull>
        {bAll && <AllMedals aGroups={aGroups} onPick={setOpen} />}
      </Modal>
      <Modal sTitle={open?.sName ?? "Medal"} bOpen={open !== null} onClose={() => setOpen(null)} bSheet>
        {open && <MedalDetail key={open.id} medal={open} />}
      </Modal>
    </Card>
  );
}
