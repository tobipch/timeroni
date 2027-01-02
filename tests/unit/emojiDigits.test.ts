import { describe, expect, it } from "vitest";
import { emojiTextChars, toEmojis } from "../../lib/stars/emojiDigits";

const S_SUN = "\u2600\uFE0F";
const S_WAVE = "\u{1F30A}";
const S_WINE = "\u{1F377}";
const S_SNOW = "\u2744\uFE0F";
const S_DANCER = "\u{1F483}\u{1F3FC}";
const S_FAMILY = "\u{1F9D1}\u200D\u{1F9D1}\u200D\u{1F9D2}\u200D\u{1F9D2}";

describe("toEmojis", () => {
  it("has one emoji for each number from 1 to 13", () => {
    const aAll = Array.from({ length: 13 }, (_, i) => toEmojis(String(i + 1)));
    expect(new Set(aAll).size).toBe(13);
    expect(aAll[9]).toBe("\u{1F411}");
    expect(aAll[10]).toBe("\u{1F1EB}\u{1F1F7}");
    expect(aAll[11]).toBe("\u{1F1E9}\u{1F1EA}");
    expect(aAll[12]).toBe(S_FAMILY);
  });
  it("builds all other numbers from their digits", () => {
    expect(toEmojis("14")).toBe(S_SUN + S_SNOW);
    expect(toEmojis("20")).toBe(S_WAVE + S_DANCER);
    expect(toEmojis("113")).toBe(S_SUN + S_SUN + S_WINE);
  });
  it("takes decimals and leading zeros digit by digit", () => {
    expect(toEmojis("13.13")).toBe(`${S_FAMILY}.${S_SUN}${S_WINE}`);
    expect(toEmojis("1:02.34+")).toBe(`${S_SUN}:${S_DANCER}${S_WAVE}.${S_WINE}${S_SNOW}+`);
  });
  it("keeps everything else", () => {
    expect(toEmojis("R2 U' DNF")).toBe(`R${S_WAVE} U' DNF`);
    expect(toEmojis("")).toBe("");
  });
  it("measures the converted text", () => {
    expect(emojiTextChars(toEmojis("13.1"))).toBe(5.4);
    expect(emojiTextChars("DNF")).toBe(3);
  });
});
