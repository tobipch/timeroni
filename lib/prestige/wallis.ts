import { averageOf, countUnder, fastestMs, isMarokanner, isWiise, roundedSeconds, sumOf, type MpRound } from "@/lib/prestige/rules";
import type { StageDef, StageParams, Texts } from "@/lib/prestige/story";

/**
 * The second secret journey "Ds Tanzu isch verbottu" (user request, approved prototype): dancing is forbidden in
 * the Valais, two lovers did it anyway, and the thirteen stars fell off the flag. Every stage has one star, always
 * in this order: act 1 through the canton, act 2 the legend of the couple that dances in the Aletsch ice. The
 * songs behind it are only alluded to, all texts are own words. Walliserdeutsch and English.
 */
export type WallisKey = "sunna" | "rottu" | "raebbaerg" | "horu" | "pierroz" | "safran" | "ringchue" | "schwarznasu" | "derfji" | "aletsch" | "hitta" | "giiger" | "iisch";

const ACT_1: Texts = ["Akt 1 \u00b7 Uberall verbottu", "Act 1 \u00b7 Forbidden everywhere"];
const ACT_2: Texts = ["Akt 2 \u00b7 Si tanzunt trotzdem", "Act 2 \u00b7 They dance anyway"];

/** Water when the stage's challenge is made (and its star found), and when not. */
const outcome = (bMade: (r: MpRound, c: StageParams) => boolean, nMade: (c: StageParams) => number, nMissed: (c: StageParams) => number): Pick<StageDef, "run" | "star"> => ({
  star: bMade,
  run: (r, c) => (bMade(r, c) ? nMade(c) : nMissed(c)),
});
const averageUnder = (r: MpRound, c: StageParams): boolean => {
  const nAvg = averageOf(r.entries);
  return nAvg !== null && nAvg < c.nA;
};
const enoughUnder = (r: MpRound, c: StageParams): boolean => countUnder(r, c.nT) >= c.nNeed;
const fastestUnder = (r: MpRound, c: StageParams): boolean => {
  const nFast = fastestMs(r);
  return nFast !== null && (roundedSeconds(nFast) ?? 0) < c.nB;
};
/** The delegate: nobody slower than this many (rounded) seconds. */
const cleanLimit = (c: StageParams): number => c.nRef + 2;
const clean = (r: MpRound, c: StageParams): boolean => r.entries.every((e) => (roundedSeconds(e.ms) ?? Infinity) <= cleanLimit(c));
/** Without a Root there is nothing to miss. */
const nearRoot = (r: MpRound, c: StageParams): boolean => {
  const nSum = sumOf(r.entries);
  return nSum !== null && (c.nRoot === null || Math.abs(nSum - c.nRoot) <= c.nPlayers);
};
const none = () => 0;
const one = () => 1;
const hazardLoss = (c: StageParams) => -c.nHaz;
const penalty = (c: StageParams) => -c.nPen;

const enoughText = (c: StageParams, sMadeDe: string, sMadeEn: string, nLoss: number): Texts =>
  c.nPlayers > 1
    ? [`Mindeschtens ${c.nNeed} va ew under ${c.nT} Sekunde${sMadeDe} -${nLoss} Wasser.`, `At least ${c.nNeed} of you under ${c.nT} seconds${sMadeEn} -${nLoss} water.`]
    : [`Under ${c.nT} Sekunde${sMadeDe} -${nLoss} Wasser.`, `Under ${c.nT} seconds${sMadeEn} -${nLoss} water.`];

/** The stages in the story's order. */
export const M_WALLIS_EVENTS: Record<WallisKey, StageDef> = {
  sunna: {
    sArt: "wallis-sunna",
    act: ACT_1,
    title: ["Sunna uber Siders", "Sun over Sierre"],
    text: ["D Sunna schiint, d F\u00fcess zuckunt. Aber uf um Dorfplatz steit ds Schild: Tanzu verbottu.", "The sun is out and your feet are twitching. But in the village square stands the sign: no dancing."],
    challenge: (c) => [`Average under ${c.nA}: +1 Wasser und der St\u00e4ru.`, `Average under ${c.nA}: +1 water and the star.`],
    ...outcome(averageUnder, one, none),
  },
  rottu: {
    sArt: "wallis-rottu",
    act: ACT_1,
    title: ["Der Rottu chunt", "The Rhone is rising"],
    text: ["Ier heit uf um Briggji tanzut. Jetz isch es halbs weg, und ds Wasser stiigt. Schn\u00e4ll embri!", "You danced on the little bridge. Now half of it is gone and the water is rising. Quick, across!"],
    challenge: (c) => enoughText(c, ", suscht", ", or", c.nHaz),
    ...outcome(enoughUnder, none, hazardLoss),
  },
  raebbaerg: {
    sArt: "wallis-raebbaerg",
    act: ACT_1,
    title: ["Im R\u00e4bb\u00e4rg z Visperterminu", "In the vineyard at Visperterminen"],
    text: ["Nach um Rote wellti alli tanzu, nach um Wiisse \u00f6i d Grossm\u00fcetter. Verbottu isch es fer alli.", "After the red everyone wants to dance, after the white even the grandmothers. It is forbidden for all of them."],
    challenge: () => ["Jede Marokanner isch es Glas Rote: +1 Wasser (max. +2).", "Every Marokanner is a glass of red: +1 water (max +2)."],
    run: (r) => Math.min(2, r.entries.filter((e) => isMarokanner(e.ms)).length),
    star: (r) => r.entries.some((e) => isMarokanner(e.ms)),
  },
  horu: {
    sArt: "wallis-horu",
    act: ACT_1,
    title: ["Ds Horu", "The Matterhorn"],
    text: ["Uf 4478 Meter steit kei Polizischt. Eis T\u00e4nzji uf um Gipfel, aber schn\u00e4ll!", "There is no policeman at 4478 metres. One little dance on the summit, but be quick!"],
    challenge: (c) => [`Di schn\u00e4llscht Zit under ${c.nB} Sekunde: Gipfel! +1 Wasser.`, `Fastest time under ${c.nB} seconds: the summit! +1 water.`],
    ...outcome(fastestUnder, one, none),
  },
  pierroz: {
    sArt: "wallis-pierroz",
    act: ACT_1,
    title: ["Oh nei, ds Unterwallis!", "Oh no, the Lower Valais!"],
    text: ["Ier heit z starch karisiert und sid is Unterwallis grutscht. Der Delegate Thomas Pierroz hets gseh.", "You flirted too much and slid down into the Lower Valais. Delegate Thomas Pierroz saw it."],
    challenge: (c) => [
      `Jetz mie\u00dft ier s\u00fc\u00fcber l\u00f6se: kei DNF, niemer uber ${cleanLimit(c)} Sekunde: +1 Wasser. Suscht +2 vam Delegate: -${c.nPen} Wasser.`,
      `Now solve cleanly: no DNF, nobody over ${cleanLimit(c)} seconds: +1 water. Or a +2 from the delegate: -${c.nPen} water.`,
    ],
    ...outcome(clean, one, penalty),
  },
  safran: {
    sArt: "wallis-safran",
    act: ACT_1,
    title: ["Safran z Mund", "Saffron in Mund"],
    text: ["En ganzi Matta fer es paar Gramm. Wer hie tanzut, vertrampet es Verm\u00f6gu.", "A whole meadow for a few grams. Whoever dances here tramples a fortune."],
    challenge: (c) =>
      c.nRoot === null
        ? ["No kei Root: mit r\u00fcewigu H\u00e4nd pflicku.", "No Root yet: pick with a steady hand."]
        : [`Summe hechschtens ${c.nPlayers} weg va der Root (${c.nRoot}): +1 Wasser.`, `Sum within ${c.nPlayers} of the Root (${c.nRoot}): +1 water.`],
    ...outcome(nearRoot, (c) => (c.nRoot === null ? 0 : 1), none),
  },
  ringchue: {
    sArt: "wallis-ringchue",
    act: ACT_1,
    title: ["Ringch\u00fce", "The cow fight"],
    text: ["Zwei Eringer, Horu a Horu. Im Programm steit Kampf. Fer iisch gseht das nach Tanz us.", "Two Eringer cows, horn to horn. The programme says fight. To us it looks like a dance."],
    challenge: (c) => [`Average under ${c.nA}, suscht -${c.nPen} Wasser.`, `Average under ${c.nA}, or -${c.nPen} water.`],
    ...outcome(averageUnder, none, penalty),
  },
  schwarznasu: {
    sArt: "wallis-schwarznasu",
    act: ACT_1,
    title: ["Bi de Schwarznasu", "With the blacknose sheep"],
    text: ["Der Sch\u00e4fer het ew gseh tanzu. Er seit nix, er str\u00e4hlt nur schiini Schaaf. Sitzet ab.", "The shepherd saw you dancing. He says nothing and just combs his sheep. Sit down."],
    challenge: (c) => [`R\u00fcepausa: +${c.nRest} Wasser.`, `Rest: +${c.nRest} water.`],
    run: (r, c) => c.nRest,
    star: () => true,
  },
  derfji: {
    sArt: "wallis-derfji",
    act: ACT_2,
    title: ["Weg vam Derfji", "Away from the village"],
    text: ["Zwei Jungi wellti z\u00e4mu tanzu. Tanzu isch verbottu, also gehnt schi in der Nacht.", "Two young people want to dance. Dancing is forbidden, so they leave at night."],
    challenge: (c) =>
      c.nAllowed
        ? [`Jede Wiise liichtut wie en Laterna. Hechschtens ${c.nAllowed}, suscht -${c.nPen} Wasser.`, `Every Wiise shines like a lantern. At most ${c.nAllowed}, or -${c.nPen} water.`]
        : [`Jede Wiise liichtut wie en Laterna. Kei einzige, suscht -${c.nPen} Wasser.`, `Every Wiise shines like a lantern. Not a single one, or -${c.nPen} water.`],
    ...outcome((r, c) => r.entries.filter((e) => isWiise(e.ms)).length <= c.nAllowed, none, penalty),
  },
  aletsch: {
    sArt: "wallis-aletsch",
    act: ACT_2,
    title: ["Uber du Aletsch", "Across the Aletsch"],
    text: ["Iisch, so wiit mu gseht. D Spalte merkt mu ersch, wenn mu drinna steit.", "Ice as far as you can see. You only notice a crevasse once you are in it."],
    challenge: (c) => enoughText(c, ", suscht", ", or", c.nHaz),
    ...outcome(enoughUnder, none, hazardLoss),
  },
  hitta: {
    sArt: "wallis-hitta",
    act: ACT_2,
    bQuicksand: true,
    title: ["Di alt Hitta", "The old hut"],
    text: ["Verbottu, seit ds Schild a der Tirra. Aber inna br\u00e4nnt Liecht, und en Giiga spilt.", "Forbidden, says the sign on the door. But there is light inside, and a fiddle is playing."],
    challenge: (c) => [`Kei DNF: +1 Wasser. D West Sahara choscht hie ${c.nWs + 1}.`, `No DNF: +1 water. West Sahara costs ${c.nWs + 1} here.`],
    ...outcome((r) => sumOf(r.entries) !== null, one, () => -1),
  },
  giiger: {
    sArt: "wallis-giiger",
    act: ACT_2,
    title: ["Der Giiger", "The fiddler"],
    text: ["Ds Schild r\u00fcert er eifach weg. Bi miier derf mu tanzu, seit er. Und bim H\u00fcet l\u00fcegunt zwei Heru \u00fcsa.", "He just throws the sign away. With me you may dance, he says. And two horns stick out of his hat."],
    challenge: (c) => [`Di schn\u00e4llscht Zit under ${c.nB} Sekunde, suscht holt er ew ii: -${c.nPen} Wasser.`, `Fastest time under ${c.nB} seconds, or he catches you: -${c.nPen} water.`],
    ...outcome(fastestUnder, none, penalty),
  },
  iisch: {
    sArt: "wallis-iisch",
    act: ACT_2,
    title: ["Zwei im Iisch", "Two in the ice"],
    text: ["Schi tanzunt no g\u00e4ng, sit Jahrhundert, und chennt nit ufheeru. Der letscht St\u00e4ru liit zwischu ine.", "They have been dancing for centuries and cannot stop. The last star lies between them."],
    challenge: (c) => enoughText(c, ": ds Iisch bricht. Suscht", ": the ice breaks. Or", c.nHaz + 1),
    ...outcome(enoughUnder, none, (c) => -c.nHaz - 1),
  },
};

export const A_WALLIS_KEYS = Object.keys(M_WALLIS_EVENTS) as WallisKey[];

export const WALLIS_END: StageDef = {
  sArt: "wallis-end",
  act: ACT_2,
  title: ["Ds Tanzu isch erloibt!", "Dancing is allowed!"],
  text: ["Ds Iisch isch uf, der Giiger isch weg, und di zwei sind frii. Ds ganz Wallis tanzut bis am Morgu.", "The ice is open, the fiddler is gone and the two are free. The whole Valais dances until morning."],
  challenge: () => ["", ""],
  run: none,
};

/** Everything around the stages. The spirit's heading stays English in both languages (user decision). */
export const WALLIS_TEXTS = {
  name: ["Ds Tanzu isch verbottu", "Dancing is forbidden"],
  start: [
    "Im Wallis isch ds Tanzu verbottu. Zwei Verliebti heints trotzdem ta, und da sind alli driz\u00e4\u00e4 St\u00e4rna va der Fahna gheit. Holet schi zrugg, de derf ds Wallis wieder tanzu.",
    "Dancing is forbidden in the Valais. Two lovers did it anyway, and all thirteen stars fell off the flag. Bring them back and the Valais may dance again.",
  ],
  stamp: ["Ds Tanzu isch verbottu!", "Dancing is forbidden!"],
  star: ["St\u00e4ru gholt", "Star found"],
  noStar: ["Kei St\u00e4ru", "No star"],
  stars: ["St\u00e4rna", "stars"],
  spiritTitle: ["Spirit on our side!", "Spirit on our side!"],
  spirit: ["Ds Wasser isch l\u00e4\u00e4r. Da chunt eini va dene zwei us um Iisch und git ew d Hand: Ier derft no nit da blibu. H\u00e4lfet iisch!", "The water is gone. Then one of the two steps out of the ice and takes your hand: you may not stay here yet. Help us!"],
  spiritOnce: ["Si hilft nur eimal. Ier probiert di Etappa nomal, mit 1 Wasser.", "She helps only once. You try this stage again with 1 water."],
  up: ["Ufstah und wiiter", "Get up and go on"],
  giveUp: ["Ufg\u00e4h", "Give up"],
  over: ["Jetz tanzet ier mit", "Now you dance along"],
  overText: ["D Tirra fallt z\u00fce, d Giiga fat a. Ds Iisch git niemer meh h\u00e4r.", "The door shuts, the fiddle starts. The ice lets nobody go."],
} satisfies Record<string, Texts>;
