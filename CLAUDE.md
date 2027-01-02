# Timeroni

Speedcubing timer as a PWA (Next.js). UI language: English only.

**CubeTime parity (user decision):** Timeroni reproduces CubeTime's behaviour and look as exactly as
the web allows. Where the original project spec and CubeTime disagree, CubeTime wins. Data safety
(WAL, soft delete/trash), offline support and timing accuracy stay. Implementation is our own code
("variant 2"): CubeTime's source (GPL-3.0) may be read to understand behaviour, but its code is never
copied or translated line by line. Timeroni's license is GPL-3.0 (`LICENSE`, user decision 2026-12-07). Assets only under their own licenses: SF Symbols are not allowed (Apple license) -> use
the closest free icons; the Recursive font (SIL OFL) is allowed.

## Commands

| Command | Purpose |
| --- | --- |
| `npm run dev` | Dev server (runs `npm run vendor` first) |
| `npm run build` / `npm start` | Production build / server (build runs `vendor` first) |
| `npm run vendor` | Bundles cubing.js with esbuild into `public/vendor/cubing/` (gitignored) |
| `npm run lint` | ESLint, zero warnings allowed |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run knip` | Unused files, exports and dependencies (config `knip.json`; tests count as users) |
| `npm test` / `npm run test:coverage` | Vitest unit tests / with coverage thresholds (95 %) |
| `npm run e2e` | Playwright, all 3 projects (builds and starts the app itself) |
| `npm run e2e:local` | Playwright without WebKit (WebKit cannot be downloaded in the cloud sandbox; CI runs it) |
| `npm run lighthouse -- <url>` | Lighthouse mobile performance, median of 3 must be >= 0.9 (needs a running prod server) |
| `node scripts/generate-icons.mjs` | Re-render the PNG icons from `scripts/icon.svg` |
| `npm run db:generate` | New SQL migration in `drizzle/` after changing `lib/server/db/schema.ts` |
| `npm run db:migrate` | Apply migrations to `MARIADB_URL`, else `DATABASE_URL` (also runs before every `npm run build`; skipped without it) |
| `E2E_DATABASE_URL=mysql://test:test@127.0.0.1:3306/e2e npx playwright test tests/e2e/sync.spec.ts tests/e2e/prestige.spec.ts tests/e2e/battle.spec.ts tests/e2e/play.spec.ts tests/e2e/friends.spec.ts tests/e2e/weekly.spec.ts` | Sync, Manchester Prestige, Cube Battle, Battle royale, Friends and Weekly Competition E2E against a real MariaDB |
| `node scripts/move-db.mjs check\|copy\|verify\|back` | Database move Neon <-> MariaDB (GitHub workflow "Move database"; docs/sync.md; to be removed with Neon, about 2027-01-21) |

CI (`.github/workflows/ci.yml`): lint, typecheck, knip, unit tests with coverage, build, E2E (Chromium + WebKit) and
Lighthouse on every push. Real-device checks: `docs/device-checklist.md` (update after phases 4 and 7).

## Structure

```
app/                  layout (AppShell, metadata, theme script), fonts.ts (Recursive), / (timer), /times, /stats, /sessions, /settings, /tools, /export, /import, manifest.ts,
                      sw.js/route.ts (service worker, generated at build time), globals.css,
                      api/auth/[...nextauth] (Auth.js), api/account (configured? signed-in user), api/sync,
                      /admin + api/admin (basic numbers for admins), api/weekly
components/           ErrorBoundary, Modal (native <dialog>, portalled to body, close button; bSheet = bottom sheet), VirtualList (fixed row height), Icons (own SVGs),
                      PuzzleIcon (puzzle / session type icons), fitText (font size that fits long values), QrCode, useWakeLock (screen stays on)
components/shell/     AppShell, AppNav (bottom / side), DataBanners (storage errors, update banner),
                      InstallHint (install banner per device) + InstallGuide (steps), SetupHint (Setup banner in the installed app), useServiceWorker, useAppearance, useSessionValuesMigration
components/timer/     TimerScreen (engine wiring), TimerStats, ScrambleBar, ScramblePreview, PenaltyBar,
                      PbLine ("New PB" / "PB n!" above the time), OldScrambleCard, ManualEntry (typing mode: field, keypad) + TypingList (last times beside it), UndoToast, CountEntry (FMC / MultiBLD entry, EventClock)
components/session/   SessionsScreen (CubeTime list, cards, long-press menu, New Session / Customise),
                      SessionPill (header, playground puzzle picker), TargetInput
components/times/     TimesScreen (CubeTime grid, search, sort/filter menu, select mode, long-press menu,
                      comp sim rounds, trash, day / time groups, PR ranks), Scrubber (jump bar), SolveDetail ("Time Detail" sheet)
components/tutorials/ TutorialsPage (+ GesturesPage), StoryViewer (story cards), scenes (animated mini timer screens),
                      TryIt (practice fields), SetupViewer (Setup: settings side by side), toolScenes (tool screenshots with tap marks)
components/settings/  SettingsScreen (Account card, CubeTime cards General / Appearance / Help & About Us, then
                      storage status and error log), AccountCard (WCA sign-in, sync status; shown on the account page)
components/stats/     StatsScreen, StatsCards (BEST | CURRENT), CompsimBlocks, StatsBlock, TrendCard (Trend | Spread) + DistributionChart (SVG/CSS),
                      TrendView (big trend sheet: periods, readout, list) + TrendPlot (its chart),
                      StatsDetail (average sheet), DailyBlock (heatmap, streak, day, last 7 days)
components/tools/     ToolsScreen (/tools, CubeTime's Tools list), ToolHeader, useToolTimer (timer machine of every tool), SaveToSession ("Add to my session": Cube Battle, Weekly Competition, Battle royale), useReportRoom (friends see the open room), useScrambleForRoom (scramble of a Cube Battle round, with retry),
                      TimerOnlyTool, ScrambleOnlyTool, ScrambleGeneratorTool, CalculatorTool, RoomTimer (timer of the rooms
                      tools), useRoom (rooms polling, pause, actions), RoomParts (one-screen frame of the rooms tools); goals/ (GoalsTool, GoalHistory),
                      solver/ (SolverTool), algs/ (AlgTrainerTool, LearnView, algParts, CaseDiagram, BldSettings), LinearFmcTool (smart cube); versus/ (Versus, 2-4 players),
                      battle/ (Cube Battle: BattleTool lobby, BattleRoom, Tournament (setup, bracket, match, podium), InviteSheet, useBattleRoom actions), prestige/ (Manchester Prestige: PrestigeTool
                      lobby, PrestigeRoom, StoryCard (hero, story sheets), SecretStory (ticket, title / lost screens, star strip, spirit popup), RoundResult (count the sum), HistorySheet, PrestigeFx (popup, legends, finale), art.ts / artSecret.ts / artWallis.ts /
                      fxArt.ts scenes, sound.ts, usePrestigeRoom actions)
                      play/ (Battle royale and what it shares with the races between friends: RoyaleTool, GameScreen, Feed, Notices, GameOptions, GameView, RaceResults, SolveIn; usePlayRoom, usePlaySolves, useEventHistory)
                      weekly/ (Weekly Competition: WeeklyTool grid, WeeklyEvent solves + timer + ranking, CountAttempts FMC / MultiBLD, useWeeklyEvent + WeeklyParts shared with the normal timer)
components/updates/   UpdatesPage (Settings > Updates), useUnseenUpdate (red dot)
components/account/   AccountPage (Settings, account row: overview over all sessions): PracticeDays, FlameCard, CubingClock, EventBests + BestTrend, OddFactsCard, parts
components/medals/    MedalsCard (account page: rail, all medals, steps), MedalImage (SVG), MedalToast (timer pop-up, setting); rules in lib/medals/ (docs/ui.md)
components/friends/   Friends on the timer (docs/tools.md): FriendsGate (shell), FriendsHost (line, menu, races), useFriends (poll), useTimerSolves (PBs), useNotice, FriendsBar, RaceSheets (past races),
                      MenuFrame + Menu, Pages (PersonSheet, ListSheets, ActivitySheet, LinkSheet), RaceHost (race in the normal timer) + RaceBoard, RaceEnd, useRaceSession, WeeklyHost (Weekly Competition in the normal timer), rooms.ts (rooms of the tools), ownNumbers + useNumbersUpload (ranking)
components/recap/     "Your early days" from 31 December 2026: RecapGate + RecapInvite (timer), RecapCard (account page), RecapStory, recapCards, PuzzleArt, ticketImage; data in lib/recap/
components/official/  Congratulation for a new official PR: OfficialPrGate + OfficialPrWatch (timer), OfficialPrDialog, OfficialPrCard (account page); lib/official/ (docs/stats.md)
components/christmas/ ChristmasGate (when to show), ChristmasPopup (25 December, docs/ui.md); lib/christmas/ (due once per year, local)
components/stars/     Easter egg "13 Sterne": StarsGate, StarsTitle (13 taps on the About title); lib/stars/emojiDigits.ts (docs/ui.md)
components/feedback/  FeedbackForm (text field + Send), FeedbackSheet (Settings), FeedbackHint (banner on the timer)
components/export/    ExportScreen (/export: pick sessions, pick formats, result), ImportScreen (/import: file,
                      preview, result), FlowResult (shared end screen)
lib/timer/            machine.ts (pure state machine incl. multiphase, Bluetooth timer events), ganProtocol.ts (GAN timer packets), stackmat.ts (Stackmat signal decoder), time.ts, inspection.ts, manualEntry.ts,
                      gesture.ts (swipe recognition), eventClock.ts (FMC / MultiBLD clock)
lib/stats/            average.ts (aoN, mean, trimming), rolling.ts (all windows, best), format.ts (formatStat),
                      trendView.ts (big time trend: periods, list, lines, axes, zoom),
                      summary.ts (session stats, quick stats, BLD, phases, isBestSingle), prediction.ts
                      (BPA/WPA, target, time for an ao5 PB), newBests.ts (PB line), misstart.ts (false start), overview.ts (account overview), streak.ts (flames, longest flames), charts.ts (window trimming, distribution, overview trend),
                      shareText.ts (Copy Average text), compsim.ts (rounds, compsimStats), calculator.ts (Tools),
                      timeGroups.ts (Times tab groups, PR ranks, scrubber marks), daily.ts (day keys with day start, day summaries, streak, heatmap), multi.ts (MultiBLD
                      points, ranking, limit, summary)
lib/records/          Record crowns: countries.ts (WCA countries / continents), records.ts (WCA units, tiers, hits),
                      past.ts (beaten records, for the medals), client.ts (device cache, useRecords); app/api/records (WCA API proxy)
lib/goals/            goals.ts (Zod model in the settings, progress, titles), client.ts (today's solves, announce once),
                      history.ts (solves a time goal took per day, periods, bars)
lib/solver/           firstSteps.ts (optimal cross / xcross / xxcross / eocross / first block / 2x2x2 / 2x2x3 /
                      eoline, 2x2 face / layer; tables + IDA*), ftoSteps.ts (FTO first center, + triple, first block), solveRow.ts (one result line, runs in the worker)
lib/algs/             pll.ts (21 PLL cases), sets.ts (puzzles, sets, corner shapes, case setups), cube.ts (state codes,
                      AUF, top stickers), pyraminx.ts (moves, sticker model, net), skewb.ts, fto.ts, sq1.ts (Karnaukh notation), nxn.ts (5x5)
                      (models, set-ups, nets), check.ts (own algorithm check), data/*.ts (cases; *Algs.ts the
                      alternatives; 3BLD written by scripts/gen-algs/bld.ts), bld.ts (3BLD cases: commutators, M2, Orozco, parities), bldScheme.ts
                      (buffer order, letters), notation.ts (commutators -> moves), trainer.ts (device state per set, weighted pick), learn.ts (Learn mode: levels, due days, merge)
lib/db/               schema.ts (Zod model), database.ts (Dexie schema versions), wal.ts (write-ahead log)
lib/data/             dataStore.ts (local-first data layer), client.ts (singleton + useData hook)
lib/export/           formats.ts (CSV, ODS, csTimer JSON, Timeroni backup), zip.ts (stored zip), run.ts,
                      backupReminder.ts (30-day reminder)
lib/import/           parse.ts (Timeroni backup / csTimer JSON, Zod, size limits), plan.ts (duplicates, targets)
lib/sync/             syncNudge.ts (sync card rules), protocol.ts (wire format + version, Zod, merge rule), compactSolve.ts (server storage format), engine.ts (push/pull rounds, lock, backoff,
                      status), settingsSync.ts, client.ts (browser wiring, triggers, account), account.ts
lib/prestige/         Manchester Prestige: rules.ts (rounding, Wiise / Marokanner, sum, Root / PB segments),
                      story.ts (levels, events, seeded journey, storyState), secret.ts and wallis.ts (the two secret journeys), i18n.ts (Swiss German / English),
                      protocol.ts (Zod wire format; also the shared room schemas), client.ts (identity, API call)
lib/battle/           Cube Battle: rules.ts (winners, ranking, standings), tournament.ts (bracket, matches), protocol.ts (Zod wire format), client.ts (identity, API call)
lib/friends/          Friends: protocol.ts (Zod wire format), timerLink.ts (timer <-> friends), view.ts (texts, feed, poll times), numbers.ts (bests for the ranking), client.ts (API call)
lib/play/             Races and Battle royale: game.ts (races, hearts, fair score), timerRace.ts (race <-> timer), raceSession.ts (session of a race), history.ts (own number, PBs), feed.ts (log -> entries), raceLog.ts (results, past races on the device), ownSolves.ts (PBs of a new solve),
                      protocol.ts (Zod wire format), client.ts (identity, API call), texts.ts
lib/weekly/           Weekly Competition: rules.ts (weeks, formats, WCA units, ranking, unrealistic results), protocol.ts (Zod wire format),
                      client.ts (API call, open attempt on the device, tile text)
lib/rooms/            client.ts (rooms tools in the browser: device identity, postRoomApi, state merge)
lib/smartcube/        tracker.ts (scramble -> cube-frame face turns, scramble progress, solved detection; pure), link.ts (bundle interface),
                      goals.ts (Alg Trainer goals), linearFmc.ts (Linear FMC counting, results)
lib/tutorials/        content.ts (tutorial cards incl. tools, gestures list), toolIds.ts, shots.json (tap marks of public/tutorials screenshots), setup.ts (Setup questions), progress.ts (seen cards per tutorial, local)
lib/updates/          updates.ts (list of new features by day, Settings > Updates), seen.ts (newest date, red dot, local)
lib/signals/          Problems of real visits: protocol.ts (Zod, counters, error areas and numbers), collect.ts (count in memory, send on page hide), known.ts (numbers in plain words)
lib/feedback/         User feedback: protocol.ts (Zod wire format, limits), hint.ts (banner rules, device state), client.ts (send)
lib/admin/            stats.ts (Zod model of the admin numbers, formatBytes)
lib/server/           auth.ts (Auth.js + WCA provider), sync.ts (handleSync, users, rate limit), session.ts (who asks, remembered per instance), prestige.ts (Prestige rooms),
                      admin.ts (admin WCA IDs, touchLastSync, adminStats), signals.ts,
                      weekly.ts (Weekly Competition: attempts, checks, hidden ranking, admin list), weeklyScrambles.ts (scrambles made on the
                      server, cubing.js in Node), wca.ts (WCA API), battle.ts (Cube Battle rooms), friends.ts (friends, what each may see), play.ts (race and Battle royale rooms), playGame.ts (their referee), rooms.ts (shared room model: join, poll, leave, results,
                      round close, sweep), roomRoute.ts (shared POST handler of the rooms APIs), env.ts, clientIp.ts (hashed IP for rate limits), roomLimits.ts,
                      db/schema.ts (Drizzle, MariaDB), db/client.ts (mysql2 pool, strict sql_mode); migrations in drizzle/
lib/scramble/         events.ts, cubing.ts (runtime loader), scrambleQueue.ts (prefetch, pause, retry), scrambleStash.ts (shown and next scramble kept for the next start), reserve.ts (slow events of other sessions prepared), multiStash.ts (MultiBLD attempt), batch.ts (generator),
                      redo.ts ("Redo scramble" handoff to the timer), oldScrambles.ts (old scrambles that come back)
lib/share/            solveImage.ts ("Share Solve" PNG card)
lib/platform/         installTarget.ts (install case per device, banner snooze; pure) + install.ts (install event), haptics.ts (triggerHaptic), timeoutSignal.ts (request timeouts), slices.ts (long work in short parts), btTimer.ts (GAN timer over Web Bluetooth), stackmat.ts (Stackmat on the audio input; worklet in public/worklets/), smartCube.ts (GAN / MoYu smart cube connection + tracking store), wakeLock.ts, lastInput.ts (when somebody last touched the page: polls slow down), audio.ts (unlock, voice/beep), confetti.ts, ghostClicks.ts (a stop never clicks a control),
                      saveFiles.ts (share sheet on touch devices, downloads elsewhere)
lib/pwa/              precache.ts (asset list + version hash), serviceWorkerSource.ts, swClient.ts (update flow),
                      shareTarget.ts (Android "Share to Timeroni" inbox)
lib/settings/         schema.ts (Zod model, no React; server-safe), settings.ts (localStorage store, reset
                      groups, migrations), storageKey.ts, themeScript.ts (pre-paint appearance override),
                      gradient.ts (static / dynamic gradient)
scripts/              build-cubing.mjs + cubing entry files (smartcube-entry.ts: GAN / MoYu libraries), migrate.mjs (database migrations), page-data.mjs (page data for the service worker in one file, after the build), move-db.mjs (Neon <-> MariaDB copy + verify), tutorial-shots.mjs (tool tutorial screenshots), gen-algs/ (Alg
                      Trainer generator: search3.ts IDA*, gen.ts, write.ts, oll.ts, bld.ts)
tests/unit/           Vitest (fake-indexeddb for the data layer; server tests on a real MariaDB via testDb.ts, TEST_DATABASE_URL)
tests/e2e/            Playwright (helpers.ts dispatches synthetic PointerEvents; load.spec = 20k solves)
```

## Working style

- Ask the user only for genuine decisions or blockers. When a sensible default exists, take it,
  state it in the summary and continue (user instruction).

## Conventions

- TypeScript strict, `noUncheckedIndexedAccess`, no `any`. Zod at system boundaries, always `import * as z from "zod/mini"`
  (functional API, ~11 KB brotli less per page than classic `zod`; speed proposal V6).
- Variable prefixes: `el` DOM elements, `n` numbers/indices, `b` booleans (also for props/fields).
  Other types (strings may use `s`, arrays `a`, maps `M_`) have no mandatory prefix. Not lint-enforced.
- `const` by default, `let` only when reassigned. Small functions, comments only for non-obvious things.
- Typed times also accept a decimal comma ("12,50"). Times are stored as integer milliseconds (`truncateSingle` floors raw durations). Display precision is the
  global setting "Times Displayed To" (`nTimesDp`, 3 d.p. default as in CubeTime, or 2): singles are truncated
  (`formatMs`), averages rounded half up (`formatAverageMs` / `roundToPrecision`). No 10-minute special case.
- No `catch` without handling: show the error, log it, or explain in a comment why it is expected.
- ASCII only in code and docs.
- Every new feature users can see gets an entry in `lib/updates/updates.ts` plus `S_LATEST_UPDATE` (a later day:
  `S_PLANNED_UPDATE`) in `lib/updates/seen.ts` (Settings > Updates; not for bug fixes, security, speed or internal work).

## Key decisions

Core rules (read these before touching the timer, data layer or build):

- **Timer engine**: `lib/timer/machine.ts` is a pure reducer `transition(state, event, config)`.
  Phases: idle, inspecting, holding, ready, running, stopped (stop guard, finger still down), result.
  Pointers are tracked by id (`p:<pointerId>`, `k:<key code>`); a new hold only starts when no pointer is down.
  A release after the hold time starts the timer even if the hold-timeout tick was late.
- **Timestamps**: start = `event.timeStamp` of the release, stop = `event.timeStamp` of the press.
  The display (rAF writing a Text node via ref) never influences the result.
- **No React work during a solve**: the phase is written to `data-phase` on the root element and CSS hides
  the chrome. React state changes only after the stop (solve recorded, scramble advanced, queue resumed).
- **cubing.js**: Turbopack cannot bundle its search worker. `scripts/build-cubing.mjs` bundles it with
  esbuild (cubing.js supports esbuild explicitly) into static files that the app loads with a native
  `import()` (`lib/scramble/cubing.ts`). cubing.js itself generates scrambles in a Web Worker.
- **Next.js 16** (latest stable at project start), TypeScript 6.0 (typescript-eslint does not support 7 yet),
  ESLint 9 (eslint-plugin-react does not support 10 yet). `agentRules: false` stops `next dev` from writing AGENTS.md.
- Playwright is pinned to 1.63.0 to match the browsers preinstalled in the cloud sandbox.
- **Data layer** (`lib/data/dataStore.ts`): IndexedDB via Dexie is the source of truth. The active
  session's solves are cached in memory (validated once on load) and patched after each commit;
  `liveQuery` is not used because it would re-read 20k solves after every solve.
    At start-up and on a session switch the newest `N_FIRST_SOLVES` (200) are read first and the timer starts with them
    (`bSolvesComplete: false`); the rest follows. Whole-session values (counts, bests, PB confetti,
    Stats / Times use `useCompleteData()`: no solves until complete, empty-session layout meanwhile, no CLS) wait for `bSolvesComplete`.
  - Every solve write: record into the localStorage write-ahead log (synchronously, inside the stop
    handler), then one Dexie transaction, then WAL entry removed and cache updated. The UI shows a
    solve as saved only after the commit. Failed writes stay in a pending queue (red banner, retry
    1 s / 3 s / 10 s / 30 s, "Retry now"); the WAL is replayed on the next start (newer updatedAt wins).
  - Edits build on the newest known version of a solve (cache, pending, in flight); solves committed while the
    session is being read are applied on top of the rows (`loadWrites`).
  - Other writes (sessions, trash) are applied only on success; failures show a dismissable banner.
  - Deletes are soft (`deleted: true`) with undo; "Empty trash" is the only hard delete.
  - Invalid stored records are skipped, listed as quarantine (banner) and logged; never deleted.
  - Other tabs are notified via BroadcastChannel and reload; reloads are deferred while a solve runs
    (`pause()` / `resume()`).
  - Error log: last 100 entries in IndexedDB (memory fallback), no personal data.
- **Schema versions**: `defineSchema()` in `lib/db/database.ts`. New versions need an `upgrade()` that never
  drops data and a test in `tests/unit/dbMigration.test.ts` migrating sample data of the previous version.
- Data store access (`getDataStore()`) only in handlers/effects, never during render (SSR prerender).

## Feature docs

Per-feature detail lives in `docs/`. Before changing a feature, read its file; record new decisions
there (not here) in the same style. Add a new file and a row below for a new area.

| File | Covers |
| --- | --- |
| `docs/timer.md` | Timer behaviour on the timer screen: inspection, display, multiphase, gestures, header pill, scramble bar, zen mode, stats card on the timer. |
| `docs/scrambles.md` | The WCA events and every scramble type (subsets, BLD helper, other puzzles). |
| `docs/events.md` | Untimed events (FMC, MultiBLD) and comp sim rounds. |
| `docs/stats.md` | Average rules, the Stats tab, daily stats, custom stats and record crowns. |
| `docs/ui.md` | Settings, design system, themes, background image, motion, PWA / offline, CSP and the Times / Sessions tabs. |
| `docs/tools.md` | The Tools list: Timer Only, Scramble Only / Generator, Calculator, Versus, Goals, Solver, Alg Trainer, Friends (on the timer), Battle royale, Cube Battle, Manchester Prestige, Weekly Competition. |
| `docs/data-io.md` | Export formats, import, backup reminder. |
| `docs/sync.md` | WCA sign-in, sync protocol and storage, few requests (free plan: read before adding anything that polls), sync nudge, admin page, user feedback. |
| `docs/cubetime-parity.md` | CubeTime reference: what CubeTime does, and the accepted exceptions. |
| `docs/device-checklist.md` | Real-device checks (update after phases 4 and 7). |

## Deployment

- Vercel project `timeroni` (Hobby, team `pixelwizard23-8437s-projects`), linked to `tobipch/timeroni`.
  Production URL: https://timeroni.vercel.app. Production branch: `main` (every push to `main` deploys;
  other branches get protected preview URLs). Environment variables for sync (Production): `AUTH_WCA_ID`,
  `AUTH_WCA_SECRET` (WCA OAuth app, redirect URI https://timeroni.vercel.app/api/auth/callback/wca, scope
  `public`), `AUTH_SECRET` (random, e.g. `openssl rand -base64 32`), `MARIADB_URL` (MariaDB 10.11 on
  Hostpoint, `mysql://...@tobipch.mysql.db.hostpoint.ch:3306/tobipch_timeroni`, Production only; previews have no database; moved from Neon 2026-12-22,
  docs/sync.md "Database move"). Migrations run in the build when it is set. Functions run in
  Frankfurt (`vercel.json` regions `fra1`). `SYNC_PAUSED=1` pauses every database write (maintenance). `ADMIN_WCA_IDS`
  (Production): WCA IDs that may open /admin.
- PR #1 (phases 1-7) is merged: `main` is the source of production (every push deploys).
- Development workflow (user decision): small changes go straight to `main` (also pushed to the work
  branch) so they are live in 1-2 minutes. Locally only lint, typecheck and the affected E2E specs run;
  CI runs the full suite after the push, and a red CI is fixed with the next change.
- On Vercel, Next.js serves built assets under `/_next/static/immutable/...` (locally `/_next/static/...`);
  the precache list is built from the real build output, so both work.

## Status

- Phase 1 (timer core): done.
- Phase 2 (local storage and sessions): done.
- Phase 3 (statistics): done.
- Phase 4 (PWA and offline): done.
- Phase 5 (import / export): done (export package 6e, import, backup reminder, round-trip tests).
- Phase 6 (WCA login and sync): done and live (env variables set, functions fra1; database MariaDB on Hostpoint since 2026-12-22).
- Phase 7 (settings and polish): done (2026-12-07). Gradient (accent) setting, font settings (preview,
  casualness, cursive), detailed time trend, no duplicate "Session 1" on new devices, accessibility
  check (axe WCAG 2.1 AA in both themes, `tests/e2e/a11y.spec.ts`), Manchester Prestige tool, Cube Battle tool,
  theme presets and background image, Goals / Solver / Alg Trainer tools (PLL, OLL, COLL, ZBLL, CMLL, CLL, EG, L4E, Square-1 EO / CP / EP / PBL, 3BLD) and daily stats, FMC /
  MultiBLD entry with event clock, empty room cleanup, record crowns, Help & About (privacy text for sync, record
  crowns and rooms; license list incl. the FTO solver's MIT notice). Left open on purpose (web limits): haptic
  intensity / type (only `vibrate`), "Show Previous Time" (iPad-only panel in CubeTime).
