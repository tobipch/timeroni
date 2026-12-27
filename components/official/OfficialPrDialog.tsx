"use client";
import { useEffect, useRef, useState } from "react";
import { countText, dateText, eventName, keyDate } from "@/components/account/parts";
import { CloseIcon } from "@/components/Icons";
import { PuzzleIcon } from "@/components/PuzzleIcon";
import { RecordCrown } from "@/components/timer/RecordCrown";
import { fitFontSize } from "@/components/fitText";
import { launchConfetti } from "@/lib/platform/confetti";
import { averageSize, formatRecord, M_TIER_COLOUR } from "@/lib/records/records";
import { N_PRACTICE_DAYS, type ComparedPr, type PrNews } from "@/lib/official/practice";

const A_CONFETTI = [M_TIER_COLOUR.pr, "#ffd60a", "#ffffff"];

const kindName = (pr: ComparedPr) => (pr.kind === "single" ? "Single" : "Average");
const formatValue = (n: number, pr: ComparedPr) => formatRecord(Math.round(n), pr.kind, pr.sEvent);
/** Means of FMC singles need decimals, all others look like the results. */
const formatMean = (n: number, pr: ComparedPr) => (pr.sEvent === "333fm" && pr.kind === "single" ? n.toFixed(2) : formatValue(n, pr));
const betterWord = (pr: ComparedPr) => (pr.sEvent === "333fm" ? "fewer" : "faster");

function previousText(pr: ComparedPr): string {
  if (!pr.previous) return `Your first official ${pr.kind}`;
  const sOld = formatValue(pr.previous.nValue, pr);
  return pr.sEvent === "333mbf" ? `Before: ${sOld}` : `${formatValue(pr.previous.nValue - pr.nValue, pr)} ${betterWord(pr)} than ${sOld}`;
}

/** Share of the results at home that the official one beats; a tie or a better one keeps it under 100. */
const sharePercent = ({ nWorse, nCount }: { nWorse: number; nCount: number }) => Math.floor((nWorse / nCount) * 100);

function homeName(pr: ComparedPr): string {
  if (pr.kind === "single") return pr.sEvent === "333mbf" ? "attempts" : "solves";
  return averageSize(pr.sEvent)?.bMean ? "mo3" : "ao5";
}

/** Two numbers per PR, in the columns of the results above. */
function HomeCompare({ pr }: { pr: ComparedPr }) {
  const { home } = pr;
  return (
    <div className="min-w-0" data-testid={`official-home-${pr.kind}`}>
      <h4 className="text-[15px] text-muted">{kindName(pr)} beats</h4>
      {home ? (
        <>
          <p className="font-mono text-[32px] leading-tight font-extrabold tabular-nums">{sharePercent(home)}%</p>
          <p className="text-[15px]">of your {homeName(pr)}</p>
          {home.nMean !== null && <p className="mt-1.5 text-[15px] text-muted">Your mean: {formatMean(home.nMean, pr)}</p>}
        </>
      ) : (
        <p className="text-[15px]">Too few results at home</p>
      )}
    </div>
  );
}

function Results({ news }: { news: PrNews }) {
  const aShown = news.aPrs.map((pr) => ({ pr, sValue: formatValue(pr.nValue, pr) }));
  const sLongest = aShown.reduce((s, { sValue }) => (sValue.length > s.length ? sValue : s), "");
  return (
    <dl className={`mt-4 grid gap-4 ${aShown.length > 1 ? "grid-cols-2" : ""}`}>
      {aShown.map(({ pr, sValue }) => (
        <div key={pr.kind} className="@container min-w-0" data-testid={`official-${pr.kind}`}>
          <dt className="font-semibold">{kindName(pr)}</dt>
          <dd className="font-mono leading-tight font-extrabold tracking-tight whitespace-nowrap tabular-nums" style={{ fontSize: fitFontSize(sLongest, 52) }}>
            {sValue}
          </dd>
          <dd className="text-sm">{previousText(pr)}</dd>
        </div>
      ))}
    </dl>
  );
}

interface Props {
  aNews: readonly PrNews[];
  /** "Back to cubing" on the timer, "Done" on the account page. */
  sDone: string;
  onOpen?: () => void;
  onClose: () => void;
}

/** Congratulation for new official PRs, with the practice before the competition and a comparison with the results at home. */
export function OfficialPrDialog({ aNews, sDone, onOpen, onClose }: Props) {
  const elDialog = useRef<HTMLDialogElement>(null);
  const [nShown, setShown] = useState(0);
  const news = aNews[nShown] ?? aNews[0];

  useEffect(() => {
    const el = elDialog.current;
    if (!el || el.open) return;
    el.showModal();
    // As in Modal: no focus ring on the X.
    el.focus();
    const rect = el.getBoundingClientRect();
    launchConfetti(rect.left + rect.width / 2, rect.top + 120, A_CONFETTI);
    onOpen?.();
  }, [onOpen]);

  if (!news) return null;
  const close = () => elDialog.current?.close();
  return (
    <dialog
      ref={elDialog}
      aria-labelledby="official-pr-title"
      tabIndex={-1}
      data-testid="official-pr"
      className="m-auto max-h-[94dvh] w-[min(94vw,28rem)] overflow-y-auto rounded-[20px] bg-surface p-0 text-fg outline-none"
      onClose={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div className="relative overflow-hidden bg-[#7427a3] px-5 pt-5 pb-5 text-white">
        <PuzzleIcon event={news.event} nSize={220} sClassName="pointer-events-none absolute -top-6 -right-12 rotate-[14deg] opacity-10" />
        <button type="button" aria-label="Close" className="absolute top-2.5 right-2.5 flex h-11 w-11 items-center justify-center rounded-full bg-black/25" onClick={close}>
          <CloseIcon />
        </button>
        <div className="relative">
          <RecordCrown tier="pr" nWidth={54} nTagPx={14} />
          <h2 id="official-pr-title" className="mt-3 text-[30px] leading-tight font-extrabold">
            Congratulations!
          </h2>
          <p className="mt-1 text-[17px]">
            {news.aPrs.length > 1 ? "Two new official PRs" : "A new official PR"} in {eventName(news.event)} at {news.sCompetition}, {dateText(keyDate(news.sEnd))}.
          </p>
          {aNews.length > 1 && (
            <div role="group" aria-label="Event" className="mt-3 flex flex-wrap gap-1.5">
              {aNews.map((n, i) => (
                <button
                  key={`${n.event}|${n.sEnd}|${n.sCompetition}`}
                  type="button"
                  aria-pressed={n === news}
                  className={`flex min-h-11 items-center gap-2 rounded-full px-3.5 text-[15px] font-semibold ${n === news ? "bg-white text-[#4d1570]" : "bg-black/25"}`}
                  onClick={() => setShown(i)}
                >
                  <PuzzleIcon event={n.event} nSize={20} />
                  {eventName(n.event)}
                </button>
              ))}
            </div>
          )}
          <Results news={news} />
        </div>
      </div>
      <div className="px-5 pt-5 pb-5">
        <section aria-label="Practice" data-testid="official-practice">
          <h3 className="text-xl leading-tight font-bold">Your practice</h3>
          <p className="mt-1 text-[17px]">
            {countText(news.nSolves, news.event === "333fm" || news.event === "333mbf" ? "attempt" : "solve")} on {news.nDays} of the {N_PRACTICE_DAYS} days before
          </p>
        </section>
        <section aria-label="Compared with home" className="mt-6">
          <h3 className="text-xl leading-tight font-bold">Compared with home</h3>
          <div className={`mt-2 grid gap-4 ${news.aPrs.length > 1 ? "grid-cols-2" : ""}`}>
            {news.aPrs.map((pr) => (
              <HomeCompare key={pr.kind} pr={pr} />
            ))}
          </div>
        </section>
        <button type="button" className="mt-6 h-12 w-full rounded-xl bg-accent font-bold text-white" onClick={close}>
          {sDone}
        </button>
      </div>
    </dialog>
  );
}
