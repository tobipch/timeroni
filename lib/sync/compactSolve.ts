import type { Solve } from "@/lib/db/schema";

/**
 * Compact storage format of a solve on the sync server (user request: more solves per GB). Lossless:
 * decodeSolve(encodeSolve(s), envelope) equals s for every valid solve.
 *  - id, updatedAt and deleted are not stored: they are columns of sync_records (the envelope).
 *  - short keys: s session, t time, p penalty (1 = +2, 2 = DNF; omitted = none), e event (omitted =
 *    "333"), q token-coded scramble or x plain scramble (both omitted = ""), c comment, h phases
 *    without the last one (it equals t; H = full list when it does not), r comp sim round,
 *    d = updatedAt - createdAt (omitted = 0), y scramble type (omitted = WCA), m MultiBLD [solved, attempted].
 *  - uuids as 22 base64url characters (other strings stay as they are).
 * Legacy rows (the full Solve object) are recognised by their "timeMs" key.
 */
export interface CompactSolve {
  s: string;
  t: number;
  p?: 1 | 2;
  e?: string;
  q?: string;
  x?: string;
  c?: string;
  h?: number[];
  H?: number[];
  r?: string;
  d?: number;
  /** Scramble type id (none = WCA). */
  y?: string;
  /** MultiBLD: [solved, attempted]. */
  m?: [number, number];
}

export interface SolveEnvelope {
  id: string;
  updatedAt: number;
  deleted: boolean;
}

// ---------- uuid ----------

const RE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const S_B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

/** Lower-case uuid -> 22 base64url characters; anything else unchanged (never 22 characters without "-"). */
export function packUuid(sId: string): string {
  if (!RE_UUID.test(sId)) return sId;
  const sHex = sId.replace(/-/g, "");
  let sOut = "";
  // 128 bits = 21 groups of 6 bits + 2 bits.
  let nBits = 0;
  let nBuffer = 0;
  for (const ch of sHex) {
    nBuffer = (nBuffer << 4) | parseInt(ch, 16);
    nBits += 4;
    while (nBits >= 6) {
      nBits -= 6;
      sOut += S_B64[(nBuffer >> nBits) & 63];
    }
  }
  return sOut + S_B64[(nBuffer << (6 - nBits)) & 63];
}

export function unpackUuid(sPacked: string): string {
  if (!/^[A-Za-z0-9_-]{22}$/.test(sPacked)) return sPacked;
  let sHex = "";
  let nBits = 0;
  let nBuffer = 0;
  for (const ch of sPacked) {
    nBuffer = ((nBuffer << 6) | S_B64.indexOf(ch)) & 0xffff;
    nBits += 6;
    while (nBits >= 4 && sHex.length < 32) {
      nBits -= 4;
      sHex += ((nBuffer >> nBits) & 15).toString(16);
    }
  }
  return `${sHex.slice(0, 8)}-${sHex.slice(8, 12)}-${sHex.slice(12, 16)}-${sHex.slice(16, 20)}-${sHex.slice(20)}`;
}

// ---------- scramble ----------

/**
 * Move tokens of WCA notation, one character each. The order is part of the stored format (also in the
 * SQL migration 0001): only ever append. NxN faces with ', 2 and the w / 3..w wide forms, rotations,
 * megaminx R++ R-- D++ D--, pyraminx tips.
 */
export const A_SCRAMBLE_TOKENS: readonly string[] = (() => {
  const aFaces = ["R", "L", "U", "D", "F", "B"];
  const aSuffixes = ["", "'", "2"];
  const aTokens: string[] = [];
  for (const sPrefix of ["", "w", "3w"]) {
    for (const sFace of aFaces) {
      const sBase = sPrefix === "" ? sFace : sPrefix === "w" ? `${sFace}w` : `3${sFace}w`;
      for (const sSuffix of aSuffixes) aTokens.push(sBase + sSuffix);
    }
  }
  for (const sAxis of ["x", "y", "z"]) for (const sSuffix of aSuffixes) aTokens.push(sAxis + sSuffix);
  aTokens.push("R++", "R--", "D++", "D--");
  for (const sTip of ["r", "l", "u", "b"]) aTokens.push(sTip, `${sTip}'`);
  return aTokens;
})();

/** Printable ASCII without '"' and '\' (no escaping anywhere); the last one marks a line break. */
export const S_TOKEN_CHARS = "!#$%&'()*+,-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[]^_`abcdefghijklmnopqrstuvwxyz{|}";
export const S_NEWLINE_CHAR = "~";

const M_TOKEN_CHAR = new Map(A_SCRAMBLE_TOKENS.map((sToken, i) => [sToken, S_TOKEN_CHARS[i] as string]));
const M_CHAR_TOKEN = new Map(A_SCRAMBLE_TOKENS.map((sToken, i) => [S_TOKEN_CHARS[i] as string, sToken]));

export function decodeScramble(sCode: string): string {
  let sOut = "";
  let sSeparator = " ";
  for (const ch of sCode) {
    if (ch === S_NEWLINE_CHAR) {
      sSeparator = "\n";
      continue;
    }
    if (sOut !== "") sOut += sSeparator;
    sOut += M_CHAR_TOKEN.get(ch) ?? "";
    sSeparator = " ";
  }
  return sOut;
}

/** One character per move (moves separated by single spaces or line breaks); null when that is not lossless. */
export function encodeScramble(sScramble: string): string | null {
  if (sScramble === "") return null;
  let sCode = "";
  for (const sPart of sScramble.split(/( |\n)/)) {
    if (sPart === " ") continue;
    if (sPart === "\n") {
      sCode += S_NEWLINE_CHAR;
      continue;
    }
    const ch = M_TOKEN_CHAR.get(sPart);
    if (ch === undefined) return null;
    sCode += ch;
  }
  return decodeScramble(sCode) === sScramble ? sCode : null;
}

// ---------- solve ----------

export function isCompactSolve(data: unknown): data is CompactSolve {
  return typeof data === "object" && data !== null && "t" in data && !("timeMs" in data);
}

export function encodeSolve(solve: Solve): CompactSolve {
  const compact: CompactSolve = { s: packUuid(solve.sessionId), t: solve.timeMs };
  if (solve.penalty !== "none") compact.p = solve.penalty === "plus2" ? 1 : 2;
  if (solve.event !== "333") compact.e = solve.event;
  if (solve.scramble !== "") {
    const sCode = encodeScramble(solve.scramble);
    if (sCode !== null) compact.q = sCode;
    else compact.x = solve.scramble;
  }
  if (solve.comment !== undefined) compact.c = solve.comment;
  if (solve.phasesMs !== undefined) {
    if (solve.phasesMs.at(-1) === solve.timeMs && solve.phasesMs.length > 1) compact.h = solve.phasesMs.slice(0, -1);
    else compact.H = [...solve.phasesMs];
  }
  if (solve.roundId !== undefined) compact.r = packUuid(solve.roundId);
  if (solve.updatedAt !== solve.createdAt) compact.d = solve.updatedAt - solve.createdAt;
  if (solve.scrambleType !== undefined) compact.y = solve.scrambleType;
  if (solve.multi !== undefined) compact.m = [solve.multi.solved, solve.multi.attempted];
  return compact;
}

/** The full solve again (not validated: callers validate with solveSchema as for any wire record). */
export function decodeSolve(compact: CompactSolve, envelope: SolveEnvelope): Solve {
  const solve: Solve = {
    id: envelope.id,
    sessionId: unpackUuid(compact.s),
    timeMs: compact.t,
    penalty: compact.p === 1 ? "plus2" : compact.p === 2 ? "dnf" : "none",
    scramble: compact.q !== undefined ? decodeScramble(compact.q) : (compact.x ?? ""),
    event: (compact.e ?? "333") as Solve["event"],
    createdAt: envelope.updatedAt - (compact.d ?? 0),
    updatedAt: envelope.updatedAt,
    deleted: envelope.deleted,
  };
  if (compact.h !== undefined) solve.phasesMs = [...compact.h, compact.t];
  else if (compact.H !== undefined) solve.phasesMs = [...compact.H];
  if (compact.c !== undefined) solve.comment = compact.c;
  if (compact.r !== undefined) solve.roundId = unpackUuid(compact.r);
  if (compact.y !== undefined) solve.scrambleType = compact.y;
  if (compact.m !== undefined) solve.multi = { solved: compact.m[0], attempted: compact.m[1] };
  return solve;
}
