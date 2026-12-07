export const PROFILE_THEME_VALUES = [
  "slate",
  "indigo",
  "emerald",
  "rose",
  "amber",
  "violet",
] as const;

export type ProfileTheme = (typeof PROFILE_THEME_VALUES)[number];

export type ProfileThemeClasses = {
  banner: string;
  avatarRing: string;
  badge: string;
  button: string;
  swatch: string;
};

export const PROFILE_THEME_CLASSES: Record<ProfileTheme, ProfileThemeClasses> = {
  slate: {
    banner: "bg-linear-to-r from-slate-500 to-slate-700 dark:from-slate-600 dark:to-slate-800",
    avatarRing: "ring-slate-400 dark:ring-slate-500",
    badge: "bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-200",
    button: "bg-slate-700 text-white hover:bg-slate-800 dark:bg-slate-600 dark:hover:bg-slate-500",
    swatch: "bg-slate-500",
  },
  indigo: {
    banner: "bg-linear-to-r from-indigo-500 to-indigo-700 dark:from-indigo-600 dark:to-indigo-800",
    avatarRing: "ring-indigo-400 dark:ring-indigo-500",
    badge: "bg-indigo-100 text-indigo-800 dark:bg-indigo-950/70 dark:text-indigo-200",
    button: "bg-indigo-700 text-white hover:bg-indigo-800 dark:bg-indigo-600 dark:hover:bg-indigo-500",
    swatch: "bg-indigo-500",
  },
  emerald: {
    banner: "bg-linear-to-r from-emerald-500 to-emerald-700 dark:from-emerald-600 dark:to-emerald-800",
    avatarRing: "ring-emerald-400 dark:ring-emerald-500",
    badge: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-200",
    button: "bg-emerald-700 text-white hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500",
    swatch: "bg-emerald-500",
  },
  rose: {
    banner: "bg-linear-to-r from-rose-500 to-rose-700 dark:from-rose-600 dark:to-rose-800",
    avatarRing: "ring-rose-400 dark:ring-rose-500",
    badge: "bg-rose-100 text-rose-800 dark:bg-rose-950/70 dark:text-rose-200",
    button: "bg-rose-700 text-white hover:bg-rose-800 dark:bg-rose-600 dark:hover:bg-rose-500",
    swatch: "bg-rose-500",
  },
  amber: {
    banner: "bg-linear-to-r from-amber-400 to-amber-600 dark:from-amber-500 dark:to-amber-700",
    avatarRing: "ring-amber-400 dark:ring-amber-500",
    badge: "bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-200",
    button: "bg-amber-700 text-white hover:bg-amber-800 dark:bg-amber-600 dark:hover:bg-amber-500",
    swatch: "bg-amber-500",
  },
  violet: {
    banner: "bg-linear-to-r from-violet-500 to-violet-700 dark:from-violet-600 dark:to-violet-800",
    avatarRing: "ring-violet-400 dark:ring-violet-500",
    badge: "bg-violet-100 text-violet-800 dark:bg-violet-950/70 dark:text-violet-200",
    button: "bg-violet-700 text-white hover:bg-violet-800 dark:bg-violet-600 dark:hover:bg-violet-500",
    swatch: "bg-violet-500",
  },
};

export const DEFAULT_PROFILE_THEME: ProfileTheme = "slate";

export function isProfileTheme(value: unknown): value is ProfileTheme {
  return typeof value === "string"
    && (PROFILE_THEME_VALUES as readonly string[]).includes(value);
}

export function getProfileTheme(value: unknown): ProfileTheme {
  return isProfileTheme(value) ? value : DEFAULT_PROFILE_THEME;
}

export function getProfileThemeClasses(value: unknown): ProfileThemeClasses {
  return PROFILE_THEME_CLASSES[getProfileTheme(value)];
}
