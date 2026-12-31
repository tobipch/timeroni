"use client";
import { useEffect, useState, type ComponentType, type SVGProps } from "react";
import {
  BattleIcon,
  HeartIcon,
  PlaygroundIcon,
  BluetoothIcon,
  BubbleIcon,
  CamelIcon,
  ChartIcon,
  CirclePlayIcon,
  ContrastIcon,
  CrownIcon,
  CubeIcon,
  DownloadIcon,
  GridIcon,
  HistoryIcon,
  HourglassIcon,
  KeyboardIcon,
  ListIcon,
  MedalIcon, MergeIcon,
  PencilIcon,
  PlayCardIcon,
  PlusSquareIcon,
  ShareIcon,
  SlidersIcon,
  SmartCubeIcon,
  SolverIcon,
  StackIcon,
  StackmatIcon,
  TargetIcon,
  TimerIcon,
  TrashIcon,
} from "@/components/Icons";
import { useData } from "@/lib/data/client";
import { firstUseAt, getSeenUpdate, isNewUpdate, isUpdateOut, latestUpdate, markUpdatesSeen } from "@/lib/updates/seen";
import { A_UPDATES, N_RECENT_DAYS, type UpdateArea, type UpdateDay, type UpdateIcon } from "@/lib/updates/updates";

const M_ICON: Record<UpdateIcon, ComponentType<SVGProps<SVGSVGElement>>> = {
  battle: BattleIcon,
  bluetooth: BluetoothIcon,
  bubble: BubbleIcon,
  camel: CamelIcon,
  card: PlayCardIcon,
  chart: ChartIcon,
  contrast: ContrastIcon,
  crown: CrownIcon,
  cube: CubeIcon,
  download: DownloadIcon,
  grid: GridIcon,
  history: HistoryIcon,
  hourglass: HourglassIcon,
  keyboard: KeyboardIcon,
  list: ListIcon,
  medal: MedalIcon,
  merge: MergeIcon,
  pencil: PencilIcon,
  play: CirclePlayIcon,
  plus: PlusSquareIcon,
  share: ShareIcon,
  sliders: SlidersIcon,
  smartCube: SmartCubeIcon,
  solver: SolverIcon,
  stack: StackIcon,
  stackmat: StackmatIcon,
  playground: PlaygroundIcon,
  heart: HeartIcon,
  target: TargetIcon,
  timer: TimerIcon,
  trash: TrashIcon,
};

const M_COLOUR: Record<UpdateArea, string> = {
  timer: "bg-accent",
  scrambles: "bg-[#c86a0a]",
  stats: "bg-[#1f9a6a]",
  tools: "bg-[#8a4fa3]",
  bluetooth: "bg-[#1f5fbf]",
  app: "bg-[#6b6d72]",
};

function Day({ day, bNew }: { day: UpdateDay; bNew: boolean }) {
  const date = new Date(`${day.sDate}T00:00:00`);
  const bYear = day.sDate.slice(0, 4) !== latestUpdate().slice(0, 4);
  return (
    <section data-testid="update-day">
      <h2 className="mb-2.5 ml-1 text-xl leading-tight font-bold">
        {date.toLocaleDateString("en-US", { month: "long", day: "numeric", year: bYear ? "numeric" : undefined })}
        <span className="ml-1.5 text-base font-normal text-muted">{date.toLocaleDateString("en-US", { weekday: "long" })}</span>
        {bNew && <span className="ml-2 inline-block rounded-full bg-accent px-2 align-[2px] text-[13px] leading-5 font-semibold text-white">New</span>}
      </h2>
      <ul className="divide-y divide-surface-2 overflow-hidden rounded-[14px] bg-surface">
        {day.aItems.map((item) => {
          const Icon = M_ICON[item.icon];
          return (
            <li key={item.sName} className="flex gap-3.5 px-4 py-[15px]">
              <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-white ${M_COLOUR[item.area]}`}>
                <Icon width="21" height="21" />
              </span>
              <div className="min-w-0">
                <h3 className="text-[17px] leading-snug font-semibold">{item.sName}</h3>
                <p className="mt-0.5 text-[15px] leading-[1.42] text-muted">{item.sText}</p>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Settings > Updates: the new features by day. Opening it clears the red dot; its days stay marked "New" until it is left. */
export function UpdatesPage() {
  const data = useData();
  const [sSeenBefore] = useState(getSeenUpdate);
  const [bOlder, setOlder] = useState(false);
  const nFirstUseAt = firstUseAt(data);
  useEffect(() => markUpdatesSeen(), []);
  const aOut = A_UPDATES.filter((day) => isUpdateOut(day.sDate));
  const aDays = bOlder ? aOut : aOut.slice(0, N_RECENT_DAYS);
  return (
    <div className="flex flex-col gap-[26px] pt-1.5" data-testid="updates">
      {aDays.map((day) => (
        <Day key={day.sDate} day={day} bNew={isNewUpdate(day.sDate, sSeenBefore, nFirstUseAt)} />
      ))}
      {!bOlder && aOut.length > N_RECENT_DAYS && (
        <button type="button" className="min-h-[50px] rounded-[14px] bg-surface font-semibold text-accent-text" onClick={() => setOlder(true)}>
          Show older updates
        </button>
      )}
    </div>
  );
}
