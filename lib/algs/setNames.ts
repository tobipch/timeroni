/** Alg Trainer set names, apart from the case data so the Tools list can show them without loading the sets. */
export const M_ALG_SET_NAMES = {
  pll: "PLL",
  oll: "OLL",
  coll: "COLL",
  zbll: "ZBLL",
  cmll: "CMLL",
  cll: "CLL",
  eg1: "EG-1",
  eg2: "EG-2",
  l4e: "L4E",
  skns: "NS",
  skeg2: "EG2",
  l2e: "L2E",
  tcp: "TCP",
  sq1eo: "EO",
  sq1cp: "CP",
  sq1ep: "EP",
  sq1pbl: "PBL",
  bldc: "Corner comms",
  blde: "Edge comms",
  orozco: "Orozco",
  m2: "M2",
  bldpar: "Parities",
} as const;

/** Square-1 PBL, the cases chosen at the start: the sheet says to learn these first. */
export const S_SQ1PBL_FIRST = "Up to 5 slices";

/*
 * One Handed (user request 2026-12-20): the 3x3 sets with the same cases and algorithms, trained under their
 * own key ("ohpll") so OH times and chosen cases stay apart from the two-handed ones.
 */
export const S_OH_PREFIX = "oh";

/** The set a training key uses: "ohpll" -> "pll". */
export function baseSetId(sKey: string): string {
  return sKey.startsWith(S_OH_PREFIX) ? sKey.slice(S_OH_PREFIX.length) : sKey;
}

/** "PLL", "OH PLL". */
export function trainSetName(sKey: string): string {
  const sBase = baseSetId(sKey);
  const sName = (M_ALG_SET_NAMES as Record<string, string>)[sBase] ?? sBase.toUpperCase();
  return sKey === sBase ? sName : `OH ${sName}`;
}
