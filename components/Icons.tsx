/** Own minimal icons (24x24, currentColor). Tab icons have an outline and a filled (selected) form. */
import { useId, type ReactNode, type SVGProps } from "react";

export type TabIconProps = SVGProps<SVGSVGElement> & { bFilled?: boolean };

function Icon({ children, ...props }: SVGProps<SVGSVGElement> & { children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="26"
      height="26"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      {children}
    </svg>
  );
}

/** Filled shape with the detail lines cut out (so they show the background, whatever its colour). */
function Cutout({ shape, cuts }: { shape: ReactNode; cuts: ReactNode }) {
  const sId = useId();
  return (
    <>
      <mask id={sId}>
        <rect width="24" height="24" fill="white" stroke="none" />
        <g stroke="black">{cuts}</g>
      </mask>
      <g mask={`url(#${sId})`} fill="currentColor">
        {shape}
      </g>
    </>
  );
}

export function TimerIcon({ bFilled, ...props }: TabIconProps) {
  const sHand = "M12 13.5V9.5";
  return (
    <Icon {...props}>
      {bFilled ? (
        <Cutout shape={<circle cx="12" cy="13.5" r="8" />} cuts={<path d={sHand} />} />
      ) : (
        <>
          <circle cx="12" cy="13.5" r="7.5" />
          <path d={sHand} />
        </>
      )}
      <path d="M10 3h4M12 3v3M18.5 6.5l1.5-1.5" />
    </Icon>
  );
}

const S_HOURGLASS = "M6.5 3h11v1.5c0 3-3 5.5-4.5 7.5 1.5 2 4.5 4.5 4.5 7.5V21h-11v-1.5c0-3 3-5.5 4.5-7.5C9.5 10 6.5 7.5 6.5 4.5z";

export function HourglassIcon({ bFilled, ...props }: TabIconProps) {
  return (
    <Icon {...props}>
      <path d={S_HOURGLASS} fill={bFilled ? "currentColor" : "none"} />
    </Icon>
  );
}

export function ChartIcon({ bFilled, ...props }: TabIconProps) {
  const sSlices = "M12 3.5V12l6 6";
  return (
    <Icon {...props}>
      {bFilled ? (
        <Cutout shape={<circle cx="12" cy="12" r="9" />} cuts={<path d={sSlices} />} />
      ) : (
        <>
          <circle cx="12" cy="12" r="8.5" />
          <path d={sSlices} />
        </>
      )}
    </Icon>
  );
}

export function ListIcon({ bFilled, ...props }: TabIconProps) {
  const sLines = "M8 9h8M8 12h8M8 15h8";
  return (
    <Icon {...props}>
      {bFilled ? (
        <Cutout shape={<circle cx="12" cy="12" r="9" />} cuts={<path d={sLines} />} />
      ) : (
        <>
          <circle cx="12" cy="12" r="8.5" />
          <path d={sLines} />
        </>
      )}
    </Icon>
  );
}

const S_GEAR =
  "M21.32 9.72 L21.32 14.28 L18.84 14.81 L18.83 14.85 L20.21 16.98 L16.98 20.21 L14.85 18.83 L14.81 18.84 L14.28 21.32 L9.72 21.32 L9.19 18.84 L9.15 18.83 L7.02 20.21 L3.79 16.98 L5.17 14.85 L5.16 14.81 L2.68 14.28 L2.68 9.72 L5.16 9.19 L5.17 9.15 L3.79 7.02 L7.02 3.79 L9.15 5.17 L9.19 5.16 L9.72 2.68 L14.28 2.68 L14.81 5.16 L14.85 5.17 L16.98 3.79 L20.21 7.02 L18.83 9.15 L18.84 9.19 Z";

export function GearIcon({ bFilled, ...props }: TabIconProps) {
  return (
    <Icon {...props}>
      {bFilled ? (
        <Cutout shape={<path d={S_GEAR} stroke="currentColor" />} cuts={<circle cx="12" cy="12" r="3.2" fill="black" />} />
      ) : (
        <>
          <path d={S_GEAR} />
          <circle cx="12" cy="12" r="3.2" />
        </>
      )}
    </Icon>
  );
}

export function GridIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true" {...props}>
      {[3, 9.5, 16].flatMap((nY) =>
        [3, 9.5, 16].map((nX) => <rect key={`${nX}-${nY}`} x={nX} y={nY} width="5" height="5" rx="1.2" />),
      )}
    </svg>
  );
}

/** A medal on its ribbon (Settings > Updates). */
export function MedalIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <Icon width="18" height="18" {...props}>
      <circle cx="12" cy="15" r="6" />
      <path d="M8.5 10 5.5 3M15.5 10l3-7M10.5 9.2 8 3M13.5 9.2 16 3" />
    </Icon>
  );
}

export function TargetIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <Icon width="18" height="18" {...props}>
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="12" r="5" />
      <circle cx="12" cy="12" r="1.2" fill="currentColor" />
    </Icon>
  );
}

/** Circled glyphs of the penalty bar (DNF, OK, add time). */
function CircleIcon({ children, ...props }: SVGProps<SVGSVGElement> & { children: ReactNode }) {
  return (
    <Icon width="22" height="22" strokeWidth="1.8" {...props}>
      <circle cx="12" cy="12" r="9" />
      {children}
    </Icon>
  );
}

export function CircleXIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <CircleIcon {...props}>
      <path d="M9 9l6 6M15 9l-6 6" />
    </CircleIcon>
  );
}

export function CircleCheckIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <CircleIcon {...props}>
      <path d="M8 12.5l2.7 2.7L16 9.5" />
    </CircleIcon>
  );
}

export function CirclePlusIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <CircleIcon {...props}>
      <path d="M12 8v8M8 12h8" />
    </CircleIcon>
  );
}

/** Resume a stopped solve (penalty bar). */
export function CirclePlayIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <CircleIcon {...props}>
      <path d="M10.2 8.8v6.4l5-3.2z" fill="currentColor" />
    </CircleIcon>
  );
}

export function LockIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <Icon width="22" height="22" {...props}>
      <rect x="5" y="10.5" width="14" height="10" rx="2" />
      <path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" />
    </Icon>
  );
}

/** Spinning loader (CSS animation; respects reduced motion via motion-safe). */
export function SpinnerIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <Icon width="20" height="20" className="motion-safe:animate-spin" {...props}>
      <path d="M12 3a9 9 0 1 0 9 9" />
    </Icon>
  );
}

export function MoonStarsIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <Icon width="22" height="22" {...props}>
      <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" />
      <path d="M16 3.5v3M14.5 5h3M19.5 8.5v2M18.5 9.5h2" />
    </Icon>
  );
}

export function CloseIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <Icon width="16" height="16" strokeWidth="2.4" {...props}>
      <path d="M7 7l10 10M17 7L7 17" />
    </Icon>
  );
}

/** Tools: Scramble Only (an isometric cube). */
export function CubeIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <Icon width="20" height="20" {...props}>
      <path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z" />
      <path d="M4 7.5l8 4.5 8-4.5M12 12v9" />
    </Icon>
  );
}

/** Tools: Scramble Generator (a rack of stacked units). */
export function StackIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <Icon width="20" height="20" {...props}>
      <rect x="4" y="3.5" width="16" height="5" rx="1.2" />
      <rect x="4" y="9.5" width="16" height="5" rx="1.2" />
      <rect x="4" y="15.5" width="16" height="5" rx="1.2" />
      <path d="M7 6h.01M7 12h.01M7 18h.01" strokeWidth="2.6" />
    </Icon>
  );
}

/** Tools: Calculator (an italic f). */
export function FunctionIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <Icon width="20" height="20" {...props}>
      <path d="M15.5 4.5c-2.5-1-4 .2-4.5 2.5L9 17c-.5 2.3-2 3.5-4.5 2.5M7.5 10h7" />
      <path d="M15 13l4 5M19 13l-4 5" />
    </Icon>
  );
}

export function WrenchIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <Icon width="16" height="16" strokeWidth="2.2" {...props}>
      <path d="M14.5 6.5a4 4 0 0 0 5 5L12 19a2.1 2.1 0 0 1-3-3l7.5-7.5a4 4 0 0 1-2-2z" />
    </Icon>
  );
}

/** Tools: Solver (a face with a cross). */
export function SolverIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <Icon width="20" height="20" {...props}>
      <rect x="3.5" y="3.5" width="17" height="17" rx="2.5" />
      <path d="M12 3.5v17M3.5 12h17" strokeWidth="3.2" strokeLinecap="butt" />
    </Icon>
  );
}

/** Tools: Linear FMC (a cube with a Bluetooth mark: it needs a smart cube). */
export function SmartCubeIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <Icon width="20" height="20" {...props}>
      <path d="M10 3.5l6.5 3.7v7.4L10 18.3l-6.5-3.7V7.2z" />
      <path d="M3.5 7.2L10 11l6.5-3.8M10 11v7.3" />
      <path d="M17.5 14.5l3 2.6-1.5 1.4v-5.4l1.5 1.4-3 2.6" strokeWidth="1.5" />
    </Icon>
  );
}

export function ChevronLeftIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <Icon width="20" height="20" strokeWidth="2.4" {...props}>
      <path d="M15 5l-7 7 7 7" />
    </Icon>
  );
}

export function PencilIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <Icon width="18" height="18" {...props}>
      <path d="M4 20l1-4L16 5l3 3L8 19z" />
      <path d="M14 7l3 3" />
    </Icon>
  );
}

export function TrashIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <Icon width="18" height="18" {...props}>
      <path d="M4.5 6.5h15M9.5 6.5V4h5v2.5M6.5 6.5l1 13.5h9l1-13.5M10 10v6.5M14 10v6.5" />
    </Icon>
  );
}

export function RestartIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <Icon width="18" height="18" strokeWidth="2.2" {...props}>
      <path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3M19.5 4v4h-4" />
    </Icon>
  );
}

/** Copy: two overlapping sheets. */
export function CopyIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <Icon width="16" height="16" strokeWidth="2" {...props}>
      <rect x="8.5" y="8.5" width="11.5" height="11.5" rx="2" />
      <path d="M15.5 5.5V5a1.5 1.5 0 0 0-1.5-1.5H5A1.5 1.5 0 0 0 3.5 5v9A1.5 1.5 0 0 0 5 15.5h.5" />
    </Icon>
  );
}

export function CheckIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <Icon width="16" height="16" strokeWidth="2.4" {...props}>
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </Icon>
  );
}

/** Export: a box with an arrow out of it. */
export function ShareIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <Icon width="16" height="16" strokeWidth="2.2" {...props}>
      <path d="M8 9.5H6.5a2 2 0 0 0-2 2V19a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-7.5a2 2 0 0 0-2-2H16M12 14.5V3M8.5 6.5 12 3l3.5 3.5" />
    </Icon>
  );
}

export function ArrowRightIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <Icon width="16" height="16" strokeWidth="2.4" {...props}>
      <path d="M4.5 12h15M13.5 6l6 6-6 6" />
    </Icon>
  );
}

/** Head and shoulders (account without a picture). */
export function PersonIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <Icon fill="currentColor" stroke="none" {...props}>
      <circle cx="12" cy="7.5" r="4.5" />
      <path d="M3.5 21a8.5 7.5 0 0 1 17 0z" />
    </Icon>
  );
}

/** Cloud with an arrow up (sync nudge). */
export function CloudUpIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <Icon width="22" height="22" strokeWidth="2" {...props}>
      <path d="M7 18.5H6.5a4.5 4.5 0 0 1-.7-8.95A6 6 0 0 1 17.4 8.3a4 4 0 0 1 .6 7.95M12 20.5v-8M9 15.5l3-3 3 3" />
    </Icon>
  );
}

/** Filled circle with a check cut out (selected rows in the export flow). */
export function CheckCircleFillIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <Icon width="20" height="20" {...props}>
      <Cutout shape={<circle cx="12" cy="12" r="10" />} cuts={<path d="M7.5 12.5l3 3 6-6.5" strokeWidth="2.4" />} />
    </Icon>
  );
}

/** Versus: two players facing each other, a spark between them. */
export function VersusIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <Icon width="20" height="20" {...props}>
      <path d="M3 6l5 6-5 6M21 6l-5 6 5 6" />
      <path d="M12.6 7.5l-2 4.5h2.8l-2 4.5" />
    </Icon>
  );
}

/** Best stat / best single (timer): crown in the accent gradient (follows the Gradient setting). */
export function CrownIcon(props: SVGProps<SVGSVGElement>) {
  const sId = `crown-${useId().replace(/:/g, "")}`;
  return (
    <svg viewBox="0 0 24 16" aria-hidden="true" {...props}>
      <defs>
        <linearGradient id={sId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" style={{ stopColor: "var(--color-gradient-from)" }} />
          <stop offset="1" style={{ stopColor: "var(--color-gradient-to)" }} />
        </linearGradient>
      </defs>
      <path d="M1.5 4.2 7 9 12 1.5 17 9l5.5-4.8L20.4 15H3.6Z" fill={`url(#${sId})`} stroke={`url(#${sId})`} strokeWidth="1" strokeLinejoin="round" />
    </svg>
  );
}

/** Manchester Prestige (Tools): a camel. */
export function CamelIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <Icon width="20" height="20" {...props}>
      <path d="M2.5 19v-5.5c0-2 1.2-3.5 3-3.5 1 0 1.6-2.5 3.3-2.5s2 2.5 3 2.5 1.4-2.5 3-2.5 2.2 2.5 2.2 4.5" />
      <path d="M17 12l1.5-5.5c.3-1 1.6-1.2 2.3-.5l.7.8" />
      <path d="M5 19v-4.5M8 19v-4M14 19v-4M17 19v-6" />
    </Icon>
  );
}

/** Cube Battle (Tools): two cubes, the right one tilted. */
export function BattleIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <Icon width="20" height="20" {...props}>
      <rect x="2" y="8" width="9" height="9" rx="2" />
      <rect x="13.5" y="5" width="9" height="9" rx="2" transform="rotate(14 18 9.5)" />
      <path d="M6.5 8v9M2 12.5h9" />
    </Icon>
  );
}

/** Playground (Tools): people around a table. */
export function PlaygroundIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <Icon width="20" height="20" {...props}>
      <circle cx="12" cy="12" r="4" />
      <circle cx="12" cy="3.6" r="1.6" fill="currentColor" />
      <circle cx="20" cy="9.6" r="1.6" fill="currentColor" />
      <circle cx="17" cy="19" r="1.6" fill="currentColor" />
      <circle cx="7" cy="19" r="1.6" fill="currentColor" />
      <circle cx="4" cy="9.6" r="1.6" fill="currentColor" />
    </Icon>
  );
}

/** Battle royale (Tools): a heart; the hearts of the players are the same. */
export function HeartIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <Icon width="20" height="20" fill="currentColor" {...props}>
      <path d="M12 20.5C5 15.5 2.5 12 2.5 8.5A5 5 0 0 1 12 6.3a5 5 0 0 1 9.5 2.2c0 3.5-2.5 7-9.5 12z" />
    </Icon>
  );
}

/** Settings list "General": three sliders. */
export function SlidersIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <Icon width="20" height="20" strokeWidth="2" {...props}>
      <path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1" />
      <circle cx="15" cy="6" r="2" />
      <circle cx="9" cy="12" r="2" />
      <circle cx="17" cy="18" r="2" />
    </Icon>
  );
}

/** Settings list "Appearance": a half-filled circle. */
export function ContrastIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <Icon width="20" height="20" strokeWidth="2" {...props}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 3.5a8.5 8.5 0 0 1 0 17z" fill="currentColor" />
    </Icon>
  );
}

/** Settings list "Send Feedback": a speech bubble. */
export function BubbleIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <Icon width="20" height="20" strokeWidth="2" {...props}>
      <path d="M4 5h16v11H11l-5 4v-4H4z" />
    </Icon>
  );
}

/** Settings list "Updates": a megaphone. */
export function MegaphoneIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <Icon width="20" height="20" strokeWidth="2" {...props}>
      <path d="M4 9.5v5a1 1 0 0 0 1 1h3.2l7.8 4v-15l-7.8 4H5a1 1 0 0 0-1 1z" />
      <path d="M8.5 15.8l1 4h2.6l-.9-2.800" />
      <path d="M19.5 9.2a4 4 0 0 1 0 5.6" />
    </Icon>
  );
}

/** Settings list "Tutorials": a card with a play triangle. */
export function PlayCardIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <Icon width="20" height="20" strokeWidth="2" {...props}>
      <rect x="4.5" y="3.5" width="15" height="17" rx="2.5" />
      <path d="M10 9l5 3-5 3z" fill="currentColor" />
    </Icon>
  );
}

/** Settings list "About": an "i" in a circle. */
export function InfoCircleIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <Icon width="20" height="20" strokeWidth="2" {...props}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 11v5.5" />
      <circle cx="12" cy="7.8" r="0.6" fill="currentColor" />
    </Icon>
  );
}

/** The crown in the text colour (Weekly Competition). */
export function CrownSolidIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" {...props}>
      <path d="M2.5 8.2 8 13l4-7.5 4 7.5 5.5-4.8L19.4 19H4.6Z" fill="currentColor" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
    </svg>
  );
}

/** Merge sessions: two lines become one. */
export function MergeIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <Icon width="18" height="18" strokeWidth="2.2" {...props}>
      <path d="M5 4v3a5 5 0 0 0 5 5h2M19 4v3a5 5 0 0 1-5 5h-2M12 12v8M8.5 16.5 12 20l3.5-3.5" />
    </Icon>
  );
}

export function ChevronRightIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <Icon width="18" height="18" strokeWidth="2.2" {...props}>
      <path d="M9 5l7 7-7 7" />
    </Icon>
  );
}

export function ChevronDownIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <Icon width="16" height="16" strokeWidth="2.4" {...props}>
      <path d="M5 9l7 7 7-7" />
    </Icon>
  );
}

/** Clock with an arrow turning back (scramble history on the timer). */
export function HistoryIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <Icon width="14" height="14" strokeWidth="2.4" {...props}>
      <path d="M3.5 12a8.5 8.5 0 1 0 2.5-6" />
      <path d="M3 3.5V8h4.5" />
      <path d="M12 7.5V12l3 2" />
    </Icon>
  );
}

/** Bluetooth rune (own drawing). */
export function BluetoothIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <Icon width="22" height="22" {...props}>
      <path d="M7 7.5l10 9-5 4.5V3l5 4.5-10 9" />
    </Icon>
  );
}

/** Stackmat timer: the mat's bar with its display between two pads (own drawing). */
export function StackmatIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <Icon width="24" height="24" {...props}>
      <rect x="2.5" y="7" width="19" height="10" rx="3" />
      <path d="M8 7v10M16 7v10M11 12h2" />
    </Icon>
  );
}

/** Keyboard (typing button on the timer). */
export function KeyboardIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <Icon width="24" height="24" {...props}>
      <rect x="2.5" y="6" width="19" height="12.5" rx="2.5" />
      <path d="M6.5 10h.01M10.2 10h.01M13.8 10h.01M17.5 10h.01M8 14.7h8" />
    </Icon>
  );
}

/** Pushpin (pinned sessions in the quick switch). */
export function PinIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 16 16" width="9" height="9" fill="currentColor" aria-hidden="true" {...props}>
      <path d="M10 1l5 5-2 1-3 3 .5 4-1.5 1.5-3-3L2 16l-1-1 3.5-4-3-3L3 6.5l4 .5 3-3z" />
    </svg>
  );
}

/** Install: arrow down onto a line. */
export function DownloadIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <Icon width="18" height="18" strokeWidth="2.2" {...props}>
      <path d="M12 3.5v11.5M7 10l5 5 5-5M5 20.5h14" />
    </Icon>
  );
}

/** Three dots in a row (Safari's and other browsers' "more" button). */
export function DotsHIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <Icon width="16" height="16" fill="currentColor" stroke="none" {...props}>
      <circle cx="5" cy="12" r="2" />
      <circle cx="12" cy="12" r="2" />
      <circle cx="19" cy="12" r="2" />
    </Icon>
  );
}

/** Three dots in a column (Chrome's menu on Android). */
export function DotsVIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <Icon width="16" height="16" fill="currentColor" stroke="none" {...props}>
      <circle cx="12" cy="5" r="2" />
      <circle cx="12" cy="12" r="2" />
      <circle cx="12" cy="19" r="2" />
    </Icon>
  );
}

/** Plus in a rounded square ("Add to Home Screen"). */
export function PlusSquareIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <Icon width="16" height="16" strokeWidth="2.2" {...props}>
      <rect x="4" y="4" width="16" height="16" rx="4" />
      <path d="M12 8.5v7M8.5 12h7" />
    </Icon>
  );
}

/** Arrow out of a box (open in another app). */
export function ExternalIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <Icon width="16" height="16" strokeWidth="2.2" {...props}>
      <path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />
    </Icon>
  );
}

/** Two people (the Playground on the timer). */
export function PeopleIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <Icon width="20" height="20" strokeWidth="2" {...props}>
      <circle cx="9" cy="8" r="3.6" />
      <path d="M2.5 20c0-3.8 2.7-6 6.5-6s6.5 2.2 6.5 6M16 4.8a3.4 3.4 0 0 1 0 6.4M18.5 14.6c2 .8 3 2.6 3 5.4" />
    </Icon>
  );
}
