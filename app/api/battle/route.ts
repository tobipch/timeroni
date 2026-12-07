import { handleBattle, N_CB_RATE_MAX } from "@/lib/server/battle";
import { postRoom } from "@/lib/server/roomRoute";
import { cbRequestSchema, N_CB_BODY_MAX_BYTES } from "@/lib/battle/protocol";

export const dynamic = "force-dynamic";

/** Cube Battle rooms (Tools). */
export const POST = (request: Request): Promise<Response> =>
  postRoom(request, { sTool: "cb", schema: cbRequestSchema, nBodyMaxBytes: N_CB_BODY_MAX_BYTES, nRateMax: N_CB_RATE_MAX, handle: (db, req, nNow) => handleBattle(db, req, nNow) });
