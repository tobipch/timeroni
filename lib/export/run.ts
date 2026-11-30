import { getDataStore } from "@/lib/data/client";
import type { Session } from "@/lib/db/schema";
import { saveFiles, type SaveResult } from "@/lib/platform/saveFiles";
import { getSettings, updateSettings } from "@/lib/settings/settings";
import { afterBackup, isBackupDue, lastBackupText, startBackupClock } from "./backupReminder";
import { A_EXPORT_FORMATS, buildExport, type ExportFormatId } from "./formats";

/**
 * Reads the sessions' solves, builds one file per chosen format and hands them to the user. A
 * Timeroni backup of every session counts as a backup for the reminder.
 */
export async function exportSessions(aSessions: readonly Session[], aFormats: readonly ExportFormatId[]): Promise<SaveResult> {
  const store = getDataStore();
  const aExported = await Promise.all(aSessions.map(async (session) => ({ session, solves: await store.getSessionSolves(session.id) })));
  const nNow = Date.now();
  const result = await saveFiles(A_EXPORT_FORMATS.filter((f) => aFormats.includes(f.id)).map((f) => buildExport(f.id, aExported, nNow)));
  const bAllSessions = store.getSnapshot().sessions.every((s) => aSessions.some((chosen) => chosen.id === s.id));
  if (result === "saved" && aFormats.includes("backup") && bAllSessions) updateSettings(afterBackup(nNow));
  return result;
}

/** Starts the reminder clock on first use; when the reminder is due, the "last backup" text, else null. */
export function checkBackupReminder(bHasSolves: boolean): string | null {
  const nNow = Date.now();
  const patch = startBackupClock(getSettings(), nNow);
  if (patch) updateSettings(patch);
  const settings = getSettings();
  return isBackupDue(settings, nNow, bHasSolves) ? lastBackupText(settings.nLastBackupAt, nNow) : null;
}
