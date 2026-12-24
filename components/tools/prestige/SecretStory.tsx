"use client";
import { useEffect, useRef } from "react";
import { langIndex, type MpLang, type MpTexts } from "@/lib/prestige/i18n";
import { A_SECRET_STORIES, stageDef, type SecretStory } from "@/lib/prestige/story";
import { WALLIS_END, WALLIS_TEXTS } from "@/lib/prestige/wallis";
import { S_SPIRIT, starPoints } from "./artWallis";
import { Scene } from "./parts";

/*
 * The secret journeys around their stages (user request, approved prototype): the ticket (one try, the server
 * draws the story), the title and lost screens, the thirteen stars, and the popup "Spirit on our side!".
 */

/** Names, texts and pictures of a secret story outside its stages. */
export function secretLook(secret: SecretStory, t: MpTexts, lang: MpLang) {
  const nL = langIndex(lang);
  if (secret === "walliselle") {
    return {
      sName: lang === "en" ? "Wallisellen to Schoppernau" : "Walliselle bis Schoppernau",
      sStart: stageDef("secretStart").text[nL],
      sStartArt: "zug",
      sBack: "bg-[#17302a]",
      sOver: t.overSecretT,
      sOverText: t.overSecretP,
      sOverArt: "nebel",
      sEnd: t.finAlp,
      sEndText: t.finAlpSub,
    };
  }
  return {
    sName: WALLIS_TEXTS.name[nL],
    sStart: WALLIS_TEXTS.start[nL],
    sStartArt: "wallis-start",
    sBack: "bg-[#7a0f20]",
    sOver: WALLIS_TEXTS.over[nL],
    sOverText: WALLIS_TEXTS.overText[nL],
    sOverArt: "wallis-over",
    sEnd: WALLIS_END.title[nL],
    sEndText: WALLIS_END.text[nL],
  };
}

interface StripProps {
  aStars: readonly (boolean | null)[];
  /** The current stage (null: the journey is over). */
  nNow: number | null;
  lang: MpLang;
  /** Also "9 / 13 stars" in words. */
  bCount?: boolean;
}

/** The flag's thirteen stars: white = found, dark = missed, gold outline = this stage. */
export function StarStrip({ aStars, nNow, lang, bCount = false }: StripProps) {
  const sFound = `${aStars.filter(Boolean).length} / ${aStars.length} ${WALLIS_TEXTS.stars[langIndex(lang)]}`;
  return (
    <span className="block">
      <span className="flex justify-between" role="img" aria-label={sFound} data-testid="mp-stars">
        {aStars.map((bStar, i) => (
          <svg key={i} viewBox="0 0 24 24" className={`h-[21px] w-[21px] overflow-visible ${i === nNow ? "mp-wa-now" : ""}`}>
            <polygon points={starPoints(12, 12.5, 10.5)} fill={bStar ? "#fff" : bStar === false ? "#00000055" : "none"} stroke={bStar ? "#fff" : i === nNow ? "#ffd75e" : "#ffffff80"} strokeWidth="1.8" strokeLinejoin="round" />
          </svg>
        ))}
      </span>
      {bCount && (
        <b className="mt-1.5 block text-2xl" aria-hidden="true">
          {sFound}
        </b>
      )}
    </span>
  );
}

const S_DOOR = "relative block w-full overflow-hidden rounded-[18px] bg-[#1c0a10] text-left text-white";
const S_BADGE = "mt-1.5 inline-block rounded-full bg-[#ffd75e] px-2.5 py-0.5 text-[13px] font-extrabold text-[#2a1d14]";

interface DoorProps {
  t: MpTexts;
  lang: MpLang;
  bAdmin: boolean;
  onOpen: (secret?: SecretStory) => void;
}

/** The way into a secret journey: the ticket (nobody knows which story), or both stories for admins. */
export function SecretDoor({ t, lang, bAdmin, onOpen }: DoorProps) {
  if (!bAdmin) {
    return (
      <button type="button" className={`${S_DOOR} h-[112px]`} onClick={() => onOpen()} data-testid="mp-ticket">
        <Scene sArt="wallis-ticket" className="absolute inset-0" />
        <span className="relative block px-4 py-3">
          <b className="block max-w-[9ch] text-xl leading-tight font-extrabold">{t.ticketOpen}</b>
          <span className={S_BADGE}>{t.ticketOne}</span>
        </span>
      </button>
    );
  }
  return (
    <div className="grid grid-cols-2 gap-2" data-testid="mp-admin-stories">
      {A_SECRET_STORIES.map((secret) => (
        <button key={secret} type="button" className={`${S_DOOR} h-[130px]`} onClick={() => onOpen(secret)}>
          <Scene sArt={secret === "wallis" ? "wallis-iisch" : "zug"} className="absolute inset-0" />
          <span className="absolute inset-0 bg-linear-to-t from-[#1c0a10] from-40% to-[#1c0a1033]" />
          <span className="absolute inset-x-3 bottom-2.5">
            <b className="block text-[16px] leading-tight font-extrabold">{secretLook(secret, t, lang).sName}</b>
            <span className={S_BADGE}>{t.adminFree}</span>
          </span>
        </button>
      ))}
    </div>
  );
}

const S_WHITE_BUTTON = "min-h-[54px] w-full rounded-2xl bg-white px-4 py-2 text-[17px] font-extrabold text-[#a80d22]";

interface ScreenProps {
  t: MpTexts;
  lang: MpLang;
  kind: "start" | "over";
  secret: SecretStory;
  /** The stars at the end of a lost journey. */
  aStars: readonly (boolean | null)[] | null;
  bAdmin: boolean;
  onClose: () => void;
}

/** Full screen: which story the ticket held, or that the one try is lost. */
export function SecretScreen({ t, lang, kind, secret, aStars, bAdmin, onClose }: ScreenProps) {
  const elButton = useRef<HTMLButtonElement>(null);
  useEffect(() => elButton.current?.focus({ preventScroll: true }), []);
  const look = secretLook(secret, t, lang);
  const bStart = kind === "start";
  const sTitle = bStart ? look.sName : look.sOver;
  return (
    <div
      className={`mp-secret-screen fixed inset-0 z-[70] flex flex-col overflow-y-auto text-white ${!bStart && secret === "wallis" ? "bg-[#0a1e38]" : look.sBack}`}
      role="dialog"
      aria-modal="true"
      aria-label={sTitle}
      data-testid="mp-secret-screen"
      data-kind={kind}
    >
      <Scene sArt={bStart ? look.sStartArt : look.sOverArt} className="h-[42dvh] shrink-0" />
      <div className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-3 px-5 pt-4 pb-[max(20px,env(safe-area-inset-bottom))] text-center">
        {bStart && <p className="text-[15px] font-bold text-white/85">{t.yourStory}</p>}
        <h2 className="text-[clamp(30px,9vw,48px)] leading-[1.05] font-black text-balance">{sTitle}</h2>
        <p className="text-[17px] leading-snug text-pretty">{bStart ? look.sStart : look.sOverText}</p>
        {aStars && <StarStrip aStars={aStars} nNow={null} lang={lang} />}
        {!bStart && !bAdmin && <p className="rounded-[14px] bg-white/15 px-3.5 py-2.5 text-[15px]">{t.oneTry}</p>}
        <button ref={elButton} type="button" className={`${S_WHITE_BUTTON} mt-auto shrink-0`} onClick={onClose}>
          {bStart ? t.secretGo : t.cont}
        </button>
      </div>
    </div>
  );
}

/** Out of water for the first time: one of the two from the ice gives the group a second chance (once per journey). */
export function SpiritPopup({ lang, onAnswer }: { lang: MpLang; onAnswer: (bUp: boolean) => void }) {
  const elButton = useRef<HTMLButtonElement>(null);
  useEffect(() => elButton.current?.focus({ preventScroll: true }), []);
  const nL = langIndex(lang);
  return (
    <div className="mp-secret-screen fixed inset-0 z-[70] grid place-items-center overflow-y-auto bg-[#04122acc] p-4">
      <div
        className="mp-wa-pop grid w-full max-w-sm gap-2.5 rounded-[28px] border-2 border-[#bfe9fa] bg-linear-to-b from-[#123a5e] to-[#0a2440] px-5 pb-3.5 text-center text-white"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="mp-spirit-title"
        aria-describedby="mp-spirit-text"
        data-testid="mp-spirit"
      >
        <span className="-mt-5 -mb-6 block h-[clamp(150px,30dvh,236px)] [&>svg]:mx-auto [&>svg]:h-full" aria-hidden="true" dangerouslySetInnerHTML={{ __html: S_SPIRIT }} />
        <h2 id="mp-spirit-title" lang="en" className="text-[27px] leading-tight font-extrabold text-[#e4f7ff]">
          {WALLIS_TEXTS.spiritTitle[nL]}
        </h2>
        <div id="mp-spirit-text" className="grid gap-2.5 text-base leading-snug">
          <p>{WALLIS_TEXTS.spirit[nL]}</p>
          <p className="rounded-[14px] bg-white/15 px-3.5 py-2.5 text-[15px] font-bold">{WALLIS_TEXTS.spiritOnce[nL]}</p>
        </div>
        <button ref={elButton} type="button" className={S_WHITE_BUTTON} onClick={() => onAnswer(true)}>
          {WALLIS_TEXTS.up[nL]}
        </button>
        <button type="button" className="min-h-[44px] w-full font-bold" onClick={() => onAnswer(false)}>
          {WALLIS_TEXTS.giveUp[nL]}
        </button>
      </div>
    </div>
  );
}
