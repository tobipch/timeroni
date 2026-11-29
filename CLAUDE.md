# Timeroni

Speedcubing timer as a PWA (Next.js). Own implementation inspired by CubeTime; no
CubeTime code is copied or translated. UI language: English only.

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

CI (`.github/workflows/ci.yml`): lint, typecheck, unit tests with coverage, build, E2E (Chromium + WebKit) on every push.

## Structure

```
app/                  layout (viewport/meta), page, globals.css (theme tokens, native-feel CSS)
components/           ErrorBoundary, Modal (native <dialog>)
components/timer/     TimerScreen (engine wiring), ScrambleBar, ScramblePreview, PostSolveActions,
                      UndoToast, CommentDialog, SettingsDialog
lib/timer/            machine.ts (pure state machine), time.ts (truncate/format), inspection.ts
lib/scramble/         events.ts, cubing.ts (runtime loader), scrambleQueue.ts (prefetch, pause, retry)
lib/platform/         haptics.ts (triggerHaptic), wakeLock.ts, audio.ts (unlock, voice/beep)
lib/settings/         settings.ts (localStorage + Zod, useSyncExternalStore store)
lib/solves/           solveStore.ts (Phase 1: in memory; Phase 2: Dexie behind same interface)
scripts/              build-cubing.mjs + cubing entry files
tests/unit/           Vitest
tests/e2e/            Playwright (helpers.ts dispatches synthetic PointerEvents)
```

## Conventions

- TypeScript strict, `noUncheckedIndexedAccess`, no `any`. Zod at system boundaries.
- Variable prefixes: `el` DOM elements, `n` numbers/indices, `b` booleans (also for props/fields).
  Other types (strings may use `s`, arrays `a`, maps `M_`) have no mandatory prefix. Not lint-enforced.
- `const` by default, `let` only when reassigned. Small functions, comments only for non-obvious things.
- Times are integer milliseconds. Singles are truncated (`truncateSingle`); averages (Phase 3) are rounded.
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
- **Inspection**: first press starts it (WCA 15 s). <=15000 ms none, <=17000 ms +2, beyond: the attempt
  ends immediately as DNF (raw time 0). Alerts at 8/12 s: visual always, voice or beep optional.
- **cubing.js**: Turbopack cannot bundle its search worker. `scripts/build-cubing.mjs` bundles it with
  esbuild (cubing.js supports esbuild explicitly) into static files that the app loads with a native
  `import()` (`lib/scramble/cubing.ts`). cubing.js itself generates scrambles in a Web Worker.
- **Next.js 16** (latest stable at project start), TypeScript 6.0 (typescript-eslint does not support 7 yet),
  ESLint 9 (eslint-plugin-react does not support 10 yet). `agentRules: false` stops `next dev` from writing AGENTS.md.
- Playwright is pinned to 1.63.0 to match the browsers preinstalled in the cloud sandbox.
- CSP header is not set yet (needs nonces with Next inline scripts); planned with the PWA phase.

## Status

- Phase 1 (timer core): done. Solves are in memory only until Phase 2 (Dexie).
