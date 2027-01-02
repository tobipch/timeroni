# Settings, design and app shell

Settings, design system, themes, background image, motion, PWA / offline, CSP and the Times / Sessions tabs.
Moved from CLAUDE.md; its rules and conventions apply here too.

- **Settings** (package 3, as in CubeTime): all timer settings are global (localStorage, Zod, clamped):
  General (Use Inspection + counts down / cancel / alert + type, Hold Down Time 0.5 s, Timer Mode Timer /
  Typing, Timer Update None / 0-3 d.p., draw scramble, stats, zen button, typing button, Show Solve Deletion Prompt,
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
  "Hide time while solving" became Timer Update: None ("..." while running). A `storage` event (another tab,
  or the installed app next to a tab) reloads the settings, so a tab never writes its old copy over newer ones.
- **Haptic Feedback** (user report 2026-12-28): `triggerHaptic` uses `navigator.vibrate`, so it works on Android only.
  WebKit has no vibrate() (every iPhone / iPad browser and Home Screen app). The former fallback, click() on a
  hidden `<input type="checkbox" switch>`, ticks no more since iOS 26.5 (only a finger on a real switch does) and
  was removed. Where `canVibrate()` is false (iOS, computers,
  browsers without vibrate()) the row is hidden (user decision 2026-12-28); the saved value stays, because settings sync.
- **Settings groups** (user request 2026-12-07; CubeTime's groups, shown as a list like the iOS Settings app,
  user choice "variant C"): /settings shows an account row, then General and Appearance in one block and
  About in its own block (`SettingsOverview`, own icons on solid coloured squares, no gradients). The account
  row reads "WCA Sync" / "Back up your solves" with a grey cloud-up icon until signed in, then the WCA avatar,
  name and the sync state. Without an own WCA picture (the WCA then sends a "missing_avatar" URL on another host) or
  when it cannot be loaded, a neutral person is shown (`WcaAvatar`). Each row opens its group: account row = account overview (below), General, Appearance = Appearance
  + Background Image, About = Help & About Us + Storage + Error log. The open group is the URL hash (`#sync`,
  `#general`, `#appearance`, `#about`; `components/settings/settingsGroup.ts`), so reload, links (sign-in
  redirect, sync nudge, admin page) and the browser's Back work; the "< Settings" button and the Settings tab
  return to the list.
- **Account overview** (user request 2026-12-26, approved prototype; `components/account/`, numbers in
  `lib/stats/overview.ts`): the account row opens one page (`#sync`, title "Account" for screen readers only) with a
  blue card (avatar, name, WCA ID, solves of all sessions, timer time, scramble moves, solves this year), the Account card
  (sync status, Sync Now, Admin, Sign Out or the sign-in) and then, from the first solve on: practice days (year
  heatmap, shades by rank `heatByRank` so one huge day does not make the others pale, current and longest streak), longest
  flame streak, cubing clock (solves per hour, or speed against the mean of the same event, scramble type and
  month; an hour needs 30 solves), solves per event with bests, trend and barriers, and odd facts (each left out
  without enough solves). Works signed out (name "Your cubing") and offline; everything is computed on the device
  from `getAllSolves()`, nothing is sent. Rules: bests, barriers, trend and facts take competition scrambles only
  (`isOfficialScramble`); averages stay within one session, comp sim within one round; Timer Only solves count in
  the totals but belong to no event. The official WCA single comes from the record crowns' data (`useRecords`), so it
  needs sign-in and "Record Crowns" on.
  Longest flame streak (user request): the highest number the streak badge ever showed in a session
  (`longestSubMeanStreak`, each solve against the mean of its own moment, not today's; docs/timer.md), with its tier; BLD successes in a row
  below. As on the timer, comp sim and MultiBLD have none.
- **Medals** (user request 2026-12-27, approved prototype; `lib/medals/`, `components/medals/`): the last card of the
  account page. 14 medals (`medalGroups`, pure), each a quest line that turns the same medal into the next metal, bronze
  to diamond as the flame tiers. Hard ones start higher (null steps, "starts higher"); the metal is the highest step
  that is met. The next arc of the ring fills with the progress. "All medals" lists them in groups, a tap opens the
  steps (tap a metal to see the medal in it) and, for the record medals, a table per event. No medal is about 3x3 alone.
  Rules: typed and imported solves count (user decision); only competition scrambles for records, averages and
  flames; Timer Only solves count for Solves, Hours and Every day only; averages within one session or comp sim round.
  A result far away from the solves around it (accidental tap, `isBelievable`) is no record; not in 2x2, Skewb and Pyraminx with a usual
  time under 5 s, where lucky singles are real (user request 2026-12-27), except under half the world record. The country is that of the
  record crowns (docs/stats.md); without it the record medals say what is missing. A record or official PR that is
  beaten later still counts for the solves of its time, as far as this device saw it (`lib/records/past.ts`,
  `timeroni.recordPast.v1`). Learned cases: the most ever learned at once. Weekly places come from the server (`medals`
  request, docs/tools.md), kept in `timeroni.medals.v1` and asked for at most every 6 hours, only on the account page.
  Nothing else is stored or sent: medals are computed from the solves, so deleting solves can take one back.
  **On the timer**: setting "Show medals on timer" (`bMedalsOnTimer`, off by default, user decision, synced). 0.7 s after
  a saved solve, only while the timer stands still, the medals with and without it are compared (`checkMedals`; the
  other sessions' solves are read once) and an upgrade shows as a pop-up after the record and goal pop-ups. The code is
  loaded only with the setting on.
  Speed (2026-12-30): the card is worked out 0.1 s after the rest of the account page is shown; the page keeps its last overview
  for 10 minutes (`AccountPage`, dropped by any new solve or change).
- **"Your early days"** (recap, user request 2026-12-27, approved prototype; `lib/recap/`, `components/recap/`): out on
  31 December 2026 by the device's date (`S_RECAP_DAY`), for everyone with 10 solves in the early days (from the launch,
  29 November, to the end of 31 December; with an imported history from before that, from the first session on). Until
  14 January the timer screen invites to it once per device (`RecapGate`, `timeroni.recap2026`, same conditions as the
  Christmas popup); from then on it stays as a card on the account page. Full-screen story cards (swipe, tap, arrow
  keys), each only with a number that means something (`recapCards`): first solve, days, solves against time, improvement
  (first and last 30 solves, 90 needed), distance to the World Record (records known), bests, blind, cubing hour, flames.
  The ticket can be shared as a picture (`ticketImage.ts`). Puzzle drawings in the colours of the scramble pictures
  (`PuzzleArt`). The entry in Settings > Updates is planned for the same day (`S_PLANNED_UPDATE`).
- **PWA / offline**: own small service worker instead of Serwist (Serwist's Turbopack integration pulls
  @swc/core + esbuild-wasm, ~60 MB, to produce the same thing). `app/sw.js/route.ts` is a static route
  that runs at build time, lists `.next/static`, `public/vendor`, `public/icons`, the manifest and the
  app pages (`A_APP_PAGES`), and embeds them with a content hash as version. App-shell model: everything precached on
  install (all or nothing), pages and assets served cache-first, other requests untouched. Tab switches
  to app pages (Next.js RSC requests, header `RSC: 1`) are answered from the same cache: the worker stores each
  page's RSC answer (whole page and the prefetch parts `_tree`, `_index`, `__PAGE__`) at install, best effort (since 2027-01-01 from one file, `public/page-data.json`, written after the build by `scripts/page-data.mjs`; on Vercel the page files are then already in `/vercel/output/functions`, so the script looks there too: the build log must say "32 parts").
  Reasons: Next.js forgets prefetched pages after 5 minutes, so every tab tap after a few solves waited for the
  network, and after a deploy the server's answers belong to another build (full page load per tap). Other RSC requests go to the network with a 3 s limit; on a failure or timeout the
  worker answers with a network error at once, so Next.js falls back to a full page load, which the cache
  serves; after a timeout the network is skipped for 30 s (user report: tabs did not react without a proper
  connection, because on a hanging connection, e.g. weak signal or captive wifi, the request waited a minute). A new version
  copies the files that did not change from the installed version's cache (content hashes per asset, cache entry
  `/__hashes`), so an update downloads only pages and changed files (2026-12-23: about 0.25 MB instead of over 2 MB). It
  waits; the update banner (hidden during a solve) activates it and reloads only on click (if another tab activated it already, the click only reloads). Failed
  installs are written to the error log. No service worker in dev (old ones are unregistered). The banner
  needs a real update (the worker is `registration.waiting` next to an older active one): WebKit reports
  a first install as "installed" after clients.claim() and would otherwise show it.
- **First visit on a slow connection** (2026-12-23; first scramble at 1.6 Mbit/s, 150 ms and 4x CPU: 5.6-6.0 s -> 3.75 s):
  an inline script (`lib/pwa/firstVisit.ts`, only on `/` and without a service worker) asks for all files of the
  first 3x3 scramble and its image at once (`preload.json`, written by `scripts/build-cubing.mjs`) instead of one
  import level per round trip; `/vendor/cubing/chunk-*` is immutable (hash in the name), so the search worker and
  the service worker do not fetch it again; the service worker registers only 3 s after the first scramble (10 s at
  most), because storing the whole app competed with it. Files that only the search worker imports are fetched into
  the HTTP cache, not module-preloaded: WebKit warns about preloads the page itself does not use. three.js (cubing.js 3D view, 0.5 MB) is not bundled.
- **Install guidance** (user choice 2026-12-21, replaces the iOS-only hint): `lib/platform/installTarget.ts`
  picks the case from the user agent (installed, Android Chrome, other Android browser or in-app browser,
  iPhone / iPad Safari with Share in the "..." menu from Safari 26 on iPhone, other iOS browser, iOS in-app
  browser, computer). Banner on the timer screen only, in the free space above the
  bottom cards (`.timer-banner`, user request 2026-12-23: it covered the averages; in typing mode and on screens up to 620 px
  high still over the cards, on wide screens between them; hidden while the penalty bar or "Too fast?" shows,
  `.timer-actions`, which it would cover in a phone browser, and
  over the cards in a comp sim up to 720 px high): Android Chrome shows it only after Chrome's own
  `beforeinstallprompt` (no event = installed already or not installable), and "Install" opens Chrome's dialog;
  Chrome refuses that dialog without a tap, so it cannot open by itself. Other Android browsers and in-app
  browsers always go to Chrome ("Open in Chrome" = `intent://` link with package `com.android.chrome`; user
  choice). iPhone / iPad: "Show how" opens the steps for this browser; in-app browsers first ask for Safari.
  The guide notes that solves stay in the browser only when the session has solves (iOS Safari and the Home
  Screen app have separate storage). X snoozes the banner 5 min, 1 h, 1 d, 3 d, 7 d, 30 d, then never (user
  choice; `nInstallHintDismissals` / `nInstallHintHiddenUntil`, device-only settings). Settings show
  "Install App" on top until installed (Chrome / Edge only with the install event). Mockups and plan:
  project files `installationsanleitung/`.
- **Home screen shortcuts and share target** (user choice 2026-12-07, Android only; iOS supports neither for
  PWAs): manifest `shortcuts` (Cube Battle, Manchester Prestige, Stats, Times; app icon) and `share_target`
  (POST multipart to `/import/share`, field `file`). The service worker answers that POST: it stores the file in
  the cache `share-inbox` (not `timeroni-`, so updates do not drop it) and redirects to `/import?shared=1`, which
  takes the file out (`lib/pwa/shareTarget.ts`) and shows the preview. Android picks up manifest changes of an
  installed app with a delay (up to about a day).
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
  text, both nudged from CubeTime's values to reach WCAG AA). Light/dark follow the system; the button Dark | Light | System at the
  top of Settings > Appearance (`AppearanceSetting`, user request 2026-12-24; CubeTime has two switches, the stored fields are still its two) sets `html[data-theme]`, applied before the first paint by the inline script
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
- **Times tab** (package 4, CubeTime's TimeListView; redesigned 2026-12-17 by Tobi after four mockup rounds,
  see project files solve-overview/): title "Times" ("Select Solves"), pill, search bubble ("Search...",
  comments and time text), sort/filter menu (Phase for multiphase, Sort by Date / Time, Order Ascending /
  Descending (default newest first), Has Penalty, Has Comment; `lib/stats/timeList.ts`) and Timeroni's trash
  entry. A sort other than newest first shows a pill next to the session pill ("Fastest", "Slowest",
  "Oldest"; short so the session pill keeps its room) whose x resets it; a new sort or filter scrolls to the
  top. Grid of 4 (78 x 48 px cells at 390 px width, gap 7, time 17 px;
  every solve looks the same, no comment marks: Tobi read them as "slow solves"), virtualized per row
  (`VirtualList` with variable row heights). Groups (`lib/stats/timeGroups.ts`): sorted by date one group per
  day ("Today", "Yesterday", "Tue 30 Jun", + year if not this year; day start from "Day Starts At") with
  "n solves", middle dot, diameter sign + mean on the right; sorted by time one group per whole second ("9 s"; wider ranges when the
  median is slower: 5 s / 10 s / 1 min), DNFs last; FMC / MultiBLD sorted by time is one group. PR ranks:
  the fastest singles of the session get "PR 1" .. "PR n" (n = none below 5 solves, then floor(solves / 50),
  min 1, max 10) above the time, left-aligned with the time and vertically centred between cell top and
  digits; PR 1 is filled with the accent. Not in comp sim / MultiBLD. Scrubber at the right edge, only when it is worth its
  space (Tobi 2026-12-17: more than 24 rows and at least 3 marks, else no bar and no padding): sorted by date
  months (year where it changes) from 3 months on, else ISO calendar weeks ("W51", bubble "Week 51, 14-20
  Dec") from 3 weeks on; sorted by time the time groups (edge label = range start "1:30", bubble = range). MultiBLD day headers show
  only the count (a mean of MultiBLD times says nothing). Long times (+2, minutes) shrink to fit the cell
  (`fitFontSize`) instead of being cut off; drag or arrow keys jump, the bubble
  shows "June 2026" / range and the solve count; works with search, filters and sort. Tap = "Time Detail";
  long press / right click = Copy, Penalty, Move To (same event only, "Only compatible sessions are shown"),
  Delete. Select mode: Select All / Cancel, ellipsis menu (Copy, Penalty, Move To, Delete; nothing selected:
  Clear Session). Deletes ask per "Show Solve Deletion Prompt" and go to the trash (undo toast; the confirm
  text says so instead of "cannot be undone"). Comp sim: current round as a grid, older rounds as bars
  (average, times, trimmed in parentheses; tap = Stats Detail; long press = "Delete Solve Group"); no search,
  sort or select. Another session (quick switch, pill) resets the phase filter, the selection and open menus
  (bug hunt 2026-12-17: a "Phase 2" filter showed every time of a normal session as DNF). PR ranks are
  counted oldest first (on equal times the earlier solve ranks higher, as in the Time Detail). "Empty trash"
  removes what the trash lists: the open session's deleted solves and the deleted sessions (trashed solves of
  other sessions stay until their own session is open). The install hint sits below the quick switch
  (z 28); the quick switch closes on every route change (Android back gesture). Fields are never below 16 px
  (iOS zooms the page otherwise; `tests/unit/iosFieldZoom.test.ts`).
- **Time Detail** (redesign 2026-12-17): time (+2 / DNF with the raw time grey), event, middle dot, time or date,
  "Faster than x % of your solves" ("Your fastest solve" / "Your slowest solve" at 100 / 0 %; share of the
  session's other solves that are slower; no exact rank, no
  gap to the PR, no comparison: Tobi's choice), OK / +2 / DNF segments, the scramble in a box (tap copies it:
  check icon + toast "Scramble copied"), the drawing left and the session's window stats at that solve right
  ("ao5", "ao12", ... from the session's stats list (`sessionStats`), boxes only as wide as needed; ao / mo
  open the Stats Detail of the window ending at that solve, wo is shown only). Context (percent, PR,
  averages) only for the active session once all solves are loaded; not comp sim / MultiBLD. Buttons as in
  CubeTime: "Copy Solve" copies at once (`solveShareText`: "time:<TAB>scramble", "Multiphase Breakdown:"
  "n: +split (cumulative)", "Comment: ..."; no "Generated by" line, Tobi's choice), "Share Solve" shares a
  PNG at once (`lib/share/solveImage.ts`, dark compact card "Bild A": event, date, time, PR, averages,
  scramble, drawing, "Timeroni" + host; long results shrink to the width; MultiBLD shows the points
  instead of averages and no scrambles; no scramble block without a scramble; system share sheet on touch, download elsewhere; cubing.js keeps its
  drawing in a closed shadow root, so `scrambleSvg` in the twisty bundle draws a copy). "Redo scramble"
  (active session with a scramble, not Timer Only / MultiBLD) shows that scramble on the timer once
  (`lib/scramble/redo.ts`, `ScrambleQueue.show`). Delete (prompt), SESSION (Move to...), PHASES, COMMENT
  ("Comment something..."). Timer Only solves show no scramble box (no "Retrieving scramble failed."). Solve tags were in the mockups but are not built (they need a schema, sync and
  export change).
- **Sessions tab** (package 6, CubeTime's SessionsView; list redesigned 2026-12-17 by Tobi, deviation from
  CubeTime's cards after five mockup rounds, see project files session-overview/): one row per session (min.
  44 px, Apple's tap size; a long name wraps, never truncated): group icon, name, then the scramble type in
  the same line (accent colour when not WCA, grey "WCA"), plus "Multiphase" / "Compsim" as words after a middle dot;
  playground and timer only show "Playground" / "Timer Only". Right: the solve count in a small grey box
  ("4.8k" from 1000 on, truncated; `getSolveCounts()`). Pinned sessions: own card at the top under a small
  "Pinned" label (each row with its puzzle icon); no "Sessions" label. Other sessions: one card grouped by
  event in event-list order, then Playground, then Timer Only (`components/session/sessionList.ts`); by name
  inside a group; the icon only on a group's first row, a full-width line between groups, an inset line
  inside. Active session: bold name, accent strip on the left, faint accent background. No sort control,
  no mini charts (Tobi's decisions). Tap = activate;
  long press = Customise (name, event, pin, compsim target), Pin / Unpin, Merge With... (below), Delete Session (confirm; soft
  delete with undo; disabled for the last session). "+ New Session" -> "Add New Session" (Normal: Standard
  Session, Multiphase; Other: Compsim, Timer Only) -> "New <Type> Session" (Session Name,
  description, phases 2-8, compsim target required, Session Event select + puzzle grid, "Pin Session?",
  Create). Types: `playground` changes its event from the timer pill (each solve keeps its event);
  `timeronly` generates no scrambles (no scramble text or image; the timer starts without waiting).
  Deviation: the event of standard sessions stays editable (earlier user decision).
- **Merge Sessions** (user request 2026-12-29, not in CubeTime; for imports from several timers): sessions with the
  same event, scramble type and session type (multiphase: also the same number of phases; `mergeGroups()` in
  `sessionList.ts`) become one. Three ways in: "Merge Sessions" below the list, "Merge With..." in the long-press
  menu (both only when there is something to merge) and a button on the import's end screen when the import made a
  session next to others of its kind. `MergeSheet`: pick the set (skipped when there is only one), tick the
  sessions (two: both ticked), "Keep" = the session that stays with its name, pin, stats and target (default:
  the long-pressed one, else the one with the most solves). `DataStore.mergeSessions` is one transaction: all
  solves move, also trashed and unreadable ones, and keep ids, dates, penalties and comp sim rounds; the emptied
  sessions are soft-deleted (they sync as deletions). Not through the WAL: all or nothing, and it refuses while a
  solve is unsaved. Undo for 10 s (`undoMerge`: solves added since stay). Goals linked to a merged session point
  to the kept one. Known limit: a solve another device records offline in a merged session arrives in the deleted
  session, as with Delete Session (restore it from the trash). Tests: `mergeSessions.test.ts`, `sessions.spec.ts`.
- **Updates** (user request 2026-12-22, approved prototype "Updates tab", place "In Settings"): Settings > Updates
  (`#updates`, above Tutorials; `components/updates/UpdatesPage.tsx`, loaded when opened) lists the new features by
  day, newest first, each with icon, name and one or two short sentences. **Only new features**: no bug fixes,
  security, speed or internal work (user request). The newest 10 days show, the rest behind "Show older updates".
  Every new feature adds an entry to `lib/updates/updates.ts` (its live date) and moves `S_LATEST_UPDATE` in
  `lib/updates/seen.ts` (a test keeps the two equal; the tab bar loads only that date, not the list). A red dot on
  the Settings tab and the Updates row shows until the page is opened (localStorage `timeroni.updates.v1`, device
  only); the days since the last visit are marked "New" during the visit. Before the first visit only the newest
  day counts, and never for people whose oldest session is not older than it. Tests: `updates.test.ts`,
  `tests/e2e/updates.spec.ts`.
- **Tutorials** (user request 2026-12-21, not in CubeTime; mockups in project files `tutorials/`, Tobi chose
  story cards with "Try it"): Settings list has its own "Tutorials" block (between Bluetooth and About). Nothing
  ever pops up or changes pages by itself (Tobi's rule). Settings > Tutorials (`#tutorials`) lists Basics (8 cards)
  and Advanced (10 cards; content in `lib/tutorials/content.ts`) with a still thumbnail, card count and a seen bar
  (local only, `timeroni.tutorials`, `lib/tutorials/progress.ts`; a tutorial reopens at its first unseen card), then
  "Gestures". A tutorial (`#tutorial-basics` / `#tutorial-advanced`, so Back closes it) is a full-screen story
  (`StoryViewer`, portalled to body above the tab bar): bars on top, tap right 2/3 = next, left 1/3 = back, swipe
  down / X / Escape = close, arrow keys too; no auto-advance. Each card shows an animated scene instead of a GIF:
  a small timer screen in the app's own colours (`components/tutorials/scenes.tsx`, rAF timeline per scene, sharp,
  themed, offline, a few KB); reduced motion (and the thumbnails) show a fixed still frame. Gesture cards (start /
  stop, swipe, penalties, quick switch, multiphase) have "Try it": the scene becomes a practice field
  (`TryIt.tsx`; start / multiphase use the real `transition()` with the user's hold time), a checklist or "Well
  done" confirms it; nothing is saved. Gestures (`#gestures`, back to Tutorials): one page with every gesture,
  grouped Timer / Scramble / Times / Sessions and Stats; no keyboard shortcuts (Tobi's decision). The tutorial
  code loads only when Tutorials is opened (`next/dynamic`). Tools tutorials may follow later.
  Adapted to the user (user requests 2026-12-21, `visibleCards`, `useTutorialView`): the Basics inspection card
  only with inspection on, the "Keep your solves" card only while not signed in to WCA Sync (counts, seen bars
  and progress use the visible cards). Times in the scenes, practice fields and Setup previews follow "Times
  Displayed To" (`DpContext` / `useDp`: written with 3 decimals, cut to 2; the decimals question shows each
  option's own). Advanced cards say where to find the feature (`sWhere`, "Settings > General > Timer Mode >
  Typing", shown in accent colour with chevrons under the text).
  **Tools** (user request 2026-12-21, "a section for Tools with a tutorial per tool"): last section of the
  Tutorials page, one row per tool in the Tools list order (tool icon, card count, check when seen; no thumbnail),
  `A_TOOL_TUTORIALS` (ids `tool-<key>`, keys in `lib/tutorials/toolIds.ts`, groups `#tutorial-tool-<key>`),
  22 cards: Alg Trainer 4, Cube Battle 3, Manchester Prestige 3, Solver / Goals / Linear FMC / Versus 2, Timer
  Only / Scramble Only / Scramble Generator / Calculator 1. The first card of each says where the tool is
  ("Sessions > Tools > ..."). Real screenshots instead of drawn scenes (user request 2026-12-21, "more real
  examples and screenshots"): `scripts/tutorial-shots.mjs` drives a running prod server (390x585 = 2:3 of the
  scene, DPR 2, dark, seeded example data, mocked Battle / Prestige room APIs, fake Bluetooth smart cube) and
  writes `public/tutorials/<scene>.webp` (560x840) plus the tap marks (fractions of the image) to
  `lib/tutorials/shots.json`. Re-run it (optionally with scene names) when a tool's look changes; the card texts
  quote the example values in the shots. `ShotScene` in `components/tutorials/toolScenes.tsx` shows the image
  with pulsing rings on the marks; `/tutorials` is precached for offline use. No "Try it" for tools.
  **Setup** (user request 2026-12-21, Tobi chose variant "B" of two mockups; first row in Tutorials,
  `#tutorial-setup`, `SetupViewer`, questions in `lib/tutorials/setup.ts`): 7 questions, one per card, the
  options side by side as small timer screens (`aria-pressed`, check = the current setting); a tap applies the
  setting at once (`updateSettings`). Timing (this phone / type times / GAN timer, GAN only where Bluetooth
  works; GAN sets Timer mode and the summary links to Settings > Bluetooth), Inspection, Hold before start
  (0 / 0.3 / 0.5 s), Time while solving (running / tenths / hidden), Decimals, Scramble picture (none / small
  / medium / large; "none" on Tobi's request), Light or dark (dark / light / auto, theme tiles keep their own
  colours). Then "Your setup" (each line jumps back to its question) and, when sync is set up but nobody is
  signed in, "Keep your solves safe" with "Set up WCA Sync" (`replaceGroup("sync")`: the setup's history
  entry is replaced, so Back from WCA Sync returns to the Settings list). Last, while Basics was not seen to
  the end (decided when the Setup opens), "Learn the basics" with "Watch Basics" (user request 2026-12-21;
  replaces the setup's entry with Basics, so Back returns to where the Setup was opened from). Back / Next
  buttons instead of tap zones (the tiles take the taps); swipe down, X or Escape close.
  **Setup banner** (user request 2026-12-21, `SetupHint`): only in the installed app (standalone), on the timer
  screen, until the Setup was opened once. Same look and place as the install banner ("Set up Timeroni to your
  liking", Start, X); X snoozes it with the install banner's steps (5 min, 1 h, 1 d, 3 d, 7 d, 30 d, then
  never; `nSetupHintDismissals` / `nSetupHintHiddenUntil`, device only). Start opens `#tutorial-setup` with
  `markOpenedFromPage()`, so closing the Setup (or Basics after it) returns to the timer.
- **Christmas popup** (user request 2026-12-25, `components/christmas/`, `lib/christmas/`): on 25 December (local
  time) once per device and year (`timeroni.christmas` = last year shown, not synced). Only on the timer screen
  while the phase is idle and no other dialog is open, so never during an attempt or over a fresh result. A tap
  on the present throws confetti. The popup is a separate chunk, loaded only on that day (precached, works
  offline). The Playwright config marks it as shown for every other spec,
  and `scripts/lighthouse.mjs` runs Chrome in another time zone on that day (the popup would count as the largest paint).
- **Quick switch** (user request 2026-12-16, not in CubeTime; Tobi picked the compact tile variant "C"): a
  long press (or right click) on the Sessions tab opens a small menu right above the tab bar, centred on the
  tab with an arrow (next to the side bar on wide screens), screen dimmed and blurred, tab bar sharp
  (`SessionQuickSwitch`). Tiles = puzzle icon over the session name, pin icon on pinned ones, active one
  highlighted. Names are never cut off (user request 2026-12-26): they wrap in the tile and in the large name
  shown while sliding, which is centred over the menu but kept inside the screen. Top row up to 5 pinned, bottom row up to 5 others over the full
  width of a phone (user request 2026-12-27, before 3 + 3; Tobi picked "A" of four mockups); below 375 px width
  4 + 4, because narrower tiles break words like "Summoning"; a row without sessions is left out and the
  menu is only as wide as its tiles. With a single session there is a "New" tile (opens "Add New Session" on
  the Sessions tab). A tap activates the session and stays on the current screen. Hold and slide (user
  request 2026-12-23): the menu opens after 300 ms, the finger can move on to a tile (its name stands large above the
  menu, the tile turns accent) and letting go there switches; letting go elsewhere leaves the menu open, so holding,
  letting go and tapping works as before. Escape / a tap outside
  closes; a normal tap on the tab still opens the Sessions tab. Order: activated on this device
  (`aRecentSessionIds` in the settings, local, not synced), then newest solve (`getLastSolveTimes()`), then
  name (`lib/data/recentSessions.ts`).
  Puzzle icons: `components/PuzzleIcon.tsx` (`PuzzleIcon` = cubing/icons font, MIT, imported in
  globals.css; `SessionTypeIcon` own SVGs; `SessionIcon` = puzzle for standard, else type icon).
- iOS status bar style is "black", not "black-translucent": with translucent, installed iOS apps
  compute the viewport without the status bar and everything anchored at the bottom moves up by
  that height (big gap under the tab bar).
- Every tab page root is `PageMain` (`components/shell/PageMain.tsx`): a fixed full-screen frame with an
  absolutely positioned layer inside that scrolls, the same structure as the timer. Installed iPhone apps
  (iOS 26+) fill the status bar from the fixed element at the top centre; with an in-flow `h-dvh` page or a
  fixed frame that scrolls itself, iOS painted a black band there, while on the timer the background shows
  through up to the camera (user report 2026-12-07). While no background image shows, the frame has the page's
  background colour (`.page-frame`): with a see-through frame the status bar over Times was teal, a colour the app does
  not have, kept from the timer's background picture (user report 2026-12-24). iOS picks the colour only when a fixed
  element appears, so the frame is opaque from its first paint: the fade after a tab change runs on the layer inside,
  and `html[data-bg-on]` changes in a layout effect (second report 2026-12-28, the bar had stayed blue). As that may not be
  enough, `StatusBarRefresh` puts a 12 px strip in the page's colour at the top for 0.3 s after a tab or theme change (not on
  the timer): iOS looks again when a fixed element appears or disappears (to confirm on the iPhone).
- Lighthouse PWA category no longer exists (removed in Lighthouse 12); installability is checked with
  Chrome's `Page.getInstallabilityErrors` in `tests/e2e/pwa.spec.ts`, offline start is tested there too.
- **Bug hunt round 2 (2026-12-17)**: Times trash and selection mode are URL hash views (`/times#trash`,
  `#select`): Back leaves them, not the tab. In selection mode "Select All" / "Cancel" wrap above the title on
  narrow phones. The open search field takes the whole row and has one clear button (the browser's own is
  hidden); the search matches "dnf" and a decimal comma ("12,3"). Grid cells size every time as at least
  "12.345", so 9.722 and 12.519 get the same font on small phones. A double tap on Create makes one session.
- **Easter egg "13 Sterne"** (user request 2027-01-02): 13 quick taps (at most 1 s apart) on the title of Settings > About show
  every number as emojis, 13 more bring the digits back. Hidden on purpose: not in Updates, the tutorials or the settings list.
  `bThirteenStars` stays on the device (not synced, not part of a reset). The list is `A_EMOJIS` in `lib/stars/emojiDigits.ts`: 1-13 as the user gave them
  (12, Walliserdeutsch, is the German flag by his choice), 0 is a star (default, not in his list); other numbers, decimals and "05" go digit by digit.
  A MutationObserver rewrites the text nodes before they are painted, so no component knows about it; data, exports, shared
  images, input fields and labels for screen readers (aria-label) keep digits. Emojis are wider: `--emoji-fit` (fitFontSize) and `--time-chars` shrink
  the values; gradient text is plain accent colour meanwhile (emojis would be transparent).
