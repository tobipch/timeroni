import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./", import.meta.url)) } },
  test: {
    include: ["tests/unit/**/*.test.ts"],
    environment: "node",
    coverage: {
      provider: "v8",
      include: ["lib/timer/**/*.ts", "lib/stats/**/*.ts", "lib/db/**/*.ts", "lib/data/dataStore.ts", "lib/scramble/scrambleQueue.ts", "lib/scramble/batch.ts", "lib/export/formats.ts", "lib/export/zip.ts", "lib/export/backupReminder.ts", "lib/import/**/*.ts", "lib/sync/engine.ts", "lib/sync/protocol.ts", "lib/sync/settingsSync.ts", "lib/sync/syncNudge.ts", "lib/server/sync.ts", "lib/server/prestige.ts", "lib/server/battle.ts", "lib/server/play.ts", "lib/server/playGame.ts", "lib/play/game.ts", "lib/play/history.ts", "lib/play/feed.ts", "lib/play/protocol.ts", "lib/server/friends.ts", "lib/friends/protocol.ts", "lib/friends/numbers.ts", "lib/friends/view.ts", "lib/friends/timerLink.ts", "lib/server/vitals.ts", "lib/server/feedback.ts", "lib/feedback/**/*.ts", "lib/vitals/**/*.ts", "lib/signals/**/*.ts", "lib/server/signals.ts", "lib/battle/rules.ts", "lib/battle/protocol.ts", "lib/prestige/rules.ts", "lib/prestige/story.ts", "lib/prestige/secret.ts", "lib/prestige/protocol.ts", "lib/prestige/i18n.ts", "lib/pwa/**/*.ts", "lib/goals/goals.ts", "lib/goals/history.ts", "lib/records/records.ts", "lib/records/past.ts", "lib/medals/medals.ts", "lib/recap/**/*.ts", "lib/records/countries.ts", "lib/algs/**/*.ts", "lib/solver/**/*.ts", "lib/smartcube/tracker.ts", "lib/smartcube/goals.ts", "lib/smartcube/linearFmc.ts", "lib/tools/**/*.ts", "lib/platform/installTarget.ts", "lib/tutorials/**/*.ts"],
      thresholds: {
        lines: 95,
        functions: 95,
        branches: 95,
        statements: 95,
        // Required per folder (not only overall) for the statistics and the timer.
        "lib/stats/**": { lines: 95, functions: 95, branches: 95, statements: 95 },
        "lib/timer/**": { lines: 95, functions: 95, branches: 95, statements: 95 },
      },
    },
  },
});
