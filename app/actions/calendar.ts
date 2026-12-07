"use server";

import { revalidatePath } from "next/cache.js";
import { requireAdmin } from "../../lib/auth/session.ts";
import { isUuid } from "../../lib/feed/types.ts";
import type {
  CalendarActionFailure,
  CalendarEventDeletionResult,
  CalendarEventMutationResult,
} from "../../lib/calendar/action-types.ts";
import {
  calendarFailureFrom,
  getCalendarEventById,
} from "../../lib/calendar/queries.ts";
import { validateCalendarEventInput } from "../../lib/calendar/validation.ts";
import { createClient } from "../../lib/supabase/server.ts";

function mapCalendarDbError(error: {
  code: string | null;
  message: string | null;
}): CalendarActionFailure {
  if (error.code === "23514") {
    return {
      ok: false,
      code: "validation",
      message: "I dati dell'evento non rispettano i limiti consentiti.",
    };
  }
  if (error.code === "42501") {
    return {
      ok: false,
      code: "forbidden",
      message: "Solo gli amministratori possono gestire gli eventi del calendario.",
    };
  }
  return {
    ok: false,
    code: "database",
    message: "Operazione sul calendario non riuscita. Riprova.",
  };
}

export async function createCalendarEvent(
  input: unknown,
): Promise<CalendarEventMutationResult> {
  const authorization = await requireAdmin();
  if (!authorization.ok) return calendarFailureFrom(authorization);

  const validation = validateCalendarEventInput(input);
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
    .from("calendar_events")
    .insert({
      title: validation.data.title,
      description: validation.data.description,
      event_date: validation.data.eventDate,
      event_time: validation.data.eventTime,
      color: validation.data.color,
      created_by: authorization.user.id,
    })
    .select("id")
    .single();

  if (error || !data) {
    console.error("Calendar event insert failed", { code: error?.code ?? "missing" });
    return mapCalendarDbError(error ?? { code: null, message: null });
  }

  revalidatePath("/calendar");
  const loaded = await getCalendarEventById(client, data.id);
  if (!loaded.ok) return loaded;
  return { ok: true, event: loaded.data };
}

export async function updateCalendarEvent(
  eventId: unknown,
  input: unknown,
): Promise<CalendarEventMutationResult> {
  const authorization = await requireAdmin();
  if (!authorization.ok) return calendarFailureFrom(authorization);

  if (!isUuid(eventId)) {
    return { ok: false, code: "validation", message: "L'evento richiesto non e valido." };
  }

  const validation = validateCalendarEventInput(input);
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
    .from("calendar_events")
    .select("id, updated_at")
    .eq("id", eventId)
    .maybeSingle();

  if (lookupError) {
    console.error("Calendar event lookup failed", { code: lookupError.code });
    return {
      ok: false,
      code: "database",
      message: "Impossibile caricare l'evento. Riprova.",
    };
  }
  if (!existing) {
    return { ok: false, code: "not_found", message: "L'evento non esiste piu." };
  }

  const { data: updated, error: updateError } = await client
    .from("calendar_events")
    .update({
      title: validation.data.title,
      description: validation.data.description,
      event_date: validation.data.eventDate,
      event_time: validation.data.eventTime,
      color: validation.data.color,
    })
    .eq("id", eventId)
    .eq("updated_at", existing.updated_at)
    .select("id")
    .maybeSingle();

  if (updateError) {
    console.error("Calendar event update failed", { code: updateError.code });
    return mapCalendarDbError(updateError);
  }
  if (!updated) {
    return {
      ok: false,
      code: "conflict",
      message: "L'evento e cambiato. Ricarica la pagina prima di riprovare.",
    };
  }

  revalidatePath("/calendar");
  const loaded = await getCalendarEventById(client, eventId);
  if (!loaded.ok) return loaded;
  return { ok: true, event: loaded.data };
}

export async function deleteCalendarEvent(
  eventId: unknown,
): Promise<CalendarEventDeletionResult> {
  const authorization = await requireAdmin();
  if (!authorization.ok) return calendarFailureFrom(authorization);

  if (!isUuid(eventId)) {
    return { ok: false, code: "validation", message: "L'evento richiesto non e valido." };
  }

  const client = await createClient("read-write");
  const { data, error } = await client
    .from("calendar_events")
    .delete()
    .eq("id", eventId)
    .select("id")
    .maybeSingle();

  if (error) {
    console.error("Calendar event deletion failed", { code: error.code });
    return mapCalendarDbError(error);
  }
  if (!data) {
    return { ok: false, code: "not_found", message: "L'evento non esiste piu." };
  }

  revalidatePath("/calendar");
  return { ok: true, eventId };
}
