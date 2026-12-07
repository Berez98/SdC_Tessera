"use client";

import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";
import {
  THEME_CHANGE_EVENT,
  THEME_STORAGE_KEY,
  applyThemePreference,
  getSystemPrefersDark,
  parseThemePreference,
  readStoredThemePreference,
  resolveEffectiveTheme,
  toggleAppTheme,
} from "../../lib/theme/client.ts";

export function ThemeToggle() {
  const [mounted, setMounted] = useState(false);
  const [effectiveTheme, setEffectiveTheme] = useState<"light" | "dark">("light");

  useEffect(() => {
    setMounted(true);
    const initial = readStoredThemePreference();
    setEffectiveTheme(applyThemePreference(initial));

    const media = typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-color-scheme: dark)")
      : null;

    const syncFromStorage = () => {
      const current = readStoredThemePreference();
      setEffectiveTheme(applyThemePreference(current));
    };

    const handleSystemChange = () => {
      const current = readStoredThemePreference();
      if (current === "system") {
        setEffectiveTheme(applyThemePreference("system"));
      }
    };

    const handleThemeEvent = (event: Event) => {
      const next = parseThemePreference((event as CustomEvent<unknown>).detail);
      setEffectiveTheme(resolveEffectiveTheme(next, getSystemPrefersDark()));
    };

    const handleStorage = (event: StorageEvent) => {
      if (event.key === THEME_STORAGE_KEY) {
        syncFromStorage();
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

  function handleToggle() {
    setEffectiveTheme(toggleAppTheme());
  }

  const label = mounted
    ? (effectiveTheme === "dark" ? "Passa alla modalità chiara" : "Passa alla modalità scura")
    : "Cambia tema";

  return (
    <button
      type="button"
      onClick={handleToggle}
      className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-border-subtle bg-surface text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink"
      aria-label={label}
      title={label}
    >
      <Sun className="hidden h-4 w-4 dark:block" aria-hidden="true" data-theme-icon="sun" />
      <Moon className="block h-4 w-4 dark:hidden" aria-hidden="true" data-theme-icon="moon" />
    </button>
  );
}
