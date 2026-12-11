import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { extractPlainTextExcerpt } from "../../components/notes/markdown-utils.ts";
import { getCurrentProfile } from "../auth/session.ts";
import type { ActionFailure } from "../auth/types.ts";
import { isUuid } from "../feed/types.ts";
import { NOTE_SELECT, type NoteListItem, type NoteQueryRow } from "../notes/types.ts";
import { createClient } from "../supabase/server.ts";
import { signPaths } from "../supabase/signed-urls.ts";
import type { Database, Tables } from "../supabase/database.types";
import type {
  CalendarActionFailure,
  CalendarEventWithNotesResult,
  CalendarEventsListResult,
  CalendarMonthResult,
} from "./action-types.ts";
import { getEventColor } from "./colors.ts";
import { finalizeDueEventPolls, type FinalizeEventPollsSummary } from "./finalize.ts";
import type {
  CalendarEventItem,
  CalendarEventVoter,
  PendingTieOption,
  PendingTiePoll,
} from "./types.ts";
import {
  formatEventTimeShort,
  getMonthDateBounds,
  getRomeTodayIso,
  parseMonthParam,
} from "./validation.ts";

const SIGNED_URL_SECONDS = 60 * 60;
const NO_FINALIZATION: FinalizeEventPollsSummary = {
  processed: 0,
  resolved: 0,
  ties: 0,
  noVotes: 0,
  errors: 0,
};

type VoterRow = {
  event_id: string;
  user_id: string;
  user: Pick<
    Tables<"profiles">,
    "username" | "display_name" | "avatar_path" | "theme_color"
  > | null;
};

export function calendarFailureFrom(result: ActionFailure): CalendarActionFailure {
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

export async function hydrateCalendarEvents(
  client: SupabaseClient<Database>,
  rows: Tables<"calendar_events">[],
): Promise<{ ok: true; data: CalendarEventItem[] } | CalendarActionFailure> {
  if (rows.length === 0) return { ok: true, data: [] };

  const eventIds = rows.map((row) => row.id);
  const pollIds = [...new Set(
    rows.flatMap((row) => (row.source_poll_id ? [row.source_poll_id] : [])),
  )];

  const [votersResult, pollsResult, notesResult] = await Promise.all([
    client
      .from("calendar_event_voters")
      .select(
        "event_id, user_id, user:profiles!calendar_event_voters_user_id_fkey(username, display_name, avatar_path, theme_color)",
      )
      .in("event_id", eventIds),
    pollIds.length > 0
      ? client.from("polls").select("id, question").in("id", pollIds)
      : Promise.resolve({ data: [] as Array<{ id: string; question: string }>, error: null }),
    client
      .from("notes")
      .select("event_id")
      .in("event_id", eventIds),
  ]);

  if (votersResult.error || !votersResult.data || pollsResult.error || notesResult.error) {
    console.error("Calendar details query failed", {
      voters: votersResult.error?.code ?? null,
      polls: pollsResult.error?.code ?? null,
      notes: notesResult.error?.code ?? null,
    });
    return {
      ok: false,
      code: "database",
      message: "Impossibile caricare i dettagli degli eventi. Riprova.",
    };
  }

  const notesCountByEvent = new Map<string, number>();
  for (const row of notesResult.data ?? []) {
    if (!row.event_id) continue;
    notesCountByEvent.set(row.event_id, (notesCountByEvent.get(row.event_id) ?? 0) + 1);
  }

  const pollQuestionById = new Map(
    (pollsResult.data ?? []).map((poll) => [poll.id, poll.question]),
  );

  const avatarPaths = new Set<string>();
  const votersByEvent = new Map<string, CalendarEventVoter[]>();

  for (const row of votersResult.data as unknown as VoterRow[]) {
    if (!row.user) continue;
    if (row.user.avatar_path) avatarPaths.add(row.user.avatar_path);
    const list = votersByEvent.get(row.event_id) ?? [];
    list.push({
      id: row.user_id,
      username: row.user.username,
      display_name: row.user.display_name,
      avatar_path: row.user.avatar_path,
      theme_color: row.user.theme_color,
      avatarUrl: null,
    });
    votersByEvent.set(row.event_id, list);
  }

  const signed = await signPaths(
    client,
    "avatars",
    [...avatarPaths],
    SIGNED_URL_SECONDS,
  );

  const events: CalendarEventItem[] = rows.map((row) => ({
    ...row,
    event_time: formatEventTimeShort(row.event_time),
    color: getEventColor(row.color),
    voters: (votersByEvent.get(row.id) ?? []).map((voter) => ({
      ...voter,
      avatarUrl: voter.avatar_path ? signed.urls.get(voter.avatar_path) ?? null : null,
    })),
    sourcePollQuestion: row.source_poll_id
      ? pollQuestionById.get(row.source_poll_id) ?? null
      : null,
    notesCount: notesCountByEvent.get(row.id) ?? 0,
  }));

  return { ok: true, data: events };
}

export async function getCalendarEventById(
  client: SupabaseClient<Database>,
  eventId: string,
): Promise<{ ok: true; data: CalendarEventItem } | CalendarActionFailure> {
  if (!isUuid(eventId)) {
    return { ok: false, code: "validation", message: "Evento non valido." };
  }
  const { data, error } = await client
    .from("calendar_events")
    .select("*")
    .eq("id", eventId)
    .maybeSingle();

  if (error) {
    console.error("Calendar event lookup failed", { code: error.code });
    return { ok: false, code: "database", message: "Impossibile caricare l'evento. Riprova." };
  }
  if (!data) {
    return { ok: false, code: "not_found", message: "L'evento non esiste piu." };
  }

  const hydrated = await hydrateCalendarEvents(client, [data]);
  if (!hydrated.ok) return hydrated;
  return { ok: true, data: hydrated.data[0] };
}

async function loadPendingTiePolls(
  client: SupabaseClient<Database>,
): Promise<PendingTiePoll[]> {
  const { data: polls, error } = await client
    .from("polls")
    .select("id, question, event_color, closed_at, closes_at")
    .eq("poll_type", "event")
    .eq("resolution_status", "tie_pending")
    .order("created_at", { ascending: false });

  if (error || !polls || polls.length === 0) {
    if (error) console.error("Pending tie polls query failed", { code: error.code });
    return [];
  }

  const pollIds = polls.map((p) => p.id);
  const [optionsResult, votesResult] = await Promise.all([
    client
      .from("poll_options")
      .select("id, poll_id, label, position, event_date, event_time")
      .in("poll_id", pollIds)
      .order("position", { ascending: true }),
    client
      .from("poll_votes")
      .select("poll_id, option_id")
      .in("poll_id", pollIds),
  ]);

  if (optionsResult.error || votesResult.error || !optionsResult.data || !votesResult.data) {
    return [];
  }

  const voteCounts = new Map<string, number>();
  for (const vote of votesResult.data) {
    voteCounts.set(vote.option_id, (voteCounts.get(vote.option_id) ?? 0) + 1);
  }

  const optionsByPoll = new Map<string, PendingTieOption[]>();
  for (const option of optionsResult.data) {
    if (!option.event_date) continue;
    const list = optionsByPoll.get(option.poll_id) ?? [];
    list.push({
      id: option.id,
      label: option.label,
      event_date: option.event_date,
      event_time: formatEventTimeShort(option.event_time),
      voteCount: voteCounts.get(option.id) ?? 0,
    });
    optionsByPoll.set(option.poll_id, list);
  }

  const result: PendingTiePoll[] = [];
  for (const poll of polls) {
    const options = optionsByPoll.get(poll.id) ?? [];
    const maxVotes = options.reduce((max, o) => Math.max(max, o.voteCount), 0);
    if (maxVotes <= 0) continue;
    const tiedOptions = options.filter((o) => o.voteCount === maxVotes);
    if (tiedOptions.length < 2) continue;
    result.push({
      id: poll.id,
      question: poll.question,
      event_color: getEventColor(poll.event_color),
      closed_at: poll.closed_at,
      closes_at: poll.closes_at,
      tiedOptions,
    });
  }

  return result;
}

async function loadMonth(
  client: SupabaseClient<Database>,
  range: { month: string; today: string; start: string; end: string },
  isAdmin: boolean,
): Promise<CalendarMonthResult> {
  const { data: rows, error } = await client
    .from("calendar_events")
    .select("*")
    .gte("event_date", range.start)
    .lte("event_date", range.end)
    .order("event_date", { ascending: true })
    .order("event_time", { ascending: true, nullsFirst: false })
    .order("created_at", { ascending: true })
    .order("id", { ascending: true });

  if (error || !rows) {
    console.error("Calendar month query failed", { code: error?.code ?? "missing_data" });
    return {
      ok: false,
      code: "database",
      message: "Impossibile caricare il calendario. Riprova.",
    };
  }

  const hydrated = await hydrateCalendarEvents(client, rows);
  if (!hydrated.ok) return hydrated;

  const pendingTiePolls = isAdmin ? await loadPendingTiePolls(client) : [];

  return {
    ok: true,
    data: {
      month: range.month,
      today: range.today,
      events: hydrated.data,
      pendingTiePolls,
    },
  };
}

export async function getCalendarMonthData(
  monthInput?: unknown,
): Promise<CalendarMonthResult> {
  const authorization = await getCurrentProfile();
  if (!authorization.ok) return calendarFailureFrom(authorization);

  const month = parseMonthParam(monthInput);
  const range = {
    month,
    today: getRomeTodayIso(),
    ...getMonthDateBounds(month),
  };
  const client = await createClient();
  const isAdmin = authorization.profile.role === "admin";

  const [loaded, summary] = await Promise.all([
    loadMonth(client, range, isAdmin),
    finalizeDueEventPolls().catch(() => NO_FINALIZATION),
  ]);
  if (!loaded.ok || summary.processed === 0) return loaded;

  return loadMonth(client, range, isAdmin);
}

export async function getEvents(): Promise<CalendarEventsListResult> {
  const authorization = await getCurrentProfile();
  if (!authorization.ok) return calendarFailureFrom(authorization);

  const client = await createClient();
  const { data: rows, error } = await client
    .from("calendar_events")
    .select("*")
    .order("event_date", { ascending: false })
    .order("event_time", { ascending: false, nullsFirst: false })
    .order("id", { ascending: false })
    .limit(200);

  if (error || !rows) {
    console.error("Calendar events list query failed", {
      code: error?.code ?? "missing_data",
    });
    return {
      ok: false,
      code: "database",
      message: "Impossibile caricare gli eventi.",
    };
  }

  return hydrateCalendarEvents(client, rows);
}

export async function getEventWithNotes(
  eventId: unknown,
): Promise<CalendarEventWithNotesResult> {
  if (!isUuid(eventId)) {
    return { ok: false, code: "validation", message: "Evento non valido." };
  }

  const authorization = await getCurrentProfile();
  if (!authorization.ok) return calendarFailureFrom(authorization);

  const client = await createClient();
  const [eventRes, notesRes] = await Promise.all([
    getCalendarEventById(client, eventId),
    client
      .from("notes")
      .select(NOTE_SELECT)
      .eq("event_id", eventId)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .returns<NoteQueryRow[]>(),
  ]);

  if (!eventRes.ok) return eventRes;

  if (notesRes.error || !notesRes.data) {
    console.error("Event linked notes query failed", {
      code: notesRes.error?.code ?? "missing_data",
    });
    return {
      ok: false,
      code: "database",
      message: "Impossibile caricare gli appunti collegati.",
    };
  }

  const avatarPaths = [
    ...new Set(
      notesRes.data.flatMap((row) =>
        row.author?.avatar_path ? [row.author.avatar_path] : [],
      ),
    ),
  ];
  const signed = await signPaths(client, "avatars", avatarPaths, SIGNED_URL_SECONDS);

  const notes: NoteListItem[] = [];
  for (const row of notesRes.data) {
    if (!row.author) continue;
    const { author, ...rest } = row;
    notes.push({
      ...rest,
      author: {
        ...author,
        avatarUrl: author.avatar_path
          ? signed.urls.get(author.avatar_path) ?? null
          : null,
      },
      event: {
        id: eventRes.data.id,
        title: eventRes.data.title,
        event_date: eventRes.data.event_date,
        event_time: eventRes.data.event_time,
        color: eventRes.data.color,
        location: eventRes.data.location,
      },
      excerpt: extractPlainTextExcerpt(row.content),
    });
  }

  const viewerNoteId =
    notes.find((note) => note.author_id === authorization.user.id)?.id ?? null;

  return {
    ok: true,
    data: {
      event: eventRes.data,
      notes,
      viewerNoteId,
    },
  };
}
