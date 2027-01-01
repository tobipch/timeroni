"use client";
import { useState } from "react";
import { Segmented } from "@/components/tools/RoomParts";
import { A_FAIR, A_HEARTS, A_RACE_POINTS, type Base, type Fair } from "@/lib/play/game";
import { M_BASE_SOURCE, M_FAIR_NAME } from "@/lib/play/texts";
import { A_TIMED_EVENTS, type EventId } from "@/lib/scramble/events";
import { usePrecision } from "@/lib/settings/settings";
import { parseManualTime } from "@/lib/timer/manualEntry";
import { formatMs } from "@/lib/timer/time";
import { eventName } from "@/lib/play/texts";
import { S_BIG_BUTTON, S_FIELD } from "./parts";
import { SolveIn, useSolveIn } from "./SolveIn";
import { useBase } from "./useEventHistory";

const S_LABEL = "mb-1.5 ml-0.5 text-sm text-muted";

function EventSelect({ event, onChange }: { event: EventId; onChange: (e: EventId) => void }) {
  return (
    <label className="block">
      <span className={`block ${S_LABEL}`}>Event</span>
      <select className={`${S_FIELD} font-semibold`} value={event} onChange={(e) => onChange(e.target.value as EventId)}>
        {A_TIMED_EVENTS.map((e) => (
          <option key={e.id} value={e.id}>
            {e.name}
          </option>
        ))}
      </select>
    </label>
  );
}

/**
 * The number the own times are measured against: worked out on this device, or typed when there is nothing to go by.
 * `onBase`: the typed one.
 */
export function BaseField({ event, base, onBase }: { event: EventId; base: Base | null | undefined; onBase: (base: Base | null) => void }) {
  const nDp = usePrecision();
  const [sTyped, setTyped] = useState("");
  if (base === undefined) return <p className="min-h-12 py-3 text-[15px] text-muted">Reading your solves...</p>;
  if (base && base.src !== "typed") {
    return (
      <p className="flex min-h-12 items-baseline justify-between gap-3 border-y border-muted/20 py-3 text-[15px]" data-testid="play-base">
        <span>
          <b className="font-semibold">You</b> <span className="text-[13px] text-muted">{M_BASE_SOURCE[base.src]}</span>
        </span>
        <span className="font-mono">{formatMs(base.ms, nDp)}</span>
      </p>
    );
  }
  return (
    <label className="block">
      <span className={`block ${S_LABEL}`}>Your usual {eventName(event)} time (too few solves on this device)</span>
      <input
        className={S_FIELD}
        inputMode="decimal"
        autoComplete="off"
        placeholder="e.g. 18.50"
        value={sTyped}
        onChange={(e) => {
          setTyped(e.target.value);
          const parsed = parseManualTime(e.target.value);
          onBase(parsed && parsed.penalty === "none" && parsed.nTimeMs >= 100 ? { ms: parsed.nTimeMs, src: "typed" } : null);
        }}
      />
    </label>
  );
}

/** The own number for an event: the worked out one, else the typed one of this event. */
export function useOwnBase(event: EventId, fair: Fair): { base: Base | null | undefined; bReady: boolean; onBase: (base: Base | null) => void } {
  const known = useBase(event, fair);
  const [typed, setTyped] = useState<{ event: EventId; base: Base | null } | null>(null);
  const base = known === null && typed?.event === event ? typed.base : known;
  return { base, bReady: fair === "real" || (base !== undefined && base !== null), onBase: (next) => setTyped({ event, base: next }) };
}

export interface Options {
  event: EventId;
  fair: Fair;
  n: number;
}

function FairPicker({ options, onChange, own }: { options: Options; onChange: (o: Options) => void; own: ReturnType<typeof useOwnBase> }) {
  return (
    <div>
      <p className={S_LABEL}>Measured against your own</p>
      <div className="flex">
        <Segmented sLabel="Measured against" aOptions={A_FAIR.map((f) => [f, M_FAIR_NAME[f]] as const)} value={options.fair} onPick={(fair) => onChange({ ...options, fair })} sClassName="bg-surface-2 text-sm [&_button]:h-11 [&_button]:leading-tight [&_button]:text-[14px]" />
      </div>
      <p className="mx-0.5 mt-2 text-sm text-muted">
        {options.fair === "real"
          ? "The plain time counts, whoever is faster wins."
          : `What counts is how far you are above or below your own number, so everyone has a similar chance.${options.fair === "official" ? " An old official average can be easy or hard to match, so the mean of last month is fairer." : ""}`}
      </p>
      {options.fair !== "real" && (
        <div className="mt-2">
          <BaseField key={options.event} event={options.event} base={own.base} onBase={own.onBase} />
        </div>
      )}
    </div>
  );
}

/** What a new Battle royale is played with (its lobby). */
export function RoyaleOptions({ options, onChange, own }: { options: Options; onChange: (o: Options) => void; own: ReturnType<typeof useOwnBase> }) {
  const { n } = options;
  return (
    <div className="flex flex-col gap-3.5">
      <EventSelect event={options.event} onChange={(event) => onChange({ ...options, event })} />
      <div>
        <p className={S_LABEL}>Hearts</p>
        <div className="flex">
          <Segmented sLabel="Hearts" aOptions={A_HEARTS.map((h) => [String(h), h === 1 ? "1, out at once" : String(h)] as const)} value={String(n)} onPick={(s) => onChange({ ...options, n: Number(s) })} sClassName="bg-surface-2 [&_button]:h-11" />
        </div>
        <p className="mx-0.5 mt-2 text-sm text-muted">With 5 people that is {n === 1 ? "4 rounds" : `${4 * n} to ${5 * n - 1} rounds`}.</p>
      </div>
      <FairPicker options={options} onChange={onChange} own={own} />
    </div>
  );
}

interface RaceProps {
  aOthers: readonly { pid: string; name: string }[];
  /** Already picked: a challenge. */
  sChallenge: string | null;
  event: EventId;
  onAsk: (options: { event: EventId; fair: Fair; n: (typeof A_RACE_POINTS)[number]; base: Base | null; sSession: string; asked: string[] }) => void;
}

/** The sheet where a race is set up. */
export function RaceSetup({ aOthers, sChallenge, event, onAsk }: RaceProps) {
  const [options, setOptions] = useState<Options>({ event, fair: "month", n: 3 });
  /** Empty = everyone. */
  const [aWho, setWho] = useState<string[]>(sChallenge ? [sChallenge] : []);
  const own = useOwnBase(options.event, options.fair);
  const { sSession, pick } = useSolveIn(options.event);
  const aAsked = aWho.length > 0 ? aOthers.filter((m) => aWho.includes(m.pid)) : aOthers;
  const chip = (bOn: boolean) => `min-h-11 max-w-full truncate rounded-xl px-3.5 text-[15px] font-semibold ${bOn ? "bg-fg text-bg" : "bg-surface-2"}`;
  return (
    <div className="flex flex-col gap-3.5" data-testid="play-race">
      <p className="text-[15px] text-muted">All solve the same scramble. The fastest gets the point.</p>
      <div>
        <p className={S_LABEL}>Who</p>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Who">
          <button type="button" aria-pressed={aWho.length === 0} className={chip(aWho.length === 0)} onClick={() => setWho([])}>
            Everyone online
          </button>
          {aOthers.map((m) => {
            const bOn = aWho.includes(m.pid);
            return (
              <button key={m.pid} type="button" aria-pressed={bOn} className={chip(bOn)} onClick={() => setWho(bOn ? aWho.filter((s) => s !== m.pid) : [...aWho, m.pid])}>
                {m.name}
              </button>
            );
          })}
        </div>
      </div>
      <EventSelect event={options.event} onChange={(next) => setOptions({ ...options, event: next })} />
      <div>
        <p className={S_LABEL}>Points to win</p>
        <div className="flex">
          <Segmented sLabel="Points to win" aOptions={A_RACE_POINTS.map((n) => [String(n), n === 0 ? "No limit" : String(n)] as const)} value={String(options.n)} onPick={(s) => setOptions({ ...options, n: Number(s) })} sClassName="bg-surface-2 [&_button]:h-11" />
        </div>
        {options.n === 0 && <p className="mx-0.5 mt-2 text-sm text-muted">Race as long as you like and stop whenever you want. Most points wins.</p>}
      </div>
      <label className="block">
        <span className={`block ${S_LABEL}`}>Solve in</span>
        <SolveIn event={options.event} sSession={sSession} onPick={pick} sClassName={`${S_FIELD} font-semibold`} />
      </label>
      <FairPicker options={options} onChange={setOptions} own={own} />
      <div className="sticky bottom-0 -mx-4 -mb-1 bg-surface px-4 pt-2 pb-1">
        <button
          type="button"
          className={S_BIG_BUTTON}
          disabled={!own.bReady || aAsked.length === 0}
          onClick={() => onAsk({ event: options.event, fair: options.fair, n: options.n as (typeof A_RACE_POINTS)[number], base: options.fair === "real" ? null : (own.base ?? null), sSession, asked: aAsked.map((m) => m.pid) })}
        >
          {aAsked.length === 0 ? "Nobody is online" : aWho.length === 0 ? "Ask them" : aAsked.length === 1 ? `Challenge ${aAsked[0]?.name}` : `Ask ${aAsked.length} people`}
        </button>
      </div>
    </div>
  );
}
