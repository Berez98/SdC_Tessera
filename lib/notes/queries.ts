import "server-only";

import { extractPlainTextExcerpt } from "../../components/notes/markdown-utils.ts";
import { getCurrentProfile, requireAdmin } from "../auth/session.ts";
import type { ActionFailure } from "../auth/types.ts";
import { getEventColor } from "../calendar/colors.ts";
import { formatEventTimeShort } from "../calendar/validation.ts";
import { isUuid } from "../feed/types.ts";
import { createClient } from "../supabase/server.ts";
import { signPaths } from "../supabase/signed-urls.ts";
import type { Tables } from "../supabase/database.types";
import type {
  NoteActionFailure,
  NoteDetailResult,
  NoteFilterOptionsResult,
  NotesListResult,
  NotesPageResult,
} from "./action-types.ts";
import {
  NOTE_SELECT,
  parseNoteCursor,
  type NoteAuthor,
  type NoteCursor,
  type NoteDetail,
  type NoteEventSummary,
  type NoteListItem,
  type NoteQueryRow,
} from "./types.ts";

const NOTES_PAGE_SIZE = 20;
const SIGNED_URL_SECONDS = 60 * 60;

export { NOTE_SELECT, type NoteQueryRow };

type NoteEventRaw = NonNullable<NoteQueryRow["event"]>;

export type GetNotesParams = {
  query?: unknown;
  eventId?: unknown;
  authorId?: unknown;
  tag?: unknown;
  cursor?: unknown;
};

export type GetAdminNotesParams = {
  query?: unknown;
  eventId?: unknown;
  authorId?: unknown;
};

export function noteFailureFrom(result: ActionFailure): NoteActionFailure {
  const code = result.code === "profile_missing"
    ? "profile_missing"
    : result.code === "unauthenticated"
      ? "unauthenticated"
      : result.code === "forbidden"
        ? "forbidden"
        : result.code === "database"
          ? "database"
          : result.code === "validation"
            ? "validation"
            : "auth";
  return { ok: false, code, message: result.message };
}

function mapEventSummary(event: NoteEventRaw | null): NoteEventSummary | null {
  if (!event) return null;
  return {
    id: event.id,
    title: event.title,
    event_date: event.event_date,
    event_time: formatEventTimeShort(event.event_time),
    color: getEventColor(event.color),
    location: event.location,
  };
}

function hydrateNoteRows(
  rows: NoteQueryRow[],
  signedUrls: Map<string, string>,
): NoteDetail[] {
  const result: NoteDetail[] = [];
  for (const row of rows) {
    if (!row.author) continue;
    const { author, event, ...rest } = row;
    result.push({
      ...rest,
      author: {
        ...author,
        avatarUrl: author.avatar_path
          ? signedUrls.get(author.avatar_path) ?? null
          : null,
      },
      event: mapEventSummary(event),
    });
  }
  return result;
}

export async function getNotes(
  params: GetNotesParams = {},
): Promise<NotesPageResult> {
  const cursor = parseNoteCursor(params.cursor);
  if (cursor === false) {
    return {
      ok: false,
      code: "validation",
      message: "Il cursore degli appunti non e valido.",
    };
  }

  const eventId = typeof params.eventId === "string" && params.eventId.trim()
    ? params.eventId.trim()
    : null;
  if (eventId !== null && !isUuid(eventId)) {
    return {
      ok: false,
      code: "validation",
      message: "L'evento richiesto non e valido.",
    };
  }

  const authorId = typeof params.authorId === "string" && params.authorId.trim()
    ? params.authorId.trim()
    : null;
  if (authorId !== null && !isUuid(authorId)) {
    return {
      ok: false,
      code: "validation",
      message: "L'autore richiesto non e valido.",
    };
  }

  const queryText = typeof params.query === "string" ? params.query.trim() : "";
  const tagText = typeof params.tag === "string" ? params.tag.trim().toLowerCase() : "";

  const authorization = await getCurrentProfile();
  if (!authorization.ok) return noteFailureFrom(authorization);

  const client = await createClient();
  let dbQuery = client
    .from("notes")
    .select(NOTE_SELECT)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(NOTES_PAGE_SIZE + 1);

  if (queryText) {
    dbQuery = dbQuery.textSearch("search_vector", queryText, {
      type: "websearch",
      config: "italian",
    });
  }
  if (eventId) {
    dbQuery = dbQuery.eq("event_id", eventId);
  }
  if (authorId) {
    dbQuery = dbQuery.eq("author_id", authorId);
  }
  if (tagText) {
    dbQuery = dbQuery.contains("tags", [tagText]);
  }
  if (cursor) {
    dbQuery = dbQuery.or(
      `created_at.lt.${cursor.createdAt},and(created_at.eq.${cursor.createdAt},id.lt.${cursor.id})`,
    );
  }

  const { data, error } = await dbQuery.returns<NoteQueryRow[]>();
  if (error || !data) {
    console.error("Notes query failed", { code: error?.code ?? "missing_data" });
    return {
      ok: false,
      code: "database",
      message: "Impossibile caricare gli appunti. Riprova.",
    };
  }

  const hasMore = data.length > NOTES_PAGE_SIZE;
  const pageRows = data.slice(0, NOTES_PAGE_SIZE);
  const avatarPaths = [
    ...new Set(
      pageRows.flatMap((row) =>
        row.author?.avatar_path ? [row.author.avatar_path] : [],
      ),
    ),
  ];
  const signed = await signPaths(client, "avatars", avatarPaths, SIGNED_URL_SECONDS);

  const items: NoteListItem[] = hydrateNoteRows(pageRows, signed.urls).map((note) => ({
    ...note,
    excerpt: extractPlainTextExcerpt(note.content),
  }));

  const lastRow = pageRows.at(-1);
  const nextCursor: NoteCursor | null = hasMore && lastRow
    ? { createdAt: lastRow.created_at, id: lastRow.id }
    : null;

  return {
    ok: true,
    data: { items, nextCursor },
  };
}

export async function getNoteById(noteId: unknown): Promise<NoteDetailResult> {
  if (!isUuid(noteId)) {
    return { ok: false, code: "validation", message: "Appunto non valido." };
  }

  const authorization = await getCurrentProfile();
  if (!authorization.ok) return noteFailureFrom(authorization);

  const client = await createClient();
  const { data, error } = await client
    .from("notes")
    .select(NOTE_SELECT)
    .eq("id", noteId)
    .maybeSingle<NoteQueryRow>();

  if (error) {
    console.error("Note detail query failed", { code: error.code });
    return {
      ok: false,
      code: "database",
      message: "Impossibile caricare l'appunto. Riprova.",
    };
  }

  if (!data || !data.author) {
    return { ok: false, code: "not_found", message: "L'appunto non esiste piu." };
  }

  const signed = await signPaths(
    client,
    "avatars",
    data.author.avatar_path ? [data.author.avatar_path] : [],
    SIGNED_URL_SECONDS,
  );
  const [hydrated] = hydrateNoteRows([data], signed.urls);
  return { ok: true, data: hydrated };
}

export async function getNotesByIds(
  noteIds: unknown,
): Promise<NotesListResult> {
  const authorization = await requireAdmin();
  if (!authorization.ok) return noteFailureFrom(authorization);

  if (!Array.isArray(noteIds)) {
    return {
      ok: false,
      code: "validation",
      message: "Seleziona almeno due appunti validi.",
    };
  }

  const cleanIds: string[] = [];
  const seen = new Set<string>();
  for (const id of noteIds) {
    if (typeof id !== "string" || !isUuid(id.trim())) {
      return {
        ok: false,
        code: "validation",
        message: "Uno o piu ID appunto non sono validi.",
      };
    }
    const clean = id.trim();
    if (!seen.has(clean)) {
      seen.add(clean);
      cleanIds.push(clean);
    }
  }

  if (cleanIds.length < 2) {
    return {
      ok: false,
      code: "validation",
      message: "Seleziona almeno due appunti da unire.",
    };
  }

  const client = await createClient();
  const { data, error } = await client
    .from("notes")
    .select(NOTE_SELECT)
    .in("id", cleanIds)
    .returns<NoteQueryRow[]>();

  if (error || !data) {
    console.error("Admin notes by ids query failed", {
      code: error?.code ?? "missing_data",
    });
    return {
      ok: false,
      code: "database",
      message: "Impossibile caricare gli appunti selezionati.",
    };
  }

  const byId = new Map(data.map((row) => [row.id, row]));
  const orderedRows: NoteQueryRow[] = [];
  for (const id of cleanIds) {
    const found = byId.get(id);
    if (found) orderedRows.push(found);
  }

  if (orderedRows.length < 2) {
    return {
      ok: false,
      code: "not_found",
      message: "Almeno due appunti selezionati non sono piu disponibili.",
    };
  }

  const avatarPaths = [
    ...new Set(
      orderedRows.flatMap((row) =>
        row.author?.avatar_path ? [row.author.avatar_path] : [],
      ),
    ),
  ];
  const signed = await signPaths(client, "avatars", avatarPaths, SIGNED_URL_SECONDS);
  const hydrated: NoteListItem[] = hydrateNoteRows(orderedRows, signed.urls).map((note) => ({
    ...note,
    excerpt: extractPlainTextExcerpt(note.content),
  }));

  return { ok: true, data: hydrated };
}

export async function getAdminNotes(
  params: GetAdminNotesParams = {},
): Promise<NotesListResult> {
  const authorization = await requireAdmin();
  if (!authorization.ok) return noteFailureFrom(authorization);

  const eventId = typeof params.eventId === "string" && params.eventId.trim()
    ? params.eventId.trim()
    : null;
  if (eventId !== null && !isUuid(eventId)) {
    return {
      ok: false,
      code: "validation",
      message: "L'evento richiesto non e valido.",
    };
  }

  const authorId = typeof params.authorId === "string" && params.authorId.trim()
    ? params.authorId.trim()
    : null;
  if (authorId !== null && !isUuid(authorId)) {
    return {
      ok: false,
      code: "validation",
      message: "L'autore richiesto non e valido.",
    };
  }

  const queryText = typeof params.query === "string" ? params.query.trim() : "";

  const client = await createClient();
  let dbQuery = client
    .from("notes")
    .select(NOTE_SELECT)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(200);

  if (queryText) {
    dbQuery = dbQuery.textSearch("search_vector", queryText, {
      type: "websearch",
      config: "italian",
    });
  }
  if (eventId) {
    dbQuery = dbQuery.eq("event_id", eventId);
  }
  if (authorId) {
    dbQuery = dbQuery.eq("author_id", authorId);
  }

  const { data, error } = await dbQuery.returns<NoteQueryRow[]>();
  if (error || !data) {
    console.error("Admin notes query failed", {
      code: error?.code ?? "missing_data",
    });
    return {
      ok: false,
      code: "database",
      message: "Impossibile caricare gli appunti.",
    };
  }

  const avatarPaths = [
    ...new Set(
      data.flatMap((row) =>
        row.author?.avatar_path ? [row.author.avatar_path] : [],
      ),
    ),
  ];
  const signed = await signPaths(client, "avatars", avatarPaths, SIGNED_URL_SECONDS);

  return {
    ok: true,
    data: hydrateNoteRows(data, signed.urls).map((note) => ({
      ...note,
      excerpt: extractPlainTextExcerpt(note.content),
    })),
  };
}

export async function getNoteFilterOptions(): Promise<NoteFilterOptionsResult> {
  const authorization = await getCurrentProfile();
  if (!authorization.ok) return noteFailureFrom(authorization);

  const client = await createClient();
  const [eventsRes, authorsRes, tagsRes] = await Promise.all([
    client
      .from("calendar_events")
      .select("id, title, event_date, event_time, color, location")
      .order("event_date", { ascending: false })
      .order("event_time", { ascending: false, nullsFirst: false })
      .limit(100),
    client
      .from("profiles")
      .select("id, username, display_name")
      .order("display_name", { ascending: true }),
    client
      .from("notes")
      .select("tags")
      .limit(300),
  ]);

  if (eventsRes.error || authorsRes.error || tagsRes.error) {
    console.error("Note filter options query failed", {
      events: eventsRes.error?.code ?? null,
      authors: authorsRes.error?.code ?? null,
      tags: tagsRes.error?.code ?? null,
    });
    return {
      ok: false,
      code: "database",
      message: "Impossibile caricare i filtri degli appunti.",
    };
  }

  const tagSet = new Set<string>();
  for (const row of tagsRes.data ?? []) {
    for (const tag of row.tags ?? []) {
      const clean = tag.trim().toLowerCase();
      if (clean) tagSet.add(clean);
    }
  }

  return {
    ok: true,
    data: {
      events: (eventsRes.data ?? []).map((ev) => ({
        id: ev.id,
        title: ev.title,
        event_date: ev.event_date,
        event_time: formatEventTimeShort(ev.event_time),
        color: getEventColor(ev.color),
        location: ev.location,
      })),
      authors: authorsRes.data ?? [],
      tags: [...tagSet].sort((a, b) => a.localeCompare(b, "it")),
    },
  };
}
