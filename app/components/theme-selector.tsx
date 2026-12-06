"use client";

import { PROFILE_THEME_CLASSES, PROFILE_THEME_VALUES, type ProfileTheme } from "../../lib/profile-themes.ts";

type Props = {
  value: ProfileTheme;
  onChange: (theme: ProfileTheme) => void;
  disabled?: boolean;
};

export function ThemeSelector({ value, onChange, disabled = false }: Props) {
  const preview = PROFILE_THEME_CLASSES[value];
  return (
    <fieldset className="space-y-2">
      <legend className="font-medium">Colore del tema</legend>
      <div className="flex flex-wrap gap-3" role="radiogroup" aria-label="Colore del tema">
        {PROFILE_THEME_VALUES.map((theme) => {
          const selected = theme === value;
          return (
            <button
              key={theme}
              type="button"
              role="radio"
              aria-checked={selected}
              aria-pressed={selected}
              className={`h-11 w-11 rounded-full ring-2 ${PROFILE_THEME_CLASSES[theme].swatch} ${PROFILE_THEME_CLASSES[theme].avatarRing} ${selected ? "outline outline-2 outline-offset-2 outline-slate-900" : ""}`}
              onClick={() => onChange(theme)}
              disabled={disabled}
              title={theme}
            >
              <span className="sr-only">{theme}</span>
            </button>
          );
        })}
      </div>
      <div aria-hidden="true" className="overflow-hidden rounded-xl border">
        <div className={`h-12 ${preview.banner}`}></div>
        <div className="flex flex-wrap items-center gap-2 p-3">
          <span className={`rounded-full px-2 py-1 text-xs ${preview.badge}`}>Badge</span>
          <span className={`rounded px-3 py-1 text-xs ${preview.button}`}>Bottone</span>
          <span className="ml-auto text-xs text-slate-600">{value}</span>
        </div>
      </div>
    </fieldset>
  );
}
