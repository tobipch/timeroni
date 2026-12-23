# FMC, MultiBLD and comp sim

Untimed events (FMC, MultiBLD) and comp sim rounds. Moved from CLAUDE.md; its rules and conventions apply
here too.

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
  entry itself (no queue), stored joined with line breaks. Stats card BEST / LAST / MEAN PTS (DNF = 0) /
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
- **Comp sim on the timer** (Tobi 2026-12-18): the attempt of the round is shown prominently below the time
  (`RoundProgress`): "Solve 3 of 5" and one slot per attempt (done: its time, next: accent frame, later: empty);
  after the last attempt "Round n Ao5 x" with the trimmed times in parentheses, until the next solve. The header
  pill keeps only the name and the target ("SOLVE n" left it), and the header has no solve count in comp sim,
  so the session name has the room. The bars of the last attempts are left out in comp sim (the slots show them).
- MultiBLD keeps the open attempt's cube count and scrambles on the device (`lib/scramble/multiStash.ts`), like its
  clock, until the result is saved or the cube count changes (2026-12-23).
- Solves cannot be moved into a comp sim session (Move To does not offer it, csTimer imports avoid it): they belong to
  no round. Solves that were moved there earlier are listed under "Without a round" and count in no round.
