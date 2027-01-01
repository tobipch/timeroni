import { N_PG_BODY_MAX_BYTES, pgRequestSchema } from "@/lib/play/protocol";
import { handlePlay, N_PG_RATE_MAX } from "@/lib/server/play";
import { postRoom } from "@/lib/server/roomRoute";

export const dynamic = "force-dynamic";

/** Rooms of the races between friends and of Battle royale. */
export const POST = (request: Request): Promise<Response> =>
  postRoom(request, { sTool: "pg", schema: pgRequestSchema, nBodyMaxBytes: N_PG_BODY_MAX_BYTES, nRateMax: N_PG_RATE_MAX, handle: (db, req, nNow) => handlePlay(db, req, nNow) });
