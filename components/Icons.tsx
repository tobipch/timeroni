/** Own minimal line icons (24x24, currentColor). */
import type { ReactNode, SVGProps } from "react";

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

export function TimerIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <Icon {...props}>
      <circle cx="12" cy="13.5" r="7.5" />
      <path d="M12 13.5V9.5M10 3h4M12 3v3M18.5 6.5l1.5-1.5" />
    </Icon>
  );
}

export function HourglassIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <Icon {...props}>
      <path d="M6.5 3h11M6.5 21h11M7.5 3c0 5 9 6 9 9s-9 4-9 9M16.5 3c0 5-9 6-9 9s9 4 9 9" />
    </Icon>
  );
}

export function ChartIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <Icon {...props}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 3.5V12l6 6" />
    </Icon>
  );
}

export function ListIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <Icon {...props}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M8 9h8M8 12h8M8 15h8" />
    </Icon>
  );
}

export function GearIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <Icon {...props}>
      <path d="M21.32 9.72 L21.32 14.28 L18.84 14.81 L18.83 14.85 L20.21 16.98 L16.98 20.21 L14.85 18.83 L14.81 18.84 L14.28 21.32 L9.72 21.32 L9.19 18.84 L9.15 18.83 L7.02 20.21 L3.79 16.98 L5.17 14.85 L5.16 14.81 L2.68 14.28 L2.68 9.72 L5.16 9.19 L5.17 9.15 L3.79 7.02 L7.02 3.79 L9.15 5.17 L9.19 5.16 L9.72 2.68 L14.28 2.68 L14.81 5.16 L14.85 5.17 L16.98 3.79 L20.21 7.02 L18.83 9.15 L18.84 9.19 Z" />
      <circle cx="12" cy="12" r="3.2" />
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
