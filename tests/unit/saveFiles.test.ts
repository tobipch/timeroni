import { afterEach, describe, expect, it, vi } from "vitest";
import { saveFiles, ShareNeedsTapError } from "@/lib/platform/saveFiles";

const file = { sName: "a.json", sMime: "application/json", data: new Uint8Array([1, 2]) };

describe("saveFiles on a phone", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("hands the ready files back when the share sheet needs a new tap (iOS NotAllowedError)", async () => {
    const share = vi.fn<(data: ShareData) => Promise<void>>().mockRejectedValueOnce(new DOMException("late", "NotAllowedError")).mockResolvedValueOnce(undefined);
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    vi.stubGlobal("navigator", { canShare: () => true, share });
    const error = await saveFiles([file]).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ShareNeedsTapError);
    await expect((error as ShareNeedsTapError).share()).resolves.toBe("saved");
    expect(share).toHaveBeenCalledTimes(2);
    expect(share.mock.calls[1]?.[0].files?.[0]?.name).toBe("a.json");
  });

  it("counts a closed share sheet as cancelled", async () => {
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    vi.stubGlobal("navigator", { canShare: () => true, share: () => Promise.reject(new DOMException("closed", "AbortError")) });
    await expect(saveFiles([file])).resolves.toBe("cancelled");
  });

  it("downloads files the share sheet refuses although it was tapped (Chrome on Android: JSON, ODS)", async () => {
    const click = vi.fn();
    const elLink = { href: "", download: "", click, remove: () => undefined };
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    vi.stubGlobal("document", { createElement: () => elLink, body: { append: () => undefined } });
    vi.stubGlobal("window", { setTimeout: () => 0 });
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:x");
    const share = vi.fn(() => Promise.reject(new DOMException("Permission denied", "NotAllowedError")));
    vi.stubGlobal("navigator", { canShare: () => true, share, userActivation: { isActive: true } });
    await expect(saveFiles([file])).resolves.toBe("saved");
    expect(click).toHaveBeenCalledTimes(1);
    expect(elLink.download).toBe("a.json");

    // The tap was over while the files were built: once more from the "Save Export" tap, then the download.
    vi.stubGlobal("navigator", { canShare: () => true, share, userActivation: { isActive: false } });
    const error = await saveFiles([file]).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ShareNeedsTapError);
    await expect((error as ShareNeedsTapError).share()).resolves.toBe("saved");
    expect(click).toHaveBeenCalledTimes(2);
  });
});
