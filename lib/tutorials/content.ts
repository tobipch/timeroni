/** Tutorials in Settings (user request 2026-12-21): story cards per tutorial and the gestures overview. */

export type TutorialId = "basics" | "advanced";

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
  | "data";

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

export function getTutorial(id: TutorialId): Tutorial {
  const tutorial = A_TUTORIALS.find((t) => t.id === id);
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
