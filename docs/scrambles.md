# Events and scrambles

The WCA events and every scramble type (subsets, BLD helper, other puzzles). Moved from CLAUDE.md; its rules
and conventions apply here too.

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
  browser (20 MB tables, seconds of init). Dropped by the user: 4x4 edges / centers only (no JS solver for
  big-cube states).
- **5x5 / 6x6 / 7x7 method types** (user request 2026-12-11, `lib/scramble/bigCubeMethods.ts`; group chips =
  method tabs): Yau "Yau L8E" (all centers and the white cross solved; cross on U in scramble orientation),
  "Yau cross edges" (white and yellow centers solved), Redux "Redux edges" (all centers solved), Hoya "Hoya
  cross edges" (white, orange, red, blue solved = the two opposite side centers, white and one more next to
  white; yellow and green mixed, so after z2 the last two centers are U and F; colour choice is ours, the
  request named no colours). No solver exists for big-cube states in the browser, so these are random-move
  scrambles made only of moves that keep those pieces (R, Rw, 3Rw; 2U / 3D = one inner layer, as SiGN and
  cubing.js read it): outer turns; Yau cross: plus single inner U / D layers (70 / 90 / 110 moves); Redux /
  L8E: a "slice walk" per axis: inner layers of the axis turned independently and left open while triggers
  P X P' run (X on the axis, P a quarter turn of a side face: P' restores its face's centers, X touches no side
  center), open layers turned back at random later points and the rest at the end; L8E: X = D only, which
  never moves a U-layer edge for good (cross stays); Redux: one walk per axis in random order (one axis only
  mixes its ring's four edges), outer turns between. Hoya: Rw F Rw' / Rw' D Rw and the Lw mirrors (strips move
  only between F and D), 60 / 80 / 100 moves. The first version turned one wide layer block out and
  back around each trigger: the user found L8E "way too blocky, reverse edge building" (same day); measured
  share of neighbouring wings that still look paired: old 0.20-0.27 (L8E) / 0.37-0.47 (Redux), now about
  0.08-0.10 (L8E, ~70 / 95 / 120 moves) and 0.08-0.13 (Redux, ~80 / 105 / 130 moves), a random state 0.04-0.07.
  Hoya kept as it was (approved). `bigCubeMethods.test.ts`: kept pieces on the NxN sticker model and on
  cubing.js's big cubes (24-piece center orbits; its fixed centers are ordered differently), free stickers on
  their own face about as often as in a random state (~1/6), the block share below 0.16 (Hoya 0.3).
