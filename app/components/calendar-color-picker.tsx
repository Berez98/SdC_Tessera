"use client";

import { Check } from "lucide-react";
import {
  EVENT_COLOR_STYLES,
  EVENT_COLOR_VALUES,
  type EventColor,
} from "../../lib/calendar/colors.ts";

type Props = {
  value: EventColor;
  onChange: (color: EventColor) => void;
  disabled?: boolean;
  label?: string;
};

export function CalendarColorPicker({
  value,
  onChange,
  disabled = false,
  label = "Colore nel calendario",
}: Props) {
  return (
    <fieldset className="space-y-2.5">
      <legend className="font-label text-label-lg text-on-surface">{label}</legend>
      <div className="flex flex-wrap gap-2.5" role="radiogroup" aria-label={label}>
        {EVENT_COLOR_VALUES.map((color) => {
          const style = EVENT_COLOR_STYLES[color];
          const selected = color === value;
          return (
            <button
              key={color}
              type="button"
              role="radio"
              aria-checked={selected}
              aria-label={style.label}
              title={style.label}
              disabled={disabled}
              onClick={() => onChange(color)}
              className={`inline-flex h-11 w-11 items-center justify-center rounded-full transition-transform hover:scale-105 disabled:cursor-not-allowed disabled:opacity-50 ${style.swatch} ${
                selected ? "ring-2 ring-on-surface ring-offset-2 ring-offset-surface-container-lowest" : ""
              }`}
            >
              {selected ? (
                <Check className="h-4 w-4 text-white drop-shadow-xs" aria-hidden="true" />
              ) : (
                <span className="sr-only">{style.label}</span>
              )}
            </button>
          );
        })}
      </div>
      <p className="font-body text-label-sm text-on-surface-variant">
        Selezionato: <span className="font-semibold text-on-surface">{EVENT_COLOR_STYLES[value].label}</span>
      </p>
    </fieldset>
  );
}
