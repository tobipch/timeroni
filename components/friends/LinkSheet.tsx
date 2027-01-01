"use client";
import { useEffect, useState } from "react";
import { S_BIG_BUTTON } from "@/components/tools/play/parts";
import type { FriendsApi } from "./api";
import { S_QUIET_BUTTON } from "./parts";

/** Somebody's friend link was opened: whose it is, and a yes before anything happens. */
export function LinkSheet({ sCode, api }: { sCode: string; api: FriendsApi }) {
  const { request } = api;
  /** undefined = not known yet, null = no such link. */
  const [who, setWho] = useState<{ id: string; name: string } | null | undefined>();
  const [bProblem, setProblem] = useState(false);
  useEffect(() => {
    let bCancelled = false;
    void request({ action: "who", code: sCode }).then((result) => {
      if (bCancelled) return;
      if (result.bOk) setWho(result.state.who ?? null);
      else setProblem(true);
    });
    return () => {
      bCancelled = true;
    };
  }, [request, sCode]);
  if (bProblem) return <p className="text-muted">No connection. Open the link again in a moment.</p>;
  if (who === undefined) return <p className="min-h-24 text-muted">Reading the link...</p>;
  if (who === null) return <p className="text-muted">This link does not belong to anybody (any more).</p>;
  if (who.id === api.now.sMe) return <p className="text-muted">This is your own link. Send it to a friend.</p>;
  if (api.now.friends.some((f) => f.id === who.id)) return <p className="text-muted">{who.name} is already your friend.</p>;
  return (
    <div className="flex flex-col gap-2.5" data-testid="friends-link">
      <p className="mb-2">
        <b className="font-semibold">{who.name}</b> wants to be friends. What you share with friends is up to you.
      </p>
      <button
        type="button"
        className={S_BIG_BUTTON}
        onClick={() => {
          api.send({ action: "add", code: sCode });
          api.back();
          api.openMenu();
        }}
      >
        Add as a friend
      </button>
      <button type="button" className={S_QUIET_BUTTON} onClick={api.back}>
        Not now
      </button>
    </div>
  );
}
