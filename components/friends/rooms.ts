import { callBattle, loadBattleIdentity, saveBattleIdentity } from "@/lib/battle/client";
import type { AskKind } from "@/lib/friends/protocol";
import { callPlay, loadPlayIdentity, savePlayIdentity, type PlayIdentity, type PlayState } from "@/lib/play/client";
import type { Base } from "@/lib/play/game";
import { callPrestige, loadIdentity, saveIdentity } from "@/lib/prestige/client";
import type { RoomProblem } from "@/lib/rooms/client";
import type { EventId } from "@/lib/scramble/events";
import type { RaceOptions } from "./api";

/* Rooms of the tools opened from the friends' menu, with the identity the tool itself uses: nobody types a code or a name. */

type ToolKind = Exclude<AskKind, "race">;
type Opened = { bOk: true; sCode: string } | { bOk: false; code: RoomProblem };

/** Who has played before keeps the name of that tool. */
export function nameFor(kind: ToolKind, sName: string): void {
  if (kind === "battle") {
    const identity = loadBattleIdentity();
    if (!identity.name) saveBattleIdentity({ ...identity, name: sName });
  } else if (kind === "prestige") {
    const identity = loadIdentity();
    if (!identity.name) saveIdentity({ ...identity, name: sName });
  } else {
    const identity = loadPlayIdentity("royale");
    if (!identity.name) savePlayIdentity("royale", { ...identity, name: sName });
  }
}

/** A new room of the tool; the tool goes into it when it is opened. */
export async function openRoom(kind: ToolKind, sName: string, event: EventId, base: Base | null): Promise<Opened> {
  nameFor(kind, sName);
  if (kind === "battle") {
    const { pid, token, name } = loadBattleIdentity();
    const result = await callBattle({ action: "create", pid, token, name, event });
    return result.bOk ? (result.response.bUnchanged ? { bOk: false, code: "server" } : { bOk: true, sCode: result.response.state.code }) : result;
  }
  if (kind === "prestige") {
    const { pid, token, name } = loadIdentity();
    const result = await callPrestige({ action: "create", pid, token, name, event });
    return result.bOk ? (result.response.bUnchanged ? { bOk: false, code: "server" } : { bOk: true, sCode: result.response.state.code }) : result;
  }
  const { pid, token, name } = loadPlayIdentity("royale");
  const result = await callPlay({ action: "create", pid, token, name, kind: "royale", game: { event, fair: base ? "month" : "real", base, n: 3 } });
  return result.bOk ? (result.response.bUnchanged ? { bOk: false, code: "server" } : { bOk: true, sCode: result.response.state.code }) : result;
}

type RaceRoom = { bOk: true; identity: PlayIdentity; state: PlayState } | { bOk: false; code: RoomProblem };

/** The own race (`options`), or into the one of a friend (`sCode`). */
export async function enterRace(sName: string, how: { options: RaceOptions } | { sCode: string }): Promise<RaceRoom> {
  const identity = { ...loadPlayIdentity("race"), name: sName };
  const { pid, token } = identity;
  const result = await callPlay(
    "sCode" in how ? { action: "join", pid, token, name: sName, code: how.sCode } : { action: "create", pid, token, name: sName, kind: "race", game: { event: how.options.event, fair: how.options.fair, base: how.options.base, n: how.options.n } },
  );
  if (!result.bOk) return result;
  return result.response.bUnchanged ? { bOk: false, code: "server" } : { bOk: true, identity, state: result.response.state };
}
