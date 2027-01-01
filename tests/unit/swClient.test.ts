import { describe, expect, it, vi } from "vitest";
import { N_UPDATE_CHECK_MS, SwClient } from "@/lib/pwa/swClient";

class FakeWorker extends EventTarget {
  state = "installing";
  postMessage = vi.fn();
  setState(sState: string) {
    this.state = sState;
    this.dispatchEvent(new Event("statechange"));
  }
}

class FakeRegistration extends EventTarget {
  active: FakeWorker | null = null;
  waiting: FakeWorker | null = null;
  installing: FakeWorker | null = null;
  update = vi.fn(async () => undefined);
}

class FakeContainer extends EventTarget {
  controller: unknown = null;
  registration = new FakeRegistration();
  register = vi.fn(async () => this.registration);
}

function setup(bControlled: boolean) {
  const container = new FakeContainer();
  container.controller = bControlled ? {} : null;
  const reload = vi.fn();
  const onError = vi.fn();
  const client = new SwClient({ container, reload, onError });
  return { container, reload, onError, client };
}

describe("SwClient", () => {
  it("first install: no update banner, no reload", async () => {
    const { container, client, reload } = setup(false);
    await client.register();
    const worker = new FakeWorker();
    container.registration.installing = worker;
    container.registration.dispatchEvent(new Event("updatefound"));
    worker.setState("installed");
    expect(client.getSnapshot().bUpdateReady).toBe(false);
    container.dispatchEvent(new Event("controllerchange"));
    expect(reload).not.toHaveBeenCalled();
  });

  it("an installed update waits until the user accepts, then reloads once in control", async () => {
    const { container, client, reload } = setup(true);
    const listener = vi.fn();
    client.subscribe(listener);
    await client.register();
    expect(container.register).toHaveBeenCalledWith("/sw.js", { scope: "/", updateViaCache: "none" });
    const worker = new FakeWorker();
    container.registration.installing = worker;
    container.registration.dispatchEvent(new Event("updatefound"));
    worker.setState("installing");
    expect(client.getSnapshot().bUpdateReady).toBe(false);
    // As in the spec, the registration lists the worker as waiting before its state becomes "installed".
    container.registration.active = new FakeWorker();
    container.registration.waiting = worker;
    worker.setState("installed");
    expect(client.getSnapshot().bUpdateReady).toBe(true);
    worker.setState("installed");
    expect(listener).toHaveBeenCalledTimes(1);

    container.registration.waiting = worker;
    client.applyUpdate();
    expect(worker.postMessage).toHaveBeenCalledWith({ type: "SKIP_WAITING" });
    expect(reload).not.toHaveBeenCalled();
    container.dispatchEvent(new Event("controllerchange"));
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("a first install reported as installed while already controlled shows no banner (WebKit)", async () => {
    const { container, client } = setup(true);
    await client.register();
    const worker = new FakeWorker();
    container.registration.installing = worker;
    container.registration.dispatchEvent(new Event("updatefound"));
    // No older active worker, or the worker is already the active one: not an update.
    worker.setState("installed");
    container.registration.active = worker;
    worker.setState("installed");
    expect(client.getSnapshot().bUpdateReady).toBe(false);
  });

  it("detects a worker that was already waiting at page load", async () => {
    const { container, client } = setup(true);
    container.registration.waiting = new FakeWorker();
    await client.register();
    await client.register(); // idempotent
    expect(container.register).toHaveBeenCalledTimes(1);
    expect(client.getSnapshot().bUpdateReady).toBe(true);
  });

  it("reloads when another tab has activated the update already", async () => {
    const { container, client, reload } = setup(true);
    container.registration.waiting = new FakeWorker();
    await client.register();
    container.registration.waiting = null;
    container.dispatchEvent(new Event("controllerchange"));
    expect(reload).not.toHaveBeenCalled();
    client.applyUpdate();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("applyUpdate without a waiting worker and updatefound without installing worker do nothing", async () => {
    const { container, client, reload } = setup(true);
    client.applyUpdate();
    await client.register();
    container.registration.dispatchEvent(new Event("updatefound"));
    client.applyUpdate();
    container.dispatchEvent(new Event("controllerchange"));
    expect(reload).not.toHaveBeenCalled();
  });

  it("reports a failed installation (no offline mode) but not a replaced worker", async () => {
    const { container, client, onError } = setup(false);
    await client.register();
    const failing = new FakeWorker();
    container.registration.installing = failing;
    container.registration.dispatchEvent(new Event("updatefound"));
    failing.setState("redundant");
    expect(onError).toHaveBeenCalledWith(expect.stringContaining("offline mode is not available"));

    const replaced = setup(true);
    await replaced.client.register();
    const worker = new FakeWorker();
    replaced.container.registration.installing = worker;
    replaced.container.registration.dispatchEvent(new Event("updatefound"));
    worker.setState("installed");
    worker.setState("activated");
    worker.setState("redundant");
    expect(replaced.onError).not.toHaveBeenCalled();
    // A later update that fails is reported even though an earlier worker installed fine.
    const failingUpdate = new FakeWorker();
    replaced.container.registration.installing = failingUpdate;
    replaced.container.registration.dispatchEvent(new Event("updatefound"));
    failingUpdate.setState("redundant");
    expect(replaced.onError).toHaveBeenCalledTimes(1);
  });

  it("reports registration errors and tolerates failed update checks", async () => {
    const { container, client, onError } = setup(true);
    client.checkForUpdate(); // before registration: no-op
    container.register.mockRejectedValueOnce(new Error("blocked"));
    await client.register();
    expect(onError).toHaveBeenCalledWith("Service worker registration failed: blocked");

    const second = setup(true);
    vi.spyOn(console, "info").mockImplementation(() => undefined);
    await second.client.register();
    second.container.registration.update.mockRejectedValueOnce(new Error("offline"));
    // Registering has just looked.
    second.client.checkForUpdate();
    expect(second.container.registration.update).not.toHaveBeenCalled();
    const now = vi.spyOn(Date, "now").mockReturnValue(Date.now() + N_UPDATE_CHECK_MS);
    second.client.checkForUpdate();
    now.mockRestore();
    await vi.waitFor(() => expect(console.info).toHaveBeenCalled());
    const third = setup(true);
    third.container.register.mockRejectedValueOnce("plain");
    await third.client.register();
    expect(third.onError).toHaveBeenCalledWith("Service worker registration failed: plain");
  });
});
