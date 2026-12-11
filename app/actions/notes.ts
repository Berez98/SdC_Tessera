"use server";

import { revalidatePath } from "next/cache.js";
import { getCurrentProfile, requireAdmin } from "../../lib/auth/session.ts";
import { isUuid } from "../../lib/feed/types.ts";
import type {
  NoteActionFailure,
  NoteDeletionResult,
  NoteMergeResult,
  NoteMutationResult,
} from "../../lib/notes/action-types.ts";
import { noteFailureFrom } from "../../lib/notes/queries.ts";
import {
  validateMergeNotesInput,
  validateNoteInput,
} from "../../lib/notes/validation.ts";
import { notifyGroupOfNewNote } from "../../lib/push/send-notifications.ts";
import { createClient } from "../../lib/supabase/server.ts";

function mapNoteDbError(error: {
  code: string | null;
  message: string | null;
}): NoteActionFailure {
  if (error.code === "23514" || error.code === "23503") {
    return {
      ok: false,
      code: "validation",
      message: "I dati dell'appunto non rispettano i vincoli consentiti.",
    };
  }
  if (error.code === "42501") {
    return {
      ok: false,
      code: "forbidden",
      message: "Non hai i permessi per questa operazione sugli appunti.",
    };
  }
  if (error.code === "P0001") {
    return {
      ok: false,
      code: "validation",
      message: "Seleziona almeno due appunti esistenti da unire.",
    };
  }
  return {
    ok: false,
    code: "database",
    message: "Operazione sull'appunto non riuscita. Riprova.",
  };
}

function revalidateNotePaths(noteId?: string, ...eventIds: Array<string | null | undefined>) {
  revalidatePath("/notes");
  revalidatePath("/admin/notes");
  revalidatePath("/calendar");
  if (noteId) revalidatePath(`/notes/${noteId}`);
  const seenEvents = new Set<string>();
  for (const eventId of eventIds) {
    if (eventId && !seenEvents.has(eventId)) {
      seenEvents.add(eventId);
      revalidatePath(`/calendar/${eventId}`);
    }
  }
}

export async function createNote(input: unknown): Promise<NoteMutationResult> {
  const authorization = await getCurrentProfile();
  if (!authorization.ok) return noteFailureFrom(authorization);

  const validation = validateNoteInput(input);
  if (!validation.ok) {
    return {
      ok: false,
      code: "validation",
      message: validation.message,
      fieldErrors: validation.fieldErrors,
    };
  }

  const client = await createClient("read-write");
  const { data, error } = await client
    .from("notes")
    .insert({
      author_id: authorization.user.id,
      title: validation.data.title,
      content: validation.data.content,
      event_id: validation.data.eventId,
      tags: validation.data.tags,
    })
    .select("id")
    .single();

  if (error || !data) {
    console.error("Note insert failed", { code: error?.code ?? "missing" });
    return mapNoteDbError(error ?? { code: null, message: null });
  }

  if (validation.data.sendNotification) {
    notifyGroupOfNewNote({
      excludeUserId: authorization.user.id,
      authorName: authorization.profile.display_name,
      title: validation.data.title,
      noteId: data.id,
    });
  }

  revalidateNotePaths(data.id, validation.data.eventId);
  return { ok: true, noteId: data.id };
}

export async function updateNote(
  noteId: unknown,
  input: unknown,
): Promise<NoteMutationResult> {
  const authorization = await getCurrentProfile();
  if (!authorization.ok) return noteFailureFrom(authorization);

  if (!isUuid(noteId)) {
    return { ok: false, code: "validation", message: "L'appunto richiesto non e valido." };
  }

  const validation = validateNoteInput(input);
  if (!validation.ok) {
    return {
      ok: false,
      code: "validation",
      message: validation.message,
      fieldErrors: validation.fieldErrors,
    };
  }

  const client = await createClient("read-write");
  const { data: existing, error: lookupError } = await client
    .from("notes")
    .select("id, author_id, event_id")
    .eq("id", noteId)
    .maybeSingle();

  if (lookupError) {
    console.error("Note lookup failed", { code: lookupError.code });
    return {
      ok: false,
      code: "database",
      message: "Impossibile caricare l'appunto. Riprova.",
    };
  }
  if (!existing) {
    return { ok: false, code: "not_found", message: "L'appunto non esiste piu." };
  }

  const canManage =
    existing.author_id === authorization.user.id
    || authorization.profile.role === "admin";
  if (!canManage) {
    return {
      ok: false,
      code: "forbidden",
      message: "Puoi modificare solo i tuoi appunti.",
    };
  }

  const { data: updated, error: updateError } = await client
    .from("notes")
    .update({
      title: validation.data.title,
      content: validation.data.content,
      event_id: validation.data.eventId,
      tags: validation.data.tags,
    })
    .eq("id", noteId)
    .select("id")
    .maybeSingle();

  if (updateError) {
    console.error("Note update failed", { code: updateError.code });
    return mapNoteDbError(updateError);
  }
  if (!updated) {
    return { ok: false, code: "not_found", message: "L'appunto non esiste piu." };
  }

  revalidateNotePaths(noteId, existing.event_id, validation.data.eventId);
  return { ok: true, noteId };
}

export async function deleteNote(
  noteId: unknown,
): Promise<NoteDeletionResult> {
  const authorization = await getCurrentProfile();
  if (!authorization.ok) return noteFailureFrom(authorization);

  if (!isUuid(noteId)) {
    return { ok: false, code: "validation", message: "L'appunto richiesto non e valido." };
  }

  const client = await createClient("read-write");
  const { data: existing, error: lookupError } = await client
    .from("notes")
    .select("id, author_id, event_id")
    .eq("id", noteId)
    .maybeSingle();

  if (lookupError) {
    console.error("Note deletion lookup failed", { code: lookupError.code });
    return {
      ok: false,
      code: "database",
      message: "Impossibile caricare l'appunto. Riprova.",
    };
  }
  if (!existing) {
    return { ok: false, code: "not_found", message: "L'appunto non esiste piu." };
  }

  const canManage =
    existing.author_id === authorization.user.id
    || authorization.profile.role === "admin";
  if (!canManage) {
    return {
      ok: false,
      code: "forbidden",
      message: "Puoi eliminare solo i tuoi appunti.",
    };
  }

  const { data, error } = await client
    .from("notes")
    .delete()
    .eq("id", noteId)
    .select("id")
    .maybeSingle();

  if (error) {
    console.error("Note deletion failed", { code: error.code });
    return mapNoteDbError(error);
  }
  if (!data) {
    return { ok: false, code: "not_found", message: "L'appunto non esiste piu." };
  }

  revalidateNotePaths(noteId, existing.event_id);
  return { ok: true, noteId };
}

export async function mergeNotesAsAdmin(
  input: unknown,
): Promise<NoteMergeResult> {
  const authorization = await requireAdmin();
  if (!authorization.ok) return noteFailureFrom(authorization);

  const validation = validateMergeNotesInput(input);
  if (!validation.ok) {
    return {
      ok: false,
      code: "validation",
      message: validation.message,
      fieldErrors: validation.fieldErrors,
    };
  }

  const client = await createClient("read-write");
  const { data, error } = await client.rpc("merge_notes_as_admin", {
    p_source_note_ids: validation.data.sourceNoteIds,
    p_title: validation.data.title,
    p_content: validation.data.content,
    p_event_id: validation.data.eventId ?? undefined,
    p_tags: validation.data.tags,
    p_delete_sources: validation.data.deleteSources,
  });

  if (error || !data) {
    console.error("Admin merge notes RPC failed", { code: error?.code ?? "missing" });
    return mapNoteDbError(error ?? { code: null, message: null });
  }

  revalidateNotePaths(data, validation.data.eventId);
  return { ok: true, noteId: data };
}
