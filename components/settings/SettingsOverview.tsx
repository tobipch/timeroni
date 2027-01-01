"use client";
import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { BluetoothIcon, BubbleIcon, ChevronRightIcon, CloudUpIcon, ContrastIcon, DownloadIcon, InfoCircleIcon, MegaphoneIcon, PeopleIcon, PlayCardIcon, SlidersIcon, StackmatIcon } from "@/components/Icons";
import { FeedbackSheet } from "@/components/feedback/FeedbackSheet";
import { useFriendsOn } from "@/components/friends/useFriendsOn";
import { InstallGuide } from "@/components/shell/InstallGuide";
import { useUnseenUpdate } from "@/components/updates/useUnseenUpdate";
import { useInstallState, useInstallTarget } from "@/components/shell/InstallHint";
import { openFriendsSettings } from "@/lib/friends/timerLink";
import { promptInstall } from "@/lib/platform/install";
import { getAccount, getServerAccount, getServerSyncStatus, getSyncEngine, getSyncStatus, subscribeAccount, subscribeSyncStatus } from "@/lib/sync/client";
import type { SyncStatus } from "@/lib/sync/engine";
import { openGroup, type Group } from "./settingsGroup";
import { WcaAvatar } from "./WcaAvatar";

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
  // "Synced" stands here: what still waits for company goes now.
  useEffect(() => getSyncEngine().flush(), []);
  return (
    <Row
      group="sync"
      sTestId="account-row"
      sClassName="min-h-[84px] py-3.5"
      icon={
        user ? (
          <WcaAvatar sUrl={user.image} sClassName="h-14 w-14" />
        ) : (
          <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-muted/25 text-muted">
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

/**
 * "Install App" until Timeroni is installed: opens the browser's install dialog where it has one,
 * otherwise the guide for this browser. Chrome / Edge show it only when they say they can install.
 */
function InstallRow() {
  const target = useInstallTarget();
  const install = useInstallState();
  const [bGuide, setGuide] = useState(false);
  const bPrompt = install.bCanPrompt && (target.kind === "android-chrome" || target.kind === "desktop-chromium");
  const bShown = !install.bInstalledNow && (bPrompt || ["android-other", "ios-safari", "ios-browser", "ios-inapp", "mac-safari"].includes(target.kind));
  if (!bShown) return null;
  return (
    <div className={S_LIST}>
      <button
        type="button"
        className="flex min-h-[62px] w-full items-center gap-3.5 px-4 py-2.5 text-left"
        data-testid="install-row"
        onClick={() => (bPrompt ? void promptInstall() : setGuide(true))}
      >
        <Square sBg="bg-[#2a9d5b]">
          <DownloadIcon />
        </Square>
        <span className="min-w-0 flex-1">
          <span className="block text-[17px]">Install App</span>
          <span className="block truncate text-sm text-muted">Works offline, keeps your solves safe</span>
        </span>
        <ChevronRightIcon className="shrink-0 text-muted" />
      </button>
      <InstallGuide target={target} bOpen={bGuide} onClose={() => setGuide(false)} />
    </div>
  );
}

/** "Send Feedback": a sheet with a text field, no sign-in. */
function FeedbackRow() {
  const [bOpen, setOpen] = useState(false);
  return (
    <div className={S_LIST}>
      <button type="button" className={`flex w-full items-center gap-3.5 px-4 text-left ${S_ROW}`} data-testid="feedback-row" onClick={() => setOpen(true)}>
        <Square sBg="bg-[#8a4fa3]">
          <BubbleIcon />
        </Square>
        <span className="min-w-0 flex-1">Send Feedback</span>
        <ChevronRightIcon className="shrink-0 text-muted" />
      </button>
      <FeedbackSheet bOpen={bOpen} onClose={() => setOpen(false)} />
    </div>
  );
}

const S_LIST = "overflow-hidden rounded-[14px] bg-surface";
const S_ROW = "min-h-[54px] py-2.5 text-[17px]";

/** Top level of Settings (CubeTime's groups as a list): account row, General / Appearance / Bluetooth / Stackmat / Friends (signed in), Updates / Tutorials, Send Feedback, About. */
export function SettingsOverview() {
  const bUnseen = useUnseenUpdate();
  const bFriends = useFriendsOn();
  return (
    <nav aria-label="Settings groups" className="flex flex-col gap-6" data-testid="settings-groups">
      <InstallRow />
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
        <Row group="stackmat" sClassName={S_ROW} icon={<Square sBg="bg-[#1f7a5c]"><StackmatIcon /></Square>}>
          Stackmat
        </Row>
        {bFriends && (
          <button type="button" className={`flex w-full items-center gap-3.5 px-4 text-left ${S_ROW}`} data-testid="friends-row" onClick={openFriendsSettings}>
            <Square sBg="bg-[#17788a]">
              <PeopleIcon />
            </Square>
            <span className="min-w-0 flex-1">Friends</span>
            <ChevronRightIcon className="shrink-0 text-muted" />
          </button>
        )}
      </div>
      <div className={`${S_LIST} divide-y divide-surface-2`}>
        <Row group="updates" sClassName={S_ROW} icon={<Square sBg="bg-[#b8345a]"><MegaphoneIcon /></Square>} sTestId="updates-row">
          <span className="flex items-center justify-between gap-2">
            Updates
            {bUnseen && (
              <span className="h-2.5 w-2.5 rounded-full bg-holding" data-testid="updates-dot">
                <span className="sr-only">New</span>
              </span>
            )}
          </span>
        </Row>
        <Row group="tutorials" sClassName={S_ROW} icon={<Square sBg="bg-[#1f9a6a]"><PlayCardIcon /></Square>} sTestId="tutorials-row">
          Tutorials
        </Row>
      </div>
      <FeedbackRow />
      <div className={S_LIST}>
        <Row group="about" sClassName={S_ROW} icon={<Square sBg="bg-[#6b6d72]"><InfoCircleIcon /></Square>}>
          About
        </Row>
      </div>
    </nav>
  );
}
