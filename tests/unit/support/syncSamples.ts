import { cpSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Solve } from "@/lib/db/schema";

/** Deterministic pseudo random numbers (mulberry32), so measurements are reproducible. */
export function seededRandom(nSeed: number): () => number {
  let n = nSeed >>> 0;
  return () => {
    n = (n + 0x6d2b79f5) >>> 0;
    let t = n;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function uuid(rand: () => number): string {
  const sHex = Array.from({ length: 32 }, () => Math.floor(rand() * 16).toString(16)).join("");
  return `${sHex.slice(0, 8)}-${sHex.slice(8, 12)}-4${sHex.slice(13, 16)}-8${sHex.slice(17, 20)}-${sHex.slice(20, 32)}`;
}

const A_FACES = ["R", "L", "U", "D", "F", "B"];
const A_SUFFIX = ["", "'", "2"];

/** Random-move scramble in WCA notation: nWidth 1 = outer turns, 2 = also Rw, 3 = also 3Rw. */
function cubeScramble(rand: () => number, nMoves: number, nWidth: number): string {
  const aMoves: string[] = [];
  let sLast = "";
  while (aMoves.length < nMoves) {
    const sFace = A_FACES[Math.floor(rand() * 6)] as string;
    if (sFace === sLast) continue;
    sLast = sFace;
    const nW = 1 + Math.floor(rand() * nWidth);
    const sMove = nW === 1 ? sFace : nW === 2 ? `${sFace}w` : `${nW}${sFace}w`;
    aMoves.push(sMove + (A_SUFFIX[Math.floor(rand() * 3)] as string));
  }
  return aMoves.join(" ");
}

/** Megaminx (Pochmann): 7 lines of 10 R++/D-- moves and a U or U', separated by newlines. */
function megaminxScramble(rand: () => number): string {
  return Array.from({ length: 7 }, () => {
    const aLine = Array.from({ length: 10 }, (_, i) => `${i % 2 === 0 ? "R" : "D"}${rand() < 0.5 ? "++" : "--"}`);
    aLine.push(rand() < 0.5 ? "U" : "U'");
    return aLine.join(" ");
  }).join("\n");
}

const A_COMMENTS = ["nice", "lockup on the last layer", "pb!", "forgot parity", "good memo, slow exec"];

/**
 * A realistic mix of solves: 3x3 40 %, 3BLD with memo / exec phases 20 %, megaminx 10 %, 5x5 10 %,
 * 6x6 and 7x7 5 % each, 4x4 10 %; about 15 % with a comment, a few edited later, some penalties.
 */
export function sampleSolves(nCount: number, nSeed = 1): Solve[] {
  const rand = seededRandom(nSeed);
  const aSessions = Array.from({ length: 6 }, () => uuid(rand));
  let nTime = 1_790_000_000_000;
  return Array.from({ length: nCount }, (_, i): Solve => {
    const r = rand();
    nTime += 20_000 + Math.floor(rand() * 60_000);
    const base = { id: uuid(rand), penalty: (rand() < 0.05 ? "plus2" : rand() < 0.05 ? "dnf" : "none") as Solve["penalty"], createdAt: nTime, deleted: false };
    const nEdited = rand() < 0.1 ? nTime + Math.floor(rand() * 1e6) : nTime;
    const comment = rand() < 0.15 ? { comment: A_COMMENTS[i % A_COMMENTS.length] as string } : {};
    let solve: Omit<Solve, "id" | "penalty" | "createdAt" | "deleted" | "updatedAt">;
    if (r < 0.4) solve = { sessionId: aSessions[0] as string, event: "333", timeMs: 8000 + Math.floor(rand() * 8000), scramble: cubeScramble(rand, 20, 1) };
    else if (r < 0.6) {
      const nTotal = 40_000 + Math.floor(rand() * 60_000);
      const nMemo = Math.floor(nTotal * (0.3 + rand() * 0.2));
      solve = { sessionId: aSessions[1] as string, event: "333bf", timeMs: nTotal, phasesMs: [nMemo, nTotal], scramble: `${cubeScramble(rand, 20, 1)} Rw Uw'` };
    } else if (r < 0.7) solve = { sessionId: aSessions[2] as string, event: "minx", timeMs: 50_000 + Math.floor(rand() * 30_000), scramble: megaminxScramble(rand) };
    else if (r < 0.8) solve = { sessionId: aSessions[3] as string, event: "555", timeMs: 60_000 + Math.floor(rand() * 30_000), scramble: cubeScramble(rand, 60, 2) };
    else if (r < 0.85) solve = { sessionId: aSessions[4] as string, event: "666", timeMs: 120_000 + Math.floor(rand() * 40_000), scramble: cubeScramble(rand, 80, 3) };
    else if (r < 0.9) solve = { sessionId: aSessions[5] as string, event: "777", timeMs: 180_000 + Math.floor(rand() * 60_000), scramble: cubeScramble(rand, 100, 3) };
    else solve = { sessionId: aSessions[0] as string, event: "444", timeMs: 30_000 + Math.floor(rand() * 20_000), scramble: cubeScramble(rand, 40, 2) };
    return { ...base, ...solve, ...comment, updatedAt: nEdited };
  });
}
/** A migrations folder with only the first migration (the database as it was before 0001). */
export function initOnlyFolder(): string {
  const sDir = mkdtempSync(join(tmpdir(), "timeroni-mig-"));
  cpSync("drizzle", sDir, { recursive: true });
  const journal = JSON.parse(readFileSync(join(sDir, "meta/_journal.json"), "utf8")) as { entries: { tag: string }[] };
  journal.entries = journal.entries.filter((e) => e.tag === "0000_init");
  writeFileSync(join(sDir, "meta/_journal.json"), JSON.stringify(journal));
  return sDir;
}

