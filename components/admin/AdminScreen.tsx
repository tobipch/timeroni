"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { PageMain } from "@/components/shell/PageMain";
import { Segmented } from "@/components/tools/RoomParts";
import { adminStatsSchema, type AdminStats } from "@/lib/admin/stats";
import { FeedbackCard } from "./FeedbackCard";
import { Panel } from "./parts";
import { countRising, SignalsCard } from "./SignalsCard";
import { SystemTab } from "./SystemTab";
import { UsageTab } from "./UsageTab";
import { WeeklyCard } from "./WeeklyCard";

type State = { status: "loading" } | { status: "error"; sMessage: string } | { status: "ready"; stats: AdminStats };
type Tab = "inbox" | "usage" | "problems" | "system";

const nf = new Intl.NumberFormat("en-US");
const S_GRID = "grid items-start gap-4 md:grid-cols-2";

/** Accounts at or near the sync record limit: shown in the inbox only when there are some. */
function LimitPanel({ limit }: { limit: AdminStats["limit"] }) {
  return (
    <Panel sTitle="Sync limit" sTestId="admin-limit" sClassName="md:col-span-2">
      <ul role="alert" className="flex flex-col gap-1 text-sm">
        {limit.aAccounts.map((account, i) => (
          <li key={account.sWcaId ?? `${account.sName}-${i}`} className={account.nRecords >= limit.nRecordLimit ? "text-holding" : ""}>
            <span className="font-semibold">{account.sName}</span>
            {account.sWcaId ? ` (${account.sWcaId})` : ""}: {nf.format(account.nRecords)} of {nf.format(limit.nRecordLimit)} records
            {account.nRecords >= limit.nRecordLimit ? ", limit reached: new solves are not synced" : ""}
          </li>
        ))}
      </ul>
    </Panel>
  );
}

/**
 * Admin page (user request) for the WCA IDs in ADMIN_WCA_IDS, in four tabs (user request 2027-01-01): what
 * waits for a decision, how much is used, what goes wrong, how the system does. A number on a tab = something to look at.
 */
export function AdminScreen() {
  const [state, setState] = useState<State>({ status: "loading" });
  const [tab, setTab] = useState<Tab>("inbox");
  const [nFeedback, setFeedback] = useState(0);
  const [nWeekly, setWeekly] = useState(0);
  const load = useCallback(async () => {
    setState({ status: "loading" });
    try {
      const response = await fetch("/api/admin", { cache: "no-store" });
      if (!response.ok) {
        const body = (await response.json().catch(() => ({}))) as { error?: string };
        setState({ status: "error", sMessage: body.error ?? `Error ${response.status}` });
        return;
      }
      setState({ status: "ready", stats: adminStatsSchema.parse(await response.json()) });
    } catch (error: unknown) {
      setState({ status: "error", sMessage: error instanceof Error ? error.message : String(error) });
    }
  }, []);
  useEffect(() => {
    // Loading on mount is the point of the page; the fetch sets state only after it resolves.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  let body;
  if (state.status === "loading") body = <p className="text-muted">Loading...</p>;
  else if (state.status === "error")
    body = (
      <p role="alert" className="rounded-xl bg-surface p-4 text-holding">
        {state.sMessage}
      </p>
    );
  else {
    const { stats } = state;
    const named = (sName: string, n: number) => (n > 0 ? `${sName} ${n}` : sName);
    const aTabs: [Tab, string][] = [
      ["inbox", named("Inbox", nFeedback + nWeekly + stats.limit.aAccounts.length)],
      ["usage", "Usage"],
      ["problems", named("Problems", countRising(stats.signals))],
      ["system", "System"],
    ];
    body = (
      <>
        {/* Columns as wide as their names need, so "Problems 12" fits on small phones. */}
        <Segmented sLabel="Section" aOptions={aTabs} value={tab} onPick={setTab} sClassName="auto-cols-auto! bg-surface shadow-sm [&_button]:h-10 [&_button]:px-1 [&_button]:text-sm" />
        {/* Stays mounted: its lists give the number on the tab. */}
        <div className={tab === "inbox" ? S_GRID : "hidden"}>
          {stats.limit.aAccounts.length > 0 && <LimitPanel limit={stats.limit} />}
          <FeedbackCard onCount={setFeedback} />
          <WeeklyCard onCount={setWeekly} />
        </div>
        {tab !== "inbox" && (
          <div className={S_GRID}>
            {tab === "usage" && <UsageTab stats={stats} />}
            {tab === "problems" && <SignalsCard signals={stats.signals} />}
            {tab === "system" && <SystemTab stats={stats} />}
          </div>
        )}
        {tab !== "inbox" && (
          <p className="text-xs text-muted">
            As of {new Date(stats.nGeneratedAt).toLocaleString("en-GB")}. Accounts and solves: signed-in accounts only. Visits, problems and speed: every visit, anonymous.
          </p>
        )}
      </>
    );
  }

  return (
    <PageMain>
      <div className="mx-auto flex max-w-xl flex-col gap-4 p-4 pt-[calc(env(safe-area-inset-top)+16px)] md:max-w-4xl">
        <div className="flex items-center justify-between gap-2">
          <h1 className="text-2xl font-semibold">Admin</h1>
          <div className="flex gap-2">
            <button type="button" className="rounded-lg bg-surface-2 px-3 py-1.5 font-semibold text-accent-text" onClick={() => void load()}>
              Refresh
            </button>
            <Link href="/settings#sync" className="rounded-lg bg-surface-2 px-3 py-1.5 font-semibold text-accent-text">
              Settings
            </Link>
          </div>
        </div>
        {body}
      </div>
    </PageMain>
  );
}
