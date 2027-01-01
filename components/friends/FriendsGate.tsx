"use client";
import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { friendCodeSchema } from "@/lib/friends/protocol";
import { useFriendsOn } from "./useFriendsOn";

// The menu, the people and the races are loaded for signed-in people only.
const FriendsHost = dynamic(() => import("./FriendsHost").then((m) => m.FriendsHost), { ssr: false });
const LinkSignIn = dynamic(() => import("./LinkSignIn").then((m) => m.LinkSignIn), { ssr: false });

/** The friends, over every tab: what the timer does reaches them, and a race goes on top of everything. */
export function FriendsGate() {
  const bOn = useFriendsOn();
  /** From somebody's friend link. */
  const [sLink, setLink] = useState<string | null>(null);
  useEffect(() => {
    const sCode = new URLSearchParams(window.location.search).get("friend");
    if (sCode === null) return;
    window.history.replaceState(window.history.state, "", window.location.pathname);
    // The link is only known on the client (the page is prerendered).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (friendCodeSchema.safeParse(sCode).success) setLink(sCode);
  }, []);
  if (bOn) return <FriendsHost sLink={sLink} onLinkDone={() => setLink(null)} />;
  return sLink ? <LinkSignIn sCode={sLink} onClose={() => setLink(null)} /> : null;
}
