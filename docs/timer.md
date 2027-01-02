# Timer screen

Timer behaviour on the timer screen: inspection, display, multiphase, gestures, header pill, scramble bar,
zen mode, stats card on the timer. Moved from CLAUDE.md; its rules and conventions apply here too.

- **Inspection**: starts at the release of the first tap (as CubeTime, tester request; the press only arms it,
  `bArmed` on the idle / result state; a second finger, cancel, swipe or blur disarms) (WCA 15 s). Leaving
  the app (visibility hidden) during inspection drops the attempt instead of a background 0.000 DNF. Only
  the timer field starts attempts: the scramble area and the footer take their own touches (pointer-events). <=15000 ms none, <=17000 ms +2, beyond: the attempt
  ends immediately as DNF (raw time 0). Alerts at 8/12 s: voice or beep optional. As in CubeTime: colour
  yellow from 8 s, orange from 12 s, red from 15 s; "[+2]" next to the time after 15 s; counting down shows
  15 ... 0 and then "-"; "Cancel" under the time (setting "Show Cancel Inspection", default on).
- **Timer display** (CubeTime): 56 px idle / 70 px running (66 / 88 from 48rem). Long times (10+ minutes,
  "+") shrink so they fit the screen width (CSS `--time-chars`, set only when the text length changes; bug hunt
  2026-12-17: "12:34.567" ran off 360 px phones while running). Phones in landscape (height <= 500 px): the
  bottom cards are left out and the scramble ends right above the time (before, it had no room at all). Grey while no scramble is
  there; then the timer does not start (presses become swipe-only, gestures keep working). New sessions
  have a 0.5 s hold time.
- **Multiphase**: `phasesMs` are cumulative split points (truncated), the last equals `timeMs`.
  Guard (user request, phase 2 was ended at 0.01 by a second hand / bouncing finger): after a split a
  press only counts once every finger is lifted and `N_MIN_PHASE_MS` (300 ms) have passed.
- **UI follows CubeTime's layout** (user request, own code and icons): black (dark) background, session pill
  top left (links to the Sessions tab), scramble centred in the upper half, bold time in the centre,
  two bottom cards (scramble image, stats 2x2). Icon-only tab bar: Timer, Times, Stats, Sessions, Settings.
  The time is anchored in the centre of the middle area; header and bottom cards have fixed heights (CLS).
  "0.000" is rendered in the static HTML; the effect takes over that Text node.
- **Stop over a control** (user report 2026-12-28, Android): a stop where a tab or the scramble is opened it, because the
  controls are back before the finger lifts and the browser clicks what is there then. The surface cancels `touchend`
  (`lib/platform/ghostClicks.ts`, also in `useToolTimer`), so a touch that began on the timer never clicks anything.
- **Header pill** (`SessionPill`, CubeTime): icon square (tap shows the session type name), session name
  (link to the Sessions tab, event in grey for standard sessions). On the timer: multiphase "PHASES: n" ("n Ph" up to 430 px wide);
  comp sim the target field (`TargetInput`, same value as in Settings; the attempt of the round is below the
  time, docs/events.md). Right of the pill (timer only, not in comp sim): the session's solves
  of today ("60 today", user request 2026-12-23, before all solves; day as in "Day Starts At", `useDayStart`), small
  and grey; it never shrinks, a long session name is truncated instead
  (always visible at every width, user decision 2026-12-22).
- **Scramble** (`ScrambleBar`, CubeTime): tap opens the "Scramble" sheet (text size -/+, drawing, Done);
  long press (500 ms, 10 px slop) or right click opens "Copy Scramble" / "Lock Scramble" ("Unlock
  Scramble"). A locked scramble is kept after solves; swipe right (or "+") asks "Unlock scramble?"
  (Unlock! / Cancel; Unlock! also gives a new scramble). Top right: lock icon (tap = same dialog) or a
  spinner while no scramble is there. The lock ends when the session changes. Scramble text everywhere
  (`components/ScrambleText.tsx`) wraps only between moves: a Square-1 move "(1, 0) /" is one no-wrap
  unit (user report: brackets split across lines); a scramble with line breaks (WCA Megaminx from cubing.js:
  7 lines "R++ D-- ... U'") shows each line whole and left-aligned in a centred block, smaller where a line
  would not fit (user report: lines broke after any R++); the text itself, and so copying, is unchanged.
- **Scramble history** (user request, gesture "1" and a mix of mock-ups A and B of four, 2026-12-13;
  `lib/scramble/history.ts`): a horizontal swipe on the scramble (the "Gesture Activation Distance", `touch-pan-y`)
  pages through the scrambles of the session's newest 12 solves that have one: left = one further back, right =
  towards the current one; at the current one right = new scramble (with the unlock prompt when locked), as on
  the timer field (user request, so "right = new" holds everywhere). An older scramble sits in a chip (`bg-surface`, rounded): top left an accent pill with
  a clock-back icon and "Last" / "n ago" (user choice of four labels instead of "S-1"), top right the solve's
  result, below position dots (oldest left, current right). Chip and dots exist only while an older scramble
  is shown. Tap opens it in the Scramble sheet, the long-press menu copies it (no Lock entry), the scramble
  image and BLD memo letters follow it. Every attempt (hold past arming, inspection) returns to the current
  scramble, so a solve never uses an old one; a session change does too.
- **Scramble image** (`ScramblePreview`): cubing.js 2D for every puzzle except Square-1 and Clock, our own SVGs.
  Clock (user request with a CubeTime screenshot, 2026-12-15; `ClockImage`, state from `clockState` in
  `lib/scramble/clock.ts`): two clocks side by side without labels (cubing.js wrote "Back side"); left the
  side facing the solver after the scramble (after y2: light body, dark dials), right the other side seen
  from its own face (dark body, light dials); yellow hands with a red outline, raised pins yellow, lowered
  brown. Checked dial by dial against the screenshot. Square-1 is drawn
  as in CubeTime / TNoodle (user request with a CubeTime screenshot, 2026-12-12; `lib/scramble/square1Image.ts`,
  `Square1Image`): a net of the top layer seen from above, the front of the middle layer (cut tan 15 left
  of the centre; flipped: the right part in the back colour, shorter) and the bottom layer seen from below
  (front up); wedges with their side stickers, black outlines, TNoodle's colours (U yellow, F red, R green,
  B orange, L blue, D white). An illegal slash shows "Scramble image unavailable."
- **Zen mode / confetti** (CubeTime): "Show zen mode button" (default off) adds a moon button top right;
  zen hides everything but the time (also the tab bar via `html[data-zen]`), a close button ends it.
  "Show Confetti" (default on): after a solve is committed, `isBestSingle` (incl. penalty, ties count,
  never DNF) triggers `lib/platform/confetti.ts` (canvas, 80 pieces from the stopping finger, skipped
  with reduced motion) and a success haptic.
- **Stats card**: standard sessions show the first three stats of the session's list, without the scramble image
  the first four (`timerStatCount`, user request 2026-12-24; Large image: still three), one below the
  other with the label left and the value as large as it fits, up to 28 px (user request 2026-12-23: the digits
  were 2 mm high, too small with the phone on the table; full-width card: next to each other). Default AO5 AO12 AO100, blindfolded events
  (3/4/5BLD) AO5 SUCCESS (non-DNF share, "66.00%") WO50 (`weightedOfValues`: mean of the fastest 25 of the last 50,
  DNF below 50 % success; not tappable). An Ao / Mo / Wo without enough solves shows "88 to go" small and grey
  instead of "-" (`toGoText`, user request 2026-12-24; also in CURRENT of the Stats tab). Which ones and their order: long press on the card,
  "Customise averages" (its rows say "on the timer"); the rest of the list, e.g. MEAN, is in the Stats tab. At the
  session's best (ties count) label and value use the gradient. Comp sim BPA WPA / TO REACH TARGET ("Guaranteed",
  "Not Possible" or the time; "..." until 4 solves of the round). Cards min(180 px, (width - 48) / 2) x 120.
  Long values (minutes, over an hour) shrink to fit, as CubeTime's scaling text: `fitFontSize`
  (`components/fitText.ts`, mono width = character count x 0.62 em against the nearest `@container`),
  used by the stats card, the Stats tab blocks (`BigValue`, `SmallValue`, `TimeList`) and comp sim.
  Removed with it (user decision): the proximity lines under the averages and the "PB n!" pills on them.
- **PB line above the time** (user request 2026-12-23; `PbLine`, `lib/stats/newBests.ts`): "New PB: single", "New PB: ao5
  9.017", "New PB: single, ao5 9.017" when the newest solve improved the best single, ao5 or ao12 (Mo3 too where
  it is the WCA average). Strictly better than an earlier value: first values and ties are no news; ao100 is
  left out, it would be a PB after almost every solve of an improving session. Comp sim: single only. The pill
  stands in the middle between the last scramble line and the digits (user request: the same distance to both),
  scramble and time do not move; only a scramble so long that there is no room moves up and shrinks
  (`--pb-room`). Typing mode: part of the flow. A best single that is no new PB (first solve, tie) keeps the crown (`best-crown`)
  above the time; a record crown wins over the line. Confetti only for singles and records; a new best average
  gives the success haptic.
- **"PB n!"** (user request): places 2-10 among the session's singles of the event (`topSingleRank` in
  `lib/stats/summary.ts`, ties share the better place, never DNF / MultiBLD) once the session has 300 solves of
  that event (`N_TOP_RANK_MIN_SOLVES`) get the pill "PB 7!" in the place of the PB line (`.pb-rank`:
  bounces in, a shine runs over it twice, the glow breathes once; no animation with reduced motion) and a success
  haptic after the save. A new PB line or a record crown wins over it.
- **Time for an ao5 PB** (user request 2026-12-23, as csTimer's "target time for session best"; `nextForAo5Best`):
  "10.14 or faster for an ao5 PB" below the time while the next solve can make a new best ao5, "Any time is a new
  ao5 PB" when even a DNF would. Only from 12 solves and not when it would take a time faster than the best single;
  with 2 decimals the shown time is chosen so that everything that reads the same is fast enough. Not in comp
  sim (it has its own target). Set in Recursive like the phases line above it (user request 2026-12-25).
- **False start** (user request 2026-12-23; `lib/stats/misstart.ts`): the newest solve under a third of the median of the
  last 12 and under 60 % of the best single (from 5 earlier solves) shows "Too fast? Discard" below the time and gets
  no crown, PB line, record, confetti, goal or sync nudge. Discard moves it to the trash without asking (taps in
  the first 0.5 s are ignored, they were meant for the timer). It is only a hint: without a tap the solve stays. Never in
  2x2, Skewb and Pyraminx with a median under 5 s (`isLuckyEvent`, user request 2026-12-27): lucky national record singles
  lost their crown.
- **Gestures** (only while the timer stands still; `lib/timer/gesture.ts`): moving more than half the
  "Gesture Activation Distance" (default 50 px) turns a press into a swipe (aborts the hold / just-started
  inspection, never starts the timer); at release the dominant axis >= the distance decides. Without the
  deletion prompt a swipe left deletes at once (right after a stop it waits for the save). As in CubeTime (user decision): left = delete the shown solve after
  the confirmation "Are you sure you want to delete this solve?" (no undo toast; the solve stays in the
  trash), right = new scramble, down = show the penalty bar (`PenaltyBar`: "+2", DNF, OK, divider, "+"
  to type a time; penalties set, not toggled, no highlight; "+" not in multiphase or typing mode), up =
  hide it (a tap also hides it). The bar is not shown automatically after a timed solve (as CubeTime);
  after a typed time it is. Comments are edited in the solve detail (Times), not on the timer.
- **Typing mode** (`ManualEntry`, number pad via `inputMode="decimal"`): Enter saves the time and keeps the
  field focused, so the next time can be typed right away (the scramble advances). The iPhone's number pad
  has no Enter key, so on touch devices closing the keyboard ("Done") saves a typed time too (user request
  2026-12-20); 150 ms later and only while the page is visible, so an app switch saves nothing. On desktop a
  click elsewhere keeps the text. An empty field saves nothing (no error); Android shows "Done" (`enterKeyHint`).
- **Typing right away** (user request 2027-01-02): on a computer the field has the focus whenever the typing mode opens, and a
  digit (also `.` `,` `:` `d`) typed anywhere goes into it, except in other fields and dialogs. iOS opens its keyboard only
  from a tap, so on touch devices a tap anywhere in the typing area opens it; "Save time" and the penalty buttons keep it open.
  A tap beside the field with a typed time still saves it there (the field loses and regains the focus).
  **Swipes** work there too: left = delete (same prompt as on the timer), right = new scramble (`typingPointerUp`).
  Vertical moves scroll. Tests: `tests/e2e/typing.spec.ts`.
- **Typing with the screen keyboard open** (user feedback 2026-12-28: it covered "Save time" with a long scramble and a
  high Android keyboard): "Save time" is beside the field, not below it. `useAboveKeyboard` (visualViewport) limits the
  timer screen to the part above the keyboard (`data-keyboard`: no bottom cards, smaller gaps). When even that is too
  little, the area scrolls and the entry row sticks to its bottom edge. Not in FMC / MultiBLD (own scrolling area).
- **Typing button** (user feedback 2026-12-28): General > "Show typing button" (off by default, user decision: the header
  must not get crowded) adds a keyboard button to the timer header that switches Timer Mode; accent = typing. The
  field takes the focus at once. Not in multiphase, FMC and MultiBLD. Timer Mode is no longer synced (typing at
  the computer, the touch timer on the phone). Opening the field with a digit key was dropped: 1 / 2 / 3 set penalties.
- **Resume a solve** (user request 2026-12-19, idea of a friend: ticket check on the train during 5BLD; not in
  CubeTime): pausing is a normal stop. The penalty bar then has a play icon after OK (option A of the mockups:
  small, like the other buttons; only for the newest solve of a single-phase timed session, with a time, not
  in typing mode). It asks "Resume solve?" (continues from the time, 3 s countdown), then the machine's
  `countdown` phase shows 3, 2, 1 in the time like the inspection (chrome hidden); the timer runs on from the
  stopped time (`nStart` = countdown end - time, so a late tick does not shift it). A tap, Space or Escape
  during the countdown cancels it and leaves the solve as it was. The next stop updates the same solve
  (`setResult`: time and penalty; same scramble, no new solve, the scramble does not move on). Mockups:
  project files `solve-pause/`.
  Keyboard: Backspace/Delete = delete without confirmation (as CubeTime), "+" = new scramble, 1/2/3 = OK/+2/DNF.
  Two-finger tap (user request, quick DNF for BLD): a second touch within 250 ms of the first while the
  timer stands still aborts the hold; both lifted within 500 ms of the first touch, each moved < 15 px ->
  the shown solve toggles DNF / OK (user request; an inspection DNF has no time and stays DNF) with a "confirm" haptic (Android; docs/ui.md "Haptic Feedback"). iOS Safari ignores touch-action for pinch zoom and
  cancels both touches: the surface prevents multi-touch touchstart / gesturestart, and a pointercancel
  of a two-finger tap counts as lifting.
  Above the bottom cards: the last 12 attempts as a 6 px segmented strip (`RecentAttempts`; green /
  orange +2 / red DNF, newest right, empty slots grey; 26 px touch target; user request). A tap opens a
  card floating above it (the time never moves): "n/12" + rate, one bar per attempt (height = time,
  fastest 30 %, DNF full height dimmed), a tap on a bar shows its time, a tap on the card closes it.
  The strip is for BLD events only; other events show 12 bars around a line for the session mean
  (user choice "A", `MeanBars`, 28 px): faster down in green, slower up in red, length relative to the
  largest distance of the 12, within 1 % grey, DNF a dimmed full red bar. Footer 176 px (120 wide).
  Calm swipes (user request): a hold from rest is "arming" for its first 250 ms (`N_ARMING_MS`, as long as the
  two-finger gap, so a late second finger never flashes 0.000 / hides the chrome for a frame;
  `data-arming`): no red / green, no 0.000, chrome and tab bar stay; a swipe is recognised before that.
  Arming also covers "ready" (hold time under 250 ms, e.g. 0): the shown time turns green at once (user request
  2026-12-22: readiness visible from the first touch), chrome and shown time stay until 250 ms, then 0.000.
  A two-finger tap or swipe therefore only tints the shown time green for a moment (no 0.000, nothing hidden).
  Without the scramble image (setting off or Timer Only) the stats card is one full-width 64 px row.
  Scramble Image Size (Appearance, after Show Confetti, reset with the Appearance settings; first in General,
  moved on user request; user request 2026-12-20 "make it
  possible to change the scramble image size, or make it bigger in general"): Small = the 120 px half-width
  card as before, Medium (new default) = 150 px high, 55 % of the row (stats card 45 %), Large = a 210 px
  full-width card with the stats as the one-row card below. Footer heights stay fixed per layout (`footerLayout`).
  Streak badge (tester idea, user choice "A" of four mock-ups, tiers from variant 2 of a second set;
  `lib/stats/streak.ts`, `StreakBadge` in `RecentAttempts`): the newest solves in a row that are faster than the
  session mean of their own moment, each judged once (user request 2026-12-31: with today's mean for all of them a
  fast solve lowered it and cut older solves off, 27 became 22; the bars still use today's mean). Never freeze the
  mean at the start of the streak: in an improving session it then hardly ever ends (user saw 610)
  (also inside the bars' grey 1 % band, user request; BLD: successes); from 3 a pill floats above the bars,
  right (absolute, layout never moves); a new tier every 3 (`streakTier`, max 10 from 30): 1 / 2 / 3 flames
  in orange with growing glow, then frames of bronze, silver, gold, platinum, emerald, ruby, diamond (with a
  sparkle) (`.streak-t1..10` in globals.css, own SVG flame); pops when a tier is reached; a tap shows
  "n in a row under your mean (now x)". The longest one of all sessions is on the account overview (docs/ui.md).
- The timer shows the latest solve of the session after a reload (so swipes/penalties apply to it), and
  after a delete on the timer the solve before it, as it ended (time, +2 or DNF; user request).
  A shown DNF keeps its raw time in parentheses below it, above the phases, in the phase font (user
  request; not for inspection DNFs, which have no time).
- **Bluefy full screen** (investigated 2026-12-16, test area removed 2026-12-17 on user request): pages cannot put
  Bluefy into full screen. Its injected bridge (handler `ble`, messages `{requestId, intent, data}`) only knows the
  Web Bluetooth operations plus EnableScreenDim / DisableScreenDim (`navigator.bluetooth.setScreenDimEnabled`), no
  Fullscreen API, no full screen URL parameter (only `bluefy://open?url=` exists), and Bluefy's own full screen toggle
  is lost when the app is closed. A feature request was sent to the Bluefy developer.
- **Bluetooth timer** (user request 2026-12-15; Timeroni addition): GAN Smart Timer and GAN Halo Smart Timer over
  Web Bluetooth (`lib/platform/btTimer.ts`, packets in `lib/timer/ganProtocol.ts`: service fff0, notifications on
  fff5, `0xFE` header, CRC-16/CCITT-FALSE; own code from the public packet layout). Works where
  `navigator.bluetooth` exists and `getAvailability()` is true (missing `getAvailability`, as in some iOS Bluetooth browsers, counts as available): Chrome / Edge / Samsung Internet on Android and
  desktop (also as installed PWA) and the Bluefy browser on iOS; never Safari, iOS home-screen PWAs (WebKit has no
  Web Bluetooth) or Firefox. Own settings group "Bluetooth" below General / Appearance (user request 2026-12-15,
  `components/settings/BluetoothSettings.tsx`), always listed: where it cannot work the "Bluetooth Timer" section
  is greyed out (Connect disabled, "Unavailable") and a card above says why and what to do, per platform
  (`support`: "no-api" / "no-adapter"): iPhone / iPad = install Bluefy (App Store link), open timeroni.vercel.app
  there, sign in with WCA Sync, Settings > Bluetooth > Connect; Android = open it in Chrome / Edge / Samsung
  Internet; desktop = Chrome or Edge; no adapter = turn Bluetooth on and reload. Connect opens the browser's
  chooser (names starting with "GAN"), Disconnect also forgets it; in Typing mode a note says the timer is only
  used in Timer mode. The timer screen shows nothing where it cannot work. After the first connection the timer header shows a Bluetooth icon (accent = connected, grey = tap
  to reconnect); Chrome reconnects a known timer silently via `getDevices()` where available. The timer drives the
  machine with `ext-*` events and pointer `x:timer`: hands on = hold (its own grace time, the phone's Hold Down
  Time is ignored), get set = ready, running = start, stopped = result with the timer's own time (truncated), so
  Bluetooth latency never changes a time. An attempt the timer started is only stopped by the timer (screen presses
  still split multiphase phases); a start or stop it reports is taken even if earlier events were lost; it never
  stops an attempt started on the screen. Inspection: tap the screen as usual, then hands on the timer (penalty
  from the start event); hands on without inspection skip it. If the timer drops out mid-solve, the screen can stop.
- **Stackmat by cable** (user feedback 2026-12-28; Timeroni addition): Speed Stacks G5 and other Stackmat timers with a data
  port on the computer's audio input, as in csTimer. Own settings group "Stackmat" below Bluetooth
  (`components/settings/StackmatSettings.tsx`): Connect asks for the microphone, "Audio Input" picks the input
  (remembered with the connection in `timeroni.stackmat`), and while no timer is heard the page says whether the input
  is silent or hears something else. `lib/platform/stackmat.ts` opens the input without the browser's voice
  filters; `public/worklets/stackmat.js` (a file, the CSP allows no blob: scripts; precached) hands the samples to
  `lib/timer/stackmat.ts` (own code, pure): signal steps instead of levels (audio inputs block direct current), both polarities, 1200 baud
  8N1, checksum. `StackmatTracker` turns the repeated states into the GAN timer's packets, so machine and rules are those of
  the Bluetooth timer (`ext-*`): the timer's own time is saved, the screen cannot stop it, not in Typing mode.
  One packet alone never starts or stops anything (user report 2026-12-28, phantom starts with a real G5 when switching
  windows): running = the time goes up over two packets, stop = the same time twice (the status alone is no proof; some timers always
  send the same one). Back at 0 without a stop (`ext-reset`) ends the attempt unsaved instead of running on. A time
  that was on the timer before connecting is no solve. One second without a packet = no signal: the input keeps
  listening and the screen can stop the attempt (`bLost`); if the signal comes back first, the timer's stop still counts. The next visit reconnects silently where the browser
  remembers the permission; else the header icon does it (shown after the first connection). `Permissions-Policy`
  allows the microphone for this origin only. Works with a real G5 on a MacBook (Edge, USB audio adapter), iPhone and iPad (user report 2026-12-28).
- **Smart cube** (user request 2026-12-15; Timeroni addition, modelled on Tobi's algfolded): GAN (Gen 2-4, names
  GAN / MG / AiCube = MoYu AI 2023) and MoYu (WCU_MY32) cubes, "Smart Cube" section in Settings > Bluetooth (same
  greying rules as the timer). Libraries: gan-web-bluetooth (GAN) and btcube-web 1.1.5 (MoYu), both MIT, the versions
  algfolded uses; bundled by esbuild into `public/vendor/cubing/smartcube.js` (~120 KB gzip, entry
  `scripts/smartcube-entry.ts`) and imported only on connect. `lib/platform/smartCube.ts` opens the chooser itself in
  the tap (Chromium: name filters + GAN manufacturer data for the MAC; elsewhere, e.g. Bluefy: all devices) and hands
  that device to the library by answering its own `requestDevice` call. GAN needs the cube's MAC for its encryption:
  the library reads it from the advertisement where it can, else Settings shows a field (remembered per cube name in
  `timeroni.smartCubeMacs`). After the first connection a cube icon in the timer header reconnects (accent =
  connected). Only in 3x3, OH and 3BLD sessions (`smartCubeMode`; also follow-up user request for normal 3x3):
  `lib/smartcube/tracker.ts` turns the scramble into face turns of the cube's frame (wide moves, slices and
  rotations relabel faces: Rw = L x, M = R L' x'), groups same-axis turns (any order counts), keeps a model of the
  cube and shows progress in the scramble text (done faded, next in accent; a started half turn shows what is left),
  wrong turns as "Undo: ..." (more than 6: "Solve the cube, then scramble"), and "Scrambled" when done. 3x3 / OH: the
  first turn after the scramble starts the attempt (`cube-start`, from rest or inspection, never over a finger on the
  screen; inspection penalty from that turn), the solved cube stops it (`cube-stop`, the turn's arrival time; the
  screen can stop too). 3BLD: start on the screen as usual (memo), the solved cube stops it. The cube's state is only
  used as "solved / not": at connect and while unknown (asked again 400 ms after turns) a solved report syncs the
  model; "It is solved" / Reset tells cube and model it is solved. A new scramble after an unsolved end (BLD DNF)
  waits for the cube to be solved. Times use the phone's arrival timestamps of the turns (BLE jitter, typically a few
  tens of ms), not the cube's clock.
- **Long scrambles** (bug hunt 2026-12-17): on the timer the scramble shrinks (1 px steps, 12 px at least) until
  it fits between header and time (6x6, 7x7 and Megaminx were cut off at the top and bottom on small phones);
  `ScrambleBar` measures `scramble-area`. Typing mode, FMC / MultiBLD entry and the Scramble Only tool scroll
  with "safe" centring, so an overflowing scramble starts at the top instead of being cut off for good.
- **Friends** (user request 2027-01-01): when signed in with WCA, a line under the header shows who is online and what
  friends do; tap it or swipe up for the menu; docs/tools.md.
