"use client";
import { CloseIcon, SlidersIcon } from "@/components/Icons";
import { Modal } from "@/components/Modal";
import type { FriendsProblem } from "@/lib/friends/client";
import { FirstChoice } from "./ActivitySheet";
import type { FriendsApi } from "./api";
import { Menu } from "./Menu";

/** The way to what friends may see; named, so nobody has to guess it. */
function SettingsButton({ api }: { api: FriendsApi }) {
  return (
    <button type="button" className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-surface-2 px-3 text-[15px] font-semibold" onClick={() => api.open({ id: "activity" })}>
      <SlidersIcon width="18" height="18" />
      Settings
    </button>
  );
}

const M_PROBLEM: Partial<Record<FriendsProblem, string>> = {
  unavailable: "Friends are not available yet (the server has no database).",
  signin: "Your sign-in has run out. Sign in again in Settings.",
  rate: "Too many requests. It goes on in a minute.",
};

interface Props {
  /** null = nothing known yet. */
  api: FriendsApi | null;
  problem: FriendsProblem | null;
  /** The column beside the timer (wide screens) instead of a sheet. */
  bPanel: boolean;
  bOpen: boolean;
  sEntered: string | null;
  sSaid: string | null;
  onClose: () => void;
}

/** The friends' menu as a sheet, or as a column beside the timer. */
export function MenuFrame({ api, problem, bPanel, bOpen, sEntered, sSaid, onClose }: Props) {
  const sProblem = problem && (M_PROBLEM[problem] ?? "No connection, trying again.");
  const bAsked = api !== null && api.now.prefs !== null;
  const content = (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      {(sSaid ?? sProblem) && (
        <p className="shrink-0 rounded-lg bg-surface-2 px-3 py-2 text-[15px]" role="status" data-testid="friends-status">
          {sSaid ?? sProblem}
        </p>
      )}
      {!api ? !sProblem && <p className="text-muted">Looking for your friends...</p> : bAsked ? <Menu api={api} sEntered={sEntered} /> : <FirstChoice onPick={api.setPrefs} />}
    </div>
  );
  const settings = api && bAsked && <SettingsButton api={api} />;
  if (bPanel) {
    return (
      <aside className="fr-panel" aria-label="Friends">
        <div className="mb-3 flex shrink-0 items-center">
          <h2 className="flex-1 text-[19px] font-semibold">Friends</h2>
          {settings}
          <button type="button" className="ml-1 grid h-11 w-11 place-items-center text-muted" aria-label="Close" onClick={onClose}>
            <CloseIcon />
          </button>
        </div>
        {content}
      </aside>
    );
  }
  return (
    <Modal bSheet sTitle="Friends" bOpen={bOpen} action={settings} onClose={onClose}>
      <div className={`flex flex-col ${bAsked || !api ? "h-[min(calc(94dvh-96px),680px)]" : ""}`}>{bOpen && content}</div>
    </Modal>
  );
}
