import { isUuid } from "../feed/types.ts";
import type { NoteField, NoteInputValidation } from "./action-types.ts";

export const NOTE_TITLE_MIN = 2;
export const NOTE_TITLE_MAX = 150;
export const NOTE_CONTENT_MIN = 1;
export const NOTE_CONTENT_MAX = 50_000;
export const NOTE_TAGS_MAX = 5;
export const NOTE_TAG_LENGTH_MAX = 40;

export type ValidatedNoteInput = {
  title: string;
  content: string;
  eventId: string | null;
  tags: string[];
  sendNotification: boolean;
};

export type ValidatedMergeNotesInput = {
  sourceNoteIds: string[];
  title: string;
  content: string;
  eventId: string | null;
  tags: string[];
  deleteSources: boolean;
};

function codePointLength(value: string): number {
  return Array.from(value).length;
}

function recordInput(input: unknown): input is Record<string, unknown> {
  return typeof input === "object" && input !== null && !Array.isArray(input);
}

export function normalizeNoteTags(
  raw: unknown,
): { ok: true; value: string[] } | { ok: false; message: string } {
  if (raw === undefined || raw === null) return { ok: true, value: [] };

  let candidates: string[];
  if (typeof raw === "string") {
    candidates = raw.split(",");
  } else if (Array.isArray(raw)) {
    if (!raw.every((item) => typeof item === "string")) {
      return { ok: false, message: "I tag devono essere stringhe valide." };
    }
    candidates = raw;
  } else {
    return { ok: false, message: "Formato tag non valido." };
  }

  const normalized: string[] = [];
  const seen = new Set<string>();
  for (const item of candidates) {
    const tag = item.trim().toLowerCase();
    if (!tag) continue;
    if (codePointLength(tag) > NOTE_TAG_LENGTH_MAX) {
      return {
        ok: false,
        message: `Ogni tag puo avere al massimo ${NOTE_TAG_LENGTH_MAX} caratteri.`,
      };
    }
    if (!seen.has(tag)) {
      seen.add(tag);
      normalized.push(tag);
    }
  }

  if (normalized.length > NOTE_TAGS_MAX) {
    return {
      ok: false,
      message: `Puoi inserire al massimo ${NOTE_TAGS_MAX} tag.`,
    };
  }

  return { ok: true, value: normalized };
}

function readTitle(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  const len = codePointLength(trimmed);
  if (len < NOTE_TITLE_MIN || len > NOTE_TITLE_MAX) return null;
  return trimmed;
}

function readContent(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (codePointLength(trimmed) < NOTE_CONTENT_MIN) return null;
  if (codePointLength(value) > NOTE_CONTENT_MAX) return null;
  return value;
}

function readEventId(value: unknown): { ok: true; value: string | null } | { ok: false } {
  if (value === undefined || value === null) return { ok: true, value: null };
  if (typeof value !== "string") return { ok: false };
  const trimmed = value.trim();
  if (!trimmed) return { ok: true, value: null };
  if (!isUuid(trimmed)) return { ok: false };
  return { ok: true, value: trimmed };
}

export function validateNoteInput(
  input: unknown,
): NoteInputValidation<ValidatedNoteInput> {
  if (!recordInput(input)) {
    return {
      ok: false,
      message: "I dati dell'appunto non sono validi.",
      fieldErrors: {},
    };
  }

  const fieldErrors: Partial<Record<NoteField, string>> = {};

  const title = readTitle(input.title);
  if (!title) {
    fieldErrors.title = `Il titolo deve avere ${NOTE_TITLE_MIN}-${NOTE_TITLE_MAX} caratteri.`;
  }

  const content = readContent(input.content);
  if (!content) {
    fieldErrors.content = `Il contenuto e obbligatorio (massimo ${NOTE_CONTENT_MAX.toLocaleString("it-IT")} caratteri).`;
  }

  const eventIdRes = readEventId(input.eventId);
  if (!eventIdRes.ok) {
    fieldErrors.eventId = "L'evento selezionato non e valido.";
  }

  const tagsRes = normalizeNoteTags(input.tags);
  if (!tagsRes.ok) {
    fieldErrors.tags = tagsRes.message;
  }

  if (
    Object.keys(fieldErrors).length > 0
    || !title
    || !content
    || !eventIdRes.ok
    || !tagsRes.ok
  ) {
    return {
      ok: false,
      message: "Controlla i campi indicati.",
      fieldErrors,
    };
  }

  return {
    ok: true,
    data: {
      title,
      content,
      eventId: eventIdRes.value,
      tags: tagsRes.value,
      sendNotification: input.sendNotification === true,
    },
  };
}

export function validateMergeNotesInput(
  input: unknown,
): NoteInputValidation<ValidatedMergeNotesInput> {
  if (!recordInput(input)) {
    return {
      ok: false,
      message: "I dati del merge non sono validi.",
      fieldErrors: {},
    };
  }

  const fieldErrors: Partial<Record<NoteField, string>> = {};

  const rawIds = Array.isArray(input.sourceNoteIds) ? input.sourceNoteIds : [];
  const sourceIds: string[] = [];
  const seen = new Set<string>();
  let hasInvalidId = false;
  for (const id of rawIds) {
    if (typeof id !== "string" || !isUuid(id.trim())) {
      hasInvalidId = true;
      continue;
    }
    const clean = id.trim();
    if (!seen.has(clean)) {
      seen.add(clean);
      sourceIds.push(clean);
    }
  }

  if (hasInvalidId || sourceIds.length < 2) {
    fieldErrors.sourceNoteIds = "Seleziona almeno 2 appunti validi da unire.";
  }

  const title = readTitle(input.title);
  if (!title) {
    fieldErrors.title = `Il titolo deve avere ${NOTE_TITLE_MIN}-${NOTE_TITLE_MAX} caratteri.`;
  }

  const content = readContent(input.content);
  if (!content) {
    fieldErrors.content = `Il contenuto e obbligatorio (massimo ${NOTE_CONTENT_MAX.toLocaleString("it-IT")} caratteri).`;
  }

  const eventIdRes = readEventId(input.eventId);
  if (!eventIdRes.ok) {
    fieldErrors.eventId = "L'evento selezionato non e valido.";
  }

  const tagsRes = normalizeNoteTags(input.tags);
  if (!tagsRes.ok) {
    fieldErrors.tags = tagsRes.message;
  }

  if (
    Object.keys(fieldErrors).length > 0
    || !title
    || !content
    || !eventIdRes.ok
    || !tagsRes.ok
  ) {
    return {
      ok: false,
      message: "Controlla i campi indicati.",
      fieldErrors,
    };
  }

  return {
    ok: true,
    data: {
      sourceNoteIds: sourceIds,
      title,
      content,
      eventId: eventIdRes.value,
      tags: tagsRes.value,
      deleteSources: input.deleteSources === true,
    },
  };
}
