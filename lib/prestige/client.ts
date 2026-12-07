import { z } from "zod";
import { codeSchema, mpResponseSchema, type MpRequest, type MpResponse } from "@/lib/prestige/protocol";
import { loadRoomIdentity, postRoomApi, roomIdentityShape, saveRoomIdentity, type RoomCallResult } from "@/lib/rooms/client";

/** Manchester Prestige in the browser: the device identity with language and room switches, and the API call. */
const S_KEY = "timeroni.prestige.v1";

const identitySchema = z.object({
  ...roomIdentityShape,
  lang: z.enum(["de", "en"]).catch("de"),
  room: codeSchema.nullable().catch(null),
  /** Sounds of the effects (switch in the room). */
  bSound: z.boolean().catch(true),
  /** The secret journey is unlocked on this device (a won hard or extreme journey). */
  bSecret: z.boolean().catch(false),
});
export type MpIdentity = z.infer<typeof identitySchema>;

export const loadIdentity = (): MpIdentity =>
  loadRoomIdentity(S_KEY, identitySchema, (pid, token) => ({ pid, token, name: "", lang: "de", room: null, bSound: true, bSecret: false }));
export const saveIdentity = (identity: MpIdentity): void => saveRoomIdentity(S_KEY, identity);

export type MpCallResult = RoomCallResult<MpResponse>;
export const callPrestige = (request: MpRequest): Promise<MpCallResult> => postRoomApi("/api/prestige", request, mpResponseSchema);
