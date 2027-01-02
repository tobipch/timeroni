/*
 * Settings > Updates: the new features people can see, newest day first (user request 2026-12-22). Only new
 * features: no bug fixes, security, speed or internal work. Every new feature adds an entry here (a short name,
 * one or two short sentences: what it does and where it is) and moves S_LATEST_UPDATE in seen.ts.
 */

export type UpdateIcon =
  | "bubble"
  | "camel"
  | "trash"
  | "card"
  | "sliders"
  | "cube"
  | "chart"
  | "download"
  | "target"
  | "stack"
  | "battle"
  | "plus"
  | "grid"
  | "play"
  | "hourglass"
  | "list"
  | "share"
  | "smartCube"
  | "bluetooth"
  | "history"
  | "crown"
  | "pencil"
  | "timer"
  | "solver"
  | "contrast"
  | "medal"
  | "merge"
  | "keyboard"
  | "stackmat"
  | "people"
  | "heart";

/** Part of the app; decides the colour of the icon. */
export type UpdateArea = "timer" | "scrambles" | "stats" | "tools" | "bluetooth" | "app";

interface UpdateItem {
  sName: string;
  sText: string;
  icon: UpdateIcon;
  area: UpdateArea;
}

export interface UpdateDay {
  /** YYYY-MM-DD, the day it went live. */
  sDate: string;
  aItems: readonly UpdateItem[];
}

/** So many days show at once; older ones wait behind "Show older updates". */
export const N_RECENT_DAYS = 10;

export const A_UPDATES: readonly UpdateDay[] = [
  {
    sDate: "2027-01-02",
    aItems: [
      { icon: "camel", area: "tools", sName: "Every event in Manchester Prestige", sText: "Switch the whole room from 3x3 to any event with a timer, also in the middle of a story. Tap the event above the scramble." },
      { icon: "keyboard", area: "timer", sName: "A new Typing mode", sText: "Number keys on the phone, with your averages in view. On a computer, your last times beside it. In Settings, General: Timer Mode." },
    ],
  },
  {
    sDate: "2027-01-01",
    aItems: [
      { icon: "pencil", area: "tools", sName: "Own algorithms for One Handed", sText: "Pick other algorithms for one-handed than for 3x3. In Tools, in the Alg Trainer: One Handed, a set, then Algs." },
      { icon: "target", area: "tools", sName: "Solves to reach a goal", sText: "See how many solves a time goal took you, today and over the past months. In Tools, under Goals: tap History." },
      { icon: "people", area: "timer", sName: "Friends", sText: "See who is online, what they solve, also PLL or Last layer, and their PBs. Sign in with WCA, then tap the two people on the timer." },
      { icon: "battle", area: "timer", sName: "Race a friend", sText: "Challenge one friend or all, in your normal timer and your own session. In the friends' menu, under Start a race." },
      { icon: "crown", area: "timer", sName: "Weekly Competition in your timer", sText: "Solve the week's scrambles in your own timer and session. In Tools, under Weekly Competition: pick an event." },
      { icon: "list", area: "timer", sName: "Results of a race", sText: "All times of every round, right after the race. Past races are in the friends' menu, under Races." },
      { icon: "chart", area: "timer", sName: "Compare with friends", sText: "Single, ao5, last month and official, per event or side by side. In the friends' menu, under Ranking." },
      { icon: "list", area: "timer", sName: "Last times of a friend", sText: "The last 12 times with your friend's averages. In the friends' menu, tap a friend who is solving, then a time for its scramble." },
      { icon: "bubble", area: "timer", sName: "Chats with friends", sText: "Write to one friend, just the two of you. In the friends' menu, under Chats." },
      { icon: "heart", area: "timer", sName: "Flames for a PB", sText: "Give a friend's PB a flame. The more it gets, the better it looks. In the friends' menu, tap the flame next to the PB." },
      { icon: "sliders", area: "timer", sName: "Choose what friends see", sText: "Share all sessions, one event or single ones. In the friends' menu, or in Settings under Friends." },
    ],
  },
  {
    sDate: "2026-12-31",
    aItems: [
      { icon: "heart", area: "tools", sName: "Battle royale", sText: "For 3 people or more: the slowest loses a heart, and the last one standing wins. In Tools, under Battle royale." },
      { icon: "card", area: "app", sName: "Your early days", sText: "Your first weeks with Timeroni as a short story, with a ticket to share. Tap the top row in Settings." },
    ],
  },
  {
    sDate: "2026-12-30",
    aItems: [
      { icon: "cube", area: "tools", sName: "3BLD in the Alg Trainer", sText: "Corner and edge commutators from every buffer, and parities, with your own letters. In Tools, under Alg Trainer: 3BLD." },
      { icon: "target", area: "tools", sName: "M2 and Orozco", sText: "Practise the single targets of M2 for edges and Orozco for corners. In Tools, under Alg Trainer: 3BLD." },
    ],
  },
  {
    sDate: "2026-12-29",
    aItems: [
      { icon: "plus", area: "tools", sName: "Weekly solves in your session", sText: 'Turn on "Add to my session" below a Weekly Competition event and choose the session. Every solve you send is kept there too.' },
      { icon: "merge", area: "app", sName: "Merge sessions", sText: "Several sessions for one event, for example after an import? Make them one: Sessions, then Merge Sessions below the list." },
      { icon: "cube", area: "tools", sName: "Scramble image in the Solver", sText: "The Solver shows how the puzzle looks after the scramble. In Tools, under Solver." },
      { icon: "solver", area: "tools", sName: "FTO in the Solver", sText: "The shortest first center, center with a triple or first block, in every colour. In Tools, under Solver." },
      { icon: "battle", area: "tools", sName: "Versus for 3 and 4", sText: "Up to four players race on one device, each with their own timer. In Tools, under Versus: choose the number of players." },
      { icon: "stack", area: "tools", sName: "Every relay in the generator", sText: "Make many scrambles for any relay, such as Guildford or 2-7. In Tools, under Scramble Generator: choose Relay, then the type." },
    ],
  },
  {
    sDate: "2026-12-28",
    aItems: [
      { icon: "stackmat", area: "timer", sName: "Stackmat by cable", sText: "Connect a Stackmat G5 to the audio input of your computer and your times are saved by themselves. In Settings, under Stackmat." },
      { icon: "keyboard", area: "timer", sName: "Typing button", sText: "Switch between the timer and typing with one tap on the timer. Turn the button on in Settings, under General." },
      { icon: "cube", area: "tools", sName: "More FTO algorithms", sText: "17 more algorithms for the TCP cases in the Alg Trainer. Tap a case in Algs to pick yours." },
    ],
  },
  {
    sDate: "2026-12-27",
    aItems: [
      { icon: "crown", area: "app", sName: "Official PRs", sText: "A PR at a competition in an event you practised? The timer congratulates you and shows your practice. Needs WCA sign-in." },
      { icon: "medal", area: "stats", sName: "Medals", sText: "14 medals that go from bronze to diamond. Tap the top row in Settings and scroll down. A setting shows them on the timer." },
      { icon: "list", area: "timer", sName: "More sessions in the quick switch", sText: "Hold the Sessions tab: up to 5 pinned and 5 recent sessions instead of 3 and 3." },
    ],
  },
  {
    sDate: "2026-12-26",
    aItems: [{ icon: "chart", area: "stats", sName: "Account overview", sText: "Practice days, longest flame streak, cubing clock, bests and odd facts of all your solves. Tap the top row in Settings." }],
  },
  {
    sDate: "2026-12-25",
    aItems: [
      { icon: "card", area: "app", sName: "Merry Christmas", sText: "On 25 December a present waits on the timer screen. Tap it." },
      { icon: "grid", area: "tools", sName: "Groups in the Alg Trainer", sText: "Next to its name you see which group a case belongs to, such as Even, Odd or 2-Flip for FTO TCP." },
    ],
  },
  {
    sDate: "2026-12-24",
    aItems: [
      { icon: "cube", area: "tools", sName: "Square-1 in the Alg Trainer", sText: "Edge Orientation, Corner Permutation, Edge Permutation and all 967 PBL cases, each with a short scramble." },
      { icon: "camel", area: "tools", sName: "New secret in Manchester Prestige", sText: "Win the story on Hard or Extreme and you find an old ticket. It is good for one try, and nobody knows what is on it." },
      { icon: "crown", area: "tools", sName: "Weekly Competition", sText: "The same scrambles for everyone, every week, all WCA events and FTO. Sign in with WCA, then Sessions > Tools." },
      { icon: "battle", area: "tools", sName: "Tournament in Cube Battle", sText: "Knockout with your friends: everyone gets a bracket and the winner of each match goes on. Pick Tournament in the room." },
      { icon: "chart", area: "tools", sName: "Compare times in Cube Battle", sText: "On a computer, a table beside the timer shows everyone's times and averages. On a phone they show while you wait for the others." },
      { icon: "cube", area: "tools", sName: "Scramble image in Cube Battle", sText: "The room shows the scramble image as on your timer. Turn it on or off and pick the size in Settings." },
      { icon: "pencil", area: "tools", sName: "Type times without a click", sText: "In Cube Battle and Manchester Prestige, just type the digits on your keyboard and press Enter." },
      { icon: "target", area: "tools", sName: "Learn mode in the Alg Trainer", sText: "A few new cases every day, and the old ones come back just before you forget them. Pick a set, then Learn." },
      { icon: "crown", area: "timer", sName: "PR crowns", sText: "A time under your official WCA PR gets a purple crown, singles and averages. Only when signed in with WCA." },
      { icon: "chart", area: "stats", sName: "Number of solves in Stats", sText: "Stats shows at the top how many solves the session has." },
      { icon: "timer", area: "timer", sName: "Four averages", sText: "Without the scramble image, the timer shows four averages instead of three. Hold the card to choose which ones." },
      { icon: "hourglass", area: "timer", sName: "Solves to go", sText: "An average without a value yet shows how many solves are missing, such as \"8 to go\". On the timer and in Stats." },
      { icon: "contrast", area: "app", sName: "Dark, light or system", sText: "One button at the top of Settings > Appearance picks dark or light mode, or follows your device." },
      { icon: "history", area: "scrambles", sName: "Old scrambles", sText: "Very rarely you get a scramble from months ago again, and you see if you improved on it." },
    ],
  },
  {
    sDate: "2026-12-23",
    aItems: [
      { icon: "crown", area: "timer", sName: "New PBs above the time", sText: "A new best single, ao5 or ao12 is written above the time, so you see it at a glance." },
      { icon: "timer", area: "timer", sName: "Larger averages", sText: "The timer shows three averages in large digits. Hold the card to choose which ones." },
      { icon: "target", area: "timer", sName: "What you need for an ao5 PB", sText: "When your next solve can bring a new best ao5, the time you need is shown below the timer." },
      { icon: "hourglass", area: "timer", sName: "Too fast?", sText: "A false start can be discarded with one tap below the time. It gets no crown and no confetti." },
      { icon: "stack", area: "timer", sName: "Solves of today", sText: "Top right on the timer you see how many solves you did today." },
      { icon: "grid", area: "app", sName: "Switch sessions in one move", sText: "Hold the Sessions tab, slide onto a session and let go. Tapping a session still works." },
      { icon: "chart", area: "stats", sName: "Big time trend", sText: "Tap the trend in Stats to pick a period and read any solve with your finger. Months, weeks or days are listed below." },
      { icon: "list", area: "tools", sName: "Setup moves in the Alg Trainer", sText: "Every algorithm shows the moves that set up its case, in Algs and after each attempt." },
    ],
  },
  {
    sDate: "2026-12-22",
    aItems: [
      { icon: "bubble", area: "app", sName: "Send Feedback", sText: "Tell us what you like or miss. In Settings, no sign-in needed." },
      { icon: "camel", area: "tools", sName: "Count the sum yourself", sText: "In Manchester Prestige, add up each round yourself before the app shows the result." },
      { icon: "trash", area: "tools", sName: "Delete times in the Alg Trainer", sText: "Swipe left to delete your last times, one after the other." },
    ],
  },
  {
    sDate: "2026-12-21",
    aItems: [
      { icon: "card", area: "app", sName: "Tutorials", sText: "Short cards explain the basics, the advanced features and every tool. In Settings." },
      { icon: "sliders", area: "app", sName: "Setup", sText: "Pick the main settings by comparing them side by side. In Settings, under Tutorials." },
      { icon: "cube", area: "tools", sName: "Each case once", sText: "The Alg Trainer can go through all your chosen cases, each one once per round." },
      { icon: "chart", area: "stats", sName: "Averages in the time trend", sText: "The trend in Stats draws lines for up to three of your averages." },
      { icon: "download", area: "app", sName: "Install guide", sText: "Shows how to install Timeroni on your phone or in your browser." },
    ],
  },
  {
    sDate: "2026-12-20",
    aItems: [
      { icon: "target", area: "scrambles", sName: "X moves to a step", sText: "Scrambles that are a chosen number of moves away from a step, such as the cross. For 2x2, 3x3, 4x4, Pyraminx and Skewb." },
      { icon: "stack", area: "scrambles", sName: "Relay", sText: "Several puzzles in one solve: 2-4 up to 2-7, Mini Guildford, Minx relay, several 3x3s and more." },
      { icon: "battle", area: "tools", sName: "Together mode", sText: "Solve as a team in Cube Battle. The times of all players are added up." },
      { icon: "plus", area: "tools", sName: "Battle times in your session", sText: 'Turn on "Add to my session" to keep your Cube Battle times.' },
      { icon: "cube", area: "tools", sName: "One Handed in the Alg Trainer", sText: "All 3x3 sets for one-handed solving, with their own times." },
      { icon: "grid", area: "scrambles", sName: "Scramble image size", sText: "Choose small, medium or large. In Settings, under Appearance." },
    ],
  },
  {
    sDate: "2026-12-19",
    aItems: [
      { icon: "play", area: "timer", sName: "Resume a solve", sText: "Stopped too early? Tap the play button and the same solve continues after a short countdown." },
    ],
  },
  {
    sDate: "2026-12-17",
    aItems: [
      { icon: "hourglass", area: "stats", sName: "New Times tab", sText: "Times are grouped by day, your best ones show their PR rank, and a bar at the edge jumps through long sessions." },
    ],
  },
  {
    sDate: "2026-12-16",
    aItems: [
      { icon: "list", area: "timer", sName: "Quick switch", sText: "Hold the Sessions tab to change your session from any screen." },
      { icon: "share", area: "stats", sName: "Export a day", sText: "Save all solves of one day as a CSV file. In the daily stats." },
    ],
  },
  {
    sDate: "2026-12-15",
    aItems: [
      { icon: "smartCube", area: "bluetooth", sName: "Smart cubes", sText: "Connect a GAN or MoYu cube. The timer starts with your first turn and stops when the cube is solved." },
      { icon: "bluetooth", area: "bluetooth", sName: "GAN Bluetooth timer", sText: "Connect a GAN Smart Timer or Halo and your times are saved by themselves." },
      { icon: "target", area: "tools", sName: "Linear FMC", sText: "Solve a smart cube in as few turns as you can. Every turn counts." },
    ],
  },
  {
    sDate: "2026-12-13",
    aItems: [
      { icon: "history", area: "scrambles", sName: "Scramble history", sText: "Swipe the scramble to see the scrambles of your last 12 solves." },
      { icon: "crown", area: "stats", sName: "PB badges for averages", sText: "Averages of up to 12 solves get a badge when they are among your ten best." },
    ],
  },
  {
    sDate: "2026-12-11",
    aItems: [
      { icon: "grid", area: "scrambles", sName: "Big cube methods", sText: "Scrambles for single steps of Yau, Redux and Hoya. For 5x5, 6x6 and 7x7." },
    ],
  },
  {
    sDate: "2026-12-10",
    aItems: [
      { icon: "pencil", area: "tools", sName: "Your own algorithms", sText: "Add your own algorithm to any case in the Alg Trainer. New sets for Skewb, 5x5 and FTO." },
      { icon: "crown", area: "stats", sName: "PB badges", sText: "Your 2nd to 10th best singles get a badge once a session has 300 solves." },
    ],
  },
  {
    sDate: "2026-12-07",
    aItems: [
      { icon: "share", area: "tools", sName: "Invite to Cube Battle", sText: "Invite friends to your room with a link or a QR code." },
      { icon: "timer", area: "app", sName: "Home screen shortcuts", sText: "Hold the app icon on Android to open Cube Battle, Stats and more." },
    ],
  },
  {
    sDate: "2026-12-05",
    aItems: [
      { icon: "crown", area: "stats", sName: "Record crowns", sText: "A solve at or under a national, continental or world record gets a crown." },
      { icon: "pencil", area: "timer", sName: "FMC and MultiBLD", sText: "Enter your results for both events, with an event clock." },
      { icon: "cube", area: "tools", sName: "More Alg Trainer sets", sText: "OLL, COLL, ZBLL, CMLL, CLL, EG-1, EG-2 and L4E." },
    ],
  },
  {
    sDate: "2026-12-04",
    aItems: [
      { icon: "target", area: "tools", sName: "Goals", sText: "Set daily goals, such as a number of solves or an average to beat." },
      { icon: "solver", area: "tools", sName: "Solver", sText: "Shows the shortest cross, first block and other first steps for a scramble." },
      { icon: "cube", area: "tools", sName: "Alg Trainer", sText: "Practice PLL cases with a timer." },
      { icon: "chart", area: "stats", sName: "Daily stats", sText: "Your days in a calendar, your streak and the last 7 days." },
      { icon: "contrast", area: "app", sName: "Themes and background image", sText: "Pick a colour theme or use your own picture. In Settings, under Appearance." },
    ],
  },
  {
    sDate: "2026-12-03",
    aItems: [
      { icon: "battle", area: "tools", sName: "Cube Battle", sText: "Race friends online with the same scramble for everyone." },
    ],
  },
  {
    sDate: "2026-12-02",
    aItems: [
      { icon: "camel", area: "tools", sName: "Manchester Prestige", sText: "A group game with rounded times and a story, played together online." },
    ],
  },
];
