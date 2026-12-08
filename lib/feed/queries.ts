import "server-only";

import type { ActionFailure } from "../auth/types.ts";
import type { PostActionFailure } from "./action-types.ts";
import {
  isUuid,
  parseFeedCursor,
  parseFeedFilter,
  type FeedAuthor,
  type FeedCursor,
  type FeedFilter,
} from "./types.ts";
import { getCurrentProfile } from "../auth/session.ts";
import { createClient } from "../supabase/server.ts";
import { signPaths } from "../supabase/signed-urls.ts";
import type { Tables } from "../supabase/database.types";
import {
  POLL_SELECT,
  loadPollDetails,
  pollAvatarPaths,
  withSignedAvatars,
} from "../polls/queries.ts";
import { finalizeDueEventPolls, type FinalizeEventPollsSummary } from "../calendar/finalize.ts";
import type { FeedPoll } from "../polls/types.ts";

export type {
  FeedAuthor,
  FeedCursor,
  FeedFilter,
} from "./types.ts";
export {
  isUuid,
  parseFeedCursor,
  parseFeedFilter,
} from "./types.ts";

export type FeedPost = Tables<"posts"> & {
  itemType: "post";
  author: FeedAuthor;
  imageUrl: string | null;
  imageError: boolean;
};

export type FeedItem = FeedPost | FeedPoll;

export type FeedPage = {
  items: FeedItem[];
  nextCursor: FeedCursor | null;
};

export type FeedPageOptions = {
  authorId?: unknown;
  filter?: unknown;
};

export type FeedPageResult = { ok: true; data: FeedPage } | PostActionFailure;

const PAGE_SIZE = 20;
const SIGNED_URL_SECONDS = 60 * 60;
const FEED_ROW_SELECT = "item_type, item_id, created_at";
const NO_FINALIZATION: FinalizeEventPollsSummary = {
  processed: 0,
  resolved: 0,
  ties: 0,
  noVotes: 0,
  errors: 0,
};

export const FEED_POST_SELECT =
  "id, author_id, content, link_url, link_title, link_description, link_image_url, image_path, created_at, updated_at, author:profiles!posts_author_id_fkey(username, display_name, avatar_path, theme_color)";

type FeedPageRow = {
  item_type: "post" | "poll";
  item_id: string;
  created_at: string;
};

type FeedAuthorInput = Omit<FeedAuthor, "avatarUrl">;
type PostRowWithAuthor = Tables<"posts"> & { author: FeedAuthorInput };
type PollRowWithAuthor = Tables<"polls"> & { author: FeedAuthorInput };

function failureFromProfile(result: ActionFailure): PostActionFailure {
  const code = result.code === "profile_missing"
    ? "profile_missing"
    : result.code === "unauthenticated"
      ? "unauthenticated"
      : result.code === "forbidden"
        ? "forbidden"
        : result.code === "database"
          ? "database"
          : result.code === "rollback"
            ? "rollback"
            : result.code === "validation"
              ? "validation"
              : "auth";
  return { ok: false, code, message: result.message };
}

export async function getFeedPage(
  cursorInput?: unknown,
  options: FeedPageOptions = {},
): Promise<FeedPageResult> {
  const cursor = parseFeedCursor(cursorInput);
  if (cursor === false) {
    return { ok: false, code: "validation", message: "Il cursore del feed non e valido." };
  }
  const filter = parseFeedFilter(options.filter);
  const authorId = options.authorId ?? null;
  if (authorId !== null && !isUuid(authorId)) {
    return { ok: false, code: "validation", message: "L'autore richiesto non e valido." };
  }
  const effectiveFilter: FeedFilter = authorId !== null ? "post" : filter;

  const authorization = await getCurrentProfile();
  if (!authorization.ok) return failureFromProfile(authorization);

  const client = await createClient();
  const finalization = effectiveFilter === "poll" || effectiveFilter === "all"
    ? finalizeDueEventPolls().catch(() => NO_FINALIZATION)
    : null;
  let abandoned = false;

  let query = client
    .from("feed_items")
    .select(FEED_ROW_SELECT)
    .order("created_at", { ascending: false })
    .order("item_id", { ascending: false })
    .limit(PAGE_SIZE + 1);
  if (effectiveFilter === "post") query = query.eq("item_type", "post");
  if (effectiveFilter === "poll") query = query.eq("item_type", "poll");
  if (authorId !== null) query = query.eq("author_id", authorId);
  if (cursor) {
    query = query.or(
      `created_at.lt.${cursor.createdAt},and(created_at.eq.${cursor.createdAt},item_id.lt.${cursor.id})`,
    );
  }

  const { data, error } = await query;
  if (error || !data) {
    abandoned = true;
    console.error("Feed query failed", { code: error?.code ?? "missing_data" });
    return {
      ok: false,
      code: "database",
      message: "Impossibile caricare il feed. Riprova.",
    };
  }

  const hasMore = data.length > PAGE_SIZE;
  const pageRows: FeedPageRow[] = [];
  for (const row of data.slice(0, PAGE_SIZE)) {
    if (row.item_id === null || row.created_at === null) continue;
    if (row.item_type !== "post" && row.item_type !== "poll") continue;
    pageRows.push({
      item_type: row.item_type,
      item_id: row.item_id,
      created_at: row.created_at,
    });
  }

  const postIds = pageRows
    .filter((row) => row.item_type === "post")
    .map((row) => row.item_id);
  const pollIds = pageRows
    .filter((row) => row.item_type === "poll")
    .map((row) => row.item_id);

  const postsPromise = postIds.length > 0
    ? client.from("posts").select(FEED_POST_SELECT)
      .in("id", postIds)
      .returns<PostRowWithAuthor[]>()
    : Promise.resolve({ data: [] as PostRowWithAuthor[], error: null });
  const pollsPromise = (async () => {
    if (finalization) await finalization;
    if (abandoned || pollIds.length === 0) {
      return { data: [] as PollRowWithAuthor[], error: null };
    }
    return client.from("polls").select(POLL_SELECT)
      .in("id", pollIds)
      .returns<PollRowWithAuthor[]>();
  })();
  const [postsResult, pollsResult] = await Promise.all([postsPromise, pollsPromise]);
  if (postsResult.error || pollsResult.error || !postsResult.data || !pollsResult.data) {
    console.error("Feed details query failed", {
      posts: postsResult.error?.code ?? null,
      polls: pollsResult.error?.code ?? null,
    });
    return {
      ok: false,
      code: "database",
      message: "Impossibile caricare i dati del feed. Riprova.",
    };
  }

  const postRows: PostRowWithAuthor[] = [];
  for (const post of postsResult.data) {
    if (post.author) postRows.push(post);
  }
  const pollRows: PollRowWithAuthor[] = [];
  for (const poll of pollsResult.data) {
    if (poll.author) pollRows.push(poll);
  }

  const details = await loadPollDetails(client, pollRows, authorization.user.id);
  if (!details.ok) return details;

  const imagePaths = [...new Set(
    postRows.flatMap((post) => post.image_path ? [post.image_path] : []),
  )];
  const avatarPaths = [...new Set([
    ...postRows.flatMap((post) => post.author?.avatar_path ? [post.author.avatar_path] : []),
    ...pollAvatarPaths(details.data),
  ])];
  const [images, avatars] = await Promise.all([
    signPaths(client, "post-images", imagePaths, SIGNED_URL_SECONDS),
    signPaths(client, "avatars", avatarPaths, SIGNED_URL_SECONDS),
  ]);

  const postsById = new Map(postRows.map((post) => {
    const author = post.author;
    return [post.id, {
      ...post,
      itemType: "post" as const,
      author: {
        ...author,
        avatarUrl: author.avatar_path ? avatars.urls.get(author.avatar_path) ?? null : null,
      },
      imageUrl: post.image_path ? images.urls.get(post.image_path) ?? null : null,
      imageError: post.image_path ? images.failed.has(post.image_path) : false,
    }];
  }));
  const pollsById = new Map(
    withSignedAvatars(details.data, avatars).map((poll) => [poll.id, poll]),
  );

  const items: FeedItem[] = [];
  for (const row of pageRows) {
    const item = row.item_type === "post"
      ? postsById.get(row.item_id)
      : pollsById.get(row.item_id);
    if (item) items.push(item);
  }
  const lastRow = pageRows.at(-1);
  return {
    ok: true,
    data: {
      items,
      nextCursor: hasMore && lastRow
        ? { createdAt: lastRow.created_at, id: lastRow.item_id }
        : null,
    },
  };
}
