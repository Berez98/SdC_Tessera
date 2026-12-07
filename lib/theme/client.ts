export const THEME_STORAGE_KEY = "sdc:theme";
export const THEME_CHANGE_EVENT = "sdc:theme-change";

export const APP_THEME_VALUES = ["system", "light", "dark"] as const;
export type AppThemePreference = (typeof APP_THEME_VALUES)[number];

export const THEME_COLORS = {
  light: "#f8fafc",
  dark: "#09090b",
} as const;

export function parseThemePreference(value: unknown): AppThemePreference {
  return value === "light" || value === "dark" || value === "system"
    ? value
    : "system";
}

export function resolveEffectiveTheme(
  preference: AppThemePreference,
  systemPrefersDark: boolean,
): "light" | "dark" {
  if (preference === "dark") return "dark";
  if (preference === "light") return "light";
  return systemPrefersDark ? "dark" : "light";
}

export function readStoredThemePreference(storage?: Pick<Storage, "getItem"> | null): AppThemePreference {
  const target = storage ?? (typeof window !== "undefined" ? window.localStorage : null);
  if (!target) return "system";
  try {
    return parseThemePreference(target.getItem(THEME_STORAGE_KEY));
  } catch {
    return "system";
  }
}

export function writeStoredThemePreference(
  preference: AppThemePreference,
  storage?: Pick<Storage, "setItem"> | null,
): void {
  const target = storage ?? (typeof window !== "undefined" ? window.localStorage : null);
  if (!target) return;
  try {
    target.setItem(THEME_STORAGE_KEY, preference);
  } catch {
    // Ignore storage errors in restricted contexts.
  }
}

export function getSystemPrefersDark(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

export function applyThemePreference(preference: AppThemePreference): "light" | "dark" {
  const resolved = resolveEffectiveTheme(preference, getSystemPrefersDark());
  if (typeof document !== "undefined") {
    document.documentElement.classList.toggle("dark", resolved === "dark");
    const color = THEME_COLORS[resolved];
    const metas = document.querySelectorAll('meta[name="theme-color"]');
    for (const meta of metas) {
      meta.setAttribute("content", color);
    }
  }
  return resolved;
}

export function setAppThemePreference(preference: AppThemePreference): "light" | "dark" {
  const safe = parseThemePreference(preference);
  writeStoredThemePreference(safe);
  const resolved = applyThemePreference(safe);
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(THEME_CHANGE_EVENT, { detail: safe }));
  }
  return resolved;
}

export function getNextToggledTheme(
  preference: AppThemePreference,
  systemPrefersDark: boolean,
): "light" | "dark" {
  return resolveEffectiveTheme(preference, systemPrefersDark) === "dark"
    ? "light"
    : "dark";
}

export function toggleAppTheme(): "light" | "dark" {
  const current = readStoredThemePreference();
  const next = getNextToggledTheme(current, getSystemPrefersDark());
  return setAppThemePreference(next);
}
