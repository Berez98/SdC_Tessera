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
      <legend className="font-label text-label-lg text-on-surface">Colore del tema</legend>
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
              className={`h-11 w-11 rounded-full ring-2 ring-offset-2 ring-offset-surface-container-lowest transition-transform hover:scale-105 ${PROFILE_THEME_CLASSES[theme].swatch} ${PROFILE_THEME_CLASSES[theme].avatarRing} ${selected ? "outline-2 outline-offset-3 outline-on-surface" : ""}`}
              onClick={() => onChange(theme)}
              disabled={disabled}
              title={theme}
            >
              <span className="sr-only">{theme}</span>
            </button>
          );
        })}
      </div>
      <div aria-hidden="true" className="overflow-hidden rounded-md border border-outline-variant bg-surface-container-lowest">
        <div className={`h-1.5 bg-gradient-to-r ${preview.bar}`} />
        <div className="flex flex-wrap items-center gap-2.5 p-3">
          <span className={`flex h-8 w-8 items-center justify-center rounded-full bg-surface-container font-body text-label-sm font-semibold ring-2 ${preview.avatarRing} ring-offset-2 ring-offset-surface-container-lowest`}>
            MR
          </span>
          <span className={`rounded-full px-2.5 py-0.5 font-label text-label-sm ${preview.badge}`}>Badge</span>
          <span className="ml-auto font-body text-label-sm font-medium capitalize text-on-surface-variant">{value}</span>
        </div>
      </div>
    </fieldset>
  );
}
