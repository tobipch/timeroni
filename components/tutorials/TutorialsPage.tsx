"use client";
import { useSyncExternalStore, type ReactNode } from "react";
import { CheckIcon, ChevronRightIcon, SlidersIcon } from "@/components/Icons";
import { openGroup } from "@/components/settings/settingsGroup";
import { A_GESTURE_GROUPS, A_TOOL_TUTORIALS, A_TUTORIALS, visibleCards, type GestureGlyph } from "@/lib/tutorials/content";
import { A_SETUP } from "@/lib/tutorials/setup";
import { getServerTutorialProgress, getTutorialProgress, subscribeTutorialProgress } from "@/lib/tutorials/progress";
import { DpContext } from "./scenes";
import { AnyScene, M_TOOL_ICON } from "./toolScenes";
import { useTutorialView } from "./useTutorialView";

const S_LIST = "overflow-hidden rounded-[14px] bg-surface";

/** Small symbol for a gesture (own SVGs in the accent colour). */
function GestureIcon({ glyph }: { glyph: GestureGlyph }) {
  const line = { stroke: "currentColor", strokeWidth: 2.2, fill: "none", strokeLinecap: "round", strokeLinejoin: "round" } as const;
  const M_SHAPES: Record<GestureGlyph, ReactNode> = {
    tap: <circle cx="16" cy="16" r="5" fill="currentColor" />,
    hold: (
      <>
        <circle cx="16" cy="16" r="5" fill="currentColor" />
        <circle cx="16" cy="16" r="10" {...line} opacity=".55" />
      </>
    ),
    holdGo: (
      <>
        <circle cx="11" cy="16" r="5" fill="currentColor" />
        <circle cx="11" cy="16" r="9" {...line} opacity=".55" />
        <path d="M24 22V10M20 14l4-4 4 4" {...line} />
      </>
    ),
    left: <path d="M26 16H7M12 11l-5 5 5 5" {...line} />,
    right: <path d="M6 16h19M20 11l5 5-5 5" {...line} />,
    down: <path d="M16 6v19M11 20l5 5 5-5" {...line} />,
    up: <path d="M16 26V7M11 12l5-5 5 5" {...line} />,
    sideways: <path d="M5 16h22M10 11l-5 5 5 5M22 11l5 5-5 5" {...line} />,
    twoFingers: (
      <>
        <circle cx="10" cy="16" r="4.5" fill="currentColor" />
        <circle cx="22" cy="16" r="4.5" fill="currentColor" />
      </>
    ),
    drag: <path d="M16 5v22M11 10l5-5 5 5M11 22l5 5 5-5" {...line} />,
  };
  return (
    <svg viewBox="0 0 32 32" width="32" height="32" aria-hidden="true" className="text-accent-text">
      {M_SHAPES[glyph]}
    </svg>
  );
}

function Thumb({ children }: { children: ReactNode }) {
  return (
    <span className="relative block h-[105px] w-[70px] shrink-0 overflow-hidden rounded-xl border border-fg/15" aria-hidden="true">
      <span className="absolute top-0 left-0 block origin-top-left scale-25">{children}</span>
    </span>
  );
}

/** Settings > Tutorials: Setup, the story tutorials with their seen bar, the gestures overview, then one tutorial per tool. */
export function TutorialsPage() {
  const progress = useSyncExternalStore(subscribeTutorialProgress, getTutorialProgress, getServerTutorialProgress);
  const nSetupSeen = progress.setup ?? 0;
  const view = useTutorialView();
  return (
    <div className="flex flex-col gap-6" data-testid="tutorials">
      <div className={S_LIST}>
        <button type="button" className="flex w-full items-center gap-3.5 px-4 py-3 text-left" onClick={() => openGroup("tutorial-setup")} data-testid="tutorial-row-setup">
          <span className="flex w-[70px] shrink-0 justify-center">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-accent text-white">
              <SlidersIcon width="24" height="24" />
            </span>
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[19px] font-bold">Setup</span>
            <span className="block text-sm text-muted">{A_SETUP.length} questions, about 1 min</span>
          </span>
          {nSetupSeen > A_SETUP.length ? <CheckIcon className="shrink-0 text-ready" aria-label="Seen" /> : <ChevronRightIcon className="shrink-0 text-muted" />}
        </button>
      </div>
      <div className={`${S_LIST} divide-y divide-fg/10`}>
        {A_TUTORIALS.map((t) => {
          const aCards = visibleCards(t, view);
          const nCards = aCards.length;
          const nSeen = Math.min(nCards, progress[t.id] ?? 0);
          return (
            <button
              key={t.id}
              type="button"
              className="flex w-full items-center gap-3.5 px-4 py-3 text-left"
              onClick={() => openGroup(`tutorial-${t.id}`)}
              data-testid={`tutorial-row-${t.id}`}
            >
              <Thumb>
                <DpContext value={view.nDp}>
                  <AnyScene scene={aCards[0]?.scene ?? "start"} bStatic />
                </DpContext>
              </Thumb>
              <span className="min-w-0 flex-1">
                <span className="block text-[19px] font-bold">{t.sTitle}</span>
                <span className="block text-sm text-muted">
                  {nCards} cards, {t.sMinutes}
                  {nSeen > 0 && nSeen < nCards ? `, ${nSeen} seen` : ""}
                </span>
                <span className="mt-2 flex gap-[3px]" aria-hidden="true">
                  {aCards.map((_, i) => (
                    <span key={i} className={`h-[3px] flex-1 rounded-full ${i < nSeen ? "bg-accent-text" : "bg-muted/30"}`} />
                  ))}
                </span>
              </span>
              {nSeen >= nCards ? <CheckIcon className="shrink-0 text-ready" aria-label="Seen" /> : <ChevronRightIcon className="shrink-0 text-muted" />}
            </button>
          );
        })}
      </div>
      <div className={S_LIST}>
        <button type="button" className="flex min-h-[64px] w-full items-center gap-3.5 px-4 py-3 text-left" onClick={() => openGroup("gestures")} data-testid="gestures-row">
          <span className="flex w-[70px] shrink-0 justify-center">
            <GestureIcon glyph="twoFingers" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[19px] font-bold">Gestures</span>
            <span className="block text-sm text-muted">Every gesture on one page</span>
          </span>
          <ChevronRightIcon className="shrink-0 text-muted" />
        </button>
      </div>
      <section>
        <h2 className="mx-4 mb-1.5 text-[13px] font-semibold text-muted uppercase">Tools</h2>
        <div className={`${S_LIST} divide-y divide-fg/10`} data-testid="tool-tutorials">
          {A_TOOL_TUTORIALS.map((t) => {
            const Icon = M_TOOL_ICON[t.tool];
            const nCards = t.aCards.length;
            const nSeen = Math.min(nCards, progress[t.id] ?? 0);
            return (
              <button key={t.id} type="button" className="flex w-full items-center gap-3.5 px-4 py-2.5 text-left" onClick={() => openGroup(`tutorial-${t.id}`)} data-testid={`tutorial-row-${t.id}`}>
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-fg/8 text-accent-text">
                  <Icon width="20" height="20" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[17px] font-semibold">{t.sTitle}</span>
                  <span className="block text-[13px] text-muted">
                    {nCards} {nCards === 1 ? "card" : "cards"}, {t.sMinutes}
                  </span>
                </span>
                {nSeen >= nCards ? <CheckIcon className="shrink-0 text-ready" aria-label="Seen" /> : <ChevronRightIcon className="shrink-0 text-muted" />}
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}

/** Settings > Tutorials > Gestures: every gesture, grouped by where it works. */
export function GesturesPage() {
  return (
    <div className="flex flex-col gap-5" data-testid="gestures">
      {A_GESTURE_GROUPS.map((group) => (
        <section key={group.sTitle}>
          <h2 className="mx-4 mb-1.5 text-[13px] font-semibold text-muted uppercase">{group.sTitle}</h2>
          <ul className={`${S_LIST} divide-y divide-fg/10`}>
            {group.aRows.map((row) => (
              <li key={`${row.sGesture}-${row.sAction}`} className="flex min-h-12 items-center gap-3 px-3.5 py-2">
                <span className="flex w-10 shrink-0 justify-center">
                  <GestureIcon glyph={row.glyph} />
                </span>
                <span className="flex-1 text-[16px] whitespace-nowrap">{row.sGesture}</span>
                <span className="text-right text-[15px] text-muted">{row.sAction}</span>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
