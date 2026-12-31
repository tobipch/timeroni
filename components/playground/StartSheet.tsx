"use client";
import { signIn } from "next-auth/react";
import { useEffect, useState, type FormEvent } from "react";
import { ChevronRightIcon } from "@/components/Icons";
import { Modal } from "@/components/Modal";
import { S_BIG_BUTTON, S_FIELD } from "@/components/tools/play/parts";
import { callMyRooms, type PlayIdentity } from "@/lib/play/client";
import type { MyRoom } from "@/lib/play/protocol";
import { closesText, listNames, playProblem } from "@/lib/play/texts";
import { codeSchema, N_NAME_MAX } from "@/lib/prestige/protocol";
import type { RoomProblem } from "@/lib/rooms/client";

/** The rooms of this device that are still open: who is there, or when they close. */
function MyRooms({ aRooms, bBusy, nNow, onOpen }: { aRooms: readonly MyRoom[]; bBusy: boolean; nNow: number; onOpen: (sCode: string) => void }) {
  if (aRooms.length === 0) return null;
  const nameText = (aNames: readonly string[]) => (aNames.length <= 3 ? `${listNames(aNames)} ${aNames.length === 1 ? "is" : "are"} here` : `${aNames.slice(0, 3).join(", ")} and ${aNames.length - 3} more are here`);
  return (
    <section aria-label="Your rooms">
      <h3 className="mb-1 text-sm text-muted">Your rooms</h3>
      <ul className="border-y border-muted/20" data-testid="play-my-rooms">
        {aRooms.map((r) => (
          <li key={r.code} className="border-t border-muted/20 first:border-t-0">
            <button type="button" disabled={bBusy} className="flex min-h-14 w-full items-center gap-3 py-2 text-left disabled:opacity-60" onClick={() => onOpen(r.code)}>
              <b className="font-mono text-[17px] tracking-wider">{r.code}</b>
              <span className={`min-w-0 flex-1 truncate text-sm ${r.names.length > 0 ? "" : "text-muted"}`}>{r.names.length > 0 ? nameText(r.names) : `Nobody here${r.nClosesAt === null ? "" : `, ${closesText(r.nClosesAt, nNow)}`}`}</span>
              <ChevronRightIcon className="shrink-0 text-muted" />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

interface Props {
  bOpen: boolean;
  /** Signed in with WCA: the Playground is for people with an account (user decision). */
  bSignedIn: boolean;
  identity: PlayIdentity;
  /** From an invite link. */
  sInvite: string | null;
  bBusy: boolean;
  problem: RoomProblem | null;
  onName: (sName: string) => void;
  onCreate: () => void;
  onJoin: (sCode: string) => void;
  onClose: () => void;
}

/** Turns the Playground on: open a room, type a code, or go back into an earlier room. */
export function StartSheet({ bOpen, bSignedIn, identity, sInvite, bBusy, problem, onName, onCreate, onJoin, onClose }: Props) {
  const [sTyped, setTyped] = useState<string | null>(null);
  const sCode = sTyped ?? sInvite ?? "";
  const [rooms, setRooms] = useState<{ aRooms: MyRoom[]; nNow: number } | null>(null);
  const [sError, setError] = useState<string | null>(null);
  const bLoad = bOpen && bSignedIn;
  useEffect(() => {
    if (!bLoad) return;
    let bCancelled = false;
    void callMyRooms("playground", identity).then((aRooms) => {
      if (!bCancelled && aRooms) setRooms({ aRooms, nNow: Date.now() });
    });
    return () => {
      bCancelled = true;
    };
    // Read once per opening.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bLoad]);

  /** Without a name its field takes the focus. */
  const withName = (run: () => void) => {
    if (identity.name.trim()) run();
    else document.getElementById("play-name")?.focus();
  };
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    const sRoom = sCode.trim().toUpperCase();
    if (!codeSchema.safeParse(sRoom).success) return document.getElementById("play-code-input")?.focus();
    withName(() => onJoin(sRoom));
  };
  const onSignIn = () => {
    setError(null);
    signIn("wca", { redirectTo: sInvite ? `/?playground=${sInvite}` : "/?playground" }).catch((cause: unknown) => setError(`Sign-in failed: ${cause instanceof Error ? cause.message : String(cause)}`));
  };

  return (
    <Modal bSheet sTitle="Playground" bOpen={bOpen} onClose={onClose}>
      <div className="flex flex-col gap-4" data-testid="play-start">
        <p className="-mt-1 text-[15px] text-muted">Solve in your own sessions and see what your friends do. Everyone in the room sees your times while you are in it.</p>
        {!bSignedIn ? (
          <button type="button" className={S_BIG_BUTTON} onClick={onSignIn}>
            Sign in with WCA
          </button>
        ) : (
          <>
            <label className="block">
              <span className="mb-1.5 ml-0.5 block text-sm text-muted">Your name</span>
              <input id="play-name" className={S_FIELD} maxLength={N_NAME_MAX} autoComplete="nickname" placeholder="Name" value={identity.name} onChange={(e) => onName(e.target.value)} />
            </label>
            {rooms && <MyRooms aRooms={rooms.aRooms} nNow={rooms.nNow} bBusy={bBusy} onOpen={(sRoom) => withName(() => onJoin(sRoom))} />}
            <form className="flex gap-2" onSubmit={onSubmit}>
              <input
                id="play-code-input"
                className={`${S_FIELD} flex-1 uppercase placeholder:normal-case`}
                maxLength={4}
                autoCapitalize="characters"
                autoComplete="off"
                placeholder="Room code"
                aria-label="Room code"
                value={sCode}
                onChange={(e) => setTyped(e.target.value.toUpperCase())}
              />
              <button type="submit" disabled={bBusy} className="h-12 rounded-xl bg-surface-2 px-5 font-semibold disabled:opacity-60">
                Join
              </button>
            </form>
            <button type="button" className={S_BIG_BUTTON} disabled={bBusy} onClick={() => withName(onCreate)}>
              Create a room
            </button>
          </>
        )}
        {(problem || sError) && (
          <p className="rounded-lg bg-holding/15 px-3 py-2 text-sm" role="alert" data-testid="play-problem">
            {sError ?? (problem ? playProblem(problem, "The Playground") : "")}
          </p>
        )}
      </div>
    </Modal>
  );
}
