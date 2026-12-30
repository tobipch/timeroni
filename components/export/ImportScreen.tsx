"use client";
import { mergeLearn } from "@/lib/algs/learn";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { FlowResult } from "@/components/export/FlowResult";
import { ArrowRightIcon, ChevronLeftIcon } from "@/components/Icons";
import { PuzzleIcon } from "@/components/PuzzleIcon";
import { mergeGroups } from "@/components/session/sessionList";
import { requestOnSessions } from "@/components/session/sessionsRequest";
import { getDataStore } from "@/lib/data/client";
import { ImportError, N_IMPORT_MAX_BYTES, parseImport, type ParsedImport } from "@/lib/import/parse";
import type { ImportPlan } from "@/lib/import/plan";
import { getEvent } from "@/lib/scramble/events";
import { PageMain } from "@/components/shell/PageMain";
import { S_SHARE_PARAM, takeSharedFile } from "@/lib/pwa/shareTarget";
import { getSettings, updateSettings } from "@/lib/settings/settings";

type Step =
  | { sName: "pick"; sError: string | null }
  | { sName: "reading" }
  | { sName: "preview"; parsed: ParsedImport; plan: ImportPlan; sFileName: string }
  | { sName: "importing"; parsed: ParsedImport; plan: ImportPlan; sFileName: string; nPercent: number }
  | { sName: "finished"; plan: ImportPlan | null };

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function plural(n: number, sWord: string): string {
  return `${n} ${sWord}${n === 1 ? "" : "s"}`;
}

/**
 * Import (spec, Phase 5; CubeTime has none): a Timeroni backup or a csTimer export. The file is
 * read and validated locally, a preview shows per session what is new and what is skipped as a
 * duplicate, and "Import" writes everything in one transaction. A file shared to the app (Android
 * share sheet) arrives as /import?shared=1 and goes straight to the preview.
 */
export function ImportScreen() {
  const [step, setStep] = useState<Step>({ sName: "pick", sError: null });
  const elInput = useRef<HTMLInputElement>(null);

  const readFile = async (file: File) => {
    if (file.size > N_IMPORT_MAX_BYTES) {
      setStep({ sName: "pick", sError: "The file is too large (50 MB at most)." });
      return;
    }
    setStep({ sName: "reading" });
    try {
      const parsed = await parseImport(await file.text());
      const plan = await getDataStore().planImport(parsed);
      setStep({ sName: "preview", parsed, plan, sFileName: file.name });
    } catch (error: unknown) {
      if (!(error instanceof ImportError)) getDataStore().logError("import", messageOf(error));
      setStep({ sName: "pick", sError: messageOf(error) });
    }
  };

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get(S_SHARE_PARAM) !== "1") return;
    window.history.replaceState(null, "", "/import");
    void takeSharedFile().then(
      (file) => (file ? readFile(file) : setStep({ sName: "pick", sError: "The shared file did not arrive. Choose it here instead." })),
      (error: unknown) => {
        getDataStore().logError("import", messageOf(error));
        setStep({ sName: "pick", sError: "The shared file could not be read. Choose it here instead." });
      },
    );
  }, []);

  const confirm = async (parsed: ParsedImport, plan: ImportPlan, sFileName: string) => {
    setStep({ sName: "importing", parsed, plan, sFileName, nPercent: 0 });
    // The store re-plans against the current data and writes all or nothing (errors go to its banner).
    const result = await getDataStore().importData(parsed, (nShare) => setStep({ sName: "importing", parsed, plan, sFileName, nPercent: Math.floor(nShare * 100) }));
    // Own Alg Trainer algorithms from a backup: added where this device has none for the case.
    if (parsed.format === "backup" && Object.keys(parsed.algEdits).length) updateSettings({ algEdits: { ...parsed.algEdits, ...getSettings().algEdits } });
    if (parsed.format === "backup" && Object.keys(parsed.algLearn).length) updateSettings({ algLearn: mergeLearn(getSettings().algLearn, parsed.algLearn) });
    setStep({ sName: "finished", plan: result });
  };

  if (step.sName === "finished") {
    const plan = step.plan;
    // The import made a session next to others of the same kind: most people want one.
    const aNewIds = plan?.sessions.map((s) => s.id) ?? [];
    const bMergeable = aNewIds.length > 0 && mergeGroups(getDataStore().getSnapshot().sessions).some((g) => g.some((s) => aNewIds.includes(s.id)));
    const nSessions = plan ? plan.summary.filter((s) => s.nNew > 0).length : 0;
    return (
      <FlowResult
        sTitle={plan ? "Successfully imported!" : "Oops! Import failed..."}
        sDetail={plan ? `${plural(plan.solves.length, "solve")} in ${plural(nSessions, "session")}.` : "Nothing was imported. See the message at the top."}
        sTestId="import-finished"
      >
        {bMergeable && (
          <div className="relative flex flex-col items-center gap-2 text-center text-white">
            <p className="text-sm font-medium">You now have several sessions of the same kind.</p>
            <Link href="/sessions" className="flex h-[44px] items-center rounded-lg bg-surface px-5 font-semibold text-fg shadow" onClick={() => requestOnSessions("merge")}>
              Merge Sessions
            </Link>
          </div>
        )}
      </FlowResult>
    );
  }

  const preview = step.sName === "preview" || step.sName === "importing" ? step : null;
  const nNew = preview ? preview.plan.solves.length : 0;
  return (
    <PageMain>
      <div className="mx-auto flex max-w-xl flex-col px-4 pt-[env(safe-area-inset-top)] pb-40">
        <div className="relative flex h-11 items-center justify-center">
          <Link href="/sessions" className="absolute left-0 flex items-center gap-0.5 text-accent-text">
            <ChevronLeftIcon />
            Sessions
          </Link>
          <h1 className="text-[17px] font-semibold max-[359px]:ml-20">Import Sessions</h1>
        </div>

        {preview ? (
          <>
            <h2 className="mt-8 mb-1 font-semibold">{preview.parsed.format === "backup" ? "Timeroni backup" : "csTimer export"}</h2>
            <p className="mb-3 truncate text-sm text-muted">{preview.sFileName}</p>
            <ul className="flex flex-col gap-2.5" aria-label="Sessions to import">
              {preview.plan.summary.map((entry, i) => (
                <li key={i} className="rounded-xl bg-surface p-2.5 shadow-sm" data-testid="import-session">
                  <p className="truncate text-xl font-semibold">{entry.sName}</p>
                  <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                    <span className="inline-flex h-6 items-center gap-1 rounded-md bg-surface-2 px-2 text-xs font-medium">
                      <PuzzleIcon event={entry.event} nSize={14} />
                      {getEvent(entry.event).name}
                    </span>
                    <span className="text-muted">{entry.bNewSession ? "New session" : "Adds to the existing session"}</span>
                  </p>
                  <p className="mt-1 text-sm">
                    {plural(entry.nNew, "new solve")}
                    {entry.nDuplicates > 0 && <span className="text-muted"> &middot; {plural(entry.nDuplicates, "duplicate")} skipped</span>}
                  </p>
                  {!entry.bKnownEvent && <p className="mt-1 text-sm text-warn-12">Unknown csTimer puzzle type: imported as 3x3.</p>}
                </li>
              ))}
            </ul>
            {preview.plan.nInvalid > 0 && (
              <p className="mt-3 text-sm text-warn-12" data-testid="import-invalid">
                {plural(preview.plan.nInvalid, "invalid entry")} will be skipped.
              </p>
            )}
            <button type="button" className="mt-4 self-start text-accent-text" onClick={() => setStep({ sName: "pick", sError: null })}>
              Choose another file
            </button>
          </>
        ) : (
          <>
            <h2 className="mt-8 mb-2 font-semibold">Select a File</h2>
            <p className="mb-4 text-muted">A Timeroni backup (JSON) or a csTimer export. Solves that are already here are skipped.</p>
            <input
              ref={elInput}
              type="file"
              accept=".json,.txt,application/json,text/plain"
              className="hidden"
              aria-label="Import file"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file) void readFile(file);
              }}
            />
            <button
              type="button"
              disabled={step.sName === "reading"}
              className="flex h-[44px] items-center justify-center rounded-lg bg-surface px-4 font-semibold text-accent-text shadow-sm disabled:text-muted"
              onClick={() => elInput.current?.click()}
            >
              {step.sName === "reading" ? "Reading..." : "Choose File"}
            </button>
            {step.sName === "pick" && step.sError && (
              <p role="alert" className="mt-3 text-holding">
                {step.sError}
              </p>
            )}
          </>
        )}
      </div>
      {preview && (
        <button
          type="button"
          disabled={nNew === 0 || step.sName === "importing"}
          className="fixed right-4 bottom-[calc(50px+env(safe-area-inset-bottom)+12px)] z-20 flex h-[44px] items-center gap-2 rounded-lg bg-accent px-4 font-semibold text-white shadow disabled:bg-surface-2 disabled:text-muted"
          onClick={() => void confirm(preview.parsed, preview.plan, preview.sFileName)}
        >
          {step.sName === "importing" ? `Importing ${step.nPercent} %` : nNew === 0 ? "Nothing new to import" : "Import"}
          {nNew > 0 && step.sName !== "importing" && <ArrowRightIcon />}
        </button>
      )}
    </PageMain>
  );
}
