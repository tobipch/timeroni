"use client";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { MpIdentity } from "@/lib/prestige/client";
import { lastRoundOf, type RoomProblem } from "@/lib/rooms/client";
import type { MpLang, MpTexts } from "@/lib/prestige/i18n";
import type { MpRoomState } from "@/lib/prestige/protocol";
import { averageOf, formatMpTime, kindOf, roundedSeconds, roundInfo, rosterKey, segment, segmentStats, sumOf, type MpKind, type MpRound } from "@/lib/prestige/rules";
import { isUnlockLevel, storyState, type MpLevel } from "@/lib/prestige/story";
import { launchConfetti } from "@/lib/platform/confetti";
import { triggerHaptic } from "@/lib/platform/haptics";
import { generateScramble } from "@/lib/scramble/cubing";
import { ScrambleQueue } from "@/lib/scramble/scrambleQueue";
import { MpFinale, MpLegend, MpToast } from "./PrestigeFx";
import { RoomTimer } from "@/components/tools/RoomTimer";
import { playSound } from "./sound";
import { LangToggle, Rules } from "./parts";
import { StoryCard } from "./StoryCard";
import { usePrestigeRoom } from "./usePrestigeRoom";

interface Props {
  identity: MpIdentity;
  initial: MpRoomState;
  t: MpTexts;
  lang: MpLang;
  onLang: (lang: MpLang) => void;
  /** Device settings of the tool (sound, the unlocked secret journey). */
  onIdentity: (patch: Partial<Pick<MpIdentity, "bSound" | "bSecret">>) => void;
  /** The room is gone, the player left, or the device lost its place. */
  onExit: (problem: RoomProblem | null) => void;
}

type FxKind = "ws" | "rootPlanted" | "root" | "pb";
interface Fx {
  kind: FxKind;
  nRound: number;
  nSum: number | null;
  nBefore: number | null;
}

/** What is shown one after the other: x.50 / x.49 legends, then West Sahara / Root / PB, then the finale. */
type Moment = { type: "legend"; nKey: number; kind: "w0" | "m0"; nMs: number; sName: string | null } | { type: "fx"; nKey: number; fx: Fx } | { type: "finale"; nKey: number };
let nMomentKey = 0;

const S_CARD = "rounded-xl bg-surface p-3.5 shadow-sm";
const M_TAG: Record<MpKind, string> = { ws: "bg-holding text-white", w0: "mp-tag-w", w: "mp-tag-w", m0: "mp-tag-m", m: "mp-tag-m" };

function Tag({ kind, sText }: { kind: MpKind; sText: string }) {
  return <span className={`ml-1.5 inline-block rounded-full px-2 py-px align-[2px] text-xs font-extrabold whitespace-nowrap ${M_TAG[kind]}`}>{sText}</span>;
}

/** The root animation: lines growing down from the top (CSS draws them in). */
function Roots() {
  const aPaths = ["M180 0C180 80 120 120 90 200S40 320 20 400", "M180 0C185 90 240 130 270 210S330 330 350 400", "M180 0C178 120 175 220 180 400", "M150 130C110 150 60 160 0 170", "M215 150C260 160 310 150 360 175", "M178 230C150 280 140 330 120 400", "M182 260C210 300 230 350 250 400"];
  return (
    <svg className="mp-roots absolute inset-0 h-full w-full" viewBox="0 0 360 400" preserveAspectRatio="xMidYMin slice" aria-hidden="true">
      {aPaths.map((d, i) => (
        <path key={i} d={d} style={{ animationDelay: `${i * 0.12}s`, strokeWidth: 6 - i * 0.5 }} />
      ))}
    </svg>
  );
}

function FxOverlay({ fx, t }: { fx: Fx; t: MpTexts }) {
  const sTitle = fx.kind === "ws" ? "West Sahara" : fx.kind === "rootPlanted" ? `Root ${fx.nSum ?? ""}` : fx.kind === "root" ? "ROOT!" : t.newPb;
  const sText = fx.kind === "ws" ? t.wsMsg : fx.kind === "rootPlanted" ? t.rootPlant : fx.kind === "root" ? t.rootHit(fx.nSum ?? 0) : t.pbMsg(fx.nSum ?? 0, fx.nBefore ?? 0);
  return (
    <div className={`mp-fx mp-fx-${fx.kind}`} role="status" data-testid="mp-fx" data-kind={fx.kind}>
      {(fx.kind === "root" || fx.kind === "rootPlanted") && <Roots />}
      <div className="relative px-5 text-center text-white [text-shadow:0_2px_12px_#0008]">
        <b className="block text-[clamp(40px,12vw,72px)] leading-none font-black">{sTitle}</b>
        <span className="text-xl font-bold">{sText}</span>
      </div>
    </div>
  );
}

function ResultCard({ t, rounds, nIndex }: { t: MpTexts; rounds: MpRound[]; nIndex: number }) {
  const round = rounds[nIndex];
  const info = roundInfo(rounds, nIndex);
  if (!round || !info) return null;
  const sLabel = info.event === "ws" ? "West Sahara" : info.event === "rootPlanted" ? t.rootPlanted : info.event === "root" ? "ROOT!" : info.event === "pb" ? t.newPb : null;
  const nAvg = averageOf(round.entries);
  return (
    <section className={S_CARD} data-testid="mp-result">
      <h2 className="mb-2 text-[17px] font-bold">
        {t.round} {round.n}
        {sLabel && <Tag kind={info.event === "ws" ? "ws" : "m"} sText={sLabel} />}
      </h2>
      <ul className="flex flex-col gap-1">
        {round.entries.map((entry) => {
          const kind = kindOf(entry.ms);
          return (
            <li key={entry.pid} className="grid grid-cols-[1fr_auto_2.5rem] items-baseline gap-2">
              <span className="min-w-0 truncate">
                {entry.name}
                {kind && <Tag kind={kind} sText={t.kinds[kind]} />}
              </span>
              <span className="font-mono text-sm text-muted">{formatMpTime(entry.ms)}</span>
              <span className="text-right font-mono font-bold">{roundedSeconds(entry.ms) ?? "-"}</span>
            </li>
          );
        })}
      </ul>
      <div className="mt-3 grid grid-cols-4 gap-2 text-center">
        <Stat sLabel={t.sum} sValue={info.nSum === null ? "DNF" : String(info.nSum)} sTestId="mp-sum" />
        <Stat sLabel={t.average} sValue={nAvg === null ? "DNF" : nAvg.toFixed(2)} />
        <Stat sLabel="Root" sValue={info.after.nRoot === null ? "-" : String(info.after.nRoot)} bHighlight />
        <Stat sLabel="PB" sValue={info.after.nPb === null ? "-" : String(info.after.nPb)} bHighlight />
      </div>
    </section>
  );
}

function Stat({ sLabel, sValue, bHighlight = false, sTestId }: { sLabel: string; sValue: string; bHighlight?: boolean; sTestId?: string }) {
  return (
    <div className={`rounded-lg px-1 py-1.5 ${bHighlight ? "bg-surface-2" : ""}`}>
      <b className="block font-mono text-xl" data-testid={sTestId}>
        {sValue}
      </b>
      <span className="text-xs text-muted">{sLabel}</span>
    </div>
  );
}

/** A joined Manchester Prestige room. */
export function PrestigeRoom({ identity, initial, t, lang, onLang, onIdentity, onExit }: Props) {
  const room = usePrestigeRoom(identity, initial, onExit);
  const { state } = room;
  const [queue] = useState(() => new ScrambleQueue(generateScramble, "333"));
  const slot = useSyncExternalStore(queue.subscribe, queue.getSnapshot, queue.getSnapshot);
  useEffect(() => queue.setEvent("333"), [queue]);

  // Every round brings a new scramble for this device.
  const roundRef = useRef(state.nRound);
  useEffect(() => {
    if (state.nRound === roundRef.current) return;
    roundRef.current = state.nRound;
    queue.advance();
  }, [state.nRound, queue]);

  const aActive = state.members.filter((m) => m.bActive);
  const aRequired = aActive.filter((m) => m.nSince <= state.nRound);
  const me = state.members.find((m) => m.pid === identity.pid);
  const bMeActive = me?.bActive === true;
  const bRequired = aRequired.some((m) => m.pid === identity.pid);
  const setSubmitted = new Set(state.aSubmitted);
  const aWaitingFor = aRequired.filter((m) => !setSubmitted.has(m.pid) && m.pid !== identity.pid).map((m) => m.name);
  const sRoster = rosterKey(aRequired.map((m) => m.pid));
  const aSegment = segment(state.rounds, sRoster);
  const stats = segmentStats(aSegment);
  const story = storyState(state.rounds, state.story, aRequired.length);

  // A new round arrived: other players' legends, then West Sahara / Root / PB, then the finale once per
  // journey (not for rounds that were there on entry).
  const nLast = lastRoundOf(state);
  const [nFxRound, setFxRound] = useState(nLast);
  const [aMoments, setMoments] = useState<Moment[]>([]);
  const [nFinaleSeed, setFinaleSeed] = useState<number | null>(story?.bWon ? (state.story?.nSeed ?? null) : null);
  if (nLast > nFxRound) {
    setFxRound(nLast);
    const aNew: Moment[] = [];
    const round = state.rounds[state.rounds.length - 1];
    for (const entry of round?.entries ?? []) {
      const kind = kindOf(entry.ms);
      if (entry.pid !== identity.pid && (kind === "w0" || kind === "m0")) aNew.push({ type: "legend", nKey: ++nMomentKey, kind, nMs: entry.ms, sName: entry.name });
    }
    const info = roundInfo(state.rounds, state.rounds.length - 1);
    if (info?.event) aNew.push({ type: "fx", nKey: ++nMomentKey, fx: { kind: info.event, nRound: nLast, nSum: info.nSum, nBefore: info.before.nPb } });
    if (story?.bWon && state.story && nFinaleSeed !== state.story.nSeed) {
      setFinaleSeed(state.story.nSeed);
      aNew.push({ type: "finale", nKey: ++nMomentKey });
    }
    if (aNew.length) setMoments((a) => [...a, ...aNew]);
  }
  const moment = aMoments[0] ?? null;
  const next = () => setMoments((a) => a.slice(1));
  const sound = (name: Parameters<typeof playSound>[0]) => {
    if (identity.bSound) playSound(name);
  };
  const soundRef = useRef(sound);
  useEffect(() => {
    soundRef.current = sound;
  });
  useEffect(() => {
    if (!moment) return;
    if (moment.type === "legend") {
      soundRef.current(moment.kind);
      triggerHaptic("success");
      return;
    }
    if (moment.type === "finale") {
      soundRef.current("fin");
      triggerHaptic("success");
      return;
    }
    const { kind } = moment.fx;
    if (kind === "root" || kind === "pb") {
      launchConfetti(window.innerWidth / 2, window.innerHeight * 0.55);
      triggerHaptic("success");
    }
    const nTimeout = window.setTimeout(() => setMoments((a) => a.slice(1)), 3300);
    return () => window.clearTimeout(nTimeout);
  }, [moment]);
  // Winning hard or extreme unlocks the secret journey on this device.
  const bUnlock = moment?.type === "finale" && story !== null && isUnlockLevel(story.level) && !identity.bSecret;
  useEffect(() => {
    if (bUnlock) onIdentity({ bSecret: true });
  }, [bUnlock, onIdentity]);

  // The own result: a small popup for a Wiise / Marokanner, the legend for x.50 / x.49.
  const [toast, setToast] = useState<{ nKey: number; kind: "w" | "m"; nMs: number } | null>(null);
  useEffect(() => {
    if (!toast) return;
    const nTimeout = window.setTimeout(() => setToast(null), 2900);
    return () => window.clearTimeout(nTimeout);
  }, [toast]);
  const onOwnResult = (nMs: number) => {
    const kind = kindOf(nMs);
    if (kind === "w0" || kind === "m0") setMoments((a) => [{ type: "legend", nKey: ++nMomentKey, kind, nMs, sName: null }, ...a]);
    else if (kind === "w" || kind === "m") {
      sound(kind);
      setToast({ nKey: ++nMomentKey, kind, nMs });
    }
  };
  const startSecret = () => {
    next();
    void room.setStory(true, "secret");
  };
  const setLevel = (level: MpLevel) => void room.setStory(true, level);

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(state.code);
      triggerHaptic("confirm");
    } catch (cause: unknown) {
      // Clipboard blocked (permissions): the code is on screen anyway.
      console.warn("Copy failed:", cause);
    }
  };
  const leave = async () => {
    await room.leave();
    onExit(null);
  };

  const sProblem = room.problem === "offline" ? t.offline : room.problem === "rate" ? t.tooMany : room.problem ? t.failed : null;
  const nLastIndex = state.rounds.length - 1;

  return (
    <div className="flex flex-col gap-3" data-testid="mp-room">
      <div className="flex items-start justify-between gap-2">
        <button type="button" className="text-left" onClick={() => void copyCode()} aria-label={`${t.copyCode}: ${state.code}`}>
          <span className="block text-[13px] text-muted">{t.room}</span>
          <span className="font-mono text-[28px] leading-none font-black tracking-[0.12em]" data-testid="mp-code">
            {state.code}
          </span>
        </button>
        <div className="flex flex-col items-end gap-1.5">
          <LangToggle lang={lang} onLang={onLang} />
          <div className="flex gap-1.5">
            <button type="button" className="rounded-lg bg-surface-2 px-3 py-1.5 text-sm font-semibold" aria-pressed={identity.bSound} onClick={() => onIdentity({ bSound: !identity.bSound })}>
              {identity.bSound ? "\u{1F50A}" : "\u{1F507}"} {t.sound}
            </button>
            {bMeActive && (
              <button type="button" className="rounded-lg bg-surface-2 px-3 py-1.5 text-sm font-semibold" onClick={() => void room.setStory(!state.story?.bOn)} data-testid="mp-story-toggle">
                {state.story?.bOn ? t.storyOff : t.storyOn}
              </button>
            )}
            <button type="button" className="rounded-lg bg-surface-2 px-3 py-1.5 text-sm font-semibold" onClick={() => void leave()}>
              {t.leave}
            </button>
          </div>
        </div>
      </div>
      {sProblem && (
        <p className="rounded-lg bg-holding/15 px-3 py-2 text-sm" role="alert">
          {sProblem}
        </p>
      )}
      {!bMeActive && (
        <section className={S_CARD} data-testid="mp-removed">
          <p>{t.removed}</p>
          <button type="button" className="mt-2 rounded-lg bg-accent px-4 py-2 font-semibold text-white" onClick={() => void room.rejoin()}>
            {t.rejoin}
          </button>
        </section>
      )}
      {story && <StoryCard t={t} lang={lang} story={story} bSecretOpen={identity.bSecret} onLevel={setLevel} onRestart={() => void room.setStory(true)} />}
      {bMeActive && (
        <section className={S_CARD}>
          <p className="mb-2 text-[13px] text-muted" data-testid="mp-round">
            {t.roundScr(state.nRound)}
          </p>
          {bRequired ? (
            <RoomTimer
              t={t}
              formatTime={formatMpTime}
              hint={(nMs) => {
                const nRounded = roundedSeconds(nMs);
                const kind = kindOf(nMs);
                return `${nRounded === null ? "West Sahara" : t.rounded(nRounded)}${kind && kind !== "ws" ? ` \u00b7 ${t.kinds[kind]}` : ""}`;
              }}
              sTestPrefix="mp"
              sScramble={slot.status === "ready" ? slot.scramble : null}
              bCanStart={state.nMyMs === null}
              nMyMs={state.nMyMs}
              aWaitingFor={aWaitingFor}
              nRound={state.nRound}
              onSubmit={room.submit}
              onActive={room.setPaused}
              onOwnResult={onOwnResult}
            />
          ) : (
            <p>{t.nextRound}</p>
          )}
        </section>
      )}
      <section className={S_CARD}>
        <h2 className="mb-2 text-[17px] font-bold">{t.players(aActive.length)}</h2>
        <ul className="flex flex-col gap-1.5" data-testid="mp-players">
          {aActive.map((m) => {
            const bDone = setSubmitted.has(m.pid);
            const bNext = m.nSince > state.nRound;
            return (
              <li key={m.pid} className="grid grid-cols-[12px_1fr_auto_32px] items-center gap-2">
                <span className={`h-2.5 w-2.5 rounded-full ${bDone ? "bg-ready" : "bg-muted/40"}`} aria-hidden="true" />
                <span className="min-w-0 truncate">
                  {m.name}
                  {m.pid === identity.pid && <small className="text-muted"> ({t.you})</small>}
                  {bNext && <small className="text-muted"> {t.nextR}</small>}
                </span>
                <span className="text-[13px] text-muted">{bDone ? t.done : bNext ? "" : t.solving}</span>
                {m.pid === identity.pid || !bMeActive ? (
                  <span />
                ) : (
                  <button type="button" className="h-8 w-8 rounded-full bg-surface-2 text-muted" aria-label={t.remove(m.name)} onClick={() => void room.kick(m.pid)}>
                    {"\u00d7"}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
        <p className="mt-2 text-[13px] text-muted">{t.resetHint}</p>
      </section>
      {nLastIndex >= 0 && <ResultCard t={t} rounds={state.rounds} nIndex={nLastIndex} />}
      <section className={S_CARD} data-testid="mp-rootpb">
        <h2 className="mb-2 text-[17px] font-bold">{t.rootPb}</h2>
        <div className="grid grid-cols-4 gap-2 text-center">
          <Stat sLabel="Root" sValue={stats.nRoot === null ? "-" : String(stats.nRoot)} bHighlight sTestId="mp-root" />
          <Stat sLabel={t.pbSum} sValue={stats.nPb === null ? "-" : String(stats.nPb)} bHighlight sTestId="mp-pb" />
          <Stat sLabel={t.rounds} sValue={String(aSegment.length)} />
          <Stat sLabel={t.playersS} sValue={String(aRequired.length)} />
        </div>
        {aSegment.length === 0 && state.rounds.length > 0 && <p className="mt-2 text-[13px] text-muted">{t.newLineup}</p>}
      </section>
      {state.rounds.length > 0 && (
        <section className={S_CARD}>
          <h2 className="mb-2 text-[17px] font-bold">{t.history}</h2>
          <ul className="flex flex-col gap-1 text-sm" data-testid="mp-history">
            {state.rounds
              .slice(-12)
              .reverse()
              .map((r) => {
                const nSum = sumOf(r.entries);
                return (
                  <li key={r.n} className="grid grid-cols-[2rem_1fr_auto] gap-2">
                    <span className="font-mono text-muted">{r.n}</span>
                    <span className="min-w-0 truncate">{r.entries.map((e) => e.name).join(", ")}</span>
                    <b className="font-mono">{nSum ?? "West Sahara"}</b>
                  </li>
                );
              })}
          </ul>
        </section>
      )}
      <Rules t={t} />
      {moment?.type === "fx" && <FxOverlay key={moment.nKey} fx={moment.fx} t={t} />}
      {moment?.type === "legend" && <MpLegend key={moment.nKey} kind={moment.kind} nMs={moment.nMs} sName={moment.sName} t={t} onClose={next} />}
      {moment?.type === "finale" && story && <MpFinale key={moment.nKey} t={t} story={story} nRoot={stats.nRoot} nPb={stats.nPb} onSecret={startSecret} onClose={next} />}
      {toast && <MpToast key={toast.nKey} kind={toast.kind} nMs={toast.nMs} t={t} />}
    </div>
  );
}
