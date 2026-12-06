# Timeroni

Speedcubing timer as a PWA (Next.js). UI language: English only.

**CubeTime parity (user decision):** Timeroni reproduces CubeTime's behaviour and look as exactly as
the web allows. Where the original project spec and CubeTime disagree, CubeTime wins. Data safety
(WAL, soft delete/trash), offline support and timing accuracy stay. Implementation is our own code
("variant 2"): CubeTime's source (GPL-3.0) may be read to understand behaviour, but its code is never
copied or translated line by line, so Timeroni stays free to choose its license (App Store via
Capacitor). Assets only under their own licenses: SF Symbols are not allowed (Apple license) -> use
the closest free icons; the Recursive font (SIL OFL) is allowed.

## Commands

| Command | Purpose |
| --- | --- |
| `npm run dev` | Dev server (runs `npm run vendor` first) |
| `npm run build` / `npm start` | Production build / server (build runs `vendor` first) |
| `npm run vendor` | Bundles cubing.js with esbuild into `public/vendor/cubing/` (gitignored) |
| `npm run lint` | ESLint, zero warnings allowed |
| `npm run typecheck` | `tsc --noEmit` |
| `npm test` / `npm run test:coverage` | Vitest unit tests / with coverage thresholds (95 %) |
| `npm run e2e` | Playwright, all 3 projects (builds and starts the app itself) |
| `npm run e2e:local` | Playwright without WebKit (WebKit cannot be downloaded in the cloud sandbox; CI runs it) |
| `npm run lighthouse -- <url>` | Lighthouse mobile performance, median of 3 must be >= 0.9 (needs a running prod server) |
| `node scripts/generate-icons.mjs` | Re-render the PNG icons from `scripts/icon.svg` |
| `npm run db:generate` | New SQL migration in `drizzle/` after changing `lib/server/db/schema.ts` |
| `npm run db:migrate` | Apply migrations to `DATABASE_URL` (also runs before every `npm run build`; skipped without it) |
| `E2E_DATABASE_URL=postgres://... npx playwright test tests/e2e/sync.spec.ts tests/e2e/prestige.spec.ts tests/e2e/battle.spec.ts` | Sync, Manchester Prestige and Cube Battle E2E against a real Postgres |

CI (`.github/workflows/ci.yml`): lint, typecheck, unit tests with coverage, build, E2E (Chromium + WebKit) and
Lighthouse on every push. Real-device checks: `docs/device-checklist.md` (update after phases 4 and 7).

## Structure

```
app/                  layout (AppShell, metadata, theme script), fonts.ts (Recursive), / (timer), /times, /stats, /sessions, /settings, /tools, /export, /import, manifest.ts,
                      sw.js/route.ts (service worker, generated at build time), globals.css,
                      api/auth/[...nextauth] (Auth.js), api/account (configured? signed-in user), api/sync,
                      /admin + api/admin (basic numbers for admins)
components/           ErrorBoundary, Modal (native <dialog>, portalled to body, close button), VirtualList (fixed row height), Icons (own SVGs),
                      PuzzleIcon (puzzle / session type icons), fitText (font size that fits long values)
components/shell/     AppShell, AppNav (bottom / side), DataBanners (storage errors, update banner),
                      InstallHint (iOS), useServiceWorker, useAppearance, useSessionValuesMigration
components/timer/     TimerScreen (engine wiring), TimerStats, ScrambleBar, ScramblePreview, PenaltyBar,
                      ManualEntry, UndoToast, CountEntry (FMC / MultiBLD entry, EventClock)
components/session/   SessionsScreen (CubeTime list, cards, long-press menu, New Session / Customise),
                      SessionPill (header, playground puzzle picker), TargetInput
components/times/     TimesScreen (CubeTime grid, search, sort/filter menu, select mode, long-press menu,
                      comp sim rounds, trash), SolveDetail ("Time Detail" sheet)
components/settings/  SettingsScreen (Account card, CubeTime cards General / Appearance / Help & About Us, then
                      storage status and error log), AccountCard (WCA sign-in, sync status)
components/stats/     StatsScreen (CubeTime blocks), CompsimBlocks, StatsBlock, TrendChart + DistributionChart (SVG/CSS),
                      TrendDetail (sheet: all solves, zoom, DNF marks, selectable points),
                      StatsDetail (average sheet), DailyBlock (heatmap, streak, day, last 7 days)
components/tools/     ToolsScreen (/tools, CubeTime's Tools list), ToolHeader, TimerOnlyTool, ScrambleOnlyTool,
                      ScrambleGeneratorTool, CalculatorTool, RoomTimer (timer of the rooms tools); goals/ (GoalsTool),
                      solver/ (SolverTool), algs/ (AlgTrainerTool, CaseDiagram); versus/ (Versus),
                      battle/ (Cube Battle: BattleTool lobby, BattleRoom, useBattleRoom polling), prestige/ (Manchester Prestige: PrestigeTool
                      lobby, PrestigeRoom, StoryCard, PrestigeFx (popup, legends, finale), art.ts / artSecret.ts /
                      fxArt.ts scenes, sound.ts, usePrestigeRoom polling)
components/export/    ExportScreen (/export: pick sessions, pick formats, result), ImportScreen (/import: file,
                      preview, result), FlowResult (shared end screen)
lib/timer/            machine.ts (pure state machine incl. multiphase), time.ts, inspection.ts, manualEntry.ts,
                      gesture.ts (swipe recognition), eventClock.ts (FMC / MultiBLD clock)
lib/stats/            average.ts (aoN, mean, trimming), rolling.ts (all windows, best), format.ts (formatStat),
                      charts.ts also has the detailed-trend helpers (trendScale, trendY, visible range, zoom),
                      summary.ts (session stats, quick stats, BLD, phases, isBestSingle), prediction.ts
                      (BPA/WPA, target), charts.ts (window trimming, distribution, trend, smooth path),
                      shareText.ts (Copy Average text), compsim.ts (rounds, compsimStats), calculator.ts (Tools),
                      daily.ts (day keys with day start, day summaries, streak, heatmap), multi.ts (MultiBLD
                      points, ranking, limit, summary)
lib/records/          Record crowns: countries.ts (WCA countries / continents), records.ts (WCA units, tiers, hits),
                      client.ts (device cache, useRecords); app/api/records (WCA API proxy)
lib/goals/            goals.ts (Zod model in the settings, progress, titles), client.ts (today's solves, announce once)
lib/solver/           firstSteps.ts (optimal cross / xcross / xxcross / eocross / first block / 2x2x2 / 2x2x3 /
                      eoline, 2x2 face / layer; tables + IDA*)
lib/algs/             pll.ts (21 PLL cases), sets.ts (the sets, corner shapes, case setups), cube.ts (state codes,
                      AUF, top stickers), pyraminx.ts (moves, sticker model, net), data/*.ts (generated cases),
                      trainer.ts (device state per set, weighted pick)
lib/db/               schema.ts (Zod model), database.ts (Dexie schema versions), wal.ts (write-ahead log)
lib/data/             dataStore.ts (local-first data layer), client.ts (singleton + useData hook)
lib/export/           formats.ts (CSV, ODS, csTimer JSON, Timeroni backup), zip.ts (stored zip), run.ts,
                      backupReminder.ts (30-day reminder)
lib/import/           parse.ts (Timeroni backup / csTimer JSON, Zod, size limits), plan.ts (duplicates, targets)
lib/sync/             syncNudge.ts (sync card rules), protocol.ts (wire format + version, Zod, merge rule), compactSolve.ts (server storage format), engine.ts (push/pull rounds, lock, backoff,
                      status), settingsSync.ts, client.ts (browser wiring, triggers, account), account.ts
lib/prestige/         Manchester Prestige: rules.ts (rounding, Wiise / Marokanner, sum, Root / PB segments),
                      story.ts (levels, events, seeded journey, storyState), secret.ts (secret journey), i18n.ts (Swiss German / English),
                      protocol.ts (Zod wire format), client.ts (device identity, API calls, state merge)
lib/battle/           Cube Battle: rules.ts (winners, ranking, standings), protocol.ts (Zod wire format), client.ts
                      (device identity, API calls, state merge)
lib/admin/            stats.ts (Zod model of the admin numbers, formatBytes)
lib/server/           auth.ts (Auth.js + WCA provider), sync.ts (handleSync, users, rate limit), prestige.ts (rooms),
                      admin.ts (admin WCA IDs, touchLastSync, adminStats),
                      battle.ts (Cube Battle rooms), env.ts,
                      db/schema.ts (Drizzle), db/client.ts (postgres.js); migrations in drizzle/
lib/scramble/         events.ts, cubing.ts (runtime loader), scrambleQueue.ts (prefetch, pause, retry), batch.ts (generator)
lib/platform/         haptics.ts (triggerHaptic), wakeLock.ts, audio.ts (unlock, voice/beep), confetti.ts,
                      saveFiles.ts (share sheet on touch devices, downloads elsewhere)
lib/pwa/              precache.ts (asset list + version hash), serviceWorkerSource.ts, swClient.ts (update flow)
lib/settings/         schema.ts (Zod model, no React; server-safe), settings.ts (localStorage store, reset
                      groups, migrations), storageKey.ts, themeScript.ts (pre-paint appearance override),
                      gradient.ts (static / dynamic gradient)
scripts/              build-cubing.mjs + cubing entry files, migrate.mjs (database migrations), gen-algs/ (Alg
                      Trainer generator: search3.ts IDA*, gen.ts, write.ts, oll.ts)
tests/unit/           Vitest (fake-indexeddb for the data layer, PGlite = in-process Postgres for the server)
tests/e2e/            Playwright (helpers.ts dispatches synthetic PointerEvents; load.spec = 20k solves)
```

## Working style

- Ask the user only for genuine decisions or blockers. When a sensible default exists, take it,
  state it in the summary and continue (user instruction).

## Conventions

- TypeScript strict, `noUncheckedIndexedAccess`, no `any`. Zod at system boundaries.
- Variable prefixes: `el` DOM elements, `n` numbers/indices, `b` booleans (also for props/fields).
  Other types (strings may use `s`, arrays `a`, maps `M_`) have no mandatory prefix. Not lint-enforced.
- `const` by default, `let` only when reassigned. Small functions, comments only for non-obvious things.
- Typed times also accept a decimal comma ("12,50"). Times are stored as integer milliseconds (`truncateSingle` floors raw durations). Display precision is the
  global setting "Times Displayed To" (`nTimesDp`, 3 d.p. default as in CubeTime, or 2): singles are truncated
  (`formatMs`), averages rounded half up (`formatAverageMs` / `roundToPrecision`). No 10-minute special case.
- No `catch` without handling: show the error, log it, or explain in a comment why it is expected.
- ASCII only in code and docs.

## Key decisions

- **Timer engine**: `lib/timer/machine.ts` is a pure reducer `transition(state, event, config)`.
  Phases: idle, inspecting, holding, ready, running, stopped (stop guard, finger still down), result.
  Pointers are tracked by id (`p:<pointerId>`, `k:<key code>`); a new hold only starts when no pointer is down.
  A release after the hold time starts the timer even if the hold-timeout tick was late.
- **Timestamps**: start = `event.timeStamp` of the release, stop = `event.timeStamp` of the press.
  The display (rAF writing a Text node via ref) never influences the result.
- **No React work during a solve**: the phase is written to `data-phase` on the root element and CSS hides
  the chrome. React state changes only after the stop (solve recorded, scramble advanced, queue resumed).
- **Inspection**: starts at the release of the first tap (as CubeTime, tester request; the press only arms it,
  `bArmed` on the idle / result state; a second finger, cancel, swipe or blur disarms) (WCA 15 s). Leaving
  the app (visibility hidden) during inspection drops the attempt instead of a background 0.000 DNF. Only
  the timer field starts attempts: the scramble area and the footer take their own touches (pointer-events). <=15000 ms none, <=17000 ms +2, beyond: the attempt
  ends immediately as DNF (raw time 0). Alerts at 8/12 s: voice or beep optional. As in CubeTime: colour
  yellow from 8 s, orange from 12 s, red from 15 s; "[+2]" next to the time after 15 s; counting down shows
  15 ... 0 and then "-"; "Cancel" under the time (setting "Show Cancel Inspection", default on).
- **Timer display** (CubeTime): 56 px idle / 70 px running (66 / 88 from 48rem). Grey while no scramble is
  there; then the timer does not start (presses become swipe-only, gestures keep working). New sessions
  have a 0.5 s hold time.
- **Events**: the 17 WCA events of `lib/scramble/events.ts`, FTO included (user request; cubing.js random
  state, csTimer id `ftoso`, comp sim Ao5).
- **Scramble types** (user picks from csTimer's list, own code, `docs` of the picks: artifact "Scramble
  Type Picker"): `Session.scrambleType` (none = WCA random state; comp sim always WCA, Timer Only none),
  every solve stores the type its scramble had (`Solve.scrambleType`, compact sync key `y`; plain
  `[a-z0-9_]` strings so older app versions accept new ids). Queue key "333" or "333:pll"
  (`scrambleKey`). 3x3x3 subsets (`lib/scramble/subsets.ts`): a random state where only the named
  slots are scrambled (parity and twist sums fixed), solved by cubing.js
  (`scrambleFor3x3x3State` in the vendor bundle), the inverted solution is the scramble ("X2'" written
  "X2"). Stage 1 types: edges, corners, PLL, OLL, LL, LSLL, ZBLL, COLL (edges solved up to AUF), ZBLS
  (same states as LSLL), cross solved, Roux 2nd block, CMLL, LSE; for 3x3, OH, 3BLD, FMC. UI: the tag
  in the timer pill (grey "WCA" / blue type) opens the "Scramble Type" sheet (`ScrambleTypeSheet`:
  search, group chips, check); a change while the session has solves of another type asks "Switch to
  X?" (Switch this session / New session for X / Cancel). BLD helper (`lib/scramble/bldMemo.ts`,
  `BldMemoLine`, setting "Show BLD memo letters" (`bShowBldMemoLetters`), default off (user request), 3BLD sessions): own 54-sticker 3D model,
  centers turned home after wide moves, Speffz letters from buffers UF / UFR, cycle breaks into U / D
  stickers first, twisted / flipped pieces as two letters, "parity" for an odd edge count; shown under the
  scramble with hide / show. BLD helper scramble type (`bldspec`, user request: csTimer's "BLD helper"
  tool, own code; `lib/scramble/bldScrambles.ts`, sheet `BldSpecSheet` from the Scramble Type sheet, global
  synced setting `bldScrambleSpec`): per corners / edges buffer piece + state (any / solved / twisted in place
  / in a cycle / combinations), fixed pieces (solved or twisted), ranges for twisted pieces in place, extra
  cycles and targets (cycle with the buffer: length - 1 letters, others length + 1), parity any / even / odd.
  States are uniform among all that fit: each piece type is counted exactly by cycle structure (home pieces,
  twisted ones, cycle type of the rest; brute-force tested, matches csTimer's example 2.044e10) and drawn by
  weight; the queue key carries the spec as JSON ("333bf:bldspec:<json>") so a change refills the queue; a
  solved state becomes "U U'" as in csTimer. 2x2x2 types (`random2x2State`, solved by cubing.js `experimentalSolve2x2x2`,
  which returned shortest solutions in every probe): Optimal, EG (all), CLL, EG1 (bottom adjacent swap),
  EG2 (diagonal swap), TCLL / TCLL+ (front right bottom corner orientation 1 = clockwise) / TCLL-, LS.
  Easy cross (2-4 random turns from solved place the cross, everything else random: cross solvable in at
  most that many moves) and easy xcross (3-5 turns, cross + front right pair), `easyCrossState`, own face-turn
  tables equal to cubing.js's (tested). 2GLL (`random2gllState`: edges oriented, corners solved relative
  to each other, random AUF; solved by cubing.js). Move subsets (`lib/scramble/moveScrambles.ts`): 2-gen
  <R,U> (25), domino <U,D,R2,L2,F2,B2> (30), half turns (25), LSE <M,U> (20) are random-move scrambles in
  the subset (no same face twice, never three turns on one axis), not random state (a solver per subset
  would be needed); marked "random moves" in the sheet. Pyraminx (`lib/scramble/pyraminx.ts`, cubing.js layout: CORNERS = centers, CORNERS2 = tips; solved by
  cubing.js `solvePyraminx`): L4E (centers + a V of the two back bottom edges solved, AUF random), Top first
  (U center + its 3 edges solved), 4 tips (every tip twisted), No bar (no edge attached to a center, checked
  by turning each vertex back by its center's twist). Skewb (`lib/scramble/skewb.ts`, own 30-sticker model,
  WCA moves R = DRB, U = UBL, L = DLF, B = DBL, tested against cubing.js): a random 25-move walk kept when it
  fits (No bar: no corner sticker has its face's center colour; Last layer: D layer solved), solved by
  cubing.js `solveSkewb` and inverted. Square-1 (`lib/scramble/square1.ts`, own two-phase solver, approach
  read from sq12phase (GPL, no code taken); cubing.js's generic search hangs on deep Square-1 states): units as
  cubing.js (top corners 0-1 / 3-4 / 6-7 / 9-10, bottom edges 12 / 15 / 18 / 21, checked against cubing.js
  scrambles); phase 1 = exact table over (top shape, bottom shape, reading parity) to a square shape phase 2
  can solve; phase 2 = IDA* over corner / edge places, layer offsets 0-2 and middle (two distance tables);
  phase 2 gets a node budget, failed attempts restart with 1-3 random slashes (starts already tried are
  skipped). Median ~0.1 s, worst ~1.5 s, ~14 slashes; runs in a module worker
  (`scripts/solver-worker-entry.ts` -> `public/vendor/cubing/solver-worker.js`, also used for FTO). CSP = every shape equally
  often, pieces and middle random; PLL = cube shape, bottom and middle solved, top permuted (parity included).
  Megaminx (`lib/scramble/megaminx.ts`, cubing.js layout, piece sets from its move tables): PLL, LL, LSLL
  (F-R slot: corner 19, edge 2), S2L (D face + its five pairs solved, rest random); solved by cubing.js
  `solveMegaminx` (~0.1-0.3 s, long face-notation scrambles: U F L BL BR R FR FL DL B DR D). 4x4 <R,r,U,u>:
  random moves (40), r / u are wide as cubing.js reads them. FTO (`lib/scramble/fto.ts`, own state code, behaviour
  read from csTimer): L3T (corners 0-2, uf centers 0 1 2 3 7 11), L4T (corners 0-3, uf 0 1 2 3 6 7 9 11), edges /
  centers / corners only; solved in the solver worker by Chen Shuang's FTO solver (MIT, copied from cubing.js
  0.66.1 into `scripts/vendor/fto-cs0x7f.ts` with its notice, plus small exports; lint-ignored), which may
  end in a whole-puzzle rotation (equivalent for practice); up to ~7 s for corners only. 4x4 LL / ELL
  (`lib/scramble/bigCube.ts`): a reduced 4x4 last layer = 3x3 LL (ELL: edges only) plus independent OLL parity
  / PLL parity (each 1/2, conjugated by a random U turn so corners stay; WCA moves, 2R = Rw R'), then the 3x3
  part from cubing.js; tested on cubing.js's 4x4 (only last-layer pieces move, centers keep their colours).
  TPR-4x4x4-Solver (cs0x7f, dual GPLv3 / MIT) was considered for full 4x4 states but is too heavy for the
  browser (20 MB tables, seconds of init). Dropped by the user: 4x4 edges / centers only and big-cube edges
  (no JS solver for big-cube states; commutator scrambles would be 80-150 moves).
- **cubing.js**: Turbopack cannot bundle its search worker. `scripts/build-cubing.mjs` bundles it with
  esbuild (cubing.js supports esbuild explicitly) into static files that the app loads with a native
  `import()` (`lib/scramble/cubing.ts`). cubing.js itself generates scrambles in a Web Worker.
- **Next.js 16** (latest stable at project start), TypeScript 6.0 (typescript-eslint does not support 7 yet),
  ESLint 9 (eslint-plugin-react does not support 10 yet). `agentRules: false` stops `next dev` from writing AGENTS.md.
- Playwright is pinned to 1.63.0 to match the browsers preinstalled in the cloud sandbox.
- **Data layer** (`lib/data/dataStore.ts`): IndexedDB via Dexie is the source of truth. The active
  session's solves are cached in memory (validated once on load) and patched after each commit;
  `liveQuery` is not used because it would re-read 20k solves after every solve.
  - Every solve write: record into the localStorage write-ahead log (synchronously, inside the stop
    handler), then one Dexie transaction, then WAL entry removed and cache updated. The UI shows a
    solve as saved only after the commit. Failed writes stay in a pending queue (red banner, retry
    1 s / 3 s / 10 s / 30 s, "Retry now"); the WAL is replayed on the next start (newer updatedAt wins).
  - Other writes (sessions, trash) are applied only on success; failures show a dismissable banner.
  - Deletes are soft (`deleted: true`) with undo; "Empty trash" is the only hard delete.
  - Invalid stored records are skipped, listed as quarantine (banner) and logged; never deleted.
  - Other tabs are notified via BroadcastChannel and reload; reloads are deferred while a solve runs
    (`pause()` / `resume()`).
  - Error log: last 100 entries in IndexedDB (memory fallback), no personal data.
- **Schema versions**: `defineSchema()` in `lib/db/database.ts`. New versions need an `upgrade()` that never
  drops data and a test in `tests/unit/dbMigration.test.ts` migrating sample data of the previous version.
- **Settings** (package 3, as in CubeTime): all timer settings are global (localStorage, Zod, clamped):
  General (Use Inspection + counts down / cancel / alert + type, Hold Down Time 0.5 s, Timer Mode Timer /
  Typing, Timer Update None / 0-3 d.p., draw scramble, stats, zen button, Show Solve Deletion Prompt,
  Haptic Feedback, Gesture Activation Distance 20-300 (default 50; swipe starts at half of it), Times
  Displayed To) and Appearance (Gradient Static / Dynamic, confetti, appearance override; "Font Settings":
  Scramble Size 15-36, Preview + fullscreen preview, Font Weight 300-800 via `--font-weight-recursive`,
  Font Casualness, Cursive Font). Gradient (`lib/settings/gradient.ts`, CubeTime's
  ten time-of-day gradients): Dynamic sets `--color-gradient-from/to` on html (pre-paint script +
  `useAppearance`, checked every minute); Static removes them (theme blue). The export / import end screen
  always uses the static gradient. Reset buttons per card. Deviation: the deletion prompt defaults to on
  (user decision). Session.settings keep only the comp sim target (edited in the timer header); the old
  per-session hold / inspection / manual entry values were copied to the global ones once
  (`useSessionValuesMigration`); Phase 1 values still go into the first session and from there here.
  "Hide time while solving" became Timer Update: None ("..." while running).
- **Multiphase**: `phasesMs` are cumulative split points (truncated), the last equals `timeMs`.
  Guard (user request, phase 2 was ended at 0.01 by a second hand / bouncing finger): after a split a
  press only counts once every finger is lifted and `N_MIN_PHASE_MS` (300 ms) have passed.
- **FMC and MultiBLD** (user request, approved prototype "FMC & MultiBLD"): not timed; the timer area of a
  333fm / 333mbf session (any type but Timer Only) is an entry form (`components/timer/CountEntry.tsx`).
  FMC: move count 1-80 (stepper, DNF chip), optional solution (OBTM count, `lib/scramble/fmc.ts`: face and
  wide moves 1, rotations 0, slices / lower-case wide invalid; checked against the scramble with the BLD
  helper's sticker model, saved as the comment). Stored as timeMs = moves x 1000 (`N_MS_PER_MOVE`), so every
  average works unchanged; display precision `"moves"` (`Precision`, `precisionFor(event, nTimesDp)`:
  singles "28", averages "28.33"); FMC has no +2 and adds no solving minutes (daily, goals). MultiBLD: new
  event `333mbf` (not in multiphase / comp sim / Versus / Cube Battle / goals), `Solve.multi {solved,
  attempted}` (compact sync key `m`, export columns Solved / Attempted, csTimer type r3ni), timeMs = the
  attempt's time (whole seconds), penalty dnf when invalid. Rules (WCA 9f12c / H1b, `lib/stats/multi.ts`):
  points = solved - unsolved, DNF below 0 points or with 1 solved, ranking points > time > fewer unsolved,
  limit 10 min per cube up to 60 min (a time over it is refused); 2-100 cubes (user request; scramble field max 12000 characters, older app versions skip longer ones). One 3BLD scramble per cube made by the
  entry itself (no queue), stored joined with line breaks. Stats card BEST / LAST / MEAN POINTS (DNF = 0) /
  ACCURACY; Stats tab `MultiBlocks` (no trend / distribution, daily counts only); Times cells "7/8 52:10" /
  "DNF (1/2)", no penalty menu. Clock (`lib/timer/eventClock.ts`): FMC 60:00 down, MultiBLD up to the
  limit; wall clock, kept in localStorage `timeroni.eventClock.v1` (survives a reload or locked screen),
  full screen, beep + haptic at 5 min left, alarm at the end (FMC: entry stays; MultiBLD: the limit becomes
  the time, H1b1); MultiBLD stops with a tap, FMC with "Finish early" twice. Older app versions skip 333mbf
  solves (Zod enum) until they update.
- **Comp sim**: rounds are fixed by `Solve.roundId` (extension of the spec model). New solves only fill the
  newest round (same event, not full); a round that loses a solve stays "incomplete", nothing shifts.
  Round size 5 (Ao5, 3BLD included: user request, as the WCA counts it now), 3 for 666/777/4BLD/5BLD/FMC (Mo3;
  4BLD / 5BLD show best of 3 plus mean). 3BLD rounds started before 2026-12-06 08:58 UTC keep best of 3
  (`N_333BF_AO5_SINCE`, by the round's first solve), so finished old rounds stay finished.
- Data store access (`getDataStore()`) only in handlers/effects, never during render (SSR prerender).
- **Statistics** (`lib/stats/`, pure, integer ms in, exact values out, rounded only for display):
  - Trimming as in CubeTime (user decision, deviates from the original spec for ao50): 1 per end up to
    12 solves, otherwise floor(N / 20) per end (ao50: 2, ao100: 5, ao1000: 50). More DNFs than trimmed
    per end -> DNF. Averages/means are exact (`sum / count`); rounding happens only when they are displayed.
  - Mean excludes DNFs and includes +2 (as CubeTime). Standard deviation: sample (n - 1) over non-DNF.
  - Best average: lowest over consecutive windows; a DNF window counts only if nothing else exists;
    ties go to the later window (as CubeTime). Fewer solves than N -> no value ("-").
  - BPA/WPA: 5th solve assumed best / DNF. Target: slowest next single (whole ms) so that the exact ao5 is at
    or below the session's target (binary search with the real average function). Standard sessions use the last 4
    solves, comp sim the current round with 4 solves.
  - Rolling averages keep a sorted window with running sums; 20k solves with all windows up to ao1000:
    ~21 ms (Node). The timer screen only computes current values (~1 ms).
  - No csTimer reference test (dropped by the user); hand-computed cases + fast-check properties instead.
- **Stats tab** (package 5, CubeTime's StatsView): title "Stats", pill, then CURRENT STATS (AO5/AO12/AO100,
  160 px) | SOLVE COUNT + SESSION MEAN (75 px each); BEST SINGLE (gradient, opens the solve) + BEST STATS
  (AO12/AO100) | BEST AO5 (215 px, gradient text, its 5 times, trimmed in parentheses); AVERAGE PHASES
  (multiphase; each phase its own colour in bar and legend dots, blue / orange / green / purple / yellow / pink /
  teal / red, user request); TIME TREND (last "Time Trend Show" non-DNF singles, smoothed gradient line, optional
  glow / 1.2 s draw-in; tap = "Time Trend" sheet: `TrendDetail`, CubeTime's detailed trend over every solve
  (comp sim: every finished round), scrolled sideways, magnifier zoom 2-100 px per solve, DNFs as grey
  crosses with grey segments, gradient area under the accent line, 6 axis values with 2 d.p.; press and
  hold (touch) / click (mouse) / arrow keys select the nearest solve and show its card, the card or Enter
  opens Time Detail (comp sim: the round's Stats Detail); only the visible range +-100 solves is drawn); TIME DISTRIBUTION (10 % per end as "<" / ">"
  buckets, up to 8 bins, median line; needs 4 solves). Tappable blocks overlay0, others overlay1.
  Averages open "Stats Detail" (also from the timer card): value, event | name, Copy / Share Average
  ("Generated by Timeroni", CubeTime's text format), times newest first. Own SVG/CSS charts (uPlot removed);
  20k solves render in ~150 ms. BLD success rate, DNF count and standard deviation are no longer shown
  (not in CubeTime; `bldStats` / `standardDeviation` stay in lib). Comp sim sessions (`CompsimBlocks`,
  `compsimStats` over completed rounds): CURRENT (newest round + its times) | BEST SINGLE, AVERAGES
  (round count) | BEST (gradient, best round), TARGET, REACHED (n/total), REACHED TARGETS bar, CURRENT /
  BEST MO10 AO5 (mean of 10 round results, DNF if one is DNF); trend and distribution chart the round
  results; rounds open Stats Detail with their own solves. Blindfolded events (user choice "C", 3/4/5BLD,
  not comp sim): CURRENT STATS AO5 / SUCCESS (2 d.p.) / WO50; "SOLVES · SUCCESS" ring block (rate,
  n / total, MEAN) instead of SOLVE COUNT + SESSION MEAN; BEST STATS = best WO50 only (`rollingWeighted`;
  no Mo3, user: outdated); ACCURACY block before TIME TREND (`AccuracyChart`): the session split into 20
  equal consecutive parts (`accuracyBuckets`, needs 20 attempts), each part's success rate smoothed with
  its neighbours 1-2-1 (`smoothRates`), drawn as a monotone cubic curve (`monotonePath`, no overshoot)
  from 0 to 100 % with a dashed 50 % line.
- **PWA / offline**: own small service worker instead of Serwist (Serwist's Turbopack integration pulls
  @swc/core + esbuild-wasm, ~60 MB, to produce the same thing). `app/sw.js/route.ts` is a static route
  that runs at build time, lists `.next/static`, `public/vendor`, `public/icons`, the manifest and the
  app pages (`A_APP_PAGES`), and embeds them with a content hash as version. App-shell model: everything precached on
  install (all or nothing), pages and assets served cache-first, other requests untouched. A new version
  waits; the update banner (hidden during a solve) activates it and reloads only on click. Failed
  installs are written to the error log. No service worker in dev (old ones are unregistered). The banner
  needs a real update (the worker is `registration.waiting` next to an older active one): WebKit reports
  a first install as "installed" after clients.claim() and would otherwise show it.
- **CSP** (production only, dev needs eval): static policy, no nonces so pages stay static and precachable.
  `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'` (Next bootstrap, cubing.js WASM), everything else
  `'self'`, `object-src 'none'`, `frame-ancestors 'none'`; img-src also allows the WCA avatar hosts.
- **Motion** (tester request, `app/globals.css`, only without reduced motion): dialogs slide in / out
  (@starting-style, allow-discrete; closed dialogs take no taps while fading), pages fade in after a tab change
  (`PageTransition`, opacity only so fixed layouts stay intact, not on the first load), the nav capsule grows,
  `rise-in` for the penalty bar / undo toast / attempts card, `press-give` on tappable stats blocks.
- **Design system** (CubeTime palette, `app/globals.css`): Tailwind colours are CSS variables redefined per
  theme (bg = base, surface = overlay0 cards, surface-2 = overlay1 groups, muted = grey; red/green/orange/
  yellow and the gradient #91B0FF -> #365DEB; `accent` = fill behind white text, `accent-text` = accent-coloured
  text, both nudged from CubeTime's values to reach WCAG AA). Light/dark follow the system; "Override System Appearance" +
  "Dark Mode" set `html[data-theme]`, applied before the first paint by the inline script
  `lib/settings/themeScript.ts` and kept in sync (incl. theme-color metas) by `useAppearance`. Cards get a
  shadow in light mode only. Font: Recursive (OFL, `@fontsource-variable/recursive`, Latin subset with
  wght + MONO axes, ~70 KB) via next/font/local (`app/fonts.ts`); `.font-mono` / `.time-display` use the MONO
  axis, weight 516 (timer 716). "Font Casualness" (CASL 0-1) and "Cursive Font" (CRSV) need the full file
  (~300 KB, @font-face "Recursive Full" in globals.css): it is used, and therefore downloaded by the page,
  only while html[data-font-full] is set (casualness > 0 or cursive; pre-paint script + `useAppearance`).
  The service worker precaches it with the other static assets, so it also works offline.
  Fields are at least 16 px (`@layer base` rule `max(1rem, 1em)`): iOS zooms in on smaller fields and stays
  zoomed after the form closes (the versus game was cut off at the sides).
  Focus ring: accent outline for mouse / keyboard; none at all on touch devices (`(hover: none) and
  (pointer: coarse)`, user request), also for focus the browser sets itself (dialogs).
  Tab bar: 50 px rounded bar 16 px from the sides, base colour on the timer, overlay0 elsewhere; selected
  tab = filled icon + 32 x 2.25 capsule (gradient on the timer).
- **Theme presets** (user request, approved prototype "Timeroni Themes"; `lib/settings/themes.ts`,
  `ThemeSetting` first in Appearance): Timeroni (original), Swisscubing (red gradient, also tints bg / cards),
  Matcha, Sunset, Lavender, Ocean, Sakura, Graphite. A preset sets custom properties on html (`--p-g1/2`,
  `--p-dark-*`, `--p-light-*` for accent, accent-text, bg, surface, surface-2); globals.css reads them with the
  original colours as fallbacks, so light / dark stays pure CSS. Applied pre-paint (themeScript) and by
  `useAppearance` (also the theme-color metas, `themeBackground`). Setting `themePreset` is synced (appearance
  key). A dynamic gradient still overrides the preset gradient. Every preset passes AA (`themes.test.ts`).
- **Background image** (user request, as csTimer; `lib/platform/backgroundImage.ts`, `BackgroundSetting`,
  `components/shell/BackgroundLayer.tsx`): one picture in its own IndexedDB (`timeroni-media` / `files` /
  `background`), scaled to <= 2048 px, JPEG 0.85 (EXIF rotation applied; files > 40 MB or not images refused).
  Device only: not synced, not exported; its settings (`bBgImage`, `nBgDim`, `nBgBlur`, `nBgCardOpacity`,
  `bgScope` timer / all) are not in `A_SYNCED_KEYS` and have their own reset (`A_BACKGROUND_KEYS`). The layer
  is fixed behind the page and sets `html[data-bg-on]`: body transparent, cards and tab bar translucent
  (color-mix with `--bg-card-opacity`), text shadow on the timer.
- **UI follows CubeTime's layout** (user request, own code and icons): black (dark) background, session pill
  top left (links to the Sessions tab), scramble centred in the upper half, bold time in the centre,
  two bottom cards (scramble image, stats 2x2). Icon-only tab bar: Timer, Times, Stats, Sessions, Settings.
  The time is anchored in the centre of the middle area; header and bottom cards have fixed heights (CLS).
  "0.000" is rendered in the static HTML; the effect takes over that Text node.
- **Header pill** (`SessionPill`, CubeTime): icon square (tap shows the session type name), session name
  (link to the Sessions tab, event in grey for standard sessions). On the timer: multiphase "PHASES: n";
  comp sim "SOLVE n" (n = solves in the current round + 1) and the target field (`TargetInput`, same
  value as in Settings). Right of the pill (timer only): the session's solve count, small and grey ("n solves",
  user request); it never shrinks, a long session name is truncated instead.
- **Scramble** (`ScrambleBar`, CubeTime): tap opens the "Scramble" sheet (text size -/+, drawing, Done);
  long press (500 ms, 10 px slop) or right click opens "Copy Scramble" / "Lock Scramble" ("Unlock
  Scramble"). A locked scramble is kept after solves; swipe right (or "+") asks "Unlock scramble?"
  (Unlock! / Cancel; Unlock! also gives a new scramble). Top right: lock icon (tap = same dialog) or a
  spinner while no scramble is there. The lock ends when the session changes.
- **Zen mode / confetti** (CubeTime): "Show zen mode button" (default off) adds a moon button top right;
  zen hides everything but the time (also the tab bar via `html[data-zen]`), a close button ends it.
  "Show Confetti" (default on): after a solve is committed, `isBestSingle` (incl. penalty, ties count,
  never DNF) triggers `lib/platform/confetti.ts` (canvas, 80 pieces from the stopping finger, skipped
  with reduced motion) and a success haptic.
- **Times tab** (package 4, CubeTime's TimeListView): title "Times" ("Select Solves"), pill, search bubble
  ("Search...", comments and time text), sort/filter menu (Phase for multiphase, Sort by Date / Time, Order
  Ascending / Descending (default newest first), Has Penalty, Has Comment; `lib/stats/timeList.ts`) and
  Timeroni's trash entry. Grid of 3 (55 px cells, overlay0, 17 px weight 650; selected indent0 + check),
  virtualized per row. Tap = "Time Detail"; long press / right click = Copy, Penalty, Move To (same event
  only, "Only compatible sessions are shown"), Delete. Select mode: Select All / Cancel, ellipsis menu
  (Copy, Penalty, Move To, Delete; nothing selected: Clear Session). Deletes ask per "Show Solve Deletion
  Prompt" and go to the trash (undo toast; the confirm text says so instead of "cannot be undone"). Comp sim:
  current round as a grid, older rounds as bars (average, times, trimmed in parentheses; tap = Stats
  Detail; long press = "Delete Solve Group"); no search, sort or select. "Time Detail": time (+2 / DNF
  with the raw time grey), event | time or date, scramble, drawing, OK / +2 / DNF, Copy / Share Solve
  ("Generated by Timeroni" format incl. phases and comment), Delete (prompt), SESSION (Move to...),
  PHASES, COMMENT ("Comment something...").
- **Sessions tab** (package 6, CubeTime's SessionsView): "PINNED SESSIONS" / "SESSIONS" (headers only when
  both exist), pinned first then by name (manual reordering removed). Cards 65 px (pinned 110 px with "N
  Solves", `getSolveCounts()`), background indent1, active card = overlay0 strip on the left, others fully
  overlay0; bubbles: event (standard) or type name, plus the event for multiphase / compsim. Tap = activate;
  long press = Customise (name, event, pin, compsim target), Pin / Unpin, Delete Session (confirm; soft
  delete with undo; disabled for the last session). "+ New Session" -> "Add New Session" (Normal: Standard
  Session, Multiphase, Playground; Other: Compsim, Timer Only) -> "New <Type> Session" (Session Name,
  description, phases 2-8, compsim target required, Session Event select + puzzle grid, "Pin Session?",
  Create). Types: `playground` changes its event from the timer pill (each solve keeps its event);
  `timeronly` generates no scrambles (no scramble text or image; the timer starts without waiting).
  Deviation: the event of standard sessions stays editable (earlier user decision).
  Puzzle icons: `components/PuzzleIcon.tsx` (`PuzzleIcon` = cubing/icons font, MIT, imported in
  globals.css; `SessionTypeIcon` own SVGs; `SessionIcon` = puzzle for standard, else type icon).
- **Tools** (package 6c, CubeTime's ToolsList): "Tools" bubble top right in Sessions -> /tools (Sessions tab
  stays selected). Each tool covers the screen (`html[data-tool]` hides the tab bar): Timer Only (same
  machine, global hold / inspection, nothing saved), Scramble Only, Scramble Generator (<= 5000,
  `lib/scramble/batch.ts`, list shown only when done), Calculator (`lib/stats/calculator.ts`), Versus (user
  request, approved mock-up; `components/tools/versus/`, `lib/versus/`): two players on one device. Versus
  sessions (players, any event + scramble type, optional "play to" points) live in localStorage only
  (`timeroni.versus.v1`, Zod per session, invalid ones skipped and logged; not synced, not exported, not in
  the normal sessions). Game: two `.timer-root` halves (top turned 180 degrees on a phone, side by side in
  landscape), each its own machine via `useHalfTimer` (global hold / inspection, pointers by id), the score
  band in the middle (event, round, close). A round opens with the next queue scramble only when both
  results of the last one are in; a win is the lower effective time, equal times or two DNFs tie (1 point
  each); the winner half glows with confetti, an own SVG crown and "NAME WINS", the loser dims with "+diff", "+1"
  pops beside the score (outside: left of player 1's, right of player 2's); 2.2 s later the next round. Penalties of a player's last result can be changed
  until they start again (the score is derived from the rounds). Per half small AO5 / AO12 (BLD: SUCCESS) /
  MEAN. Reaching the target ends the session with an overlay. `tests/e2e/versus.spec.ts`.
- **Goals** (Tools, user request, approved prototype "Timeroni Tools" without its 30-day calendar / challenge
  grouping): daily goals (`settings.goals`, synced, Zod per goal, max 20): N solves, AoN sub X (3-100), single
  sub X, mean sub X over at least N solves, N minutes solving; each has an event and linked sessions (same
  event or playground; only solves of the goal's event count). Progress from today's solves
  (`DataStore.getSolvesSince`, day from "Day Starts At" `nDayStartHour` 0-6 h, General). After a saved solve
  the timer checks the goals of that session (`checkGoals`) and shows `GoalToast` (top, 5 s, tap closes,
  success haptic); each goal is announced once per day (localStorage `timeroni.goals.v1`). No system
  notifications and no goal ring on the timer (not chosen).
- **Daily stats** (Stats tab, after TIME DISTRIBUTION, `DailyBlock`): practice streak (ends today or yesterday),
  16-week heatmap (Monday rows, tap selects a day), the day's count / minutes / MEAN / BEST SINGLE / BEST AO5 /
  AO12, LAST 7 DAYS bars; "All sessions" (`getAllSolves`) shows counts and minutes only (events mix).
- **Solver** (Tools): optimal (HTM, face turns only) first steps for each colour as bottom (rotation from
  white top / green front, then y variants): 3x3 Cross, XCross, XXCross (adjacent or diagonal pairs), EOCross,
  First block (Roux), 2x2x2, 2x2x3, EOLine; 2x2 Face, Layer. Own coordinates on cubing.js's move tables
  (`M_MOVE_TABLES`), BFS distance tables (cached, index based) and IDA*; verified against cubing.js's
  kpuzzle in `solver.test.ts`. Worst ~400 ms (XXCross, 6 colours), so it runs on the main thread colour by
  colour. Scramble from the timer (`lib/scramble/shownScramble.ts`, sessionStorage), typed or new.
- **Alg Trainer** (Tools; sets added on user request): 3x3 PLL 21, OLL 57, COLL 40, ZBLL 472, CMLL 42;
  2x2 CLL 42, EG-1 40, EG-2 40; Pyraminx L4E 35 ("NS" from the request was unclear and is not built). Set chips
  per puzzle, then cases by group (corner shape O / H / Pi / U / T / L / Sune / Antisune; OLL by the usual
  groups; ZBLL also sections per COLL case), diagrams (`CaseDiagram`: top view with side stickers in yellow-top /
  green-front colours, OLL yellow / grey, CMLL edges grey, 2x2 2x2, Pyraminx as a net), recent mean; options
  Random AUF and weighting (mean squared, untried = slowest, never the same case twice). Data: PLL from pll.ts,
  OLL from the usual algorithms (`scripts/gen-algs/oll.ts`), everything else generated offline by our own
  search (`scripts/gen-algs`: every case class up to U turns before / after, 2x2 also D; 3x3 IDA* with corner
  + two 6-edge pruning tables, goal "solved up to a U turn"; the algorithm is the best over move groups <R,U>,
  <R,U,D>, <R,U,F>, <R,U,L>, ... by length + group penalty, then ergonomics; a leading U becomes the
  pre-AUF; 2x2 optimal in <R,U,F>, L4E optimal BFS). Goals: ZBLL / PLL whole last layer; COLL corners with EO and
  F2L kept (an EPLL may be left, so COLL scrambles have random top edges); CMLL corners + both Roux blocks (M
  slice and top edges random); OLL orientation (top permutation random); CLL / EG corners; EG-1 bottom swap at
  the front, EG-2 DLF-DRB. Stored per case: name, group, algorithm, state code (`cube.ts` 40 characters /
  Pyraminx 16); sets load as separate chunks. `algSets.test.ts` checks counts, distinct classes, that every
  algorithm reaches the goal from its state (cubing.js), the sticker views against the 54-sticker model and
  Pyraminx turns against cubing.js. Each attempt: random-state scramble (`scrambleForCase`: cubing.js 3x3 / 2x2 /
  Pyraminx solvers) of `caseSetup`, timer via `useHalfTimer` with `bNoInspection`, case + algorithm revealed after
  the stop. Times device only (localStorage `timeroni.algtrainer.v1`: `sSet`, PLL keeps `aSelected` and bare
  time keys, other sets `mSelected` and "set:name" keys; 50 per case). Regenerate: `npx tsx
  scripts/gen-algs/gen.ts <set> [part parts]` (tables cached in /tmp/alg-tables, ZBLL ~30 min on 3 cores), then
  `npx tsx scripts/gen-algs/write.ts`. Recognition-only mode and own algorithms not built.
- **Cube Battle** (Tools, user request, approved prototype "Cube Battle"): Versus over rooms, each player on
  their own device. Same model as Manchester Prestige (own API `/api/battle`, Postgres, 2 s polling, device id +
  token in localStorage `timeroni.battle.v1`, 4-letter codes, 90 s inactivity, empty rooms deleted (as Prestige), rate limit
  `cb:<pid>`, needs only DATABASE_URL). Tables `cb_rooms` (event, open round's scramble, last event-switch
  notice), `cb_members`, `cb_results`, `cb_rounds` (event, scramble, entries), migration 0003. Same scramble
  for everyone: while the open round has none, the first active player's device generates a WCA random-state
  scramble (cubing.js) and sends it (action `scramble`); the others step in after 3 s; the server keeps the
  first one for that round and event. Results only after the scramble; the round closes when every required
  player has one. Any player switches the event for everyone (chips with puzzle icons, confirm "Switch
  everyone to X?"): the next round starts at once without the open results; the others get the notice
  "X switched to Y". Fastest time wins the round (ties: every tied player; all DNF: nobody); round card with
  crown and gap to the winner, confetti for an own win; standings = wins over every event, then wins, Ao5
  (last five) and mean of the current event; last 10 rounds. Times in the "Times Displayed To" precision. The
  timer is `RoomTimer` (shared with Prestige: global hold / inspection, full screen while running, OK / +2 /
  DNF, Redo, Send, typed time). English only. Tests: `battle.test.ts`, `battleServer.test.ts` (PGlite),
  `tests/e2e/battle.spec.ts` (two devices, needs E2E_DATABASE_URL).
- **Manchester Prestige** (Tools, user request, approved prototype v3, variant A: own API + Postgres with
  polling): several players on their own devices solve a 3x3 at the same time (own cubing.js scramble per
  device and round). Times are rounded half up to whole seconds (+2 included), the group's sum counts, the
  average is sum / players; x.50-x.59 "a Wiise" (x.50 "the wiisest"), x.40-x.49 "Marokanner" (x.49 "the
  marokannest"), any DNF makes the group's round "West Sahara". The first sum of a line-up is the Root (hitting
  it again: roots animation, "ROOT!", confetti), the lowest the PB (confetti); a join or leave (other roster
  key) starts both over. No sign-in: a device keeps a random player id + secret token in localStorage
  (`timeroni.prestige.v1`, also name, language, last room); the server stores sha256 of the token. Tables
  `mp_rooms` (code of 4 letters without I / O, open round, story json, version), `mp_members` (since =
  round joined, active, last_seen), `mp_results` (open round only), `mp_rounds` (roster, entries), migration
  0002; empty rooms are deleted (user request): the last active player leaving deletes the room at once (cascade),
  and every create deletes rooms with no active member seen within `N_ROOM_IDLE_MS` (30 min; replaced the
  7-day TTL; same in Cube Battle). `/api/prestige` (needs only DATABASE_URL,
  else 503 and the lobby says so): one POST with a Zod action union (create, join, poll, submit, leave =
  also kick, story), each in a transaction with the room row locked; a round closes once every active
  member with since <= round has a result (first answer counts); players silent for 90 s are set
  inactive; every change bumps the version, a poll with the current version gets `{bUnchanged}`; rounds
  after `nSinceRound` only. Rate limit 150 / minute per device (`rate_limits` key `mp:<pid>`). The client
  polls every 2 s while visible (backoff on errors) and holds updates back while an attempt runs. Timer
  (`RoomTimer`, shared with Cube Battle): the main machine via `useHalfTimer` (hold, inspection, Space), result with OK / +2 / DNF, Redo, Send, or
  a typed time. Story mode (`lib/prestige/story.ts`): random seeded journey (start, 8-14 events, the sea),
  challenges scaled with the player count, water, compasses for big groups (absorb West Saharas), four
  levels (easy ~88 %, medium ~62 %, hard ~28 %, extreme ~6 % win rate, simulated in the unit test for 1, 6
  and 10 players). Own SVG scenes. Prototypes v4/v5 (user request): an own x.40-x.48 / x.51-x.59 shows a small
  popup on the own screen only (`MpToast`); x.50 / x.49 (own, or another player's when the round closes) a
  full-screen legend (`MpLegend`: owl / lamp, rounding flip, confetti); queue: legends, then West Sahara /
  Root / PB, then the finale (`MpFinale`, once per journey: sea or Schoppernau, fireworks, stars, numbers).
  Sounds: own Web Audio synth (`sound.ts`), switch in the room (identity `bSound`). The timer box covers the
  whole screen while inspecting / running / stopped (CSS on data-phase). Secret level (`secret`): a won hard or
  extreme journey unlocks it on the device (identity `bSecret`, button in the finale, level chip from then on).
  The secret journey follows Stiller Has "Walliselle" (act 1) and "Vo Mello bis ge Schoppernau" (act 2): short
  allusions only, retold in own words (no lyric lines); stages in the songs' order, fixed: aarau, lucas
  (Lucas Hart, Skewb), oensinge (Karl Jenkins), gletsch (Ioannis Papadopoulos: brown beard, Greek flag,
  yoghurt), rhy, mellau; the others are drawn (at least one rest); ~17-29 % win rate. Texts Swiss German (default) / English, switched in the tool
  only; game names stay proper nouns. Non-ASCII letters in the texts are written as \u escapes (ASCII rule).
  Tests: `prestige.test.ts`, `prestigeServer.test.ts` (PGlite), `tests/e2e/prestige.spec.ts` (two devices,
  needs E2E_DATABASE_URL; without it only the "not available" lobby).
- **Export** (package 6e, CubeTime's export flow; export half of Phase 5): "Import & Export" bubble top
  left in Sessions -> Export Sessions -> /export: "Select Sessions for Export" (Continue) -> "Select Export Types" (Confirm Export) ->
  "Successfully exported!" / "Oops! Export failed..." (Take me home). Formats: "CSV (generic)" (CubeTime's
  columns plus Penalty; Time = raw seconds, Date = ISO UTC; one file per session, several zipped; text
  that starts like a formula gets a leading '), "ODF (MS Excel/Google Sheets)" (one sheet per session,
  own stored-zip writer), "JSON (csTimer)" (csTimer's session layout and scramble type ids), "JSON
  (Timeroni backup)" (every field, also solves in the trash). Only the backup contains trashed solves.
  Phases (user request; CubeTime exports none): CSV and ODS add "Phase 1".."Phase n" (durations in
  seconds) when a session has multiphase solves; csTimer JSON appends the cumulative split points newest
  first after the time ([0, 40000, 25000, 10000]). The csTimer import reads them back (any order) and
  creates a new session as multiphase with that many phases.
  Files go to the share sheet on touch devices (installed PWAs cannot download reliably), else downloads.
  The header bubble is "Import & Export" (CubeTime's own, commented-out label) with a menu: Export Sessions,
  Import Sessions.
- **Import** (Phase 5; CubeTime has none): /import -> "Choose File" (Timeroni backup or csTimer export,
  .json/.txt, at most 50 MB, 1000 sessions, 1M solves; every record validated with Zod, invalid ones
  skipped and counted) -> preview per session (new / adds to existing, new solves, duplicates skipped,
  unknown csTimer type = 3x3) -> "Import" (one Dexie transaction, `DataStore.importData`, re-planned
  against current data). Duplicates: backup records by id (a stored record is replaced only by a newer
  updatedAt), csTimer solves by second + time + scramble against everything stored and earlier in the
  file. csTimer sessions merge into a session with the same name and event (re-import adds nothing);
  new sessions are created only when solves go into them. Imported sessions keep their ids (backup).
- **Backup reminder** (spec): settings `nLastBackupAt` / `nBackupReminderAt`. The 30 days start on the
  first visit of the Sessions tab; a Timeroni backup of all sessions restarts them; "Not Now" waits 7
  days. Due + solves -> card at the top of the Sessions tab ("Last backup: never / n days ago", "Back Up
  Now" = one-tap backup of everything, "Not Now").
- **WCA login and sync** (Phase 6, spec; CubeTime has none): optional; without sign-in nothing leaves the
  device. Auth.js v5 (pinned beta, the App Router version) with an own WCA OAuth provider (scope `public`,
  `checks: state`), JWT sessions; at sign-in the `users` row gets WCA user id, WCA ID, name and avatar URL
  only. Postgres + Drizzle: one table `sync_records` (user, kind = session / solve / settings, id, data
  jsonb, updatedAt, deleted, rev from the global sequence `sync_rev`), `users`, `rate_limits` (60
  requests / minute / user, works across server instances).
  - Client: Dexie v2 adds `outbox` (the spec's dirty flag, written in the same transaction as every local
    change) and meta `sync` ({sUserId, nLastRev}). A round pushes up to 499 outbox records + the settings
    record, the server merges them in one transaction under a per-user advisory lock (so a user's revs
    grow in commit order), returns rejected (winning server) versions and everything after lastRev
    (pages of 1000). The outbox entry is removed only if the record did not change meanwhile; pulled
    records are not applied over dirty local ones; deleted records this device never had are not added;
    a new account on a device uploads everything first (markAllDirty). After that first sync the device's
    own default "Session 1" (meta `defaultSessionId`) is soft-deleted if it is untouched (no solves,
    updatedAt = createdAt) and the account brought other sessions, so new devices add no empty duplicate.
  - Compact server storage (user request, migration `drizzle/0001_compact_sync.sql`): per solve 688 ->
    339 B incl. row and indexes (factor 2.03, `tests/unit/syncStorage.test.ts` keeps it >= 2; 0.5 GB:
    ~780k -> ~1.58M solves). Solves are stored in `lib/sync/compactSolve.ts`'s format: no id / updatedAt /
    deleted (columns), keys s t p e q/x c h/H r d, penalty 1 / 2, event "333" and empty values omitted,
    uuids as 22 base64url characters, createdAt as updatedAt - d, scrambles one character per move from
    `A_SCRAMBLE_TOKENS` (only ever append: the order is stored data and is embedded in the migration;
    anything not a single-space / line-break move list stays plain in x). Ids in the id column are packed
    too (`packUuid`; settings stays "settings"), data is `json` (text, smaller than jsonb here), 8-byte
    columns first. Sessions and settings keep their full data. Legacy rows (full object, "timeMs" key)
    stay readable. The migration rewrites every row once in SQL (plpgsql, same output as the TS encoder,
    tested with PGlite and a real Postgres 16), keeping revisions so no client pulls again.
  - Wire version (`N_PROTOCOL_VERSION` 2): pushes always carry full data. A client sending `v: 2` gets
    solves as stored (compact or legacy) and expands them (`expandRecord`); without `v` (older app
    versions) the server expands them, so old devices keep working. IndexedDB and exports are unchanged.
    During a deploy the migration runs before the new functions are live; an old function writing in that
    minute adds a row with an unpacked id, which stays readable (worst case a duplicate the merge rule
    resolves).
  - Merge (`incomingWins`): a delete wins (and gets the newer updatedAt); otherwise last write wins by
    updatedAt; tie = server. A restore must be newer than the delete.
  - Settings: General + Appearance keys (`A_SYNCED_KEYS`) as one record, stamped `nSettingsUpdatedAt`,
    `bSettingsDirty` until uploaded; device state (active session, hints, backup reminder) stays local.
  - Triggers (`startSync` in AppShell): start, every data / settings change (5 s debounce), `online`,
    `visibilitychange`; never while a solve runs (`isPaused`); one sync across tabs (Web Locks,
    `ifAvailable`); backoff 2 s ... 5 min; 401 = signed out. Status in the Settings Account card (Synced /
    Changes waiting / Syncing / Offline / Sync failed) with Sync Now and Sign Out.
  - Without `AUTH_WCA_ID`, `AUTH_WCA_SECRET`, `AUTH_SECRET` and `DATABASE_URL` the API answers 503 and the
    card says "Sign-in is not available yet." Empty trash stays local (tombstones remain on the server).
  - Tests: `compactSolve.test.ts` (fast-check round trips), `syncMigration.test.ts` (old rows through
    migration 0001, both wire versions, tombstones), `syncStorage.test.ts` (size), PGlite unit tests (server rules, two simulated devices with skewed clocks, lost response +
    retry, double push, batches, edge cases); `tests/e2e/sync.spec.ts` with a real Postgres and a signed
    test session cookie (CI: postgres service, second Playwright run).
- **Sync nudge** (user request, approved mock-up "Sync Nudge"; `lib/sync/syncNudge.ts`, `components/timer/SyncNudge.tsx`):
  after a new best single (`isBestSingle`, the confetti case) a card at the top of the timer: "New best! Keep your
  solves safe." with Not now / Sync now. Only when sync is configured and nobody is signed in, online, no zen mode,
  the session had >= 25 solves before, the app is >= 7 days old on the device (oldest session) and >= 100 solves in
  all sessions. Shown 1.5 s later, after the record / goal pop-ups; not if an attempt started meanwhile (postponed to
  the next best). No dialog; hidden during an attempt, removed silently by the next solve (not a "Not now"). Again at
  the earliest 30 days after it was shown, never after three "Not now"; not within a week of the backup reminder's
  due time, and the backup card waits while the nudge was shown in the last week. State in localStorage
  `timeroni.syncNudge.v1` (device only). Sync now opens `/settings?highlight=sync`: the Account card is scrolled
  into view with an accent outline, "Sign in with WCA" pulses three times (`.sync-pulse`; still ring with reduced
  motion), the query is removed. Tests: `syncNudge.test.ts`, `tests/e2e/syncNudge.spec.ts` (mocked /api/account).
- **Admin page** (user request): `/admin` (not precached, online only; Settings tab selected) shows a few
  counts from the server database for the WCA IDs in the Vercel variable `ADMIN_WCA_IDS` (commas or spaces;
  `isAdmin`, also `bAdmin` in /api/account, which shows an "Admin" link in the Account card). `GET /api/admin`
  (401 / 403 / 503 otherwise): accounts total / with data / new 7 + 30 days / active 1, 7, 30 days (by
  `users.last_sync_at`, migration 0004, written by /api/sync at most every 10 minutes per user), solves,
  sessions, deleted solves (tombstones), solves new or changed in 7 days (by updatedAt), database and
  sync_records size against Neon Free's 1 GB (`N_DB_LIMIT_BYTES`), active Prestige / Battle rooms and players.
  Only signed-in accounts are counted: devices without sign-in send nothing (no page-view analytics).
  Dropped by the user (2026-12-06): solves stored in blocks on the server, cleaning up old tombstones,
  not syncing scrambles (never), Vercel Web Analytics (not for now).
  Tests: `admin.test.ts` (PGlite), `tests/e2e/admin.spec.ts` (mocked API).
- **Custom stats** (user request, approved mock-ups): `Session.stats` (up to 5 ids, `lib/stats/customAverages.ts`:
  aoN 3-1000 trimmed as CubeTime, moN, woN, mean, best, success; none = default AO5 AO12 AO100 MEAN, BLD AO5
  SUCCESS WO50 MEAN). Long press / right click on the timer stats card, or the "Averages" bubble right of the
  pill in the Stats tab (not comp sim), opens "Customise averages" (`CustomStatsSheet`: up / down / remove,
  preset chips greyed when present, Ao / Mo / Wo + number for every event (Wo for all: user request; SUCCESS
  and WO100 chips for BLD only), reset); the choice is per session. Card layout: 1-2 one row, 3-4 two rows of two, 5 three over two. The Stats tab's CURRENT STATS
  shows the first three, BEST STATS the best window of each Ao / Mo / Wo except AO5 (own block), two
  columns above two entries. Comp sim keeps BPA / WPA / target.
- **Stats card**: standard AO5 AO12 / AO100 MEAN; blindfolded events (3/4/5BLD, user request) AO5 SUCCESS
  (non-DNF share of the session, "66.00%") / WO50 MEAN (`weightedOfValues`: mean of the fastest 25 of the
  last 50, DNF below 50 % success, "-" below 50 solves; not tappable); comp sim BPA WPA / TO REACH TARGET ("Guaranteed",
  "Not Possible" or the time; "..." until 4 solves of the round). Cards min(180 px, (width - 48) / 2) x 120.
  Long values (minutes, over an hour) shrink to fit, as CubeTime's scaling text: `fitFontSize`
  (`components/fitText.ts`, mono width = character count x 0.62 em against the nearest `@container`),
  used by the stats card, the Stats tab blocks (`BigValue`, `SmallValue`, `TimeList`) and comp sim.
- **Record crowns** (user request, approved prototype "Record Crowns"; not in the Times list or the Stats tab,
  user request): a single or the event's WCA average (Ao5; Mo3 for 666 / 777 / 4BLD / 5BLD / FMC, 3BLD Ao5 as the WCA counts it now; none for MultiBLD;
  comp sim: a finished round, 3BLD Ao5 rounds included) at or under the NR / CR / WR of the user's country gets a record crown
  (`RecordCrown`: green NR #30d158, orange CR #ff9f0a, red WR #ff453a, white outline and gems, letter badge
  with a shine, glow; fixed colours so it stands apart from the theme-coloured PB crown on every preset)
  above the time (instead of the PB crown) and above the matching stats card cell, plus `RecordToast` after
  the save ("World Record" / "Continental Record" / "National Record", one line per record, e.g. "Single 5.21 . Switzerland NR 5.48"; 5 s, tap
  closes; a goal pop-up waits for it) with confetti in the tier colour and white. Only the highest tier shows;
  a tie counts. Only official scrambles count (user request, `isOfficialScramble`): no scramble type (WCA random
  state) or 2x2 Optimal; a single of a practice type (e.g. 3BLD edges only) and an average with one such solve get
  nothing. Values in WCA units (`lib/records/records.ts`): singles truncated / averages rounded to
  centiseconds, over 10 minutes whole seconds, FMC moves / mean x 100, MultiBLD 0DDTTTTTMM. Data: `GET
  /api/records?wca=<WCA ID>` (country from `/api/v0/persons`) or `?country=<ISO>` proxies the WCA's public
  `/api/v0/records` (Next data cache, 1 day; no DB, no sign-in needed) and returns the three levels per event
  for one country (`buildRegionRecords`, WCA country table in `lib/records/countries.ts` from the WCA repo's
  countries.real.json). Device cache localStorage `timeroni.records.v1` (Zod), refreshed after a day or when
  the source changes, retry after 10 min (`useRecords`). Settings (General, synced): "Record Crowns"
  (`bRecordCrowns`, default on), "Record Country" (`sRecordCountry`, "" = from the WCA profile), info line.
  E2E mocks /api/records (`tests/e2e/records.spec.ts`).
- **Best stats on the timer** (user request, approved prototype "Best-Stat-Prototyp", combination of mock-ups B,
  D and F): every AoN / MoN / WoN cell of the stats card (not MEAN, BEST, SUCCESS, comp sim) gets a 2 px
  proximity line under the value (`lib/stats/bestProximity.ts`, best from `bestStat`): distance = current / best
  - 1, scaled x sqrt(N / 5) so AO100 is not always "close"; fill 1 - distance / 35 %, fully opaque up to 10 %,
  then fading to 0.25 at 35 %. At the best (ties count) the line is full in the gradient, label and value use
  the gradient text and an own SVG crown (`CrownIcon`, gradient from the theme) sits above the label. A best
  single (`isBestSingle`, never DNF) puts a larger crown above the time (hidden during an attempt). Crowns pop
  in (`best-crown`, not with reduced motion). Cells without a best keep a faint empty track.
- **Gestures** (only while the timer stands still; `lib/timer/gesture.ts`): moving more than half the
  "Gesture Activation Distance" (default 50 px) turns a press into a swipe (aborts the hold / just-started
  inspection, never starts the timer); at release the dominant axis >= the distance decides. Without the
  deletion prompt a swipe left deletes at once (right after a stop it waits for the save). As in CubeTime (user decision): left = delete the shown solve after
  the confirmation "Are you sure you want to delete this solve?" (no undo toast; the solve stays in the
  trash), right = new scramble, down = show the penalty bar (`PenaltyBar`: "+2", DNF, OK, divider, "+"
  to type a time; penalties set, not toggled, no highlight; "+" not in multiphase or typing mode), up =
  hide it (a tap also hides it). The bar is not shown automatically after a timed solve (as CubeTime);
  after a typed time it is. Comments are edited in the solve detail (Times), not on the timer.
  Keyboard: Backspace/Delete = delete without confirmation (as CubeTime), "+" = new scramble, 1/2/3 = OK/+2/DNF.
  Two-finger tap (user request, quick DNF for BLD): a second touch within 250 ms of the first while the
  timer stands still aborts the hold; both lifted within 500 ms of the first touch, each moved < 15 px ->
  the shown solve toggles DNF / OK (user request; an inspection DNF has no time and stays DNF) with a "confirm" haptic (iOS Safari has no vibrate(): `triggerHaptic`
  falls back to clicking a hidden `<input type="checkbox" switch>`, which ticks on iOS 18+; only for
  "confirm", the timer's own haptics are unchanged). iOS Safari ignores touch-action for pinch zoom and
  cancels both touches: the surface prevents multi-touch touchstart / gesturestart, and a pointercancel
  of a two-finger tap counts as lifting.
  Above the bottom cards: the last 12 attempts as a 6 px segmented strip (`RecentAttempts`; green /
  orange +2 / red DNF, newest right, empty slots grey; 26 px touch target; user request). A tap opens a
  card floating above it (the time never moves): "n/12" + rate, one bar per attempt (height = time,
  fastest 30 %, DNF full height dimmed), a tap on a bar shows its time, a tap on the card closes it.
  The strip is for BLD events only; other events show 12 bars around a line for the session mean
  (user choice "A", `MeanBars`, 28 px): faster down in green, slower up in red, length relative to the
  largest distance of the 12, within 1 % grey, DNF a dimmed full red bar. Footer 176 px (120 wide).
  Calm swipes (user request): a hold from rest is "arming" for its first 200 ms (`N_ARMING_MS`,
  `data-arming`): no red, no 0.000, chrome and tab bar stay; a swipe is recognised before that.
  Without the scramble image (setting off or Timer Only) the stats card is one full-width 64 px row.
  Streak badge (tester idea, user choice "A" of four mock-ups, tiers from variant 2 of a second set;
  `lib/stats/streak.ts`, `StreakBadge` in `RecentAttempts`): the newest solves in a row that are faster than the
  session mean (also inside the bars' grey 1 % band, user request; BLD: successes); from 3 a pill floats above the bars,
  right (absolute, layout never moves); a new tier every 3 (`streakTier`, max 10 from 30): 1 / 2 / 3 flames
  in orange with growing glow, then frames of bronze, silver, gold, platinum, emerald, ruby, diamond (with a
  sparkle) (`.streak-t1..10` in globals.css, own SVG flame); pops when a tier is reached; a tap shows
  "n in a row faster than the mean (x)".
- The timer shows the latest solve of the session after a reload (so swipes/penalties apply to it), and
  after a delete on the timer the solve before it, as it ended (time, +2 or DNF; user request).
  A shown DNF keeps its raw time in parentheses below it, above the phases, in the phase font (user
  request; not for inspection DNFs, which have no time).
- iOS status bar style is "black", not "black-translucent": with translucent, installed iOS apps
  compute the viewport without the status bar and everything anchored at the bottom moves up by
  that height (big gap under the tab bar).
- Lighthouse PWA category no longer exists (removed in Lighthouse 12); installability is checked with
  Chrome's `Page.getInstallabilityErrors` in `tests/e2e/pwa.spec.ts`, offline start is tested there too.

## Deployment

- Vercel project `timeroni` (Hobby, team `pixelwizard23-8437s-projects`), linked to `tobipch/timeroni`.
  Production URL: https://timeroni.vercel.app. Production branch: `main` (every push to `main` deploys;
  other branches get protected preview URLs). Environment variables for sync (Production): `AUTH_WCA_ID`,
  `AUTH_WCA_SECRET` (WCA OAuth app, redirect URI https://timeroni.vercel.app/api/auth/callback/wca, scope
  `public`), `AUTH_SECRET` (random, e.g. `openssl rand -base64 32`), `DATABASE_URL` (Neon via Vercel
  Storage, Frankfurt, prefix `DATABASE`, Production only). Migrations run in the build when `DATABASE_URL`
  is set. Functions run in Frankfurt too (`vercel.json` regions `fra1`), next to the database. `ADMIN_WCA_IDS`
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
- Phase 6 (WCA login and sync): done and live (env variables set, Neon in Frankfurt, functions fra1).
- Phase 7 (settings and polish): in progress. Done: Gradient (accent) setting, font settings (preview,
  casualness, cursive), detailed time trend, no duplicate "Session 1" on new devices, accessibility
  check (axe WCAG 2.1 AA in both themes, `tests/e2e/a11y.spec.ts`), Manchester Prestige tool, Cube Battle tool,
  theme presets and background image, Goals / Solver / Alg Trainer tools (PLL, OLL, COLL, ZBLL, CMLL, CLL, EG, L4E) and daily stats, FMC /
  MultiBLD entry with event clock, empty room cleanup, record crowns.
