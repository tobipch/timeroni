import type { AdminStats } from "@/lib/admin/stats";
import type { Counter } from "@/lib/signals/protocol";
import { CountTrend } from "./CountTrend";
import { ColumnHead, Panel, Row } from "./parts";
import { SignalTable } from "./SignalsCard";

const nf = new Intl.NumberFormat("en-US");

const A_HABITS: readonly (readonly [Counter, string])[] = [
  ["visit", "Visits"],
  ["first_10s", "First solve within 10 s"],
  ["first_30s", "First solve within 30 s"],
  ["first_60s", "First solve within 60 s"],
  ["first_later", "First solve later"],
  ["switch_menu", "Session switched: quick switch"],
  ["switch_list", "Session switched: list"],
];

const rooms = (nRooms: number, nPlayers: number) => `${nf.format(nRooms)} (${nf.format(nPlayers)} players)`;

/** How much Timeroni is used: accounts, solves, rooms and visits. */
export function UsageTab({ stats }: { stats: AdminStats }) {
  const { accounts, data, trend, rooms: open } = stats;
  const aActivity = [
    { sTestId: "admin-active", sName: "Active accounts", aValues: [accounts.nActive1, accounts.nActive7, accounts.nActive30] },
    { sTestId: "admin-new", sName: "New accounts", aValues: [accounts.nNew1, accounts.nNew7, accounts.nNew30] },
    { sTestId: "admin-solves-done", sName: "Solves", aValues: [data.nSolves1, data.nSolves7, data.nSolves30] },
  ];
  return (
    <>
      <Panel sTitle="Activity" sClassName="md:col-span-2">
        <table className="w-full">
          <ColumnHead aTitles={["24 hours", "7 days", "30 days"]} />
          <tbody>
            {aActivity.map((row) => (
              <tr key={row.sName} className="border-t border-surface-2" data-testid={row.sTestId}>
                <th scope="row" className="py-2.5 text-left text-sm font-normal">
                  {row.sName}
                </th>
                {row.aValues.map((n, i) => (
                  <td key={i} className="py-2.5 pl-2 text-right text-lg font-semibold tabular-nums">
                    {nf.format(n)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </Panel>
      <CountTrend sTitle="Accounts since release" sTestId="admin-trend-accounts" nStart={trend.nStart} aTotals={trend.aAccounts} />
      <CountTrend
        sTitle="Solves since release"
        sTestId="admin-trend-solves"
        nStart={trend.nStart}
        aTotals={trend.aSolves}
        sNote={trend.nSolvesBefore > 0 ? `Without ${nf.format(trend.nSolvesBefore)} imported solves from before the release.` : undefined}
      />
      <Panel sTitle="Visits" sTestId="admin-visits">
        <SignalTable signals={stats.signals} aRows={A_HABITS} />
      </Panel>
      <Panel sTitle="Totals">
        <dl>
          <Row sName="Accounts" sTestId="admin-accounts">
            {nf.format(accounts.nTotal)}
          </Row>
          <Row sName="Accounts with synced data">{nf.format(accounts.nWithData)}</Row>
          <Row sName="Solves" sTestId="admin-solves">
            {nf.format(data.nSolves)}
          </Row>
          <Row sName="Deleted solves">{nf.format(data.nDeletedSolves)}</Row>
          <Row sName="Sessions">{nf.format(data.nSessions)}</Row>
          <Row sName="Open Cube Battle rooms">{rooms(open.nBattleRooms, open.nBattlePlayers)}</Row>
          <Row sName="Open Prestige rooms">{rooms(open.nPrestigeRooms, open.nPrestigePlayers)}</Row>
        </dl>
      </Panel>
    </>
  );
}
