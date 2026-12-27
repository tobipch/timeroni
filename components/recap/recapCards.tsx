import type { CSSProperties, ReactNode } from "react";
import { PuzzleIcon } from "@/components/PuzzleIcon";
import type { Recap } from "@/lib/recap/recap";
import type { EventId } from "@/lib/scramble/events";
import { averageSize } from "@/lib/records/records";
import { weekdayOf } from "@/lib/stats/daily";
import { formatAverageMs, formatMs } from "@/lib/timer/time";
import { PuzzleArt } from "./PuzzleArt";
import s from "./recap.module.css";
import { bestText, countText, cuberType, dayText, eventName, hoursText, shortBest, withBest } from "./recapText";

/** Every card has a condition: none without a number that means something. */

export interface RecapCard {
  sId: string;
  sColour: string;
  sInk: string;
  content: ReactNode;
}

/** Event colours of calendar, clock and legends. */
const M_COLOUR: Record<EventId, string> = {
  "222": "#e0a800",
  "333": "#1c58cc",
  "444": "#ee6a10",
  "555": "#c4122f",
  "666": "#7a3fd1",
  "777": "#0f8577",
  "333oh": "#4b9be8",
  "333bf": "#32353e",
  "444bf": "#72767f",
  "555bf": "#5b4a3f",
  "333mbf": "#9aa0ab",
  "333fm": "#9b6b3d",
  minx: "#b52a90",
  pyram: "#0b8a46",
  skewb: "#f0558a",
  sq1: "#7c9c1a",
  clock: "#0b9ab8",
  fto: "#8f3b1b",
  relay: "#54606e",
};

const css = (vars: Record<`--${string}`, string>) => vars as CSSProperties;
const average = (nMs: number) => formatAverageMs(nMs, 2);

function Picture({ sBox = "-104 -104 208 208", children }: { sBox?: string; children: ReactNode }) {
  return (
    <div className={s.picture}>
      <svg viewBox={sBox} aria-hidden="true">
        {children}
      </svg>
    </div>
  );
}

function Legend({ aItems }: { aItems: readonly { event: EventId; n?: number }[] }) {
  return (
    <div className={s.legend}>
      {aItems.map(({ event, n }) => (
        <span key={event} style={css({ "--q": M_COLOUR[event] })}>
          <i /> {eventName(event)} {n}
        </span>
      ))}
    </div>
  );
}

/** Places of the puzzles on the cover, the biggest first. */
const A_COVER = ["translate(38 18) scale(1.02) rotate(-8)", "translate(-62 -52) scale(.7) rotate(12)", "translate(-66 72) scale(.72) rotate(-14)", "translate(52 -108) scale(.62) rotate(10)", "translate(60 132) scale(.62) rotate(8)", "translate(-20 166) scale(.5) rotate(-6)"];
/** Different pictures only: OH, FMC, blind and relays look like their cube. */
const isOwnPuzzle = (event: EventId) => !/bf$|fm$|oh$|relay/.test(event);

export function CoverArt({ recap }: { recap: Recap }) {
  const aEvents = [...new Set([...recap.aEvents.slice(0, 1).map((e) => e.event), recap.mostSolves.event, ...recap.aEvents.map((e) => e.event)])].filter(isOwnPuzzle);
  const aShown = (aEvents.length > 0 ? aEvents : (["333"] as EventId[])).slice(0, A_COVER.length);
  return aShown.map((event, i) => <PuzzleArt key={event} event={event} sTransform={A_COVER[i]} />).reverse();
}
export const S_COVER_BOX = "-135 -165 270 370";

function CalendarCard({ recap }: { recap: Recap }) {
  const nDays = recap.aDays.length;
  const bWeeks = nDays > 7;
  const m = new Map<EventId, number>();
  for (const event of recap.aDays) if (event) m.set(event, (m.get(event) ?? 0) + 1);
  const nRows = Math.ceil((weekdayOf(recap.sFrom) + nDays) / 7);
  // As wide as the card, or as the rows and the weekday names fit into the height left over.
  const sWidth = bWeeks ? `min(100cqw - 48px, ${Math.round(46 * (7 / (nRows + 0.7)))}cqh)` : `min(100cqw - 48px, ${nDays * 78}px)`;
  return (
    <>
      <h2 className={s.heading}>{recap.nActiveDays === nDays ? (nDays === 1 ? "One day, full of puzzles" : `${nDays} days, not one without a puzzle`) : `${recap.nActiveDays} of ${nDays} days with a puzzle`}</h2>
      <p className={s.text}>Each day shows the event you spent the most time on.</p>
      <div className={s.picture}>
        <div className={s.calendar} style={{ gridTemplateColumns: `repeat(${bWeeks ? 7 : nDays}, 1fr)`, ...css({ "--width": sWidth }) }}>
          {bWeeks && ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"].map((sDay) => <b key={sDay}>{sDay}</b>)}
          {bWeeks && Array.from({ length: weekdayOf(recap.sFrom) }, (_, i) => <i key={`empty${i}`} />)}
          {recap.aDays.map((event, i) => (
            <i key={i} style={css({ "--q": event ? M_COLOUR[event] : "rgb(0 0 0 / 0.07)" })}>
              {event && <PuzzleIcon event={event} nSize={bWeeks ? 20 : 30} />}
            </i>
          ))}
        </div>
      </div>
      <Legend aItems={[...m].sort((a, b) => b[1] - a[1]).map(([event, n]) => ({ event, n }))} />
    </>
  );
}

function BalanceCard({ recap }: { recap: Recap }) {
  const aTimed = recap.aEvents.filter((e) => e.nMs > 0);
  const [top] = aTimed;
  const most = recap.mostSolves;
  if (!top) return null;
  const share = (e: { nMs: number; nCount: number }) => ({ nTime: e.nMs / recap.nMs, nSolves: e.nCount / recap.nCount });
  const aRows = [...aTimed].sort((a, b) => share(b).nTime + share(b).nSolves - share(a).nTime - share(a).nSolves).slice(0, 8);
  const nMax = Math.max(...aRows.flatMap((e) => Object.values(share(e))));
  const width = (n: number) => `${((n / nMax) * 62).toFixed(1)}%`;
  const nTimes = most.nMs > 0 ? top.nMs / top.nCount / (most.nMs / most.nCount) : 0;
  const bSame = top.event === most.event;
  return (
    <>
      <h2 className={s.heading}>
        {bSame ? (
          `${eventName(top.event)} had most of you`
        ) : (
          <>
            Most solves: {eventName(most.event)}
            <br />
            Most time: {eventName(top.event)}
          </>
        )}
      </h2>
      <div className={s.picture}>
        <div className={s.rows}>
          <div className={s.pair}>
            <b style={{ textAlign: "right" }}>solves</b>
            <span />
            <b style={{ textAlign: "left" }}>time</b>
          </div>
          {aRows.map((e) => (
            <div key={e.event} className={s.pair}>
              <div>
                <u style={css({ "--w": width(share(e).nSolves), "--q": "#1c1700", "--from": "100%" })} />
                <span className={s.num}>{e.nCount.toLocaleString("en-US")}</span>
              </div>
              <PuzzleIcon event={e.event} nSize={26} />
              <div>
                <u style={css({ "--w": width(share(e).nTime), "--q": "#c4122f" })} />
                <span className={s.num}>{hoursText(e.nMs)}</span>
              </div>
            </div>
          ))}
        </div>
      </div>
      <p className={s.text}>
        {hoursText(recap.nMs, true)} with the timer running.{" "}
        {bSame ? `${Math.round((top.nMs / recap.nMs) * 100)}% of the time on ${eventName(top.event)}.` : nTimes >= 1.2 ? `One ${eventName(top.event)} solve takes you as long as ${nTimes >= 10 ? Math.round(nTimes) : nTimes.toFixed(1)} ${eventName(most.event)} solves.` : ""}
      </p>
    </>
  );
}

const M_SECTOR = 0.112;
function ClockCard({ hours, recap }: { hours: NonNullable<Recap["hours"]>; recap: Recap }) {
  const nMax = hours.aHours[hours.nPeak]?.reduce((n, e) => n + e.n, 0) ?? 1;
  const at = (nR: number, nAngle: number) => `${(nR * Math.sin(nAngle)).toFixed(1)},${(-nR * Math.cos(nAngle)).toFixed(1)}`;
  const aLegend = [...recap.aEvents].sort((a, b) => b.nCount - a.nCount).slice(0, 6);
  return (
    <>
      <h2 className={s.heading}>
        Your cubing hour is {hours.nPeak}:00 to {hours.nPeak + 1}:00
      </h2>
      <p className={s.text}>
        {Math.round(hours.nShare * 100)}% of all your solves, most of them {eventName(hours.event)}.
      </p>
      <Picture>
        {hours.aHours.map((aEvents, nHour) => {
          const nAngle = ((nHour + 0.5) / 24) * 2 * Math.PI;
          const aEnds = aEvents.map((_, i) => 36 + (62 * aEvents.slice(0, i + 1).reduce((n, e) => n + e.n, 0)) / nMax);
          return aEvents.map((e, i) => {
            const nFrom = aEnds[i - 1] ?? 36;
            const nTo = aEnds[i] ?? 36;
            return <polygon key={`${nHour}${e.event}`} points={[at(nFrom, nAngle - M_SECTOR), at(nTo, nAngle - M_SECTOR), at(nTo, nAngle + M_SECTOR), at(nFrom, nAngle + M_SECTOR)].join(" ")} fill={M_COLOUR[e.event]} stroke="#fff1e3" strokeWidth=".6" />;
          });
        })}
        <circle r="34" fill="none" stroke="#1d0d00" strokeOpacity=".25" />
        {[0, 6, 12, 18].map((nHour) => (
          <text key={nHour} x={25 * Math.sin((nHour / 12) * Math.PI)} y={-25 * Math.cos((nHour / 12) * Math.PI) + 4} textAnchor="middle" fill="#1d0d00" fontSize="11" className={s.num}>
            {nHour}
          </text>
        ))}
      </Picture>
      <Legend aItems={aLegend.map(({ event }) => ({ event }))} />
    </>
  );
}

const S_FLAME = "M50 2c7 20 38 36 38 66a38 38 0 0 1-76 0c0-18 10-27 18-36 2 12 8 18 16 19C42 36 44 18 50 2z";

export function Ticket({ recap }: { recap: Recap }) {
  const aTop = withBest(recap).filter((e) => e.nMs > 0).slice(0, 6);
  return (
    <div className={s.ticket}>
      <div className={s.stub}>
        <small>Timeroni</small>
        <b>Early days 2026</b>
        <span>
          {cuberType(recap)}, in since {dayText(recap.sFrom)}
        </span>
      </div>
      <dl>
        {[
          [recap.nCount.toLocaleString("en-US"), "solves"],
          [hoursText(recap.nMs), "solving"],
          [String(recap.aEvents.length), recap.aEvents.length === 1 ? "event" : "events"],
        ].map(([sValue, sLabel]) => (
          <div key={sLabel}>
            <dt>{sLabel}</dt>
            <dd className={s.num}>{sValue}</dd>
          </div>
        ))}
      </dl>
      {aTop.length > 0 && (
        <>
          <div className={s.bests}>
            {aTop.map((e) => (
              <span key={e.event}>
                <PuzzleIcon event={e.event} nSize={20} />
                {eventName(e.event)}
                <b className={s.num}>{shortBest(e.best)}</b>
              </span>
            ))}
          </div>
          <small className={s.foot}>best singles</small>
        </>
      )}
    </div>
  );
}

/** What the first attempt gave: the time that stood on the timer, moves or cubes. */
function firstText({ first }: Recap): { sLine: string; sValue: string } {
  if (first.multi) return { sLine: "The result was", sValue: `${first.multi.solved}/${first.multi.attempted}` };
  if (first.event === "333fm") return { sLine: "The result was", sValue: first.penalty === "dnf" ? "DNF" : `${formatMs(first.timeMs, "moves")} moves` };
  return { sLine: "The timer stopped at", sValue: formatMs(first.timeMs, 2) };
}

export function recapCards(recap: Recap): RecapCard[] {
  const aOut: RecapCard[] = [];
  const add = (sId: string, sColour: string, sInk: string, content: ReactNode) => aOut.push({ sId, sColour, sInk, content });

  add(
    "cover",
    "#1c58cc",
    "#fff",
    <>
      <h2 className={s.title}>Your early days</h2>
      <p className={s.text}>
        Timeroni is brand new, and you are already in. {countText(recap.nCount, "solve")} in {countText(recap.aEvents.length, "event")} since {dayText(recap.sFrom)}.
      </p>
      <Picture sBox={S_COVER_BOX}>
        <CoverArt recap={recap} />
      </Picture>
    </>,
  );

  const first = firstText(recap);
  const date = new Date(recap.first.createdAt);
  const sTime = `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
  add(
    "first",
    "#0f8577",
    "#fff",
    <>
      <h2 className={s.heading}>
        It started with {/^(OH|FMC|FTO)$/.test(eventName(recap.first.event)) ? "an" : "a"} {eventName(recap.first.event)} solve
      </h2>
      <p className={s.text}>
        {dayText(recap.sFrom)} at {sTime}. {first.sLine}
      </p>
      <div className={`${s.big} ${s.num}`} style={first.sValue.length > 7 ? { fontSize: "clamp(40px, 15cqw, 64px)" } : undefined}>
        {first.sValue}
      </div>
      <Picture>
        <PuzzleArt event={recap.first.event} />
      </Picture>
      <p className={s.text}>{countText(recap.nCount - 1, "more solve")} followed.</p>
    </>,
  );

  add("calendar", "#f7f7f3", "#17181a", <CalendarCard recap={recap} />);
  if (recap.aEvents.filter((e) => e.nMs > 0).length > 1) add("balance", "#ffd60a", "#1c1700", <BalanceCard recap={recap} />);

  const [gain, ...aGains] = recap.aGains;
  if (gain) {
    add(
      "gain",
      "#0b7a3d",
      "#fff",
      <>
        <h2 className={s.heading}>
          {eventName(gain.event)}: {gain.nPercent}% faster already
        </h2>
        <p className={s.text}>
          Your first 30 solves took {average(gain.nFromMs)} on average, your latest 30 took {average(gain.nToMs)}.
        </p>
        <Picture>
          <PuzzleArt event={gain.event} />
        </Picture>
        {aGains.length > 0 && (
          <div className={s.rows}>
            {aGains.slice(0, 4).map((g) => (
              <div key={g.event} className={s.line}>
                <PuzzleIcon event={g.event} nSize={26} />
                <span>{eventName(g.event)}</span>
                <span className={s.num}>
                  {average(g.nFromMs)} &rarr; {average(g.nToMs)}
                </span>
              </div>
            ))}
          </div>
        )}
      </>,
    );
  }

  const [close] = recap.aClose;
  if (close) {
    add(
      "close",
      "#101a3d",
      "#fff",
      <>
        <h2 className={s.heading}>{eventName(close.event)} is your closest to the World Record</h2>
        <p className={s.text}>
          Best {averageSize(close.event)?.bMean ? "mo3" : "ao5"} {average(close.nAverageMs)}. The World Record is {average(close.nRecordMs)}.
        </p>
        <Picture>
          <PuzzleArt event={close.event} />
        </Picture>
        <div className={`${s.rows} ${s.close5}`}>
          {recap.aClose.slice(0, 5).map((c) => (
            <div key={c.event} className={s.line}>
              <PuzzleIcon event={c.event} nSize={26} />
              <span className={s.track}>
                <u style={css({ "--w": `${Math.min(100, (c.nRecordMs / c.nAverageMs) * 100).toFixed(1)}%` })} />
              </span>
              <span className={s.num}>{average(c.nAverageMs)}</span>
            </div>
          ))}
        </div>
        <p className={`${s.text} ${s.small}`}>Whole bar: your average. Yellow: the World Record.</p>
      </>,
    );
  }

  const aBests = withBest(recap);
  if (aBests.length > 0) {
    add(
      "bests",
      "#c4122f",
      "#fff",
      <>
        <h2 className={s.heading}>{aBests.length === 1 ? `Your best ${eventName(aBests[0]?.event ?? "333")} solve` : "Your best in every event"}</h2>
        <p className={s.text}>So far. Next year it will look slow.</p>
        <div className={s.picture}>
          <div className={s.wall} style={css({ "--cols": String(aBests.length === 1 ? 1 : aBests.length > 4 ? 3 : 2) })}>
            {aBests.map((e) => (
              <div key={e.event}>
                <small>
                  <PuzzleIcon event={e.event} nSize={16} />
                  {eventName(e.event)}
                </small>
                <b className={s.num}>
                  {bestText(e.best)}
                  {e.event === "333fm" && <em>moves</em>}
                </b>
              </div>
            ))}
          </div>
        </div>
      </>,
    );
  }

  const { blind, multi } = recap;
  if (blind || multi) {
    add(
      "blind",
      "#c3cad6",
      "#17181b",
      <>
        <h2 className={s.heading}>{blind ? `${blind.nSuccesses === 1 ? "1 success" : `${blind.nSuccesses} successes`} with your eyes closed` : "Cubes solved blind"}</h2>
        {blind && (
          <p className={s.text}>
            {blind.nSuccesses} of {countText(blind.nCount, `${eventName(blind.event)} attempt`)} worked out, the fastest in {bestText(blind.best)}.
          </p>
        )}
        <Picture>
          <PuzzleArt event={blind?.event ?? "333bf"} />
        </Picture>
        {multi ? (
          <p className={s.text}>
            {blind ? "And in MultiBLD you" : "In MultiBLD you"} solved {multi.solved} of {multi.attempted} cubes in one attempt.
          </p>
        ) : blind && blind.nRow > 2 ? (
          <p className={s.text}>At best {blind.nRow} in a row.</p>
        ) : null}
      </>,
    );
  }

  if (recap.hours) add("hours", "#fff1e3", "#1d0d00", <ClockCard hours={recap.hours} recap={recap} />);

  if (recap.flames) {
    const { nLength, event, nAt } = recap.flames;
    const flameDate = new Date(nAt);
    add(
      "flames",
      "#7a1fa0",
      "#fff",
      <>
        <h2 className={s.heading}>
          Longest flame streak: {nLength} {eventName(event)} solves
        </h2>
        <Picture sBox="0 0 100 110">
          <path d={S_FLAME} fill="#ff7a1a" />
          <path d={S_FLAME} transform="translate(17 34) scale(.66)" fill="#ffd60a" />
          <text x="50" y="87" textAnchor="middle" className={s.num} style={{ fontSize: nLength > 99 ? 24 : 32, fontWeight: 1000 }} fill="#1d0d00">
            {nLength}
          </text>
        </Picture>
        <p className={s.text}>
          All in a row faster than your session mean, on {flameDate.getDate()}&nbsp;{flameDate.toLocaleDateString("en-US", { month: "short" })}.{nLength > 30 ? " That only happens when someone improves this quickly." : ""}
        </p>
      </>,
    );
  }
  return aOut;
}
