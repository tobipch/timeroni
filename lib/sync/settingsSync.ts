import { mergeLearn, sameLearn } from "@/lib/algs/learn";
import { A_SYNCED_KEYS, type Settings } from "@/lib/settings/settings";
import type { SettingsSync } from "./engine";
import { S_SETTINGS_ID, syncedSettingsSchema, type WireRecord } from "./protocol";

/** Settings as one synced record (spec): stamped with nSettingsUpdatedAt, uploaded while bSettingsDirty. */
export function createSettingsSync(getSettings: () => Settings, updateSettings: (patch: Partial<Settings>, options: { bRemote: boolean }) => void): SettingsSync {
  return {
    dirtyRecord() {
      const settings = getSettings();
      if (!settings.bSettingsDirty) return null;
      const data = Object.fromEntries(A_SYNCED_KEYS.map((sKey) => [sKey, settings[sKey]]));
      return { kind: "settings", id: S_SETTINGS_ID, updatedAt: settings.nSettingsUpdatedAt, deleted: false, data };
    },
    clearDirty(nUpdatedAt) {
      if (getSettings().nSettingsUpdatedAt === nUpdatedAt) updateSettings({ bSettingsDirty: false }, { bRemote: true });
    },
    applyRemote(record: WireRecord) {
      const settings = getSettings();
      if (settings.bSettingsDirty || record.updatedAt <= settings.nSettingsUpdatedAt) return;
      const parsed = syncedSettingsSchema.safeParse(record.data);
      if (!parsed.success) return;
      // The learn progress is merged per case: two devices, or one with an older version of the app that does
      // not know the field, must not wipe each other's progress. What was missing there is uploaded again.
      const algLearn = mergeLearn(settings.algLearn, parsed.data.algLearn);
      updateSettings({ ...parsed.data, algLearn, nSettingsUpdatedAt: record.updatedAt }, { bRemote: true });
      if (!sameLearn(algLearn, parsed.data.algLearn)) updateSettings({ bSettingsDirty: true, nSettingsUpdatedAt: Math.max(Date.now(), record.updatedAt + 1) }, { bRemote: true });
    },
    markDirty() {
      updateSettings({ bSettingsDirty: true }, { bRemote: true });
    },
  };
}
