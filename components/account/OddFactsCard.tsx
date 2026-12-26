import { usePrecision } from "@/lib/settings/settings";
import { formatStat } from "@/lib/stats/format";
import type { OddFacts } from "@/lib/stats/overview";
import { formatMs } from "@/lib/timer/time";
import { Card, countText, dateText, eventName, formatCount, keyDate, S_BIG } from "./parts";

const A_DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** Small curiosities; one without enough solves is left out. */
export function OddFactsCard({ facts }: { facts: OddFacts }) {
  const nDp = usePrecision();
  const { favourite, biggestDay, longestWait, weekday, nNearMisses, nPlus2 } = facts;
  const nLost = nPlus2 * 2;
  const aFacts: [string, string][] = [];
  if (favourite) aFacts.push([formatMs(favourite.nMs, 2), `is your favourite ${eventName(favourite.event)} time. You got it ${favourite.nTimes} times.`]);
  if (biggestDay) aFacts.push([formatCount(biggestDay.nCount), `${biggestDay.nCount === 1 ? "solve" : "solves"} on ${dateText(keyDate(biggestDay.sKey))}, your biggest day.`]);
  if (nNearMisses > 0) aFacts.push([formatCount(nNearMisses), `${nNearMisses === 1 ? "time" : "times"} you missed a PB by less than 0.1 seconds.`]);
  if (longestWait) aFacts.push([formatCount(longestWait.nSolves), `${eventName(longestWait.event)} solves was your longest wait for a new PB single. It ended with ${formatStat(longestWait.nMs, nDp, true)}.`]);
  if (nPlus2 > 0) aFacts.push([nLost < 60 ? `${nLost} s` : `${Math.floor(nLost / 60)} min ${nLost % 60} s`, `lost to ${countText(nPlus2, "+2")}.`]);
  if (weekday) aFacts.push([A_DAYS[weekday.nDay] ?? "", `is your fastest day of the week, ${weekday.nFaster.toFixed(1)}% quicker than usual.`]);
  if (aFacts.length === 0) return null;
  return (
    <Card sTitle="Odd facts" bWide sTestId="account-facts">
      <ul className="grid grid-cols-2 gap-x-4 gap-y-5 md:grid-cols-3">
        {aFacts.map(([sValue, sText]) => (
          <li key={sText} className="text-[15px] leading-snug">
            <b className={`${S_BIG} text-[clamp(20px,5.8vw,30px)] tracking-tight`}>{sValue}</b>
            {sText}
          </li>
        ))}
      </ul>
    </Card>
  );
}
