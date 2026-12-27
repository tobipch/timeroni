"use client";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { ChevronLeftIcon, ChevronRightIcon, CloseIcon } from "@/components/Icons";
import { getDataStore } from "@/lib/data/client";
import { saveFiles, ShareNeedsTapError } from "@/lib/platform/saveFiles";
import type { Recap } from "@/lib/recap/recap";
import s from "./recap.module.css";
import { recapCards, Ticket } from "./recapCards";
import { renderTicket } from "./ticketImage";

function ShareButton({ recap }: { recap: Recap }) {
  const [sText, setText] = useState("Share as a picture");
  const readyRef = useRef<(() => Promise<unknown>) | null>(null);
  const share = async () => {
    const ready = readyRef.current;
    readyRef.current = null;
    try {
      if (ready) await ready();
      else await saveFiles([{ sName: "timeroni-early-days-2026.png", sMime: "image/png", data: await renderTicket(recap) }]);
      setText("Share as a picture");
    } catch (error: unknown) {
      if (error instanceof ShareNeedsTapError) {
        readyRef.current = error.share;
        setText("Picture ready: tap again");
        return;
      }
      getDataStore().logError("Recap picture", String(error));
      setText("That did not work. Try again");
    }
  };
  return (
    <button type="button" className={s.share} onClick={() => void share()}>
      {sText}
    </button>
  );
}

/** The recap as story cards: swipe, tap the right or left part, arrow keys, or the arrows on big screens. */
export function RecapStory({ recap, onClose }: { recap: Recap; onClose: () => void }) {
  const elDialog = useRef<HTMLDialogElement>(null);
  const elRow = useRef<HTMLDivElement>(null);
  const [nCard, setCard] = useState(0);
  const aCards = [
    ...recapCards(recap),
    {
      sId: "ticket",
      sColour: "#1c58cc",
      sInk: "#fff",
      content: (
        <>
          <h2 className={s.heading}>You were here early</h2>
          <p className={s.text}>Keep the ticket. There will never be another first December.</p>
          <div className={s.picture}>
            <Ticket recap={recap} />
          </div>
          <ShareButton recap={recap} />
        </>
      ),
    },
  ];
  const nLast = aCards.length - 1;

  useEffect(() => {
    const el = elDialog.current;
    if (!el || el.open) return;
    el.showModal();
    elRow.current?.focus();
  }, []);
  // A turned phone or a resized window keeps its card.
  const cardRef = useRef(0);
  useEffect(() => {
    cardRef.current = nCard;
  }, [nCard]);
  useEffect(() => {
    const el = elRow.current;
    if (!el) return;
    let nWidth = el.clientWidth;
    const observer = new ResizeObserver(() => {
      if (el.clientWidth === nWidth) return;
      nWidth = el.clientWidth;
      el.scrollLeft = cardRef.current * nWidth;
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const close = () => elDialog.current?.close();
  const go = (nTo: number) => {
    const el = elRow.current;
    if (!el) return;
    el.scrollTo({ left: Math.max(0, Math.min(nLast, nTo)) * el.clientWidth, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  };

  return createPortal(
    <dialog
      ref={elDialog}
      aria-label="Your early days"
      className={s.dialog}
      data-testid="recap-story"
      onClose={onClose}
      onKeyDown={(e) => {
        if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
        e.preventDefault();
        go(nCard + (e.key === "ArrowRight" ? 1 : -1));
      }}
    >
      <div className={s.frame}>
        <button type="button" className={s.arrow} aria-label="Previous card" disabled={nCard === 0} onClick={() => go(nCard - 1)}>
          <ChevronLeftIcon />
        </button>
        <div
          ref={elRow}
          className={s.row}
          tabIndex={0}
          role="region"
          aria-label="Story cards"
          onScroll={(e) => {
            const nNow = Math.round(e.currentTarget.scrollLeft / Math.max(1, e.currentTarget.clientWidth));
            if (nNow !== nCard) setCard(nNow);
          }}
          onClick={(e) => {
            if ((e.target as Element).closest("button")) return;
            const rect = e.currentTarget.getBoundingClientRect();
            go(nCard + (e.clientX < rect.left + rect.width / 3 ? -1 : 1));
          }}
        >
          {aCards.map((card, i) => (
            <section
              key={card.sId}
              className={`${s.card} ${i === nCard ? s.on : ""}`}
              style={{ "--card": card.sColour, "--ink": card.sInk } as CSSProperties}
              aria-label={`Card ${i + 1} of ${aCards.length}`}
              data-testid={`recap-${card.sId}`}
              inert={i !== nCard}
            >
              <div className={s.inner}>
                <div className={s.content}>
                  <div className={s.bars}>
                    {aCards.map((c, n) => (
                      <i key={c.sId} className={n <= i ? s.done : ""} aria-hidden="true" />
                    ))}
                    <button type="button" className={s.close} aria-label="Close" onClick={close}>
                      <CloseIcon />
                    </button>
                  </div>
                  {card.content}
                </div>
              </div>
            </section>
          ))}
        </div>
        <button type="button" className={s.arrow} aria-label="Next card" disabled={nCard === nLast} onClick={() => go(nCard + 1)}>
          <ChevronRightIcon />
        </button>
      </div>
    </dialog>,
    document.body,
  );
}
