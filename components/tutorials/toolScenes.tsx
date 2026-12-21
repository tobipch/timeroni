"use client";
import type { ComponentType, SVGProps } from "react";
import { BattleIcon, CamelIcon, CubeIcon, FunctionIcon, GridIcon, SmartCubeIcon, SolverIcon, StackIcon, TargetIcon, TimerIcon, VersusIcon } from "@/components/Icons";
import type { SceneId, ToolSceneId } from "@/lib/tutorials/content";
import shots from "@/lib/tutorials/shots.json";
import type { ToolKey } from "@/lib/tutorials/toolIds";
import { N_SCENE_H, N_SCENE_W, Scene, Screen } from "./scenes";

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

const M_MARKS: Record<string, readonly (readonly number[])[] | undefined> = shots;

/**
 * A real screenshot of the tool (user request 2026-12-21; made by scripts/tutorial-shots.mjs) with rings on
 * what to tap.
 */
function ShotScene({ scene }: { scene: ToolSceneId }) {
  return (
    <Screen>
      {/* eslint-disable-next-line @next/next/no-img-element -- precached file for offline use; the image optimizer is not offline */}
      <img src={`/tutorials/${scene}.webp`} alt="" width={N_SCENE_W} height={N_SCENE_H} draggable={false} className="block h-full w-full" />
      {(M_MARKS[scene] ?? []).map(([nX = 0, nY = 0], i) => (
        <span
          key={i}
          aria-hidden="true"
          className="pointer-events-none absolute h-11 w-11 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-white/90 shadow-[0_0_0_3px_rgb(0_0_0/.35)]"
          style={{ left: nX * N_SCENE_W, top: nY * N_SCENE_H }}
        >
          <span className="absolute inset-0 animate-ping rounded-full bg-white/40 motion-reduce:hidden" />
        </span>
      ))}
    </Screen>
  );
}

function isToolScene(scene: SceneId): scene is ToolSceneId {
  return scene in M_MARKS;
}

/** Any tutorial scene: the timer scenes from scenes.tsx, the tool scenes from here. */
export function AnyScene({ scene, bStatic = false }: { scene: SceneId; bStatic?: boolean }) {
  if (!isToolScene(scene)) return <Scene scene={scene} bStatic={bStatic} />;
  return <ShotScene scene={scene} />;
}
