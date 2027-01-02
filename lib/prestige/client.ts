import * as z from "zod/mini";
import { codeSchema, mpResponseSchema, type MpRequest, type MpResponse } from "@/lib/prestige/protocol";
import { A_EVENT_IDS } from "@/lib/scramble/events";
import { loadRoomIdentity, postRoomApi, roomIdentityShape, saveRoomIdentity, type RoomCallResult } from "@/lib/rooms/client";

/** Manchester Prestige in the browser: the device identity with language and room switches, and the API call. */
export const S_PRESTIGE_KEY = "timeroni.prestige.v1";

const identitySchema = z.object({
  ...roomIdentityShape,
  lang: z.catch(z.enum(["de", "en"]), "de"),
  room: z.catch(z.nullable(codeSchema), null),
  /** Sounds of the effects (switch in the room). */
  bSound: z.catch(z.boolean(), true),
  /** "Count it myself": the round's sum stays hidden until this player has added it up. */
  bCount: z.catch(z.boolean(), false),
  /** Event of the last room this device opened, for the next one. */
  event: z.catch(z.enum(A_EVENT_IDS), "333"),
});
export type MpIdentity = z.infer<typeof identitySchema>;

export const loadIdentity = (): MpIdentity =>
  loadRoomIdentity(S_PRESTIGE_KEY, identitySchema, (pid, token) => ({ pid, token, name: "", lang: "de", room: null, bSound: true, bCount: false, event: "333" }));
export const saveIdentity = (identity: MpIdentity): void => saveRoomIdentity(S_PRESTIGE_KEY, identity);

export type MpCallResult = RoomCallResult<MpResponse>;
export const callPrestige = (request: MpRequest): Promise<MpCallResult> => postRoomApi("/api/prestige", request, mpResponseSchema);
