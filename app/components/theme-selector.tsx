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
    <fieldset className="space-y-3">
      <legend className="text-sm font-medium text-ink">Colore del tema</legend>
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
              className={`h-11 w-11 rounded-full ring-2 ring-offset-2 ring-offset-surface transition-transform hover:scale-105 ${PROFILE_THEME_CLASSES[theme].swatch} ${PROFILE_THEME_CLASSES[theme].avatarRing} ${selected ? "outline-2 outline-offset-3 outline-ink" : ""}`}
              onClick={() => onChange(theme)}
              disabled={disabled}
              title={theme}
            >
              <span className="sr-only">{theme}</span>
            </button>
          );
        })}
      </div>
      <div aria-hidden="true" className="overflow-hidden rounded-xl border border-border-subtle bg-surface">
        <div className={`h-12 ${preview.banner}`} />
        <div className="flex flex-wrap items-center gap-2 p-3">
          <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${preview.badge}`}>Badge</span>
          <span className={`rounded-lg px-3 py-1 text-xs font-medium ${preview.button}`}>Bottone</span>
          <span className="ml-auto text-xs font-medium capitalize text-ink-muted">{value}</span>
        </div>
      </div>
    </fieldset>
  );
}
