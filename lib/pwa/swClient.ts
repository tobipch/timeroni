/**
 * Service worker registration and update flow (window side).
 * A new version installs in the background and waits; the user sees a banner and
 * the page reloads only after they accept. Never reloads on its own.
 */

export interface UpdateState {
  bUpdateReady: boolean;
}

interface WorkerLike extends EventTarget {
  state: string;
  postMessage(message: unknown): void;
}

interface RegistrationLike extends EventTarget {
  active: WorkerLike | null;
  waiting: WorkerLike | null;
  installing: WorkerLike | null;
  update(): Promise<unknown>;
}

interface ContainerLike extends EventTarget {
  controller: unknown;
  register(sUrl: string, options?: RegistrationOptions): Promise<RegistrationLike>;
}

export interface SwClientDeps {
  container: ContainerLike;
  reload: () => void;
  onError: (sMessage: string) => void;
}

/** Between two looks for a new version: the app comes to the front many times a day. */
export const N_UPDATE_CHECK_MS = 10 * 60_000;

export class SwClient {
  private deps: SwClientDeps;
  private registration: RegistrationLike | null = null;
  private state: UpdateState = { bUpdateReady: false };
  private listeners = new Set<() => void>();
  private bReloadRequested = false;
  private bRegistered = false;
  private nCheckedAt = 0;

  constructor(deps: SwClientDeps) {
    this.deps = deps;
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = (): UpdateState => this.state;

  async register(): Promise<void> {
    if (this.bRegistered) return;
    this.bRegistered = true;
    const { container } = this.deps;
    container.addEventListener("controllerchange", () => {
      // Only reload when the user accepted the update (first installs also fire this event).
      if (this.bReloadRequested) this.deps.reload();
    });
    try {
      const registration = await container.register("/sw.js", { scope: "/", updateViaCache: "none" });
      this.registration = registration;
      // Registering looks for a new version, too.
      this.nCheckedAt = Date.now();
      if (registration.waiting && container.controller) this.setReady();
      registration.addEventListener("updatefound", () => this.watchInstalling(registration, registration.installing));
    } catch (error: unknown) {
      this.deps.onError(`Service worker registration failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /** Looks for a new version (called when the app becomes visible again), at most every N_UPDATE_CHECK_MS. */
  checkForUpdate(): void {
    if (!this.registration || Date.now() - this.nCheckedAt < N_UPDATE_CHECK_MS) return;
    this.nCheckedAt = Date.now();
    this.registration.update().catch((error: unknown) => {
      // Offline or server unreachable: expected, the next check will try again.
      console.info("Update check failed:", error instanceof Error ? error.message : error);
    });
  }

  /** Activates the waiting version; the page reloads once it has taken control. */
  applyUpdate(): void {
    const waiting = this.registration?.waiting;
    if (!waiting) {
      // Another tab accepted the update already: this page only has to load the new version.
      if (this.state.bUpdateReady) this.deps.reload();
      return;
    }
    this.bReloadRequested = true;
    waiting.postMessage({ type: "SKIP_WAITING" });
  }

  private watchInstalling(registration: RegistrationLike, worker: WorkerLike | null): void {
    if (!worker) return;
    let bInstalled = false;
    worker.addEventListener("statechange", () => {
      // An update is waiting only if this worker really waits next to an older active one. A
      // controller alone is not enough: WebKit can report the first install as "installed" after
      // clients.claim() has already made the page controlled.
      const bWaitingUpdate = registration.waiting === worker && registration.active !== null && registration.active !== worker;
      if (worker.state === "installed" && this.deps.container.controller && bWaitingUpdate) this.setReady();
      // "redundant" straight from installing = precaching failed; the app then has no offline mode.
      if (worker.state === "redundant" && !bInstalled) {
        this.deps.onError("Service worker installation failed; offline mode is not available. It is retried on the next visit.");
      }
      if (worker.state === "installed" || worker.state === "activated") bInstalled = true;
    });
  }

  private setReady(): void {
    if (this.state.bUpdateReady) return;
    this.state = { bUpdateReady: true };
    for (const listener of this.listeners) listener();
  }
}
