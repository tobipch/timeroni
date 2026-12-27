import type { Recap } from "@/lib/recap/recap";
import { countText, cuberType, dayText, eventName, hoursText, shortBest, withBest } from "./recapText";

/** The early days ticket as a picture to share (1080 x 1350 px, drawn on a canvas). */

const N_WIDTH = 1080;
const N_HEIGHT = 1350;
const N_X = 90;
const N_Y = 170;
const N_W = N_WIDTH - 2 * N_X;
const N_CUT = 330;
const S_INK = "#1c1700";
const S_SANS = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

export async function renderTicket(recap: Recap): Promise<Uint8Array> {
  const canvas = document.createElement("canvas");
  canvas.width = N_WIDTH;
  canvas.height = N_HEIGHT;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas is not available.");
  const sFamily = getComputedStyle(document.documentElement).getPropertyValue("--font-recursive") || getComputedStyle(document.body).getPropertyValue("--font-recursive");
  const sRec = sFamily ? `${sFamily}, sans-serif` : S_SANS;
  // The story shows this font already; a failure only means the system font.
  await document.fonts.load(`900 90px ${sRec}`).catch((error: unknown) => console.warn("Recap: font", error));

  const text = (sText: string, nX: number, nY: number, sFont: string, align: CanvasTextAlign = "left") => {
    ctx.font = sFont;
    ctx.textAlign = align;
    ctx.fillText(sText, nX, nY);
  };
  const aBests = withBest(recap).filter((e) => e.nMs > 0).slice(0, 6);
  const nRows = Math.ceil(aBests.length / 2);
  const nH = N_CUT + 290 + nRows * 78;

  ctx.fillStyle = "#1c58cc";
  ctx.fillRect(0, 0, N_WIDTH, N_HEIGHT);
  const nY = Math.round(N_Y + (N_HEIGHT - 2 * N_Y - nH) / 2);
  ctx.fillStyle = "#ffd60a";
  ctx.beginPath();
  ctx.roundRect(N_X, nY, N_W, nH, 48);
  ctx.fill();
  ctx.fillStyle = "#1c58cc";
  for (const nX of [N_X, N_X + N_W]) {
    ctx.beginPath();
    ctx.arc(nX, nY + N_CUT, 32, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.fillStyle = S_INK;
  const nLeft = N_X + 60;
  const nRight = N_X + N_W - 60;
  text("Timeroni", nLeft, nY + 95, `700 40px ${S_SANS}`);
  text("Early days 2026", nLeft, nY + 195, `900 88px ${sRec}`);
  text(`${cuberType(recap)}, in since ${dayText(recap.sFrom)}`, nLeft, nY + 265, `400 42px ${S_SANS}`);
  ctx.strokeStyle = "rgb(28 23 0 / 0.45)";
  ctx.lineWidth = 5;
  ctx.setLineDash([18, 14]);
  ctx.beginPath();
  ctx.moveTo(nLeft, nY + N_CUT);
  ctx.lineTo(nRight, nY + N_CUT);
  ctx.stroke();
  ctx.setLineDash([]);

  const nNumbers = nY + N_CUT + 100;
  const aNumbers: [string, string, number, CanvasTextAlign][] = [
    [recap.nCount.toLocaleString("en-US"), countText(recap.nCount, "solve").split(" ")[1] ?? "", nLeft, "left"],
    [hoursText(recap.nMs), "solving", N_WIDTH / 2, "center"],
    [String(recap.aEvents.length), countText(recap.aEvents.length, "event").split(" ")[1] ?? "", nRight, "right"],
  ];
  for (const [sValue, sLabel, nX, align] of aNumbers) {
    text(sValue, nX, nNumbers, `800 76px ${sRec}`, align);
    text(sLabel, nX, nNumbers + 50, `400 38px ${S_SANS}`, align);
  }
  ctx.fillRect(nLeft, nNumbers + 85, nRight - nLeft, 5);
  const nColumn = (nRight - nLeft - 50) / 2;
  aBests.forEach((e, i) => {
    const nX = nLeft + (i % 2) * (nColumn + 50);
    const nLine = nNumbers + 160 + Math.floor(i / 2) * 78;
    text(eventName(e.event), nX, nLine, `400 42px ${S_SANS}`);
    text(shortBest(e.best), nX + nColumn, nLine, `800 46px ${sRec}`, "right");
  });
  ctx.fillStyle = "#ffffff";
  text("timeroni.vercel.app", N_WIDTH / 2, N_HEIGHT - 70, `600 38px ${S_SANS}`, "center");

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("The picture could not be created.");
  return new Uint8Array(await blob.arrayBuffer());
}
