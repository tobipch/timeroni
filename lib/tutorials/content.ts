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
      { scene: "sessions", sTitle: "Sessions", sText: "One session per event or goal. Hold the Sessions tab to switch without leaving the timer.", tryIt: "quickSwitch" },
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
      { scene: "symbols", sTitle: "Symbols on the timer", sText: "A crown is your best, PB 3! your third best. The flame counts solves faster than your mean, the bars show the last 12.", sWhere: "On the timer" },
      { scene: "stats", sTitle: "Stats", sText: "Tap any average to see its solves. Daily stats show your days and streaks. Hold the stats card on the timer to pick your own averages.", sWhere: "Stats > Averages" },
      { scene: "zen", sTitle: "Zen mode and look", sText: "Zen mode hides everything but the time: turn on its button, then tap the moon on the timer. Theme, gradient, fonts and a background image are in Appearance.", sWhere: "Settings > General > Show zen mode button" },
      { scene: "bluetooth", sTitle: "Bluetooth", sText: "Connect a GAN timer or a smart cube. Works where the browser supports Bluetooth.", sWhere: "Settings > Bluetooth" },
      { scene: "data", sTitle: "Import, export, shortcuts", sText: "Bring your csTimer times, export to a spreadsheet. On Android, hold the app icon to start a session right away.", sWhere: "Sessions > Import & Export" },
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
      { scene: "algsPick", sTitle: "Pick your cases", sText: "Choose a puzzle and a set, for example 3x3 PLL. Tap cases or whole groups to train only those.", sWhere: `${S_TOOLS}Alg Trainer` },
      { scene: "algsTrain", sTitle: "Train", sText: "Start, apply the scramble, then solve the case like a normal solve. After the stop you see the case, its algorithm and your time." },
      { scene: "algsOnce", sTitle: "Each case once", sText: "Turn it on to get every chosen case once per round. Redo later puts a case at the end; at the end you see your slowest cases.", sWhere: "Alg Trainer > Each case once" },
      { scene: "algsOwn", sTitle: "Your own algorithms", sText: "In Algs, tap a case to pick another algorithm or type your own. It is checked, saved and synced.", sWhere: "Alg Trainer > set > Algs" },
    ],
  },
  {
    id: "tool-solver",
    tool: "solver",
    sTitle: "Solver",
    sMinutes: "under 1 min",
    aCards: [
      { scene: "solverSteps", sTitle: "Best first steps", sText: "Shows the shortest cross, XCross, first block and more for the current scramble, for every colour.", sWhere: `${S_TOOLS}Solver` },
      { scene: "solverColours", sTitle: "Your colours", sText: "Pick all colours or only the ones you solve on. BEST marks the shortest. New scramble or type your own." },
    ],
  },
  {
    id: "tool-goals",
    tool: "goals",
    sTitle: "Goals",
    sMinutes: "under 1 min",
    aCards: [
      { scene: "goalsSet", sTitle: "Set a daily goal", sText: "For example 30 solves, an Ao12 sub 15 or 20 minutes of solving. Link the sessions that count.", sWhere: `${S_TOOLS}Goals > + Goal` },
      { scene: "goalsReach", sTitle: "Reach it", sText: "The timer tells you the moment you reach a goal. Goals start again each day." },
    ],
  },
  {
    id: "tool-linearfmc",
    tool: "linearfmc",
    sTitle: "Linear FMC",
    sMinutes: "under 1 min",
    aCards: [
      { scene: "fmcConnect", sTitle: "Connect a smart cube", sText: "Works with GAN and MoYu smart cubes, where the browser supports Bluetooth.", sWhere: "Settings > Bluetooth" },
      { scene: "fmcSolve", sTitle: "Every turn counts", sText: "Scramble the cube as shown, look as long as you like, then solve straight away. No undo: every turn is counted.", sWhere: `${S_TOOLS}Linear FMC` },
    ],
  },
  {
    id: "tool-battle",
    tool: "battle",
    sTitle: "Cube Battle",
    sMinutes: "about 1 min",
    aCards: [
      { scene: "battleRoom", sTitle: "Open a room", sText: "Enter your name and create a room. Friends join with the 4-letter code, or scan the QR code under Invite.", sWhere: `${S_TOOLS}Cube Battle` },
      { scene: "battleRound", sTitle: "Same scramble, fastest wins", sText: "Everyone solves on their own phone. When all are done, the fastest gets the round. Anyone can switch the event." },
      { scene: "battleTogether", sTitle: "Together", sText: "Switch to Together to add everyone's times to one sum and beat your best as a team. Your times can also go into a session.", sWhere: "Cube Battle > room > Together" },
    ],
  },
  {
    id: "tool-versus",
    tool: "versus",
    sTitle: "Versus",
    sMinutes: "under 1 min",
    aCards: [
      { scene: "versusSetup", sTitle: "Two players, one phone", sText: "Create a Versus session with both names, the event and, if you like, the points to play to.", sWhere: `${S_TOOLS}Versus > New Versus Session` },
      { scene: "versusRace", sTitle: "Race", sText: "Each half of the screen is a timer. Same scramble for both; the faster gets the point, a tie gives both a point." },
    ],
  },
  {
    id: "tool-prestige",
    tool: "prestige",
    sTitle: "Manchester Prestige",
    sMinutes: "about 1 min",
    aCards: [
      { scene: "prestigeRoom", sTitle: "A game for the group", sText: "Everyone solves a 3x3 at the same time on their own phone. Create a room and share the code.", sWhere: `${S_TOOLS}Manchester Prestige` },
      { scene: "prestigeRounding", sTitle: "Whole seconds", sText: "Every time is rounded to whole seconds and the group's sum counts. .50 to .59 is a Wiise, .40 to .49 a Marokanner, one DNF sends everyone to West Sahara." },
      { scene: "prestigeStory", sTitle: "Story mode", sText: "Pick a level and travel together: each round is a challenge on the way to the sea. Swiss German or English." },
    ],
  },
  {
    id: "tool-timer",
    tool: "timer",
    sTitle: "Timer Only",
    sMinutes: "a few seconds",
    aCards: [{ scene: "timerOnly", sTitle: "Just a timer", sText: "No scramble, nothing saved. Same hold and inspection as the timer, for a quick solve or a friend's cube.", sWhere: `${S_TOOLS}Timer Only` }],
  },
  {
    id: "tool-scramble",
    tool: "scramble",
    sTitle: "Scramble Only",
    sMinutes: "a few seconds",
    aCards: [{ scene: "scrambleOnly", sTitle: "One scramble at a time", sText: "Big scrambles, no timer. Tap for the next one, pick the puzzle at the top. Handy for scrambling for others.", sWhere: `${S_TOOLS}Scramble Only` }],
  },
  {
    id: "tool-generator",
    tool: "generator",
    sTitle: "Scramble Generator",
    sMinutes: "a few seconds",
    aCards: [{ scene: "generator", sTitle: "Many scrambles at once", sText: "Pick the puzzle, enter how many (up to 5000) and generate. Then copy or share the whole list.", sWhere: `${S_TOOLS}Scramble Generator` }],
  },
  {
    id: "tool-calculator",
    tool: "calculator",
    sTitle: "Calculator",
    sMinutes: "a few seconds",
    aCards: [{ scene: "calculator", sTitle: "Average from your times", sText: "Pick average or mean and how many solves, type the times, add +2 or DNF. The result follows the WCA rules.", sWhere: `${S_TOOLS}Calculator` }],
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
      { glyph: "hold", sGesture: "Hold a session", sAction: "Customise, pin, delete" },
      { glyph: "tap", sGesture: "Tap an average", sAction: "Its solves" },
    ],
  },
];

/** The cards this user sees: inspection only when it is on, the sync card only while not signed in. */
export function visibleCards(tutorial: Tutorial, { bInspection, bSignedIn }: { bInspection: boolean; bSignedIn: boolean }): readonly TutorialCard[] {
  return tutorial.aCards.filter((c) => (c.only === "inspection" ? bInspection : c.only === "signedOut" ? !bSignedIn : true));
}
