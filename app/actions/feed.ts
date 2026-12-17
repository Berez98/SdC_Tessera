"use server";

import { getCurrentProfile } from "../../lib/auth/session.ts";
import type { PostActionFailure } from "../../lib/feed/action-types.ts";
import {
  FEED_POST_SELECT,
  getFeedPage,
  resolveInternalLinkTargets,
  type FeedPost,
} from "../../lib/feed/queries.ts";
import { getRequestOrigin } from "../../lib/feed/request-origin.ts";
import { createClient } from "../../lib/supabase/server.ts";
import { signPaths } from "../../lib/supabase/signed-urls.ts";

type FeedPostResult =
  | { ok: true; data: FeedPost }
  | PostActionFailure;

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function failureFromProfile(
  result: { ok: false; code: string; message: string },
): PostActionFailure {
  const code = result.code === "profile_missing"
    ? "profile_missing"
    : result.code === "unauthenticated"
      ? "unauthenticated"
      : result.code === "forbidden"
        ? "forbidden"
        : result.code === "database"
          ? "database"
          : "auth";
  return { ok: false, code, message: result.message };
}

export async function loadFeedPage(cursor?: unknown, authorId?: unknown, filter?: unknown) {
  return getFeedPage(cursor, { authorId, filter });
}

export async function getFeedPost(postId: unknown): Promise<FeedPostResult> {
  const authorization = await getCurrentProfile();
  if (!authorization.ok) return failureFromProfile(authorization);
  if (typeof postId !== "string" || !UUID_PATTERN.test(postId)) {
    return { ok: false, code: "validation", message: "Il post richiesto non e valido." };
  }

  const client = await createClient();
  const { data: post, error } = await client
    .from("posts")
    .select(FEED_POST_SELECT)
    .eq("id", postId)
    .maybeSingle();
  if (error) {
    console.error("Feed post refresh failed", { code: error.code, postId });
    return { ok: false, code: "database", message: "Impossibile aggiornare il post. Riprova." };
  }
  if (!post) return { ok: false, code: "not_found", message: "Il post non esiste piu." };
  if (!post.author) {
    console.error("Feed post refresh is missing its author relation", { postId });
    return { ok: false, code: "database", message: "Impossibile aggiornare l'autore del post." };
  }

  let imageUrl: string | null = null;
  let imageError = false;
  if (post.image_path) {
    const { data, error: signingError } = await client.storage
      .from("post-images")
      .createSignedUrls([post.image_path], 60 * 60);
    const signed = data?.find((item) => item.path === post.image_path);
    if (signingError || !signed?.signedUrl || signed.error) {
      console.error("Feed post image refresh failed", {
        code: signingError?.name ?? signed?.error ?? "missing_signed_url",
        postId,
      });
      imageError = true;
    } else {
      imageUrl = signed.signedUrl;
    }
  }

  const avatarPath = post.author.avatar_path;
  const avatars = await signPaths(client, "avatars", avatarPath ? [avatarPath] : [], 60 * 60);
  const internalTargets = await resolveInternalLinkTargets(
    client,
    [post],
    await getRequestOrigin(),
  );

  return {
    ok: true,
    data: {
      ...post,
      itemType: "post",
      author: {
        ...post.author,
        avatarUrl: avatarPath ? avatars.urls.get(avatarPath) ?? null : null,
      },
      imageUrl,
      imageError,
      linkTarget: internalTargets.get(post.id) ?? null,
    },
  };
}
