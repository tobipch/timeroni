"use client";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { MpIdentity } from "@/lib/prestige/client";
import { lastRoundOf, type RoomProblem } from "@/lib/rooms/client";
import type { MpLang, MpTexts } from "@/lib/prestige/i18n";
import type { MpRoomState } from "@/lib/prestige/protocol";
import { formatMpTime, kindOf, N_MP_DNF, roundedSeconds, roundInfo, rosterKey, segment, segmentStats, stretchStart, sumOf } from "@/lib/prestige/rules";
import { storyStarts, storyState, type MpLevel, type SecretStory, type StoryState } from "@/lib/prestige/story";
import { getAccount, getServerAccount, subscribeAccount } from "@/lib/sync/client";
import { launchConfetti } from "@/lib/platform/confetti";
import { triggerHaptic } from "@/lib/platform/haptics";
import { generateScramble } from "@/lib/scramble/cubing";
import { ScrambleQueue } from "@/lib/scramble/scrambleQueue";
import { getEvent } from "@/lib/scramble/events";
import { Modal } from "@/components/Modal";
import { PuzzleIcon } from "@/components/PuzzleIcon";
import { EventSheet } from "@/components/tools/EventSheet";
import { CheckIcon, ChevronDownIcon, ChevronRightIcon, DotsHIcon } from "@/components/Icons";
import { PlayerList, RoomBar, RoomNotice, RoomSwitch, S_DANGER, S_PRIMARY, S_ROOM_CARD, S_ROOM_COLUMN, Segmented } from "@/components/tools/RoomParts";
import { MpFinale, MpLegend, MpToast } from "./PrestigeFx";
import { RoomTimer } from "@/components/tools/RoomTimer";
import { playSound } from "./sound";
import { HistorySheet } from "./HistorySheet";
import { RuleList } from "./parts";
import { RoundResult } from "./RoundResult";
import { SecretScreen, SpiritPopup } from "./SecretStory";
import { NewStorySheet, StoryBanner, StoryHero, StorySheet } from "./StoryCard";
import { usePrestigeRoom } from "./usePrestigeRoom";

interface Props {
  identity: MpIdentity;
  initial: MpRoomState;
  t: MpTexts;
  lang: MpLang;
  onLang: (lang: MpLang) => void;
  /** Device settings of the tool (sound, counting the sum). */
  onIdentity: (patch: Partial<Pick<MpIdentity, "bSound" | "bCount">>) => void;
  /** Back to the tools list; the place in the room stays. */
  onClose: () => void;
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

/** What is shown one after the other: x.50 / x.49 legends, then West Sahara / Root / PB, then the finale or the title / end of a secret journey. */
type Moment =
  | { type: "legend"; nKey: number; kind: "w0" | "m0"; nMs: number; sName: string | null }
  | { type: "fx"; nKey: number; fx: Fx }
  | { type: "finale"; nKey: number; story: StoryState }
  | { type: "secret"; nKey: number; kind: "start" | "over"; secret: SecretStory; aStars: StoryState["aStars"] };
let nMomentKey = 0;

type SheetId = "event" | "story" | "new" | "history" | "menu" | "rules" | "players";
const S_ROW = "flex min-h-[54px] w-full items-center gap-2 rounded-2xl bg-surface-2 px-4 text-left text-base font-semibold";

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

/** A joined Manchester Prestige room. */
export function PrestigeRoom({ identity, initial, t, lang, onLang, onIdentity, onClose, onExit }: Props) {
  const room = usePrestigeRoom(identity, initial, onExit);
  const { state } = room;
  const [queue] = useState(() => new ScrambleQueue(generateScramble, state.event));
  const slot = useSyncExternalStore(queue.subscribe, queue.getSnapshot, queue.getSnapshot);
  const { event } = state;
  const sEventName = getEvent(event).name;

  // Every round, and every switch of the event, brings a new scramble for this device.
  const roundRef = useRef(state.nRound);
  useEffect(() => {
    const bNewRound = state.nRound !== roundRef.current;
    roundRef.current = state.nRound;
    if (bNewRound && queue.getSnapshot().eventId === event) queue.advance();
    else queue.setEvent(event);
  }, [state.nRound, event, queue]);

  // Somebody else switched the event: a short notice (not on entry).
  const [notice, setNotice] = useState<{ nKey: number; sText: string } | null>(null);
  const [nNoticeSeen, setNoticeSeen] = useState(state.notice?.nRound ?? 0);
  if (state.notice && state.notice.nRound > nNoticeSeen) {
    setNoticeSeen(state.notice.nRound);
    if (state.notice.pid !== identity.pid) setNotice({ nKey: state.notice.nRound, sText: t.eventBy(state.notice.name, getEvent(state.notice.event as typeof event).name) });
  }
  useEffect(() => {
    if (!notice) return;
    const nTimeout = window.setTimeout(() => setNotice(null), 3000);
    return () => window.clearTimeout(nTimeout);
  }, [notice]);

  // Admins (WCA sign-in) can always open the secret journeys and choose one; the server checks it.
  const account = useSyncExternalStore(subscribeAccount, getAccount, getServerAccount);
  const bAdmin = account.status === "ready" && account.user?.bAdmin === true;

  const aActive = state.members.filter((m) => m.bActive);
  const aRequired = aActive.filter((m) => m.nSince <= state.nRound);
  const me = state.members.find((m) => m.pid === identity.pid);
  const bMeActive = me?.bActive === true;
  const bRequired = aRequired.some((m) => m.pid === identity.pid);
  const setSubmitted = new Set(state.aSubmitted);
  const aWaitingFor = aRequired.filter((m) => !setSubmitted.has(m.pid) && m.pid !== identity.pid).map((m) => m.name);
  const sRoster = rosterKey(aRequired.map((m) => m.pid));
  const aStarts = storyStarts(state.story);

  // The finished round lies over the room until "On to round N"; with "Count it myself" its sum, and
  // everything that follows from it (Root, PB, story, history, popups), waits for the player's own sum.
  const nLast = lastRoundOf(state);
  const [result, setResult] = useState<{ nRound: number; bAsking: boolean; bRight: boolean } | null>(null);
  const bAsking = result?.bAsking === true;
  const aKnown = bAsking ? state.rounds.slice(0, -1) : state.rounds;
  const aSegment = segment(aKnown, sRoster, stretchStart(aStarts, state.nRound), event);
  const stats = segmentStats(aSegment);
  const story = storyState(aKnown, state.story, aRequired.length, event);

  // A new round arrived: other players' legends, then West Sahara / Root / PB, then the finale once per
  // journey (not for rounds that were there on entry).
  const [nFxRound, setFxRound] = useState(nLast);
  const [aMoments, setMoments] = useState<Moment[]>([]);
  const [nFinaleSeed, setFinaleSeed] = useState<number | null>(story?.bWon ? (state.story?.nSeed ?? null) : null);
  // The round whose own legend was shown at the stop (while counting it waits for the sum).
  const [nLegendRound, setLegendRound] = useState(0);
  if (nLast > nFxRound) {
    setFxRound(nLast);
    const aNew: Moment[] = [];
    const round = state.rounds[state.rounds.length - 1];
    // West Sahara has no sum to count.
    const bCountNow = identity.bCount && round !== undefined && sumOf(round.entries) !== null;
    setResult({ nRound: nLast, bAsking: bCountNow, bRight: false });
    // The own legend first (it is still to come after counting), then the others'.
    const aOwnFirst = [...(round?.entries ?? [])].sort((x, y) => Number(y.pid === identity.pid) - Number(x.pid === identity.pid));
    for (const entry of aOwnFirst) {
      const kind = kindOf(entry.ms);
      if ((entry.pid !== identity.pid || nLegendRound !== nLast) && (kind === "w0" || kind === "m0")) aNew.push({ type: "legend", nKey: ++nMomentKey, kind, nMs: entry.ms, sName: entry.pid === identity.pid ? null : entry.name });
    }
    const info = roundInfo(state.rounds, state.rounds.length - 1, aStarts);
    if (info?.event) aNew.push({ type: "fx", nKey: ++nMomentKey, fx: { kind: info.event, nRound: nLast, nSum: info.nSum, nBefore: info.before.nPb } });
    // The full story, not the one held back while counting.
    const now = storyState(state.rounds, state.story, aRequired.length, event);
    if (state.story && now?.bWon && nFinaleSeed !== state.story.nSeed) {
      setFinaleSeed(state.story.nSeed);
      aNew.push({ type: "finale", nKey: ++nMomentKey, story: now });
    }
    if (aNew.length) setMoments((a) => [...a, ...aNew]);
  }
  // A new story starts for the whole room; for a secret one every device shows which it is (not on entry).
  const nSeed = state.story?.bOn ? state.story.nSeed : null;
  const [nStartSeed, setStartSeed] = useState(nSeed);
  if (nSeed !== nStartSeed) {
    setStartSeed(nSeed);
    const aTitle: Moment[] = story?.secret ? [{ type: "secret", nKey: ++nMomentKey, kind: "start", secret: story.secret, aStars: null }] : [];
    // The last story's finale and its ticket are over then.
    if (nSeed !== null) setMoments((a) => [...a.filter((m) => m.type !== "finale"), ...aTitle]);
  }
  // Lost: the one try is over (once per journey, not on entry).
  const [nOverSeed, setOverSeed] = useState(story?.bOver ? nSeed : null);
  if (story?.bOver && story.secret && nOverSeed !== nSeed) {
    setOverSeed(nSeed);
    const lost: Moment = { type: "secret", nKey: ++nMomentKey, kind: "over", secret: story.secret, aStars: story.aStars };
    setMoments((a) => [...a, lost]);
  }
  const moment = bAsking ? null : (aMoments[0] ?? null);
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
    if (moment.type === "secret") return;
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
  // Out of water in the second secret journey: the spirit asks everyone, the first answer counts.
  const bSpirit = bMeActive && moment === null && !bAsking && story?.bAsk === true;
  useEffect(() => {
    if (!bSpirit) return;
    soundRef.current("spirit");
    triggerHaptic("success");
  }, [bSpirit]);
  // The round whose star was missed: stamped over the story once its result is closed.
  const [nStamp, setStamp] = useState<number | null>(null);

  // The own result: a small popup for a Wiise / Marokanner, the legend for x.50 / x.49.
  const [toast, setToast] = useState<{ nKey: number; kind: "w" | "m"; nMs: number } | null>(null);
  useEffect(() => {
    if (!toast) return;
    const nTimeout = window.setTimeout(() => setToast(null), 2900);
    return () => window.clearTimeout(nTimeout);
  }, [toast]);
  const onOwnResult = (nMs: number) => {
    const kind = kindOf(nMs);
    // While counting, the rounding is the player's: the popup and the legend would give it away.
    if (identity.bCount) return;
    if (kind === "w0" || kind === "m0") {
      setLegendRound(state.nRound);
      setMoments((a) => [{ type: "legend", nKey: ++nMomentKey, kind, nMs, sName: null }, ...a]);
    } else if (kind === "w" || kind === "m") {
      sound(kind);
      setToast({ nKey: ++nMomentKey, kind, nMs });
    }
  };
  const startStory = (level: MpLevel, secret?: SecretStory) => {
    setSheet(null);
    void room.setStory(true, level, secret);
  };

  // One bottom sheet; the last one stays rendered while it slides out.
  const [sheet, setOpenSheet] = useState<SheetId | null>(null);
  const [shown, setShown] = useState<SheetId>("menu");
  const setSheet = (next: SheetId | null) => {
    setOpenSheet(next);
    if (next) setShown(next);
  };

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
  const lastRound = state.rounds[nLastIndex];
  const lastInfo = roundInfo(state.rounds, nLastIndex, aStarts);
  // The stage the last round decided: the newest log entry of the full story, if that round belongs to it.
  const fullStory = bAsking ? storyState(state.rounds, state.story, aRequired.length, event) : story;
  const bStoryRound = fullStory !== null && lastRound !== undefined && fullStory.nLastRound === lastRound.n;
  const lastEntry = bStoryRound ? (fullStory.aLog.at(-1) ?? null) : null;

  const bCovered = bSpirit || moment?.type === "secret";
  const nAll = aRequired.length;
  const sGrid = aActive.length <= 4 ? undefined : "grid-cols-4";
  const sTile = aActive.length <= 4 ? "h-10 text-[15px]" : aActive.length <= 8 ? "h-9 text-[15px]" : "h-8 text-sm [@media(max-height:700px)]:h-7";
  const M_TITLE: Record<SheetId, string> = { event: t.event, story: t.storyT, new: t.newStory, history: t.history, menu: `${t.room} ${state.code}`, rules: t.rulesT, players: t.playersT };

  return (
    <div className={S_ROOM_COLUMN} data-testid="mp-room">
      {/* The result lies over all of this: nothing under it takes focus or taps. */}
      <div className="flex flex-1 flex-col gap-2.5" inert={result !== null || bCovered}>
        <RoomBar sCode={state.code} sRoom={t.room} sCodeLabel={t.copyCode} sCloseLabel={t.close} sMenuLabel={t.menu} sTestId="mp-code" onCode={() => void copyCode()} onClose={onClose} onMenu={() => setSheet("menu")}>
          <button type="button" className="h-11 rounded-[14px] bg-surface px-3.5 text-[15px] font-bold text-accent-text shadow-sm" onClick={() => setSheet("history")}>
            {t.history}
          </button>
        </RoomBar>
        {sProblem && (
          <p className="rounded-xl bg-holding/15 px-3 py-2 text-sm" role="alert">
            {sProblem}
          </p>
        )}
        {!bMeActive && (
          <section className={S_ROOM_CARD} data-testid="mp-removed">
            <p className="mb-3">{t.removed}</p>
            <button type="button" className={S_PRIMARY} onClick={() => void room.rejoin()}>
              {t.rejoin}
            </button>
          </section>
        )}
        {story ? (
          <StoryHero t={t} lang={lang} story={story} sEventName={sEventName} nPlayers={aActive.length} nStamp={result === null ? nStamp : null} onOpen={() => setSheet(bMeActive && (story.bOver || story.bWon) ? "new" : "story")} />
        ) : (
          bMeActive && <StoryBanner t={t} onStart={() => setSheet("new")} />
        )}
        <section className="flex shrink-0 flex-col gap-2" aria-label={t.players(aActive.length)}>
          <div className="flex items-baseline gap-3.5 text-sm leading-none whitespace-nowrap">
            <span className="font-bold text-muted">
              Root{" "}
              <b className="font-mono text-[26px] font-extrabold text-mp-root" data-testid="mp-root">
                {stats.nRoot ?? "\u2013"}
              </b>
            </span>
            <span className="font-bold text-muted">
              PB{" "}
              <b className="font-mono text-[26px] font-extrabold text-accent-text" data-testid="mp-pb">
                {stats.nPb ?? "\u2013"}
              </b>
            </span>
            <span className="min-w-0 flex-1 truncate text-right text-muted" data-testid="mp-round">
              <b className="text-fg">
                {t.round} {state.nRound}
              </b>{" "}
              &middot; {t.inRound(aRequired.filter((m) => setSubmitted.has(m.pid)).length, nAll)}
            </span>
          </div>
          <ul className={`grid gap-1.5 p-0.5 ${sGrid ?? ""} max-h-[120px] overflow-y-auto`} style={sGrid ? undefined : { gridTemplateColumns: `repeat(${aActive.length}, minmax(0, 1fr))` }} data-testid="mp-players">
            {aActive.map((m) => {
              const bDone = setSubmitted.has(m.pid);
              const bNext = m.nSince > state.nRound;
              return (
                <li key={m.pid} className={`flex min-w-0 items-center gap-1 rounded-xl pr-2 pl-2.5 font-bold ${sTile} ${bDone ? "bg-ready/20" : "bg-surface shadow-sm"} ${bNext ? "opacity-60" : ""} ${m.pid === identity.pid ? "outline-2 outline-accent" : ""}`}>
                  <span className="min-w-0 flex-1 truncate">{m.name}</span>
                  <span className="sr-only">{bDone ? t.done : bNext ? t.nextR : t.solving}</span>
                  {bDone ? <CheckIcon className="h-4 w-4 shrink-0" /> : <DotsHIcon className="h-4 w-4 shrink-0 text-mp-root" />}
                </li>
              );
            })}
          </ul>
        </section>
        {bMeActive && (
          <section className="flex min-h-[290px] flex-1 flex-col rounded-[26px] bg-surface p-3.5 shadow-sm">
            {/* The timer covers it while an attempt runs. */}
            <button
              type="button"
              className="-mt-1.5 mb-1 flex h-10 max-w-full items-center gap-2 self-center rounded-xl px-3 text-[15px] font-extrabold"
              aria-label={`${t.event}: ${sEventName}`}
              aria-haspopup="dialog"
              onClick={() => setSheet("event")}
              data-testid="mp-event-pick"
            >
              <PuzzleIcon event={event} nSize={20} />
              <span className="truncate">{sEventName}</span>
              <ChevronDownIcon />
            </button>
            {bRequired ? (
              <RoomTimer
                t={t}
                formatTime={formatMpTime}
                hint={(nMs) => {
                  const nRounded = roundedSeconds(nMs);
                  const kind = kindOf(nMs);
                  if (nMs === N_MP_DNF || nRounded === null) return "West Sahara";
                  return [identity.bCount ? null : t.rounded(nRounded), kind ? t.kinds[kind] : null].filter(Boolean).join(" \u00b7 ");
                }}
                sTestPrefix="mp"
                sScramble={slot.status === "ready" && slot.eventId === event ? slot.scramble : null}
                bCanStart={state.nMyMs === null}
                bBlocked={result !== null || sheet !== null || bCovered}
                nMyMs={state.nMyMs}
                aWaitingFor={aWaitingFor}
                nRound={state.nRound}
                onSubmit={room.submit}
                onActive={room.setPaused}
                onOwnResult={onOwnResult}
                footer={<RoomSwitch sLabel={t.countT} bOn={identity.bCount} onChange={(bCount) => onIdentity({ bCount })} />}
              />
            ) : (
              <p className="m-auto">{t.nextRound}</p>
            )}
          </section>
        )}
      </div>

      {result && lastRound && lastInfo && (
        <RoundResult
          key={`round-${lastRound.n}`}
          t={t}
          lang={lang}
          round={lastRound}
          info={lastInfo}
          entry={lastEntry}
          bWarmUp={fullStory !== null && fullStory.nWarmUpRound === lastRound.n}
          nNext={state.nRound}
          bAsking={bAsking}
          bRight={result.bRight}
          onRight={() => {
            setResult({ ...result, bAsking: false, bRight: true });
            triggerHaptic("success");
          }}
          onShow={() => setResult({ ...result, bAsking: false })}
          onNext={() => {
            setResult(null);
            setStamp(lastEntry?.bStar === false && !story?.bOver ? lastRound.n : null);
          }}
        />
      )}

      <Modal sTitle={M_TITLE[shown]} bOpen={sheet !== null} onClose={() => setSheet(null)} bSheet sLang={lang === "de" ? "gsw" : "en"}>
        {/* Fresh on every opening: nothing picked yet. */}
        {shown === "event" && sheet === "event" && (
          <EventSheet
            sEvent={event}
            sLabel={t.event}
            sHint={t.eventHint}
            sPickedHint={story && !story.bOver && !story.bWon ? t.eventPickedStory : t.eventPicked}
            sPick={t.eventPick}
            switchTo={t.eventGo}
            sTestPrefix="mp"
            onSwitch={(next) => {
              setSheet(null);
              void room.setEvent(next);
            }}
          />
        )}
        {shown === "story" && story && (
          <StorySheet
            t={t}
            lang={lang}
            story={story}
            sEventName={sEventName}
            bCanChange={bMeActive}
            onNew={() => setSheet("new")}
            onEnd={() => {
              setSheet(null);
              void room.setStory(false);
            }}
          />
        )}
        {/* Fresh on every opening: the level of the last story is picked. */}
        {shown === "new" && sheet === "new" && <NewStorySheet t={t} lang={lang} first={state.story?.level ?? "easy"} bTicket={state.story?.bTicket === true} bAdmin={bAdmin} onStart={startStory} />}
        {shown === "history" && <HistorySheet t={t} rounds={aKnown} aStarts={aStarts} stats={stats} nRounds={aSegment.length} />}
        {shown === "rules" && <RuleList t={t} />}
        {shown === "players" && (
          <div className="flex flex-col gap-3">
            <PlayerList aPlayers={aActive.filter((m) => m.pid !== identity.pid)} sRemove={t.removeB} removeLabel={t.remove} onRemove={(sPid) => void room.kick(sPid)} />
            <p className="text-sm text-muted">{t.resetHint}</p>
          </div>
        )}
        {shown === "menu" && (
          <div className="flex flex-col gap-3">
            <Segmented
              sLabel="Language"
              aOptions={[
                ["de", "Schwiizerd\u00fctsch"],
                ["en", "English"],
              ]}
              value={lang}
              onPick={onLang}
              sClassName="bg-surface-2"
            />
            <RoomSwitch bRow sLabel={t.sound} bOn={identity.bSound} onChange={(bSound) => onIdentity({ bSound })} />
            <button type="button" className={S_ROW} onClick={() => setSheet("rules")}>
              <span className="flex-1">{t.rulesT}</span>
              <ChevronRightIcon />
            </button>
            {bMeActive && aActive.length > 1 && (
              <button type="button" className={S_ROW} onClick={() => setSheet("players")}>
                <span className="flex-1">{t.playersT}</span>
                <span className="text-muted">{aActive.length}</span>
                <ChevronRightIcon />
              </button>
            )}
            <button type="button" className={S_DANGER} onClick={() => void leave()}>
              {t.leave}
            </button>
          </div>
        )}
      </Modal>
      {moment?.type === "fx" && <FxOverlay key={`moment-${moment.nKey}`} fx={moment.fx} t={t} />}
      {moment?.type === "legend" && <MpLegend key={`moment-${moment.nKey}`} kind={moment.kind} nMs={moment.nMs} sName={moment.sName} t={t} onClose={next} />}
      {moment?.type === "finale" && (
        <MpFinale
          key={`moment-${moment.nKey}`}
          t={t}
          lang={lang}
          story={moment.story}
          nRoot={stats.nRoot}
          nPb={stats.nPb}
          bTicket={bMeActive && state.story?.bTicket === true}
          bAdmin={bMeActive && bAdmin}
          onSecret={(secret) => startStory("secret", secret)}
          onClose={next}
        />
      )}
      {moment?.type === "secret" && <SecretScreen key={`moment-${moment.nKey}`} t={t} lang={lang} kind={moment.kind} secret={moment.secret} aStars={moment.aStars} bAdmin={bAdmin} onClose={next} />}
      {bSpirit && <SpiritPopup lang={lang} onAnswer={(bUp) => void room.answerSpirit(bUp)} />}
      {notice && <RoomNotice key={`notice-${notice.nKey}`} sText={notice.sText} sTestId="mp-notice" />}
      {toast && <MpToast key={`toast-${toast.nKey}`} kind={toast.kind} nMs={toast.nMs} t={t} />}
    </div>
  );
}
