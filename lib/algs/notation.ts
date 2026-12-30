/*
 * Commutator notation (3BLD sets): "U': [R' D R, U']" is U' (R' D R) U' (R' D' R) U U. A colon sets up, a comma is
 * the commutator, brackets group, a dot or space puts parts one after the other.
 */

const invertMoves = (a: readonly string[]): string[] => a.map((s) => (s.endsWith("'") ? s.slice(0, -1) : s.endsWith("2") ? s : `${s}'`)).reverse();

const M_AXIS: Record<string, string> = Object.fromEntries(["RLMrlx", "UDEudy", "FBSfbz"].flatMap((s) => [...s].map((c) => [c, s])));

/** Joins turns of the same layer, also across a turn of a layer beside it (R L R' is L). */
export function simplifyMoves(aMoves: readonly string[]): string[] {
  const aOut: { sLayer: string; n: number }[] = [];
  for (const sMove of aMoves) {
    const sLayer = sMove.replace(/[2']/g, "");
    const n = sMove.endsWith("'") ? 3 : sMove.endsWith("2") ? 2 : 1;
    let i = aOut.length - 1;
    while (i >= 0 && aOut[i]?.sLayer !== sLayer && M_AXIS[aOut[i]?.sLayer[0] ?? ""] === M_AXIS[sLayer[0] as string]) i--;
    const same = aOut[i];
    if (same?.sLayer !== sLayer) aOut.push({ sLayer, n });
    else {
      same.n = (same.n + n) % 4;
      if (same.n === 0) aOut.splice(i, 1);
    }
  }
  return aOut.map(({ sLayer, n }) => `${sLayer}${n === 1 ? "" : n === 2 ? "2" : "'"}`);
}

/** The turns of an algorithm written with or without commutators, or the first part that is not one. */
export function expandAlg(sAlg: string): { sMoves: string } | { sBad: string } {
  const s = sAlg.replace(/[\u2018\u2019]/g, "'");
  let n = 0;
  let sBad: string | null = null;
  const chain = (): string[] => {
    const aOut: string[] = [];
    while (n < s.length && sBad === null) {
      const c = s[n] as string;
      if (c === " " || c === ".") n++;
      else if (c === "[" || c === "(") {
        n++;
        aOut.push(...expression());
        if (s[n] !== (c === "[" ? "]" : ")")) sBad ??= c;
        n++;
      } else if (":,])".includes(c)) break;
      else {
        const m = /^[URFDLBurfdlbMESxyz]w?(2'|2|')?/.exec(s.slice(n));
        if (!m) sBad = /^\S+/.exec(s.slice(n))?.[0] ?? c;
        else {
          aOut.push(m[0].replace("2'", "2"));
          n += m[0].length;
        }
      }
    }
    return aOut;
  };
  const expression = (): string[] => {
    const a = chain();
    const c = s[n];
    if (sBad !== null || (c !== ":" && c !== ",")) return a;
    n++;
    const b = expression();
    return c === ":" ? [...a, ...b, ...invertMoves(a)] : [...a, ...b, ...invertMoves(a), ...invertMoves(b)];
  };
  const aMoves = expression();
  if (sBad === null && n < s.length) sBad = s[n] as string;
  return sBad === null ? { sMoves: simplifyMoves(aMoves).join(" ") } : { sBad };
}
