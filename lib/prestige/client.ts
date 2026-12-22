import * as z from "zod/mini";
import { codeSchema, mpResponseSchema, type MpRequest, type MpResponse } from "@/lib/prestige/protocol";
import { loadRoomIdentity, postRoomApi, roomIdentityShape, saveRoomIdentity, type RoomCallResult } from "@/lib/rooms/client";

/** Manchester Prestige in the browser: the device identity with language and room switches, and the API call. */
export const S_PRESTIGE_KEY = "timeroni.prestige.v1";

const identitySchema = z.object({
  ...roomIdentityShape,
  lang: z.catch(z.enum(["de", "en"]), "de"),
  room: z.catch(z.nullable(codeSchema), null),
  /** Sounds of the effects (switch in the room). */
  bSound: z.catch(z.boolean(), true),
  /** The secret journey is unlocked on this device (a won hard or extreme journey). */
  bSecret: z.catch(z.boolean(), false),
  /** "Count it myself": the round's sum stays hidden until this player has added it up. */
  bCount: z.catch(z.boolean(), false),
});
export type MpIdentity = z.infer<typeof identitySchema>;

export const loadIdentity = (): MpIdentity =>
  loadRoomIdentity(S_PRESTIGE_KEY, identitySchema, (pid, token) => ({ pid, token, name: "", lang: "de", room: null, bSound: true, bSecret: false, bCount: false }));
export const saveIdentity = (identity: MpIdentity): void => saveRoomIdentity(S_PRESTIGE_KEY, identity);

export type MpCallResult = RoomCallResult<MpResponse>;
export const callPrestige = (request: MpRequest): Promise<MpCallResult> => postRoomApi("/api/prestige", request, mpResponseSchema);
