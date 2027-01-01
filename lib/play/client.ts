import * as z from "zod/mini";
import { pgResponseSchema, type PgRequest, type PgState, type RoomKind } from "@/lib/play/protocol";
import { codeSchema } from "@/lib/prestige/protocol";
import { M_PLAY_KEY } from "@/lib/play/storageKey";
import { loadRoomIdentity, postRoomApi, roomIdentityShape, saveRoomIdentity, type RoomCallResult, type RoomResponse } from "@/lib/rooms/client";

/* Races between friends and Battle royale in the browser: the device identity (with the last room) and the API calls. */

const identitySchema = z.object({
  ...roomIdentityShape,
  room: z.catch(z.nullable(codeSchema), null),
});
export type PlayIdentity = z.infer<typeof identitySchema>;

export const loadPlayIdentity = (kind: RoomKind): PlayIdentity => loadRoomIdentity(M_PLAY_KEY[kind], identitySchema, (pid, token) => ({ pid, token, name: "", room: null }));
export const savePlayIdentity = (kind: RoomKind, identity: PlayIdentity): void => saveRoomIdentity(M_PLAY_KEY[kind], identity);

/** The room as this device has it. */
export interface PlayState extends PgState {
  /** This device's clock minus the server's: server times + nClockMs are times of this device. */
  nClockMs: number;
}
export type PlayCallResult = RoomCallResult<RoomResponse<PlayState>>;

export async function callPlay(request: PgRequest): Promise<PlayCallResult> {
  const result = await postRoomApi("/api/play", request, pgResponseSchema);
  if (!result.bOk || result.response.bUnchanged) return result as PlayCallResult;
  const { state } = result.response;
  return { bOk: true, response: { bUnchanged: false, state: { ...state, nClockMs: Date.now() - state.nNow } } };
}

export const newPlayId = (): string => crypto.randomUUID();
