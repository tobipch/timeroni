import * as z from "zod/mini";
import { N_MY_ROOMS_MAX, pgResponseSchema, pgRoomsSchema, type MyRoom, type PgRequest, type PgState, type RoomKind } from "@/lib/play/protocol";
import { codeSchema } from "@/lib/prestige/protocol";
import { M_PLAY_KEY } from "@/lib/play/storageKey";
import { loadRoomIdentity, postRoomApi, roomIdentityShape, saveRoomIdentity, type RoomCallResult, type RoomResponse } from "@/lib/rooms/client";

/* Playground and Battle royale in the browser: the device identity (last room, rooms it has been in) and the API calls. */

const identitySchema = z.object({
  ...roomIdentityShape,
  room: z.catch(z.nullable(codeSchema), null),
  /** Newest first. */
  aRooms: z.catch(z.array(codeSchema), []),
});
export type PlayIdentity = z.infer<typeof identitySchema>;

export const loadPlayIdentity = (kind: RoomKind): PlayIdentity => loadRoomIdentity(M_PLAY_KEY[kind], identitySchema, (pid, token) => ({ pid, token, name: "", room: null, aRooms: [] }));
export const savePlayIdentity = (kind: RoomKind, identity: PlayIdentity): void => saveRoomIdentity(M_PLAY_KEY[kind], identity);
export const withRoom = (aRooms: readonly string[], sCode: string): string[] => [sCode, ...aRooms.filter((s) => s !== sCode)].slice(0, N_MY_ROOMS_MAX);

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

/** The rooms of this device that are still open; null = not known (offline). Closing times in this device's clock. */
export async function callMyRooms(kind: RoomKind, identity: PlayIdentity): Promise<MyRoom[] | null> {
  if (identity.aRooms.length === 0) return [];
  const result = await postRoomApi("/api/play", { action: "rooms", pid: identity.pid, token: identity.token, kind, codes: identity.aRooms } satisfies PgRequest, pgRoomsSchema);
  if (!result.bOk) return null;
  const nClockMs = Date.now() - result.response.nNow;
  return result.response.rooms.map((r) => ({ ...r, nClosesAt: r.nClosesAt === null ? null : r.nClosesAt + nClockMs }));
}

export const newPlayId = (): string => crypto.randomUUID();
