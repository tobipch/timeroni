import type { Settings } from "@/lib/settings/schema";

type Choice = "dark" | "light" | "system";
const A_CHOICES: readonly (readonly [Choice, string])[] = [
  ["dark", "Dark"],
  ["light", "Light"],
  ["system", "System"],
];

/** Dark, light or as the device (user request 2026-12-24: one button instead of CubeTime's two switches). */
export function AppearanceSetting({ settings, onChange }: { settings: Pick<Settings, "bOverrideAppearance" | "bDarkMode">; onChange: (patch: Partial<Settings>) => void }) {
  const choice: Choice = !settings.bOverrideAppearance ? "system" : settings.bDarkMode ? "dark" : "light";
  return (
    <div className="grid grid-cols-3 gap-1 rounded-xl bg-surface-2 p-1" role="radiogroup" aria-label="Dark or light mode" data-testid="appearance-mode">
      {A_CHOICES.map(([id, sName]) => (
        <button
          key={id}
          type="button"
          role="radio"
          aria-checked={id === choice}
          className={`h-10 rounded-[9px] text-[15px] ${id === choice ? "bg-fg font-bold text-bg" : "font-semibold text-muted"}`}
          onClick={() => onChange(id === "system" ? { bOverrideAppearance: false } : { bOverrideAppearance: true, bDarkMode: id === "dark" })}
        >
          {sName}
        </button>
      ))}
    </div>
  );
}
