"use client";
import { A_THEME_PRESETS, BASE_COLOURS, type ThemeId } from "@/lib/settings/themes";

/**
 * Theme preset picker (user request, approved prototype): a card per preset with its dark background,
 * gradient dot and bar. Colours change at once through the --p-* properties (useAppearance).
 */
export function ThemeSetting({ value, onChange }: { value: ThemeId; onChange: (id: ThemeId) => void }) {
  return (
    <div className="py-2">
      <p className="font-medium">Theme</p>
      <p className="text-sm text-muted">Colours of the gradient, buttons, the selected tab, crowns and best stats, in dark and light mode.</p>
      <div className="mt-3 grid grid-cols-[repeat(auto-fill,minmax(7.5rem,1fr))] gap-2.5" role="radiogroup" aria-label="Theme" data-testid="theme-presets">
        {A_THEME_PRESETS.map((preset) => {
          const sBg = preset.dark.bg ?? BASE_COLOURS.dark.bg;
          const sGradient = `${preset.gradient[0]}, ${preset.gradient[1]}`;
          const bChecked = preset.id === value;
          return (
            <button
              key={preset.id}
              type="button"
              role="radio"
              aria-checked={bChecked}
              className={`flex flex-col gap-1.5 rounded-xl border-2 bg-surface-2 p-2 text-left ${bChecked ? "border-fg" : "border-transparent"}`}
              onClick={() => onChange(preset.id)}
            >
              <span className="relative block h-12 overflow-hidden rounded-lg" style={{ background: sBg }} aria-hidden="true">
                <span className="absolute top-2 right-2 h-4 w-4 rounded-full" style={{ background: `linear-gradient(135deg, ${sGradient})` }} />
                <span className="absolute right-2 bottom-2 left-2 h-1.5 rounded-full" style={{ background: `linear-gradient(90deg, ${sGradient})` }} />
              </span>
              <span className="text-sm leading-tight font-semibold">{preset.sName}</span>
              <span className="text-xs leading-tight text-muted">{preset.sDescription}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
