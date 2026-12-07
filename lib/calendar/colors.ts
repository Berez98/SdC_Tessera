export const EVENT_COLOR_VALUES = [
  "blue",
  "emerald",
  "rose",
  "amber",
  "violet",
  "cyan",
  "orange",
  "slate",
] as const;

export type EventColor = (typeof EVENT_COLOR_VALUES)[number];

export type EventColorStyle = {
  label: string;
  circle: string;
  dot: string;
  badge: string;
  swatch: string;
  border: string;
};

export const DEFAULT_EVENT_COLOR: EventColor = "blue";

export const EVENT_COLOR_STYLES: Record<EventColor, EventColorStyle> = {
  blue: {
    label: "Blu",
    circle: "bg-blue-600 text-white ring-2 ring-blue-300 dark:bg-blue-500 dark:text-white dark:ring-blue-300/60",
    dot: "bg-blue-600 dark:bg-blue-400",
    badge: "bg-blue-100 text-blue-900 dark:bg-blue-950/70 dark:text-blue-200",
    swatch: "bg-blue-600 dark:bg-blue-500",
    border: "border-l-4 border-l-blue-600 dark:border-l-blue-400",
  },
  emerald: {
    label: "Smeraldo",
    circle: "bg-emerald-600 text-white ring-2 ring-emerald-300 dark:bg-emerald-500 dark:text-white dark:ring-emerald-300/60",
    dot: "bg-emerald-600 dark:bg-emerald-400",
    badge: "bg-emerald-100 text-emerald-900 dark:bg-emerald-950/70 dark:text-emerald-200",
    swatch: "bg-emerald-600 dark:bg-emerald-500",
    border: "border-l-4 border-l-emerald-600 dark:border-l-emerald-400",
  },
  rose: {
    label: "Rosa",
    circle: "bg-rose-600 text-white ring-2 ring-rose-300 dark:bg-rose-500 dark:text-white dark:ring-rose-300/60",
    dot: "bg-rose-600 dark:bg-rose-400",
    badge: "bg-rose-100 text-rose-900 dark:bg-rose-950/70 dark:text-rose-200",
    swatch: "bg-rose-600 dark:bg-rose-500",
    border: "border-l-4 border-l-rose-600 dark:border-l-rose-400",
  },
  amber: {
    label: "Ambra",
    circle: "bg-amber-500 text-slate-950 ring-2 ring-amber-300 dark:bg-amber-400 dark:text-zinc-950 dark:ring-amber-200/70",
    dot: "bg-amber-500 dark:bg-amber-400",
    badge: "bg-amber-100 text-amber-950 dark:bg-amber-950/70 dark:text-amber-200",
    swatch: "bg-amber-500 dark:bg-amber-400",
    border: "border-l-4 border-l-amber-500 dark:border-l-amber-400",
  },
  violet: {
    label: "Viola",
    circle: "bg-violet-600 text-white ring-2 ring-violet-300 dark:bg-violet-500 dark:text-white dark:ring-violet-300/60",
    dot: "bg-violet-600 dark:bg-violet-400",
    badge: "bg-violet-100 text-violet-900 dark:bg-violet-950/70 dark:text-violet-200",
    swatch: "bg-violet-600 dark:bg-violet-500",
    border: "border-l-4 border-l-violet-600 dark:border-l-violet-400",
  },
  cyan: {
    label: "Ciano",
    circle: "bg-cyan-600 text-white ring-2 ring-cyan-300 dark:bg-cyan-500 dark:text-zinc-950 dark:ring-cyan-300/60",
    dot: "bg-cyan-600 dark:bg-cyan-400",
    badge: "bg-cyan-100 text-cyan-950 dark:bg-cyan-950/70 dark:text-cyan-200",
    swatch: "bg-cyan-600 dark:bg-cyan-500",
    border: "border-l-4 border-l-cyan-600 dark:border-l-cyan-400",
  },
  orange: {
    label: "Arancione",
    circle: "bg-orange-600 text-white ring-2 ring-orange-300 dark:bg-orange-500 dark:text-white dark:ring-orange-300/60",
    dot: "bg-orange-600 dark:bg-orange-400",
    badge: "bg-orange-100 text-orange-950 dark:bg-orange-950/70 dark:text-orange-200",
    swatch: "bg-orange-600 dark:bg-orange-500",
    border: "border-l-4 border-l-orange-600 dark:border-l-orange-400",
  },
  slate: {
    label: "Ardesia",
    circle: "bg-slate-700 text-white ring-2 ring-slate-300 dark:bg-zinc-600 dark:text-white dark:ring-zinc-400/60",
    dot: "bg-slate-600 dark:bg-zinc-400",
    badge: "bg-slate-200 text-slate-900 dark:bg-zinc-800 dark:text-zinc-200",
    swatch: "bg-slate-600 dark:bg-zinc-500",
    border: "border-l-4 border-l-slate-600 dark:border-l-zinc-400",
  },
};

export function isEventColor(value: unknown): value is EventColor {
  return typeof value === "string"
    && (EVENT_COLOR_VALUES as readonly string[]).includes(value);
}

export function getEventColor(value: unknown): EventColor {
  return isEventColor(value) ? value : DEFAULT_EVENT_COLOR;
}

export function getEventColorStyle(value: unknown): EventColorStyle {
  return EVENT_COLOR_STYLES[getEventColor(value)];
}
