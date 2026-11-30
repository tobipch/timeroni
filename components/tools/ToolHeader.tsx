import type { ReactNode } from "react";
import { CloseIcon } from "@/components/Icons";
import { A_EVENTS } from "@/lib/scramble/events";

interface Props {
  sName: string;
  icon: ReactNode;
  onClose: () => void;
  /** Extra controls inside the pill (puzzle picker, calculator type). */
  children?: ReactNode;
  sClassName?: string;
}

/** CubeTime's tool header: an overlay1 pill with icon, name and controls; close button on the right. */
export function ToolHeader({ sName, icon, onClose, children, sClassName = "" }: Props) {
  return (
    <header className={`relative z-10 flex items-center justify-between gap-2 px-4 pt-[calc(env(safe-area-inset-top)+12px)] ${sClassName}`}>
      <div className="flex h-[35px] min-w-0 items-center rounded-md bg-surface-2">
        <h2 className="flex shrink-0 items-center gap-1.5 pr-4 pl-2 font-medium">
          {icon}
          {sName}
        </h2>
        {children}
      </div>
      <button
        type="button"
        aria-label="Close"
        className="flex h-[35px] w-[35px] shrink-0 items-center justify-center rounded-full bg-surface-2 text-muted shadow"
        onClick={onClose}
      >
        <CloseIcon />
      </button>
    </header>
  );
}

/** Puzzle picker inside the tool header (CubeTime's scramble type picker). */
export function PuzzleSelect({ sValue, onChange, bDisabled = false }: { sValue: string; onChange: (s: string) => void; bDisabled?: boolean }) {
  return (
    <select aria-label="Puzzle" className="mr-2 min-w-0 bg-transparent text-[15px] text-accent-text disabled:text-muted" value={sValue} disabled={bDisabled} onChange={(e) => onChange(e.target.value)}>
      {A_PUZZLE_OPTIONS}
    </select>
  );
}

const A_PUZZLE_OPTIONS = A_EVENTS.map((ev) => (
  <option key={ev.id} value={ev.id}>
    {ev.name}
  </option>
));
