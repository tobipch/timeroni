import { handlePrestige, N_MP_RATE_MAX } from "@/lib/server/prestige";
import { postRoom } from "@/lib/server/roomRoute";
import { mpRequestSchema, N_MP_BODY_MAX_BYTES } from "@/lib/prestige/protocol";

export const dynamic = "force-dynamic";

/** Manchester Prestige rooms (Tools). */
export const POST = (request: Request): Promise<Response> =>
  postRoom(request, { sTool: "mp", schema: mpRequestSchema, nBodyMaxBytes: N_MP_BODY_MAX_BYTES, nRateMax: N_MP_RATE_MAX, handle: (db, req, nNow) => handlePrestige(db, req, nNow) });
