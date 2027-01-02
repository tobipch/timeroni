/*
 * Easter egg "13 Sterne" (user request 2027-01-02): every number on the page is shown as emojis. Only the
 * text nodes change; the data, exports, shared images and input fields keep their digits.
 */

/** The user's list, by number (0 came later, 2027-01-02). Written as escapes, the code is ASCII only. */
const A_EMOJIS = [
  "\u{1F483}\u{1F3FC}", // 0 dancer
  "\u2600\uFE0F", // 1 sun
  "\u{1F30A}", // 2 wave
  "\u{1F377}", // 3 wine
  "\u2744\uFE0F", // 4 snowflake
  "\u{1F3D4}\uFE0F", // 5 mountain
  "\u{1F351}", // 6 peach
  "\u{1F96B}", // 7 can
  "\u{1F7E1}", // 8 yellow circle
  "\u{1F402}", // 9 ox
  "\u{1F411}", // 10 sheep
  "\u{1F1EB}\u{1F1F7}", // 11 flag of France
  "\u{1F1E9}\u{1F1EA}", // 12 flag of Germany
  "\u{1F9D1}\u200D\u{1F9D1}\u200D\u{1F9D2}\u200D\u{1F9D2}", // 13 family
] as const;

/** 1-13 have their own emoji, all others one per digit. Decimals and "05" are digits, not numbers: "9.13" ends in 1, 3. */
export function toEmojis(sText: string): string {
  return sText.replace(/\d+/g, (sRun, nAt: number) => {
    const bDecimals = /\d[.,]$/.test(sText.slice(Math.max(0, nAt - 2), nAt));
    const sWhole = bDecimals || sRun.startsWith("0") ? undefined : A_EMOJIS[Number(sRun)];
    return sWhole ?? Array.from(sRun, (sDigit) => A_EMOJIS[Number(sDigit)]).join("");
  });
}

/** An emoji is about as wide as 2.2 digits of the mono font. */
const N_EMOJI_CHARS = 2.2;

/** Width of a converted text in digits, for the big times that shrink to their room (--time-chars). */
export function emojiTextChars(sEmojis: string): number {
  const nEmojis = A_EMOJIS.reduce((n, sEmoji) => n + sEmojis.split(sEmoji).length - 1, 0);
  const nRest = A_EMOJIS.reduce((s, sEmoji) => s.replaceAll(sEmoji, ""), sEmojis).length;
  return Math.round((nEmojis * N_EMOJI_CHARS + nRest) * 10) / 10;
}

const S_SKIP = "script, style, noscript, textarea";

/** Converts the page and everything that changes on it, before it is painted. Returns the way back. */
export function startEmojiDigits(): () => void {
  const M_done = new WeakMap<Text, { sPlain: string; sShown: string }>();

  const convert = (node: Text) => {
    const sPlain = node.data;
    // Our own write comes back as a change, too.
    if (M_done.get(node)?.sShown === sPlain || !/\d/.test(sPlain)) return;
    const elParent = node.parentElement;
    if (!elParent || elParent.closest(S_SKIP)) return;
    const sShown = toEmojis(sPlain);
    M_done.set(node, { sPlain, sShown });
    node.data = sShown;
    if (elParent.classList.contains("time-display")) elParent.style.setProperty("--time-chars", String(emojiTextChars(sShown)));
  };
  const eachText = (root: Node, onText: (node: Text) => void) => {
    if (root instanceof Text) return onText(root);
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) onText(walker.currentNode as Text);
  };

  const observer = new MutationObserver((aChanges) => {
    for (const change of aChanges) {
      if (change.type === "characterData") eachText(change.target, convert);
      else for (const node of change.addedNodes) eachText(node, convert);
    }
  });
  document.documentElement.dataset.emojiDigits = "";
  eachText(document.body, convert);
  observer.observe(document.body, { childList: true, characterData: true, subtree: true });

  return () => {
    observer.disconnect();
    delete document.documentElement.dataset.emojiDigits;
    eachText(document.body, (node) => {
      const done = M_done.get(node);
      if (!done || node.data !== done.sShown) return;
      node.data = done.sPlain;
      const elParent = node.parentElement;
      if (elParent?.classList.contains("time-display")) elParent.style.setProperty("--time-chars", String(done.sPlain.length));
    });
  };
}
