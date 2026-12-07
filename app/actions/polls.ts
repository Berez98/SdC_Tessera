"use server";

import { revalidatePath } from "next/cache.js";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getCurrentProfile, requireAdmin } from "../../lib/auth/session.ts";
import type { ProfileResult } from "../../lib/auth/session.ts";
import { finalizeDueEventPolls } from "../../lib/calendar/finalize.ts";
import { isUuid } from "../../lib/feed/types.ts";
import { getFeedPoll as loadFeedPoll, pollFailureFrom } from "../../lib/polls/queries.ts";
import type {
  CreatePollResult,
  FeedPollResult,
  PollActionFailure,
  PollDeletionResult,
  PollMutationResult,
} from "../../lib/polls/action-types.ts";
import type { PollResolutionStatus, PollType } from "../../lib/polls/types.ts";
import {
  validateCreateEventPoll,
  validateCreatePoll,
  validateUpdatePoll,
  validateVotePoll,
} from "../../lib/polls/validation.ts";
import { createAdminClient } from "../../lib/supabase/admin.ts";
import { createClient } from "../../lib/supabase/server.ts";
import { notifyGroupOfNewPoll } from "../../lib/push/send-notifications.ts";
import type { Database, TablesUpdate } from "../../lib/supabase/database.types";

const POLL_CLOSED_MESSAGE = "Il sondaggio e chiuso o scaduto.";

type Viewer = Extract<ProfileResult, { ok: true }>;

type PollRecord = {
  id: string;
  author_id: string;
  closes_at: string | null;
  closed_at: string | null;
  updated_at: string;
  poll_type?: string;
  resolution_status?: string;
  event_color?: string | null;
};

type ManagedPoll = { ok: true; record: PollRecord } | PollActionFailure;

function mapRpcError(error: {
  code: string | null;
  message: string | null;
}): PollActionFailure {
  if (error.code === "P0001" && error.message === "poll_closed") {
    return { ok: false, code: "poll_closed", message: POLL_CLOSED_MESSAGE };
  }
  if (error.code === "P0001" && error.message === "poll_duplicate_event_option") {
    return {
      ok: false,
      code: "validation",
      message: "Le opzioni di data e orario devono essere diverse tra loro.",
    };
  }
  if (error.code === "P0001" && error.message === "poll_invalid_event_date") {
    return {
      ok: false,
      code: "validation",
      message: "Le date candidate non possono essere nel passato.",
    };
  }
  if (error.code === "P0001" && error.message === "poll_not_tie_pending") {
    return {
      ok: false,
      code: "conflict",
      message: "Questo sondaggio non e in attesa di spareggio.",
    };
  }
  if (error.code === "P0001" && error.message === "poll_option_not_tied") {
    return {
      ok: false,
      code: "validation",
      message: "Puoi scegliere solo una delle date a pari merito in testa.",
    };
  }
  if (error.code === "P0001") {
    return { ok: false, code: "validation", message: "I dati inviati non sono validi." };
  }
  if (error.code === "23514") {
    return {
      ok: false,
      code: "validation",
      message: "I dati del sondaggio non rispettano i limiti consentiti.",
    };
  }
  if (error.code === "42501") {
    return {
      ok: false,
      code: "forbidden",
      message: "Non puoi eseguire questa operazione su questo sondaggio.",
    };
  }
  return { ok: false, code: "database", message: "Operazione non riuscita. Riprova." };
}

async function loadManagedPoll(
  client: SupabaseClient<Database>,
  pollId: string,
  viewer: Viewer,
  action: "modificare" | "chiudere o riaprire" | "eliminare",
): Promise<ManagedPoll> {
  const { data: existing, error } = await client
    .from("polls")
    .select("id, author_id, closes_at, closed_at, updated_at, poll_type, resolution_status, event_color")
    .eq("id", pollId)
    .maybeSingle();
  if (error) {
    console.error("Poll lookup failed", { code: error.code });
    return { ok: false, code: "database", message: "Impossibile caricare il sondaggio. Riprova." };
  }
  if (!existing) return { ok: false, code: "not_found", message: "Il sondaggio non esiste piu." };
  if (existing.author_id !== viewer.user.id && viewer.profile.role !== "admin") {
    return {
      ok: false,
      code: "forbidden",
      message: `Non puoi ${action} questo sondaggio.`,
    };
  }
  return { ok: true, record: existing as PollRecord };
}

async function reloadFeedPoll(pollId: string): Promise<PollMutationResult> {
  const poll = await loadFeedPoll(pollId);
  if (!poll.ok) return poll;
  return { ok: true, poll: poll.data };
}

export async function createPoll(input: unknown): Promise<CreatePollResult> {
  const authorization = await getCurrentProfile();
  if (!authorization.ok) return pollFailureFrom(authorization);
  const validation = validateCreatePoll(input);
  if (!validation.ok) {
    return { ok: false, code: "validation", message: validation.message, fieldErrors: validation.fieldErrors };
  }

  const client = await createClient("read-write");
  const { data, error } = await client.rpc("create_poll_with_options", {
    p_question: validation.data.question,
    p_description: (validation.data.description ?? null) as string,
    p_allow_multiple: validation.data.allowMultiple,
    p_closes_at: (validation.data.closesAt ?? null) as string,
    p_options: validation.data.options,
  });
  if (error) {
    console.error("Poll creation failed", { code: error.code });
    return mapRpcError(error);
  }
  if (!data) {
    return { ok: false, code: "database", message: "Creazione non riuscita. Riprova." };
  }

  revalidatePath("/");
  revalidatePath("/polls");
  notifyGroupOfNewPoll({
    excludeUserId: authorization.user.id,
    authorName: authorization.profile.display_name,
    question: validation.data.question,
  });
  return { ok: true, pollId: data };
}

export async function createEventPoll(input: unknown): Promise<CreatePollResult> {
  const authorization = await getCurrentProfile();
  if (!authorization.ok) return pollFailureFrom(authorization);

  const validation = validateCreateEventPoll(input);
  if (!validation.ok) {
    return {
      ok: false,
      code: "validation",
      message: validation.message,
      fieldErrors: validation.fieldErrors,
    };
  }

  const client = await createClient("read-write");
  const { data, error } = await client.rpc("create_event_poll_with_options", {
    p_question: validation.data.question,
    p_description: (validation.data.description ?? null) as string,
    p_event_color: validation.data.eventColor,
    p_allow_multiple: validation.data.allowMultiple,
    p_closes_at: validation.data.closesAt,
    p_dates: validation.data.options.map((opt) => opt.eventDate),
    p_times: validation.data.options.map((opt) => opt.eventTime) as unknown as string[],
  });

  if (error) {
    console.error("Event poll creation failed", { code: error.code });
    return mapRpcError(error);
  }
  if (!data) {
    return { ok: false, code: "database", message: "Creazione non riuscita. Riprova." };
  }

  revalidatePath("/");
  revalidatePath("/polls");
  revalidatePath("/calendar");
  notifyGroupOfNewPoll({
    excludeUserId: authorization.user.id,
    authorName: authorization.profile.display_name,
    question: validation.data.question,
  });
  return { ok: true, pollId: data };
}

export async function votePoll(
  pollId: unknown,
  optionIds: unknown,
): Promise<PollMutationResult> {
  const authorization = await getCurrentProfile();
  if (!authorization.ok) return pollFailureFrom(authorization);
  const validation = validateVotePoll(pollId, optionIds);
  if (!validation.ok) {
    return { ok: false, code: "validation", message: validation.message, fieldErrors: validation.fieldErrors };
  }

  const client = await createClient("read-write");
  const { error } = await client.rpc("set_poll_votes", {
    p_poll_id: validation.data.pollId,
    p_option_ids: validation.data.optionIds,
  });
  if (error) {
    console.error("Vote failed", { code: error.code });
    const mapped = mapRpcError(error);
    if (mapped.code === "poll_closed") {
      await finalizeDueEventPolls({ pollId: validation.data.pollId });
      revalidatePath("/polls");
      revalidatePath("/calendar");
    }
    return mapped;
  }
  revalidatePath("/polls");
  return reloadFeedPoll(validation.data.pollId);
}

export async function getFeedPoll(pollId: unknown): Promise<FeedPollResult> {
  return loadFeedPoll(pollId);
}

export async function updatePoll(
  pollId: unknown,
  input: unknown,
): Promise<PollMutationResult> {
  const authorization = await getCurrentProfile();
  if (!authorization.ok) return pollFailureFrom(authorization);
  if (!isUuid(pollId)) {
    return { ok: false, code: "validation", message: "Il sondaggio richiesto non e valido." };
  }

  const client = await createClient("read-write");
  const managed = await loadManagedPoll(
    client,
    pollId,
    authorization,
    "modificare",
  );
  if (!managed.ok) return managed;

  const pollType: PollType = managed.record.poll_type === "event" ? "event" : "standard";
  const resolutionStatus: PollResolutionStatus = (managed.record.resolution_status ?? (pollType === "event" ? "pending" : "none")) as PollResolutionStatus;

  const validation = validateUpdatePoll(input, managed.record.closes_at, {
    pollType,
    resolutionStatus,
  });
  if (!validation.ok) {
    return { ok: false, code: "validation", message: validation.message, fieldErrors: validation.fieldErrors };
  }

  const closesAt = validation.data.closesAt === undefined
    ? managed.record.closes_at
    : validation.data.closesAt;

  const patch: TablesUpdate<"polls"> = {
    question: validation.data.question,
    description: validation.data.description,
    closes_at: closesAt,
  };

  if (pollType === "event") {
    if (validation.data.eventColor !== undefined) {
      patch.event_color = validation.data.eventColor;
    }
    const extendingUnresolved =
      (resolutionStatus === "tie_pending" || resolutionStatus === "no_votes")
      && typeof validation.data.closesAt === "string"
      && validation.data.closesAt !== managed.record.closes_at
      && Date.parse(validation.data.closesAt) > Date.now();
    if (extendingUnresolved) {
      patch.closed_at = null;
      patch.resolution_status = "pending";
      patch.tie_notified_at = null;
    }
  }

  const { data, error } = await client
    .from("polls")
    .update(patch)
    .eq("id", pollId)
    .eq("updated_at", managed.record.updated_at)
    .select("id")
    .maybeSingle();
  if (error) {
    console.error("Poll update failed", { code: error.code });
    return mapRpcError(error);
  }
  if (!data) {
    return {
      ok: false,
      code: "conflict",
      message: "Il sondaggio e cambiato. Ricaricalo prima di riprovare.",
    };
  }

  revalidatePath("/");
  revalidatePath("/polls");
  revalidatePath("/admin/polls");
  if (pollType === "event") {
    revalidatePath("/calendar");
  }
  return reloadFeedPoll(pollId);
}

export async function togglePollClosed(
  pollId: unknown,
  shouldClose: unknown,
): Promise<PollMutationResult> {
  const authorization = await getCurrentProfile();
  if (!authorization.ok) return pollFailureFrom(authorization);
  if (!isUuid(pollId) || typeof shouldClose !== "boolean") {
    return { ok: false, code: "validation", message: "La richiesta non e valida." };
  }

  const client = await createClient("read-write");
  const managed = await loadManagedPoll(
    client,
    pollId,
    authorization,
    "chiudere o riaprire",
  );
  if (!managed.ok) return managed;
  const record = managed.record;
  const isEvent = record.poll_type === "event";
  const resolutionStatus = record.resolution_status ?? (isEvent ? "pending" : "none");

  const isClosed = record.closed_at !== null;
  const isExpired = record.closes_at !== null
    && Date.parse(record.closes_at) <= Date.now();

  if (!shouldClose && isEvent && resolutionStatus === "resolved") {
    return {
      ok: false,
      code: "forbidden",
      message: "Non puoi riaprire un sondaggio evento gia inserito nel calendario.",
    };
  }

  if (!shouldClose && isEvent && isExpired) {
    return {
      ok: false,
      code: "validation",
      message: "La scadenza del sondaggio evento e trascorsa: usa Modifica per impostare una nuova scadenza futura.",
    };
  }

  let patch: TablesUpdate<"polls"> | null = null;
  if (shouldClose && !isClosed) {
    patch = { closed_at: new Date().toISOString() };
  } else if (!shouldClose && (isClosed || (isEvent && (resolutionStatus === "tie_pending" || resolutionStatus === "no_votes")))) {
    if (isEvent) {
      patch = {
        closed_at: null,
        resolution_status: "pending",
        tie_notified_at: null,
      };
    } else {
      patch = { closed_at: null };
    }
  } else if (!shouldClose && !isClosed && isExpired && !isEvent) {
    patch = { closed_at: null, closes_at: null };
  }

  if (patch) {
    const { data, error } = await client
      .from("polls")
      .update(patch)
      .eq("id", pollId)
      .eq("updated_at", record.updated_at)
      .select("id")
      .maybeSingle();
    if (error) {
      console.error("Poll toggle failed", { code: error.code });
      return mapRpcError(error);
    }
    if (!data) {
      return {
        ok: false,
        code: "conflict",
        message: "Il sondaggio e cambiato. Ricaricalo prima di riprovare.",
      };
    }

    if (shouldClose && isEvent) {
      await finalizeDueEventPolls({ pollId });
    }

    revalidatePath("/");
    revalidatePath("/polls");
    revalidatePath("/admin/polls");
    if (isEvent) {
      revalidatePath("/calendar");
    }
  }
  return reloadFeedPoll(pollId);
}

export async function resolveEventPollTie(
  pollId: unknown,
  optionId: unknown,
): Promise<PollMutationResult> {
  const authorization = await requireAdmin();
  if (!authorization.ok) return pollFailureFrom(authorization);

  if (!isUuid(pollId) || !isUuid(optionId)) {
    return { ok: false, code: "validation", message: "La selezione di spareggio non e valida." };
  }

  const admin = createAdminClient();
  const { error } = await admin.rpc("resolve_event_poll_tie", {
    p_poll_id: pollId,
    p_option_id: optionId,
    p_admin_id: authorization.user.id,
  });

  if (error) {
    console.error("Resolve event poll tie failed", { code: error.code });
    return mapRpcError(error);
  }

  revalidatePath("/");
  revalidatePath("/polls");
  revalidatePath("/admin/polls");
  revalidatePath("/calendar");
  return reloadFeedPoll(pollId);
}

export async function deletePoll(pollId: unknown): Promise<PollDeletionResult> {
  const authorization = await getCurrentProfile();
  if (!authorization.ok) return pollFailureFrom(authorization);
  if (!isUuid(pollId)) {
    return { ok: false, code: "validation", message: "Il sondaggio richiesto non e valido." };
  }

  const client = await createClient("read-write");
  const managed = await loadManagedPoll(client, pollId, authorization, "eliminare");
  if (!managed.ok) return managed;

  const { data, error } = await client
    .from("polls")
    .delete()
    .eq("id", pollId)
    .eq("updated_at", managed.record.updated_at)
    .select("id")
    .maybeSingle();
  if (error) {
    console.error("Poll deletion failed", { code: error.code });
    return mapRpcError(error);
  }
  if (!data) {
    return {
      ok: false,
      code: "conflict",
      message: "Il sondaggio e cambiato. Ricarica la pagina prima di riprovare.",
    };
  }

  revalidatePath("/");
  revalidatePath("/polls");
  revalidatePath("/admin/polls");
  if (managed.record.poll_type === "event") {
    revalidatePath("/calendar");
  }
  return { ok: true, pollId };
}
