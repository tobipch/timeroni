"use client";
import { useSyncExternalStore, type ReactNode } from "react";
import { BluetoothIcon, ChevronRightIcon, CloudUpIcon, ContrastIcon, InfoCircleIcon, SlidersIcon } from "@/components/Icons";
import { getAccount, getServerAccount, getServerSyncStatus, getSyncStatus, subscribeAccount, subscribeSyncStatus } from "@/lib/sync/client";
import type { SyncStatus } from "@/lib/sync/engine";
import { openGroup, type Group } from "./settingsGroup";

/** Sync state under the name in the account row (the WCA Sync page has the full text). */
const M_SHORT: Record<SyncStatus, string> = {
  off: "Not syncing",
  syncing: "Syncing...",
  synced: "Synced",
  pending: "Changes waiting to sync",
  offline: "Offline",
  error: "Sync failed, retrying",
  full: "Sync limit reached",
};

function Row({ group, icon, children, sClassName = "", sTestId }: { group: Group; icon: ReactNode; children: ReactNode; sClassName?: string; sTestId?: string }) {
  return (
    <button type="button" className={`flex w-full items-center gap-3.5 px-4 text-left ${sClassName}`} onClick={() => openGroup(group)} data-testid={sTestId}>
      {icon}
      <span className="min-w-0 flex-1">{children}</span>
      <ChevronRightIcon className="shrink-0 text-muted" />
    </button>
  );
}

function Square({ sBg, children }: { sBg: string; children: ReactNode }) {
  return <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-white ${sBg}`}>{children}</span>;
}

/** The account row: "WCA Sync" with a grey cloud until signed in, then the WCA avatar, name and sync state. */
function AccountRow() {
  const account = useSyncExternalStore(subscribeAccount, getAccount, getServerAccount);
  const sync = useSyncExternalStore(subscribeSyncStatus, getSyncStatus, getServerSyncStatus);
  const user = account.status === "ready" ? account.user : null;
  const sAvatar = "h-14 w-14 shrink-0 rounded-full";
  return (
    <Row
      group="sync"
      sTestId="account-row"
      sClassName="min-h-[84px] py-3.5"
      icon={
        user?.image ? (
          // eslint-disable-next-line @next/next/no-img-element -- external WCA avatar (no image optimisation needed for a 56 px thumbnail)
          <img src={user.image} alt="" width={56} height={56} className={`${sAvatar} object-cover`} referrerPolicy="no-referrer" />
        ) : (
          <span className={`${sAvatar} flex items-center justify-center bg-muted/25 text-muted`}>
            <CloudUpIcon width="30" height="30" strokeWidth="1.75" />
          </span>
        )
      }
    >
      <span className="block truncate text-[19px] font-semibold">{user ? user.name : "WCA Sync"}</span>
      <span className={`block truncate text-sm ${user && (sync.status === "error" || sync.status === "full") ? "text-holding" : "text-muted"}`} data-testid="account-row-status">
        {user ? M_SHORT[sync.status] : "Back up your solves"}
      </span>
    </Row>
  );
}

const S_LIST = "overflow-hidden rounded-[14px] bg-surface";
const S_ROW = "min-h-[54px] py-2.5 text-[17px]";

/** Top level of Settings (CubeTime's groups as a list): account row, General / Appearance / Bluetooth, About. */
export function SettingsOverview() {
  return (
    <nav aria-label="Settings groups" className="flex flex-col gap-6" data-testid="settings-groups">
      <div className={S_LIST}>
        <AccountRow />
      </div>
      <div className={`${S_LIST} divide-y divide-surface-2`}>
        <Row group="general" sClassName={S_ROW} icon={<Square sBg="bg-accent"><SlidersIcon /></Square>}>
          General
        </Row>
        <Row group="appearance" sClassName={S_ROW} icon={<Square sBg="bg-[#c86a0a]"><ContrastIcon /></Square>}>
          Appearance
        </Row>
        <Row group="bluetooth" sClassName={S_ROW} icon={<Square sBg="bg-[#1f5fbf]"><BluetoothIcon /></Square>}>
          Bluetooth
        </Row>
      </div>
      <div className={S_LIST}>
        <Row group="about" sClassName={S_ROW} icon={<Square sBg="bg-[#6b6d72]"><InfoCircleIcon /></Square>}>
          About
        </Row>
      </div>
    </nav>
  );
}
