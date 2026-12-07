"use client";

import { useEffect, useState } from "react";
import { Monitor, Moon, Sun } from "lucide-react";
import {
  THEME_CHANGE_EVENT,
  THEME_STORAGE_KEY,
  applyThemePreference,
  parseThemePreference,
  readStoredThemePreference,
  setAppThemePreference,
  type AppThemePreference,
} from "../../lib/theme/client.ts";

type Props = {
  variant?: "compact" | "segmented";
};

const OPTIONS: Array<{
  value: AppThemePreference;
  label: string;
  Icon: typeof Monitor;
}> = [
  { value: "system", label: "Sistema", Icon: Monitor },
  { value: "light", label: "Chiaro", Icon: Sun },
  { value: "dark", label: "Scuro", Icon: Moon },
];

export function ThemeToggle({ variant = "compact" }: Props) {
  const [mounted, setMounted] = useState(false);
  const [preference, setPreference] = useState<AppThemePreference>("system");

  useEffect(() => {
    setMounted(true);
    const initial = readStoredThemePreference();
    setPreference(initial);
    applyThemePreference(initial);

    const media = typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-color-scheme: dark)")
      : null;

    const handleSystemChange = () => {
      const current = readStoredThemePreference();
      if (current === "system") {
        applyThemePreference("system");
      }
    };

    const handleThemeEvent = (event: Event) => {
      const detail = (event as CustomEvent<unknown>).detail;
      setPreference(parseThemePreference(detail));
    };

    const handleStorage = (event: StorageEvent) => {
      if (event.key === THEME_STORAGE_KEY) {
        const next = parseThemePreference(event.newValue);
        setPreference(next);
        applyThemePreference(next);
      }
    };

    media?.addEventListener("change", handleSystemChange);
    window.addEventListener(THEME_CHANGE_EVENT, handleThemeEvent);
    window.addEventListener("storage", handleStorage);
    return () => {
      media?.removeEventListener("change", handleSystemChange);
      window.removeEventListener(THEME_CHANGE_EVENT, handleThemeEvent);
      window.removeEventListener("storage", handleStorage);
    };
  }, []);

  function choose(next: AppThemePreference) {
    setPreference(next);
    setAppThemePreference(next);
  }

  if (variant === "compact") {
    const activeIndex = OPTIONS.findIndex((option) => option.value === preference);
    const current = OPTIONS[activeIndex >= 0 ? activeIndex : 0];
    const next = OPTIONS[(activeIndex + 1) % OPTIONS.length];
    const ActiveIcon = mounted ? current.Icon : Monitor;
    const activeLabel = mounted ? current.label : "Sistema";

    return (
      <button
        type="button"
        onClick={() => choose(next.value)}
        className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-xl border border-border-subtle bg-surface px-2.5 text-xs font-medium text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink"
        aria-label={`Tema: ${activeLabel}. Tocca per cambiare in ${next.label}`}
        title={`Tema: ${activeLabel}`}
      >
        <ActiveIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span className="hidden sm:inline">{activeLabel}</span>
      </button>
    );
  }

  return (
    <div
      className="grid grid-cols-3 gap-1.5 rounded-xl border border-border-subtle bg-surface-muted p-1"
      role="radiogroup"
      aria-label="Tema dell'applicazione"
    >
      {OPTIONS.map(({ value, label, Icon }) => {
        const selected = mounted ? preference === value : value === "system";
        return (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => choose(value)}
            className={selected
              ? "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg bg-surface px-2.5 py-2 text-xs font-semibold text-ink shadow-xs sm:text-sm"
              : "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-medium text-ink-muted transition-colors hover:text-ink sm:text-sm"}
          >
            <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{label}</span>
          </button>
        );
      })}
    </div>
  );
}
