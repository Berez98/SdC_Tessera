import "server-only";

import type { ActionFailure } from "../auth/types.ts";
import type { PostActionFailure } from "./action-types.ts";
import {
  formatNoteContext,
  hostnameOf,
  parseInternalLink,
  type InternalLink,
  type InternalLinkTarget,
} from "./internal-links.ts";
import { getRequestOrigin } from "./request-origin.ts";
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
  linkTarget: InternalLinkTarget | null;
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
  "id, author_id, content, link_url, link_title, link_description, link_image_url, image_path, created_at, updated_at, author:profiles!posts_author_id_fkey(username, display_name, avatar_path, theme_color, role)";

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

type DbClient = Awaited<ReturnType<typeof createClient>>;

type InternalNoteRow = {
  id: string;
  title: string;
  author: { display_name: string } | null;
  event: { id: string; title: string; event_date: string } | null;
};

type InternalEventRow = {
  id: string;
  title: string;
  event_date: string;
  event_time: string | null;
};

function essentialInternalTarget(url: URL): InternalLinkTarget {
  return { kind: "page", title: hostnameOf(url), context: url.pathname };
}

function formatEventContext(eventDate: string, eventTime: string | null): string {
  const parsed = new Date(`${eventDate}T00:00:00`);
  let context = Number.isFinite(parsed.getTime())
    ? new Intl.DateTimeFormat("it-IT", {
        weekday: "long",
        day: "numeric",
        month: "short",
        timeZone: "Europe/Rome",
      }).format(parsed)
    : eventDate.slice(8, 10) + "/" + eventDate.slice(5, 7);
  if (eventTime) context += ` · ${eventTime.slice(0, 5)}`;
  return context;
}

export async function resolveInternalLinkTargets(
  client: DbClient,
  posts: PostRowWithAuthor[],
  origin: string | null,
): Promise<Map<string, InternalLinkTarget>> {
  const targets = new Map<string, InternalLinkTarget>();
  if (!origin) return targets;

  const parsedByPost = new Map<string, { parsed: InternalLink; url: URL }>();
  const noteIds = new Set<string>();
  const eventIds = new Set<string>();
  for (const post of posts) {
    if (!post.link_url) continue;
    let url: URL;
    try {
      url = new URL(post.link_url);
    } catch {
      continue;
    }
    const parsed = parseInternalLink(url, origin);
    if (!parsed) continue;
    parsedByPost.set(post.id, { parsed, url });
    if (parsed.kind === "note") noteIds.add(parsed.id);
    if (parsed.kind === "event") eventIds.add(parsed.id);
  }
  if (parsedByPost.size === 0) return targets;

  const notesResult = noteIds.size > 0
    ? await client
      .from("notes")
      .select("id, title, author:profiles!notes_author_id_fkey(display_name), event:calendar_events!notes_event_id_fkey(id, title, event_date)")
      .in("id", [...noteIds])
      .returns<InternalNoteRow[]>()
    : { data: [] as InternalNoteRow[], error: null };
  const eventsResult = eventIds.size > 0
    ? await client
      .from("calendar_events")
      .select("id, title, event_date, event_time")
      .in("id", [...eventIds])
      .returns<InternalEventRow[]>()
    : { data: [] as InternalEventRow[], error: null };

  const noteById = new Map((notesResult.data ?? []).map((row) => [row.id, row]));
  const eventById = new Map((eventsResult.data ?? []).map((row) => [row.id, row]));

  for (const [postId, { parsed, url }] of parsedByPost) {
    if (parsed.kind === "page" || (parsed.kind === "note" && !noteById.has(parsed.id)) || (parsed.kind === "event" && !eventById.has(parsed.id))) {
      targets.set(postId, essentialInternalTarget(url));
      continue;
    }
    if (parsed.kind === "note") {
      const note = noteById.get(parsed.id);
      if (!note) {
        targets.set(postId, essentialInternalTarget(url));
        continue;
      }
      targets.set(postId, {
        kind: "note",
        title: note.title,
        context: formatNoteContext({
          authorDisplayName: note.author?.display_name ?? null,
          eventTitle: note.event?.title ?? null,
          eventDate: note.event?.event_date ?? null,
        }),
      });
      continue;
    }
    const event = eventById.get(parsed.id);
    targets.set(postId, event
      ? { kind: "event", title: event.title, context: formatEventContext(event.event_date, event.event_time) }
      : essentialInternalTarget(url));
  }
  return targets;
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

  const internalOrigin = await getRequestOrigin();
  const internalTargets = await resolveInternalLinkTargets(client, postRows, internalOrigin);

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
      linkTarget: internalTargets.get(post.id) ?? null,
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
