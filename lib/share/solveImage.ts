/*
 * "Share Solve" image (Tobi's choice "Bild A", 2026-12-17): a dark card with event, date, the time
 * (and its PR rank), the session's averages at that solve, the scramble and its drawing.
 * Drawn on a canvas at 3x (1080 px wide), returned as PNG bytes.
 */

export interface SolveCard {
  sEvent: string;
  sDate: string;
  sTime: string;
  /** "PR 3" or null. */
  sPr: string | null;
  aAverages: readonly { sLabel: string; sValue: string }[];
  sScramble: string;
  /** The scramble drawing as SVG markup, or null. */
  sDrawingSvg: string | null;
  sFooter: string;
}

const N_SCALE = 3;
const N_WIDTH = 360;
const N_PAD = 22;
const S_SANS = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
const S_MONO = 'ui-monospace, "SF Mono", SFMono-Regular, Menlo, Consolas, monospace';
const S_BG = "#111214";
const S_TEXT = "#ffffff";
const S_SOFT = "#d6d7da";
const S_MUTED = "#909296";

/** The drawing as an image, sized to its own aspect ratio; null when there is none or it fails to load. */
async function drawingImage(sSvg: string | null): Promise<{ image: HTMLImageElement; nAspect: number } | null> {
  if (!sSvg) return null;
  const svg = new DOMParser().parseFromString(sSvg, "image/svg+xml").documentElement;
  if (!(svg instanceof SVGSVGElement)) return null;
  const aBox = (svg.getAttribute("viewBox") ?? "").split(/[\s,]+/).map(Number);
  const nW = aBox[2] ?? Number.parseFloat(svg.getAttribute("width") ?? "");
  const nH = aBox[3] ?? Number.parseFloat(svg.getAttribute("height") ?? "");
  if (!(nW > 0 && nH > 0)) return null;
  svg.setAttribute("width", String(nW));
  svg.setAttribute("height", String(nH));
  svg.removeAttribute("style");
  const sUrl = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)], { type: "image/svg+xml" }));
  try {
    const image = new Image();
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error("Scramble drawing could not be loaded."));
      image.src = sUrl;
    });
    return { image, nAspect: nW / nH };
  } catch (error: unknown) {
    // The card is still useful without the drawing.
    console.warn(error);
    return null;
  } finally {
    URL.revokeObjectURL(sUrl);
  }
}

/** Greedy word wrap; explicit line breaks in the scramble (Megaminx) are kept. */
function wrap(ctx: CanvasRenderingContext2D, sText: string, nMaxWidth: number): string[] {
  const aLines: string[] = [];
  for (const sPart of sText.split("\n")) {
    let sLine = "";
    // Square-1 moves "(1, 0) /" stay whole.
    for (const sWord of sPart.match(/\([^)]*\)\s*\/?|\S+/g) ?? []) {
      const sNext = sLine ? `${sLine} ${sWord}` : sWord;
      if (sLine && ctx.measureText(sNext).width > nMaxWidth) {
        aLines.push(sLine);
        sLine = sWord;
      } else sLine = sNext;
    }
    if (sLine) aLines.push(sLine);
  }
  return aLines;
}

export async function renderSolveCard(card: SolveCard, sAccent: string): Promise<Uint8Array> {
  const drawing = await drawingImage(card.sDrawingSvg);
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas is not available.");

  const nInner = N_WIDTH - 2 * N_PAD;
  const nDrawW = drawing ? Math.min(120, 84 * drawing.nAspect) : 0;
  const nDrawH = drawing ? nDrawW / drawing.nAspect : 0;
  ctx.font = `12.5px ${S_MONO}`;
  const aScramble = card.sScramble ? wrap(ctx, card.sScramble, nInner - (drawing ? nDrawW + 14 : 0)) : [];
  const nScrambleH = Math.max(aScramble.length * 18, nDrawH);
  const nHeight = N_PAD + 18 + 62 + (card.aAverages.length > 0 ? 24 : 0) + (nScrambleH > 0 ? 14 + nScrambleH : 0) + 18 + 16 + N_PAD;

  canvas.width = N_WIDTH * N_SCALE;
  canvas.height = Math.ceil(nHeight * N_SCALE);
  ctx.scale(N_SCALE, N_SCALE);
  ctx.fillStyle = S_BG;
  ctx.fillRect(0, 0, N_WIDTH, nHeight);
  ctx.textBaseline = "alphabetic";

  let nY = N_PAD + 13;
  ctx.font = `600 14px ${S_SANS}`;
  ctx.fillStyle = "#c9cacd";
  ctx.fillText(card.sEvent, N_PAD, nY);
  ctx.font = `12px ${S_SANS}`;
  ctx.fillStyle = S_MUTED;
  ctx.textAlign = "right";
  ctx.fillText(card.sDate, N_WIDTH - N_PAD, nY);
  ctx.textAlign = "left";

  nY += 62;
  // Long results ("10/12 59:59", hours) shrink to the card's width, leaving room for the PR label.
  ctx.font = `700 54px ${S_MONO}`;
  const nRoom = nInner - (card.sPr ? 50 : 0);
  const nTimePx = Math.min(54, Math.floor((54 * nRoom) / Math.max(1, ctx.measureText(card.sTime).width)));
  ctx.font = `700 ${nTimePx}px ${S_MONO}`;
  ctx.fillStyle = S_TEXT;
  ctx.fillText(card.sTime, N_PAD, nY);
  if (card.sPr) {
    const nTimeW = ctx.measureText(card.sTime).width;
    ctx.font = `700 13px ${S_SANS}`;
    ctx.fillStyle = sAccent;
    ctx.fillText(card.sPr, N_PAD + nTimeW + 10, nY);
  }

  if (card.aAverages.length > 0) {
    nY += 24;
    let nX = N_PAD;
    ctx.font = `13px ${S_MONO}`;
    for (const average of card.aAverages) {
      ctx.fillStyle = S_MUTED;
      ctx.fillText(average.sLabel, nX, nY);
      nX += ctx.measureText(`${average.sLabel} `).width;
      ctx.fillStyle = S_TEXT;
      ctx.fillText(average.sValue, nX, nY);
      nX += ctx.measureText(average.sValue).width + 16;
    }
  }

  if (nScrambleH > 0) nY += 14;
  const nBlockTop = nY;
  ctx.font = `12.5px ${S_MONO}`;
  ctx.fillStyle = S_SOFT;
  const nTextTop = nBlockTop + nScrambleH - aScramble.length * 18;
  aScramble.forEach((sLine, i) => ctx.fillText(sLine, N_PAD, nTextTop + 13 + i * 18));
  if (drawing) ctx.drawImage(drawing.image, N_WIDTH - N_PAD - nDrawW, nBlockTop + nScrambleH - nDrawH, nDrawW, nDrawH);

  nY = nBlockTop + nScrambleH + 18 + 12;
  ctx.font = `12px ${S_SANS}`;
  ctx.fillStyle = S_MUTED;
  ctx.fillText("Timeroni", N_PAD, nY);
  ctx.textAlign = "right";
  ctx.fillText(card.sFooter, N_WIDTH - N_PAD, nY);

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("The image could not be created.");
  return new Uint8Array(await blob.arrayBuffer());
}
