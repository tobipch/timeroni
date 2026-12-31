"use client";
import Link from "next/link";
import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { BattleIcon, CamelIcon, ChevronLeftIcon, ChevronRightIcon, CrownSolidIcon, CubeIcon, FunctionIcon, GridIcon, HeartIcon, PlaygroundIcon, SmartCubeIcon, SolverIcon, StackIcon, TargetIcon, TimerIcon, VersusIcon } from "@/components/Icons";
import { loadTrainer } from "@/lib/algs/trainer";
import { S_BATTLE_KEY } from "@/lib/battle/client";
import { dueCount, learnDay } from "@/lib/algs/learn";
import { loadProgress } from "@/lib/goals/client";
import { M_PLAY_KEY } from "@/lib/play/storageKey";
import { S_PRESTIGE_KEY } from "@/lib/prestige/client";
import { getSettings, usePrecision } from "@/lib/settings/settings";
import { formatAverageMs, type TimePrecision } from "@/lib/timer/time";
import { algTrainerStatus, goalsStatus, storedRoom, versusStatus } from "@/lib/tools/status";
import { getAccount, getServerAccount, subscribeAccount } from "@/lib/sync/client";
import { weeklyTileText } from "@/lib/weekly/client";
import { openVersusSession, useVersus } from "@/lib/versus/store";
import dynamic from "next/dynamic";
import { PageMain } from "@/components/shell/PageMain";
import { replaceHash, useHashView } from "@/components/useHashView";

/*
 * Each tool is its own chunk, loaded when it is opened: the list itself stays small (Manchester
 * Prestige alone is ~60 KB gzip). The chunks are still precached by the service worker, so tools
 * open offline too.
 */
const TimerOnlyTool = dynamic(() => import("@/components/tools/TimerOnlyTool").then((m) => m.TimerOnlyTool));
const ScrambleOnlyTool = dynamic(() => import("@/components/tools/ScrambleOnlyTool").then((m) => m.ScrambleOnlyTool));
const ScrambleGeneratorTool = dynamic(() => import("@/components/tools/ScrambleGeneratorTool").then((m) => m.ScrambleGeneratorTool));
const CalculatorTool = dynamic(() => import("@/components/tools/CalculatorTool").then((m) => m.CalculatorTool));
const GoalsTool = dynamic(() => import("@/components/tools/goals/GoalsTool").then((m) => m.GoalsTool));
const SolverTool = dynamic(() => import("@/components/tools/solver/SolverTool").then((m) => m.SolverTool));
const LinearFmcTool = dynamic(() => import("@/components/tools/LinearFmcTool").then((m) => m.LinearFmcTool));
const AlgTrainerTool = dynamic(() => import("@/components/tools/algs/AlgTrainerTool").then((m) => m.AlgTrainerTool));
const VersusTool = dynamic(() => import("@/components/tools/versus/VersusTool").then((m) => m.VersusTool));
const BattleTool = dynamic(() => import("@/components/tools/battle/BattleTool").then((m) => m.BattleTool));
const PlayTool = dynamic(() => import("@/components/tools/play/PlayTool").then((m) => m.PlayTool));
const WeeklyTool = dynamic(() => import("@/components/tools/weekly/WeeklyTool").then((m) => m.WeeklyTool));
const PrestigeTool = dynamic(() => import("@/components/tools/prestige/PrestigeTool").then((m) => m.PrestigeTool));

type ToolId = "weekly" | "timer" | "scramble" | "generator" | "calculator" | "goals" | "solver" | "algs" | "linearfmc" | "versus" | "battle" | "prestige" | "playground" | "royale";

interface Tool {
  id: ToolId;
  sName: string;
  icon: ReactNode;
  /** A few words; the tile shows the live state instead when there is one. */
  sDesc: string;
  /** Both columns. */
  bWide?: boolean;
}

const N_ICON = 22;

/** Grouped by purpose (user decision 2026-12-17: tiles in two columns, live state in the second line). */
const A_GROUPS: { sTitle: string; aTools: Tool[] }[] = [
  {
    sTitle: "Practice",
    aTools: [
      { id: "algs", sName: "Alg Trainer", icon: <GridIcon width={N_ICON} height={N_ICON} />, sDesc: "PLL, OLL, ZBLL and more" },
      { id: "solver", sName: "Solver", icon: <SolverIcon width={N_ICON} height={N_ICON} />, sDesc: "Cross, XCross, FTO center" },
      { id: "goals", sName: "Goals", icon: <TargetIcon width={N_ICON} height={N_ICON} />, sDesc: "Daily goals" },
      { id: "linearfmc", sName: "Linear FMC", icon: <SmartCubeIcon width={N_ICON} height={N_ICON} />, sDesc: "Fewest moves, smart cube" },
    ],
  },
  {
    sTitle: "With friends",
    aTools: [
      { id: "playground", sName: "Playground", icon: <PlaygroundIcon width={N_ICON} height={N_ICON} />, sDesc: "Cube together, race, share PBs", bWide: true },
      { id: "royale", sName: "Battle royale", icon: <HeartIcon width={N_ICON} height={N_ICON} />, sDesc: "Last one standing" },
      { id: "battle", sName: "Cube Battle", icon: <BattleIcon width={N_ICON} height={N_ICON} />, sDesc: "Each on their own phone" },
      { id: "versus", sName: "Versus", icon: <VersusIcon width={N_ICON} height={N_ICON} />, sDesc: "2 to 4 on one device" },
      { id: "prestige", sName: "Manchester Prestige", icon: <CamelIcon width={N_ICON} height={N_ICON} />, sDesc: "One sum for the group" },
    ],
  },
  {
    sTitle: "Timer and scrambles",
    aTools: [
      { id: "timer", sName: "Timer Only", icon: <TimerIcon width={N_ICON} height={N_ICON} />, sDesc: "No scramble, not saved" },
      { id: "scramble", sName: "Scramble Only", icon: <CubeIcon width={N_ICON} height={N_ICON} />, sDesc: "One at a time, no timer" },
      { id: "generator", sName: "Scramble Generator", icon: <StackIcon width={N_ICON} height={N_ICON} />, sDesc: "Many scrambles at once" },
      { id: "calculator", sName: "Calculator", icon: <FunctionIcon width={N_ICON} height={N_ICON} />, sDesc: "Average and mean" },
    ],
  },
];
const A_TOOLS = A_GROUPS.flatMap((g) => g.aTools);
const A_TOOL_IDS: readonly ToolId[] = ["weekly", ...A_TOOLS.map((t) => t.id)];

function readStorage(sKey: string): string | null {
  try {
    return localStorage.getItem(sKey);
  } catch (error) {
    // Storage blocked (private mode): the tile shows its description.
    console.warn("Tools: storage not readable", error);
    return null;
  }
}

/** The live lines of the tiles (device state; Goals from today's solves), read again whenever the list shows. */
function useLiveStatus(nDp: TimePrecision, bListShown: boolean): { mText: Partial<Record<ToolId, string>>; sVersusId: string | null } {
  const [mText, setText] = useState<Partial<Record<ToolId, string>>>({});
  const versus = useVersus();
  const versusNow = versusStatus(versus.aSessions);

  useEffect(() => {
    if (!bListShown) return;
    const mNext: Partial<Record<ToolId, string>> = {};
    const algs = algTrainerStatus(loadTrainer());
    if (algs) mNext.algs = `${algs.sSet} \u00b7 mean ${formatAverageMs(algs.nMeanMs, nDp)}`;
    // Learn mode: cases that are due are more useful than the mean.
    const nDue = dueCount(getSettings().algLearn, learnDay(Date.now(), getSettings().nDayStartHour));
    if (nDue > 0) mNext.algs = `${nDue} ${nDue === 1 ? "case" : "cases"} to repeat today`;
    const sBattle = storedRoom(readStorage(S_BATTLE_KEY));
    if (sBattle) mNext.battle = `In room ${sBattle}`;
    for (const kind of ["playground", "royale"] as const) {
      const sRoom = storedRoom(readStorage(M_PLAY_KEY[kind]));
      if (sRoom) mNext[kind] = `In room ${sRoom}`;
    }
    const sPrestige = storedRoom(readStorage(S_PRESTIGE_KEY));
    if (sPrestige) mNext.prestige = `In room ${sPrestige}`;
    // Device state is only known on the client (the page is prerendered).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setText(mNext);
    const aGoals = getSettings().goals;
    if (aGoals.length === 0) return;
    let bCurrent = true;
    loadProgress(aGoals)
      .then((mProgress) => {
        const sGoals = goalsStatus(aGoals.length, mProgress);
        if (bCurrent && sGoals) setText((m) => ({ ...m, goals: sGoals }));
      })
      .catch((error: unknown) => console.error("Tools: goal progress not loaded", error));
    return () => {
      bCurrent = false;
    };
  }, [nDp, bListShown]);

  return { mText: versusNow ? { ...mText, versus: versusNow.sText } : mText, sVersusId: versusNow?.sId ?? null };
}

/** The Weekly Competition at the top of the list (user decision 2026-12-23): days left and how many events are done. */
function WeeklyTile({ onOpen }: { onOpen: () => void }) {
  const account = useSyncExternalStore(subscribeAccount, getAccount, getServerAccount);
  const bSignedOut = account.status === "ready" && !account.user;
  const [sText, setText] = useState("");
  useEffect(() => {
    // The date and the device state are only known on the client (the page is prerendered).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setText(weeklyTileText(bSignedOut, Date.now()));
  }, [bSignedOut]);
  return (
    <button type="button" className="press-give mt-2 flex min-h-[76px] w-full items-center gap-4 rounded-2xl bg-accent px-4 py-3 text-left text-white shadow-sm" onClick={onOpen} data-testid="weekly-tile">
      <CrownSolidIcon width="30" height="30" className="shrink-0" />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-[18px] leading-tight font-bold">Weekly Competition</span>
        <span className="min-h-[1.25em] text-sm leading-tight">{sText}</span>
      </span>
      <ChevronRightIcon className="shrink-0" />
    </button>
  );
}

/** CubeTime's Tools list (opened from the Sessions tab); each tool opens full screen. */
export function ToolsScreen() {
  // The open tool is the URL hash (/tools#calculator): the system Back closes it instead of leaving Tools.
  const { view: tool, open: openTool, close } = useHashView(A_TOOL_IDS);
  const [sInvite, setInvite] = useState<string | null>(null);
  const nDp = usePrecision();
  const { mText, sVersusId } = useLiveStatus(nDp, tool === null);
  const open = (id: ToolId) => {
    // An unfinished Versus game opens straight away (its score is on the tile).
    if (id === "versus" && sVersusId) openVersusSession(sVersusId);
    openTool(id);
  };

  // Deep links (home screen shortcuts, Battle invites): /tools?tool=battle&room=ABCD opens the tool once.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const sTool = params.get("tool");
    if (!sTool) return;
    window.history.replaceState(window.history.state, "", "/tools");
    const found = A_TOOL_IDS.find((id) => id === sTool);
    if (!found) return;
    // The URL is only known on the client (the page is prerendered), so the tool opens after mount.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setInvite(params.get("room"));
    // No history entry: Back from a deep-linked tool leaves as before.
    replaceHash(found);
  }, []);

  // The tab bar is hidden (also for focus and screen readers) while a tool covers the screen.
  const bOpen = tool !== null;
  useEffect(() => {
    if (!bOpen) return;
    const elHtml = document.documentElement;
    elHtml.dataset.tool = "";
    return () => {
      delete elHtml.dataset.tool;
    };
  }, [bOpen]);

  // An open tool covers the whole screen; the list is not rendered behind it (focus, screen readers).
  if (tool === "weekly") return <WeeklyTool onClose={close} />;
  if (tool === "timer") return <TimerOnlyTool onClose={close} />;
  if (tool === "scramble") return <ScrambleOnlyTool onClose={close} />;
  if (tool === "generator") return <ScrambleGeneratorTool onClose={close} />;
  if (tool === "calculator") return <CalculatorTool onClose={close} />;
  if (tool === "goals") return <GoalsTool onClose={close} />;
  if (tool === "solver") return <SolverTool onClose={close} />;
  if (tool === "algs") return <AlgTrainerTool onClose={close} />;
  if (tool === "linearfmc") return <LinearFmcTool onClose={close} />;
  if (tool === "versus") return <VersusTool onClose={close} />;
  if (tool === "playground" || tool === "royale") return <PlayTool key={tool} kind={tool} sInvite={sInvite} onClose={close} />;
  if (tool === "battle") return <BattleTool sInvite={sInvite} onClose={close} />;
  if (tool === "prestige") return <PrestigeTool onClose={close} />;

  return (
    <PageMain>
      <div className="mx-auto flex max-w-xl flex-col px-4 pt-[env(safe-area-inset-top)] pb-24">
        <div className="relative flex h-11 items-center justify-center">
          <Link href="/sessions" className="absolute left-0 flex items-center gap-0.5 text-accent-text">
            <ChevronLeftIcon />
            Sessions
          </Link>
          <h1 className="text-[17px] font-semibold">Tools</h1>
        </div>
        <WeeklyTile onOpen={() => open("weekly")} />
        {A_GROUPS.map(({ sTitle, aTools }) => (
          <section key={sTitle} aria-label={sTitle}>
            <h2 className="mx-1 mt-3 mb-1.5 text-[13px] font-medium text-muted">{sTitle}</h2>
            <ul className="grid grid-cols-2 gap-2">
              {aTools.map(({ id, sName, icon, sDesc, bWide }) => {
                const sLive = mText[id];
                return (
                  <li key={id} className={bWide ? "col-span-2" : undefined}>
                    <button type="button" className="press-give flex h-full min-h-[76px] w-full flex-col justify-between gap-1.5 rounded-xl bg-surface px-[11px] py-2.5 text-left shadow-sm" onClick={() => open(id)}>
                      <span className="text-accent-text">{icon}</span>
                      <span className="flex min-w-0 flex-col">
                        <span className="text-[15px] leading-tight font-semibold">{sName}</span>
                        <span className={`truncate text-xs leading-tight ${sLive ? "" : "text-muted"}`}>{sLive ?? sDesc}</span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
    </PageMain>
  );
}
