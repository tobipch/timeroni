"use client";
import { langIndex, type MpLang, type MpTexts } from "@/lib/prestige/i18n";
import { A_MP_LEVELS, stageDef, type LogEntry, type MpLevel, type StoryState } from "@/lib/prestige/story";
import { sceneSvg } from "./art";

interface Props {
  t: MpTexts;
  lang: MpLang;
  story: StoryState;
  /** The secret journey is unlocked on this device (its level button shows). */
  bSecretOpen: boolean;
  onLevel: (level: MpLevel) => void;
  onRestart: () => void;
}

function Compass() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" className="shrink-0">
      <circle cx="8" cy="8" r="7" fill="none" stroke="#e9b872" strokeWidth="1.5" />
      <path d="M8 2.5 10 8H6Z" fill="#e4572e" />
      <path d="M8 13.5 6 8h4Z" fill="#f5ead9" />
    </svg>
  );
}

function Scene({ sArt }: { sArt: string }) {
  // Own static SVG markup (art.ts), no user data in it.
  return <div className="mp-scene-art" dangerouslySetInnerHTML={{ __html: sceneSvg(sArt) }} />;
}

/** Story mode (prototype v3): the current stage with its scene, challenge, water, compasses and log. */
export function StoryCard({ t, lang, story, bSecretOpen, onLevel, onRestart }: Props) {
  const nL = langIndex(lang);
  const bPick = story.nIndex === 0 || story.bOver || story.bWon;
  const bSecret = story.level === "secret";
  const aLevels: MpLevel[] = bSecretOpen || bSecret ? [...A_MP_LEVELS, "secret"] : [...A_MP_LEVELS];
  const sSection = `mp-scene overflow-hidden rounded-2xl text-white${bSecret ? " mp-scene-secret" : ""}`;
  const levels = (
    <div className="mt-2.5 flex flex-wrap gap-1.5" role="group" aria-label={t.difficulty}>
      {aLevels.map((level) => (
        <button
          key={level}
          type="button"
          aria-pressed={level === story.level}
          className={`rounded-full px-3 py-1 text-[13px] font-bold ${level === "secret" ? "mp-level-secret" : ""} ${level === story.level ? "bg-[#e9b872] text-[#2a1a0e]" : "bg-white/15 text-white"}`}
          onClick={() => onLevel(level)}
        >
          {t.levels[level]}
        </button>
      ))}
    </div>
  );
  const log = story.aLog.length > 0 && (
    <details className="mt-2.5 text-[13px]">
      <summary className="cursor-pointer font-semibold">
        {t.log} ({story.aLog.length})
      </summary>
      <ul className="mt-1.5 flex flex-col gap-1 opacity-90">
        {[...story.aLog].reverse().map((entry, i) => (
          <li key={story.aLog.length - i}>{logLine(t, nL, entry)}</li>
        ))}
      </ul>
    </details>
  );

  if (story.bOver) {
    return (
      <section className={sSection} data-testid="mp-story">
        <Scene sArt={bSecret ? "nebel" : "night"} />
        <div className="mp-scene-text px-3.5 pt-3 pb-3.5">
          <h3 className="text-xl font-bold">{bSecret ? t.overSecretT : t.overT}</h3>
          <p className="mt-1">{bSecret ? t.overSecretP : t.overP}</p>
          {levels}
          <button type="button" className="mt-2.5 rounded-lg bg-[#e9b872] px-4 py-2 font-semibold text-[#2a1a0e]" onClick={onRestart}>
            {t.restart}
          </button>
          {log}
        </div>
      </section>
    );
  }
  const def = stageDef(story.stage);
  return (
    <section className={sSection} data-testid="mp-story">
      <Scene sArt={def.sArt} />
      <div className="mp-scene-text px-3.5 pt-3 pb-3.5">
        <p className="text-xs font-bold tracking-wide opacity-75">
          {t.stage(Math.min(story.nIndex + 1, story.aStages.length), story.aStages.length)}{" \u00b7 "}{t.levels[story.level]}
          {def.nAct !== undefined && (
            <span className="block" data-testid="mp-act">
              {t.acts[def.nAct - 1]}
            </span>
          )}
        </p>
        <h3 className="text-xl font-bold" data-testid="mp-stage-title">
          {def.title[nL]}
        </h3>
        <p className="mt-1">{def.text[nL]}</p>
        {story.bWon ? (
          <>
            {levels}
            <button type="button" className="mt-2.5 rounded-lg bg-[#e9b872] px-4 py-2 font-semibold text-[#2a1a0e]" onClick={onRestart}>
              {t.newTrip}
            </button>
          </>
        ) : (
          <>
            <p className="mt-2 rounded-lg bg-white/10 px-2.5 py-2 text-[15px] font-semibold" data-testid="mp-challenge">
              {def.challenge(story.params)[nL]}
            </p>
            {bPick && levels}
          </>
        )}
        <div className="mt-2 flex items-center gap-[3px] text-[13px]" aria-label={`${t.water} ${story.nWater} / ${story.nCap}${story.nCompass ? `, ${t.compass} ${story.nCompass}` : ""}`} data-testid="mp-water">
          {Array.from({ length: story.nCap }, (_, i) => (
            <i key={i} className={`h-4 w-3 shrink-0 rounded-[2px_2px_6px_6px] ${i < story.nWater ? "bg-[#4fb6e8]" : "bg-white/15"}`} />
          ))}
          <span className="ml-1.5">{t.water}</span>
          {story.nCompass > 0 && (
            <span className="ml-3 inline-flex items-center gap-0.5">
              {Array.from({ length: story.nCompass }, (_, i) => (
                <Compass key={i} />
              ))}
              <span className="ml-1">{t.compass}</span>
            </span>
          )}
        </div>
        <div className="mt-2 flex gap-1" aria-hidden="true">
          {story.aStages.map((_, i) => (
            <i key={i} className={`h-1 flex-1 rounded-sm ${i < story.nIndex ? "bg-[#e9b872]" : i === story.nIndex ? "bg-white" : "bg-white/15"}`} />
          ))}
        </div>
        {log}
      </div>
    </section>
  );
}

function logLine(t: MpTexts, nL: 0 | 1, entry: LogEntry): string {
  const sDelta = `${entry.nDelta >= 0 ? "+" : ""}${entry.nDelta}`;
  const aExtra = entry.aExtra.map((x) => (x.type === "compass" ? t.compassLog : x.type === "ws" ? `${t.wsLog} ${x.nDelta}` : `${t.rootLog} +${x.nDelta}`));
  return `${stageDef(entry.stage).title[nL]}: ${entry.nDelta >= 0 ? t.made : t.failedStage} (${sDelta})${aExtra.length ? ` \u00b7 ${aExtra.join(", ")}` : ""}`;
}
