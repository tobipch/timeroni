"use client";
import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { BattleIcon, CamelIcon, ChevronLeftIcon, CubeIcon, FunctionIcon, GridIcon, StackIcon, TargetIcon, TimerIcon, VersusIcon, WrenchIcon } from "@/components/Icons";
import dynamic from "next/dynamic";
import { PageMain } from "@/components/shell/PageMain";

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
const PrestigeTool = dynamic(() => import("@/components/tools/prestige/PrestigeTool").then((m) => m.PrestigeTool));

type ToolId = "timer" | "scramble" | "generator" | "calculator" | "goals" | "solver" | "algs" | "linearfmc" | "versus" | "battle" | "prestige";

const A_TOOLS: { id: ToolId; sName: string; icon: ReactNode; description: ReactNode }[] = [
  {
    id: "timer",
    sName: "Timer Only",
    icon: <TimerIcon width="22" height="22" />,
    description: (
      <>
        Just a timer. No scrambles are shown. Your solves are <strong>not</strong> recorded and are not saved to a session.
      </>
    ),
  },
  { id: "scramble", sName: "Scramble Only", icon: <CubeIcon width="22" height="22" />, description: "Displays one scramble at a time. A timer is not shown. Tap to generate the next scramble." },
  { id: "generator", sName: "Scramble Generator", icon: <StackIcon width="22" height="22" />, description: "Generate multiple scrambles at once, to share, save or use." },
  { id: "calculator", sName: "Calculator", icon: <FunctionIcon width="22" height="22" />, description: "Simple average and mean calculator." },
  { id: "goals", sName: "Goals", icon: <TargetIcon width="22" height="22" />, description: "Daily goals like 30 FTO solves or a sub-12 OH average, counted from the sessions you link. A popup tells you when one is reached." },
  { id: "solver", sName: "Solver", icon: <WrenchIcon width="22" height="22" />, description: "The shortest cross, XCross, first block and more for every colour (3x3), or the first face and layer (2x2)." },
  { id: "algs", sName: "Alg Trainer", icon: <GridIcon width="22" height="22" />, description: "Drill the cases you pick: each scramble sets one up, the case and its algorithm are shown after the stop. 3x3 sets also work with a smart cube." },
  {
    id: "linearfmc",
    sName: "Linear FMC",
    icon: <CubeIcon width="22" height="22" />,
    description: "With a smart cube: scramble it, then solve it straight away in as few moves as you can. Every turn counts.",
  },
  { id: "versus", sName: "Versus", icon: <VersusIcon width="22" height="22" />, description: "Two players, one device: the same scramble, a timer each, the score in the middle." },
  {
    id: "battle",
    sName: "Cube Battle",
    icon: <BattleIcon width="22" height="22" />,
    description: "Battle friends on their own devices in a room: the same scramble for everyone, the fastest time wins, switch events any time.",
  },
  {
    id: "prestige",
    sName: "Manchester Prestige",
    icon: <CamelIcon width="22" height="22" />,
    description: "Everyone solves at the same time on their own device. Times rounded to whole seconds, one sum for the group, a story through the desert.",
  },
];

/** CubeTime's Tools list (opened from the Sessions tab); each tool opens full screen. */
export function ToolsScreen() {
  const [tool, setTool] = useState<ToolId | null>(null);
  const [sInvite, setInvite] = useState<string | null>(null);
  const close = () => setTool(null);

  // Deep links (home screen shortcuts, Battle invites): /tools?tool=battle&room=ABCD opens the tool once.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const sTool = params.get("tool");
    if (!sTool) return;
    window.history.replaceState(null, "", "/tools");
    const found = A_TOOLS.find((t) => t.id === sTool);
    if (!found) return;
    // The URL is only known on the client (the page is prerendered), so the tool opens after mount.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setInvite(params.get("room"));
    setTool(found.id);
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
  if (tool === "timer") return <TimerOnlyTool onClose={close} />;
  if (tool === "scramble") return <ScrambleOnlyTool onClose={close} />;
  if (tool === "generator") return <ScrambleGeneratorTool onClose={close} />;
  if (tool === "calculator") return <CalculatorTool onClose={close} />;
  if (tool === "goals") return <GoalsTool onClose={close} />;
  if (tool === "solver") return <SolverTool onClose={close} />;
  if (tool === "algs") return <AlgTrainerTool onClose={close} />;
  if (tool === "linearfmc") return <LinearFmcTool onClose={close} />;
  if (tool === "versus") return <VersusTool onClose={close} />;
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
        <ul className="mt-3 flex flex-col gap-3">
          {A_TOOLS.map(({ id, sName, icon, description }) => (
            <li key={id}>
              <button type="button" className="flex min-h-[65px] w-full flex-col gap-1 rounded-xl bg-surface p-3 text-left shadow-sm" onClick={() => setTool(id)}>
                <span className="flex items-center gap-2 text-xl font-semibold">
                  <span className="text-accent-text">{icon}</span>
                  {sName}
                </span>
                <span className="pt-0.5 text-base text-muted">{description}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </PageMain>
  );
}
