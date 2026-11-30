import { solveSchema, type Solve } from "./schema";

/**
 * Write-ahead log for solve writes in localStorage. A solve record is written
 * here synchronously before the IndexedDB transaction starts and removed after
 * it committed. If the tab closes mid-transaction or IndexedDB fails, the next
 * start replays the log. localStorage is small, so only in-flight records live here.
 */
export const S_WAL_KEY = "timeroni.wal.v1";

export interface WalReadResult {
  solves: Solve[];
  nInvalid: number;
}

export class SolveWal {
  private storage: Storage | null;

  constructor(storage: Storage | null) {
    this.storage = storage;
  }

  read(): WalReadResult {
    if (!this.storage) return { solves: [], nInvalid: 0 };
    let raw: unknown;
    try {
      raw = JSON.parse(this.storage.getItem(S_WAL_KEY) ?? "[]");
    } catch {
      // A corrupt log cannot be repaired; report it as one invalid entry.
      return { solves: [], nInvalid: 1 };
    }
    if (!Array.isArray(raw)) return { solves: [], nInvalid: 1 };
    const solves: Solve[] = [];
    let nInvalid = 0;
    for (const item of raw) {
      const parsed = solveSchema.safeParse(item);
      if (parsed.success) solves.push(parsed.data);
      else nInvalid++;
    }
    return { solves, nInvalid };
  }

  /** Adds or replaces records. Returns false if localStorage is unavailable or full. */
  put(aRecords: readonly Solve[]): boolean {
    if (!this.storage) return false;
    const mById = new Map(this.read().solves.map((s) => [s.id, s]));
    for (const record of aRecords) mById.set(record.id, record);
    return this.write([...mById.values()]);
  }

  /** Removes records whose committed version is at least as new as the logged one. */
  remove(aCommitted: readonly Solve[]): void {
    if (!this.storage) return;
    const mCommitted = new Map(aCommitted.map((s) => [s.id, s.updatedAt]));
    const { solves } = this.read();
    const aRest = solves.filter((s) => {
      const nCommitted = mCommitted.get(s.id);
      return nCommitted === undefined || s.updatedAt > nCommitted;
    });
    if (aRest.length !== solves.length) this.write(aRest);
  }

  clear(): void {
    this.storage?.removeItem(S_WAL_KEY);
  }

  private write(aSolves: readonly Solve[]): boolean {
    if (!this.storage) return false;
    try {
      if (aSolves.length === 0) this.storage.removeItem(S_WAL_KEY);
      else this.storage.setItem(S_WAL_KEY, JSON.stringify(aSolves));
      return true;
    } catch {
      // Quota exceeded or storage disabled; the in-memory pending queue still holds the data.
      return false;
    }
  }
}
