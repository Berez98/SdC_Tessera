import { isEventColor, type EventColor } from "./colors.ts";
import type { CalendarField, CalendarInputValidation } from "./action-types.ts";

export type CalendarEventInput = {
  title: string;
  description: string | null;
  location: string | null;
  eventDate: string;
  eventTime: string | null;
  color: EventColor;
};

const TITLE_MIN_LENGTH = 2;
const TITLE_MAX_LENGTH = 300;
const DESCRIPTION_MAX_LENGTH = 2000;
const LOCATION_MAX_LENGTH = 200;
const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const ISO_MONTH_PATTERN = /^(\d{4})-(\d{2})$/;
const TIME_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?$/;

export const ROME_TIME_ZONE = "Europe/Rome";

type FieldResult<T> =
  | { ok: true; value: T }
  | { ok: false; field: CalendarField; message: string };

function recordInput(input: unknown): input is Record<string, unknown> {
  return typeof input === "object" && input !== null && !Array.isArray(input);
}

function codePointLength(value: string): number {
  return Array.from(value).length;
}

export function isValidIsoDate(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const match = ISO_DATE_PATTERN.exec(value.trim());
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const utc = new Date(Date.UTC(year, month - 1, day));
  return (
    utc.getUTCFullYear() === year
    && utc.getUTCMonth() === month - 1
    && utc.getUTCDate() === day
  );
}

export function normalizeEventTime(value: unknown): string | null | false {
  if (value === undefined || value === null) return null;
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const match = TIME_PATTERN.exec(trimmed);
  if (!match) return false;
  return `${match[1]}:${match[2]}`;
}

export function getRomeTodayIso(now: Date = new Date(Date.now())): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: ROME_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const year = parts.find((p) => p.type === "year")?.value ?? "2026";
  const month = parts.find((p) => p.type === "month")?.value ?? "01";
  const day = parts.find((p) => p.type === "day")?.value ?? "01";
  return `${year}-${month}-${day}`;
}

export function parseMonthParam(value: unknown, fallbackNow: Date = new Date()): string {
  if (typeof value === "string") {
    const trimmed = value.trim();
    const match = ISO_MONTH_PATTERN.exec(trimmed);
    if (match) {
      const month = Number(match[2]);
      if (month >= 1 && month <= 12) return `${match[1]}-${match[2]}`;
    }
  }
  return getRomeTodayIso(fallbackNow).slice(0, 7);
}

export function parseDateParam(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return isValidIsoDate(trimmed) ? trimmed : null;
}

export function getMonthDateBounds(month: string): { start: string; end: string } {
  const match = ISO_MONTH_PATTERN.exec(month);
  if (!match) {
    return getMonthDateBounds(getRomeTodayIso().slice(0, 7));
  }
  const year = Number(match[1]);
  const monthNum = Number(match[2]);
  const lastDay = new Date(Date.UTC(year, monthNum, 0)).getUTCDate();
  return {
    start: `${match[1]}-${match[2]}-01`,
    end: `${match[1]}-${match[2]}-${String(lastDay).padStart(2, "0")}`,
  };
}

export function formatEventDateItalian(isoDate: string): string {
  if (!isValidIsoDate(isoDate)) return isoDate;
  const [y, m, d] = isoDate.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  return new Intl.DateTimeFormat("it-IT", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}

export function formatEventTimeShort(value: string | null | undefined): string | null {
  if (!value) return null;
  const match = TIME_PATTERN.exec(value.trim());
  if (!match) return null;
  return `${match[1]}:${match[2]}`;
}

function readTitle(value: unknown): FieldResult<string> {
  const title = typeof value === "string" ? value.trim() : "";
  if (
    codePointLength(title) < TITLE_MIN_LENGTH
    || codePointLength(title) > TITLE_MAX_LENGTH
  ) {
    return {
      ok: false,
      field: "title",
      message: "Il nome dell'evento deve avere 2-300 caratteri.",
    };
  }
  return { ok: true, value: title };
}

function readDescription(value: unknown): FieldResult<string | null> {
  if (value === undefined || value === null) return { ok: true, value: null };
  if (typeof value !== "string") {
    return {
      ok: false,
      field: "description",
      message: "Inserisci una descrizione valida.",
    };
  }
  if (codePointLength(value) > DESCRIPTION_MAX_LENGTH) {
    return {
      ok: false,
      field: "description",
      message: "La descrizione puo avere al massimo 2000 caratteri.",
    };
  }
  return { ok: true, value: value.trim() || null };
}

function readLocation(value: unknown): FieldResult<string | null> {
  if (value === undefined || value === null) return { ok: true, value: null };
  if (typeof value !== "string") {
    return {
      ok: false,
      field: "location",
      message: "Inserisci un luogo valido.",
    };
  }
  const trimmed = value.trim();
  if (codePointLength(trimmed) > LOCATION_MAX_LENGTH) {
    return {
      ok: false,
      field: "location",
      message: "Il luogo puo avere al massimo 200 caratteri.",
    };
  }
  return { ok: true, value: trimmed || null };
}

function readEventDate(value: unknown): FieldResult<string> {
  if (typeof value !== "string" || !isValidIsoDate(value)) {
    return {
      ok: false,
      field: "eventDate",
      message: "Seleziona una data valida.",
    };
  }
  return { ok: true, value: value.trim() };
}

function readEventTime(value: unknown): FieldResult<string | null> {
  const normalized = normalizeEventTime(value);
  if (normalized === false) {
    return {
      ok: false,
      field: "eventTime",
      message: "Inserisci un orario valido (HH:MM).",
    };
  }
  return { ok: true, value: normalized };
}

function readColor(value: unknown): FieldResult<EventColor> {
  if (!isEventColor(value)) {
    return {
      ok: false,
      field: "color",
      message: "Seleziona un colore valido per il calendario.",
    };
  }
  return { ok: true, value };
}

export function validateCalendarEventInput(
  input: unknown,
): CalendarInputValidation<CalendarEventInput> {
  if (!recordInput(input)) {
    return {
      ok: false,
      message: "I dati dell'evento non sono validi.",
      fieldErrors: {},
    };
  }

  const results = [
    readTitle(input.title),
    readDescription(input.description),
    readLocation(input.location),
    readEventDate(input.eventDate),
    readEventTime(input.eventTime),
    readColor(input.color),
  ] as const;

  const fieldErrors: Partial<Record<CalendarField, string>> = {};
  for (const res of results) {
    if (!res.ok) fieldErrors[res.field] = res.message;
  }

  if (Object.keys(fieldErrors).length > 0) {
    return {
      ok: false,
      message: "Controlla i campi indicati.",
      fieldErrors,
    };
  }

  return {
    ok: true,
    data: {
      title: (results[0] as { ok: true; value: string }).value,
      description: (results[1] as { ok: true; value: string | null }).value,
      location: (results[2] as { ok: true; value: string | null }).value,
      eventDate: (results[3] as { ok: true; value: string }).value,
      eventTime: (results[4] as { ok: true; value: string | null }).value,
      color: (results[5] as { ok: true; value: EventColor }).value,
    },
  };
}
