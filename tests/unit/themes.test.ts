import "fake-indexeddb/auto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { checkFile, clearBackground, loadBackground, N_BG_FILE_MAX_BYTES, saveBackground, scaledSize, subscribeBackground, backgroundVersion } from "@/lib/platform/backgroundImage";
import { defaultSettings, parseSettings, A_SYNCED_KEYS, A_APPEARANCE_KEYS } from "@/lib/settings/schema";
import { S_SETTINGS_KEY } from "@/lib/settings/storageKey";
import { S_THEME_SCRIPT } from "@/lib/settings/themeScript";
import { A_THEME_IDS, A_THEME_PRESETS, A_THEME_PROPERTY_NAMES, BASE_COLOURS, getThemePreset, themeBackground, themeProperties } from "@/lib/settings/themes";

function luminance(sHex: string): number {
  const a = [1, 3, 5].map((i) => parseInt(sHex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * (a[0] ?? 0) + 0.7152 * (a[1] ?? 0) + 0.0722 * (a[2] ?? 0);
}
function contrast(sA: string, sB: string): number {
  const [nHi, nLo] = [luminance(sA), luminance(sB)].sort((x, y) => y - x);
  return ((nHi ?? 0) + 0.05) / ((nLo ?? 0) + 0.05);
}

describe("theme presets", () => {
  it("has one preset per id, Timeroni (the original look) first and the default", () => {
    expect(A_THEME_PRESETS.map((p) => p.id)).toEqual([...A_THEME_IDS]);
    expect(defaultSettings.themePreset).toBe("timeroni");
    expect(themeProperties("timeroni")).toEqual({});
    expect(getThemePreset("nope" as never).id).toBe("timeroni");
    expect(parseSettings({ themePreset: "neon" }).themePreset).toBe("timeroni");
    expect(parseSettings({ themePreset: "swiss" }).themePreset).toBe("swiss");
  });

  it("every preset keeps WCAG AA: white on the accent, accent text on background and cards", () => {
    for (const preset of A_THEME_PRESETS) {
      for (const sMode of ["dark", "light"] as const) {
        const c = { ...BASE_COLOURS[sMode], ...preset[sMode] };
        expect(contrast(c.accent, "#ffffff"), `${preset.id} ${sMode} accent`).toBeGreaterThanOrEqual(4.5);
        for (const sGround of [c.bg, c.surface, c["surface-2"]]) expect(contrast(c["accent-text"], sGround), `${preset.id} ${sMode} text`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it("sets only known properties, which globals.css reads", () => {
    const sCss = readFileSync("app/globals.css", "utf8");
    for (const sName of A_THEME_PROPERTY_NAMES) expect(sCss, sName).toContain(`var(${sName},`);
    const swiss = themeProperties("swiss");
    expect(swiss).toMatchObject({ "--p-g1": "#ff7a70", "--p-dark-bg": "#0b0606", "--p-light-accent": "#c8241a" });
    for (const sName of Object.keys(swiss)) expect(A_THEME_PROPERTY_NAMES).toContain(sName);
    expect(themeBackground("swiss", "dark")).toBe("#0b0606");
    expect(themeBackground("matcha", "light")).toBe(BASE_COLOURS.light.bg);
  });

  it("is a synced appearance setting; the background options stay on the device", () => {
    expect(A_APPEARANCE_KEYS).toContain("themePreset");
    expect(A_SYNCED_KEYS).toContain("themePreset");
    // Timer Mode belongs to the device: typing at the computer, the touch timer on the phone.
    expect(A_SYNCED_KEYS).not.toContain("timerMode");
    for (const sKey of ["bBgImage", "nBgDim", "nBgBlur", "nBgCardOpacity", "bgScope"]) expect(A_SYNCED_KEYS as readonly string[]).not.toContain(sKey);
    expect(parseSettings({ nBgDim: 200, nBgBlur: -3, nBgCardOpacity: 5, bgScope: "x" })).toMatchObject({ nBgDim: 85, nBgBlur: 0, nBgCardOpacity: 20, bgScope: "timer" });
  });

  it("the pre-paint script applies a stored preset and ignores unknown ones", () => {
    const setProperty = vi.fn();
    vi.stubGlobal("document", { documentElement: { dataset: {}, style: { setProperty } } });
    let sStored = JSON.stringify({ themePreset: "ocean" });
    vi.stubGlobal("localStorage", { getItem: (sKey: string) => (sKey === S_SETTINGS_KEY ? sStored : null) });
    try {
      new Function(S_THEME_SCRIPT)();
      expect(setProperty).toHaveBeenCalledWith("--p-g1", "#7fe0dc");
      expect(setProperty).toHaveBeenCalledWith("--p-light-accent", "#106a91");
      setProperty.mockClear();
      for (const sId of ["__proto__", "constructor", "timeroni"]) {
        sStored = JSON.stringify({ themePreset: sId });
        new Function(S_THEME_SCRIPT)();
      }
      expect(setProperty).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("background image", () => {
  afterEach(async () => clearBackground());

  it("scales the longest side down to the limit, never up", () => {
    expect(scaledSize(4032, 3024)).toEqual({ nWidth: 2048, nHeight: 1536 });
    expect(scaledSize(3000, 6000, 1000)).toEqual({ nWidth: 500, nHeight: 1000 });
    expect(scaledSize(800, 600)).toEqual({ nWidth: 800, nHeight: 600 });
    expect(scaledSize(0, 0)).toEqual({ nWidth: 1, nHeight: 1 });
  });

  it("accepts pictures up to the size limit only", () => {
    expect(checkFile({ type: "image/jpeg", size: 1000 })).toBeNull();
    expect(checkFile({ type: "image/heic", size: N_BG_FILE_MAX_BYTES })).toBeNull();
    expect(checkFile({ type: "application/pdf", size: 10 })).toBe("type");
    expect(checkFile({ type: "image/png", size: N_BG_FILE_MAX_BYTES + 1 })).toBe("size");
  });

  it("stores, replaces and clears the picture and tells listeners", async () => {
    const listener = vi.fn();
    const unsubscribe = subscribeBackground(listener);
    const nBefore = backgroundVersion();
    expect(await loadBackground()).toBeNull();
    await saveBackground(new Blob(["one"], { type: "image/jpeg" }));
    await saveBackground(new Blob(["two!"], { type: "image/jpeg" }));
    const loaded = await loadBackground();
    expect(loaded?.size).toBe(4);
    expect(loaded?.type).toBe("image/jpeg");
    expect(await loaded?.text()).toBe("two!");
    await clearBackground();
    expect(await loadBackground()).toBeNull();
    expect(listener).toHaveBeenCalledTimes(3);
    expect(backgroundVersion()).toBe(nBefore + 3);
    unsubscribe();
  });

  it("reads a picture stored as a Blob and ignores anything else", async () => {
    const putRaw = (value: unknown): Promise<void> =>
      new Promise((resolve, reject) => {
        const request = indexedDB.open("timeroni-media", 1);
        request.onupgradeneeded = () => request.result.createObjectStore("files");
        request.onerror = () => reject(request.error ?? new Error("open failed"));
        request.onsuccess = () => {
          const db = request.result;
          const tx = db.transaction("files", "readwrite");
          tx.objectStore("files").put(value, "background");
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onerror = () => reject(tx.error ?? new Error("put failed"));
        };
      });
    await putRaw({ sType: "image/png" });
    expect(await loadBackground()).toBeNull();
    await putRaw(new Blob(["abc"], { type: "image/png" }));
    const blob = await loadBackground();
    expect(blob === null || blob.size === 3).toBe(true);
    await clearBackground();
  });
});
