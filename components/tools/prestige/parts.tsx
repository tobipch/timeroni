"use client";
import type { MpLang, MpTexts } from "@/lib/prestige/i18n";
import { sceneSvg } from "./art";

/** Own static SVG markup (art.ts), no user data in it. */
export function Scene({ sArt, className }: { sArt: string; className: string }) {
  return <span className={`mp-scene-art block overflow-hidden ${className}`} aria-hidden="true" dangerouslySetInnerHTML={{ __html: sceneSvg(sArt) }} />;
}

/** Swiss German / English for this tool only (user request). */
export function LangToggle({ lang, onLang }: { lang: MpLang; onLang: (lang: MpLang) => void }) {
  return (
    <div className="flex rounded-full bg-surface-2 p-0.5 text-[13px] font-semibold" role="group" aria-label="Language">
      {(
        [
          ["de", "Schwiizerd\u00fctsch"],
          ["en", "English"],
        ] as const
      ).map(([sLang, sName]) => (
        <button key={sLang} type="button" aria-pressed={lang === sLang} className={`rounded-full px-2.5 py-1 ${lang === sLang ? "bg-accent text-white" : "text-muted"}`} onClick={() => onLang(sLang)}>
          {sName}
        </button>
      ))}
    </div>
  );
}

export function RuleList({ t }: { t: MpTexts }) {
  return (
    <ul className="flex list-disc flex-col gap-2 pl-5 text-base leading-snug">
      {t.rules.map((sRule) => (
        <li key={sRule}>{sRule}</li>
      ))}
    </ul>
  );
}

export function Rules({ t }: { t: MpTexts }) {
  return (
    <details className="rounded-xl bg-surface p-3.5 shadow-sm">
      <summary className="mb-2 cursor-pointer font-semibold">{t.rulesT}</summary>
      <RuleList t={t} />
    </details>
  );
}
