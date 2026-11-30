import { getDataStore } from "@/lib/data/client";
import type { Session } from "@/lib/db/schema";
import { saveFiles, type SaveResult } from "@/lib/platform/saveFiles";
import { A_EXPORT_FORMATS, buildExport, type ExportFormatId } from "./formats";

/** Reads the sessions' solves, builds one file per chosen format and hands them to the user. */
export async function exportSessions(aSessions: readonly Session[], aFormats: readonly ExportFormatId[]): Promise<SaveResult> {
  const store = getDataStore();
  const aExported = await Promise.all(aSessions.map(async (session) => ({ session, solves: await store.getSessionSolves(session.id) })));
  const nNow = Date.now();
  return saveFiles(A_EXPORT_FORMATS.filter((f) => aFormats.includes(f.id)).map((f) => buildExport(f.id, aExported, nNow)));
}
