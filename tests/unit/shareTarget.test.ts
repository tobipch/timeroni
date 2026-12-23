import { afterEach, describe, expect, it, vi } from "vitest";
import { serviceWorkerSource } from "@/lib/pwa/serviceWorkerSource";
import { S_SHARE_ACTION, S_SHARE_CACHE, S_SHARE_ENTRY, takeSharedFile } from "@/lib/pwa/shareTarget";

function stubCaches(): Map<string, Response> {
  const M_entries = new Map<string, Response>();
  const cache = {
    match: async (sKey: string) => M_entries.get(sKey),
    delete: async (sKey: string) => M_entries.delete(sKey),
  };
  vi.stubGlobal("caches", { open: async (sName: string) => (sName === S_SHARE_CACHE ? cache : null) });
  return M_entries;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("share target", () => {
  it("returns the shared file once, with its name", async () => {
    const M_entries = stubCaches();
    M_entries.set(S_SHARE_ENTRY, new Response("{}", { headers: { "x-file-name": encodeURIComponent("my backup.json") } }));
    const file = await takeSharedFile();
    expect(file?.name).toBe("my backup.json");
    expect(await file?.text()).toBe("{}");
    expect(await takeSharedFile()).toBeNull();
  });

  it("names a file without a name header", async () => {
    stubCaches().set(S_SHARE_ENTRY, new Response("x"));
    expect((await takeSharedFile())?.name).toBe("Shared file");
  });

  it("the service worker answers the share POST", () => {
    const sSource = serviceWorkerSource("abc", ["/"], {});
    expect(sSource).toContain(`"sAction":"${S_SHARE_ACTION}"`);
    expect(sSource).toContain('request.method === "POST"');
  });
});
