import { N_STOCK, type ScrambleStash } from "./scrambleStash";

/**
 * Holds the current scramble and one prefetched next scramble per event.
 * Generation can be paused (during a solve); prefetching resumes afterwards.
 * With a stash the prefetched scrambles also survive the page: the next start (or event) shows one at once. It
 * is filled up to N_STOCK, so skipping scrambles or restarting twice in a row does not wait for the search.
 * The shown scramble survives it too: it stays until it is solved or skipped (advance).
 * Failures are shown and retried automatically with growing delays.
 */

export type ScrambleSlot =
  | { status: "loading"; eventId: string }
  | { status: "ready"; eventId: string; scramble: string }
  | { status: "error"; eventId: string; message: string };

type Generate = (eventId: string) => Promise<string>;

interface Prefetch {
  promise: Promise<string>;
  value: string | null;
  /** advance() waits for it already: it is shown next and must not go into the stash. */
  bTaken: boolean;
  /** The stash holds the value (another tab may have taken it since). */
  bStashed: boolean;
}

/** Pause between two searches for the stock: only the next scramble is urgent, the timer in use comes first. */
const N_REFILL_DELAY_MS = 3000;

export const A_RETRY_DELAYS_MS = [1000, 3000, 10000] as const;

export class ScrambleQueue {
  private generate: Generate;
  private schedule: (fn: () => void, nMs: number) => unknown;
  private stash: ScrambleStash | null;
  private eventId: string;
  private current: ScrambleSlot;
  private prefetch: Prefetch | null = null;
  private nToken = 0;
  private nRetry = 0;
  private bPaused = false;
  private bRefillPlanned = false;
  /** Queue keys that get one scramble in advance once the shown event's stock is full. */
  private aReserve: readonly string[] = [];
  private bReserveBusy = false;
  private listeners = new Set<() => void>();

  // Wrapped: called as this.schedule(), a bare setTimeout would get the queue as `this`, which Safari rejects.
  constructor(generate: Generate, eventId: string, schedule: (fn: () => void, nMs: number) => unknown = (fn, nMs) => setTimeout(fn, nMs), stash: ScrambleStash | null = null) {
    this.generate = generate;
    this.stash = stash;
    this.schedule = schedule;
    this.eventId = eventId;
    this.current = { status: "loading", eventId };
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = (): ScrambleSlot => this.current;

  /** Starts generating for the configured event (call once on mount). */
  start(): void {
    this.load(null);
  }

  /** Switches the event; also starts the queue if it has not loaded anything yet. */
  setEvent(eventId: string): void {
    if (eventId === this.eventId && this.nToken > 0 && this.current.status !== "error") return;
    this.eventId = eventId;
    this.prefetch = null;
    const sShown = this.stash?.shown(eventId) ?? null;
    if (sShown !== null) this.show(sShown);
    else this.load(null);
  }

  /** Moves to the next scramble (after a solve). */
  advance(): void {
    const prefetch = this.prefetch;
    this.prefetch = null;
    // Used, even if the app is closed before the next one is there.
    this.stash?.setShown(this.eventId, null);
    this.load(prefetch);
  }

  /** Shows this scramble now (Time Detail's "Redo scramble"); the prefetched next one stays. */
  show(sScramble: string): void {
    this.nToken++;
    this.nRetry = 0;
    this.setCurrent({ status: "ready", eventId: this.eventId, scramble: sScramble });
    this.maybePrefetch();
  }

  /** Manual retry after an error. */
  retry(): void {
    if (this.current.status !== "error") return;
    this.nRetry = 0;
    this.load(null);
  }

  /** Keys (other sessions) whose first scramble should not wait for the search; each is tried once. */
  setReserve(aKeys: readonly string[]): void {
    this.aReserve = aKeys;
    this.maybePrefetch();
  }

  pause(): void {
    this.bPaused = true;
  }

  resume(): void {
    this.bPaused = false;
    this.maybePrefetch();
  }

  private setCurrent(slot: ScrambleSlot): void {
    this.current = slot;
    if (slot.status === "ready") this.stash?.setShown(slot.eventId, slot.scramble);
    for (const listener of this.listeners) listener();
  }

  private load(prefetch: Prefetch | null): void {
    const nToken = ++this.nToken;
    const sEventId = this.eventId;
    const bPending = prefetch !== null && prefetch.value === null;
    // From the stash even when the value is known here: another tab may have used it since. While the next one
    // is still being made, the one prepared on the last visit (if any) comes first.
    const sReady = prefetch && !bPending && !prefetch.bStashed ? prefetch.value : (this.stash?.take(sEventId) ?? null);
    if (sReady !== null) {
      this.nRetry = 0;
      // Its scramble goes into the stock.
      if (bPending) this.prefetch = prefetch;
      this.setCurrent({ status: "ready", eventId: sEventId, scramble: sReady });
      this.maybePrefetch();
      return;
    }
    this.setCurrent({ status: "loading", eventId: sEventId });
    if (bPending) prefetch.bTaken = true;
    const promise = bPending ? prefetch.promise : this.generate(sEventId);
    promise.then(
      (sScramble) => {
        if (nToken !== this.nToken) return;
        this.nRetry = 0;
        this.setCurrent({ status: "ready", eventId: sEventId, scramble: sScramble });
        this.maybePrefetch();
      },
      (error: unknown) => {
        if (nToken !== this.nToken) return;
        const sMessage = error instanceof Error ? error.message : String(error);
        this.setCurrent({ status: "error", eventId: sEventId, message: sMessage });
        const nDelay = A_RETRY_DELAYS_MS[this.nRetry];
        if (nDelay === undefined) return;
        this.nRetry++;
        this.schedule(() => {
          if (nToken === this.nToken) this.load(null);
        }, nDelay);
      },
    );
  }

  /** The next key of the reserve without a scramble to start with. */
  private takeReserveKey(): string | null {
    const { stash } = this;
    const sKey = stash ? this.aReserve.find((s) => s !== this.eventId && stash.count(s) === 0 && stash.shown(s) === null) : undefined;
    // Not again if it fails or cannot be stored: that would search forever.
    if (sKey !== undefined) this.aReserve = this.aReserve.filter((s) => s !== sKey);
    return sKey ?? null;
  }

  private async prepareReserve(sKey: string): Promise<void> {
    this.bReserveBusy = true;
    try {
      this.stash?.put(sKey, await this.generate(sKey));
    } catch {
      // Only a head start: opening that session searches again and reports a failure.
    }
    this.bReserveBusy = false;
    this.maybePrefetch();
  }

  /**
   * Fills the stock one search at a time, with pauses (without a stash the one prefetched scramble is enough),
   * then the reserve.
   */
  private planRefill(): void {
    if (this.bRefillPlanned || this.bReserveBusy || !this.prefetch?.bStashed) return;
    const bFull = (this.stash?.count(this.eventId) ?? N_STOCK) >= N_STOCK;
    if (bFull && this.aReserve.length === 0) return;
    this.bRefillPlanned = true;
    this.schedule(() => {
      this.bRefillPlanned = false;
      // Used, switched or paused meanwhile: advance(), setEvent() and resume() search and plan again.
      if (this.bPaused || !this.prefetch?.bStashed) return;
      if ((this.stash?.count(this.eventId) ?? N_STOCK) >= N_STOCK) {
        const sKey = this.takeReserveKey();
        if (sKey !== null) void this.prepareReserve(sKey);
        else this.aReserve = [];
        return;
      }
      this.prefetch = null;
      this.maybePrefetch();
    }, N_REFILL_DELAY_MS);
  }

  private maybePrefetch(): void {
    if (this.bPaused || this.current.status !== "ready") return;
    const sEventId = this.eventId;
    if (this.prefetch) {
      this.planRefill();
      return;
    }
    const prefetch: Prefetch = { promise: this.generate(sEventId), value: null, bTaken: false, bStashed: false };
    this.prefetch = prefetch;
    prefetch.promise.then(
      (sScramble) => {
        prefetch.value = sScramble;
        // Also after a switch to another event: it is ready when the user comes back.
        if (!prefetch.bTaken && this.stash) prefetch.bStashed = this.stash.put(sEventId, sScramble);
        if (this.prefetch === prefetch) this.maybePrefetch();
      },
      () => {
        // A failed prefetch is dropped; advance() then generates (and reports) afresh.
        if (this.prefetch === prefetch) this.prefetch = null;
      },
    );
  }
}
