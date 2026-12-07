import type { CalendarEventItem, CalendarMonthData } from "./types.ts";

export type CalendarField =
  | "title"
  | "description"
  | "eventDate"
  | "eventTime"
  | "color";

export type CalendarActionCode =
  | "validation"
  | "unauthenticated"
  | "profile_missing"
  | "forbidden"
  | "auth"
  | "database"
  | "not_found"
  | "conflict";

export type CalendarActionFailure = {
  ok: false;
  code: CalendarActionCode;
  message: string;
  fieldErrors?: Partial<Record<CalendarField, string>>;
};

export type CalendarInputValidation<T> =
  | { ok: true; data: T }
  | { ok: false; message: string; fieldErrors: Partial<Record<CalendarField, string>> };

export type CalendarEventMutationResult =
  | CalendarActionFailure
  | { ok: true; event: CalendarEventItem };

export type CalendarEventDeletionResult =
  | CalendarActionFailure
  | { ok: true; eventId: string };

export type CalendarMonthResult =
  | CalendarActionFailure
  | { ok: true; data: CalendarMonthData };
