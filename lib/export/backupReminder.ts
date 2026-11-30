/**
 * Backup reminder (spec): without an account, a subtle reminder to export when the last backup is
 * more than 30 days old. The 30 days start at the first use, a full backup restarts them and
 * "Not now" postpones the reminder by a week.
 */

export const N_DAY_MS = 24 * 60 * 60 * 1000;
export const N_BACKUP_INTERVAL_MS = 30 * N_DAY_MS;
export const N_SNOOZE_MS = 7 * N_DAY_MS;

export interface BackupState {
  nLastBackupAt: number;
  nBackupReminderAt: number;
}

/** First use: start the 30 days (returns null when nothing needs to change). */
export function startBackupClock(state: BackupState, nNow: number): Partial<BackupState> | null {
  return state.nBackupReminderAt === 0 ? { nBackupReminderAt: nNow + N_BACKUP_INTERVAL_MS } : null;
}

export function isBackupDue(state: BackupState, nNow: number, bHasSolves: boolean): boolean {
  return bHasSolves && state.nBackupReminderAt > 0 && nNow >= state.nBackupReminderAt;
}

export function afterBackup(nNow: number): BackupState {
  return { nLastBackupAt: nNow, nBackupReminderAt: nNow + N_BACKUP_INTERVAL_MS };
}

export function snoozeBackup(nNow: number): Partial<BackupState> {
  return { nBackupReminderAt: nNow + N_SNOOZE_MS };
}

/** "never", "today", "yesterday" or "n days ago". */
export function lastBackupText(nLastBackupAt: number, nNow: number): string {
  if (nLastBackupAt === 0) return "never";
  const nDays = Math.floor((nNow - nLastBackupAt) / N_DAY_MS);
  return nDays <= 0 ? "today" : nDays === 1 ? "yesterday" : `${nDays} days ago`;
}
