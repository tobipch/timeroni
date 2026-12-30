# Events and scrambles

The WCA events and every scramble type (subsets, BLD helper, other puzzles). Moved from CLAUDE.md; its rules
and conventions apply here too.

- **Events**: the 17 WCA events of `lib/scramble/events.ts`, FTO included, and Relay (below) (user request; cubing.js random
  state, csTimer id `ftoso`, comp sim Ao5).
- **5x5x5 to 7x7x7 WCA scrambles** (`randomMoveScramble`, `lib/scramble/bigCubeMethods.ts`): own random-move
  generator (60 / 80 / 100 turns, outer and wide up to 3Rw) instead of cubing.js's, which repeated a layer
  block within a run of turns on one axis ("3Lw' R 3Rw'", "Dw Uw Dw": turns on one axis commute, so that is
  a wasted turn; user report 2026-12-12). Each block (face + depth) turns at most once per run; on 6x6 3Uw
  and 3Dw never share a run (together a rotation). 5BLD: the 5x5 scramble plus one of the 24 orientations
  as 3Rw / 3Fw and 3Uw, as cubing.js ends it. The method types below merge every run the same way.
- **Clock WCA scrambles** (`randomClockScramble`, `lib/scramble/clock.ts`, user report 2026-12-15 with a
  CubeTime screenshot): own generator in the WCA order `UR DR DL UL U R D L ALL y2 U R D L ALL` (cubing.js
  listed the pairs first) with every amount uniform over the 12 hours (0+ to 6+, 1- to 5-; a random state, as
  TNoodle does), then the pins left up (`UR DR DL UL`, each with probability 1/2), as CubeTime shows them.
- **Relay** (user request 2026-12-20: "Mini Guildford, Minx relay (Pyra, Skewb, Mega), 2-4 2-5 2-6 2-7,
  3 3x3s etc"): an own event `relay` ("Relay", no cubing.js puzzle, own stacked-cubes icon; csTimer export
  `r234`, import r234 / r2345 / r23456 / r234567) whose scramble types (`lib/scramble/relay.ts`) list the
  puzzles: Cubes 2-4 / 2-5 / 2-6 / 2-7, Mini Guildford (2x2-5x5, OH, Clock, Megaminx, Pyraminx, Skewb,
  Square-1), Guildford (2x2-7x7 and the same), Minx relay (Pyraminx, Skewb, Megaminx), Same puzzle 3 / 5 /
  10 3x3s, 3 2x2s, 3 OH. No WCA scramble: without a choice (also Versus) a relay is 2-4 (default chosen,
  the lightest), the sheet has no "Random state (WCA)" row, and comp sim offers no relay. Each part is its
  event's WCA scramble (`generateScramble` per part), joined as one text with a labelled line per part
  ("2x2: ...", a puzzle that repeats numbered "3x3 #1"); a Megaminx part keeps its 7 lines. `parseRelay`
  reads it back (first line must carry a known label, at least two parts), so copy, export and Redo use the
  plain text. On the timer only a button as for MultiBLD ("10 scrambles - tap to show" and the puzzles in
  order; user request 2026-12-20, the full text "was just full and not really useful"), the tap opens the
  Scramble sheet with one card per puzzle (`RelayScrambles`): number and label, the scramble set as that
  puzzle's own (Megaminx lines whole and fitted, Square-1 moves never split; text 0.8 x the scramble size,
  - / + still apply) and its image. Elsewhere (Time Detail, tools) `ScrambleText` shows the label above each
  part's scramble, set the same way. The timer image is a grid of every part's image (`ScramblePreview`),
  the Share Solve card leaves the drawing out. Timed as one attempt (multiphase
  sessions can split it per puzzle).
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
  solved state becomes "U U'" as in csTimer. 2x2x2 scrambles (WCA and every type) turn only R, U and F (user request
  2026-12-12; cubing.js's 2x2 solver used all six faces): own optimal IDA* (`lib/scramble/solve2x2.ts`, move
  tables from cubing.js's kpuzzle, distance tables of permutation and orientation, ~1 ms), DBL corner fixed;
  a state with DBL elsewhere becomes the same case recoloured about U / D (y' S y, keeps CLL / EG / LS cases
  as they are) or else the same cube held another way. WCA 2x2 and "Optimal": random state with DBL home,
  exactly 11 moves (`longScramble2x2`: depth-first search for a sequence of that length, no face twice in a
  row; TNoodle's WCA 2x2 scrambles are 11 moves; user report 2026-12-20: optimal ones of 4-8 moves felt too
  short); the case types keep their shortest scramble. Types (`random2x2State`): Optimal, EG (all), CLL, EG1 (bottom adjacent swap),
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
  browser (20 MB tables, seconds of init). Dropped by the user: 4x4 edges / centers only (no JS solver for
  big-cube states).
- **5x5 / 6x6 / 7x7 method types** (user request 2026-12-11, `lib/scramble/bigCubeMethods.ts`; group chips =
  method tabs): Yau "Yau L8E" (all centers and the white cross solved; cross on U in scramble orientation),
  "Yau cross edges" (white and yellow centers solved), Redux "Redux edges" (all centers solved), Hoya "Hoya
  cross edges" (white, orange, red, blue solved = the two opposite side centers, white and one more next to
  white; yellow and green mixed, so after z2 the last two centers are U and F; colour choice is ours, the
  request named no colours). No solver exists for whole big-cube states in the browser, so these are
  scrambles made only of moves that keep those pieces, in WCA notation (R, Uw, 3Dw; no single inner layers,
  user decision): Yau cross: random outer turns plus wide U / D turns (60 / 80 / 100 moves). Redux / L8E: a
  guided walk plus a solver. Walk moves: wide and outer U / D turns, side half turns, quarter turns of a side
  face whose center is one colour, triggers P X P' (P a side quarter turn, X a U / D turn). These keep every
  side center made of whole one-colour rows, so the centers are a small puzzle (labels of the rows of the
  4 side faces) that IDA* solves exactly at the end (BFS pruning tables per pair of rows a half turn swaps,
  ~1-20 ms). Each walk step is the best of 10 random candidates, scored on a model of all edge pieces: fewest
  neighbouring wings that still look alike, plus 0.3 per turn; wings in vertical slots count half (the
  centers' solution moves them again). 25 / 32 / 39 steps. L8E: no wide turn while a white cross edge sits in
  a vertical slot and no step ends with one there, so the cross stays whole and a BFS table of all cross
  states (24^4) solves it with outer turns at the end. Hoya: Rw F Rw' / Rw' D Rw and the Lw mirrors (strips
  move only between F and D), 60 / 80 / 100 moves. History: v1 turned one wide block out and back around
  each trigger ("way too blocky, reverse edge building"), v2 turned single inner layers (2U / 3D) open and
  closed them later ("should be Dw, not slices; a completely different, more efficient algorithm", both
  2026-12-11). Share of neighbouring wings that still look paired (random state 0.04-0.07): v1 0.20-0.27 (L8E)
  / 0.37-0.47 (Redux), v2 0.08-0.13 in 70-130 moves, a blind walk of the same moves 0.25-0.32, v3 (guided)
  0.02-0.05 in about 40 / 55 / 62 moves (L8E) and 43 / 55 / 64 (Redux), shorter than WCA scrambles. Hoya
  kept as it was (approved). Randomness review (user question 2026-12-17, "how random is Redux really"),
  measured with cubing.js piece orbits against a 600-1000-turn random reference: the walk left each wing orbit
  even 88-99 % of the time (a random state: 50 %, i.e. 5x5-7x7 last-two-edges parity almost never came up),
  and single wing / middle edge positions were biased (total variation about 0.12-0.17 against a noise floor
  of 0.03-0.07); corners were fine. Since then (Redux and L8E): the center IDA* has pruning tables per row
  pair and its wing orbit's parity and solves for a random parity per orbit (node budget 20k; past it, the
  shortest solution plus a center-keeping flip: Uw F2 x4 Uw, 3Uw F2 x4 3Uw, or a 12-turn one for the inner
  wings alone, seen from a random one of 8 sides), then 8 random outer turns (never move a center piece off
  its face; L8E solves its cross after them). First try appended a random-state 3x3x3 part (cubing.js),
  64 / 78 / 86 turns: "very very long" (user, 2026-12-17). Measured instead: 6-10 outer turns after the walk
  already match a 300-turn reference on single places and pairs of pieces, and the walk needs only 22 steps
  (best of 30 candidates) on every size to split pairs as well as a WCA scramble (0.05). Now about 49 / 52 /
  53 turns (WCA: 60 / 80 / 100), parity 50 / 50 per orbit, generation up to ~50 ms. User report 2026-12-21 ("5x5 Redux edges
  too easy: often two matching wings without their midge"): the walk scored only neighbouring pieces, so the
  two wings of one edge around a wrong midge stayed together (5x5: 2.6 such edges per scramble against 0.5 in
  a random state, a whole edge done in 24 % of scrambles against 2 %; any two pieces on one edge alike
  0.10-0.14 against 0.04 on all sizes). Now the walk scores every pair of pieces on one edge (neighbours count
  double), best of 20 candidates, 22 / 26 / 30 steps: 5x5 wing pairs 0.47, whole edges 0.07 (6 %), all
  pairs 0.02-0.05, about 49 / 60 / 72 turns. `bigCubeMethods.test.ts`: kept pieces on the NxN sticker model and on cubing.js's
  big cubes (24-piece center orbits; its fixed centers are ordered differently), free stickers on their own
  face about as often as in a random state (~1/6), block share (L8E / Redux below 0.08, Yau cross 0.16, Hoya
  0.3), any two pieces on one edge alike (L8E / Redux below 0.07), length (L8E / Redux at most 54 / 65 / 76) and wing parity (each orbit odd 35-65 %).

## X moves to a step (step trainer)

User request 2026-12-20: "a scramble that is X moves away from a step". One scramble type per puzzle, group
"Step trainer": 3x3 (also OH / 3BLD / FMC sessions) "X moves to cross" (`steps333`), 2x2 "X moves to layer"
(`steps222`), 4x4 "X moves to F2C" (`steps444`), Pyraminx "X moves to V" (`stepspyr`), Skewb "X moves to
layer" (`stepsskb`). The choices are a global synced setting per puzzle, `stepScrambleSpec`
(`lib/scramble/stepSpec.ts`): step(s), colours, one or more move counts (each scramble draws one of them).
`StepSpecSheet` opens right after choosing the type and from "Configure steps and moves..." under the group.
The queue key carries the puzzle's choices as JSON (`<event>:<type>:<json>`), so a change refills the queue.
Counts are optimal: face turns (HTM) for 3x3 / 2x2, outer and wide turns for 4x4, turns without tips for
Pyraminx, turns for Skewb. Several steps or colours: the shortest of them is the count (a CLL + EG1 scramble
with 4 has no CLL or EG1 layer in 3).

- **3x3 cross** (`lib/scramble/stepCubes.ts`): distance table of the yellow cross (`crossDistances` in
  `lib/solver/firstSteps.ts`), a random table entry at that distance, every other piece random (parity
  matched), turned so the chosen colour is at the bottom; each other allowed colour is checked by mapping the
  state through a whole-cube rotation (`rotationMap`, tested against move renaming). Colours: white, white or
  yellow, any. Top counts: 8 white (102 of 190 080 cross states), 7 otherwise (best of two / six colours at 8
  almost never happens). Solved by cubing.js into a random-state scramble.
- **2x2 layer**: kinds CLL (solved layer), EG1 (two adjacent bottom corners swapped), EG2 (diagonal swap),
  TCLL (one corner twisted), several at once; goal sets are closed under D turns and whole-cube rotations.
  Top counts per set of kinds (`M_LAYER_MAX`): the table maximum for one colour / white or yellow (CLL / EG1 /
  EG2 7, TCLL 6, ...), and for any colour what the sampling finds every time in 40 of 40 tries (CLL / EG2 6,
  most others 5 or 4). Scramble: `scramble2x2` (R U F, optimal).
- **Pyraminx V** (`lib/scramble/stepPyraminx.ts`): a face's three centers aligned and two of its three edges
  solved (the fourth center is a top turn, tips ignored). Exact table per face (27 x 1728 states), top count 7.
  Colour: the bottom face (yellow in the WCA scheme; centers never leave their places) or any face.
  Solved by cubing.js.
- **Skewb layer** (`lib/scramble/stepSearch.ts`, solver worker): "Layer" (a face and its four side pairs) or
  "EG2 layer" (the face alone, as the Alg Trainer's Skewb EG2: both layers from a solved face). From a random
  state with the step solved, X random turns that each make the step exactly one turn longer (exact
  iterative-deepening search); cubing.js then turns the moves into a random-state scramble. Top counts: 7, or 6
  for a face or any colour (longer ones take seconds or do not exist).
- **4x4 first two centers** (solver worker): white and yellow, or any opposite pair. Own center model
  (36 outer and wide turns), IDA* with per-face subset tables. There is no random-state 4x4 solver, so the
  scramble is 40 random turns that keep one allowed pair (outer turns and wide turns about its axis) and then
  the X setup turns; the last X turns of the scramble set up the centers. Top counts: 7, any pair 6 (7 takes
  about 6 s).
- Generation gives up after a bounded number of tries and throws; the queue retries (only seen for counts the
  sheet does not offer). Tests: `tests/unit/stepScrambles.test.ts` (every offered top count, exact counts,
  plain-search cross-check for Pyraminx), E2E in `sessions.spec.ts`.

## Old scrambles (2026-12-24)

User request: "very rarely" an old scramble comes back, then a pop-up says whether you improved; "only for events
where scrambles actually matter". `lib/scramble/oldScrambles.ts` (pure): after a solve, 1 in 200, the next scramble
is one from the same session that is at least 60 days old, solved once (each comes back once), no DNF, a full
WCA scramble. Events: 2x2, 3x3, OH, 3BLD, Pyraminx, Skewb, Square-1, FTO. Not in comp sim. The scramble bar says
nothing beforehand. Afterwards: faster -> card "Congrats, you improved!" (both times, date, difference; tap or
the next solve closes it), else one quiet line under the time. No setting. The solve counts normally.

## Prepared scramble (start-up speed)

- The timer's prefetched next scrambles (a stock of `N_STOCK` = 3, searched one at a time with 3 s pauses and only on the timer, 2026-12-23) are also kept in localStorage per queue key (`lib/scramble/scrambleStash.ts`,
  `timeroni.nextScrambles.v1`, the 20 keys used last). The next app start, tab return or session switch shows it at
  once; cubing.js loads and searches the one after it in the background (before: 1.6 s for 3x3, 4.4 s for 4x4 at
  4x CPU). Taking a scramble removes it, also for other tabs, so none is shown twice.
  Reserve (2026-12-30): with the stock full, one scramble each for up to 6 other sessions with a slow event (`lib/scramble/reserve.ts`:
  4x4, 4BLD, Square-1, FTO, FMC, relay; pinned first) is searched the same way, a failing key once. Switching to such a session
  showed "Generating scramble..." for up to 2.2 s (4x4) before. Scramble Only, Versus, Linear FMC and Cube Battle take from the same
  store (`toolStash`), but leave the timer's shown scramble alone and do not fill the stock.
  With one scramble in stock, a second one right after opening the app (skip, short solve, reload) still waited for
  the search to start up: 3x3 1.4 s, 4x4 3.2 s at 4x CPU; with three it is there at once.
- The scramble on the screen stays until it is solved or skipped (bug hunt 2026-12-23: a tab switch, a reload or a
  phone closing the app swapped it in the middle of scrambling; FMC lost its scramble while the clock ran on):
  `timeroni.shownScrambles.v1`, per queue key, dropped by `advance()`. Two windows on the same event may show the same
  scramble. A lock lasts while the timer tab is left and opened again, not over a reload.
