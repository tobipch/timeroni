"use client";
import type { ComponentType, ReactNode, SVGProps } from "react";
import {
  BattleIcon,
  BluetoothIcon,
  CamelIcon,
  CheckIcon,
  ChevronLeftIcon,
  CloseIcon,
  CrownIcon,
  CubeIcon,
  FunctionIcon,
  GridIcon,
  ShareIcon,
  SmartCubeIcon,
  SolverIcon,
  StackIcon,
  TargetIcon,
  TimerIcon,
  VersusIcon,
} from "@/components/Icons";
import type { SceneId, ToolSceneId } from "@/lib/tutorials/content";
import type { ToolKey } from "@/lib/tutorials/toolIds";
import { C_GREEN, C_RED, Finger, Label, Pill, Scene, Screen, Scramble, Tabs, Time, between, fmtSeconds, seg, useDp, useLoop } from "./scenes";

type IconType = ComponentType<SVGProps<SVGSVGElement>>;

/** The tools' own icons (as in the Tools list). */
export const M_TOOL_ICON: Record<ToolKey, IconType> = {
  algs: GridIcon,
  solver: SolverIcon,
  goals: TargetIcon,
  linearfmc: SmartCubeIcon,
  battle: BattleIcon,
  versus: VersusIcon,
  prestige: CamelIcon,
  timer: TimerIcon,
  scramble: CubeIcon,
  generator: StackIcon,
  calculator: FunctionIcon,
};

/** A tool's header: name pill on the left (with an extra such as the puzzle), close on the right. */
function ToolTop({ icon: Icon, sName, extra }: { icon: IconType; sName: string; extra?: ReactNode }) {
  return (
    <>
      <span className="absolute top-3 left-3 flex items-center gap-1.5 rounded-[10px] bg-surface py-1 pr-2.5 pl-2 text-[12px] font-semibold">
        <Icon width="13" height="13" />
        {sName}
        {extra && <span className="text-accent-text">{extra}</span>}
      </span>
      <CloseIcon width="16" height="16" className="absolute top-4 right-4 text-muted" />
    </>
  );
}

function Card({ children, nTop, className = "" }: { children: ReactNode; nTop: number; className?: string }) {
  return (
    <div className={`absolute inset-x-3 rounded-xl bg-surface p-3 text-[12px] ${className}`} style={{ top: nTop }}>
      {children}
    </div>
  );
}

function Button({ children, bPressed = false, className = "" }: { children: ReactNode; bPressed?: boolean; className?: string }) {
  return (
    <span className={`flex h-8 items-center justify-center rounded-lg bg-accent px-3 text-[12px] font-semibold text-white transition-transform ${className}`} style={{ transform: bPressed ? "scale(.95)" : undefined }}>
      {children}
    </span>
  );
}

function Toggle({ bOn }: { bOn: boolean }) {
  return (
    <span className={`relative h-[18px] w-[30px] shrink-0 rounded-full transition-colors ${bOn ? "bg-ready" : "bg-muted/40"}`}>
      <span className="absolute top-0.5 h-3.5 w-3.5 rounded-full bg-white transition-[left]" style={{ left: bOn ? 14 : 2 }} />
    </span>
  );
}

/** Text typed letter by letter between nFrom and nTo. */
function typed(sText: string, nT: number, nFrom: number, nTo: number): string {
  return sText.slice(0, Math.round(seg(nT, nFrom, nTo) * sText.length));
}

// ---- Alg Trainer ----

function AlgsPickScene() {
  const nT = useLoop(4600, 3000);
  const nStep = nT < 900 ? 0 : nT < 1900 ? 1 : 2;
  const aCases = Array.from({ length: 21 }, (_, i) => i);
  return (
    <>
      <ToolTop icon={GridIcon} sName="Alg Trainer" />
      {nStep === 0 && (
        <div className="absolute inset-x-3 top-[52px] grid grid-cols-2 gap-2">
          {["3x3", "One Handed", "2x2", "Pyraminx", "Skewb", "5x5"].map((s) => (
            <span key={s} className="flex h-16 items-end rounded-xl bg-surface p-2.5 text-[14px] font-bold">
              {s}
            </span>
          ))}
        </div>
      )}
      {nStep === 1 && (
        <div className="absolute inset-x-3 top-[52px] flex flex-col gap-2">
          {[
            ["PLL", "21 cases"],
            ["OLL", "57 cases"],
            ["COLL", "40 cases"],
            ["ZBLL", "472 cases"],
          ].map(([sSet, sCount]) => (
            <span key={sSet} className="flex h-12 items-center justify-between rounded-xl bg-surface px-3 text-[14px] font-bold">
              {sSet}
              <span className="text-[11px] font-medium text-muted">{sCount}</span>
            </span>
          ))}
        </div>
      )}
      {nStep === 2 && (
        <>
          <span className="absolute top-[50px] left-3 text-[16px] font-extrabold">PLL</span>
          <div className="absolute inset-x-3 top-[80px] grid grid-cols-5 gap-1.5">
            {aCases.map((i) => {
              const bOn = i < 4 || (i >= 8 && i < 8 + Math.floor(seg(nT, 2200, 2800) * 6));
              return <span key={i} className={`aspect-square rounded-md ${bOn ? "bg-accent" : "bg-surface"}`} />;
            })}
          </div>
          <span className="absolute inset-x-3 bottom-4">
            <Button>Start &middot; {4 + Math.floor(seg(nT, 2200, 2800) * 6)} cases</Button>
          </span>
        </>
      )}
      <Finger nX={70} nY={80} bOn={between(nT, 600, 900)} />
      <Finger nX={70} nY={75} bOn={between(nT, 1600, 1900)} />
      <Finger nX={150} nY={170} bOn={between(nT, 2200, 2800)} />
    </>
  );
}

function AlgsTrainScene() {
  const nT = useLoop(4800, 3600);
  const bHold = between(nT, 500, 1300);
  const nRun = nT < 1300 ? 0 : Math.min(nT, 2900) - 1300;
  const bReveal = nT >= 3000;
  return (
    <>
      <span className="absolute top-3 left-3 flex items-center gap-0.5 text-[12px] font-semibold text-accent-text">
        <ChevronLeftIcon width="14" height="14" />
        Cases
      </span>
      <Scramble sText="R2 U R2 U' R2 F2 U' F2 U R' F2" style={{ top: 40 }} />
      {bReveal && (
        <div className="absolute inset-x-5 top-[92px] rounded-xl bg-surface p-2.5 text-center text-[12px]">
          <b className="block text-[14px]">T-perm</b>
          <span className="font-mono text-muted">R U R&apos; U&apos; R&apos; F R2 U&apos; R&apos; U&apos; R U R&apos; F&apos;</span>
        </div>
      )}
      <Time sText={fmtSeconds(nRun * 1.4)} sColor={bHold ? (nT < 900 ? C_RED : C_GREEN) : undefined} nTop={190} />
      <Finger nX={140} nY={300} bOn={bHold} bHold />
      <Finger nX={140} nY={300} bOn={between(nT, 2900, 3100)} />
      <Label nX={102} nY={330} bOn={between(nT, 1300, 2900)} sColor="var(--color-muted)">
        solve the case
      </Label>
    </>
  );
}

function AlgsOnceScene() {
  const nT = useLoop(5000, 3800);
  const bOn = nT >= 600;
  const nDone = Math.min(7, 1 + Math.floor(seg(nT, 1300, 2800) * 6));
  const d = useDp();
  return (
    <>
      <ToolTop icon={GridIcon} sName="Alg Trainer" />
      <Card nTop={52}>
        <span className="flex items-center justify-between font-semibold">
          Each case once
          <Toggle bOn={bOn} />
        </span>
      </Card>
      <Finger nX={244} nY={72} bOn={between(nT, 350, 650)} />
      {nT >= 1200 && nT < 3000 && (
        <>
          <Time sText={d("1.920")} nTop={150} />
          <span className="absolute inset-x-0 top-[202px] text-center text-[13px] font-semibold text-muted">{nDone} / 7</span>
          <span className="absolute top-[240px] left-1/2 -translate-x-1/2 rounded-lg bg-surface px-3 py-1.5 text-[12px] font-semibold text-accent-text">Redo later</span>
        </>
      )}
      {nT >= 3000 && (
        <Card nTop={110}>
          <b className="text-[14px]">Round done</b>
          {[
            ["Ua", "2.413"],
            ["Jb", "2.104"],
            ["T", "1.920"],
            ["Aa", "1.681"],
          ].map(([sCase, sTime]) => (
            <span key={sCase} className="mt-1.5 flex justify-between border-t border-fg/10 pt-1.5">
              {sCase}
              <span className="font-mono">{d(sTime ?? "")}</span>
            </span>
          ))}
          <span className="mt-3 block">
            <Button>Slowest 5 again</Button>
          </span>
        </Card>
      )}
    </>
  );
}

function AlgsOwnScene() {
  const nT = useLoop(5200, 4200);
  const bSheet = nT >= 900;
  const sOwn = "R2 U R U R' U' R' U' R' U R'";
  return (
    <>
      <ToolTop icon={GridIcon} sName="Alg Trainer" />
      <div className="absolute top-[46px] left-3 flex gap-1 rounded-lg bg-surface p-0.5 text-[11px] font-semibold">
        <span className="rounded-md px-2.5 py-1 text-muted">Train</span>
        <span className="rounded-md bg-fg/12 px-2.5 py-1">Algs</span>
      </div>
      <div className="absolute inset-x-3 top-[80px] flex flex-col gap-1.5">
        {[
          ["Aa", "x R' U R' D2 R U' R' D2 R2"],
          ["Ua", "M2 U M U2 M' U M2"],
          ["T", "R U R' U' R' F R2 U' R' U' R U R' F'"],
        ].map(([sCase, sAlg]) => (
          <span key={sCase} className="rounded-lg bg-surface px-2.5 py-2 text-[11px]">
            <b className="text-[12px]">{sCase}</b>
            <span className="block truncate font-mono text-muted">{sAlg}</span>
          </span>
        ))}
      </div>
      <Finger nX={140} nY={150} bOn={between(nT, 600, 900)} />
      {bSheet && (
        <div className="absolute inset-x-0 bottom-0 rounded-t-2xl bg-surface p-3 text-[11px] shadow-[0_-8px_30px_rgba(0,0,0,.5)]" style={{ transform: `translateY(${(1 - seg(nT, 900, 1200)) * 260}px)` }}>
          <b className="text-[14px]">Ua</b>
          <span className="mt-2 flex items-center justify-between rounded-lg bg-fg/8 px-2 py-1.5 font-mono">
            M2 U M U2 M&apos; U M2<span className="rounded bg-accent px-1 font-sans text-[9px] font-bold text-white">Most used</span>
          </span>
          <span className="mt-1 block rounded-lg px-2 py-1.5 font-mono text-muted">R U&apos; R U R U R U&apos; R&apos; U&apos; R2</span>
          <span className="mt-2 block font-semibold">Your own</span>
          <span className="mt-1 block h-7 rounded-lg border border-accent px-2 py-1.5 font-mono">{typed(sOwn, nT, 1700, 3000)}</span>
          <span className="mt-1.5 flex items-center gap-1 font-semibold text-ready" style={{ opacity: nT >= 3100 ? 1 : 0 }}>
            <CheckIcon width="12" height="12" />
            Solves the case
          </span>
          <span className="mt-2 block">
            <Button bPressed={between(nT, 3600, 3900)}>Save</Button>
          </span>
        </div>
      )}
    </>
  );
}

// ---- Solver ----

const A_COLOURS: [string, string][] = [
  ["White", "#ffffff"],
  ["Yellow", "#f5d90a"],
  ["Green", "#22a559"],
  ["Blue", "#2f6fe4"],
  ["Red", "#e5383b"],
  ["Orange", "#f08c24"],
];

function SolverRows({ aCounts, aShown }: { aCounts: number[]; aShown: string[] }) {
  const nBest = Math.min(...aCounts.filter((_, i) => aShown.includes(A_COLOURS[i]?.[0] ?? "")));
  return (
    <div className="absolute inset-x-3 top-[150px] flex flex-col overflow-hidden rounded-xl bg-surface">
      {A_COLOURS.map(([sName, sHex], i) =>
        aShown.includes(sName) ? (
          <span key={sName} className="flex items-center gap-2 border-b border-fg/10 px-2.5 py-[7px] text-[12px] font-semibold last:border-0">
            <span className="h-3 w-3 rounded-sm" style={{ background: sHex }} />
            {sName}
            {aCounts[i] === nBest && <span className="text-[9px] font-bold text-accent-text">BEST</span>}
            <span className="ml-auto font-mono">{aCounts[i]}</span>
          </span>
        ) : null,
      )}
    </div>
  );
}

function Chips({ aChips, sActive, nTop }: { aChips: string[]; sActive: string; nTop: number }) {
  return (
    <div className="absolute inset-x-3 flex flex-wrap gap-1" style={{ top: nTop }}>
      {aChips.map((s) => (
        <span key={s} className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${s === sActive ? "bg-accent text-white" : "bg-surface text-muted"}`}>
          {s}
        </span>
      ))}
    </div>
  );
}

const S_SOLVER_SCRAMBLE = "L' U F' R B2 L' U' F' U2 F U2 F' U2 R2";

function SolverStepsScene() {
  const nT = useLoop(4400, 3000);
  const bX = nT >= 1500;
  const aAll = A_COLOURS.map(([s]) => s);
  return (
    <>
      <ToolTop icon={SolverIcon} sName="Solver" />
      <Card nTop={46} className="font-mono text-[11px] leading-snug">
        {S_SOLVER_SCRAMBLE}
      </Card>
      <Chips aChips={["Cross", "XCross", "XXCross", "EOCross", "First block", "2x2x2"]} sActive={bX ? "XCross" : "Cross"} nTop={100} />
      <SolverRows aCounts={bX ? [8, 7, 9, 8, 9, 8] : [5, 3, 7, 4, 6, 5]} aShown={aAll} />
      <Finger nX={88} nY={110} bOn={between(nT, 1200, 1500)} />
    </>
  );
}

function SolverColoursScene() {
  const nT = useLoop(4400, 3000);
  const bTwo = nT >= 1300;
  const bNew = nT >= 2600;
  return (
    <>
      <ToolTop icon={SolverIcon} sName="Solver" />
      <Card nTop={46} className="font-mono text-[11px] leading-snug">
        <span className="absolute -top-0.5 right-2 font-sans text-[10px] font-semibold text-accent-text">New scramble</span>
        <span className="block pt-3">{bNew ? "D2 B' R2 U F2 L' D R2 B2 U' F L2 D'" : S_SOLVER_SCRAMBLE}</span>
      </Card>
      <Chips aChips={["All colours", "White / yellow", "White"]} sActive={bTwo ? "White / yellow" : "All colours"} nTop={118} />
      <SolverRows aCounts={bNew ? [6, 5, 6, 7, 5, 6] : [5, 3, 7, 4, 6, 5]} aShown={bTwo ? ["White", "Yellow"] : A_COLOURS.map(([s]) => s)} />
      <Finger nX={120} nY={127} bOn={between(nT, 1000, 1300)} />
      <Finger nX={228} nY={52} bOn={between(nT, 2300, 2600)} />
    </>
  );
}

// ---- Goals ----

function GoalsSetScene() {
  const nT = useLoop(4600, 3600);
  const bList = nT >= 3100;
  return (
    <>
      <ToolTop icon={TargetIcon} sName="Goals" />
      {!bList && (
        <Card nTop={50}>
          <b className="text-[14px]">New Goal</b>
          <div className="mt-2 flex flex-wrap gap-1">
            {["Solves", "Average", "Single", "Mean", "Minutes"].map((s) => (
              <span key={s} className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${s === (nT >= 800 ? "Average" : "Solves") ? "bg-accent text-white" : "bg-fg/10 text-muted"}`}>
                {s}
              </span>
            ))}
          </div>
          <span className="mt-3 flex justify-between">
            Ao<span className="font-mono">12</span>
          </span>
          <span className="mt-1.5 flex justify-between border-t border-fg/10 pt-1.5">
            Sub<span className="font-mono">{typed("15", nT, 1300, 1600) || "-"}</span>
          </span>
          <span className="mt-3 block font-semibold">Sessions that count</span>
          {["3x3 Daily", "OH"].map((s, i) => (
            <span key={s} className="mt-1.5 flex items-center justify-between">
              {s}
              <span className={`flex h-4 w-4 items-center justify-center rounded ${i === 0 && nT >= 2000 ? "bg-accent text-white" : "bg-fg/15"}`}>{i === 0 && nT >= 2000 && <CheckIcon width="11" height="11" />}</span>
            </span>
          ))}
          <span className="mt-3 block">
            <Button bPressed={between(nT, 2700, 3000)}>Save</Button>
          </span>
        </Card>
      )}
      {bList && (
        <Card nTop={60}>
          <span className="flex justify-between font-semibold">
            Ao12 sub 15<span className="text-muted">3x3</span>
          </span>
          <span className="mt-2 block h-1.5 rounded-full bg-fg/10">
            <span className="block h-full w-1/3 rounded-full bg-accent" />
          </span>
          <span className="mt-1.5 block text-[11px] text-muted">Today: not yet</span>
        </Card>
      )}
      <Finger nX={116} nY={102} bOn={between(nT, 500, 800)} />
      <Finger nX={250} nY={208} bOn={between(nT, 1800, 2050)} />
    </>
  );
}

function GoalsReachScene() {
  const nT = useLoop(4400, 2000);
  const nIn = seg(nT, 1100, 1400) - seg(nT, 3600, 3900);
  const d = useDp();
  return (
    <>
      <Pill />
      <Scramble sText="R2 U' F2 D L2 B2 U2 R' F" />
      <Time sText={nT < 1000 ? d("14.211") : d("13.872")} nTop={170} />
      <Tabs />
      <div
        className="absolute inset-x-4 top-3 flex items-center gap-2 rounded-xl bg-surface px-3 py-2.5 text-[12px] shadow-[0_8px_30px_rgba(0,0,0,.5)]"
        style={{ opacity: nIn, transform: `translateY(${(nIn - 1) * 30}px)` }}
      >
        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-ready text-white">
          <CheckIcon width="14" height="14" />
        </span>
        <span>
          <b className="block">Goal reached</b>
          <span className="text-muted">Ao12 sub 15 &middot; 3x3</span>
        </span>
      </div>
      <Finger nX={140} nY={250} bOn={between(nT, 800, 1050)} />
    </>
  );
}

// ---- Linear FMC ----

function FmcConnectScene() {
  const nT = useLoop(4000, 2600);
  const bOn = nT >= 1400;
  return (
    <>
      <span className="absolute top-3 left-3 flex items-center gap-0.5 text-[12px] font-semibold text-accent-text">
        <ChevronLeftIcon width="14" height="14" />
        Settings
      </span>
      <span className="absolute top-9 left-3.5 text-[22px] font-extrabold">Bluetooth</span>
      <Card nTop={84}>
        <span className="flex items-center gap-2 font-semibold">
          <BluetoothIcon width="16" height="16" className="text-accent-text" />
          Smart cube
          <span className="ml-auto">{bOn ? <span className="text-ready">Connected</span> : <Button bPressed={between(nT, 900, 1200)}>Connect</Button>}</span>
        </span>
        {bOn && <span className="mt-2 block text-muted">GAN 356 i3 &middot; battery 82 %</span>}
      </Card>
      <Card nTop={170}>
        <span className="flex items-center gap-2 font-semibold">
          <TimerIcon width="16" height="16" className="text-accent-text" />
          GAN timer
          <span className="ml-auto text-muted">Not connected</span>
        </span>
      </Card>
      <Finger nX={228} nY={104} bOn={between(nT, 800, 1200)} />
    </>
  );
}

function FmcSolveScene() {
  const nT = useLoop(5200, 4200);
  const aMoves = "R U F' D2 L B' R2 U' F2 D B2 L' U2 R' F D' L2 B U R2 F' D2 L U' B2 R F".split(" ");
  const nMoves = Math.floor(seg(nT, 900, 3700) * aMoves.length);
  const bSolved = nT >= 3800;
  return (
    <>
      <ToolTop icon={SmartCubeIcon} sName="Linear FMC" />
      <Card nTop={48} className="text-center font-mono text-[11px] leading-snug">
        R&apos; U&apos; F L2 U R2 F2 D&apos; L2 D&apos; B2 F2 U2 R2 D&apos; L2 U2 L&apos; F2 U R2 B&apos; U B F&apos; L2 U R&apos; U&apos; F
      </Card>
      <span className="absolute inset-x-0 top-[150px] text-center font-mono text-[52px] font-bold">{nMoves}</span>
      <span className="absolute inset-x-0 top-[214px] text-center text-[12px] text-muted">{bSolved ? "Solved" : nMoves > 0 ? "moves, every turn counts" : "look as long as you like"}</span>
      <div className="absolute inset-x-5 top-[250px] text-center font-mono text-[11px] leading-relaxed text-muted">{aMoves.slice(0, nMoves).join(" ")}</div>
      {bSolved && (
        <span className="absolute inset-x-10 bottom-6 flex justify-center">
          <span className="rounded-full bg-ready/20 px-3 py-1 text-[12px] font-bold text-ready">{aMoves.length} moves &middot; 1:12</span>
        </span>
      )}
    </>
  );
}

// ---- Cube Battle ----

function QrPattern() {
  const aCells = Array.from({ length: 81 }, (_, i) => ((i * 37 + (i % 7) * 11) % 5 < 2 ? 1 : 0));
  return (
    <span className="grid h-24 w-24 grid-cols-9 gap-px rounded-md bg-white p-1.5">
      {aCells.map((b, i) => (
        <span key={i} className={b ? "bg-black" : ""} />
      ))}
    </span>
  );
}

function BattleRoomScene() {
  const nT = useLoop(5200, 4000);
  const bRoom = nT >= 1900;
  const bInvite = nT >= 3000;
  return (
    <>
      <ToolTop icon={BattleIcon} sName="Cube Battle" />
      {!bRoom && (
        <Card nTop={52}>
          <span className="font-semibold">Your name</span>
          <span className="mt-1 block h-8 rounded-lg bg-fg/8 px-2 py-2 font-semibold">{typed("Tobi", nT, 300, 900) || <span className="text-muted">e.g. Tobi</span>}</span>
          <span className="mt-2 block">
            <Button bPressed={between(nT, 1400, 1700)}>Create room</Button>
          </span>
          <span className="mt-3 block font-semibold">Or room code</span>
          <span className="mt-1 block h-8 rounded-lg bg-fg/8 px-2 py-2 tracking-widest text-muted">ABCD</span>
        </Card>
      )}
      {bRoom && (
        <>
          <Card nTop={52}>
            <span className="text-muted">Room</span>
            <b className="block font-mono text-[28px] tracking-[.2em]">KXPT</b>
            <span className="absolute top-4 right-3">
              <Button bPressed={between(nT, 2700, 3000)}>Invite</Button>
            </span>
          </Card>
          <Card nTop={140}>
            {["Tobi", "Anna", "Luca"].map((s, i) => (
              <span key={s} className={`flex justify-between py-1 ${i > 0 ? "border-t border-fg/10" : ""}`} style={{ opacity: i === 0 || nT >= 2200 + i * 250 ? 1 : 0.2 }}>
                {s}
                <span className="text-muted">{i === 0 || nT >= 2200 + i * 250 ? "ready" : "..."}</span>
              </span>
            ))}
          </Card>
        </>
      )}
      {bInvite && (
        <div className="absolute inset-x-0 bottom-0 flex flex-col items-center gap-2 rounded-t-2xl bg-surface p-4 text-[12px] shadow-[0_-8px_30px_rgba(0,0,0,.5)]" style={{ transform: `translateY(${(1 - seg(nT, 3000, 3300)) * 200}px)` }}>
          <QrPattern />
          <span className="flex items-center gap-1 font-semibold text-accent-text">
            <ShareIcon width="13" height="13" />
            Share Link
          </span>
        </div>
      )}
      <Finger nX={140} nY={138} bOn={between(nT, 1300, 1700)} />
      <Finger nX={236} nY={82} bOn={between(nT, 2600, 3000)} />
    </>
  );
}

function BattleRoundScene() {
  const nT = useLoop(4600, 3400);
  const d = useDp();
  const bAnna = nT >= 1400;
  const bClosed = nT >= 2200;
  const aPlayers: [string, string | null, string][] = [
    ["Tobi", "9.814", ""],
    ["Anna", bAnna ? "10.423" : null, "+0.609"],
    ["Luca", "11.207", "+1.393"],
  ];
  return (
    <>
      <ToolTop icon={BattleIcon} sName="Cube Battle" extra="KXPT" />
      <Card nTop={50}>
        <span className="font-semibold text-muted">Round 4 &middot; 3x3</span>
        {aPlayers.map(([sName, sTime, sGap], i) => (
          <span key={sName} className="mt-1.5 flex items-center gap-1.5 border-t border-fg/10 pt-1.5 text-[13px]">
            {bClosed && i === 0 && <CrownIcon width="14" height="14" className="text-accent-text" />}
            <b>{sName}</b>
            <span className="ml-auto font-mono">{sTime ? d(sTime) : <span className="text-muted">solving...</span>}</span>
            {bClosed && sGap && <span className="w-12 text-right font-mono text-[11px] text-muted">{d(sGap)}</span>}
          </span>
        ))}
      </Card>
      {bClosed && (
        <span className="absolute inset-x-0 top-[180px] text-center text-[18px] font-extrabold text-accent-text" style={{ opacity: seg(nT, 2200, 2500) }}>
          Tobi wins
        </span>
      )}
      <Card nTop={230}>
        <span className="font-semibold">Standings</span>
        {[
          ["Tobi", bClosed ? 3 : 2],
          ["Anna", 1],
          ["Luca", 0],
        ].map(([sName, nWins]) => (
          <span key={sName} className="mt-1 flex justify-between">
            {sName}
            <span className="font-mono">{nWins} wins</span>
          </span>
        ))}
      </Card>
    </>
  );
}

function BattleTogetherScene() {
  const nT = useLoop(4600, 3400);
  const bTeam = nT >= 900;
  const bSave = nT >= 2600;
  const d = useDp();
  return (
    <>
      <ToolTop icon={BattleIcon} sName="Cube Battle" extra="KXPT" />
      <div className="absolute inset-x-3 top-[48px] grid grid-cols-2 gap-1 rounded-lg bg-surface p-0.5 text-center text-[12px] font-semibold">
        <span className={`rounded-md py-1 ${bTeam ? "text-muted" : "bg-fg/12"}`}>Battle</span>
        <span className={`rounded-md py-1 ${bTeam ? "bg-fg/12" : "text-muted"}`}>Together</span>
      </div>
      <Finger nX={210} nY={60} bOn={between(nT, 600, 900)} />
      {bTeam && (
        <Card nTop={88}>
          <span className="text-muted">Team sum</span>
          <b className="block font-mono text-[28px]">{d("31.444")}</b>
          <span className="flex justify-between text-muted">
            Best sum<span className="font-mono">{d("30.121")}</span>
          </span>
          <span className="mt-1 flex justify-between text-muted">
            Tobi {d("9.814")} &middot; Anna {d("10.423")} &middot; Luca {d("11.207")}
          </span>
        </Card>
      )}
      <Card nTop={214}>
        <span className="flex items-center justify-between gap-2 font-semibold">
          Add my times to a session
          <Toggle bOn={bSave} />
        </span>
        <span className="mt-1 block text-muted" style={{ opacity: bSave ? 1 : 0 }}>
          Saved to 3x3 Daily
        </span>
      </Card>
      <Finger nX={244} nY={232} bOn={between(nT, 2300, 2600)} />
    </>
  );
}

// ---- Versus ----

function VersusSetupScene() {
  const nT = useLoop(4600, 3600);
  return (
    <>
      <ToolTop icon={VersusIcon} sName="Versus" />
      <Card nTop={50}>
        <b className="text-[14px]">New Versus Session</b>
        {[
          ["Player 1", typed("Anna", nT, 300, 800)],
          ["Player 2", typed("Luca", nT, 1000, 1500)],
        ].map(([sLabel, sValue]) => (
          <span key={sLabel} className="mt-2 block">
            <span className="text-muted">{sLabel}</span>
            <span className="mt-0.5 block h-7 rounded-lg bg-fg/8 px-2 py-1.5 font-semibold">{sValue}</span>
          </span>
        ))}
        <span className="mt-3 flex items-center justify-between">
          Event
          <span className="rounded-full bg-accent px-2 py-0.5 text-[10px] font-semibold text-white">3x3</span>
        </span>
        <span className="mt-2 flex items-center justify-between border-t border-fg/10 pt-2">
          Play to<span className="font-mono">{nT >= 2000 ? 5 : "-"}</span>
        </span>
        <span className="mt-3 block">
          <Button bPressed={between(nT, 2800, 3100)}>Start</Button>
        </span>
      </Card>
      <Finger nX={244} nY={232} bOn={between(nT, 1800, 2050)} />
    </>
  );
}

function VersusHalf({ sName, sTime, bWin, bLose }: { sName: string; sTime: string; bWin: boolean; bLose: boolean }) {
  return (
    <div className="relative flex h-full flex-col items-center justify-center gap-1" style={{ opacity: bLose ? 0.45 : 1 }}>
      <span className="absolute top-2 left-3 text-[11px] font-semibold text-muted">{sName}</span>
      <span className="font-mono text-[34px] font-bold">{sTime}</span>
      {bWin && (
        <span className="flex items-center gap-1 text-[12px] font-extrabold text-accent-text">
          <CrownIcon width="13" height="13" />
          {sName.toUpperCase()} WINS
        </span>
      )}
    </div>
  );
}

function VersusRaceScene() {
  const nT = useLoop(4800, 3600);
  const d = useDp();
  const nTop = Math.min(nT, 3100);
  const nBottom = Math.min(nT, 2900);
  const bDone = nT >= 3100;
  return (
    <>
      <div className="absolute inset-x-0 top-0 h-[190px] rotate-180">
        <VersusHalf sName="Anna" sTime={d(fmtSeconds(nTop * 3.3))} bWin={false} bLose={bDone} />
      </div>
      <div className="absolute inset-x-0 top-[190px] flex h-10 items-center justify-center gap-3 bg-surface text-[13px] font-bold">
        <span className="text-muted">3x3</span>
        <span className="font-mono">{bDone ? "2 : 3" : "2 : 2"}</span>
        {bDone && (
          <span className="text-ready" style={{ opacity: seg(nT, 3100, 3400) }}>
            +1
          </span>
        )}
      </div>
      <div className="absolute inset-x-0 top-[230px] h-[190px]">
        <VersusHalf sName="Luca" sTime={d(fmtSeconds(nBottom * 3.4))} bWin={bDone} bLose={false} />
      </div>
    </>
  );
}

// ---- Manchester Prestige ----

function PrestigeRoomScene() {
  const nT = useLoop(4400, 3200);
  const aPlayers = ["Tobi", "Anna", "Luca", "Mia"];
  return (
    <>
      <ToolTop icon={CamelIcon} sName="Manchester Prestige" />
      <div className="absolute top-[46px] right-3 flex gap-1 rounded-lg bg-surface p-0.5 text-[10px] font-semibold">
        <span className="rounded-md px-2 py-0.5 text-muted">Swiss German</span>
        <span className="rounded-md bg-fg/12 px-2 py-0.5">English</span>
      </div>
      <Card nTop={78}>
        <span className="text-muted">Room</span>
        <b className="block font-mono text-[26px] tracking-[.2em]">MPRS</b>
      </Card>
      <Card nTop={160}>
        {aPlayers.map((s, i) => {
          const bDone = nT >= 900 + i * 450;
          return (
            <span key={s} className={`flex justify-between py-1 ${i > 0 ? "border-t border-fg/10" : ""}`}>
              {s}
              <span className={bDone ? "text-ready" : "text-muted"}>{bDone ? "done" : "solving..."}</span>
            </span>
          );
        })}
      </Card>
      <span className="absolute inset-x-0 top-[300px] text-center text-[14px] font-bold" style={{ opacity: seg(nT, 2600, 2900) }}>
        Sum 46 &middot; average 11.5
      </span>
    </>
  );
}

function PrestigeRoundingScene() {
  const nT = useLoop(5600, 4600);
  const d = useDp();
  const nFlip = seg(nT, 800, 1300);
  const aRows: [string, string, number, string, string][] = [
    ["Tobi", "12.531", 13, "a Wiise", "text-accent-text"],
    ["Anna", "11.442", 11, "Marokanner", "text-warn-12"],
    ["Luca", "9.871", 10, "", ""],
  ];
  const bSahara = nT >= 3000;
  return (
    <>
      <ToolTop icon={CamelIcon} sName="Manchester Prestige" />
      <Card nTop={56}>
        {aRows.map(([sName, sRaw, nRound, sTag, sTagClass], i) => (
          <span key={sName} className={`flex items-center gap-2 py-1.5 text-[13px] ${i > 0 ? "border-t border-fg/10" : ""}`}>
            <b className="w-11">{sName}</b>
            <span className="font-mono text-muted">{d(sRaw)}</span>
            <span className="font-mono text-[16px] font-bold" style={{ opacity: nFlip }}>
              {nRound}
            </span>
            <span className={`ml-auto text-[11px] font-bold ${sTagClass}`} style={{ opacity: seg(nT, 1400, 1700) }}>
              {sTag}
            </span>
          </span>
        ))}
        <span className="mt-1 flex justify-between border-t border-fg/10 pt-2 text-[14px] font-bold" style={{ opacity: seg(nT, 1900, 2200) }}>
          Sum<span className="font-mono">34</span>
        </span>
      </Card>
      {bSahara && (
        <div className="absolute inset-x-3 top-[230px] rounded-xl bg-warn-12/20 p-3 text-center" style={{ opacity: seg(nT, 3000, 3300) }}>
          <span className="text-[12px] text-muted">Mia: DNF</span>
          <b className="block text-[18px] text-warn-12">West Sahara</b>
        </div>
      )}
    </>
  );
}

function PrestigeStoryScene() {
  const nT = useLoop(5200, 3400);
  const nPos = seg(nT, 800, 4200);
  const aStops = [0, 1, 2, 3, 4, 5];
  return (
    <>
      <ToolTop icon={CamelIcon} sName="Manchester Prestige" />
      <div className="absolute inset-x-3 top-[48px] flex gap-1 text-[10px] font-semibold">
        {["Easy", "Medium", "Hard", "Extreme"].map((s) => (
          <span key={s} className={`flex-1 rounded-full py-1 text-center ${s === "Medium" ? "bg-accent text-white" : "bg-surface text-muted"}`}>
            {s}
          </span>
        ))}
      </div>
      <div className="absolute inset-x-6 top-[110px] h-[150px]">
        <span className="absolute top-1/2 right-0 left-0 h-0.5 bg-muted/40" />
        {aStops.map((i) => (
          <span key={i} className={`absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full ${i / 5 <= nPos ? "bg-accent" : "bg-surface"}`} style={{ left: `${i * 20}%` }} />
        ))}
        <span className="absolute -top-1 right-0 rounded bg-[#2f6fe4]/30 px-1.5 text-[10px] font-semibold text-[#7fa6ff]">sea</span>
        <CamelIcon width="22" height="22" className="absolute top-[38%] -translate-x-1/2 -translate-y-full text-fg" style={{ left: `${nPos * 100}%` }} />
      </div>
      <Card nTop={270}>
        <span className="text-muted">Stage {1 + Math.floor(nPos * 5)} of 6</span>
        <b className="block text-[13px]">Cross the river: sum under 48</b>
      </Card>
    </>
  );
}

// ---- Timer and scrambles ----

function TimerOnlyScene() {
  const nT = useLoop(4200, 3300);
  const bHold = between(nT, 300, 1300);
  const nRun = nT < 1300 ? 0 : Math.min(nT, 3000) - 1300;
  return (
    <>
      <ToolTop icon={TimerIcon} sName="Timer Only" />
      <Time sText={fmtSeconds(nRun * 4)} sColor={bHold ? (nT < 800 ? C_RED : C_GREEN) : undefined} nTop={180} nSize={44} />
      <Finger nX={140} nY={290} bOn={bHold} bHold />
      <Finger nX={140} nY={290} bOn={between(nT, 3000, 3250)} />
      <Label nX={96} nY={320} bOn={nT >= 3100} sColor="var(--color-muted)">
        not saved anywhere
      </Label>
    </>
  );
}

const A_BIG_SCRAMBLES = ["D2 L B R U' F U F' D2 B2 U2 D' L2 U' F2 L2 F2 L2 U B' U2", "R2 D' F2 U L2 B2 D R2 U' L' B D2 F' R' U2 F' L' D' R2"];

function ScrambleOnlyScene() {
  const nT = useLoop(3600, 1000);
  const nIndex = nT >= 1800 ? 1 : 0;
  return (
    <>
      <ToolTop icon={CubeIcon} sName="Scramble Only" extra="3x3" />
      <p className="absolute inset-x-6 top-[150px] text-center font-mono text-[17px] leading-snug font-bold" style={{ opacity: between(nT, 1650, 1900) ? 0.2 : 1 }}>
        {A_BIG_SCRAMBLES[nIndex]}
      </p>
      <Finger nX={140} nY={320} bOn={between(nT, 1500, 1800)} />
      <Label nX={96} nY={350} bOn={between(nT, 1500, 2600)} sColor="var(--color-muted)">
        tap: next scramble
      </Label>
    </>
  );
}

function GeneratorScene() {
  const nT = useLoop(4800, 3800);
  const nFill = seg(nT, 1400, 2400);
  const bDone = nT >= 2500;
  return (
    <>
      <ToolTop icon={StackIcon} sName="Scramble Generator" extra="3x3" />
      <span className="absolute inset-x-3 top-[50px] flex gap-2">
        <span className="flex h-8 flex-1 items-center rounded-lg bg-surface px-2 text-[12px] font-semibold">{typed("12", nT, 300, 700) || <span className="text-muted">Number of Scrambles...</span>}</span>
        <Button bPressed={between(nT, 1000, 1300)}>Generate</Button>
      </span>
      {nT >= 1300 && !bDone && (
        <span className="absolute inset-x-3 top-[100px] h-1.5 rounded-full bg-surface">
          <span className="block h-full rounded-full bg-accent" style={{ width: `${nFill * 100}%` }} />
        </span>
      )}
      {bDone && (
        <>
          <span className="absolute top-[98px] left-3 text-[12px] font-semibold text-accent-text">Success!</span>
          <span className="absolute top-[92px] right-3 flex items-center gap-1 rounded-lg bg-surface px-2.5 py-1.5 text-[11px] font-semibold text-accent-text">
            <ShareIcon width="12" height="12" />
            Share
          </span>
          <div className="absolute inset-x-3 top-[130px] flex flex-col gap-1 font-mono text-[10px] text-muted">
            {["R2 U' F2 D L2 B2 U2 R' F D2", "F' L2 U B2 R2 D' F2 U2 L' B", "D2 B' R2 U F2 L' D R2 B2 U'", "L U2 F' R2 D B2 U' L2 F R", "B2 D' L2 F U2 R' D2 B L' U2", "U F2 R' D2 L B2 U' F2 R2 D'"].map((s, i) => (
              <span key={s} className="rounded-md bg-surface px-2 py-1.5">
                <b className="mr-1.5 text-fg">{i + 1}.</b>
                {s}
              </span>
            ))}
          </div>
        </>
      )}
      <Finger nX={236} nY={66} bOn={between(nT, 900, 1300)} />
    </>
  );
}

function CalculatorScene() {
  const nT = useLoop(5200, 4200);
  const d = useDp();
  const aTimes = ["11.482", "12.031", "DNF", "10.874", "11.953"];
  const nShown = Math.min(5, Math.floor(seg(nT, 300, 3000) * 5.99));
  return (
    <>
      <ToolTop icon={FunctionIcon} sName="Calculator" extra="Average 5" />
      <div className="absolute inset-x-6 top-[52px] flex flex-col gap-1.5 rounded-xl bg-surface p-2.5">
        {aTimes.map((s, i) => (
          <span key={i} className="flex justify-between text-[12px]">
            <span className="text-muted">Solve {i + 1}</span>
            <span className={`font-mono font-semibold ${s === "DNF" ? "text-holding" : ""}`}>{i < nShown ? d(s) : ""}</span>
          </span>
        ))}
      </div>
      <div className="absolute inset-x-6 top-[200px] rounded-xl bg-surface p-3 text-center" style={{ opacity: seg(nT, 3200, 3500) }}>
        <span className="text-[12px] text-muted">Average of 5</span>
        <b className="block font-mono text-[28px]">{d("11.822")}</b>
        <span className="text-[11px] text-muted">
          ({d("10.874")}) and (DNF) left out
        </span>
      </div>
    </>
  );
}

const M_TOOL_SCENES: Record<ToolSceneId, () => ReactNode> = {
  algsPick: AlgsPickScene,
  algsTrain: AlgsTrainScene,
  algsOnce: AlgsOnceScene,
  algsOwn: AlgsOwnScene,
  solverSteps: SolverStepsScene,
  solverColours: SolverColoursScene,
  goalsSet: GoalsSetScene,
  goalsReach: GoalsReachScene,
  fmcConnect: FmcConnectScene,
  fmcSolve: FmcSolveScene,
  battleRoom: BattleRoomScene,
  battleRound: BattleRoundScene,
  battleTogether: BattleTogetherScene,
  versusSetup: VersusSetupScene,
  versusRace: VersusRaceScene,
  prestigeRoom: PrestigeRoomScene,
  prestigeRounding: PrestigeRoundingScene,
  prestigeStory: PrestigeStoryScene,
  timerOnly: TimerOnlyScene,
  scrambleOnly: ScrambleOnlyScene,
  generator: GeneratorScene,
  calculator: CalculatorScene,
};

function isToolScene(scene: SceneId): scene is ToolSceneId {
  return scene in M_TOOL_SCENES;
}

/** Any tutorial scene: the timer scenes from scenes.tsx, the tool scenes from here. */
export function AnyScene({ scene, bStatic = false }: { scene: SceneId; bStatic?: boolean }) {
  if (!isToolScene(scene)) return <Scene scene={scene} bStatic={bStatic} />;
  const Content = M_TOOL_SCENES[scene];
  return (
    <Screen>
      <Content />
    </Screen>
  );
}
