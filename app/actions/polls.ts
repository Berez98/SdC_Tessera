"use server";

import { revalidatePath } from "next/cache.js";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getCurrentProfile } from "../../lib/auth/session.ts";
import type { ProfileResult } from "../../lib/auth/session.ts";
import type { ActionFailure } from "../../lib/auth/types.ts";
import { isUuid } from "../../lib/feed/types.ts";
import { getFeedPoll as loadFeedPoll, pollFailureFrom } from "../../lib/polls/queries.ts";
import type {
  CreatePollResult,
  FeedPollResult,
  PollActionFailure,
  PollDeletionResult,
  PollMutationResult,
} from "../../lib/polls/action-types.ts";
import {
  validateCreatePoll,
  validateUpdatePoll,
  validateVotePoll,
} from "../../lib/polls/validation.ts";
import { createClient } from "../../lib/supabase/server.ts";
import { notifyGroupOfNewPoll } from "../../lib/push/send-notifications.ts";
import type { Database } from "../../lib/supabase/database.types";

const POLL_CLOSED_MESSAGE = "Il sondaggio e chiuso o scaduto.";

type Viewer = Extract<ProfileResult, { ok: true }>;

type PollRecord = {
  id: string;
  author_id: string;
  closes_at: string | null;
  closed_at: string | null;
  updated_at: string;
};

type ManagedPoll = { ok: true; record: PollRecord } | PollActionFailure;

function mapRpcError(error: {
  code: string | null;
  message: string | null;
}): PollActionFailure {
  if (error.code === "P0001" && error.message === "poll_closed") {
    return { ok: false, code: "poll_closed", message: POLL_CLOSED_MESSAGE };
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
    .select("id, author_id, closes_at, closed_at, updated_at")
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

function checkViewer(authorization: ActionFailure | { ok: true }): PollActionFailure | null {
  return authorization.ok ? null : pollFailureFrom(authorization);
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
    return mapRpcError(error);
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
  if (!authorization.ok || !isUuid(pollId)) {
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
  const validation = validateUpdatePoll(input, managed.record.closes_at);
  if (!validation.ok) {
    return { ok: false, code: "validation", message: validation.message, fieldErrors: validation.fieldErrors };
  }

  const closesAt = validation.data.closesAt === undefined
    ? managed.record.closes_at
    : validation.data.closesAt;
  const { data, error } = await client
    .from("polls")
    .update({
      question: validation.data.question,
      description: validation.data.description,
      closes_at: closesAt,
    })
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
  return reloadFeedPoll(pollId);
}

export async function togglePollClosed(
  pollId: unknown,
  shouldClose: unknown,
): Promise<PollMutationResult> {
  const authorization = await getCurrentProfile();
  if (!authorization.ok) return pollFailureFrom(authorization);
  if (!authorization.ok || !isUuid(pollId) || typeof shouldClose !== "boolean") {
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

  const isClosed = record.closed_at !== null;
  const isExpired = record.closes_at !== null
    && Date.parse(record.closes_at) <= Date.now();
  let patch: { closed_at: string | null; closes_at?: string | null } | null = null;
  if (shouldClose && !isClosed) {
    patch = { closed_at: new Date().toISOString() };
  } else if (!shouldClose && isClosed) {
    patch = { closed_at: null };
  } else if (!shouldClose && !isClosed && isExpired) {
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
    revalidatePath("/");
    revalidatePath("/polls");
    revalidatePath("/admin/polls");
  }
  return reloadFeedPoll(pollId);
}

export async function deletePoll(pollId: unknown): Promise<PollDeletionResult> {
  const authorization = await getCurrentProfile();
  if (!authorization.ok) return pollFailureFrom(authorization);
  if (!authorization.ok || !isUuid(pollId)) {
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
  return { ok: true, pollId };
}
