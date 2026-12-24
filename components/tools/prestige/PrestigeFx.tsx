"use client";
import { Fragment, useEffect, useRef } from "react";
import type { MpLang, MpTexts } from "@/lib/prestige/i18n";
import { formatMpTime, roundedSeconds } from "@/lib/prestige/rules";
import type { SecretStory, StoryState } from "@/lib/prestige/story";
import { launchConfetti } from "@/lib/platform/confetti";
import { alpFinaleSvg, lantern, S_CARPET, S_LAMP, S_OWL, S_ZELLIGE, seaFinaleSvg } from "./fxArt";
import { sceneSvg } from "./art";
import { SecretDoor, secretLook, StarStrip } from "./SecretStory";

/*
 * The big moments of Manchester Prestige (user request, approved prototype v4): a small popup for an own
 * Wiise or Marokanner, a full-screen legend for x.50 / x.49 (own or another player's), and the finale at
 * the sea or in Schoppernau. Pictures are own static SVG markup (fxArt.ts), no user data in them.
 */

const bReducedMotion = (): boolean => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Letters that pop in one by one; words never break inside. */
function Letters({ sText, nDelay = 0.25 }: { sText: string; nDelay?: number }) {
  let nIndex = 0;
  return (
    <>
      {sText.split(" ").map((sWord, nWord) => (
        <Fragment key={nWord}>
          {nWord > 0 && " "}
          <span className="whitespace-nowrap">
            {[...sWord].map((sChar) => (
              <span key={nIndex} className="mp-letter" style={{ animationDelay: `${nDelay + nIndex++ * 0.045}s` }}>
                {sChar}
              </span>
            ))}
          </span>
        </Fragment>
      ))}
    </>
  );
}

function Svg({ sMarkup, className }: { sMarkup: string; className?: string }) {
  return <span className={className} aria-hidden="true" dangerouslySetInnerHTML={{ __html: sMarkup }} />;
}

/** Small popup for an own Wiise (x.51-x.59) or Marokanner (x.40-x.48), only on this device. */
export function MpToast({ kind, nMs, t }: { kind: "w" | "m"; nMs: number; t: MpTexts }) {
  return (
    <div className={`mp-toast mp-toast-${kind}`} role="status" data-testid="mp-toast" data-kind={kind}>
      <Svg sMarkup={kind === "w" ? S_OWL : S_LAMP} className="mp-toast-icon" />
      <span>{kind === "w" ? t.toastW : t.toastM}</span>
      <span className="font-mono opacity-80">
        {formatMpTime(nMs)} {"\u2192"} {roundedSeconds(nMs)}
      </span>
    </div>
  );
}

/** The wiisest Wiise (x.50) or the marokannest Marokanner (x.49): full screen, rounding flip, confetti. */
export function MpLegend({ kind, nMs, sName, t, onClose }: { kind: "w0" | "m0"; nMs: number; sName: string | null; t: MpTexts; onClose: () => void }) {
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });
  useEffect(() => {
    if (!bReducedMotion()) {
      const nW = window.innerWidth;
      launchConfetti(nW * 0.3, window.innerHeight * 0.6);
      launchConfetti(nW * 0.7, window.innerHeight * 0.6);
    }
    const nTimer = window.setTimeout(() => onCloseRef.current(), 5200);
    return () => window.clearTimeout(nTimer);
  }, []);
  const bW = kind === "w0";
  return (
    <div className={`mp-legend mp-legend-${kind}`} role="status" data-testid="mp-legend" data-kind={kind} onClick={onClose}>
      {bW ? (
        <div className="mp-rays" aria-hidden="true" />
      ) : (
        <>
          <Svg sMarkup={S_ZELLIGE} className="mp-zellige" />
          <Svg sMarkup={lantern(8, 40, "#c8102e", 0.1) + lantern(24, 90, "#1f6f63", 0.3) + lantern(68, 70, "#c8102e", 0.2) + lantern(84, 30, "#e0a526", 0.4)} className="mp-lanterns" />
          <Svg sMarkup={S_CARPET} className="mp-carpet" />
        </>
      )}
      <div className="mp-legend-msg">
        <Svg sMarkup={bW ? S_OWL : S_LAMP} className="mp-emblem" />
        <small>{sName ? t.someone(sName) : t.yours}</small>
        <b>
          <Letters sText={bW ? t.legendW : t.legendM} />
        </b>
        <div className="mp-flip font-mono">
          <span className="mp-flip-from">{formatMpTime(nMs)}</span>
          <span>{"\u2192"}</span>
          <span className="mp-flip-to">{roundedSeconds(nMs)}</span>
        </div>
        <p>{bW ? t.legendWsub : t.legendMsub}</p>
      </div>
      <div className="mp-tap-close">{t.tapClose}</div>
    </div>
  );
}

/** Rockets of coloured sparks on a canvas (skipped with reduced motion). */
function Fireworks({ aColors }: { aColors: readonly string[] }) {
  const elCanvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = elCanvas.current;
    const ctx = el?.getContext("2d");
    if (!el || !ctx || bReducedMotion()) return;
    const nW = (el.width = el.clientWidth || window.innerWidth);
    const nH = (el.height = el.clientHeight || 400);
    const aParts: { x: number; y: number; vx: number; vy: number; nLife: number; c: string }[] = [];
    let nFrame = 0;
    let nRaf = 0;
    const step = () => {
      if (nFrame % 22 === 0 && nFrame < 260) {
        const nX = nW * (0.15 + Math.random() * 0.7);
        const nY = nH * (0.12 + Math.random() * 0.35);
        const c = aColors[Math.floor(Math.random() * aColors.length)] ?? "#fff";
        for (let i = 0; i < 46; i++) {
          const nA = (i / 46) * Math.PI * 2;
          const nS = 2 + Math.random() * 2.6;
          aParts.push({ x: nX, y: nY, vx: Math.cos(nA) * nS, vy: Math.sin(nA) * nS, nLife: 60, c });
        }
      }
      ctx.clearRect(0, 0, nW, nH);
      for (const p of aParts) {
        if (p.nLife <= 0) continue;
        p.vy += 0.04;
        p.x += p.vx;
        p.y += p.vy;
        p.vx *= 0.985;
        p.nLife--;
        ctx.globalAlpha = p.nLife / 60;
        ctx.fillStyle = p.c;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 2.2, 0, 7);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      if (++nFrame < 340) nRaf = requestAnimationFrame(step);
    };
    nRaf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(nRaf);
  }, [aColors]);
  return <canvas ref={elCanvas} className="absolute inset-0 h-full w-full" aria-hidden="true" />;
}

const A_SEA_COLORS = ["#ffd75e", "#e4572e", "#4fb6e8", "#fff", "#4fc497"];
const A_ALP_COLORS = ["#ffd75e", "#9ff0cf", "#fff", "#e98a6a"];
const A_WALLIS_COLORS = ["#fff", "#d3122a", "#ffd75e", "#fff"];

interface FinaleProps {
  t: MpTexts;
  lang: MpLang;
  story: StoryState;
  nRoot: number | null;
  nPb: number | null;
  /** The room holds a ticket for a secret journey (won with hard or extreme). */
  bTicket: boolean;
  bAdmin: boolean;
  /** Open the ticket; admins pick the story. */
  onSecret: (secret?: SecretStory) => void;
  onClose: () => void;
}

/** The journey is won: the sea (or the end of a secret one), fireworks, stars, the numbers. */
export function MpFinale({ t, lang, story, nRoot, nPb, bTicket, bAdmin, onSecret, onClose }: FinaleProps) {
  const look = story.secret && secretLook(story.secret, t, lang);
  const bWallis = story.secret === "wallis";
  const nStars = story.nWater >= Math.ceil((story.nCap * 2) / 3) ? 3 : story.nWater >= Math.ceil(story.nCap / 3) ? 2 : 1;
  const sTitle = look?.sEnd ?? t.finSea;
  return (
    <div className={`mp-finale ${bWallis ? "mp-finale-wallis" : look ? "mp-finale-alp" : ""}`} role="dialog" aria-modal="true" aria-label={sTitle} data-testid="mp-finale">
      <div className="mp-fin-scene">
        <Svg sMarkup={bWallis ? sceneSvg("wallis-end") : look ? alpFinaleSvg() : seaFinaleSvg()} />
        <Fireworks aColors={bWallis ? A_WALLIS_COLORS : look ? A_ALP_COLORS : A_SEA_COLORS} />
      </div>
      <div className="mp-fin-text">
        <p className="text-xs font-bold tracking-wide uppercase opacity-75">{t.levels[story.level]}</p>
        <h2 className="mp-fin-title">
          <Letters sText={sTitle} />
        </h2>
        {story.aStars ? (
          <div className="mt-3">
            <StarStrip aStars={story.aStars} nNow={null} lang={lang} bCount />
          </div>
        ) : (
          <div className="mp-stars" aria-label={`${nStars} / 3`}>
            {[0, 1, 2].map((i) => (
              <span key={i} className={i < nStars ? "" : "mp-star-off"} style={{ animationDelay: `${1 + i * 0.25}s` }}>
                {"\u2605"}
              </span>
            ))}
          </div>
        )}
        <p className="mt-2.5 text-[17px]">{look?.sEndText ?? t.finSeaSub}</p>
        <div className="mt-4 grid grid-cols-4 gap-2 text-center">
          {(
            [
              [String((story.aStars ?? story.aStages).length), t.stagesT],
              [`${story.nWater}/${story.nCap}`, t.waterLeft],
              [nRoot === null ? "-" : String(nRoot), "Root"],
              [nPb === null ? "-" : String(nPb), "PB"],
            ] as const
          ).map(([sValue, sLabel]) => (
            <div key={sLabel} className="rounded-lg bg-white/10 px-1 py-1.5">
              <b className="block font-mono text-xl">{sValue}</b>
              <span className="text-xs text-white/70">{sLabel}</span>
            </div>
          ))}
        </div>
        {(bTicket || bAdmin) && (
          <div className="mp-secret-box" data-testid="mp-secret-box">
            <h3 className="text-[19px] font-bold">
              {"\u2726"} {t.secretT}
            </h3>
            <p className="mt-1 mb-3 text-[15px]">{bAdmin ? t.adminPick : t.secretP}</p>
            <SecretDoor t={t} lang={lang} bAdmin={bAdmin} onOpen={onSecret} />
          </div>
        )}
        <button type="button" className="mt-4 rounded-lg bg-white/15 px-5 py-2.5 font-semibold" onClick={onClose}>
          {t.cont}
        </button>
      </div>
    </div>
  );
}
