"use client";
import Link from "next/link";
import { useState } from "react";
import { ArrowRightIcon, CheckCircleFillIcon, ChevronLeftIcon } from "@/components/Icons";
import { SessionBubbles, sortSessions } from "@/components/session/SessionsScreen";
import { getDataStore, useData } from "@/lib/data/client";
import { A_EXPORT_FORMATS, type ExportFormatId } from "@/lib/export/formats";
import { exportSessions } from "@/lib/export/run";

type Step = { sName: "sessions" } | { sName: "formats" } | { sName: "exporting" } | { sName: "finished"; sError: string | null };

const S_SELECTED = "bg-indent-1";
const S_UNSELECTED = "bg-surface shadow-sm";

function NextButton({ sLabel, bDisabled, onClick }: { sLabel: string; bDisabled: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      disabled={bDisabled}
      className="fixed right-4 bottom-[calc(50px+env(safe-area-inset-bottom)+12px)] z-20 flex h-[44px] items-center gap-2 rounded-lg bg-accent px-4 font-semibold text-white shadow disabled:bg-surface-2 disabled:text-muted"
      onClick={onClick}
    >
      {sLabel}
      <ArrowRightIcon />
    </button>
  );
}

/**
 * CubeTime's export flow: "Select Sessions for Export" -> "Select Export Types" -> "Confirm Export"
 * -> "Successfully exported!" / "Oops! Export failed...". Formats: CSV, ODS, csTimer JSON and
 * Timeroni's own JSON backup.
 */
export function ExportScreen() {
  const data = useData();
  const [step, setStep] = useState<Step>({ sName: "sessions" });
  const [aSessionIds, setSessionIds] = useState<string[]>([]);
  const [aFormats, setFormats] = useState<ExportFormatId[]>([]);
  const aSessions = sortSessions(data.sessions);

  const toggle = <T,>(aList: readonly T[], item: T): T[] => (aList.includes(item) ? aList.filter((x) => x !== item) : [...aList, item]);

  const confirm = async () => {
    setStep({ sName: "exporting" });
    try {
      const aChosen = aSessions.filter((s) => aSessionIds.includes(s.id));
      if ((await exportSessions(aChosen, aFormats)) === "cancelled") {
        setStep({ sName: "formats" });
        return;
      }
      setStep({ sName: "finished", sError: null });
    } catch (error: unknown) {
      const sMessage = error instanceof Error ? error.message : String(error);
      getDataStore().logError("export", sMessage);
      setStep({ sName: "finished", sError: sMessage });
    }
  };

  if (step.sName === "finished") {
    return (
      <main className="page-pad relative flex h-dvh flex-col items-center justify-center gap-8 px-4" data-testid="export-finished">
        <div aria-hidden="true" className="absolute inset-0 bg-linear-to-br from-gradient-from to-gradient-to opacity-65" />
        <div role="status" className="relative flex flex-col items-center gap-2 text-center text-white">
          <p className="text-[22px] font-semibold">{step.sError === null ? "Successfully exported!" : "Oops! Export failed..."}</p>
          {step.sError !== null && <p className="font-medium">{step.sError}</p>}
        </div>
        <Link href="/sessions" className="relative flex h-[44px] items-center rounded-lg bg-surface px-5 font-semibold shadow">
          Take me home
        </Link>
      </main>
    );
  }

  const bFormats = step.sName !== "sessions";
  return (
    <main className="page-pad h-dvh overflow-y-auto">
      <div className="mx-auto flex max-w-xl flex-col px-4 pt-[env(safe-area-inset-top)] pb-40">
        <div className="relative flex h-11 items-center justify-center">
          {bFormats ? (
            <button type="button" className="absolute left-0 flex items-center gap-0.5 text-accent" onClick={() => setStep({ sName: "sessions" })}>
              <ChevronLeftIcon />
              Export Sessions
            </button>
          ) : (
            <Link href="/sessions" className="absolute left-0 flex items-center gap-0.5 text-accent">
              <ChevronLeftIcon />
              Sessions
            </Link>
          )}
          {!bFormats && <h1 className="text-[17px] font-semibold">Export Sessions</h1>}
        </div>

        <h2 className="mt-8 mb-2 font-semibold">{bFormats ? "Select Export Types" : "Select Sessions for Export"}</h2>
        {bFormats ? (
          <ul className="flex flex-col gap-2.5" aria-label="Export types">
            {A_EXPORT_FORMATS.map((format) => {
              const bSelected = aFormats.includes(format.id);
              return (
                <li key={format.id}>
                  <button
                    type="button"
                    aria-pressed={bSelected}
                    className={`flex w-full items-center justify-between rounded-xl p-2.5 text-left text-xl font-semibold ${bSelected ? S_SELECTED : S_UNSELECTED}`}
                    onClick={() => setFormats(toggle(aFormats, format.id))}
                  >
                    {format.sName}
                    {bSelected && <CheckCircleFillIcon className="mr-2 shrink-0 text-accent" />}
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          <ul className="flex flex-col gap-2.5" aria-label="Sessions">
            {aSessions.map((session) => {
              const bSelected = aSessionIds.includes(session.id);
              return (
                <li key={session.id}>
                  <button
                    type="button"
                    aria-pressed={bSelected}
                    className={`flex h-[65px] w-full items-center justify-between gap-2 rounded-xl px-2.5 text-left ${bSelected ? S_SELECTED : S_UNSELECTED}`}
                    onClick={() => setSessionIds(toggle(aSessionIds, session.id))}
                  >
                    <span className="flex min-w-0 flex-col gap-1.5">
                      <span className="truncate text-[22px] leading-tight font-semibold">{session.name}</span>
                      <SessionBubbles session={session} />
                    </span>
                    {bSelected && <CheckCircleFillIcon className="mr-3.5 shrink-0 text-accent" />}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      {bFormats ? (
        <NextButton sLabel={step.sName === "exporting" ? "Exporting..." : "Confirm Export"} bDisabled={aFormats.length === 0 || step.sName === "exporting"} onClick={() => void confirm()} />
      ) : (
        <NextButton sLabel="Continue" bDisabled={aSessionIds.length === 0} onClick={() => setStep({ sName: "formats" })} />
      )}
    </main>
  );
}
