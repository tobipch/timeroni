/*
 * Small confetti burst (own implementation): 80 pieces from a point, gravity, ~1.6 s, on a temporary
 * canvas that ignores pointer events. Skipped when the user prefers reduced motion.
 */
const A_COLOURS = ["#fe5b5b", "#ff8d49", "#ffe411", "#2bc773", "#4d74ea", "#91b0ff"];
const N_PIECES = 80;
const N_DURATION_MS = 1600;

interface Piece {
  nX: number;
  nY: number;
  nVx: number;
  nVy: number;
  nAngle: number;
  nSpin: number;
  nSize: number;
  sColour: string;
}

/** aColours: e.g. a record tier colour and white (record crowns); default the app's six. */
export function launchConfetti(nOriginX: number, nOriginY: number, aColours: readonly string[] = A_COLOURS): void {
  if (typeof window === "undefined" || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const elCanvas = document.createElement("canvas");
  const nRatio = window.devicePixelRatio || 1;
  elCanvas.width = window.innerWidth * nRatio;
  elCanvas.height = window.innerHeight * nRatio;
  elCanvas.setAttribute("aria-hidden", "true");
  elCanvas.dataset.testid = "confetti";
  Object.assign(elCanvas.style, { position: "fixed", inset: "0", width: "100%", height: "100%", pointerEvents: "none", zIndex: "60", margin: "0", padding: "0", border: "0", background: "none" });
  const ctx = elCanvas.getContext("2d");
  if (!ctx) return;
  ctx.scale(nRatio, nRatio);
  document.body.append(elCanvas);
  // Above an open dialog (top layer) where the browser has popovers; behind it elsewhere.
  if (typeof elCanvas.showPopover === "function") {
    elCanvas.popover = "manual";
    elCanvas.showPopover();
  }

  const aPieces: Piece[] = Array.from({ length: N_PIECES }, (_, i) => {
    const nAngle = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 0.9;
    const nSpeed = 6 + Math.random() * 7;
    return {
      nX: nOriginX,
      nY: nOriginY,
      nVx: Math.cos(nAngle) * nSpeed,
      nVy: Math.sin(nAngle) * nSpeed,
      nAngle: Math.random() * Math.PI,
      nSpin: (Math.random() - 0.5) * 0.4,
      nSize: 5 + Math.random() * 5,
      sColour: aColours[i % aColours.length] ?? "#ffffff",
    };
  });

  const nStart = performance.now();
  let nLast = nStart;
  const step = (nNow: number) => {
    const nDt = Math.min(2, (nNow - nLast) / 16.7);
    nLast = nNow;
    const nAge = nNow - nStart;
    ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
    ctx.globalAlpha = Math.max(0, 1 - Math.max(0, nAge - N_DURATION_MS * 0.6) / (N_DURATION_MS * 0.4));
    for (const piece of aPieces) {
      piece.nVy += 0.35 * nDt;
      piece.nVx *= 0.99;
      piece.nX += piece.nVx * nDt;
      piece.nY += piece.nVy * nDt;
      piece.nAngle += piece.nSpin * nDt;
      ctx.save();
      ctx.translate(piece.nX, piece.nY);
      ctx.rotate(piece.nAngle);
      ctx.fillStyle = piece.sColour;
      ctx.fillRect(-piece.nSize / 2, -piece.nSize / 4, piece.nSize, piece.nSize / 2);
      ctx.restore();
    }
    if (nAge < N_DURATION_MS) requestAnimationFrame(step);
    else elCanvas.remove();
  };
  requestAnimationFrame(step);
}
