import { averageOf, countUnder, fastestMs, isMarokanner, isWiise, roundedSeconds, sumOf, type MpRound } from "@/lib/prestige/rules";
import type { StageDef, StageParams, Texts } from "@/lib/prestige/story";

/**
 * The secret journey (user request, approved prototype v5), unlocked by winning "Hard" or "Extreme". It is
 * told along two songs, with short allusions only and the rest in own words:
 * act 1, Stiller Has "Walliselle" (you wanted to go to the Valais, but every road leads to Wallisellen),
 * act 2, "Vo Mello bis ge Schoppernau" (a Saturday night in the Bregenzerwald and the long walk home).
 * Stages keep the songs' order; every journey drops some of the optional ones.
 */
export type SecretKey =
  | "aarau" | "olte" | "lucas" | "hunzenschwil" | "oensinge" | "koellike" | "zofinge" | "muhe" | "duerrenroth" | "gletsch"
  | "luzaern" | "schaffhuse" | "moudi" | "rhy" | "egg" | "rolex" | "stadl" | "clio" | "mellau" | "blaase";

const allOrNothing = (r: MpRound, c: StageParams, nGain: number): number => (countUnder(r, c.nT) >= c.nNeed ? nGain : -c.nHaz);
const hazard = (c: StageParams): Texts => [`Mindestens ${c.nNeed} under ${c.nT} Sekunde, suscht -${c.nHaz} Wasser.`, `At least ${c.nNeed} under ${c.nT} seconds, otherwise -${c.nHaz} water.`];
const nearRoot = (r: MpRound, c: StageParams): boolean => {
  const nSum = sumOf(r.entries);
  return c.nRoot !== null && nSum !== null && Math.abs(nSum - c.nRoot) <= c.nPlayers;
};
const fastUnder = (r: MpRound, nB: number): boolean => {
  const nFast = fastestMs(r);
  return nFast !== null && (roundedSeconds(nFast) ?? 0) < nB;
};
const wiiseCount = (r: MpRound): number => r.entries.filter((e) => isWiise(e.ms)).length;
const wiiseLimit = (c: StageParams, sDe: string, sEn: string): Texts =>
  c.nAllowed ? [`H\u00f6chstens ${c.nAllowed} Wiise, suscht ${sDe} (-${c.nPen} Wasser).`, `At most ${c.nAllowed} Wiise, or ${sEn} (-${c.nPen} water).`] : [`Kei Wiise, suscht ${sDe} (-${c.nPen} Wasser).`, `No Wiise, or ${sEn} (-${c.nPen} water).`];
const quicksand = (c: StageParams): Texts => [`Bi West Sahara -${c.nWs + 1} Wasser statt -${c.nWs}. Ohni DNF: +1.`, `West Sahara costs -${c.nWs + 1} water instead of -${c.nWs}. No DNF: +1.`];
const rest = (c: StageParams): Texts => [`Ruehpause: +${c.nRest} Wasser.`, `Rest: +${c.nRest} water.`];

export const M_SECRET_EVENTS: Record<SecretKey, StageDef> = {
  aarau: {
    sArt: "aarau", nAct: 1,
    title: ["Aarou-Ost oder Aarou-West", "Aarau East or Aarau West"],
    text: ["Zwei Outobahnzuebringer, zwei Schilder. Und uf beidne staht: Walliselle.", "Two motorway feeders, two signs. And both of them say: Wallisellen."],
    challenge: (c) => [`Mindestens ${c.nNeed} vo eu under ${c.nT} Sekunde: ihr verw\u00fctsched d Uusfahrt. Suscht zrugg uf Walliselle (-${c.nHaz} Wasser).`, `At least ${c.nNeed} of you under ${c.nT} seconds: you catch the exit. Otherwise back to Wallisellen (-${c.nHaz} water).`],
    run: (r, c) => allOrNothing(r, c, 0),
  },
  olte: {
    sArt: "olte", nAct: 1,
    title: ["Olte", "Olten"],
    text: ["Fr\u00fcecher hets \u00f6ppis golte, Olte. H\u00fct wott niemer meh hie bliibe.", "Olten used to count for something. Today nobody wants to stay."],
    challenge: (c) =>
      c.nRoot === null
        ? ["Na kei Root: was fr\u00fcecher golte het, gits na n\u00f6d (+0).", "No Root yet: nothing from the old days counts yet (+0)."]
        : [`Was fr\u00fcecher golte het, gilt h\u00fct na: Summe h\u00f6chstens ${c.nPlayers} weg vo de Root (${c.nRoot}): +1 Wasser.`, `What counted before still counts: sum within ${c.nPlayers} of the Root (${c.nRoot}): +1 water.`],
    run: (r, c) => (nearRoot(r, c) ? 1 : 0),
  },
  lucas: {
    sArt: "lucas", nAct: 1,
    title: ["Lucas Hart z Spreitebach", "Lucas Hart in Spreitenbach"],
    text: ["Uf em Parkplatz sitzt d Skewb-Leg\u00e4nde Lucas Hart und l\u00f6st en Skewb, schneller als mer luege cha.", "In the car park sits the Skewb legend Lucas Hart, solving a Skewb faster than the eye can follow."],
    challenge: (c) => [`Wenn di schnellst Person under ${c.nB} Sekunde isch, sch\u00e4nkt er eu +2 Wasser.`, `If your fastest solver is under ${c.nB} seconds, he gives you +2 water.`],
    run: (r, c) => (fastUnder(r, c.nB) ? 2 : 0),
  },
  hunzenschwil: {
    sArt: "rast", nAct: 1,
    title: ["Rastst\u00e4tt Hunzeschwil", "Hunzenschwil services"],
    text: ["Friss nid so viel! Wer abrundet, isst weniger.", "Don't eat so much! Whoever rounds down eats less."],
    challenge: () => ["F\u00fcr jede Marokanner +1 Wasser (max. +2).", "+1 water per Marokanner (max +2)."],
    run: (r) => Math.min(2, r.entries.filter((e) => isMarokanner(e.ms)).length),
  },
  oensinge: {
    sArt: "jenkins", nAct: 1,
    title: ["Sch\u00f6n singe z Oensinge", "Singing in Oensingen"],
    text: ["Im Mehrzwecksaal probt en Chor. Am Pult staht Karl Jenkins und hebt de Taktstock: Adiemus.", "A choir rehearses in the village hall. Karl Jenkins stands at the desk and raises his baton: Adiemus."],
    challenge: () => ["Kei Wiise: de Chor haltet de Ton (+1). Mit Wiise: falsche Ton (-1).", "No Wiise: the choir holds the note (+1). Any Wiise: a wrong note (-1)."],
    run: (r) => (wiiseCount(r) > 0 ? -1 : 1),
  },
  koellike: {
    sArt: "koellike", nAct: 1, bQuicksand: true,
    title: ["Kolike z K\u00f6llike", "Colic in K\u00f6lliken"],
    text: ["\u00d6pperem isch schl\u00e4cht. Jetz bloss kei DNF.", "Someone feels sick. No DNF now."],
    challenge: quicksand,
    run: (r) => (sumOf(r.entries) === null ? -1 : 1),
  },
  zofinge: {
    sArt: "nebel", nAct: 1,
    title: ["Wo isch Zofinge?", "Where is Zofingen?"],
    text: ["Zofinge isch so schwierig z finde. Bliibed z\u00e4me, suscht verl\u00fc\u00fcred ihr eu.", "Zofingen is so hard to find. Stay together or you will lose each other."],
    challenge: (c) => [`Langsamsti minus schnellsti Zit h\u00f6chstens ${c.nS} Sekunde: +1 Wasser.`, `Slowest minus fastest at most ${c.nS} seconds: +1 water.`],
    run: (r, c) => {
      const a = r.entries.map((e) => roundedSeconds(e.ms));
      const aSeconds = a.filter((n): n is number => n !== null);
      return aSeconds.length !== a.length ? 0 : Math.max(...aSeconds) - Math.min(...aSeconds) <= c.nS ? 1 : 0;
    },
  },
  muhe: {
    sArt: "muhe", nAct: 1,
    title: ["Muhe", "Muhen"],
    text: ["E Chue muhet z Muhe. Aber d Tankstell isch zue.", "A cow moos in Muhen. But the petrol station is closed."],
    challenge: (c) => [`Average under ${c.nA}: de Tank l\u00e4ngt bis zur n\u00e4chschte. Suscht -${c.nPen} Wasser.`, `Average under ${c.nA}: the tank lasts to the next one. Otherwise -${c.nPen} water.`],
    run: (r, c) => {
      const nAvg = averageOf(r.entries);
      return nAvg !== null && nAvg < c.nA ? 0 : -c.nPen;
    },
  },
  duerrenroth: {
    sArt: "ampel", nAct: 1,
    title: ["Bi Rot dur D\u00fcrrenroth", "Through the red in D\u00fcrrenroth"],
    text: ["D Ampel isch rot. De Balts git Gas.", "The light is red. Balts puts his foot down."],
    challenge: (c) => [`Wenn di schnellst Person under ${c.nB} Sekunde isch, ch\u00f6med ihr devo (+1).`, `If your fastest solver is under ${c.nB} seconds, you get away with it (+1).`],
    run: (r, c) => (fastUnder(r, c.nB) ? 1 : 0),
  },
  gletsch: {
    sArt: "ioannis", nAct: 1,
    title: ["Ioannis z Gletsch", "Ioannis at Gletsch"],
    text: ["Woh\u00e4re wettsch? Nach Gletsch! Det staht de Ioannis Papadopoulos mit Flagge und griechischem Joghurt, sin Bart so lang wie de Gl\u00e4tscher. Er stellt es R\u00e4tsel.", "Where to? Gletsch! There stands Ioannis Papadopoulos with a flag and Greek yoghurt, his beard as long as the glacier. He asks a riddle."],
    challenge: (c) =>
      c.nRoot === null
        ? ["Na kei Root: er strichlet nur sin Bart (+0).", "No Root yet: he just strokes his beard (+0)."]
        : [`Summe h\u00f6chstens ${c.nPlayers} weg vo de Root (${c.nRoot}): +1. Suscht muesch zrugg g\u00e4ge Brugg (-1).`, `Sum within ${c.nPlayers} of the Root (${c.nRoot}): +1. Otherwise back towards Brugg (-1).`],
    run: (r, c) => (c.nRoot === null ? 0 : nearRoot(r, c) ? 1 : -1),
  },
  luzaern: {
    sArt: "luzaern", nAct: 1,
    title: ["S br\u00f6nnt g\u00e4rn z Luz\u00e4rn", "Lucerne likes to burn"],
    text: ["Uf de Holzbrugg schm\u00f6ckts nach Rauch. Schnell dr\u00fcber!", "The wooden bridge smells of smoke. Quick, across!"],
    challenge: hazard,
    run: (r, c) => allOrNothing(r, c, 0),
  },
  schaffhuse: {
    sArt: "schaffhuse", nAct: 1,
    title: ["Schaffhuse-Blues", "Schaffhausen blues"],
    text: ["Am Rhyfall sitzed ihr und l\u00f6nd de Chopf hange. Mach der n\u00fct druus, das isch so im Blues.", "You sit by the Rhine Falls, heads down. Never mind, that is just the blues."],
    challenge: rest,
    run: (r, c) => c.nRest,
  },
  moudi: {
    sArt: "moudi", nAct: 1,
    title: ["Der Moudi geit uf Walliselle", "The tomcat goes to Wallisellen"],
    text: ["Abzelle wie fr\u00fcecher uf em Pauseplatz. Piff, paff, puff: wer isch duss?", "Counting out like in the schoolyard. Piff, paff, puff: who is out?"],
    challenge: (c) => wiiseLimit(c, "isch \u00f6pper duss", "someone is out"),
    run: (r, c) => (wiiseCount(r) <= c.nAllowed ? 0 : -c.nPen),
  },
  rhy: {
    sArt: "rhy", nAct: 2,
    title: ["\u00dcber de Rhy is L\u00e4ndle", "Across the Rhine"],
    text: ["Statt is Wallis gohts in Bregenzerwald. Werum, weiss au niemer.", "Instead of the Valais you end up in the Bregenzerwald. Nobody knows why either."],
    challenge: hazard,
    run: (r, c) => allOrNothing(r, c, 0),
  },
  egg: {
    sArt: "egg", nAct: 2,
    title: ["Samstig z Obig a de Egg", "Saturday night in Egg"],
    text: ["Siebe Gl\u00e4sle, und eis devo isch z viel gsi.", "Seven glasses, and one of them was too many."],
    challenge: (c) => wiiseLimit(c, "isch es Gl\u00e4sle z viel", "one glass too many"),
    run: (r, c) => (wiiseCount(r) <= c.nAllowed ? 0 : -c.nPen),
  },
  rolex: {
    sArt: "rolex", nAct: 2,
    title: ["En letschte Blick uf d Rolex", "A last look at the Rolex"],
    text: ["Eis Aug zue, damit mer d Zw\u00f6lfi gseht. Mitternacht.", "One eye shut so you can see the twelve. Midnight."],
    challenge: () => ["Wenn \u00f6pper gnau 12 Sekunde grundet het: +2 Wasser.", "If anyone rounds to exactly 12 seconds: +2 water."],
    run: (r) => (r.entries.some((e) => roundedSeconds(e.ms) === 12) ? 2 : 0),
  },
  stadl: {
    sArt: "stadl", nAct: 2,
    title: ["Vorem Ch\u00e4sstadl", "Outside the cheese barn"],
    text: ["Duume use und warte. Und warte. Siebe Stund lang.", "Thumb out and wait. And wait. For seven hours."],
    challenge: rest,
    run: (r, c) => c.nRest,
  },
  clio: {
    sArt: "clio", nAct: 2,
    title: ["De rot Clio", "The red Clio"],
    text: ["En d\u00fctsche Koch nimmt eu mit, aber nur bis Mellau. Und mached s F\u00e4nster uf.", "A German cook gives you a lift, but only to Mellau. And open the window."],
    challenge: (c) => [`Mindestens ${c.nNeed} vo eu under ${c.nT} Sekunde: er fahrt eu (+1 Wasser).`, `At least ${c.nNeed} of you under ${c.nT} seconds: he drives you (+1 water).`],
    run: (r, c) => (countUnder(r, c.nT) >= c.nNeed ? 1 : 0),
  },
  mellau: {
    sArt: "mellau", nAct: 2,
    title: ["Vo Mello a z Fuess", "On foot from Mellau"],
    text: ["Under de Kanisfluh staht ihr uf de Strass. Vo da a muesch selber luege.", "Below the Kanisfluh you stand on the road. From here you are on your own."],
    challenge: hazard,
    run: (r, c) => allOrNothing(r, c, 0),
  },
  blaase: {
    sArt: "ach", nAct: 2, bQuicksand: true,
    title: ["Blaase a de F\u00fcess", "Blisters on your feet"],
    text: ["D Ach entlang, Schritt f\u00fcr Schritt. D F\u00fcess t\u00fcend weh.", "Along the river, step by step. Your feet hurt."],
    challenge: quicksand,
    run: (r) => (sumOf(r.entries) === null ? -1 : 1),
  },
};

/** Always part of the journey: the first exit, the three guests, the border, the walk. */
const A_FIXED: readonly SecretKey[] = ["aarau", "lucas", "oensinge", "gletsch", "rhy", "mellau"];
const A_RESTS: readonly SecretKey[] = ["schaffhuse", "stadl"];

export const SECRET_START: StageDef = {
  sArt: "zug", nAct: 1,
  title: ["Mir h\u00e4tte is Wallis s\u00f6lle", "We should have gone to the Valais"],
  text: ["G\u00e4nfer, B\u00e4rner, Z\u00fcrcher, Appiz\u00e4ller: t\u00fc\u00fcf inne sind mer alli Walliseller. De Balts fahrt, s Ziel isch s Wallis. S erschte Schild seit: Walliselle.", "Genevans, Bernese, Zurich folk, Appenzellers: deep down we are all from Wallisellen. Balts drives, the goal is the Valais. The first sign says: Wallisellen."],
  challenge: () => ["Ufw\u00e4rme: eifach mal l\u00f6se.", "Warm-up: just solve."],
  run: () => 0,
};
export const SECRET_END: StageDef = {
  sArt: "schoppernau", nAct: 2,
  title: ["Schoppernau, halbi vieri", "Schoppernau, half past three"],
  text: ["Vo Mello bis ge Schoppernau gloffe, d F\u00fcess t\u00fcend weh. D Mama isch ufgregt, de Papa seit nume: lass si mache.", "Walked from Mellau to Schoppernau, feet aching. Mum is upset, Dad only says: let them be."],
  challenge: () => ["", ""],
  run: () => 0,
};

/** nPicks stages in the songs' order: the fixed ones, a random choice of the others, at least one rest. */
export function secretJourney(random: () => number, nPicks: number): SecretKey[] {
  const aKeys = Object.keys(M_SECRET_EVENTS) as SecretKey[];
  const aOptional = aKeys.filter((k) => !A_FIXED.includes(k));
  for (let i = aOptional.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [aOptional[i], aOptional[j]] = [aOptional[j] as SecretKey, aOptional[i] as SecretKey];
  }
  const aChosen = aOptional.slice(0, Math.max(0, nPicks - A_FIXED.length));
  if (!aChosen.some((k) => A_RESTS.includes(k))) {
    const nDrop = aChosen.findIndex((k) => !A_RESTS.includes(k));
    const rest = A_RESTS[random() < 0.5 ? 0 : 1] as SecretKey;
    if (nDrop >= 0) aChosen[nDrop] = rest;
    else aChosen.push(rest);
  }
  const setKeep = new Set<SecretKey>([...A_FIXED, ...aChosen]);
  return aKeys.filter((k) => setKeep.has(k));
}
