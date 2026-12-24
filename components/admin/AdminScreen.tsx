"use client";
import Link from "next/link";
import { FeedbackCard } from "./FeedbackCard";
import { CountTrend } from "./CountTrend";
import { SignalsCard } from "./SignalsCard";
import { VitalsCard } from "./VitalsCard";
import { WeeklyCard } from "./WeeklyCard";
import { useCallback, useEffect, useState } from "react";
import { adminStatsSchema, formatBytes, type AdminStats } from "@/lib/admin/stats";
import { PageMain } from "@/components/shell/PageMain";

type State = { status: "loading" } | { status: "error"; sMessage: string } | { status: "ready"; stats: AdminStats };

const nf = new Intl.NumberFormat("en-US");

function Tile({ sLabel, value, sHint, sTestId }: { sLabel: string; value: number | string; sHint?: string; sTestId: string }) {
  return (
    <div className="rounded-xl bg-surface-2 px-3 py-2.5" data-testid={sTestId}>
      <p className="text-xs font-semibold tracking-wide text-muted uppercase">{sLabel}</p>
      <p className="font-mono text-2xl font-bold">{typeof value === "number" ? nf.format(value) : value}</p>
      {sHint && <p className="text-xs text-muted">{sHint}</p>}
    </div>
  );
}

function Card({ sTitle, children }: { sTitle: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl bg-surface p-4" aria-label={sTitle}>
      <h2 className="mb-3 text-sm font-semibold tracking-wide text-muted uppercase">{sTitle}</h2>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{children}</div>
    </section>
  );
}

/**
 * Admin page (user request): a few basic numbers from the server database for the WCA IDs in
 * ADMIN_WCA_IDS. Only signed-in (syncing) accounts are counted; nothing about devices without sign-in.
 */
export function AdminScreen() {
  const [state, setState] = useState<State>({ status: "loading" });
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
    const { accounts, data, trend, storage, rooms, limit } = state.stats;
    const nPercent = (storage.nDatabaseBytes / storage.nLimitBytes) * 100;
    const nRows = data.nSolves + data.nDeletedSolves + data.nSessions;
    body = (
      <>
        <WeeklyCard />
        <FeedbackCard />
        <SignalsCard signals={state.stats.signals} />
        <Card sTitle="Accounts (WCA sign-in)">
          <Tile sTestId="admin-accounts" sLabel="Accounts" value={accounts.nTotal} sHint={`${nf.format(accounts.nWithData)} with synced data`} />
          <Tile sTestId="admin-active-1" sLabel="Active today" value={accounts.nActive1} sHint="synced in the last 24 h" />
          <Tile sTestId="admin-active-7" sLabel="Active 7 days" value={accounts.nActive7} />
          <Tile sTestId="admin-active-30" sLabel="Active 30 days" value={accounts.nActive30} />
          <Tile sTestId="admin-new-7" sLabel="New 7 days" value={accounts.nNew7} />
          <Tile sTestId="admin-new-30" sLabel="New 30 days" value={accounts.nNew30} />
        </Card>
        <CountTrend sTitle="Accounts since release" sTestId="admin-trend-accounts" nStart={trend.nStart} aTotals={trend.aAccounts} />
        <Card sTitle="Synced data">
          <Tile sTestId="admin-solves" sLabel="Solves" value={data.nSolves} />
          <Tile sTestId="admin-sessions" sLabel="Sessions" value={data.nSessions} />
          <Tile sTestId="admin-solves-1" sLabel="Solves 24 hours" value={data.nSolves1} />
          <Tile sTestId="admin-solves-7" sLabel="Solves 7 days" value={data.nSolves7} />
          <Tile sTestId="admin-deleted" sLabel="Deleted solves" value={data.nDeletedSolves} sHint="kept as delete markers" />
        </Card>
        <CountTrend
          sTitle="Solves since release"
          sTestId="admin-trend-solves"
          nStart={trend.nStart}
          aTotals={trend.aSolves}
          sNote={trend.nSolvesBefore > 0 ? `Without ${nf.format(trend.nSolvesBefore)} imported solves from before the release.` : undefined}
        />
        <Card sTitle="Storage">
          <Tile sTestId="admin-db-size" sLabel="Database" value={formatBytes(storage.nDatabaseBytes)} sHint={`${nPercent.toFixed(nPercent < 1 ? 2 : 1)} % of ${formatBytes(storage.nLimitBytes)}`} />
          <Tile sTestId="admin-sync-size" sLabel="Synced data" value={formatBytes(storage.nSyncBytes)} sHint={nRows > 0 ? `~${Math.round(storage.nSyncBytes / nRows)} B per record` : undefined} />
        </Card>
        <div className="h-2 overflow-hidden rounded-full bg-surface-2" role="meter" aria-label="Database storage used" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(nPercent)}>
          <div className={`h-full ${nPercent > 80 ? "bg-holding" : "bg-accent"}`} style={{ width: `${Math.min(100, nPercent)}%` }} />
        </div>
        <section className="rounded-2xl bg-surface p-4" aria-label="Sync limit" data-testid="admin-limit">
          <h2 className="mb-3 text-sm font-semibold tracking-wide text-muted uppercase">Sync limit</h2>
          {limit.aAccounts.length === 0 ? (
            <p className="text-sm text-muted">No account is near the limit of {nf.format(limit.nRecordLimit)} records.</p>
          ) : (
            <ul role="alert" className="flex flex-col gap-1 text-sm">
              {limit.aAccounts.map((account, i) => (
                <li key={account.sWcaId ?? `${account.sName}-${i}`} className={account.nRecords >= limit.nRecordLimit ? "text-holding" : ""}>
                  <span className="font-semibold">{account.sName}</span>
                  {account.sWcaId ? ` (${account.sWcaId})` : ""}: {nf.format(account.nRecords)} of {nf.format(limit.nRecordLimit)} records
                  {account.nRecords >= limit.nRecordLimit ? ", limit reached: new solves are not synced" : ""}
                </li>
              ))}
            </ul>
          )}
        </section>
        <Card sTitle="Rooms right now">
          <Tile sTestId="admin-prestige" sLabel="Prestige" value={rooms.nPrestigeRooms} sHint={`${nf.format(rooms.nPrestigePlayers)} players`} />
          <Tile sTestId="admin-battle" sLabel="Cube Battle" value={rooms.nBattleRooms} sHint={`${nf.format(rooms.nBattlePlayers)} players`} />
        </Card>
        <VitalsCard vitals={state.stats.vitals} />
        <p className="text-xs text-muted">
          As of {new Date(state.stats.nGeneratedAt).toLocaleString("en-GB")}. Accounts and data count signed-in accounts only; the speed and problem numbers come from every visit, anonymously.
        </p>
      </>
    );
  }

  return (
    <PageMain>
      <div className="mx-auto flex max-w-xl flex-col gap-4 p-4 pt-[calc(env(safe-area-inset-top)+16px)]">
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
