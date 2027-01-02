"use client";
import { useState } from "react";
import { ChevronRightIcon } from "@/components/Icons";
import { S_DANGER, S_PRIMARY, S_SHEET_CARD } from "@/components/tools/RoomParts";
import { langIndex, type MpLang, type MpTexts } from "@/lib/prestige/i18n";
import { A_MP_LEVELS, stageDef, type LogEntry, type MpLevel, type SecretStory, type StoryState } from "@/lib/prestige/story";
import { WALLIS_TEXTS } from "@/lib/prestige/wallis";
import { Scene } from "./parts";
import { SecretDoor, StarStrip, secretLook } from "./SecretStory";

interface Props {
  t: MpTexts;
  lang: MpLang;
  story: StoryState;
  /** Name of the room's event. */
  sEventName: string;
}

/** Win rates as shown (simulated in tests/unit/prestige.test.ts). */
const M_ODDS: Partial<Record<MpLevel, string>> = { easy: "88 %", medium: "62 %", hard: "28 %", extreme: "6 %" };
const S_AMBER = "bg-[#f2b25d] text-[#1b1408]";

function Compass() {
  return (
    <svg width="17" height="17" viewBox="0 0 16 16" aria-hidden="true" className="shrink-0">
      <circle cx="8" cy="8" r="7" fill="none" stroke="#e9b872" strokeWidth="1.5" />
      <path d="M8 2.5 10 8H6Z" fill="#e4572e" />
      <path d="M8 13.5 6 8h4Z" fill="#f5ead9" />
    </svg>
  );
}

const S_DROP = "shrink-0 rounded-[4px_4px_8px_8px]";

function Water({ story, sLabel }: { story: StoryState; sLabel: string }) {
  return (
    <span className="flex items-center gap-1" role="img" aria-label={sLabel}>
      {Array.from({ length: story.nCap }, (_, i) => (
        <i key={i} className={`h-[17px] w-[13px] ${S_DROP} ${i < story.nWater ? "bg-[#4fb6ee]" : "bg-white/25"}`} />
      ))}
      {story.nCompass > 0 && (
        <span className="ml-1.5 flex items-center gap-1 text-[13px] font-extrabold">
          <Compass />
          {story.nCompass}
        </span>
      )}
    </span>
  );
}

function Progress({ story, lang }: { story: StoryState; lang: MpLang }) {
  if (story.aStars) return <StarStrip aStars={story.aStars} nNow={story.nIndex} lang={lang} />;
  return (
    <span className="flex gap-[3px]" aria-hidden="true">
      {story.aStages.map((_, i) => (
        <i key={i} className={`h-[5px] flex-1 rounded-full ${i < story.nIndex ? "bg-[#f2b25d]" : i === story.nIndex ? "bg-white" : "bg-white/20"}`} />
      ))}
    </span>
  );
}

/** The first stage of the second secret journey's act 2 (another colour). */
const N_ACT_2 = 8;

/** What the current stage shows: its scene and texts, or the end of a caravan without water. */
function stageView({ t, lang, story, sEventName }: Props) {
  const nL = langIndex(lang);
  const def = stageDef(story.stage);
  const look = story.secret && secretLook(story.secret, t, lang);
  const nStages = (story.aStars ?? story.aStages).length;
  const [sBack, sFade] = !story.secret ? ["bg-[#1b2440]", "to-[#1b2440]"] : story.secret === "walliselle" ? ["bg-[#17302a]", "to-[#17302a]"] : story.nIndex < N_ACT_2 ? ["bg-[#7a0f20]", "to-[#7a0f20]"] : ["bg-[#10294a]", "to-[#10294a]"];
  const bEnd = story.bOver || story.bWon;
  return {
    bEnd,
    sArt: story.bOver ? (look?.sOverArt ?? "night") : def.sArt,
    sTitle: story.bOver ? (look?.sOver ?? t.overT) : def.title[nL],
    sText: story.bOver ? (look?.sOverText ?? t.overP) : def.text[nL],
    sChallenge: bEnd ? null : story.bWarmUp ? t.warmUp(sEventName) : def.challenge(story.params)[nL],
    sLabel: `${t.stage(Math.min(story.nIndex + 1, nStages), nStages)} \u00b7 ${t.levels[story.level]}`,
    sWater: `${t.water} ${story.nWater} / ${story.nCap}${story.nCompass ? `, ${t.compass} ${story.nCompass}` : ""}`,
    sAct: def.act ? def.act[nL] : def.nAct === undefined ? null : (t.acts[def.nAct - 1] ?? null),
    sBack,
    sFade,
  };
}

/** The story on the room's main screen: scene, stage, water, this round's challenge. A tap opens the sheet. */
export function StoryHero({ nPlayers, nStamp, onOpen, ...props }: Props & { nPlayers: number; /** The round whose star was missed, stamped over the card (null: none). */ nStamp: number | null; onOpen: () => void }) {
  const { t, lang, story } = props;
  const v = stageView(props);
  // The row of stars takes a little more room than the progress bar.
  const sHeight = story.aStars ? (nPlayers <= 4 ? "h-[clamp(48px,14dvh,122px)] [@media(max-height:700px)]:h-[70px]" : "h-[clamp(44px,11dvh,98px)] [@media(max-height:700px)]:h-[56px]") : nPlayers <= 4 ? "h-[clamp(64px,15dvh,128px)]" : nPlayers <= 8 ? "h-[clamp(64px,13.5dvh,116px)]" : "h-[clamp(60px,11.5dvh,98px)]";
  return (
    <button type="button" className={`relative block w-full shrink-0 overflow-hidden rounded-[26px] text-left text-white shadow-md ${v.sBack}`} onClick={onOpen} data-testid="mp-story">
      <span className={`relative block ${sHeight}`}>
        <Scene sArt={v.sArt} className="absolute inset-0" />
        <span className={`absolute inset-0 bg-linear-to-b from-transparent from-70% ${v.sFade}`} />
        <span className="absolute inset-x-3 top-2.5 flex items-center justify-between gap-2">
          <span className="rounded-full bg-[#10131fcc] px-2.5 py-1 text-[13px] font-extrabold">{v.sLabel}</span>
          <span className="rounded-full bg-[#10131fcc] px-2.5 py-1" data-testid="mp-water">
            <Water story={story} sLabel={v.sWater} />
          </span>
        </span>
      </span>
      <span className="block px-4 pt-0.5 pb-2">
        <b className="block text-[23px] leading-tight font-extrabold" data-testid="mp-stage-title">
          {v.sTitle}
        </b>
        <span className="mt-0.5 block text-sm leading-snug text-balance text-white/85 [@media(max-height:700px)]:hidden">{v.sText}</span>
      </span>
      <span className="block px-4 pb-2.5">
        <Progress story={story} lang={lang} />
      </span>
      <span className={`flex min-h-12 items-center px-4 py-1.5 text-[15px] leading-snug font-extrabold ${S_AMBER}`}>
        {v.sChallenge === null ? (
          <>
            <span className="flex-1">{t.newStory}</span>
            <ChevronRightIcon />
          </>
        ) : (
          <span className="block flex-1 text-balance" data-testid="mp-challenge">
            {v.sChallenge}
          </span>
        )}
      </span>
      {nStamp !== null && (
        <span key={nStamp} className="mp-wa-stamp" data-testid="mp-stamp">
          {WALLIS_TEXTS.stamp[langIndex(lang)]}
        </span>
      )}
    </button>
  );
}

/** Without a story: an invitation to start one. */
export function StoryBanner({ t, onStart }: { t: MpTexts; onStart: () => void }) {
  return (
    <button type="button" className="relative flex h-[84px] w-full shrink-0 items-center gap-3 overflow-hidden rounded-[26px] bg-[#1b2440] px-4 text-left text-white shadow-md" onClick={onStart} data-testid="mp-story-start">
      <Scene sArt="start" className="absolute inset-0" />
      <span className="absolute inset-0 bg-linear-to-r from-[#1b2440] from-60% to-[#1b244066]" />
      <span className="relative min-w-0 flex-1">
        <b className="block text-[19px] font-extrabold">{t.storyModeT}</b>
        <span className="block text-sm text-white/85">{t.storyModeP}</span>
      </span>
      <span className={`relative rounded-[14px] px-4 py-2.5 text-[15px] font-extrabold ${S_AMBER}`}>{t.start}</span>
    </button>
  );
}

/** How a stage ended, without the Root's bonus. */
export function stageOutcome(t: MpTexts, lang: MpLang, entry: LogEntry): string {
  const nRoot = entry.aExtra.reduce((n, x) => n + (x.type === "root" ? x.nDelta : 0), 0);
  const nOwn = entry.nDelta - nRoot;
  const aExtra = entry.aExtra.map((x) => (x.type === "compass" ? t.compassLog : x.type === "ws" ? `${t.wsLog} ${x.nDelta}` : x.type === "spirit" ? WALLIS_TEXTS.spiritTitle[langIndex(lang)] : `${t.rootLog} +${x.nDelta}`));
  const sOwn = nOwn > 0 ? t.made : nOwn < 0 ? t.failedStage : t.nothingLost;
  return [entry.bStar === undefined ? sOwn : WALLIS_TEXTS[entry.bStar ? "star" : "noStar"][langIndex(lang)], ...aExtra].join(" \u00b7 ");
}

export const signed = (n: number): string => `${n > 0 ? "+" : ""}${n}`;

/** The story sheet: the whole scene, the travel log, a new story or the end of this one. */
export function StorySheet({ bCanChange, onNew, onEnd, ...props }: Props & { bCanChange: boolean; onNew: () => void; onEnd: () => void }) {
  const { t, lang, story } = props;
  const nL = langIndex(lang);
  const v = stageView(props);
  return (
    <div className="flex flex-col gap-3" data-testid="mp-story-sheet">
      <div className={`overflow-hidden rounded-[22px] text-white ${v.sBack}`}>
        <Scene sArt={v.sArt} className="h-[180px]" />
        <div className="flex flex-col gap-2.5 px-4 pt-3 pb-4">
          <p className="text-[13px] font-extrabold text-[#f2d3a8]">
            {v.sLabel}
            {v.sAct && (
              <span className="block" data-testid="mp-act">
                {v.sAct}
              </span>
            )}
          </p>
          <div>
            <h3 className="text-2xl leading-tight font-extrabold">{v.sTitle}</h3>
            <p className="text-base text-balance text-white/85">{v.sText}</p>
          </div>
          {v.sChallenge !== null && <p className={`rounded-[14px] px-3.5 py-2.5 text-base leading-snug font-extrabold text-balance ${S_AMBER}`}>{v.sChallenge}</p>}
          <Water story={story} sLabel={v.sWater} />
          <Progress story={story} lang={lang} />
        </div>
      </div>
      {story.aLog.length > 0 && (
        <section className={S_SHEET_CARD}>
          <h3 className="mb-1 font-bold">{t.log}</h3>
          <ul data-testid="mp-log">
            {[...story.aLog].reverse().map((entry, i) => (
              <li key={story.aLog.length - i} className="flex items-baseline gap-2.5 py-1.5 text-[15px]">
                <span className="shrink-0">{stageDef(entry.stage).title[nL]}</span>
                <span className="flex-1 text-right text-muted">{stageOutcome(t, lang, entry)}</span>
                <b className="min-w-7 text-right font-mono">{signed(entry.nDelta)}</b>
              </li>
            ))}
          </ul>
        </section>
      )}
      {bCanChange && (
        <div className="grid grid-cols-2 gap-2.5">
          <button type="button" className={S_PRIMARY} onClick={onNew}>
            {t.newStory}
          </button>
          <button type="button" className={S_DANGER} onClick={onEnd} data-testid="mp-story-end">
            {t.storyOff}
          </button>
        </div>
      )}
    </div>
  );
}

/** Pick a level and start: a new story starts Root and PB over (user request). */
interface NewStoryProps {
  t: MpTexts;
  lang: MpLang;
  first: MpLevel;
  /** The room holds a ticket for a secret journey. */
  bTicket: boolean;
  bAdmin: boolean;
  onStart: (level: MpLevel, secret?: SecretStory) => void;
}
export function NewStorySheet({ t, lang, first, bTicket, bAdmin, onStart }: NewStoryProps) {
  // After a secret journey: the level that brings the next ticket.
  const [level, setLevel] = useState<MpLevel>(first === "secret" ? "hard" : first);
  return (
    <div className="flex flex-col gap-3" data-testid="mp-new-story">
      {bTicket || bAdmin ? <SecretDoor t={t} lang={lang} bAdmin={bAdmin} onOpen={(secret) => onStart("secret", secret)} /> : <Scene sArt="start" className="h-[130px] rounded-[20px]" />}
      <div className="grid grid-cols-4 gap-1.5" role="group" aria-label={t.difficulty}>
        {A_MP_LEVELS.map((l) => (
          <button
            key={l}
            type="button"
            aria-pressed={l === level}
            className={`h-[60px] rounded-2xl ${l === level ? "bg-fg text-bg" : "bg-surface-2"}`}
            onClick={() => setLevel(l)}
          >
            <b className="block text-[15px]">{t.levels[l]}</b>
            <span className="font-mono text-[13px]">~{M_ODDS[l]}</span>
          </button>
        ))}
      </div>
      <p className="text-center text-sm text-muted">{t.odds}</p>
      <div className="rounded-[18px] bg-[#fff1da] px-4 py-3 text-[15px] leading-snug text-[#573607]">
        <b className="block text-[17px]">{t.resetT}</b>
        {t.resetP}
      </div>
      <button type="button" className={S_PRIMARY} onClick={() => onStart(level)}>
        {t.startStory}
      </button>
    </div>
  );
}
