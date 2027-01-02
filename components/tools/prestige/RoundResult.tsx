"use client";
import { useEffect, useRef, useState } from "react";
import { S_PRIMARY } from "@/components/tools/RoomParts";
import { langIndex, type MpLang, type MpTexts } from "@/lib/prestige/i18n";
import { averageOf, eventOf, formatMpTime, kindOf, roundedSeconds, type MpKind, type MpRound, type RoundInfo } from "@/lib/prestige/rules";
import { stageDef, type LogEntry } from "@/lib/prestige/story";
import { WALLIS_TEXTS } from "@/lib/prestige/wallis";
import { getEvent, type EventId } from "@/lib/scramble/events";
import { Scene } from "./parts";
import { signed, stageOutcome } from "./StoryCard";

const M_TINT: Record<MpKind, string> = { ws: "bg-holding/20", w0: "mp-tag-w", w: "mp-tag-w", m0: "mp-tag-m", m: "mp-tag-m" };
/** Up to this many players a row has room for the time's name; bigger groups get two columns. */
const N_WIDE_MAX = 4;
const N_DIGITS_MAX = 4;

function Entries({ round, bShown, t }: { round: MpRound; bShown: boolean; t: MpTexts }) {
  const bWide = round.entries.length <= N_WIDE_MAX;
  return (
    <ul className={bWide ? "" : "grid grid-cols-2 gap-x-4"}>
      {round.entries.map((entry, i) => {
        const kind = kindOf(entry.ms);
        return (
          <li key={entry.pid} className={`flex min-w-0 items-center border-muted/20 ${bWide ? "min-h-14 gap-3 text-[17px]" : "h-[42px] gap-1.5 text-[15px] [@media(max-height:700px)]:h-9"} ${i >= (bWide ? 1 : 2) ? "border-t" : ""}`}>
            <span className="min-w-0 flex-1">
              <b className="block truncate leading-tight">{entry.name}</b>
              {kind && <span className={bWide ? `inline-block rounded-full px-2 text-[13px] font-extrabold ${M_TINT[kind]}` : "sr-only"}>{t.kinds[kind]}</span>}
            </span>
            <span className={`rounded-lg px-1.5 py-0.5 font-mono font-bold ${bWide ? "text-2xl" : "text-base"} ${kind ? M_TINT[kind] : ""}`}>{formatMpTime(entry.ms)}</span>
            <b className={`grid shrink-0 place-items-center rounded-[10px] bg-surface-2 font-mono ${bWide ? "h-[42px] min-w-[46px] text-[23px]" : "h-[30px] min-w-8 text-[17px]"} ${bShown ? "text-accent-text" : "text-muted"}`}>
              {bShown ? (roundedSeconds(entry.ms) ?? "\u2013") : "?"}
            </b>
          </li>
        );
      })}
    </ul>
  );
}

/** "Count it myself": a number pad (or the keyboard) for the sum; wrong answers may be tried again. */
function NumberPad({ t, nSum, onRight, onShow }: { t: MpTexts; nSum: number; onRight: () => void; onShow: () => void }) {
  const [sTyped, setTyped] = useState("");
  const [sWrong, setWrong] = useState<string | null>(null);
  const digit = (s: string) => {
    setWrong(null);
    setTyped((sOld) => (sOld + s).replace(/^0+/, "").slice(0, N_DIGITS_MAX));
  };
  const erase = () => setTyped((s) => s.slice(0, -1));
  const check = () => {
    if (sTyped === "") return;
    if (Number(sTyped) === nSum) return onRight();
    setWrong(sTyped);
    setTyped("");
  };
  const keyRef = useRef<(e: KeyboardEvent) => void>(() => undefined);
  useEffect(() => {
    keyRef.current = (e) => {
      if (/^[0-9]$/.test(e.key)) digit(e.key);
      else if (e.key === "Backspace") erase();
      // Enter on a focused button is that button's click.
      else if (e.key === "Enter" && !(e.target instanceof HTMLButtonElement)) check();
    };
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => keyRef.current(e);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const S_KEY = "h-[50px] rounded-[14px] font-bold [@media(max-height:700px)]:h-10";
  return (
    <div className="flex flex-col gap-2.5" data-testid="mp-count">
      <div className="flex items-center justify-between gap-3">
        <p className="text-[17px] font-extrabold" role="status">
          {sWrong === null ? t.countAsk : t.countWrong(sWrong)}
        </p>
        <output className={`grid h-14 min-w-[104px] [@media(max-height:700px)]:h-11 place-items-center rounded-2xl border-2 px-3 font-mono text-[34px] leading-none font-extrabold ${sWrong === null ? "border-accent" : "border-holding"}`} aria-label={t.sum}>
          {sTyped || "\u2013"}
        </output>
      </div>
      <div className="grid grid-cols-3 gap-2 [@media(max-height:700px)]:gap-1.5">
        {[..."123456789"].map((s) => (
          <button key={s} type="button" className={`${S_KEY} bg-surface-2 text-[23px]`} onClick={() => digit(s)}>
            {s}
          </button>
        ))}
        <button type="button" className={`${S_KEY} bg-surface-2 text-[23px]`} aria-label={t.digitsDelete} onClick={erase}>
          {"\u232b"}
        </button>
        <button type="button" className={`${S_KEY} bg-surface-2 text-[23px]`} onClick={() => digit("0")}>
          0
        </button>
        <button type="button" className={`${S_KEY} bg-accent text-white`} onClick={check}>
          {t.check}
        </button>
      </div>
      <button type="button" className="h-11 text-[15px] font-bold text-accent-text" onClick={onShow}>
        {t.showSum}
      </button>
    </div>
  );
}

const M_EVENT_STYLE = { ws: "bg-[#e9b872] text-[#3b2408]", rootPlanted: "bg-[#fbe3bd] text-[#573607]", root: "bg-[#2a5a2c] text-white", pb: "bg-[#dfe5fb] text-[#233a80]" } as const;

interface Props {
  t: MpTexts;
  lang: MpLang;
  round: MpRound;
  info: RoundInfo;
  /** The story stage this round decided, if it was one. */
  entry: LogEntry | null;
  /** The story only warmed up in a new event. */
  bWarmUp: boolean;
  nNext: number;
  /** The sum is still hidden ("Count it myself"). */
  bAsking: boolean;
  /** The player found the sum. */
  bRight: boolean;
  onRight: () => void;
  onShow: () => void;
  onNext: () => void;
}

/**
 * The finished round over the room: every time, its rounding, the sum, Root / PB and the story stage. Not a
 * <dialog>: the legends and the finale have to show above it (they are not in the top layer).
 */
export function RoundResult({ t, lang, round, info, entry, bWarmUp, nNext, bAsking, bRight, onRight, onShow, onNext }: Props) {
  const elSheet = useRef<HTMLElement>(null);
  useEffect(() => elSheet.current?.focus({ preventScroll: true }), []);
  const nAverage = averageOf(round.entries);
  const { event, nSum } = info;
  const aEvent = event === null ? null : { ws: ["West Sahara", t.wsMsg], rootPlanted: [t.rootPlanted, t.rootPlant], root: ["ROOT!", t.rootHit(nSum ?? 0)], pb: [`${t.newPb}!`, t.pbMsg(nSum ?? 0, info.before.nPb ?? 0)] }[event];
  return (
    <div className="fixed inset-0 z-[45] flex flex-col justify-end bg-black/60">
      <section
        ref={elSheet}
        role="dialog"
        aria-label={`${t.round} ${round.n}`}
        tabIndex={-1}
        className="rise-in mx-auto flex max-h-[94dvh] w-full max-w-xl flex-col gap-3 overflow-y-auto rounded-t-3xl bg-surface px-4 pt-4 pb-[max(20px,env(safe-area-inset-bottom))] [@media(max-height:700px)]:gap-2 [@media(max-height:700px)]:pt-3 [@media(max-height:700px)]:pb-2 outline-none"
        data-testid="mp-result"
      >
        <div>
          <h2 className="text-[22px] font-extrabold">
            {t.round} {round.n}
          </h2>
          <p className="text-[15px] text-muted">{bAsking ? t.countP : t.autoP}</p>
        </div>
        <Entries round={round} bShown={!bAsking} t={t} />
        {bAsking && nSum !== null ? (
          <NumberPad t={t} nSum={nSum} onRight={onRight} onShow={onShow} />
        ) : (
          <>
            <div className={`flex items-center gap-3 rounded-[20px] px-[18px] py-3 ${bRight ? "bg-ready/20" : "bg-surface-2"}`}>
              <span className="min-w-0 flex-1">
                <b className="block text-xl">{bRight ? t.countRight : t.sum}</b>
                <span className="text-sm">{bRight ? t.countRightP : `${t.average} ${nAverage === null ? "DNF" : nAverage.toFixed(2)}`}</span>
              </span>
              <b className="font-mono text-[52px] leading-none" data-testid="mp-sum">
                {nSum ?? "DNF"}
              </b>
            </div>
            {event !== null && aEvent && (
              <div className={`rounded-[18px] px-[18px] py-3 ${M_EVENT_STYLE[event]}`} data-testid="mp-event" data-kind={event}>
                <b className="mr-2.5 text-xl">{aEvent[0]}</b>
                <span className="text-[15px] font-semibold">{aEvent[1]}</span>
              </div>
            )}
            {bWarmUp && (
              <p className="shrink-0 rounded-[18px] bg-[#1b2440] px-[18px] py-3 font-semibold text-balance text-white" data-testid="mp-warmup-result">
                {t.warmUpDone(getEvent(eventOf(round) as EventId).name)}
              </p>
            )}
            {entry && (
              <div className="shrink-0 overflow-hidden rounded-[18px] bg-[#1b2440] text-white" data-testid="mp-stage-result">
                {entry.bStar === false && <b className="block bg-[#d3122a] px-3 py-1.5 text-center text-[17px] leading-tight font-black uppercase">{WALLIS_TEXTS.stamp[langIndex(lang)]}</b>}
                <div className="flex items-center gap-3 pr-3.5">
                <Scene sArt={stageDef(entry.stage).sArt} className="h-[72px] w-[88px] shrink-0" />
                <span className="min-w-0 flex-1 py-1.5">
                  <b className="block">{stageDef(entry.stage).title[langIndex(lang)]}</b>
                  <span className="block text-sm leading-snug text-white/85">{stageOutcome(t, lang, entry)}</span>
                </span>
                <span className="flex items-center gap-2" role="img" aria-label={`${t.water} ${signed(entry.nDelta)}`}>
                  <b className={`font-mono text-[26px] ${entry.nDelta > 0 ? "text-[#7fd0f5]" : entry.nDelta < 0 ? "text-[#ff9d8a]" : "text-white/70"}`}>{signed(entry.nDelta)}</b>
                  <i className="h-5 w-[15px] rounded-[4px_4px_9px_9px] bg-[#4fb6ee]" />
                </span>
                </div>
              </div>
            )}
            <button type="button" className={S_PRIMARY} onClick={onNext} data-testid="mp-next">
              {t.onTo(nNext)}
            </button>
          </>
        )}
      </section>
    </div>
  );
}
