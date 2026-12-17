import * as z from "zod/mini";
import { cbResponseSchema, type CbRequest, type CbResponse } from "@/lib/battle/protocol";
import { codeSchema } from "@/lib/prestige/protocol";
import { loadRoomIdentity, postRoomApi, roomIdentityShape, saveRoomIdentity, type RoomCallResult } from "@/lib/rooms/client";

/** Cube Battle in the browser: the device identity (with the last room) and the API call. */
export const S_BATTLE_KEY = "timeroni.battle.v1";

const identitySchema = z.object({ ...roomIdentityShape, room: z.catch(z.nullable(codeSchema), null) });
export type CbIdentity = z.infer<typeof identitySchema>;

export const loadBattleIdentity = (): CbIdentity => loadRoomIdentity(S_BATTLE_KEY, identitySchema, (pid, token) => ({ pid, token, name: "", room: null }));
export const saveBattleIdentity = (identity: CbIdentity): void => saveRoomIdentity(S_BATTLE_KEY, identity);

export type CbCallResult = RoomCallResult<CbResponse>;
export const callBattle = (request: CbRequest): Promise<CbCallResult> => postRoomApi("/api/battle", request, cbResponseSchema);
