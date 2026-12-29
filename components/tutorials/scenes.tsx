"use client";
import { createContext, useContext, useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { ChartIcon, CloudUpIcon, GearIcon, HourglassIcon, ListIcon, MoonStarsIcon, TimerIcon } from "@/components/Icons";
import type { SceneId, ToolSceneId } from "@/lib/tutorials/content";

/** Size of a scene: a small timer screen drawn with the app's own colours (no GIFs: sharp, themed, tiny). */
export const N_SCENE_W = 280;
export const N_SCENE_H = 420;

const S_SCRAMBLE_A = "R2 U' F2 D L2 B2 U2 R' F D2 L' U B2 R2";
const S_SCRAMBLE_B = "F' L2 U B2 R2 D' F2 U2 L' B R2 D2 F";

function prefersReducedMotion(): boolean {
  return typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** Thumbnails show the still frame only. */
const StaticContext = createContext(false);

/** The "Times Displayed To" setting; times in the scenes are written with 3 decimals. */
export const DpContext = createContext<2 | 3>(3);

/** Cuts the 3-decimal times in a text to the setting (singles are truncated, as in the app). */
export function useDp(): (sText: string) => string {
  const nDp = useContext(DpContext);
  return (sText) => (nDp === 3 ? sText : sText.replace(/(\d\.\d\d)\d(?!\d)/g, "$1"));
}

/** Time inside a looping animation of nPeriodMs; with reduced motion (or a thumbnail) the scene stays at nStillMs. */
function useLoop(nPeriodMs: number, nStillMs: number): number {
  const bStatic = useContext(StaticContext);
  const [nT, setT] = useState(nStillMs);
  useEffect(() => {
    if (bStatic || prefersReducedMotion()) return;
    const nStart = performance.now();
    let nFrame = requestAnimationFrame(function step(nNow) {
      setT((nNow - nStart) % nPeriodMs);
      nFrame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(nFrame);
  }, [nPeriodMs, bStatic]);
  return nT;
}

/** 0 before nFrom, 1 after nTo, linear in between. */
function seg(nT: number, nFrom: number, nTo: number): number {
  return Math.min(1, Math.max(0, (nT - nFrom) / (nTo - nFrom)));
}

const between = (nT: number, nFrom: number, nTo: number) => nT >= nFrom && nT < nTo;

/** A fingertip: a soft white dot, with a ring while it holds. */
function Finger({ nX, nY, bOn, bHold = false, nSize = 30 }: { nX: number; nY: number; bOn: boolean; bHold?: boolean; nSize?: number }) {
  return (
    <span
      aria-hidden="true"
      className="pointer-events-none absolute rounded-full bg-white/85 transition-opacity duration-150"
      style={{
        left: nX - nSize / 2,
        top: nY - nSize / 2,
        width: nSize,
        height: nSize,
        opacity: bOn ? 1 : 0,
        boxShadow: bHold ? "0 0 0 6px rgb(255 255 255 / .25), 0 0 0 13px rgb(255 255 255 / .1)" : "0 0 0 6px rgb(255 255 255 / .22)",
      }}
    />
  );
}

function Label({ nX, nY, children, sColor = "var(--color-fg)", bOn = true }: { nX: number; nY: number; children: ReactNode; sColor?: string; bOn?: boolean }) {
  return (
    <span className="absolute text-[12px] font-semibold whitespace-nowrap transition-opacity duration-200" style={{ left: nX, top: nY, color: sColor, opacity: bOn ? 1 : 0 }}>
      {children}
    </span>
  );
}

export function Pill({ sName = "3x3 Daily" }: { sName?: string }) {
  return (
    <span className="absolute top-3 left-3 flex items-center gap-1.5 rounded-[10px] bg-surface py-1 pr-2.5 pl-1 text-[12px] font-semibold">
      <span className="h-4 w-4 rounded bg-accent" />
      {sName}
    </span>
  );
}

export function Scramble({ sText = S_SCRAMBLE_A, style }: { sText?: string; style?: CSSProperties }) {
  return (
    <p className="absolute inset-x-5 top-[52px] text-center text-[14px] leading-snug font-medium transition-opacity duration-300" style={style}>
      {sText}
    </p>
  );
}

export function Time({ sText, sColor = "var(--color-fg)", nSize = 40, nTop = 160, style }: { sText: string; sColor?: string; nSize?: number; nTop?: number; style?: CSSProperties }) {
  const d = useDp();
  return (
    <span className="absolute inset-x-0 text-center font-mono font-bold tabular-nums" style={{ top: nTop, fontSize: nSize, color: sColor, ...style }}>
      {d(sText)}
    </span>
  );
}

function Stats() {
  const d = useDp();
  const aCells: [string, string][] = [
    ["ao5", "11.421"],
    ["ao12", "11.873"],
    ["ao100", "12.302"],
    ["mean", "12.414"],
  ];
  return (
    <div className="absolute inset-x-2.5 bottom-[46px] flex h-[84px] gap-2">
      <div className="flex-[0_0_46%] rounded-xl bg-surface" />
      <div className="grid flex-1 grid-cols-2 gap-1 rounded-xl bg-surface p-2">
        {aCells.map(([sLabel, sValue]) => (
          <div key={sLabel} className="text-[9px] font-bold text-muted uppercase">
            {sLabel}
            <b className="block font-mono text-[13px] text-fg">{d(sValue)}</b>
          </div>
        ))}
      </div>
    </div>
  );
}

const A_TABS = [TimerIcon, HourglassIcon, ChartIcon, ListIcon, GearIcon];

/** The tab bar; nActive is filled, nPressed shows a held tab. */
export function Tabs({ nActive = 0 }: { nActive?: number }) {
  return (
    <div className="absolute inset-x-2 bottom-1.5 flex h-[34px] items-center justify-around rounded-lg bg-surface">
      {A_TABS.map((Icon, i) => (
        <Icon key={i} width="18" height="18" bFilled={i === nActive} className={i === nActive ? "text-fg" : "text-muted"} />
      ))}
    </div>
  );
}

/** Centre x of tab i in a scene. */
export const tabX = (i: number) => 8 + ((N_SCENE_W - 16) / 5) * (i + 0.5);

export function Screen({ children, sLabel }: { children: ReactNode; sLabel?: string }) {
  return (
    <div
      role={sLabel ? "img" : undefined}
      aria-label={sLabel}
      className="relative mx-auto overflow-hidden rounded-[22px] border border-fg/15 bg-bg text-fg select-none"
      style={{ width: N_SCENE_W, height: N_SCENE_H }}
    >
      {children}
    </div>
  );
}

function TimerScreenScene({ children, sTime, sTimeColor, sPill, sScramble, bStats = true, scrambleStyle, timeStyle }: {
  children?: ReactNode;
  sTime: string;
  sTimeColor?: string;
  sPill?: string;
  sScramble?: string;
  bStats?: boolean;
  scrambleStyle?: CSSProperties;
  timeStyle?: CSSProperties;
}) {
  return (
    <>
      <Pill sName={sPill} />
      <Scramble sText={sScramble} style={scrambleStyle} />
      <Time sText={sTime} sColor={sTimeColor} style={timeStyle} />
      {bStats && <Stats />}
      <Tabs />
      {children}
    </>
  );
}

const C_RED = "var(--color-holding)";
const C_GREEN = "var(--color-ready)";

export const fmtSeconds = (nMs: number) => (Math.max(0, nMs) / 1000).toFixed(3);

function PenaltyBar({ bPlay = false, sHighlight }: { bPlay?: boolean; sHighlight?: string }) {
  const aItems = ["+2", "DNF", "OK", ...(bPlay ? ["play"] : [])];
  return (
    <div className="absolute inset-x-7 top-[226px] flex h-10 items-center justify-around rounded-full bg-surface text-[13px] font-bold">
      {aItems.map((s) => (
        <span key={s} className={s === "play" ? "text-accent-text" : s === sHighlight ? "text-accent-text" : ""}>
          {s === "play" ? "\u25B6" : s}
        </span>
      ))}
      <span className="h-5 w-px bg-muted/40" />
      <span>+</span>
    </div>
  );
}

// ---- Basics ----

function StartScene() {
  const nT = useLoop(4200, 2000);
  const bHold = between(nT, 300, 1300);
  const nRun = nT < 1300 ? 0 : Math.min(nT, 3000) - 1300;
  const sColor = bHold ? (nT < 800 ? C_RED : C_GREEN) : "var(--color-fg)";
  const sTime = fmtSeconds(nRun * 4);
  return (
    <TimerScreenScene sTime={sTime} sTimeColor={sColor} timeStyle={{ opacity: 1 }}>
      <Finger nX={110} nY={244} bOn={bHold} bHold />
      <Label nX={134} nY={236} sColor={C_GREEN} bOn={bHold && nT >= 800}>hold until green</Label>
      <Finger nX={170} nY={244} bOn={between(nT, 3000, 3250)} />
      <Label nX={110} nY={270} bOn={between(nT, 1300, 3000)} sColor="var(--color-muted)">let go: it runs</Label>
      <Label nX={120} nY={270} bOn={nT >= 3000} sColor="var(--color-muted)">tap: stop</Label>
    </TimerScreenScene>
  );
}

function InspectionScene() {
  const nT = useLoop(4200, 2400);
  const nLeft = nT < 400 ? 15 : Math.max(4, 15 - Math.floor((nT - 400) / 280));
  const nElapsed = 15 - nLeft;
  const sColor = nElapsed >= 12 ? "var(--color-warn-12)" : nElapsed >= 8 ? "var(--color-warn-8)" : "var(--color-fg)";
  return (
    <TimerScreenScene sTime={nT < 400 ? "0.000" : String(nLeft)} sTimeColor={nT < 400 ? undefined : sColor}>
      {nT >= 400 && <span className="absolute inset-x-0 top-[218px] text-center text-[12px] text-muted">Cancel</span>}
      <Finger nX={110} nY={250} bOn={between(nT, 150, 400)} />
      <Label nX={134} nY={242} bOn={between(nT, 150, 1500)}>tap: 15 s start</Label>
      <Label nX={70} nY={262} bOn={nT >= 2600} sColor="var(--color-warn-8)">from 8 s yellow, 12 s orange</Label>
    </TimerScreenScene>
  );
}

function SwipeScene() {
  const nT = useLoop(4000, 650);
  const nLeft = seg(nT, 300, 800);
  const nRight = seg(nT, 2000, 2500);
  const bLeft = between(nT, 250, 1100);
  const bRight = between(nT, 1950, 2800);
  const bDeleted = nT >= 800;
  const nFx = bLeft ? 200 - nLeft * 130 : 90 + nRight * 130;
  return (
    <TimerScreenScene
      sTime={bDeleted ? "12.031" : "11.482"}
      sScramble={nT >= 2500 ? S_SCRAMBLE_B : S_SCRAMBLE_A}
      scrambleStyle={{ opacity: between(nT, 2300, 2600) ? 0.2 : 1 }}
      timeStyle={{ opacity: bDeleted ? seg(nT, 900, 1200) : 1 - nLeft * 0.75 }}
    >
      <Finger nX={nFx} nY={250} bOn={bLeft || bRight} />
      <Label nX={22} nY={272} sColor={C_RED} bOn={between(nT, 300, 1300)}>delete</Label>
      <Label nX={176} nY={272} sColor={C_GREEN} bOn={between(nT, 2000, 3000)}>new scramble</Label>
    </TimerScreenScene>
  );
}

function PenaltyScene() {
  const nT = useLoop(4600, 1500);
  const nDown = seg(nT, 300, 750);
  const bBar = between(nT, 750, 2200);
  const sTime = nT >= 3000 ? "DNF" : nT >= 1600 ? "13.482+" : "11.482";
  return (
    <TimerScreenScene sTime={sTime} bStats={false}>
      {bBar && <PenaltyBar sHighlight={nT >= 1600 ? "+2" : undefined} />}
      <Finger nX={140} nY={130 + nDown * 70} bOn={between(nT, 250, 800)} />
      <Label nX={160} nY={140} bOn={between(nT, 250, 900)}>swipe down</Label>
      <Finger nX={80} nY={246} bOn={between(nT, 1350, 1600)} />
      <Finger nX={124} nY={300} bOn={between(nT, 2800, 3050)} nSize={24} />
      <Finger nX={158} nY={300} bOn={between(nT, 2800, 3050)} nSize={24} />
      <Label nX={88} nY={322} bOn={between(nT, 2700, 4200)}>two fingers: DNF</Label>
    </TimerScreenScene>
  );
}

function ScrambleScene() {
  const nT = useLoop(4400, 1800);
  const bMenu = between(nT, 1000, 2500);
  const bOld = nT >= 3200;
  return (
    <TimerScreenScene sTime="0.000" sScramble={bOld ? S_SCRAMBLE_B : S_SCRAMBLE_A} scrambleStyle={{ opacity: between(nT, 3000, 3200) ? 0.2 : 1 }}>
      {bOld && <span className="absolute top-[40px] left-5 rounded-full bg-accent px-2 text-[10px] font-bold text-white">Last</span>}
      {bMenu && (
        <div className="absolute top-[100px] left-[50px] min-w-[150px] rounded-xl bg-surface text-[12px] shadow-[0_8px_30px_rgba(0,0,0,.6)]">
          <div className="border-b border-fg/10 px-3 py-2">Copy Scramble</div>
          <div className="px-3 py-2">Lock Scramble</div>
        </div>
      )}
      <Finger nX={210} nY={84} bOn={between(nT, 300, 1300)} bHold />
      <Label nX={186} nY={108} bOn={between(nT, 300, 1000)}>hold</Label>
      <Finger nX={220 - seg(nT, 2700, 3200) * 140} nY={78} bOn={between(nT, 2650, 3300)} />
      <Label nX={60} nY={112} bOn={between(nT, 2700, 4000)} sColor="var(--color-muted)">swipe: earlier scrambles</Label>
    </TimerScreenScene>
  );
}

const A_QS: readonly string[] = ["3x3 Daily", "OH", "3BLD", "Megaminx", "2x2", "Comp sim"];

/** The session quick switch: tiles above the Sessions tab (shared with the practice field). */
export function QuickSwitchTiles({ sActive, onPick }: { sActive: string; onPick?: (s: string) => void }) {
  return (
    <div className="absolute inset-x-8 bottom-[48px] grid grid-cols-3 gap-1.5 rounded-[14px] bg-surface p-1.5 shadow-[0_8px_30px_rgba(0,0,0,.45)]">
      {A_QS.map((s) => {
        const children = (
          <>
            <span className={`mx-auto mb-1 block h-5 w-5 rounded ${s === sActive ? "bg-accent" : "bg-muted/50"}`} />
            {s}
          </>
        );
        const sClass = `block rounded-[9px] px-0.5 py-1.5 text-center text-[10px] font-semibold ${s === sActive ? "bg-fg/12" : ""}`;
        return onPick ? (
          <button key={s} type="button" data-session={s} className={sClass} onClick={() => onPick(s)}>
            {children}
          </button>
        ) : (
          <span key={s} className={sClass}>
            {children}
          </span>
        );
      })}
    </div>
  );
}

function SessionsScene() {
  const nT = useLoop(4000, 1500);
  const bOpen = between(nT, 900, 2100);
  const sPill = nT >= 2100 ? "OH" : "3x3 Daily";
  return (
    <>
      <TimerScreenScene sTime="0.000" sPill={sPill} />
      {bOpen && <div className="absolute inset-0 bg-black/35 backdrop-blur-[3px]" />}
      {bOpen && <QuickSwitchTiles sActive="3x3 Daily" />}
      <Finger nX={tabX(3)} nY={356} bOn={between(nT, 300, 1100)} bHold />
      <Label nX={62} nY={150} bOn={between(nT, 300, 1300)}>hold the Sessions tab</Label>
      <Finger nX={140} nY={258} bOn={between(nT, 1700, 1950)} />
    </>
  );
}

function TimesScene() {
  const nT = useLoop(4200, 2500);
  const d = useDp();
  const aTimes = ["11.482", "12.031", "10.874", "13.120", "11.953", "12.660", "DNF", "11.204", "12.413", "10.991", "11.732", "12.083"];
  const bDetail = between(nT, 500, 1300);
  const bMenu = between(nT, 2100, 3800);
  return (
    <>
      <span className="absolute top-3 left-3.5 text-[22px] font-extrabold">Times</span>
      <div className="absolute inset-x-3.5 top-[52px] flex justify-between text-[12px] font-bold">
        Today<span className="font-medium text-muted">12 solves &middot; {d("11.921")}</span>
      </div>
      <div className="absolute inset-x-3 top-[74px] grid grid-cols-4 gap-[5px]">
        {aTimes.map((s, i) => (
          <span key={i} className="relative flex h-10 items-center justify-center rounded-lg bg-surface font-mono text-[13px] font-bold">
            {i === 2 && <em className="absolute top-0.5 left-1.5 rounded bg-accent px-1 text-[8px] font-bold text-white not-italic">PR 1</em>}
            {d(s)}
          </span>
        ))}
      </div>
      {bDetail && (
        <div className="absolute inset-x-3 top-[160px] rounded-xl bg-surface p-3 text-[12px] shadow-[0_8px_30px_rgba(0,0,0,.6)]">
          <b className="font-mono text-[22px]">{d("12.660")}</b>
          <p className="text-muted">Faster than 42 % of your solves</p>
          <p className="mt-1">Comment, Redo scramble, Share</p>
        </div>
      )}
      {bMenu && (
        <div className="absolute top-[176px] left-[96px] min-w-[130px] rounded-xl bg-surface text-[12px] shadow-[0_8px_30px_rgba(0,0,0,.6)]">
          {["Copy", "Penalty", "Move To", "Delete"].map((s) => (
            <div key={s} className={`border-b border-fg/10 px-3 py-2 last:border-0 ${s === "Delete" ? "text-holding" : ""}`}>
              {s}
            </div>
          ))}
        </div>
      )}
      <Finger nX={112} nY={140} bOn={between(nT, 250, 450)} />
      <Finger nX={112} nY={140} bOn={between(nT, 1500, 2300)} bHold />
      <Label nX={16} nY={300} bOn={nT < 1400}>tap: details</Label>
      <Label nX={16} nY={300} bOn={nT >= 1400}>hold: copy, penalty, move, delete</Label>
      <Tabs nActive={1} />
    </>
  );
}

function KeepScene() {
  const nT = useLoop(3600, 2200);
  const bSynced = nT >= 1200;
  return (
    <>
      <span className="absolute top-3 left-3.5 text-[22px] font-extrabold">Settings</span>
      <div className="absolute inset-x-3 top-[52px] flex items-center gap-3 rounded-xl bg-surface px-3 py-2.5">
        <span className="flex h-10 w-10 items-center justify-center rounded-full bg-muted/25 text-muted">
          <CloudUpIcon width="22" height="22" />
        </span>
        <span>
          <b className="block text-[14px]">WCA Sync</b>
          <small className={`text-[11px] ${bSynced ? "text-ready" : "text-muted"}`}>{bSynced ? "Synced" : "Back up your solves"}</small>
        </span>
      </div>
      <div className="absolute inset-x-3 top-[124px] rounded-xl bg-surface text-[14px]">
        {["General", "Appearance", "Export"].map((s) => (
          <div key={s} className="flex items-center gap-2.5 border-b border-fg/10 px-3 py-2.5 last:border-0">
            <span className="h-5 w-5 rounded-md bg-accent" />
            {s}
          </div>
        ))}
      </div>
      <Finger nX={230} nY={74} bOn={between(nT, 400, 700)} />
      <Label nX={16} nY={276} sColor="var(--color-muted)">Solves live on this device.</Label>
      <Label nX={16} nY={296} sColor="var(--color-muted)">Sync or export them, so a lost</Label>
      <Label nX={16} nY={316} sColor="var(--color-muted)">phone does not lose them.</Label>
      <Tabs nActive={4} />
    </>
  );
}

// ---- Advanced ----

function TypingScene() {
  const nT = useLoop(3600, 1700);
  const d = useDp();
  const sFull = "12.53";
  const sTyped = sFull.slice(0, Math.min(sFull.length, Math.floor(nT / 280)));
  const bDone = between(nT, 2000, 2300);
  const aKeys = ["1", "2", "3", "4", "5", "6", "7", "8", "9", ",", "0", "Done"];
  return (
    <>
      <Pill />
      <Scramble />
      <div className="absolute inset-x-10 top-[120px] h-12 border-b-2 border-accent text-center font-mono text-[32px] font-bold">
        {nT >= 2300 ? "" : sTyped}
        <span className="ml-0.5 inline-block h-7 w-0.5 bg-accent-text align-[-3px]" />
      </div>
      {nT >= 2300 && <span className="absolute inset-x-0 top-[180px] text-center text-[12px] text-ready">Saved: {d("12.530")}</span>}
      <div className="absolute inset-x-0 bottom-0 grid h-[160px] grid-cols-3 gap-1.5 bg-surface p-2">
        {aKeys.map((s) => (
          <span key={s} className={`flex items-center justify-center rounded-md text-[15px] font-semibold ${s === "Done" && bDone ? "bg-accent text-white" : "bg-muted/25"}`}>
            {s}
          </span>
        ))}
      </div>
    </>
  );
}

function MultiphaseScene() {
  const nT = useLoop(4400, 3200);
  const aTaps = [900, 1800, 2700];
  const nEnd = nT >= 2700 ? 2700 : nT;
  const aSplits = aTaps.filter((n) => nT >= n);
  const sTime = fmtSeconds((nEnd - 200) * 5);
  const d = useDp();
  return (
    <TimerScreenScene sTime={nT < 200 ? "0.000" : sTime} sScramble="PHASES: 3" bStats={false}>
      <div className="absolute inset-x-0 top-[220px] text-center font-mono text-[12px] leading-relaxed text-muted">
        {aSplits.map((n, i) => (
          <div key={n}>
            {i + 1}&nbsp;&nbsp;+{d(fmtSeconds((n - (i === 0 ? 200 : (aTaps[i - 1] ?? 0))) * 5))}
          </div>
        ))}
      </div>
      {aTaps.map((n) => (
        <Finger key={n} nX={230} nY={300} bOn={between(nT, n - 150, n + 100)} />
      ))}
      <Label nX={120} nY={330} bOn={nT < 2900}>tap = next phase</Label>
    </TimerScreenScene>
  );
}

function CompsimScene() {
  const nT = useLoop(4000, 2000);
  const nAttempt = 1 + Math.floor(nT / 1000);
  const d = useDp();
  const aTimes = ["11.921", "12.403", "11.312", "12.064"];
  return (
    <>
      <span className="absolute top-3 left-3 flex items-center gap-1.5 rounded-[10px] bg-surface py-1 pr-2.5 pl-1 text-[12px] font-semibold">
        <span className="h-4 w-4 rounded bg-accent" />
        Target {d("12.000")}
      </span>
      <Scramble />
      <Time sText={aTimes[nAttempt - 1] ?? "0.000"} />
      <span className="absolute inset-x-0 top-[218px] text-center text-[12px] text-muted">Attempt {nAttempt} of 5</span>
      <div className="absolute inset-x-2.5 bottom-[46px] grid h-[84px] grid-cols-2 gap-1 rounded-xl bg-surface p-2">
        {[
          ["BPA", nAttempt >= 4 ? "11.793" : "..."],
          ["WPA", nAttempt >= 4 ? "12.131" : "..."],
          ["To reach", nAttempt >= 4 ? "12.372" : "..."],
          ["Target", "12.000"],
        ].map(([sLabel, sValue]) => (
          <div key={sLabel} className="text-[9px] font-bold text-muted uppercase">
            {sLabel}
            <b className="block font-mono text-[13px] text-fg">{d(sValue ?? "")}</b>
          </div>
        ))}
      </div>
      <Tabs />
    </>
  );
}

function ResumeScene() {
  const nT = useLoop(5200, 1300);
  const bBar = between(nT, 700, 1500);
  const nCount = nT >= 1500 && nT < 3000 ? 3 - Math.floor((nT - 1500) / 500) : null;
  const nRunMs = 72_480 + (nT >= 3000 ? (Math.min(nT, 4600) - 3000) * 2 : 0);
  const sTime = nCount !== null ? String(nCount) : `1:${fmtSeconds(nRunMs - 60_000).padStart(6, "0")}`;
  return (
    <TimerScreenScene sTime={sTime} bStats={false}>
      {bBar && <PenaltyBar bPlay />}
      <Finger nX={140} nY={120 + seg(nT, 200, 650) * 70} bOn={between(nT, 150, 700)} />
      <Finger nX={182} nY={246} bOn={between(nT, 1150, 1450)} />
      <Label nX={78} nY={290} bOn={between(nT, 900, 3000)}>resume from the stopped time</Label>
    </TimerScreenScene>
  );
}

function SymbolsScene() {
  const nT = useLoop(4000, 1400);
  const nPop = seg(nT, 200, 500);
  const aBars = [4, -6, 3, -9, 7, -3, -5, 2, -8, 6, -4, -7];
  return (
    <TimerScreenScene sTime="9.874" bStats={false}>
      <span className="absolute top-[128px] left-1/2 rounded-full bg-accent px-2.5 py-0.5 text-[12px] font-extrabold whitespace-nowrap text-white" style={{ transform: `translateX(-50%) scale(${nPop})` }}>
        New PB: ao5 10.214
      </span>
      <div className="absolute inset-x-0 top-[208px] flex justify-center gap-2 text-[12px] font-extrabold" style={{ opacity: seg(nT, 600, 900) }}>
        <span className="rounded-full bg-accent px-2 text-white">PB 3!</span>
        <span className="rounded-full bg-warn-12/20 px-2 text-warn-12">6 in a row</span>
      </div>
      <div className="absolute inset-x-10 top-[254px] flex h-12 items-center gap-1">
        {aBars.map((n, i) => (
          <span
            key={i}
            className="flex-1 rounded-sm"
            style={{
              height: Math.abs(n) * 2.4 * seg(nT, 1000 + i * 60, 1300 + i * 60),
              background: n < 0 ? C_GREEN : C_RED,
              transform: `translateY(${n < 0 ? 1 : -1}px) translateY(${(n < 0 ? 1 : -1) * Math.abs(n) * 1.2 * seg(nT, 1000 + i * 60, 1300 + i * 60)}px)`,
            }}
          />
        ))}
      </div>
      <Label nX={22} nY={314} sColor="var(--color-muted)">green: faster than your mean</Label>
    </TimerScreenScene>
  );
}

function StatsScene() {
  const nT = useLoop(4000, 2000);
  const nSheet = seg(nT, 900, 1300);
  const d = useDp();
  return (
    <>
      <span className="absolute top-3 left-3.5 text-[22px] font-extrabold">Stats</span>
      <div className="absolute inset-x-3 top-[52px] rounded-xl bg-surface px-3 py-2">
        <small className="text-[10px] font-bold text-muted uppercase">ao12</small>
        <b className="block font-mono text-[26px]">{d("11.873")}</b>
      </div>
      <div className="absolute inset-x-3 top-[132px] grid grid-cols-[repeat(14,1fr)] gap-[3px]">
        {Array.from({ length: 42 }, (_, i) => (
          <span key={i} className="aspect-square rounded-[2px] bg-ready" style={{ opacity: [0.15, 0.35, 0.6, 1][(i * 7 + (i % 5)) % 4] }} />
        ))}
      </div>
      <Label nX={16} nY={232} sColor="var(--color-muted)">daily stats and streaks</Label>
      {nSheet > 0 && (
        <div className="absolute inset-x-0 bottom-0 h-[220px] rounded-t-2xl bg-surface p-3 text-[12px]" style={{ transform: `translateY(${(1 - nSheet) * 220}px)` }}>
          <b className="text-[14px]">Average of 12: {d("11.873")}</b>
          <div className="mt-2 grid grid-cols-4 gap-1 font-mono">
            {["11.482", "(10.874)", "12.031", "11.953", "12.413", "(13.120)", "11.204", "12.660", "10.991", "11.732", "12.083", "11.921"].map((s, i) => (
              <span key={i} className={s.startsWith("(") ? "text-muted" : ""}>
                {d(s)}
              </span>
            ))}
          </div>
        </div>
      )}
      <Finger nX={200} nY={84} bOn={between(nT, 500, 800)} />
      <Tabs nActive={2} />
    </>
  );
}

function ZenScene() {
  const nT = useLoop(4000, 2400);
  const nFade = seg(nT, 800, 1200);
  return (
    <>
      <div style={{ opacity: 1 - nFade }}>
        <Pill />
        <Scramble />
        <Stats />
        <Tabs />
        <MoonStarsIcon width="20" height="20" className="absolute top-3.5 right-4 text-muted" />
      </div>
      <Time sText="11.482" nSize={44} style={{ backgroundImage: "linear-gradient(90deg, var(--color-gradient-from), var(--color-gradient-to))", WebkitBackgroundClip: "text", backgroundClip: "text", color: "transparent" }} />
      <Finger nX={252} nY={24} bOn={between(nT, 500, 800)} />
      <div className="absolute inset-x-5 top-[262px] flex gap-2" style={{ opacity: nFade }}>
        {["#91b0ff,#365deb", "#ffb36b,#e8572c", "#7fe0b0,#1f9a6a", "#ff9bb8,#d63f6c"].map((s) => (
          <span key={s} className="h-5 flex-1 rounded-md" style={{ background: `linear-gradient(90deg,${s})` }} />
        ))}
      </div>
      <Label nX={20} nY={296} bOn={nFade > 0} sColor="var(--color-muted)">gradient, fonts, background image</Label>
    </>
  );
}

function BluetoothScene() {
  const nT = useLoop(4400, 2200);
  const bHands = between(nT, 300, 1300);
  const nRun = nT < 1300 ? 0 : (Math.min(nT, 3200) - 1300) * 5;
  const sTime = fmtSeconds(nRun);
  const d = useDp();
  return (
    <TimerScreenScene sTime={sTime} sTimeColor={bHands ? (nT < 800 ? C_RED : C_GREEN) : undefined} bStats={false}>
      <span className="absolute top-3.5 right-4 h-5 w-3.5 rounded-[3px] border-2 border-accent-text" />
      <div className="absolute inset-x-8 top-[236px] flex h-10 items-center justify-between rounded-2xl bg-surface px-1.5">
        <span className="h-6 w-14 rounded-full bg-muted/30" />
        <span className="font-mono text-[13px] font-bold text-ready">{d(sTime)}</span>
        <span className="h-6 w-14 rounded-full bg-muted/30" />
      </div>
      <Finger nX={66} nY={256} bOn={bHands || between(nT, 3200, 3400)} nSize={26} />
      <Finger nX={214} nY={256} bOn={bHands || between(nT, 3200, 3400)} nSize={26} />
      <Label nX={52} nY={296} sColor="var(--color-muted)">GAN timer or smart cube</Label>
    </TimerScreenScene>
  );
}

function DataScene() {
  const nT = useLoop(4000, 2600);
  const bMenu = between(nT, 2100, 3800);
  return (
    <>
      <span className="absolute top-3 left-3.5 text-[22px] font-extrabold">Export</span>
      <div className="absolute inset-x-3 top-[52px] rounded-xl bg-surface text-[13px]">
        {[
          ["CSV, spreadsheet", "bg-ready"],
          ["csTimer", "bg-warn-12"],
          ["Timeroni backup", "bg-accent"],
        ].map(([s, sBg]) => (
          <div key={s} className="flex items-center gap-2.5 border-b border-fg/10 px-3 py-2.5 last:border-0">
            <span className={`h-5 w-5 rounded-md ${sBg}`} />
            {s}
          </div>
        ))}
      </div>
      <div className="absolute top-[200px] left-[30px] flex h-14 w-14 items-center justify-center rounded-2xl bg-accent font-mono text-[20px] font-bold text-white">T</div>
      {bMenu && (
        <div className="absolute top-[200px] left-[96px] min-w-[150px] rounded-xl bg-surface text-[12px] shadow-[0_8px_30px_rgba(0,0,0,.6)]">
          {["3x3 Daily", "OH", "Cube Battle"].map((s) => (
            <div key={s} className="border-b border-fg/10 px-3 py-2 last:border-0">
              {s}
            </div>
          ))}
        </div>
      )}
      <Finger nX={58} nY={228} bOn={between(nT, 1500, 2300)} bHold />
      <Label nX={16} nY={316} sColor="var(--color-muted)">Android: hold the app icon</Label>
    </>
  );
}

/** Three 3x3 sessions slide into one. */
function MergeScene() {
  const nT = useLoop(4400, 900);
  const nJoin = seg(nT, 1500, 2300);
  const bMerged = nT >= 2300;
  const aRows: [string, string][] = [
    ["3x3", bMerged ? "7.4k" : "4.8k"],
    ["3x3 csTimer", "2.1k"],
    ["3x3 old timer", "512"],
  ];
  return (
    <>
      <span className="absolute top-3 left-3.5 text-[22px] font-extrabold">Sessions</span>
      {aRows.map(([sName, sCount], i) => (
        <div
          key={sName}
          className="absolute inset-x-3 flex h-11 items-center gap-2.5 rounded-xl bg-surface px-3 text-[13px] font-semibold"
          style={{ top: 56 + i * 50 * (1 - nJoin), zIndex: 3 - i, opacity: i > 0 && bMerged ? 0 : 1, boxShadow: i === 0 && between(nT, 2300, 3000) ? "0 0 0 2px var(--color-accent)" : undefined }}
        >
          <span className="h-4 w-4 rounded bg-accent" />
          <span className="flex-1">{sName}</span>
          <span className="rounded-[5px] bg-surface-2 px-1.5 text-[11px] font-medium text-muted tabular-nums">{sCount}</span>
        </div>
      ))}
      <span className="absolute inset-x-0 top-[222px] text-center text-[13px] font-semibold text-accent-text transition-opacity duration-200" style={{ opacity: bMerged ? 0 : 1 }}>
        Merge Sessions
      </span>
      <Finger nX={140} nY={232} bOn={between(nT, 900, 1400)} />
      <Tabs nActive={3} />
    </>
  );
}

const M_SCENES: Record<Exclude<SceneId, ToolSceneId>, () => ReactNode> = {
  start: StartScene,
  inspection: InspectionScene,
  swipe: SwipeScene,
  penalty: PenaltyScene,
  scramble: ScrambleScene,
  sessions: SessionsScene,
  times: TimesScene,
  keep: KeepScene,
  typing: TypingScene,
  multiphase: MultiphaseScene,
  compsim: CompsimScene,
  resume: ResumeScene,
  symbols: SymbolsScene,
  stats: StatsScene,
  zen: ZenScene,
  bluetooth: BluetoothScene,
  data: DataScene,
  merge: MergeScene,
};

/** The animated picture of a card (decorative: the card's text says the same). */
export function Scene({ scene, bStatic = false }: { scene: Exclude<SceneId, ToolSceneId>; bStatic?: boolean }) {
  const Content = M_SCENES[scene];
  return (
    <StaticContext value={bStatic}>
      <Screen>
        <Content />
      </Screen>
    </StaticContext>
  );
}
