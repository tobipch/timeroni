"use client";
import { createPortal } from "react-dom";
import { useEffect, useEffectEvent, useRef, useState, useSyncExternalStore } from "react";
import { CheckIcon, ChevronRightIcon, CloseIcon } from "@/components/Icons";
import { getTutorial, visibleCards, type TutorialId } from "@/lib/tutorials/content";
import { getServerTutorialProgress, getTutorialProgress, markSeen, startCard, subscribeTutorialProgress } from "@/lib/tutorials/progress";
import { DpContext, N_SCENE_H } from "./scenes";
import { AnyScene } from "./toolScenes";
import { TryField, tryTask } from "./TryIt";
import { useTutorialView } from "./useTutorialView";

/** Everything around the scene (header, text, buttons) in px, for the scene's scale on short screens. */
const N_CHROME_PX = 430;
const N_SWIPE_CLOSE_PX = 80;
const N_TAP_SLOP_PX = 10;

function sceneScale(): number {
  return Math.min(1, Math.max(0.6, (window.innerHeight - N_CHROME_PX) / N_SCENE_H));
}

/**
 * A tutorial as story cards (user request 2026-12-21): bars on top as in a story, but nothing moves on by
 * itself. Tap right = next, left = back, swipe down or X = close. Gesture cards have "Try it".
 */
export function StoryViewer({ id, onClose }: { id: TutorialId; onClose: () => void }) {
  const tutorial = getTutorial(id);
  const view = useTutorialView();
  const aCards = visibleCards(tutorial, view);
  const nCards = aCards.length;
  const progress = useSyncExternalStore(subscribeTutorialProgress, getTutorialProgress, getServerTutorialProgress);
  const [nCard, setCard] = useState(() => startCard(progress[id] ?? 0, nCards));
  const [bTry, setTry] = useState(false);
  const [bTryDone, setTryDone] = useState(false);
  const [nScale, setScale] = useState(1);
  const start = useRef<{ nX: number; nY: number } | null>(null);
  const bMoved = useRef(false);
  const card = aCards[nCard] ?? aCards[0];

  useEffect(() => markSeen(id, nCard + 1), [id, nCard]);
  useEffect(() => {
    const update = () => setScale(sceneScale());
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);

  const go = (nStep: number) => {
    setTry(false);
    setTryDone(false);
    if (nCard + nStep >= nCards) {
      onClose();
      return;
    }
    setCard(Math.max(0, nCard + nStep));
  };

  const onKey = useEffectEvent((e: KeyboardEvent) => {
    if (e.key === "Escape") onClose();
    else if (bTry) return;
    else if (e.key === "ArrowRight") go(1);
    else if (e.key === "ArrowLeft") go(-1);
  });
  useEffect(() => {
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const onTryDone = () => setTryDone(true);
  if (!card) return null;
  const bLast = nCard === nCards - 1;

  // Portalled to <body>: the settings page sits in its own stacking context below the tab bar.
  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={tutorial.sTitle}
      data-testid="story-viewer"
      className="fixed inset-0 z-[60] flex flex-col bg-bg pt-[calc(env(safe-area-inset-top)+10px)] pb-[calc(env(safe-area-inset-bottom)+16px)] text-fg"
      onPointerDown={(e) => {
        start.current = { nX: e.clientX, nY: e.clientY };
        bMoved.current = false;
      }}
      onPointerMove={(e) => {
        if (start.current && Math.hypot(e.clientX - start.current.nX, e.clientY - start.current.nY) > N_TAP_SLOP_PX) bMoved.current = true;
      }}
      onPointerUp={(e) => {
        const from = start.current;
        start.current = null;
        if (!from || bTry) return;
        const nDy = e.clientY - from.nY;
        if (nDy > N_SWIPE_CLOSE_PX && nDy > Math.abs(e.clientX - from.nX) * 1.5) onClose();
      }}
    >
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col">
        <div className="flex gap-1 px-3.5 pt-1" aria-hidden="true">
          {aCards.map((_, i) => (
            <span key={i} className={`h-[3px] flex-1 rounded-full ${i <= nCard ? "bg-fg" : "bg-fg/25"}`} />
          ))}
        </div>
        <div className="flex items-center justify-between px-4 pt-2">
          <span className="text-[15px] font-semibold text-fg/85">
            {tutorial.sTitle} <span className="font-normal text-muted">{nCard + 1} of {nCards}</span>
          </span>
          <button type="button" aria-label="Close" className="-mr-1 flex h-9 w-9 items-center justify-center rounded-full text-fg/85" onClick={onClose}>
            <CloseIcon />
          </button>
        </div>

        <div className="relative flex flex-1 flex-col">
          <div className="flex justify-center pt-3" style={{ height: N_SCENE_H * nScale + 12 }}>
            <div style={{ transform: `scale(${nScale})`, transformOrigin: "top center" }}>
              <DpContext value={view.nDp}>
                {bTry && card.tryIt ? <TryField key={`${nCard}`} id={card.tryIt} onDone={onTryDone} /> : <AnyScene key={nCard} scene={card.scene} />}
              </DpContext>
            </div>
          </div>
          <div className="px-7 pt-5" aria-live="polite">
            <h2 className="text-[26px] leading-tight font-bold">{bTry ? "Your turn" : card.sTitle}</h2>
            <p className="mt-2 text-[17px] leading-snug text-fg/70">{bTry && card.tryIt ? tryTask(card.tryIt) : card.sText}</p>
            {card.sWhere && !bTry && (
              <p className="mt-2.5 flex flex-wrap items-center gap-x-1 text-[15px] font-semibold text-accent-text" data-testid="story-where">
                {card.sWhere.split(" > ").map((sPart, i) => (
                  <span key={i} className="flex items-center gap-1">
                    {i > 0 && <ChevronRightIcon width="13" height="13" />}
                    {sPart}
                  </span>
                ))}
              </p>
            )}
            {bTry && bTryDone && (
              <p className="mt-3 flex items-center gap-2 text-[15px] font-bold text-ready" data-testid="try-done">
                <span className="flex h-5 w-5 items-center justify-center rounded-full border-2 border-ready">
                  <CheckIcon width="12" height="12" />
                </span>
                Well done
              </p>
            )}
          </div>
          {!bTry && (
            <>
              <button
                type="button"
                aria-label="Previous card"
                className="absolute inset-y-0 left-0 w-1/3 cursor-default outline-none"
                disabled={nCard === 0}
                onClick={() => {
                  if (!bMoved.current) go(-1);
                }}
              />
              <button
                type="button"
                aria-label={bLast ? "Finish tutorial" : "Next card"}
                className="absolute inset-y-0 right-0 w-2/3 cursor-default outline-none"
                onClick={() => {
                  if (!bMoved.current) go(1);
                }}
              />
            </>
          )}
        </div>

        <div className="flex gap-2.5 px-7 pt-3">
          {bTry ? (
            <>
              <button type="button" className="h-[50px] flex-1 rounded-[14px] bg-surface text-[16px] font-bold" onClick={() => setTry(false)}>
                Back
              </button>
              {bTryDone && (
                <button type="button" className="h-[50px] flex-1 rounded-[14px] bg-accent text-[16px] font-bold text-white" onClick={() => go(1)}>
                  {bLast ? "Finish" : "Next"}
                </button>
              )}
            </>
          ) : card.tryIt ? (
            <button
              type="button"
              className="h-[50px] flex-1 rounded-[14px] bg-surface text-[16px] font-bold"
              onClick={() => {
                setTry(true);
                setTryDone(false);
              }}
            >
              Try it
            </button>
          ) : bLast ? (
            <button type="button" className="h-[50px] flex-1 rounded-[14px] bg-accent text-[16px] font-bold text-white" onClick={onClose}>
              Finish
            </button>
          ) : (
            <span className="h-[50px]" />
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
