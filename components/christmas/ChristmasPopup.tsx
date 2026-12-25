"use client";
import { useEffect, useRef } from "react";
import { CloseIcon } from "@/components/Icons";
import { launchConfetti } from "@/lib/platform/confetti";

type Point = readonly [number, number];

const A_CONFETTI = ["#d42f3f", "#1c8a50", "#ffcf4d", "#ffffff"];
const S_FRAME = "#14171c";

/* The present: an isometric 3x3 whose middle layers are the gold ribbon. One vector per sticker edge. */
const P_RIGHT: Point = [24, 14];
const P_LEFT: Point = [-24, 14];
const P_BACK: Point = [24, -14];
const P_DOWN: Point = [0, 27];
const isMiddle = (nCol: number) => nCol === 1;
const A_FACES: { origin: Point; u: Point; v: Point; sColour: string; sRibbon: string; isRibbon: (nCol: number, nRow: number) => boolean }[] = [
  { origin: [128, 104], u: P_RIGHT, v: P_DOWN, sColour: "#d42f3f", sRibbon: "#f2b632", isRibbon: isMiddle },
  { origin: [200, 146], u: P_BACK, v: P_DOWN, sColour: "#1c8a50", sRibbon: "#d99a1c", isRibbon: isMiddle },
  { origin: [200, 62], u: P_RIGHT, v: P_LEFT, sColour: "#ffffff", sRibbon: "#ffcf4d", isRibbon: (nCol, nRow) => nCol === 1 || nRow === 1 },
];

/** Corners of a square of nSize stickers at (nCol, nRow), nGap smaller on every side. */
function square(origin: Point, u: Point, v: Point, nCol: number, nRow: number, nSize: number, nGap: number): string {
  const nMin = nGap;
  const nMax = nSize - nGap;
  const aCorners: Point[] = [[nMin, nMin], [nMax, nMin], [nMax, nMax], [nMin, nMax]];
  return aCorners
    .map(([nI, nJ]) => `${origin[0] + u[0] * (nCol + nI) + v[0] * (nRow + nJ)},${origin[1] + u[1] * (nCol + nI) + v[1] * (nRow + nJ)}`)
    .join(" ");
}

function GiftCube() {
  return (
    <>
      {A_FACES.map(({ origin, u, v, sColour, sRibbon, isRibbon }) => (
        <g key={sColour} strokeLinejoin="round">
          <polygon points={square(origin, u, v, 0, 0, 3, 0)} fill={S_FRAME} stroke={S_FRAME} strokeWidth="5" />
          {Array.from({ length: 9 }, (_, i) => {
            const nCol = i % 3;
            const nRow = Math.floor(i / 3);
            const sFill = isRibbon(nCol, nRow) ? sRibbon : sColour;
            return <polygon key={i} points={square(origin, u, v, nCol, nRow, 1, 0.1)} fill={sFill} stroke={sFill} strokeWidth="2.5" />;
          })}
        </g>
      ))}
      <path d="M196 104L170 122l13 1 3 9 18-24zM204 104l26 18-13 1-3 9-18-24z" fill="#d99a1c" />
      <path d="M200 102C178 104 154 94 160 76S192 78 200 102Z" fill="#ffcf4d" />
      <path d="M200 102C222 104 246 94 240 76S208 78 200 102Z" fill="#f2b632" />
      <path d="M194 98C180 98 166 91 169 83S187 84 194 98ZM206 98C220 98 234 91 231 83S213 84 206 98Z" fill="#b97a10" />
      <rect x="191" y="93" width="18" height="17" rx="6" fill="#ffdf85" />
    </>
  );
}

/** Spread evenly without Math.random (render stays pure). */
const spread = (n: number, nStep: number) => (n * nStep) % 1;
const A_FLAKES = Array.from({ length: 34 }, (_, i) => {
  const nDuration = 5 + spread(i, 0.618) * 6;
  const nSize = 2 + spread(i, 0.382) * 4;
  return {
    left: `${spread(i, 0.755) * 100}%`,
    top: `${spread(i, 0.57) * 90}%`,
    width: nSize,
    height: nSize,
    opacity: 0.5 + spread(i, 0.291) * 0.5,
    animationDuration: `${nDuration}s`,
    animationDelay: `${-spread(i, 0.434) * nDuration}s`,
  };
});

interface Props {
  /** Asked once more right before opening: the popup's code loads after the decision to show it. */
  canOpen: () => boolean;
  onOpen: () => void;
  onClose: () => void;
}

export function ChristmasPopup({ canOpen, onOpen, onClose }: Props) {
  const elDialog = useRef<HTMLDialogElement>(null);
  const elGift = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const el = elDialog.current;
    if (!el || el.open) return;
    if (!canOpen()) {
      onClose();
      return;
    }
    el.showModal();
    // As in Modal: no focus ring on the X.
    el.focus();
    onOpen();
  }, [canOpen, onOpen, onClose]);

  const close = () => elDialog.current?.close();
  const celebrate = () => {
    const el = elGift.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    launchConfetti(rect.left + rect.width / 2, rect.top + rect.height / 4, A_CONFETTI);
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    el.animate([{ transform: "none" }, { transform: "translateY(-16px) scale(0.97, 1.04)", offset: 0.3 }, { transform: "scale(1.05, 0.94)", offset: 0.65 }, { transform: "none" }], { duration: 550, easing: "ease-out" });
  };

  return (
    <dialog
      ref={elDialog}
      aria-labelledby="christmas-title"
      tabIndex={-1}
      data-testid="christmas-popup"
      className="m-auto max-h-[94dvh] w-[min(92vw,28rem)] overflow-y-auto rounded-[20px] bg-surface p-0 text-fg outline-none"
      onClose={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div className="relative aspect-[8/5] overflow-hidden bg-linear-to-b from-[#143a5e] to-[#3f7ea6]">
        <svg viewBox="0 0 400 250" className="absolute inset-0 h-full w-full" aria-hidden="true">
          <path d="M0 178Q90 132 200 168T400 150V250H0Z" fill="#a9cde0" />
          <path d="M52 98l22 38H62l19 32H23l19-32H30zM346 88l24 41h-12l21 36h-66l21-36h-12z" fill="#2a6070" />
          <path d="M0 200Q120 160 230 184T400 180V250H0Z" fill="#f4f9fc" />
          <path d="M200 236l74-42 66 12-90 36z" fill="#c3dae7" />
        </svg>
        <button ref={elGift} type="button" aria-label="Christmas present, tap for confetti" className="absolute top-[22%] left-[30%] h-[74%] w-[40%] origin-bottom rounded-xl" onClick={celebrate}>
          <svg viewBox="120 55 160 185" className="h-full w-full overflow-visible" aria-hidden="true">
            <GiftCube />
          </svg>
        </button>
        {A_FLAKES.map((style, i) => (
          <i key={i} aria-hidden="true" className="christmas-flake pointer-events-none absolute rounded-full bg-white" style={style} />
        ))}
        <button type="button" aria-label="Close" className="absolute top-2.5 right-2.5 flex h-11 w-11 items-center justify-center rounded-full bg-[#0a1e32]/55 text-white" onClick={close}>
          <CloseIcon />
        </button>
      </div>
      <div className="px-6 pt-5 pb-6 text-center">
        <h2 id="christmas-title" className="mb-2.5 text-[30px] leading-tight font-extrabold">
          Merry Christmas!
        </h2>
        <p className="mx-auto mb-5 max-w-[21em] text-balance">Thank you for cubing with Timeroni. Have a lovely day, and may there be a new PB under the tree.</p>
        <button type="button" className="h-12 w-full rounded-xl bg-[#c4283a] font-bold text-white" onClick={close}>
          Back to cubing
        </button>
      </div>
    </dialog>
  );
}
