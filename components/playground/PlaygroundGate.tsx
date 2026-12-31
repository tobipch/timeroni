"use client";
import dynamic from "next/dynamic";
import { useEffect, useState, useSyncExternalStore } from "react";
import { getPlayground, getServerPlayground, isRoomFresh, setPlayground, subscribePlayground } from "@/lib/play/timerLink";

// The room with its people, messages and races: loaded when somebody turns the Playground on.
const PlaygroundHost = dynamic(() => import("./PlaygroundHost").then((m) => m.PlaygroundHost), { ssr: false });

/** The Playground (cube with friends in the own sessions), over every tab: the room goes on while the Stats are open. */
export function PlaygroundGate() {
  const { bOn, bOpen } = useSyncExternalStore(subscribePlayground, getPlayground, getServerPlayground);
  /** From an invite link, or back into the room of a moment ago. */
  const [start, setStart] = useState<{ sInvite: string | null } | null>(null);
  useEffect(() => {
    const sInvite = new URLSearchParams(window.location.search).get("playground");
    if (sInvite !== null) {
      window.history.replaceState(window.history.state, "", window.location.pathname);
      setPlayground({ bOpen: true });
    } else if (!isRoomFresh(Date.now())) return;
    // The link and the storage are only known on the client (the page is prerendered).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setStart({ sInvite: sInvite?.trim().toUpperCase() || null });
  }, []);
  return start || bOn || bOpen ? <PlaygroundHost sInvite={start?.sInvite ?? null} /> : null;
}
