/** Tutorials in Settings (user request 2026-12-21): story cards per tutorial and the gestures overview. */

import type { ToolKey } from "./toolIds";

export type TutorialId = "basics" | "advanced" | `tool-${ToolKey}`;

/** Practice fields ("Try it") for the cards that teach a gesture. */
export type TryId = "start" | "swipe" | "penalty" | "quickSwitch" | "multiphase";

export type SceneId =
  | "start"
  | "inspection"
  | "swipe"
  | "penalty"
  | "scramble"
  | "sessions"
  | "times"
  | "keep"
  | "typing"
  | "multiphase"
  | "compsim"
  | "resume"
  | "symbols"
  | "stats"
  | "zen"
  | "bluetooth"
  | "data"
  | "merge"
  | ToolSceneId;

/** Scenes of the tool tutorials (components/tutorials/toolScenes.tsx). */
export type ToolSceneId =
  | "algsPick"
  | "algsTrain"
  | "algsOnce"
  | "algsOwn"
  | "solverSteps"
  | "solverColours"
  | "goalsSet"
  | "goalsReach"
  | "fmcConnect"
  | "fmcSolve"
  | "battleRoom"
  | "battleRound"
  | "battleTogether"
  | "versusSetup"
  | "versusRace"
  | "prestigeRoom"
  | "prestigeRounding"
  | "prestigeStory"
  | "timerOnly"
  | "scrambleOnly"
  | "generator"
  | "calculator";

interface TutorialCard {
  scene: SceneId;
  sTitle: string;
  sText: string;
  tryIt?: TryId;
  /** Shown only with inspection on, or only while not signed in to WCA Sync (user request 2026-12-21). */
  only?: "inspection" | "signedOut";
  /** Where to find it in the app, as "Settings > General > Timer Mode" (user request 2026-12-21). */
  sWhere?: string;
}

export interface Tutorial {
  id: TutorialId;
  sTitle: string;
  sMinutes: string;
  aCards: readonly TutorialCard[];
}

export const A_TUTORIALS: readonly Tutorial[] = [
  {
    id: "basics",
    sTitle: "Basics",
    sMinutes: "about 1 min",
    aCards: [
      { scene: "start", sTitle: "Start and stop", sText: "Hold your finger on the screen until the time turns green. Let go to start, tap anywhere to stop.", tryIt: "start" },
      { scene: "inspection", sTitle: "Inspection", sText: "With inspection on, the first tap starts 15 seconds to look at the cube. Then hold and go as usual.", only: "inspection" },
      { scene: "swipe", sTitle: "Swipe on the timer", sText: "Swipe left to delete the last solve, swipe right for a new scramble.", tryIt: "swipe" },
      { scene: "penalty", sTitle: "Penalties", sText: "Swipe down for +2, DNF or OK. A quick tap with two fingers sets DNF.", tryIt: "penalty" },
      { scene: "scramble", sTitle: "The scramble", sText: "Tap it to see it big. Hold it to copy or lock it. Swipe sideways to see earlier scrambles." },
      { scene: "sessions", sTitle: "Sessions", sText: "One session per event or goal. Hold the Sessions tab to switch without leaving the timer: slide onto a session and let go, or tap it.", tryIt: "quickSwitch" },
      { scene: "times", sTitle: "Your times", sText: "Tap a time for details, comments and Redo scramble. Hold it to copy, move or delete." },
      { scene: "keep", sTitle: "Keep your solves", sText: "Your solves live on this device. Sign in with WCA Sync, or export now and then, so a new phone keeps every solve.", only: "signedOut" },
    ],
  },
  {
    id: "advanced",
    sTitle: "Advanced",
    sMinutes: "about 2 min",
    aCards: [
      { scene: "typing", sTitle: "Typing mode", sText: "Using a Stackmat or another timer? Type each time in instead of timing on the phone.", sWhere: "Settings > General > Timer Mode > Typing" },
      { scene: "multiphase", sTitle: "Multiphase", sText: "Split a solve into phases, for example cross, F2L, LL. While the timer runs, each tap ends a phase.", tryIt: "multiphase", sWhere: "Sessions > New Session > Multiphase" },
      { scene: "compsim", sTitle: "Comp sim", sText: "Rounds of five with a target. Shows your best and worst possible average and what you need to reach the target.", sWhere: "Sessions > New Session > Compsim" },
      { scene: "resume", sTitle: "Resume a solve", sText: "Had to stop mid-solve? Swipe down and tap play to continue from the stopped time.", sWhere: "Timer, right after the stop" },
      { scene: "symbols", sTitle: "Symbols on the timer", sText: "A new PB is written above the time, PB 3! is your third best single. The flame counts solves faster than your mean, the bars show the last 12.", sWhere: "On the timer" },
      { scene: "stats", sTitle: "Stats", sText: "Tap any average to see its solves. Daily stats show your days and streaks. Hold the stats card on the timer to pick your own averages: the first three are shown there, or four without the scramble image.", sWhere: "Stats > Averages" },
      { scene: "zen", sTitle: "Zen mode and look", sText: "Zen mode hides everything but the time: turn on its button, then tap the moon on the timer. Theme, gradient, fonts and a background image are in Appearance.", sWhere: "Settings > General > Show zen mode button" },
      { scene: "bluetooth", sTitle: "Bluetooth", sText: "Connect a GAN timer or a smart cube. Works where the browser supports Bluetooth.", sWhere: "Settings > Bluetooth" },
      { scene: "data", sTitle: "Import, export, shortcuts", sText: "Bring your csTimer times, export to a spreadsheet. On Android, hold the app icon to start a session right away.", sWhere: "Sessions > Import & Export" },
      { scene: "merge", sTitle: "Merge sessions", sText: "Imported from several timers and now there are five 3x3 sessions? Make them one. Works for sessions with the same event and scramble type.", sWhere: "Sessions > Merge Sessions, below the list" },
    ],
  },
];

const S_TOOLS = "Sessions > Tools > ";

/** One tutorial per tool (user request 2026-12-21), in the order of the Tools list. */
export const A_TOOL_TUTORIALS: readonly (Tutorial & { tool: ToolKey })[] = [
  {
    id: "tool-algs",
    tool: "algs",
    sTitle: "Alg Trainer",
    sMinutes: "about 1 min",
    aCards: [
      { scene: "algsPick", sTitle: "Pick your cases", sText: "Example: 3x3 > PLL, tap None, then the 7 perms you want to drill (T, Y, Ua, Ub, Aa, Ab, Jb). Start shows how many.", sWhere: `${S_TOOLS}Alg Trainer` },
      { scene: "algsTrain", sTitle: "Train", sText: "Apply the scramble (yellow top, green front), then hold, let go and solve the case. After the stop: T perm, its algorithm and your 1.885. Swipe left deletes a time." },
      { scene: "algsOnce", sTitle: "Each case once", sText: "Every chosen case comes once per round: here 3 / 7. Messed one up? Redo later puts it at the end. After the last case you see your slowest.", sWhere: "Alg Trainer > Each case once" },
      { scene: "algsOwn", sTitle: "Your own algorithms", sText: "In Algs, tap a case: pick another algorithm or type your own. It is checked (Solves this case) before Save, and synced.", sWhere: "Alg Trainer > set > Algs" },
    ],
  },
  {
    id: "tool-solver",
    tool: "solver",
    sTitle: "Solver",
    sMinutes: "under 1 min",
    aCards: [
      { scene: "solverSteps", sTitle: "Best first steps", sText: "Paste a scramble or take the one from the timer. For Cross it shows the shortest solution for every colour, here 6 moves on white.", sWhere: `${S_TOOLS}Solver` },
      { scene: "solverColours", sTitle: "Your step, your colours", sText: "Switch to XCross, XXCross, EOCross, first block and more, and to the colours you use, for example White / yellow. BEST marks the shortest." },
    ],
  },
  {
    id: "tool-goals",
    tool: "goals",
    sTitle: "Goals",
    sMinutes: "under 1 min",
    aCards: [
      { scene: "goalsSet", sTitle: "Set a daily goal", sText: "Example: Average, Ao12 sub 15.00 on 3x3, counted from Session 1. Other types: a number of solves, a single, a mean or minutes of solving.", sWhere: `${S_TOOLS}Goals > + Goal` },
      { scene: "goalsReach", sTitle: "Reach it", sText: "The timer tells you the moment you make it, here \"Goal reached: 1 solve\". Goals start again every day. For a time goal, History shows how many solves it took." },
    ],
  },
  {
    id: "tool-linearfmc",
    tool: "linearfmc",
    sTitle: "Linear FMC",
    sMinutes: "under 1 min",
    aCards: [
      { scene: "fmcConnect", sTitle: "Connect a smart cube", sText: "Turn the cube on and tap Connect under Smart cube. GAN and MoYu cubes work, where the browser supports Bluetooth.", sWhere: "Settings > Bluetooth" },
      { scene: "fmcSolve", sTitle: "Every turn counts", sText: "Scramble the cube as shown, look as long as you like, then solve without undo. Here 9 moves so far; best and mean of your last 12 below.", sWhere: `${S_TOOLS}Linear FMC` },
    ],
  },
  {
    id: "tool-battle",
    tool: "battle",
    sTitle: "Cube Battle",
    sMinutes: "about 1 min",
    aCards: [
      { scene: "battleRoom", sTitle: "Open a room", sText: "Enter your name and create a room, here KXPT. Friends type the code or scan the QR code under Invite.", sWhere: `${S_TOOLS}Cube Battle` },
      { scene: "battleRound", sTitle: "Same scramble, fastest wins", sText: "Everyone solves on their own phone. Tobi won round 3 with 9.814, Anna was +0.609 behind. Tap Standings for the last round, the wins and the averages." },
      { scene: "battleTogether", sTitle: "Together", sText: "Tap Together and everyone's times add up to one sum: beat your best sum as a team. Turn on Add to my session to keep your own times too.", sWhere: "Cube Battle > room > Together" },
    ],
  },
  {
    id: "tool-versus",
    tool: "versus",
    sTitle: "Versus",
    sMinutes: "under 1 min",
    aCards: [
      { scene: "versusSetup", sTitle: "2 to 4 players, one phone", sText: "Example: Anna against Luca. Choose how many play; the form says where everybody sits. With 3 or 4, use one finger each.", sWhere: `${S_TOOLS}Versus > New Versus Session` },
      { scene: "versusRace", sTitle: "Race", sText: "Each part is a timer with the same scramble. Luca stopped at 1.605, faster than Anna, so Luca gets the point. A tie gives each of them one." },
    ],
  },
  {
    id: "tool-prestige",
    tool: "prestige",
    sTitle: "Manchester Prestige",
    sMinutes: "about 1 min",
    aCards: [
      { scene: "prestigeRoom", sTitle: "A game for the group", sText: "Everyone solves the same event at the same time on their own phone. Pick the event, create a room and share the code, here MPRS. Swiss German or English.", sWhere: `${S_TOOLS}Manchester Prestige` },
      { scene: "prestigeRounding", sTitle: "Whole seconds", sText: "Times are rounded to whole seconds and the sum counts. 10.51 is a Wiise, 12.47 a Marokanner. Turn on Count it myself and you add up the sum before it shows." },
      { scene: "prestigeStory", sTitle: "Story mode", sText: "Tap Start and pick a level: every round is a stage on the way to the sea, like Quicksand: no DNF now. A new story starts Root and PB over." },
    ],
  },
  {
    id: "tool-timer",
    tool: "timer",
    sTitle: "Timer Only",
    sMinutes: "a few seconds",
    aCards: [{ scene: "timerOnly", sTitle: "Just a timer", sText: "No scramble, nothing saved: hold, let go, tap. Good for a friend's cube or a quick try with someone else's puzzle.", sWhere: `${S_TOOLS}Timer Only` }],
  },
  {
    id: "tool-scramble",
    tool: "scramble",
    sTitle: "Scramble Only",
    sMinutes: "a few seconds",
    aCards: [{ scene: "scrambleOnly", sTitle: "One scramble at a time", sText: "Big scrambles, no timer. Tap anywhere for the next one, pick the puzzle at the top. Handy for scrambling for others.", sWhere: `${S_TOOLS}Scramble Only` }],
  },
  {
    id: "tool-generator",
    tool: "generator",
    sTitle: "Scramble Generator",
    sMinutes: "a few seconds",
    aCards: [{ scene: "generator", sTitle: "Many scrambles at once", sText: "Example: 12 scrambles for 3x3 (up to 5000). Share sends the whole numbered list to another app.", sWhere: `${S_TOOLS}Scramble Generator` }],
  },
  {
    id: "tool-calculator",
    tool: "calculator",
    sTitle: "Calculator",
    sMinutes: "a few seconds",
    aCards: [{ scene: "calculator", sTitle: "Average from your times", sText: "Type five times for an Ao5: the best and worst are left out, as at a competition. 11.48, 12.03, 10.87, 11.95 and 13.20 give 11.820.", sWhere: `${S_TOOLS}Calculator` }],
  },
];

export function getTutorial(id: TutorialId): Tutorial {
  const tutorial = A_TUTORIALS.find((t) => t.id === id) ?? A_TOOL_TUTORIALS.find((t) => t.id === id);
  if (!tutorial) throw new Error(`Unknown tutorial ${id}`);
  return tutorial;
}

export type GestureGlyph = "tap" | "hold" | "holdGo" | "left" | "right" | "down" | "up" | "sideways" | "twoFingers" | "drag";

export interface GestureRow {
  glyph: GestureGlyph;
  sGesture: string;
  sAction: string;
}

/** The gestures overview (gestures only, no keyboard shortcuts: user decision). */
export const A_GESTURE_GROUPS: readonly { sTitle: string; aRows: readonly GestureRow[] }[] = [
  {
    sTitle: "Timer",
    aRows: [
      { glyph: "holdGo", sGesture: "Hold, let go", sAction: "Start" },
      { glyph: "tap", sGesture: "Tap", sAction: "Stop" },
      { glyph: "left", sGesture: "Swipe left", sAction: "Delete last solve" },
      { glyph: "right", sGesture: "Swipe right", sAction: "New scramble" },
      { glyph: "down", sGesture: "Swipe down", sAction: "+2, DNF, OK, resume" },
      { glyph: "up", sGesture: "Swipe up", sAction: "Hide that bar" },
      { glyph: "twoFingers", sGesture: "Two-finger tap", sAction: "DNF or OK" },
    ],
  },
  {
    sTitle: "Scramble",
    aRows: [
      { glyph: "tap", sGesture: "Tap", sAction: "Show it big" },
      { glyph: "hold", sGesture: "Hold", sAction: "Copy or lock" },
      { glyph: "sideways", sGesture: "Swipe sideways", sAction: "Earlier scrambles" },
    ],
  },
  {
    sTitle: "Times",
    aRows: [
      { glyph: "tap", sGesture: "Tap a time", sAction: "Details" },
      { glyph: "hold", sGesture: "Hold a time", sAction: "Copy, penalty, move, delete" },
      { glyph: "drag", sGesture: "Drag the right edge", sAction: "Jump through months" },
    ],
  },
  {
    sTitle: "Sessions and Stats",
    aRows: [
      { glyph: "hold", sGesture: "Hold the Sessions tab", sAction: "Quick switch" },
      { glyph: "drag", sGesture: "Hold it, slide to a session, let go", sAction: "Switch in one move" },
      { glyph: "hold", sGesture: "Hold a session", sAction: "Customise, pin, merge, delete" },
      { glyph: "tap", sGesture: "Tap an average", sAction: "Its solves" },
    ],
  },
];

/** The cards this user sees: inspection only when it is on, the sync card only while not signed in. */
export function visibleCards(tutorial: Tutorial, { bInspection, bSignedIn }: { bInspection: boolean; bSignedIn: boolean }): readonly TutorialCard[] {
  return tutorial.aCards.filter((c) => (c.only === "inspection" ? bInspection : c.only === "signedOut" ? !bSignedIn : true));
}
