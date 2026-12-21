# CubeTime parity

Goal (user decision): Timeroni looks and behaves like CubeTime as exactly as the web allows. Own code
("variant 2"); CubeTime's source was read only to describe behaviour. Exceptions are listed at the end.
Source of the descriptions: CubeLabsNZ/CubeTime, branch main, read 2026-11-29.

## Design system
- Colours (light / dark): base #F0F2FA / #000000; dark (text) #000000 / #FFFFFF; grey #78797D / #909296;
  overlay0 (cards) #FFFFFF / #1E1F21; overlay1 (groups) #F8F9FD / #121314; indent0 #D8DAE1 / #050505;
  indent1 #E4E6EE / #070708; accent #5179F6 / #4D74EA; red #FE5B5B, green #2BC773, orange #FF8D49,
  yellow #FFE411. Timer: normal = dark, held = red, can start = green, loading (no scramble) = grey.
- Appearance follows the system; Settings can override (dark mode on/off).
- Gradient: static #91B0FF -> #365DEB (top-left to bottom-right); optional dynamic gradient by time of day.
- Font: Recursive (variable, SIL OFL), monospaced variant; weight 516 for text, +200 for the timer;
  casualness 0..1 and cursive as settings. Other UI text: system font.
- Radii: cards 12, groups 8, rows/inputs 6-8. Shadows only in light mode.
- Tab bar: icons only (Timer, Times, Stats, Sessions, Settings), filled icon when selected, 32x2.25
  capsule under the selected icon (gradient on Timer, text colour elsewhere), bar 50 high, radius 12,
  16 side padding; base colour on Timer, overlay0 elsewhere; hidden during a solve.
- Icons: SF Symbols are not allowed on the web; closest free equivalents (own SVGs). Puzzle icons:
  cubing/icons (MIT, `@cubing/icons` icon font, 9.5 KB), as CubeTime's puzzle images.

## Timer
- Header pill (overlay1, h35, r6): icon square (overlay0 35x35) with session icon + session name 17 medium;
  tap on the icon toggles the session type name. Multiphase: "PHASES: n". Comp sim: "SOLVE n" | target
  field (placeholder "0.00"). Accepted exception (Tobi 2026-12-18): Timeroni shows the attempt of the round
  below the time instead ("Solve n of 5" with slots, docs/events.md); the pill keeps only the target.
- Top right: zen mode button (if enabled); lock icon when the scramble is locked, spinner while generating.
- Scramble: centred, from 35 pt below the top to half the area; tap -> sheet "Scramble" (text size -/+,
  drawing, Done); long press -> "Copy Scramble", "Lock Scramble" / "Unlock Scramble". Hidden while running.
- Time: Recursive bold, 56 pt idle, 70 pt running. Colours as above. Inspection: yellow 8-11 s, orange
  12-14 s, red from 15 s; "[+2]" / "[DNF]" next to the time; countdown shows "-" after 15; optional
  "Cancel" button.
- Bottom cards (overlay0, r12, h120, width min(180, (w-48)/2)): draw scramble (tap -> scramble sheet);
  stats AO5 AO12 / AO100 MEAN (label 13 medium, value mono 22 bold, "-" grey); tap on AO5/AO12/AO100 opens
  the average detail. Comp sim: BPA WPA / "TO REACH TARGET" ("Not Possible", "Guaranteed", time; "...").
- During a solve: header, scramble, cards, tab bar and status bar hidden; screen stays on.
- After a solve: scramble regenerated unless locked; confetti on a new best single (setting).
- Penalty bar (swipe down; touch or swipe up hides): h35 overlay1 r6, centred 40 pt below the middle:
  "+2" (orange), DNF circle-x (red), OK circle-check (green), divider, "+" (add time manually).
- Gestures (only when stopped): left -> "Are you sure you want to delete this solve?" Delete / Cancel;
  right -> new scramble (locked: "Unlock scramble?" Unlock! / Cancel); down -> penalty bar; up -> hide.
  Keyboard: Delete/Backspace delete, "+" new scramble, Cmd-1/2/3 penalties.
- Manual entry: "+" in the bar opens a full-screen field (placeholder "0.00"); Settings "Timer Mode:
  Timer / Typing".
- Zen mode: button hides everything except the time; close button top right.

## Times
- Header: session pill (puzzle | session name), search (press to expand, "Search..."), sort/filter menu:
  Phase (multiphase), Sort by Date/Time, Order Ascending/Descending, Filters "Has Penalty", "Has Comment".
- Grid: 3 columns, gap 10, side padding 16, cell 55 high, r8, overlay0, time centred 17 pt mono.
- "Select" -> "Select All" / "Cancel", ellipsis menu: Copy, Penalty, Move to, Delete (confirmation
  "Are you sure you want to delete the selected solves? This cannot be undone."); nothing selected:
  "Clear Session" ("Clear session?" ...).
- Long press on a cell: Copy, Penalty (No Penalty / +2 / DNF), Move To, Delete (prompt if the setting
  "Show Solve Deletion Prompt" is on, default off).
- Tap -> "Time Detail" sheet: big time (DNF with "(time)" grey; +2 with "(original)"), puzzle | date,
  scramble, drawing, penalty OK / +2 / DNF, "Copy Solve", "Share Solve", delete ("Delete Solve"), cards
  SESSION (Move to...), PHASES (multiphase), COMMENT ("Comment something...").
- Comp sim: current round + its solves as grid, then older rounds as bars (average + times, trimmed in
  parentheses); "Delete Solve Group".

## Stats
- Standard: CURRENT STATS (AO5, AO12, AO100) | SOLVE COUNT, SESSION MEAN; BEST SINGLE (gradient block)
  + BEST STATS (AO12, AO100) | BEST AO5 with its 5 solves; AVERAGE PHASES (multiphase); TIME TREND
  (singles, last N solves; tap -> "Time Trend" sheet with zoom and DNF markers); TIME DISTRIBUTION (up to
  8 bins, outliers "<" ">", median line). Accepted exception (Tobi 2026-12-21, redesign "C2"): Timeroni
  shows BEST | CURRENT cards, one TIME TREND card over the whole session with a Spread toggle for the
  distribution, and per-solve bars in Daily; "Time Trend Show" is not offered (see docs/stats.md).
- Comp sim: CURRENT / AVERAGES | BEST SINGLE / BEST; TARGET, REACHED; REACHED TARGETS bar; CURRENT MO10
  AO5, BEST MO10 AO5; trend and distribution of round averages.
- "Stats Detail" sheet: average, puzzle | name, "Copy Average" / "Share Average", TIMES list (newest
  first, trimmed in parentheses, scramble). Copied text: "Generated by CubeTime" header (ours: none since
  2026-12-17), name: value, "Time List:", lines "n. time<TAB>scramble".
- Empty: "not enough solves to display graph".

## Sessions
- "Sessions" list: "PINNED SESSIONS" and "SESSIONS" (pinned first, then A-Z); cards with name, type
  bubble, puzzle, solve count (pinned), puzzle icon; tap switches; long press: Customise, Pin/Unpin,
  Delete Session (confirmation). "+ New Session" -> "Add New Session": Standard, Multiphase, Playground,
  Compsim, Timer Only; form with description, "Session Name", phases 2-8, target, puzzle grid, "Pin
  Session?", "Create". Header: Export, Tools (Timer Only, Scramble Only, Scramble Generator, Calculator).
  Accepted exception (Tobi 2026-12-17): Timeroni shows a compact list grouped by event instead of the
  cards (docs/ui.md "Sessions tab").

## Settings
- Cards "General", "Appearance", "Help & About Us".
- General: Use Inspection (off) -> Inspection Counts Down, Show Cancel Inspection, Inspection Alert
  (Voice / Boop); Hold Down Time 0.00-1.00 s (default 0.50); Timer Mode (Timer / Typing); Timer Update
  (None, 0-3 d.p.); Show draw scramble on timer; Show stats on timer; Show zen mode button; Show Previous
  Time; Show Solve Deletion Prompt; Haptic Feedback + intensity; Gesture Activation Distance (20-300,
  default 50); Times Displayed To (2 / 3 d.p.); Time Trend Show (25/50/80/100/200, default 80);
  "Reset General Settings".
- Appearance: Gradient (static / dynamic), Graph Glow, Graph Animation, Show Confetti, Override System
  Appearance + Dark Mode, Scramble Size (15-36, default 18), Font Weight (300-800, default 516), Font
  Casualness, Cursive Font, "Reset Appearance Settings".
- Help & About: app info, licenses, privacy.

## Deliberate differences (kept)
- Data safety: write-ahead log, pending queue, trash ("Empty trash") behind every delete.
- Offline service worker and update banner (web-only).
- No iCloud; optional sync via WCA login instead (phase 6).
- Branding: Timeroni name, icon and texts. Copied solve and average texts have no "Generated by" line
  (Tobi 2026-12-17).
- Times tab and Time Detail redesigned by Tobi (2026-12-17, see docs/ui.md): 4 columns, day / time groups,
  PR ranks, scrubber, sort pill; Time Detail with percent, scramble copy box, averages at that solve,
  image share and "Redo scramble".

## Progress
- Package 0 (precision): done. Times stored in ms, "Times Displayed To" 2 / 3 d.p. (default 3).
- Package 1 (design system): done. Palette light/dark + override, Recursive (wght + MONO axes), tab bar,
  filled tab icons, light-mode card shadows. Open: Casualness / Cursive / Font Weight settings (need the
  full font file), dynamic gradient (Appearance settings, package 3).
- Package 2a (timer display): done. Sizes, colours incl. loading grey and start blocked without a scramble,
  inspection colours / "[+2]" / countdown "-" / Cancel, hold time default 0.5 s. Swipe left keeps its
  confirmation (user decision; CubeTime's "Show Solve Deletion Prompt" defaults to off).
- Package 2b (header, stats card): done. Deviation: the pill's name links to the Sessions tab and shows
  the event name for standard sessions. The icon square shows the puzzle (standard) or the type icon.
- Package 2c (penalty bar): done ("+2", DNF, OK, divider, "+" with an inline field and Done).
- Package 2d (scramble): done (sheet, long-press menu with copy and lock, unlock dialog, lock icon /
  spinner). The menu is a small dialog instead of an iOS context menu.
- Package 2e (zen mode, confetti): done. Package 2 complete. Not done here: "Show Previous Time" (iPad-only
  panel in CubeTime's code, nothing on iPhone), average detail on tapping AO5/AO12/AO100 (package 5).
- Package 3 (settings): done. Global settings with CubeTime's names, defaults and ranges, reset buttons,
  switches, Help & About Us with licenses. Not done: haptic intensity/type (the web has only vibrate),
  Font Casualness / Cursive (needs the full font), Gradient / Graph Glow / Graph Animation / Time Trend
  Show (with the stats redesign, package 5).
- Package 5a/5b (stats, standard sessions + Stats Detail): done, incl. Time Trend Show, Graph Glow,
  Graph Animation. Time trend sheet: zoom over the last N solves (CubeTime's interactive chart with DNF
  markers not rebuilt).
- Package 5c (comp sim stats): done. Package 5 complete.
- Package 4 (Times tab): done. Menus are small dialogs instead of iOS context menus; the trash stays
  (sort menu > Trash); 3 columns always (no Dynamic Type sizes). Since 2026-12-17 4 columns (redesign).
- Package 6a/6b (sessions list, cards, menu, new session flow, Playground and Timer Only types): done.
- Package 6c (Tools): done. "Tools" bubble in the Sessions header opens /tools with Timer Only (global
  hold / inspection settings, nothing saved), Scramble Only (tap = next), Scramble Generator (up to 5000,
  progress, "Success!", Share; copies when the browser has no share sheet) and Calculator (Average / Mean of
  N, per-time menu +2 / DNF / OK / delete / edit, trimmed in parentheses, Start Over). Deviations: the
  generator runs one scramble after another (cubing.js worker), not one thread per core; the old
  average calculator in Settings is gone (CubeTime has it only in Tools).
- Package 6d (icons): done. Puzzle icons on session cards (45 px top right, not Timer Only), in the
  bubbles (with type icons), the New Session puzzle grid and header image (100 px), the timer pill,
  Time Detail and Stats Detail. Own SVG type icons for Standard, Multiphase, Playground, Compsim,
  Timer Only. Pinned cards show "N Solves" at the bottom in the accent colour.
- Package 6e (Export): done. CubeTime's three steps and texts; formats CSV (plus a Penalty column, so
  penalties are not lost), ODS, csTimer JSON and Timeroni's JSON backup (spec). Deviations: the Export
  bubble now opens a menu with Export and Import (see below); files
  go to the share sheet / downloads instead of iOS's file exporter. Sessions tab complete.
- Phase 5 import (beyond CubeTime, whose import is unfinished): the header bubble became CubeTime's
  commented-out "Import & Export" with a menu (Export Sessions, Import Sessions); /import with
  preview; backup reminder card in the Sessions tab (spec).

## Phase 7
- Gradient (Appearance): Static / Dynamic as in CubeTime (row with chevron, two tiles with a check,
  the ten time-of-day gradients). Own description text. Used wherever the app gradient is used (stats
  blocks, charts, timer tab capsule); the export end screen stays static as in CubeTime.
- Font Settings (Appearance): Scramble Size, Preview ("Tap for Fullscreen Preview": timer "0.000" and the
  scramble at real size with -/+), Font Weight, Font Casualness, Cursive Font, as in CubeTime. The full
  Recursive file is loaded only when casualness or cursive is used. Own sample scramble.
- Time Trend sheet: CubeTime's detailed trend (all solves, magnifier zoom, DNF crosses and grey segments,
  "time" / "DNF" legend, press and hold to select, card opens the solve). Additions: mouse click and
  arrow keys / Enter select and open (accessibility); the chart starts at the newest solves.
- Accessibility check (axe, WCAG 2.1 A/AA, every page in both themes: `tests/e2e/a11y.spec.ts`).
  Deviations from CubeTime's colours, as small as AA (4.5:1) allows: accent text dark #5f82ec / light
  #405fc3 (`--color-accent-text`), accent fills behind white text dark #486ddd / light #496ddf, light grey
  #656669 (was #4d74ea / #5179f6 / #78797d). Pinch zoom is allowed outside the timer surface (WCAG 1.4.4);
  the timer itself stays touch-action: none. Accessible names repeat the visible text (scramble, pill,
  session cards).
- Help & About Us: own text (GPL-3.0 note, privacy list for sync, record crowns and rooms) and the open source
  licenses of the shipped parts instead of CubeTime's app info.
- Phase 7 done (2026-12-07). Not rebuilt on purpose: haptic intensity / type (the web has only vibrate) and
  "Show Previous Time" (iPad-only panel in CubeTime).
