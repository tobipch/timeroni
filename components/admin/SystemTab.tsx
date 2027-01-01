import { formatBytes, type AdminStats } from "@/lib/admin/stats";
import { Panel, Row } from "./parts";
import { VitalsCard } from "./VitalsCard";

const nf = new Intl.NumberFormat("en-US");

/** Speed of the app and room in the database. */
export function SystemTab({ stats }: { stats: AdminStats }) {
  const { storage, data, limit } = stats;
  const nPercent = (storage.nDatabaseBytes / storage.nLimitBytes) * 100;
  const nRows = data.nSolves + data.nDeletedSolves + data.nSessions;
  return (
    <>
      <VitalsCard vitals={stats.vitals} />
      <Panel sTitle="Storage">
        <div className="mt-1 mb-2 h-2 overflow-hidden rounded-full bg-surface-2" role="meter" aria-label="Database storage used" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(nPercent)}>
          <div className={`h-full ${nPercent > 80 ? "bg-holding" : "bg-accent"}`} style={{ width: `${Math.min(100, nPercent)}%` }} />
        </div>
        <dl>
          <Row sName="Database" sTestId="admin-db-size">
            {formatBytes(storage.nDatabaseBytes)}
            <span className="block text-xs font-normal text-muted">
              {nPercent.toFixed(nPercent < 1 ? 2 : 1)} % of {formatBytes(storage.nLimitBytes)}
            </span>
          </Row>
          <Row sName="Synced data">
            {formatBytes(storage.nSyncBytes)}
            {nRows > 0 && <span className="block text-xs font-normal text-muted">~{Math.round(storage.nSyncBytes / nRows)} B per record</span>}
          </Row>
          <Row sName="Accounts near the sync limit" sTestId="admin-near-limit">
            {limit.aAccounts.length}
            <span className="block text-xs font-normal text-muted">limit {nf.format(limit.nRecordLimit)} records</span>
          </Row>
        </dl>
      </Panel>
    </>
  );
}
