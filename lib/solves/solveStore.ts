import type { Penalty } from "@/lib/timer/time";

export interface Solve {
  id: string;
  timeMs: number;
  penalty: Penalty;
  scramble: string;
  event: string;
  comment?: string;
  createdAt: number;
  updatedAt: number;
  deleted: boolean;
}

export type NewSolve = Pick<Solve, "timeMs" | "penalty" | "scramble" | "event">;

/**
 * Phase 1: in-memory store behind a small interface. Phase 2 replaces the
 * implementation with Dexie (IndexedDB) without changing the UI.
 */
export class SolveStore {
  private solves: Solve[] = [];
  private visible: readonly Solve[] = [];
  private listeners = new Set<() => void>();
  private now: () => number;
  private createId: () => string;

  constructor(now: () => number = Date.now, createId: () => string = () => crypto.randomUUID()) {
    this.now = now;
    this.createId = createId;
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  /** Non-deleted solves, newest first. Stable reference between changes. */
  getSnapshot = (): readonly Solve[] => this.visible;

  get(id: string): Solve | undefined {
    return this.solves.find((s) => s.id === id);
  }

  add(input: NewSolve): Solve {
    const nNow = this.now();
    const solve: Solve = { ...input, id: this.createId(), createdAt: nNow, updatedAt: nNow, deleted: false };
    this.solves.push(solve);
    this.emit();
    return solve;
  }

  setPenalty(id: string, penalty: Penalty): void {
    this.patch(id, { penalty });
  }

  setComment(id: string, sComment: string): void {
    const sTrimmed = sComment.trim();
    this.patch(id, { comment: sTrimmed === "" ? undefined : sTrimmed });
  }

  /** Soft delete; restore() undoes it. */
  remove(id: string): void {
    this.patch(id, { deleted: true });
  }

  restore(id: string): void {
    this.patch(id, { deleted: false });
  }

  private patch(id: string, patch: Partial<Solve>): void {
    const nIndex = this.solves.findIndex((s) => s.id === id);
    const existing = this.solves[nIndex];
    if (!existing) return;
    this.solves[nIndex] = { ...existing, ...patch, updatedAt: this.now() };
    this.emit();
  }

  private emit(): void {
    this.visible = this.solves.filter((s) => !s.deleted).reverse();
    for (const listener of this.listeners) listener();
  }
}
