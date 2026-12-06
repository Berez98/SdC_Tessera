import "server-only";

import type { ActionFailure } from "../auth/types.ts";
import type { PostActionFailure } from "./action-types.ts";
import { getCurrentProfile } from "../auth/session.ts";
import { createClient } from "../supabase/server.ts";
import { signPaths } from "../supabase/signed-urls.ts";
import type { Tables } from "../supabase/database.types";

export type FeedCursor = {
  createdAt: string;
  id: string;
};

export type FeedAuthor = Pick<
  Tables<"profiles">,
  "username" | "display_name" | "avatar_path" | "theme_color"
> & {
  avatarUrl: string | null;
};

export type FeedPost = Tables<"posts"> & {
  author: FeedAuthor;
  imageUrl: string | null;
  imageError: boolean;
};

export type FeedPage = {
  posts: FeedPost[];
  nextCursor: FeedCursor | null;
};

export type FeedPageOptions = {
  authorId?: unknown;
};

export type FeedPageResult = { ok: true; data: FeedPage } | PostActionFailure;

const PAGE_SIZE = 20;
const SIGNED_URL_SECONDS = 60 * 60;
const TIMESTAMP_PATTERN =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const FEED_POST_SELECT =
  "id, author_id, content, link_url, link_title, link_description, link_image_url, image_path, created_at, updated_at, author:profiles!posts_author_id_fkey(username, display_name, avatar_path, theme_color)";

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_PATTERN.test(value);
}

export function parseFeedCursor(value: unknown): FeedCursor | null | false {
  if (value === undefined || value === null) return null;
  if (typeof value !== "object" || Array.isArray(value)) return false;
  if (!("createdAt" in value) || !("id" in value)) return false;
  const { createdAt, id } = value;
  if (
    typeof createdAt !== "string"
    || !TIMESTAMP_PATTERN.test(createdAt)
    || !Number.isFinite(Date.parse(createdAt))
    || typeof id !== "string"
    || !UUID_PATTERN.test(id)
  ) {
    return false;
  }
  return { createdAt, id };
}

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
  const authorId = options.authorId ?? null;
  if (authorId !== null && !isUuid(authorId)) {
    return { ok: false, code: "validation", message: "L'autore richiesto non e valido." };
  }

  const authorization = await getCurrentProfile();
  if (!authorization.ok) return failureFromProfile(authorization);

  const client = await createClient();
  let query = client
    .from("posts")
    .select(FEED_POST_SELECT)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(PAGE_SIZE + 1);

  if (authorId !== null) {
    query = query.eq("author_id", authorId);
  }
  if (cursor) {
    query = query.or(
      `created_at.lt.${cursor.createdAt},and(created_at.eq.${cursor.createdAt},id.lt.${cursor.id})`,
    );
  }

  const { data, error } = await query;
  if (error || !data) {
    console.error("Feed query failed", { code: error?.code ?? "missing_data" });
    return {
      ok: false,
      code: "database",
      message: "Impossibile caricare il feed. Riprova.",
    };
  }

  const hasMore = data.length > PAGE_SIZE;
  const pageRows = data.slice(0, PAGE_SIZE);
  if (pageRows.some((post) => !post.author)) {
    console.error("Feed row is missing its author relation");
    return {
      ok: false,
      code: "database",
      message: "Impossibile caricare i dati del feed. Riprova.",
    };
  }

  const imagePaths = [...new Set(
    pageRows.flatMap((post) => post.image_path ? [post.image_path] : []),
  )];
  const avatarPaths = [...new Set(
    pageRows.flatMap((post) => post.author?.avatar_path ? [post.author.avatar_path] : []),
  )];
  const [images, avatars] = await Promise.all([
    signPaths(client, "post-images", imagePaths, SIGNED_URL_SECONDS),
    signPaths(client, "avatars", avatarPaths, SIGNED_URL_SECONDS),
  ]);

  const posts: FeedPost[] = pageRows.map((post) => {
    const author = post.author!;
    return {
      ...post,
      author: {
        ...author,
        avatarUrl: author.avatar_path ? avatars.urls.get(author.avatar_path) ?? null : null,
      },
      imageUrl: post.image_path ? images.urls.get(post.image_path) ?? null : null,
      imageError: post.image_path ? images.failed.has(post.image_path) : false,
    };
  });
  const lastPost = posts.at(-1);
  return {
    ok: true,
    data: {
      posts,
      nextCursor: hasMore && lastPost
        ? { createdAt: lastPost.created_at, id: lastPost.id }
        : null,
    },
  };
}
