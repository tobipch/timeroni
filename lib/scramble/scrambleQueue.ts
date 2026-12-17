/**
 * Holds the current scramble and one prefetched next scramble per event.
 * Generation can be paused (during a solve); prefetching resumes afterwards.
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
}

export const A_RETRY_DELAYS_MS = [1000, 3000, 10000] as const;

export class ScrambleQueue {
  private generate: Generate;
  private schedule: (fn: () => void, nMs: number) => unknown;
  private eventId: string;
  private current: ScrambleSlot;
  private prefetch: Prefetch | null = null;
  private nToken = 0;
  private nRetry = 0;
  private bPaused = false;
  private listeners = new Set<() => void>();

  // Wrapped: called as this.schedule(), a bare setTimeout would get the queue as `this`, which Safari rejects.
  constructor(generate: Generate, eventId: string, schedule: (fn: () => void, nMs: number) => unknown = (fn, nMs) => setTimeout(fn, nMs)) {
    this.generate = generate;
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
    this.load(null);
  }

  /** Moves to the next scramble (after a solve). */
  advance(): void {
    const prefetch = this.prefetch;
    this.prefetch = null;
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

  pause(): void {
    this.bPaused = true;
  }

  resume(): void {
    this.bPaused = false;
    this.maybePrefetch();
  }

  private setCurrent(slot: ScrambleSlot): void {
    this.current = slot;
    for (const listener of this.listeners) listener();
  }

  private load(prefetch: Prefetch | null): void {
    const nToken = ++this.nToken;
    const sEventId = this.eventId;
    if (prefetch?.value != null) {
      this.nRetry = 0;
      this.setCurrent({ status: "ready", eventId: sEventId, scramble: prefetch.value });
      this.maybePrefetch();
      return;
    }
    this.setCurrent({ status: "loading", eventId: sEventId });
    const promise = prefetch ? prefetch.promise : this.generate(sEventId);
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

  private maybePrefetch(): void {
    if (this.bPaused || this.prefetch || this.current.status !== "ready") return;
    const sEventId = this.eventId;
    const prefetch: Prefetch = { promise: this.generate(sEventId), value: null };
    this.prefetch = prefetch;
    prefetch.promise.then(
      (sScramble) => {
        prefetch.value = sScramble;
      },
      () => {
        // A failed prefetch is dropped; advance() then generates (and reports) afresh.
        if (this.prefetch === prefetch) this.prefetch = null;
      },
    );
  }
}
