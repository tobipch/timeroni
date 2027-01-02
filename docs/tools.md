# Tools

The Tools list: Timer Only, Scramble Only / Generator, Calculator, Versus, Goals, Solver, Alg Trainer, Cube
Battle, Manchester Prestige, Weekly Competition. Moved from CLAUDE.md; its rules and conventions apply here too.

- **Tools** (package 6c, CubeTime's ToolsList): "Tools" bubble top right in Sessions -> /tools (Sessions tab
  stays selected). List (user decision 2026-12-17, mock-up `tools-menu/runde-1`, variant C with
  the live state of B): tiles in two columns, grouped Practice (Alg Trainer, Solver, Goals, Linear FMC), With
  friends (Battle royale, Cube Battle, Versus, Manchester Prestige), Timer and scrambles (Timer Only, Scramble Only, Scramble
  Generator, Calculator). Each tile: icon, name, one line; the line shows the live state in the normal text
  colour when there is one, else a short description in grey (`lib/tools/status.ts`, read again whenever the list
  shows): Alg Trainer "PLL - mean 1.92" (mean of the recent means of the set in use, once it has times), Goals
  "2 of 3 done today", Versus the newest unfinished game "Ann 0 : 1 Bob", with 3 or 4 players "Ann 0, Bob 1, Cem 0" (tapping the tile opens that game), Cube
  Battle / Prestige "In room ABCD" (the tool goes back into the stored room). Own icons for Solver (face with a
  cross) and Linear FMC (cube with a Bluetooth mark). Set names in `lib/algs/setNames.ts` so the list does not
  load the case data. Every tool is its own chunk (`next/dynamic` in `ToolsScreen`), loaded when opened, so
  /tools ships only the list (speed proposal V2, 2026-12-07: -56 KB brotli); the service worker precaches the
  chunks, so tools still open offline. Each tool covers the screen (`html[data-tool]` hides the tab bar): Timer Only (same
  machine, global hold / inspection, nothing saved). Every tool timer (Timer Only, Versus halves, Alg Trainer,
  rooms) is `useToolTimer`: pointers by id, Space starts / any key stops / Escape cancels where the keyboard
  option is on (not for the Versus halves), leaving the app drops an inspection, a cancel shows the rest text again; Scramble Only, Scramble Generator (<= 5000,
  `lib/scramble/batch.ts`, list shown only when done; with the puzzle Relay a second picker offers every relay type, user request 2026-12-29), Calculator (`lib/stats/calculator.ts`), Versus (user
  request, approved mock-up; `components/tools/versus/`, `lib/versus/`): two to four players on one device (3 and 4: next point). Versus
  sessions (players, any event + scramble type, optional "play to" points) live in localStorage only
  (`timeroni.versus.v1`, Zod per session, invalid ones skipped and logged; not synced, not exported, not in
  the normal sessions). Game: two `.timer-root` halves (top turned 180 degrees on a phone, side by side in
  landscape), each its own machine via `useToolTimer` (global hold / inspection, pointers by id), the score
  band in the middle (event, round, close). A round opens with the next queue scramble only when both
  results of the last one are in; a win is the lower effective time, equal times or two DNFs tie (1 point
  each); the winner half glows with confetti, an own SVG crown and "NAME WINS", the loser dims with "+diff", "+1"
  pops beside the score (outside); 2.2 s later the next round. Penalties of a player's last result can be changed
  until they start again (the score is derived from the rounds). Per half small AO5 / AO12 (BLD: SUCCESS) /
  MEAN. Reaching the target ends the session with an overlay; its "Correct a penalty" goes back to the halves, so a
  forgotten +2 / DNF on the deciding solve can still be set (audit 2026-12-24). Versus and the Alg Trainer take over
  what another tab saved (`storage` event), so two open tabs do not overwrite each other. `tests/e2e/versus.spec.ts`.
- **Versus score for both sides** (user feedback 2026-12-30: "only in one orientation", and the player it was upright for
  had the opponent's points on their side): upright, the band shows two players' score twice (`DuelScore`), once turned
  for the top player, own points first and brighter, the other's grey. Landscape (side by side): one score in seat
  order. With 3 and 4 players the band stays (it has the names); everybody's own points also stand beside their name in
  their part. The end of a session always shows names with the points.
- **One scramble per side** (user request 2026-12-30): neighbours share one large scramble (`SharedScramble`, `.versus-strip`,
  `--strip` = its share of the side) along the band, across their parts; three in landscape share one. It lets touches
  through to the timers behind it and stays visible while somebody solves, as the neighbour may still be scrambling.
  Four on a phone in landscape: Megaminx lines in two columns. The top one of three upright keeps an own scramble in their part.
- **Versus with 3 and 4 players** (user request 2026-12-29): "Players" 2 / 3 / 4 first in the form (names stay when it
  changes; "Player 3 (bottom left)" says the seat). `players` and each round's `results` are arrays of 2-4 in the same
  storage key, so older sessions stay valid. The round waits for everybody; the fastest gets 1 point, everybody who
  shares the best time (or all, when all have a DNF) gets 1; every loser sees "+diff" to the best. Seats are grid areas
  (`.versus-game` in globals.css): upright 3 = one at the top (turned) and two below, 4 = two at the top (turned) and two
  below; landscape 3 = side by side, not turned, with the band on top, 4 = still two against two. The band
  (`.versus-band-many`) shows a name above each score, event and round in one line, and a button for the scramble in large
  (a Megaminx scramble is ~7 px in a quarter of a phone); it does nothing while a timer is in use, as the sheet would
  cover the timers. `.versus-half` is a size container, `--time-room` its width. Four on a phone in landscape (parts
  ~155 px high): penalties beside the time, averages beside the name, so a 7x7 still fits. The end shows a ranking.
  Limit of the devices: an iPhone follows 5 touches at once and drops all of them with a sixth, so the form asks for one
  finger each; on an iPad the system gestures with four fingers can get in the way (iPad Settings, Multitasking &
  Gestures).
- **Goals** (Tools, user request, approved prototype "Timeroni Tools" without its 30-day calendar / challenge
  grouping): daily goals (`settings.goals`, synced, Zod per goal, max 20): N solves, AoN sub X (3-100), single
  sub X, mean sub X over at least N solves, N minutes solving; each has an event and linked sessions (same
  event or playground; only solves of the goal's event count). Progress from today's solves
  (`DataStore.getSolvesSince`, day from "Day Starts At" `nDayStartHour` 0-6 h, General). After a saved solve
  the timer checks the goals of that session (`checkGoals`) and shows `GoalToast` (top, 5 s, tap closes,
  success haptic); each goal is announced once per day (localStorage `timeroni.goals.v1`). No system
  notifications and no goal ring on the timer (not chosen).
- **Goals: solves to reach a time goal** (user request 2027-01-01; `lib/goals/history.ts`, `GoalHistory`): for single,
  AoN and mean goals the card has a second row "Reached after 14 solves" / "9 solves so far today" that opens the
  history; the pop-up says "after 14 solves" too. Counted: the day's solves of the goal (DNFs too) up to the one that
  first reached it. A mean goal counts from that moment, even if the mean gets worse again later that day. Nothing is
  stored: the history is worked out from the solves, so it also covers the time before the goal was set, and always uses
  the goal as it is now (said below the list). History sheet: days reached, average and fewest solves, a bar
  per day (30 days), week (3 months) or month (1 year, All) and the same as a list; grey = not reached, its height the
  solves done that day. Today counts as a missed day only once it is over. Longer periods show only when there are solves that far back.
- **Solver** (Tools): optimal (HTM, face turns only) first steps for each colour as bottom (rotation from
  white top / green front, then y variants): 3x3 Cross, XCross, XXCross (adjacent or diagonal pairs), EOCross,
  First block (Roux), 2x2x2, 2x2x3, EOLine; 2x2 Face, Layer. Own coordinates on cubing.js's move tables
  (`M_MOVE_TABLES`), BFS distance tables (cached, index based) and IDA*; verified against cubing.js's
  kpuzzle in `solver.test.ts`. Runs colour by colour in a worker of its own (`solveInWorker`, `lib/solver/solveRow.ts`;
  2026-12-30: on the main thread the page froze for up to 1.3 s at 4x CPU). Scramble from the timer (`lib/scramble/shownScramble.ts`, sessionStorage), typed or new.
- **Solver: scramble image** (user request 2026-12-29): the scramble's image (`ScramblePreview`) under the scramble field
  for every puzzle, to check a long scramble; hidden while the field is empty or cannot be read.
- **Solver: FTO** (user request 2026-12-29; `lib/solver/ftoSteps.ts`): First center (hexagon of a colour: three triangles
  + three edges in the right order), Center + triple and First block (center + two triples, Bencisco; both chosen by
  the user the same day). A triple is a corner of the center's face with the two triangles beside it; the shortest
  choice of triples is shown. All eight colours or one chosen, colours by the scramble image (cubing.js: white U, green
  F). An FTO has no fixed centers, so the center may end on any of the four faces it can get to; no rotation is shown
  first, each row names the end face. Exact tables for center and edges + one triple (built once, ~250 ms in the cloud
  sandbox), IDA* for the first block (average 30 ms per colour, worst seen ~500 ms), in the same worker, colour by
  colour. Average moves for one colour: 5.2 / 6.6 / 8.4. Verified against cubing.js's kpuzzle in `ftoSolver.test.ts`.
- **Alg Trainer** (Tools; sets added on user request): 3x3 PLL 21, OLL 57, COLL 40, ZBLL 472, CMLL 42;
  2x2 CLL 42, EG-1 40, EG-2 40; Pyraminx L4E 35 (more sets: see Alg Trainer rebuild below). Cases by group (corner shape O / H / Pi / U / T / L / Sune / Antisune; OLL by the usual
  groups; ZBLL also sections per COLL case), diagrams (`CaseDiagram`: top view with side stickers in yellow-top /
  green-front colours, OLL yellow / grey, CMLL edges grey, 2x2 2x2, Pyraminx as a net), recent mean; options
  Random AUF and weighting (mean squared, untried = slowest, never the same case twice). Data: PLL from pll.ts,
  OLL from the usual algorithms (`scripts/gen-algs/oll.ts`), everything else generated offline by our own
  search (`scripts/gen-algs`: every case class up to U turns before / after, 2x2 also D; 3x3 IDA* with corner
  + two 6-edge pruning tables, goal "solved up to a U turn"; the algorithm is the best over move groups <R,U>,
  <R,U,D>, <R,U,F>, <R,U,L>, ... by length + group penalty, then ergonomics; a leading U becomes the
  pre-AUF; 2x2 optimal in <R,U,F>, L4E optimal BFS). Goals: ZBLL / PLL whole last layer; COLL corners with EO and
  F2L kept (an EPLL may be left, so COLL scrambles have random top edges); CMLL corners + both Roux blocks (M
  slice and top edges random); OLL orientation (top permutation random); CLL / EG corners; EG-1 an adjacent
  bottom swap, EG-2 DLF-DRB. Stored per case: name, group, algorithm, state code (`cube.ts` 40 characters /
  Pyraminx 16); sets load as separate chunks. `algSets.test.ts` checks counts, distinct classes, that every
  algorithm reaches the goal from its state (cubing.js), the sticker views against the 54-sticker model and
  Pyraminx turns against cubing.js. Each attempt: random-state scramble (`scrambleForCase`: cubing.js 3x3 / 2x2 /
  Pyraminx solvers) of `caseSetup`, timer via `useToolTimer` with `bNoInspection`, case + algorithm revealed after
  the stop. Times device only (localStorage `timeroni.algtrainer.v1`: `sSet`, PLL keeps `aSelected` and bare
  time keys, other sets `mSelected` and "set:name" keys; 50 per case). Regenerate: `npx tsx
  scripts/gen-algs/gen.ts <set> [part parts]` (tables cached in /tmp/alg-tables, ZBLL ~30 min on 3 cores), then
  `npx tsx scripts/gen-algs/write.ts`. Recognition-only mode not built.
- **Alg Trainer: each case once** (user request 2026-12-21, all six proposals approved): switch "Each case
  once" next to Random AUF (greys out "Slower cases more often"). Start makes a round of the chosen cases in a
  shuffled order (`newRound`); the training screen shows "3 / 7" under the hint. The round is kept per set key
  in the trainer state (`mRounds`), so leaving and coming back offers "Start over" / "Continue . 3 / 7"
  (cases that no longer exist are dropped). "Redo later" on the revealed case deletes its time and puts the
  case at the end of the round. After the last case: "Round done" with the last case's reveal, every case
  with its time slowest first, buttons Cases / "Slowest 5 again" (more than 5 cases) / Again (same cases,
  reshuffled). **Delete the last attempt** (user request, same gesture as the timer): swipe left on the
  training surface (`useToolTimer` `onSwipe`, same "Gesture Activation Distance"; a swipe never starts the
  timer), with the "Delete attempt?" prompt when "Show Solve Deletion Prompt" is on; Backspace / Delete delete
  at once; also a "Delete" button on the reveal. In a round deleting is "Redo later".
  Since 2026-12-22 (user request "as in the session") more than one can be deleted: the trainer state keeps the
  order of the last 50 attempts per set (`mLog`), after a delete the attempt before it shows, also after leaving
  and coming back. Older attempts than the round's own are only deleted, their case does not come again.
  A running round follows the chosen cases (user request 2026-12-24): one taken out leaves it (also a done one, whose
  time stays with the case), a new one joins at a random place, one chosen again is where it was (`openRound`,
  `withRoundCases`).
- **Alg Trainer: setup moves** (user request 2026-12-23, variant A of four mockups): a small grey line "Setup ..."
  under the algorithm, in the Algs list and on the card after an attempt (`lib/algs/setupMoves.ts`). It is the shown
  algorithm backwards (also of an own one), rotations included, so the algorithm starts from exactly there; 5x5 and
  FTO show the stored set-up without rotations. A test sets up every listed algorithm on the virtual puzzles.
  Also on every Learn card, since 2026-12-25 with the answer too (user request).
- **Alg Trainer: pictures and algorithms fit** (user request 2026-12-29: set up exactly the picture, do the algorithm,
  solved). Before, two thirds of the 3x3 / 2x2 pictures were turned against their first algorithm. Now every stored
  case (`sState`) is held as the first algorithm starts, which solves it without an AUF before or after; so first
  algorithms have no y / U in front. The alternatives carry the y they need from the same picture (CMLL and L4E a U
  turn: a y would move the Roux blocks / the fourth edge; EG-1 may need both). Done by `scripts/gen-algs/angles.ts` (run after write.ts, safe to
  repeat); PLL and five Skewb algorithms by hand. Without Random AUF the scramble gives exactly the picture. An own
  algorithm may start from anywhere: `preTurns` (check.ts) finds the turns in between, and picture, scramble and
  set-up are turned by them. An alternative chosen earlier without its y is shown as today's (`shownAlg`). EG-1 pictures have a line along
  the side of the solved bottom pair, as it cannot be seen from above. Square-1 pictures always followed
  the algorithm. `algAngles.test.ts` checks every listed algorithm of all sets from its picture.
- **Alg Trainer: group of a case** (user request 2026-12-25, FTO TCP "even, odd or the other one"): the group stands
  beside the case's name wherever its algorithm shows (card after an attempt, Algs, round summary, Learn cards and sheet)
  and small under the name in the grids. Left out where the name already says it ("Sune 3", L2E, EO). Not shown before
  an attempt or on a Learn question: it would give part of the answer away.
- **Alg Trainer rebuild** (user request, approved prototype 2, 2026-12-10). Navigation: puzzle list (3x3, One Handed, 2x2,
  Pyraminx, Skewb, Square-1, 5x5, FTO) -> set list (description, case count) -> cases. It opens on the puzzle list (user
  request 2026-12-20; before: the cases of the last set, which stays marked in its set list). The way back is a
  labelled button ("< Puzzles" on a set list, "< 3x3" on the cases; user report "I can't exit from an event,
  I'm stuck": the bare chevron next to the puzzle name did not read as a button). The Start button ("Start .
  n cases") is a footer that never scrolls away (ZBLL). Tabs Train / Algs only on the cases. Training (same
  request) is laid out as the timer tab: "< Cases", the scramble and below it the last case with its
  algorithm, time and mean on top; the rest of the screen is the start / stop area (the surface lies under
  everything, so a tap anywhere stops; the top hides during an attempt). **One Handed** (user request
  2026-12-20, "same algs as 3x3"): a puzzle after 3x3 with the 3x3 sets (same cases, same default
  algorithms, same smart cube goals), trained under the key "oh" + set ("ohpll", badge "OH PLL") so its chosen
  cases, times, Learn progress and own algorithms (user request 2027-01-01) stay apart from the two-handed ones; the hint starts with "One-handed.". **Algs**: every case with its algorithm, search over names and moves, chips All / Edited.
  A case opens a sheet with up to 4 alternatives (the default tagged "Most used", or "Sheet" for sets from the
  user's sheets) and "Your own": live check (`lib/algs/check.ts`: parse, then the algorithm must reach the
  set's goal from the case state up to AUF, with y / U pre-moves as the set allows), Save only when it solves,
  "Reset to default"; picking the default removes the edit. Edits live in the setting `algEdits` ("set:case", One Handed "ohpll:T" ->
  algorithm, max 8000, Zod drops bad entries one by one), sync like the other settings and go into the
  Timeroni backup (optional `algEdits`; import merges, the device's own edits win). Until 2027-01-01 3x3 and One Handed shared one entry:
  `splitOhAlgs` copies the old ones to One Handed once (`bOhAlgsSplit`, synced and in the backup, so settings and
  backups of an older version are split when they come in). The reveal after an attempt
  shows the edited algorithm with the tag "YOUR ALG"; TCP also shows the recognition note.
  Defaults of the old sets: the top-voted speedcubedb algorithm, deduplicated alternatives by votes (AUF / y
  variants of one algorithm count once), our own generated algorithm appended when there is room; every one is
  checked (`algPuzzles.test.ts`). Cases without community algorithms (CLL 2, L4E 2) keep ours, untagged.
  New sets: **Skewb NS** 131 and **Skewb EG2** 136 (user's sheets; EG2: one case per top case, tabs Pi 60 /
  Peanut 60 / L5C 16; the sheet lists several "move - algorithm" entries per case, all solve the same state:
  they are the case's alternatives (every entry kept, the first is the default); a test checks that no Skewb
  case appears twice up to rotation and colours; a saved case choice in which no name exists any more falls back to the
  set's default choice), **5x5 L2E** 13
  (speedcubedb; only the case is scrambled: the case's set-up from solved with random U turns around it, no
  3x3 scramble on top, user decision), **FTO TCP** 18 (user's document; our own diagrams, its images are not
  copied; recognition text kept as note; set-up from solved with random U turns; since
  2026-12-28 the sheet "FTO TCP (YOT)" adds 17 alternatives after the unchanged defaults (user request): the same turns
  held differently count as another algorithm, other brackets or R2 for R' do not; one sheet entry, case 12 here, its #7,
  solved nothing with {L,D} and is listed with {R,D}, which does). FTO L3T and Square-1 OBL were left out
  (no sheet). Data in `lib/algs/data/{skns,skeg2,l2e,tcp}.ts` and `*Algs.ts`, written once by
  a throw-away script from the sheets and speedcubedb; edit the files directly.
  Skewb model (`lib/algs/skewb.ts`): sheet notation R / B / F / L = top corners, r / b / f / l the bottom
  corners under them, every plain move clockwise, S = R' F R F', H = F R' F' R. The sheets do not state their
  orientation; we use the frame in which every algorithm solves its case with plain clockwise moves and the
  layer at the bottom (assumption, every case and alternative checks). Scramble: the case is set up by a
  random rotation (uniform face on U) and the WCA corners (fixed URF), then cubing.js gives a random-state
  Skewb scramble of that state; the solved layer is white on top after the scramble, the hint says to turn it
  to the bottom. FTO (`fto.ts`): CIF-like notation with wide (w) and slice (s) turns; a set-up is reduced to
  face turns by search (net rotation must be identity). 5x5 (`nxn.ts`): general NxN model, SiGN (r = second
  layer on N>3), set-ups with rotations folded into the face names ("3R", "2L'").
- **Square-1 PBL** (user request 2026-12-24 with the sheet "Daniel's Public PBL Doc", Karnaukh and others): 967 cases
  (44 top x 44 bottom of the same parity, without solved), 2445 algorithms, puzzle after Skewb. Data
  `lib/algs/data/sq1pbl.ts`, written once from the sheet's tabs (tab = top case, row = bottom case; its "Raw Algs"
  tab lists the moves that set a case up, not the solutions). Every algorithm was run on the virtual puzzle; 20 of
  the sheet's lines use shorthand its help does not explain (`FF`, `bJJ+E2`, `OaOpp`) and were left out, each of
  those cases has others. `lib/algs/sq1.ts` reads Karnaukh notation and plain turns (own algorithms: either),
  a case is the pair of layers up to turns; the middle layer does not count. Shown: the sheet's notation, below it
  "Turns 1,0/5,-1/..." and "Setup". Picture: top from above, bottom from below (front up), turned as the shown
  algorithm needs them (checked against the sheet's angle column, 813 of 813), so every alternative has its own.
  Scramble (user request: as short as possible, it may show the case, no waiting): the algorithm with the fewest
  slices backwards (`sq1Scramble`) between random turns of both layers, made at once without a solver; only ways
  with an even number of slices less than the algorithm shown, so that this one leaves the middle layer solved.
  7.1 slices on average (10.7 with the first version, a solver detour). An exact search over all shapes (own C++
  program, not kept) found nothing shorter for 953 cases; for 14 it did, two slices less (`M_SQ1PBL_SHORT`, used
  for the scramble only). The Square-1 scramble types never contain two slices that cancel ("/ /"). Groups by slices of the
  default ("Up to 5 slices" = 63 cases chosen at the start and first in Learn, the sheet's advice). Sets
  with `aGroups` fold their cases by subgroup (`FoldedCases`): one list of 967 pictures is too long. Saved case
  lists hold 2000 names (500 before, "All" would have been lost), `algEdits` and `algLearn` 4000 entries (8000 since the 3BLD sets).
- **Square-1 EO, CP, EP** (user request 2026-12-24, from speedcubedb): Edge Orientation 7 cases, Corner Permutation 8,
  Edge Permutation 49, listed before PBL; data `lib/algs/data/sq1steps.ts`, written once from the three pages (the
  algorithms shown there, most voted first, plain turns). A case is the pair of layers up to turns: EO which edges
  belong to the other layer, CP the corners, EP both (`Sq1Goal`, also for typed algorithms). Picture: EO without
  side colours, CP with grey edges. Scramble of EO and CP: the algorithm shown backwards, so it solves the whole
  puzzle; EP as PBL. Corrected against the site: the last turn of one 4-4 algorithm; EP names follow the PBL
  sheet, as the site's Ua / Ub change sides between its pages; "O- / W" and "Ua / Ub" there repeat another case and
  come from the sheet. The site's Parity page (5 cases) is not a set yet.
- **Alg Trainer: 3BLD** (user requests 2026-12-30, "like Algfolded", full floating; choice: up to 4 algorithms per
  case): puzzle "3BLD" after One Handed with five sets, `lib/algs/bld.ts` (cases, states), `notation.ts` (commutators):
  - Corner comms (1008) and Edge comms (1760): every 3-cycle once. Without a buffer order that is everything there is;
    the order only decides under which buffer (= group) and first letter (= fold) a case is listed. Label "UF AB":
    buffer UF, first target A, second B. Parities (812): two corners and two edges, by corner buffer and edge swap.
  - Orozco (38, corners, buffer UFR, helper UBR): "1st target X" = the commutator UFR X UBR, "2nd target X" = UFR
    UBR X, from the corner data, and the two twists of the helper's own stickers. Its buffer does not follow the order.
  - M2 (21, buffer DF): each target alone. The case is the target plus the M2 that is left (`sAfter`), so scramble +
    algorithm + M2 = solved cube. No target UB: it is just M2. The M slice targets are as for the first of a pair.
  - Case names (times, Learn, own algorithms) are BLDDB's keys, or the sticker for M2, so changing buffers or
    letters loses nothing. "Buffers and letters" below the set list (`BldSettings.tsx`, setting `bldTrainer`, synced):
    order per piece type, letters per sticker, default Speffz (`bldScheme.ts`).
  - Own algorithms may be moves or commutators (`[A, B]`, `S: [A, B]`, chains with a dot) and must solve exactly this
    case, no AUF. A commutator is spelled out in a "Moves" line.
  - Scramble: the solver gives one fixed scramble per state and there is no AUF, so two random turns are put into the
    state and added at the end (`joinTurns`). White on top, green in front, also with the smart cube.
  - Data: BLDDB (github.com/nbwzx/blddb, GPL-3.0, credited in Help & About), sorted by the number of people who use an
    algorithm; written by `scripts/gen-algs/bld.ts`, only the short notation as one text per set, moves are worked out
    when shown. `algBld.test.ts` checks every algorithm with cubing.js. Sizes: 241 KB
    of text, whole app 5.45 -> 5.69 MB on the device, about +60 KB download; each set is its own file, so other pages
    load nothing more. Opening a set at 4x CPU slowdown takes 0.03 to 0.1 s (ZBLL 0.4 s). Learn progress of all 3639
    cases is about 120 KB, 17 KB compressed.
- **Learn mode** (Alg Trainer, tabs Train | Learn | Algs, user request and approved prototype 2026-12-23): spaced
  repetition per set. Rules in `lib/algs/learn.ts` (pure): level 0 to 5, next day after 0 / 1 / 3 / 7 / 14 / 30 days;
  "Knew it" +1, "Slow" keeps the level (at least 1), "Forgot" back to 0 and again in the same round; from level 4 a
  case counts as learned. New cases per day 0 to 10 (`nLearnPerDay`, default 2, for all sets), in the order of
  the set; a new case is shown with its algorithm first and asked two cards later. A case's sheet: "Learn it
  today", "I know it already" (level 4), "Start again". The question shows only the case and its set-up; the timer
  is optional ("Show algorithm"), the answer's buttons wait 350 ms so that the stop tap picks none. Times of Learn
  are not stored; the smart cube is not used here. The day follows "Day Starts At". Progress: setting `algLearn` ("set:case" ->
  [level, due day, last day, first day]), synced; two devices are merged per case (newer answer, on one day the higher level;
  `settingsSync.ts` uploads again when the server lacked something), also in the backup. The Tools tile and the
  set list show how many cases are due. Not built: the memo trainer (user: "useless").
- **Cube Battle** (Tools, user request, approved prototype "Cube Battle"): Versus over rooms, each player on
  their own device. Same model as Manchester Prestige (own API `/api/battle`, MariaDB, polling, device id +
  token in localStorage `timeroni.battle.v1`, 4-letter codes, 90 s inactivity, empty rooms deleted (as Prestige), rate limits
  `cb:<pid>` and per IP as Prestige (`ipcb:`, `newcb:`), needs only the database). Tables `cb_rooms` (event, open round's scramble, last event-switch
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
  DNF, Redo, Send, typed time). English only. Tests: `battle.test.ts`, `battleServer.test.ts` (MariaDB),
  `tests/e2e/battle.spec.ts` (two devices, needs E2E_DATABASE_URL). Battle and Prestige share the room model:
  `lib/server/rooms.ts` (members, results, join / poll / leave, round close, sweep, version), `lib/server/roomRoute.ts`
  (POST: size, Zod, rate limits, errors), `lib/rooms/client.ts` (identity, call, merge) and `useRoom` (polling, pause; after the
  own leave late answers are ignored, else a poll on its way reports the deleted empty room in the lobby).
  Connection problems (audit 2026-12-24): a request ends after 15 s, an answer older than the shown version is dropped
  (`mergeRoomState`), and the round's scramble (`useScrambleForRoom`: first player at once, the others after 3 s) is
  made and sent again every 4 s until the room has one.
  No wait between rounds (2026-12-30): each device prepares the next scramble during the round and sends it along with the
  result (`next` on submit / cupSubmit, optional, so older clients still work). The result that closes the round opens the
  next one with it, unless the event changed. While a scramble is missing the client polls every second.
  Invite (user choice 2026-12-07, mobile quick access): "Invite" in the room opens a sheet with a QR code (`components/QrCode.tsx`,
  uqr, dark on white for cameras) and the link `/tools?tool=battle&room=CODE` (Copy Link / Share Link). The link
  opens Cube Battle with the code filled in and joins at once when this device has a name (else the name field
  waits); an invite wins over the device's last room. `/tools?tool=<id>` opens any tool (home screen shortcuts).
  Update (user request 2026-12-20): **Together** mode ("battle but cube together, the sum of all people is
  shown"): the room has a mode `battle` / `team` (column `mode` on `cb_rooms` and `cb_rounds`, migration
  0006, default battle), switched by anyone with the Battle / Together control (action `mode`; the open round
  keeps its results and closes in the new mode; the others get a notice). A team round shows the sum of
  everyone's times (one DNF makes it a DNF) and each player's time; the Team card has best sum, Ao5 and mean
  of the sums over team rounds of the event with exactly the current players (`teamStats`; a new line-up
  starts its own numbers) plus each player's Ao5 / mean; a new best sum (not the first round) gives confetti
  on every device. **Times into a session**: "Add my times to a session" (per device, off by default,
  `timeroni.battle.save.v1`, session remembered per event, `lib/data/saveTimes.ts`, `components/tools/SaveToSession.tsx`): every own result the
  room accepted is also saved as a solve (time, penalty, scramble) in a standard session of the room's event
  (the chosen one, else the active one when it fits, else the first that fits, else a new "Cube Battle
  <event>"), via `DataStore.addSolve(input, sessionId)`.
  **One screen** (user request 2026-12-22, approved prototype "B + C mix"; replaces the card layouts above): no
  tabs and no tool header. Top bar: back to the tools (the place in the room stays), code (tap copies), Invite,
  menu. Then the event button and Battle / Together, one line with the round and "Standings" (Together:
  "Results" and the last sum), the players as compact tiles (up to 4 in one row, else 4 columns; 64 / 56 / 42 px
  for up to 4 / 8 / 12 players, more scroll inside) and the timer in all the height that is left. A tile shows the
  name, wins (the leader's in gold) and the last round's time in grey, "done" on green once the player has sent
  (the time stays secret until the round closes). The rest are bottom sheets (`Modal` with `bSheet`): results (podium of the last round, or the team
  round and numbers; standings; 10 earlier rounds), event (pick, then "Switch everyone to X"), menu (session for
  "Add to my session", remove players, leave). A closed round is announced by a short notice ("Anna won round
  3"). The switch "Add to my session" sits under the timer. Shared with Prestige: `components/tools/RoomParts.tsx`
  (page, bar, switch, segmented control, player list) and `RoomTimer` (fills its parent; "Enter time" opens
  the typing field and keeps it open for the next rounds). `tests/e2e/rooms.spec.ts` (server faked) checks 3, 8
  and 12 players on one phone screen without scrolling, and WCAG A/AA of rooms and sheets in both themes.
  **Feedback from desktop players** (user request 2026-12-24): the scramble image shows below the time when the timer
  shows one ("Show Scramble Image" and its size, `sPuzzle` of `RoomTimer`; battle, together, tournament); it takes the
  height that is left and disappears below 56 px. **Typing**: a digit pressed anywhere in the room opens "Enter time" with
  that digit; "Timer Mode: Typing" opens the field from the start; the choice stays while the app is open, also from solve
  to solve of a tournament. On a computer the field has the focus in every new round (Enter sends). On touch devices it
  gets the focus only by a tap, and the keyboard closes after "Send": it would cover the next scramble. **Waiting**: once
  the own time is sent, "Waiting for Ben..." replaces the scramble and its image, so nobody scrambles the old one again.
  Typing and waiting are in `RoomTimer`, so Manchester Prestige has them too.
  **Comparisons** (user request 2026-12-24, mock-ups D2 and M1 chosen; `components/tools/battle/Compare.tsx`): from 1100 px
  on, one table stands right of the room with a column per player: wins, ao5, mean and best on top (the best of each
  row in the accent colour), every round below (newest first, at most 100, the winner's time bold, the event's name
  where it differs from the current one). It replaces the "Standings" button. More players: smaller type, then it
  scrolls sideways. Together: no wins, a "Sum" column. On narrower screens the waiting box shows the last 3 rounds and
  the standings once the own time is sent (`waitingInfo` of `RoomTimer`); with more than 4 columns only the standings,
  with everyone's last time. "Earlier rounds" in the standings sheet lists everyone's times, not only the winner's.
  Not in a tournament (its bracket and match have the screen).
- **Tournament** (third mode of Cube Battle, user request and approved prototype 2026-12-23): knockout for 2 to 16
  players in the room, a match goes to 1 / 2 / 3 / 5 wins (default 2). Pure rules in `lib/battle/tournament.ts`, state in the JSON column
  `cb_rooms.cup` (migration 0004; the last id, averages, tournament), mode "cup". Draw "By average" (the
  fastest meet late and get the free places) or random. Averages: every device sends its ao12 (mean from 3 solves)
  of the session "Add to my session" would use (`recentAverageMs`), else the times of this room count. All
  matches run at the same time; both players get the same scramble (the first player's device makes it, the other
  steps in after 3 s), the faster time gets the point, equal times and two DNFs are repeated. The other one's
  time stays hidden on the server until both are in, and scrambles go only to the match's players. Who leaves the room or is inactive for 90 s
  loses the open match. Who joins later watches. The battle's open round waits meanwhile and goes on afterwards;
  while a tournament runs the mode switch is hidden (room menu: "End the tournament for everyone"). Both
  semi-final losers are third. "Add to my session" works as in a battle.
- **Friends** (on the timer) and **Battle royale** (Tools). Friends (user requests 2026-12-31 and 2027-01-01, approved
  prototype) took the place of the Playground, a room to hang out in that was there for a day: who is online, PBs
  and races need no room. Code: `components/friends/`, `lib/friends/`, `lib/server/friends.ts`, `/api/friends`, tables
  `friends`, `friend_status`, `friend_feed`, `friend_asks` (migration 0007).
  - **Who**: signed in with WCA only. Two people are friends when both said yes: asked by WCA ID, or at once through the
    personal link (`/?friend=CODE`, the other confirms it). Whether a WCA ID uses Timeroni is never told. At most 100.
  - **Friends' line** (`FriendsBar`): a quiet pill under the header, in a turquoise used nowhere else, with the number of
    friends online. A lighter part slides out from behind its point for PBs (8 s), race results (6 s), and for
    a challenge or invitation until it is answered. The notice takes no touches (they go to the timer), nothing appears
    during an attempt and the time never moves. The pill or a swipe up opens the menu, from 1024 px width as a column
    beside the timer that stays until it is closed (remembered on the device).
  - **Menu** (`Menu`, `Pages`): challenges and invitations (only answered here), who is online (last ten times as bars, tall =
    slow; running timer or last time; "Join" when they wait in a room), PBs with their flames and won races of the last 30 days. A scramble type other than WCA always stands below the name ("PLL", user request 2027-01-01), also in the
    sheet of that person and in the list of all friends; then only the times with that type are told, and no PB beside them. Behind it: a person, all friends, ranking, invite, race. Pictures: `docs/images/friends/`.
  - **Flames** (user request 2027-01-01, instead of "Nice", "Wow" and "How?"): one flame per friend for any PB of somebody else, a second
    tap takes it back. Each flame changes the look, with the ten tiers of the streak badge (`TierFlames`, `streak-t1` to `-t10`):
    1 to 3 flames, then bronze, silver, gold, platinum, emerald, ruby and diamond from ten. Below stands who gave them. The old
    words, also from older versions of the app, count as a flame. The own PB shows its flames without a button.
  - **A person** (`PersonSheet`, user request 2027-01-01): compact: PB and "Challenge" in one line, newest PBs, then the last
    12 times of the last 3 hours, newest first, each with the first two averages (ao / mo / wo) of that person's own session list as they
    were after that solve (`lib/friends/times.ts`, worked out on their device: an ao100 needs more than 12 times). The comparison is
    folded at the end, open only when there are no times. A tap on a time shows its scramble below it (user request 2027-01-01), one at a time; each time carries its own.
  - **Chats** (`ChatSheets`, user request 2027-01-01): private, always between two friends; the open chat among all friends and the one in
    races were taken out the same day (user decision). Under "Chats" in the menu or "Message" on a person. Table `friend_messages`
    (migration 0008): 30 days, deleted with the friendship. Every poll brings the newest message and the unread count per friend
    (`chats`); the sheet then reads the chat (`chat`, which marks it as read). A message that did not go out stays in the field. The
    line only says who wrote, never what; until it is read the pill has a red dot. Hidden activity does not stop chats.
  - **Friends settings** (`ActivitySheet`): "Settings" at the top of the menu, or the Friends row in the Settings tab (user request
    2027-01-01: the eye with "Visible" was not recognised as the way in). Hidden people see a line in the menu that says so.
    Nothing is shared before the first choice. Visible, hidden today or hidden; single switches (online, what is
    solved, PBs, averages), and hidden from one friend.
  - **Shared sessions** (`lib/friends/sharing.ts`): one switch for all, one per event, and behind the event's name one per
    session; the knob stands in the middle when only some are on. "New sessions" off keeps later ones private (`aShared`, the only
    sessions shared; `aPrivate` is filled as well for older versions of the app); "All sessions" off turns it off, too. Until the
    server has answered, nothing of a session is told.
  - **What is kept where**: The device does not send what is hidden, the server
    does not keep it and checks again for everyone who asks. In a race the others see its times.
  - **One poll for everything** (`useFriends`, `pollMs` in `lib/friends/view.ts`). As few requests as possible, so the hosting's
    free plan lasts (user request 2027-01-01, docs/sync.md "Requests and the free plan"): 4 s with the menu open while something moved in the last minute, else 10 s, 20 s with nobody online. An answer awaited: 4 s in the first
    minute, then 10 s. Menu closed: 20 s with friends online, 60 s otherwise, 5 min without friends. During an own attempt 60 s (answers
    are not shown then). Nobody touched the page for 10 min: 60 s, for 30 min: 5 min (offline for the others); the first touch asks at once.
    Nothing in a hidden page. Start and stop of the own timer are told at once only while a friend has the menu open (`bWatched`, column
    `watch_at`), else with the next request. Each request carries what the own timer does when it changed.
    No push notifications: who has Timeroni closed sees an invitation only if it is opened within 10 minutes.
  - `lib/friends/timerLink.ts` is all the timer loads: it says what it does (`tellPhase`, `tellSolve`, `tellPbs`), the friends
    listen. They live in the shell (`FriendsGate`), so they go on in the other tabs.
  - **PBs** (single, ao5, ao12) are found on the device from every solve of the event with a competition scramble; an
    ao5 / ao12 counts only within a session. Any other scramble type is never a PB for friends (confirmed by the user 2027-01-01), also when
    "Redo scramble" brings one into a session that is on WCA again. A changed penalty or a delete takes the PB back for everyone, "Hide" too. No PBs before five solves.
  - **Wrong stops** (user request 2027-01-01): friends hear of a PB 30 s after it (`lib/friends/heldPbs.ts`, `useHeldPbs`), or
    after the running attempt. Deleted, a DNF or moved meanwhile: nobody is told; a +2 counts as corrected. Waiting PBs are kept on the
    device and told at the next start. Never told (`lib/play/ownSolves.ts`): a time under half of the best before it, with a best
    of 5 s or less under a third (a lucky 2x2), and averages with such a time in them. The own timer shows a PB at once, and so
    does a race to the people in it.
  - **Ranking and comparison**: bests per event, mean of the last 30 days and official average, worked out on the device and
    sent about once an hour and after a PB.
  - **Invite**: one tap per person into a Battle royale, Cube Battle or Manchester Prestige; the first one opens the room with
    the identity of that tool. Nobody types a code.
  - **Races** (`RaceHost`): who, event, points 1 / 3 / 5 or "No limit" (user request: past five points, stop
    whenever you want). The room is a `/api/play` room of kind "race"; it starts by itself when everybody asked is in, or with "Start" from two people.
    With two players either can stop, else who started; an unfinished round does not count; "Keep going"
    goes on with the points. **Results** (`RaceResults`, `lib/play/raceLog.ts`, user request 2027-01-01: after a race one saw only who
    won): at the end a table takes the place of the list, a column per person (the own one first) and a row per round, with mean and best; in a fair race the
    small number is the distance to the own mean. The server keeps the last 100 rounds in the game (`aRounds`). Past races are under "Races" in the
    friends' menu, on the device only (`timeroni.races.v1`, at most 100 races or 300 KB; not synced), from the first finished round on, so a
    race that was left is there, too. **Last solve** (user request
    2027-01-01): after the deciding round, or "Stop race" right after a round, +2 and DNF can be set for 10 s ("Final in 8 s",
    `N_LAST_RESULT_MS`); if that changes who has won, the race goes on or ends differently. "Play again" gives 60 s to answer.
    **In the normal timer** (user request and decision 2027-01-01, variant C "scoreboard on top"; before, a race was a screen of its own):
    - `RaceHost` lives in the shell and says through `lib/play/timerRace.ts` what the timer shows; `TimerScreen` gives back time and solve. The
      scoreboard (`RaceBoard`) takes the place of the friends' line; from five people on: you, the best, one who is still solving, "+N".
      A tap on it or a swipe up opens everybody, all rounds, "Stop race" and "Leave race" (`RaceEnd.tsx`).
    - Until everybody has answered the own solves go on. Then 5 s countdown and the race's scramble. The own scramble waits
      and comes back. After the own time the timer stays blocked until the next round. No new scramble, no lock, no resume in a race;
      a deleted solve counts as DNF. Another tab may be opened: a red dot on Timer says that it is your turn.
    - **Session** (`lib/play/raceSession.ts`, `useRaceSession`): "Solve in" when asking and accepting; suggested is the open session if it fits
      (same event, standard, WCA scrambles), else the fitting one used last, else a temporary "Race 3x3". The session before comes back at the end. A temporary
      one is a normal session from the first solve on; the results sheet asks "Move to", "Keep as session" or "Trash", without an answer
      it stays. Opening a session that does not fit during a race asks whether to go back or leave.
  - **Battle royale** and races share rooms and parts: `components/tools/play/` (`RoyaleTool` lobby, `GameScreen` (Battle royale only),
    `Feed`, `Notices`, `GameOptions`, `GameView`; hooks `usePlayRoom`, `usePlaySolves`, `useEventHistory`),
    `lib/play/`, `lib/server/play.ts` (rooms) and `playGame.ts` (referee), `/api/play`, tables `pg_rooms`, `pg_members`,
    `pg_feed` (migration 0006). A room goes with the last person who leaves. Joining
    is limited to 300 per hour and IP, so nobody finds rooms by trying codes.
  - **Battle royale**: 3 to 16 people, 1 to 3 hearts, the slowest loses one; all level or all DNF: nobody. The host starts;
    whoever opens the room is in, late ones watch. "Play again" keeps the room. Hearts stay the same to the end (the user
    did not want it faster near the end). Rooms go like those of Cube Battle.
  - **Fair times** (user request): a time counts as a share of the own number: mean of the last 30 days (at least 5
    solves, else the newest 50 solves), official average (else the best ao5 of the last 30 days), or real times. Too few
    solves: the person types a usual time. The number and its source are visible to all.
  - **Referee** (`playGame.ts`): runs on every request under the room's row lock, there is no job in between. A result
    stays 6 s, then the next round opens with a scramble a device had ready. Who is missing gets a DNF: the last one after
    60 s or four times the own number, never while that timer runs. The others' times stay secret until the own one is in.
  - Not built on purpose: tile on the admin page, tutorials, home screen shortcut, `move-db.mjs`.
  - The session type "Playground" (CubeTime) cannot be made any more (user decision 2026-12-31, nobody used it); those that
    exist keep working.
- **Manchester Prestige** (Tools, user request, approved prototype v3, variant A: own API + database (MariaDB) with
  polling): several players on their own devices solve the same event at the same time (3x3 first; own
  cubing.js scramble per device and round). Times are rounded half up to whole seconds (+2 included), the group's sum counts, the
  average is sum / players; x.50-x.59 "a Wiise" (x.50 "the wiisest"), x.40-x.49 "Marokanner" (x.49 "the
  marokannest"), any DNF makes the group's round "West Sahara". The first sum of a line-up is the Root (hitting
  it again: roots animation, "ROOT!", confetti), the lowest the PB (confetti); a join or leave (other roster
  key) starts both over. No sign-in: a device keeps a random player id + secret token in localStorage
  (`timeroni.prestige.v1`, also name, language, last room); the server stores sha256 of the token. Tables
  `mp_rooms` (code of 4 letters without I / O, open round, story json, version), `mp_members` (since =
  round joined, active, last_seen), `mp_results` (open round only), `mp_rounds` (roster, entries), migration
  0002; empty rooms are deleted (user request): the last active player leaving deletes the room at once (cascade),
  and every create deletes rooms with no active member seen within `N_ROOM_IDLE_MS` (30 min; replaced the
  7-day TTL; same in Cube Battle). `/api/prestige` (needs only the database,
  else 503 and the lobby says so): one POST with a Zod action union (create, join, poll, submit, leave =
  also kick, story), each in a transaction with the room row locked; a round closes once every active
  member with since <= round has a result (first answer counts); players silent for 90 s are set
  inactive; every change bumps the version, a poll with the current version gets `{bUnchanged}`; rounds
  after `nSinceRound` only. Rate limit 150 / minute per device (`rate_limits` key `mp:<pid>`); since player ids are
  made up by the client, also per IP address (security review 2026-12-07, `lib/server/roomLimits.ts`): 600 requests / minute
  and 50 new rooms / hour per IP and tool (user decision; keys `ipmp:` / `newmp:` + a salted SHA-256 of the IP from
  `x-forwarded-for`, never the address itself). Creating a room deletes rate limit rows older than 2 hours (`pruneRateLimits`). The client
  polls while visible (backoff on errors): every 2 s, every second once the own result is in (the next round shows
  sooner; up to 8 players, because of the limit per IP address) and every 25 s during an own attempt; rarely in a room left alone (docs/sync.md "Requests and the free plan"). It holds updates back while an attempt runs. Timer
  (`RoomTimer`, shared with Cube Battle): the main machine via `useToolTimer` (hold, inspection, keyboard), result with OK / +2 / DNF, Redo, Send, or
  a typed time. Story mode (`lib/prestige/story.ts`): random seeded journey (start, 8-14 events, the sea),
  challenges scaled with the player count, water, compasses for big groups (absorb West Saharas), four
  levels (easy ~88 %, medium ~62 %, hard ~28 %, extreme ~6 % win rate, simulated in the unit test for 1, 6
  and 10 players). Own SVG scenes. Prototypes v4/v5 (user request): an own x.40-x.48 / x.51-x.59 shows a small
  popup on the own screen only (`MpToast`); x.50 / x.49 (own, or another player's when the round closes) a
  full-screen legend (`MpLegend`: owl / lamp, rounding flip, confetti); queue: legends, then West Sahara /
  Root / PB, then the finale (`MpFinale`, once per journey: sea or Schoppernau, fireworks, stars, numbers).
  Sounds: own Web Audio synth (`sound.ts`), switch in the room (identity `bSound`). The timer box covers the
  whole screen while inspecting / running / stopped (CSS on data-phase). Secret level (`secret`): **one try, random
  story** (user decision 2026-12-24, before that a win unlocked it for good on the device; those unlocks no longer count).
  The round that wins a hard or extreme journey gives the *room* a ticket (`bTicket` in the story json, set by the server
  in `finalize`, which computes the same `storyState` as the devices). The finale and the new-story sheet show it
  (`SecretDoor`) without saying which story it holds; opening it draws one on the server (`secret`: `walliselle` | `wallis`)
  and uses it up, win or lose. Without a ticket a `story` request for the secret level changes nothing (so two taps at the
  same time, or an old app version, do no harm). Admins (`ADMIN_WCA_IDS`, checked on the server) can always open both and
  pick; that leaves a ticket in the room. Every device shows the story's title screen at the start and a lost screen at
  the end (`SecretScreen`).
  The first secret journey (`secret.ts`, also for older rooms without `secret`) follows Stiller Has "Walliselle" (act 1) and "Vo Mello bis ge Schoppernau" (act 2): short
  allusions only, retold in own words (no lyric lines); stages in the songs' order, fixed: aarau, lucas
  (Lucas Hart, Skewb), oensinge (Karl Jenkins), gletsch (Ioannis Papadopoulos: brown beard, Greek flag,
  yoghurt), rhy, mellau; the others are drawn (at least one rest); ~17-29 % win rate.
  The second one, **"Ds Tanzu isch verbottu"** (`wallis.ts`, `artWallis.ts`; user request, approved prototype), is about the
  Valais and the legend of the couple that dances in the Aletsch ice: 13 stages in a fixed order, one for each star of
  the flag, Walliserdeutsch and English, all texts in own words (the songs behind it are only alluded to). A star is found
  when the stage's challenge is made (`StageDef.star`); arriving with water wins, the stars are the score (strip instead of
  the progress bar). A missed star shows "Ds Tanzu isch verbottu!" in the result and stamped over the story card; the "no
  dancing" sign stands in the scenes. The lost star is drawn only where it belongs to the story (user decision). The
  delegate Thomas Pierroz appears in stage 5 (user request). **"Spirit on our side!"** (always English, user decision): the
  first time the water is gone the story waits (`bAsk`) and every device shows the popup; the first answer counts (action
  `spirit`, stored as `{nRound, bUp}`): the same stage again with 1 water, or the end. Once per journey, only in this
  story; rounds solved before the answer do not count. Win rate about 14-35 % with the spirit's help. Scenes stand still
  during an attempt. Siblings in `PrestigeRoom` need prefixed React keys (round and animation numbers can be equal; that
  left the result sheet stuck on the screen until 2026-12-24). Texts Swiss German (default) / English, switched in the tool
  only; game names stay proper nouns. Non-ASCII letters in the texts are written as \u escapes (ASCII rule).
  Tests: `prestige.test.ts`, `prestigeServer.test.ts` (MariaDB), `tests/e2e/prestigeSecret.spec.ts` (fake room, no database), `tests/e2e/prestige.spec.ts` (two devices,
  needs E2E_DATABASE_URL; without it only the "not available" lobby).
  **One screen** (user request 2026-12-22, approved prototype; the same frame as Cube Battle): the story is the
  big picture on top (`StoryHero`: scene, stage, water, this round's challenge on amber; a tap opens the story
  sheet with the travel log, "New story", "End story"; without a story a banner invites to start one), then Root,
  PB and the round, compact player tiles, the timer. History, new story (level, win rate), rules, players and
  menu (language, sound, leave) are bottom sheets. When a round closes its result covers the room until "On to
  round N" (`RoundResult`; not a `<dialog>`, because legends and finale must show above it): times, rounding,
  sum, average, Root / PB, story stage. **Count it myself** ("essential, part of the beauty of the game"; switch
  under the timer, per device, identity `bCount`): roundings are "?" until the player has typed the right sum on
  the number pad (or keyboard; any number of tries) or tapped "Just show me"; until then everything that would
  give it away waits too (Root, PB, story, history, popups, legends, the rounding under the own time). With it
  off every sum shows at once. West Sahara has no sum, so nothing to count. **Root and PB start over with every
  new story** (user request), as with a new line-up: the story json keeps the first rounds of all its stories
  (`aStarts`, no migration; rooms from before only know the last start), `segment` / `roundInfo` stop there; ending
  a story keeps Root and PB. The history marks where they started over.
  **Another event** (user request 2027-01-02): the button above the scramble opens the events with a timer (`EventSheet`,
  shared with Cube Battle); anyone switches it for everyone (action `event`, columns `event` / `notice` in `mp_rooms`, `event`
  in `mp_rounds`, migration 0011; rounds without one are 3x3). The open round starts over under a new number, so a result still
  on its way for the old event does not count; the others get a short notice. Root and PB belong to one event in a row
  (`segment`), switching there and back without a round keeps them. **The story goes on**: its thresholds come from the last
  rounds of the same event, so the first round in an event without a time (since five rounds before the story) is a warm-up
  (`needsWarmUp`, `StoryState.bWarmUp`): no water lost or won, the stage waits. The first stage is one anyway. Margins in
  seconds (dune, well, Root echo, delegate, averages) grow with the usual time outside 3x3 (`stageParams`, factor time / 10 s);
  win rates for 2x2, Megaminx and 7x7 are simulated in the unit test, 3x3 is unchanged.
- **Weekly Competition** (Tools, user request, approved prototype "New ideas", built 2026-12-24; `components/tools/weekly/`,
  `lib/weekly/`, `lib/server/weekly.ts`): the same scrambles for everyone from Monday 00:00 to Sunday 24:00 UTC, all 17
  WCA events and FTO, only for people signed in with WCA. Wide accent tile above the groups of the Tools list ("4 days
  left, 1 of 18 done"; no request from the list itself, the count is kept on the device).
  - Formats: average of 5, mean of 3 (6x6, 7x7, FMC), best of 3 (4BLD, 5BLD), best of 5 (3BLD; user request 2027-01-01, as in the
    WCA regulations of January 2027; before, an average of 5), one attempt (MultiBLD, 2-60 cubes chosen
    first). Values in the WCA's units (`lib/records`); ranked by result, then best single; equal ones share a place.
  - Event page (user decision 2026-12-23: no separate solve page, no "ranking is hidden" card): own solves on top, the
    timer below, after the last solve the ranking in its place. A tap on a person shows their single solves (best and
    worst of an average of 5 in brackets). Until the last own solve the server does not send the ranking (user decision:
    averages not visible before); once the week is over everyone sees it. The first scramble needs a tap on "Show
    scramble", the next ones come by themselves. A shown scramble stays open (also on another device of the person) until
    it has a result; missing solves of a finished week are DNFs. Results of started attempts are taken until 2 h after the end.
  - Timer: `RoomTimer` with `bFinal` (no "Redo"), typed times allowed, never inspection for blind events. A result that is
    not sent survives a reload (`timeroni.weekly.v1`); a reload while the timer runs makes the solve a DNF. FMC: the hour
    runs from the scramble on, the server checks the solution and counts its moves. MultiBLD: scrambles, clock, solved cubes.
  - Scrambles are made on the server when an event is first opened (`lib/server/weeklyScrambles.ts`, table `wc_scrambles`),
    one at a time handed out, so nobody can choose or see them early. cubing.js runs in Node there (`next.config.ts`:
    `serverExternalPackages` and `outputFileTracingIncludes`; its search worker cannot be bundled). First 4x4 about 3 s.
  - Unrealistic times (user request): a time longer than the time since the scramble was shown, or a single faster than
    the world record, is refused and can be corrected. A result more than a third faster than both the official WCA result
    and the usual one in Timeroni (median of the newest 100 synced solves), better than the record average, or under twice
    the record average without either of them, waits for an admin (`/admin`, "Weekly Competition"); the person is told.
    Admins can also remove a result in the ranking and put it back. The WCA not reachable: these checks are skipped.
  - Request `medals` (2026-12-27): the finished weeks of the person with places, for the medals (docs/ui.md). Top 3 places and
    wins count only in events with a result of at least 4 people (`N_MEDAL_PEOPLE`).
  - **Solves into a session** (user request 2026-12-29, as in Cube Battle): "Add to my session" below the event's card, with
    the session beside it (standard sessions of the event, or "New: Weekly <event>"). Off by default, per device, session
    per event, a choice of its own (`timeroni.weekly.save.v1`; shared code: `lib/data/saveTimes.ts`,
    `components/tools/SaveToSession.tsx`). Every result the server took is saved with its scramble, also the DNF of a solve
    left running; FMC with moves and solution, MultiBLD with cubes. Earlier solves of the week are not added afterwards.
  - **In the normal timer** (user request 2027-01-01, as the races between friends): "Solve in my timer" on the event page, with the
    session (fitting ones or a temporary "Weekly <event>", rules of `raceSession.ts`); "Show scramble here" keeps the timer of the page,
    "Continue in my timer" changes over in the middle. Not for FMC and MultiBLD (no stopwatch).
    - `components/friends/WeeklyHost.tsx` lives in `FriendsHost` (both need the sign-in, and share the line on top and the phases) and uses the
      bridge of the races (`lib/play/timerRace.ts`, `useRaceSession`). The event page starts it with `setFriendsView({ weekly })`.
      `useWeeklyEvent` (state, open attempt, requests) is shared with the event page. One at a time: race or Weekly Competition.
    - The own solves stand in the place of the friends' line. After the stop the time waits for "Send", with +2 / DNF below it: a sent
      result is final, so there is no time limit as in a race. A deleted solve is a DNF. Then the next scramble comes by itself.
    - The first scramble is fetched only when the session is open, because a seen scramble counts. Blind events: never an inspection.
    - Refused times (`record`, `impossible`): DNF, or in typing mode "Type the time again" (the solve goes to the trash).
    - An unsent time stays on the device with its solve (`saved` in `timeroni.weekly.v1`), so the event page does not add it to a
      session twice. After a reload the event goes on from Tools, not by itself; the timer running then is a DNF, as on the page.
    - After the last solve: place, ranking, and for a temporary session "Move to", "Keep as session" or "Trash".
- **Alg Trainer with a smart cube** (user request 2026-12-15, basics of algfolded): 3x3 sets PLL, OLL, COLL,
  ZBLL, CMLL, when a smart cube is connected (docs/timer.md "Smart cube"). The case scramble is followed on the
  cube in the trainer's frame (yellow on top, green in front: the cube's U / D and R / L swap names; the store
  replays the turns since the cube was last solved when the frame changes, so switching between timer and
  trainer keeps the model), the first turn after it starts the timer, the case's goal stops it
  (`lib/smartcube/goals.ts`, every goal up to a final U turn; 3BLD: solved, white on top: PLL / ZBLL all solved, OLL F2L + top oriented,
  COLL F2L + corners + EO, CMLL corners + both Roux blocks). The reveal also shows the turns made ("Your turns
  (n)", quarter turns as reported). A tap still stops; the cube has to be solved before the next scramble.
  Not built (algfolded): alg recognition, letter pair mode, pause, gestures.
- **Linear FMC** (Tools, user request 2026-12-15; `components/tools/LinearFmcTool.tsx`, `lib/smartcube/linearFmc.ts`):
  needs a smart cube (Connect right in the tool or in Settings > Bluetooth). An FMC scramble (333fm, white top,
  green front) is followed on the cube; when it is scrambled the user may look as long as they like, the first turn
  starts counting and a clock. Every turn the cube reports counts in HTM: two same-direction quarter turns of one
  face in a row are one half turn, anything else counts on its own (a turn taken back counts twice). Solved =
  result (moves, time, solution); "Give up" = DNF. Results on the device only (localStorage
  `timeroni.linearFmc.v1`, Zod per entry, 100 kept): best, mean of the last 12 solved, last 12 listed.
- **Back closes a tool** (bug hunt 2026-12-17): the open tool is the URL hash (`/tools#calculator`,
  `components/useHashView.ts`, same pattern as the settings groups), so the Android back gesture / browser Back
  returns to the Tools list instead of leaving it. Deep links (`?tool=battle&room=ABCD`) replace the URL with
  `/tools#battle` without a new entry. A tool's header pill truncates the tool's name, never its controls (the
  Scramble Generator's puzzle picker read "3:" on a 320 px phone).

## Timers in the tools (2026-12-23)

- `useToolTimer` keeps the screen on (`components/useWakeLock.ts`, also used by the timer tab in every mode, Scramble
  Only and Linear FMC) and sets `--time-chars`, so times over a minute shrink to `--time-room` (`globals.css`).
- Versus: the scramble shrinks until all of it fits the half (`FittedScramble`), 7x7 and Megaminx included.
