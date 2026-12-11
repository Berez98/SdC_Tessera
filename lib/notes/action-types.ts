import type { NoteDetail, NoteFilterOptions, NoteListItem, NotesPage } from "./types.ts";

export type NoteField =
  | "title"
  | "content"
  | "eventId"
  | "tags"
  | "sourceNoteIds";

export type NoteFailureCode =
  | "validation"
  | "unauthenticated"
  | "profile_missing"
  | "forbidden"
  | "auth"
  | "database"
  | "not_found";

export type NoteActionFailure = {
  ok: false;
  code: NoteFailureCode;
  message: string;
  fieldErrors?: Partial<Record<NoteField, string>>;
};

export type NoteInputValidation<T> =
  | { ok: true; data: T }
  | { ok: false; message: string; fieldErrors: Partial<Record<NoteField, string>> };

export type NoteMutationResult =
  | NoteActionFailure
  | { ok: true; noteId: string };

export type NoteDeletionResult =
  | NoteActionFailure
  | { ok: true; noteId: string };

export type NoteMergeResult =
  | NoteActionFailure
  | { ok: true; noteId: string };

export type NotesPageResult =
  | NoteActionFailure
  | { ok: true; data: NotesPage };

export type NoteDetailResult =
  | NoteActionFailure
  | { ok: true; data: NoteDetail };

export type NotesListResult =
  | NoteActionFailure
  | { ok: true; data: NoteListItem[] };

export type NoteFilterOptionsResult =
  | NoteActionFailure
  | { ok: true; data: NoteFilterOptions };
