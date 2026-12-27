"use client";
import { useEffect, useRef, useState } from "react";
import { countText, dateText, eventName, formatCount, keyDate, monthText } from "@/components/account/parts";
import { CloseIcon } from "@/components/Icons";
import { PuzzleIcon } from "@/components/PuzzleIcon";
import { RecordCrown } from "@/components/timer/RecordCrown";
import { fitFontSize } from "@/components/fitText";
import { launchConfetti } from "@/lib/platform/confetti";
import { averageSize, formatRecord, M_TIER_COLOUR } from "@/lib/records/records";
import { N_PRACTICE_DAYS, type ComparedPr, type PrNews } from "@/lib/official/practice";
import { formatLongTime } from "@/lib/stats/overview";

const A_CONFETTI = [M_TIER_COLOUR.pr, "#ffd60a", "#ffffff"];

const kindName = (pr: ComparedPr) => (pr.kind === "single" ? "Single" : "Average");
const formatValue = (n: number, pr: ComparedPr) => formatRecord(Math.round(n), pr.kind, pr.sEvent);
/** Means of FMC singles need decimals, all others look like the results. */
const formatMean = (n: number, pr: ComparedPr) => (pr.sEvent === "333fm" && pr.kind === "single" ? n.toFixed(2) : formatValue(n, pr));
const betterWord = (pr: ComparedPr) => (pr.sEvent === "333fm" ? "fewer" : "faster");

function homeWord(pr: ComparedPr, nCount: number): string {
  if (pr.kind === "single") return countText(nCount, pr.sEvent === "333mbf" ? "attempt" : "solve");
  return `${formatCount(nCount)} ${averageSize(pr.sEvent)?.bMean ? "mo3" : "ao5"}`;
}

function previousText(pr: ComparedPr): string {
  if (!pr.previous) return `Your first official ${pr.kind}`;
  const sOld = formatValue(pr.previous.nValue, pr);
  return pr.sEvent === "333mbf" ? `Before: ${sOld}` : `${formatValue(pr.previous.nValue - pr.nValue, pr)} ${betterWord(pr)} than ${sOld}`;
}

function rankText(pr: ComparedPr, home: NonNullable<ComparedPr["home"]>): string {
  const { nCount, nBetter, nWorse } = home;
  if (nWorse === nCount) return `Better than all ${homeWord(pr, nCount)} at home.`;
  const nPercent = Math.floor((nWorse / nCount) * 100);
  if (nPercent >= 50) return `Better than ${nPercent}% of your ${homeWord(pr, nCount)} at home.`;
  return `${formatCount(nBetter)} of your ${homeWord(pr, nCount)} at home ${nBetter === 1 ? "was" : "were"} even better, so you can beat it again.`;
}

function meanText(pr: ComparedPr, nMean: number): string {
  const nGap = nMean - pr.nValue;
  const sMean = `your mean at home (${formatMean(nMean, pr)})`;
  if (Math.round(nGap) === 0) return `The same as ${sMean}.`;
  if (pr.sEvent === "333fm") return `${formatMean(Math.abs(nGap), pr)} moves ${nGap > 0 ? "fewer" : "more"} than ${sMean}.`;
  return `${formatValue(Math.abs(nGap), pr)} ${nGap > 0 ? "faster" : "slower"} than ${sMean}.`;
}

/** The results at home as bars, those better than the official one in colour, and the official one as a line. */
function HomeCompare({ pr }: { pr: ComparedPr }) {
  const { home } = pr;
  const chart = home?.chart;
  const nMost = Math.max(1, ...(chart?.aBins ?? []));
  const sOfficial = formatValue(pr.nValue, pr);
  return (
    <div className="mt-3" data-testid={`official-home-${pr.kind}`}>
      <h4 className="font-semibold">{kindName(pr)}</h4>
      {!home ? (
        <p className="text-[15px] text-muted">Too few results at home to compare.</p>
      ) : (
        <>
          <p className="text-[15px]">
            {rankText(pr, home)} {home.nMean !== null && meanText(pr, home.nMean)}
          </p>
          {chart && (
            <div aria-hidden="true" className="mt-2 pt-6">
              <div className="relative flex h-16 items-end gap-px">
                {chart.aBins.map((n, i) => (
                  <span
                    key={i}
                    className={`flex-1 rounded-t-[2px] ${(i + 0.5) / chart.aBins.length < chart.nMark ? "bg-accent" : "bg-muted/45"}`}
                    style={{ height: n === 0 ? 0 : `max(2px, ${(n / nMost) * 100}%)` }}
                  />
                ))}
                <span className="absolute -top-1 bottom-0 w-0.5 -translate-x-1/2 bg-fg" style={{ left: `${chart.nMark * 100}%` }} />
                {/* The label moves along with the line and stays inside at both edges. */}
                <span className="absolute -top-6 font-mono text-sm leading-none font-bold whitespace-nowrap" style={{ left: `${chart.nMark * 100}%`, transform: `translateX(-${chart.nMark * 100}%)` }}>
                  {sOfficial}
                </span>
              </div>
              <div className="flex justify-between border-t border-muted/40 pt-1 font-mono text-[13px] text-muted">
                <span>{formatValue(chart.nFrom, pr)}</span>
                <span>{formatValue(chart.nTo, pr)}</span>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function Practice({ news }: { news: PrNews }) {
  const nMost = Math.max(1, ...news.aDays);
  const nDays = news.aDays.filter((n) => n > 0).length;
  const aNumbers = [
    { sValue: formatCount(news.nSolves), sText: news.event === "333fm" || news.event === "333mbf" ? "attempts" : "solves" },
    ...(news.nSolvingMs > 0 ? [{ sValue: formatLongTime(news.nSolvingMs), sText: "solving time" }] : []),
    { sValue: String(nDays), sText: nDays === 1 ? "practice day" : "practice days" },
  ];
  return (
    <section aria-label="Practice" data-testid="official-practice">
      <h3 className="text-xl leading-tight font-bold">Your practice</h3>
      <p className="text-sm text-muted">{N_PRACTICE_DAYS} days before the competition</p>
      <dl className="mt-3 flex justify-between gap-3">
        {aNumbers.map(({ sValue, sText }) => (
          <div key={sText} className="flex flex-col-reverse justify-end">
            <dt className="text-sm text-muted">{sText}</dt>
            <dd className="font-mono text-[22px] leading-tight font-bold whitespace-nowrap tabular-nums">{sValue}</dd>
          </div>
        ))}
      </dl>
      <div aria-hidden="true" className="mt-4">
        <div className="flex h-14 items-end gap-[3px]">
          {news.aDays.map((n, i) => (
            <span key={i} className={`flex-1 rounded-t-[2px] ${n === 0 ? "bg-surface-2" : "bg-accent"}`} style={{ height: n === 0 ? 3 : `max(4px, ${(n / nMost) * 100}%)` }} />
          ))}
        </div>
        <div className="flex justify-between pt-1 text-[13px] text-muted">
          <span>{dateText(keyDate(news.sFirstDay))}</span>
          <span>Competition</span>
        </div>
      </div>
      {news.sincePrevious && (
        <p className="mt-2 text-[15px]">
          <b>{countText(news.sincePrevious.nSolves, "solve")}</b> since your last official PR in {monthText(keyDate(news.sincePrevious.sDate).getTime())}.
        </p>
      )}
    </section>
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
        <Practice news={news} />
        <section aria-label="Compared with home" className="mt-6">
          <h3 className="text-xl leading-tight font-bold">Compared with home</h3>
          <p className="text-sm text-muted">Same {N_PRACTICE_DAYS} days, competition scrambles</p>
          {news.aPrs.map((pr) => (
            <HomeCompare key={pr.kind} pr={pr} />
          ))}
        </section>
        <button type="button" className="mt-6 h-12 w-full rounded-xl bg-accent font-bold text-white" onClick={close}>
          {sDone}
        </button>
      </div>
    </dialog>
  );
}
