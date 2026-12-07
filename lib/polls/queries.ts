import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { getCurrentProfile, requireAdmin } from "../auth/session.ts";
import type { ActionFailure } from "../auth/types.ts";
import { isUuid, type FeedAuthor } from "../feed/types.ts";
import { createClient } from "../supabase/server.ts";
import { signPaths, type SignedUrls } from "../supabase/signed-urls.ts";
import type { Database, Tables } from "../supabase/database.types";
import type {
  AdminPollsResult,
  FeedPollResult,
  PollActionFailure,
} from "./action-types.ts";
import type { FeedPoll, FeedPollOption, PollVoter } from "./types.ts";

export const POLL_SELECT =
  "id, author_id, question, description, allow_multiple, closes_at, closed_at, created_at, updated_at, author:profiles!polls_author_id_fkey(username, display_name, avatar_path, theme_color)";

const SIGNED_URL_SECONDS = 60 * 60;

type PollAuthorInput = Pick<
  Tables<"profiles">,
  "username" | "display_name" | "avatar_path" | "theme_color"
>;

type PollRow = Tables<"polls"> & { author: PollAuthorInput };

type VoteRow = {
  poll_id: string;
  option_id: string;
  user_id: string;
  created_at: string;
  user: PollAuthorInput | null;
};

export function pollFailureFrom(result: ActionFailure): PollActionFailure {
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

export function isPollOpen(
  poll: Pick<Tables<"polls">, "closed_at" | "closes_at">,
): boolean {
  return poll.closed_at === null
    && (poll.closes_at === null || Date.parse(poll.closes_at) > Date.now());
}

export type PollDetailsResult =
  | { ok: true; data: FeedPoll[] }
  | { ok: false; code: "database"; message: string };

export async function loadPollDetails(
  client: SupabaseClient<Database>,
  polls: PollRow[],
  viewerId: string,
): Promise<PollDetailsResult> {
  const pollIds = polls.map((poll) => poll.id);
  if (pollIds.length === 0) return { ok: true, data: [] };

  const [optionsResult, votesResult] = await Promise.all([
    client
      .from("poll_options")
      .select("id, poll_id, label, position")
      .in("poll_id", pollIds)
      .order("position", { ascending: true }),
    client
      .from("poll_votes")
      .select("poll_id, option_id, user_id, created_at, user:profiles!poll_votes_user_id_fkey(username, display_name, avatar_path, theme_color)")
      .in("poll_id", pollIds),
  ]);
  if (optionsResult.error || votesResult.error || !optionsResult.data || !votesResult.data) {
    console.error("Poll details query failed", {
      options: optionsResult.error?.code ?? null,
      votes: votesResult.error?.code ?? null,
    });
    return {
      ok: false,
      code: "database",
      message: "Impossibile caricare i dati del sondaggio. Riprova.",
    };
  }

  const votersByOption = new Map<string, PollVoter[]>();
  const voterIdsByPoll = new Map<string, Set<string>>();
  for (const vote of votesResult.data as unknown as VoteRow[]) {
    const user = vote.user;
    if (!user) continue;
    const voters = votersByOption.get(vote.option_id) ?? [];
    voters.push({
      id: vote.user_id,
      username: user.username,
      display_name: user.display_name,
      avatar_path: user.avatar_path,
      theme_color: user.theme_color,
      avatarUrl: null,
    });
    votersByOption.set(vote.option_id, voters);
    const voterIds = voterIdsByPoll.get(vote.poll_id) ?? new Set<string>();
    voterIds.add(vote.user_id);
    voterIdsByPoll.set(vote.poll_id, voterIds);
  }

  const optionsByPoll = new Map<string, FeedPollOption[]>();
  for (const option of optionsResult.data) {
    const voters = votersByOption.get(option.id) ?? [];
    const list = optionsByPoll.get(option.poll_id) ?? [];
    list.push({ ...option, voteCount: voters.length, voters });
    optionsByPoll.set(option.poll_id, list);
  }

  const details: FeedPoll[] = polls.map((poll) => {
    const options = optionsByPoll.get(poll.id) ?? [];
    return {
      ...poll,
      itemType: "poll",
      author: { ...poll.author, avatarUrl: null },
      options,
      voterCount: voterIdsByPoll.get(poll.id)?.size ?? 0,
      totalVotes: options.reduce((sum, option) => sum + option.voteCount, 0),
      myVotes: options
        .filter((option) => option.voters.some((voter) => voter.id === viewerId))
        .map((option) => option.id),
      isOpen: isPollOpen(poll),
    };
  });
  return { ok: true, data: details };
}

export function pollAvatarPaths(polls: FeedPoll[]): string[] {
  return [...new Set(polls.flatMap((poll) => [
    ...(poll.author.avatar_path ? [poll.author.avatar_path] : []),
    ...poll.options.flatMap((option) => option.voters.flatMap((voter) => voter.avatar_path ? [voter.avatar_path] : [])),
  ]))];
}

export function withSignedAvatars(polls: FeedPoll[], signed: SignedUrls): FeedPoll[] {
  return polls.map((poll) => ({
    ...poll,
    author: mapAuthor(poll.author, signed),
    options: poll.options.map((option) => ({
      ...option,
      voters: option.voters.map((voter) => ({
        ...voter,
        avatarUrl: voter.avatar_path ? signed.urls.get(voter.avatar_path) ?? null : null,
      })),
    })),
  }));
}

function mapAuthor(author: FeedAuthor, signed: SignedUrls): FeedAuthor {
  return {
    ...author,
    avatarUrl: author.avatar_path ? signed.urls.get(author.avatar_path) ?? null : null,
  };
}

export async function getFeedPoll(pollId: unknown): Promise<FeedPollResult> {
  const authorization = await getCurrentProfile();
  if (!authorization.ok) return pollFailureFrom(authorization);
  if (!isUuid(pollId)) {
    return { ok: false, code: "validation", message: "Il sondaggio richiesto non e valido." };
  }

  const client = await createClient();
  const { data: poll, error } = await client
    .from("polls")
    .select(POLL_SELECT)
    .eq("id", pollId)
    .maybeSingle();
  if (error) {
    console.error("Poll query failed", { code: error.code });
    return { ok: false, code: "database", message: "Impossibile caricare il sondaggio. Riprova." };
  }
  if (!poll || !poll.author) {
    return { ok: false, code: "not_found", message: "Il sondaggio non esiste piu." };
  }

  const details = await loadPollDetails(client, [poll as PollRow], authorization.user.id);
  if (!details.ok) return details;
  const avatars = await signPaths(
    client,
    "avatars",
    pollAvatarPaths(details.data),
    SIGNED_URL_SECONDS,
  );
  const [pollWithUrls] = withSignedAvatars(details.data, avatars);
  return { ok: true, data: pollWithUrls };
}

export type AdminPollStatus = "all" | "open" | "closed";

export function parsePollStatus(value: unknown): AdminPollStatus {
  return value === "open" || value === "closed" ? value : "all";
}

export async function getAdminPolls(
  statusInput?: unknown,
): Promise<AdminPollsResult> {
  const authorization = await requireAdmin();
  if (!authorization.ok) return pollFailureFrom(authorization);

  const status = parsePollStatus(statusInput);
  const client = await createClient();
  let query = client
    .from("polls")
    .select(POLL_SELECT)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false });
  if (status === "open") {
    query = query.or(
      `and(closed_at.is.null,or(closes_at.is.null,closes_at.gt.${new Date().toISOString()}))`,
    );
  }
  if (status === "closed") {
    query = query.or(
      `closed_at.not.is.null,closes_at.lte.${new Date().toISOString()}`,
    );
  }
  const { data, error } = await query;
  if (error || !data) {
    console.error("Admin polls query failed", { code: error?.code ?? "missing_data" });
    return { ok: false, code: "database", message: "Impossibile caricare i sondaggi. Riprova." };
  }

  const pollRows: PollRow[] = [];
  for (const poll of data) {
    if (poll.author) pollRows.push(poll as PollRow);
  }
  const details = await loadPollDetails(client, pollRows, authorization.user.id);
  if (!details.ok) return details;
  const avatars = await signPaths(
    client,
    "avatars",
    pollAvatarPaths(details.data),
    SIGNED_URL_SECONDS,
  );
  return { ok: true, data: { polls: withSignedAvatars(details.data, avatars) } };
}
