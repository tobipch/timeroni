"use client";
import Link from "next/link";
import { GridIcon } from "@/components/Icons";
import { useData } from "@/lib/data/client";
import { getEvent } from "@/lib/scramble/events";

/** Header pill with the active session; opens the sessions page. */
export function SessionPill() {
  const session = useData().activeSession;
  const sLabel = session ? session.name : "Loading...";
  return (
    <Link
      href="/sessions"
      data-testid="session-picker"
      aria-label={session ? `Session ${session.name}, ${getEvent(session.event).name}. Change session` : "Loading"}
      className="inline-flex max-w-[70vw] items-center overflow-hidden rounded-xl bg-surface text-[15px]"
    >
      <span className="flex h-10 w-11 items-center justify-center bg-surface-2">
        <GridIcon />
      </span>
      <span className="truncate px-3">
        {sLabel}
        {session && session.name !== getEvent(session.event).name && (
          <span className="ml-2 text-muted">{getEvent(session.event).name}</span>
        )}
      </span>
    </Link>
  );
}
