import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { cache } from "react";
import type { Database } from "../supabase/database.types.ts";
import type { ActionFailure } from "../auth/types.ts";
import type { Profile } from "../auth/session.ts";
import { getCurrentProfile } from "../auth/session.ts";
import type { FeedPage } from "../feed/queries.ts";
import { getFeedPage } from "../feed/queries.ts";
import { isRole } from "../supabase/roles.ts";
import { createClient } from "../supabase/server.ts";
import { signPaths } from "../supabase/signed-urls.ts";
import type { ProfileActionFailure } from "./action-types.ts";
import { isUuid } from "./validation.ts";

export type ProfilePageData = {
  profile: Profile;
  avatarUrl: string | null;
  postCount: number;
  firstPage: FeedPage | null;
  pageError: string | null;
};

export type ProfilePageResult =
  | { ok: true; data: ProfilePageData }
  | ProfileActionFailure;

const SIGNED_URL_SECONDS = 60 * 60;
const USERNAME_PATTERN = /^[a-z0-9_]+$/;
const PROFILE_FAILURE_CODES = new Set<string>([
  "validation",
  "unauthenticated",
  "profile_missing",
  "forbidden",
  "auth",
  "database",
  "rollback",
]);

export function profileFailureFrom(result: ActionFailure): ProfileActionFailure {
  const code = PROFILE_FAILURE_CODES.has(result.code) ? result.code : "auth";
  return { ok: false, code, message: result.message };
}

export function signAvatar(
  client: SupabaseClient<Database>,
  avatarPath: string | null,
): Promise<string | null> {
  if (!avatarPath) return Promise.resolve(null);
  return signPaths(client, "avatars", [avatarPath], SIGNED_URL_SECONDS)
    .then((signed) => signed.urls.get(avatarPath) ?? null);
}

export const getViewerAvatarUrl = cache(async (): Promise<string | null> => {
  const viewer = await getCurrentProfile();
  if (!viewer.ok || !viewer.profile.avatar_path) return null;
  const client = await createClient();
  return signAvatar(client, viewer.profile.avatar_path);
});

export async function getProfileByUsername(
  username: unknown,
  viewer?: Profile,
): Promise<ProfilePageResult> {
  if (typeof username !== "string" || !USERNAME_PATTERN.test(username)) {
    return { ok: false, code: "not_found", message: "Profilo non trovato." };
  }

  if (!viewer) {
    const authorization = await getCurrentProfile();
    if (!authorization.ok) return profileFailureFrom(authorization);
    viewer = authorization.profile;
  }

  const client = await createClient();
  const { data: profile, error } = await client
    .from("profiles")
    .select("*")
    .eq("username", username)
    .maybeSingle();
  if (error) {
    console.error("Profile lookup failed", { code: error.code });
    return { ok: false, code: "database", message: "Impossibile caricare il profilo. Riprova." };
  }
  if (!profile) return { ok: false, code: "not_found", message: "Profilo non trovato." };
  if (!isRole(profile.role)) {
    console.error("Profile row contains an invalid role", { profileId: profile.id });
    return { ok: false, code: "database", message: "Impossibile caricare il profilo. Riprova." };
  }

  const avatarPath = profile.avatar_path;
  const [count, signed, firstPage] = await Promise.all([
    client
      .from("posts")
      .select("id", { head: true, count: "exact" })
      .eq("author_id", profile.id),
    signPaths(client, "avatars", avatarPath ? [avatarPath] : [], SIGNED_URL_SECONDS),
    getFeedPage(undefined, { authorId: profile.id }),
  ]);

  if (count.error || count.count === null) {
    console.error("Profile post count failed", { code: count.error?.code ?? "missing_count" });
    return { ok: false, code: "database", message: "Impossibile caricare il profilo. Riprova." };
  }

  return {
    ok: true,
    data: {
      profile: { ...profile, role: profile.role },
      avatarUrl: avatarPath ? signed.urls.get(avatarPath) ?? null : null,
      postCount: count.count,
      firstPage: firstPage.ok ? firstPage.data : null,
      pageError: firstPage.ok ? null : firstPage.message,
    },
  };
}
