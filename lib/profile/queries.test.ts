import assert from "node:assert/strict";
import { beforeEach, mock, test } from "node:test";
import type { ProfileResult } from "../auth/session.ts";
import type { FeedPageResult } from "../feed/queries.ts";

const viewerId = "00000000-0000-4000-8000-000000000001";
const targetId = "00000000-0000-4000-8000-000000000002";
const avatarPath = `${targetId}/00000000-0000-4000-8000-000000000003.webp`;

const state = {
  identity: null as ProfileResult | null,
  clients: 0,
  profile: null as Record<string, unknown> | null,
  profileError: null as { code: string } | null,
  profileFilters: [] as Array<[string, unknown]>,
  count: 7 as number | null,
  countError: null as { code: string } | null,
  countQuery: null as Record<string, unknown> | null,
  feed: { ok: true, data: { items: [], nextCursor: null } } as FeedPageResult,
  feedCalls: [] as Array<[unknown, unknown]>,
  signedCalls: [] as Array<{ bucket: string; paths: string[]; expiresIn: number }>,
  signingResults: [] as Array<{ path: string | null; signedUrl: string | null; error: string | null }>,
};

const identity: ProfileResult = {
  ok: true,
  user: {
    id: viewerId,
    aud: "authenticated",
    app_metadata: {},
    user_metadata: {},
    created_at: "2026-01-01T00:00:00Z",
  },
  profile: {
    id: viewerId,
    username: "viewer",
    display_name: "Viewer",
    role: "user",
    created_at: "2026-01-01T00:00:00Z",
    bio: null,
    avatar_path: null,
    theme_color: "slate",
    updated_at: "2026-01-01T00:00:00Z",
    notify_new_posts: true,
    notify_new_polls: true,
    notify_new_notes: true,
    first_name: null, last_name: null, qr_content: null,
  },
};

mock.module(new URL("../auth/session.ts", import.meta.url).href, {
  exports: { getCurrentProfile: async () => state.identity },
});
mock.module(new URL("../feed/queries.ts", import.meta.url).href, {
  exports: {
    getFeedPage: async (cursor: unknown, options: unknown) => {
      state.feedCalls.push([cursor, options]);
      return state.feed;
    },
  },
});
mock.module(new URL("../supabase/server.ts", import.meta.url).href, {
  exports: {
    createClient: async () => {
      state.clients++;
      return {
        from: (table: string) => {
          if (table === "profiles") {
            return {
              select: () => ({
                eq: (column: string, value: unknown) => {
                  state.profileFilters.push([column, value]);
                  return {
                    maybeSingle: async () => ({ data: state.profile, error: state.profileError }),
                  };
                },
              }),
            };
          }
          assert.equal(table, "posts");
          return {
            select: (selection: string, options: { head: boolean; count: string }) => {
              state.countQuery = { selection, head: options.head, count: options.count };
              return {
                eq: (column: string, value: unknown) => ({
                  then: (resolve: (value: unknown) => void) => Promise.resolve(resolve({
                    count: state.count,
                    error: state.countError,
                    column,
                    value,
                  })),
                }),
              };
            },
          };
        },
        storage: {
          from: (bucket: string) => ({
            createSignedUrls: async (paths: string[], expiresIn: number) => {
              state.signedCalls.push({ bucket, paths, expiresIn });
              return { data: state.signingResults, error: null };
            },
          }),
        },
      };
    },
  },
});

const { getProfileByUsername, profileFailureFrom } = await import("./queries.ts");

beforeEach(() => {
  Object.assign(state, {
    identity,
    clients: 0,
    profile: {
      id: targetId,
      username: "target",
      display_name: "Target",
      role: "user",
      created_at: "2026-02-01T00:00:00Z",
      bio: "Bio",
      avatar_path: avatarPath,
      theme_color: "emerald",
      updated_at: "2026-03-01T00:00:00Z",
    },
    profileError: null,
    count: 7,
    countError: null,
    countQuery: null,
  feed: { ok: true, data: { items: [], nextCursor: null } } as FeedPageResult,
  });
  state.profileFilters.length = 0;
  state.feedCalls.length = 0;
  state.signedCalls.length = 0;
  state.signingResults = [{
    path: avatarPath,
    signedUrl: "https://storage.example/signed/avatar",
    error: null,
  }];
});

test("rejects malformed usernames and anonymous visitors before touching the database", async () => {
  for (const username of ["", "Bad Name", "ab-c", "../etc", 42, null, undefined, {}]) {
    const result = await getProfileByUsername(username);
    assert.deepEqual(result, { ok: false, code: "not_found", message: "Profilo non trovato." });
  }
  assert.equal(state.clients, 0);

  state.identity = { ok: false, code: "unauthenticated", message: "Accedi per continuare." };
  const anonymous = await getProfileByUsername("target");
  assert.equal(anonymous.ok, false);
  if (!anonymous.ok) assert.equal(anonymous.code, "unauthenticated");

  state.identity = { ok: false, code: "profile_missing", message: "Profilo non configurato." };
  const missing = await getProfileByUsername("target");
  assert.equal(missing.ok, false);
  if (!missing.ok) assert.equal(missing.code, "profile_missing");
  assert.equal(state.clients, 0);
  assert.equal(state.feedCalls.length, 0);
});

test("distinguishes a missing profile from a failed lookup", async (t) => {
  t.mock.method(console, "error", () => {});
  state.profile = null;
  assert.deepEqual(await getProfileByUsername("nobody"), {
    ok: false,
    code: "not_found",
    message: "Profilo non trovato.",
  });

  state.profileError = { code: "database_unavailable" };
  const failed = await getProfileByUsername("target");
  assert.equal(failed.ok, false);
  if (!failed.ok) assert.equal(failed.code, "database");
  assert.equal(state.feedCalls.length, 0);

  state.profileError = null;
  state.profile = { id: targetId, username: "target", display_name: "Target", role: "owner" };
  const invalidRole = await getProfileByUsername("target");
  assert.equal(invalidRole.ok, false);
  if (!invalidRole.ok) assert.equal(invalidRole.code, "database");
});

test("loads the profile, its avatar, the exact post count and the first author page", async () => {
  const result = await getProfileByUsername("target");
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.deepEqual(result.data.profile, {
    id: targetId,
    username: "target",
    display_name: "Target",
    role: "user",
    created_at: "2026-02-01T00:00:00Z",
    bio: "Bio",
    avatar_path: avatarPath,
    theme_color: "emerald",
    updated_at: "2026-03-01T00:00:00Z",
  });
  assert.equal(result.data.avatarUrl, "https://storage.example/signed/avatar");
  assert.equal(result.data.postCount, 7);
  assert.equal(result.data.firstPage, state.feed.ok ? state.feed.data : null);
  assert.equal(result.data.pageError, null);
  assert.deepEqual(state.profileFilters, [["username", "target"]]);
  assert.deepEqual(state.countQuery, { selection: "id", head: true, count: "exact" });
  assert.deepEqual(state.feedCalls, [[undefined, { authorId: targetId }]]);
  assert.deepEqual(state.signedCalls, [{
    bucket: "avatars",
    paths: [avatarPath],
    expiresIn: 3600,
  }]);
});

test("treats a failed post count as an error, never as zero", async (t) => {
  t.mock.method(console, "error", () => {});
  state.countError = { code: "database_unavailable" };
  const failed = await getProfileByUsername("target");
  assert.equal(failed.ok, false);
  if (!failed.ok) {
    assert.equal(failed.code, "database");
    assert.match(failed.message, /Riprova/);
  }
  state.countError = null;
  state.count = null;
  const missingCount = await getProfileByUsername("target");
  assert.equal(missingCount.ok, false);
  if (!missingCount.ok) assert.equal(missingCount.code, "database");
});

test("reports a failed first page without hiding the profile", async () => {
  state.feed = { ok: false, code: "database", message: "Impossibile caricare i post. Riprova." };
  const result = await getProfileByUsername("target");
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.data.firstPage, null);
  assert.equal(result.data.pageError, "Impossibile caricare i post. Riprova.");
  assert.equal(result.data.postCount, 7);
});

test("skips avatar signing when the profile has no avatar or the signature fails", async () => {
  state.profile = { ...state.profile, avatar_path: null };
  const withoutAvatar = await getProfileByUsername("target");
  assert.equal(withoutAvatar.ok, true);
  if (withoutAvatar.ok) assert.equal(withoutAvatar.data.avatarUrl, null);
  assert.equal(state.signedCalls.length, 0);

  state.profile = { ...state.profile, avatar_path: avatarPath };
  state.signingResults = [{ path: avatarPath, signedUrl: null, error: "Object not found" }];
  const unsigned = await getProfileByUsername("target");
  assert.equal(unsigned.ok, true);
  if (unsigned.ok) assert.equal(unsigned.data.avatarUrl, null);
});

test("maps identity failures onto the profile action codes", () => {
  assert.deepEqual(
    profileFailureFrom({ ok: false, code: "profile_missing", message: "Profilo non configurato." }),
    { ok: false, code: "profile_missing", message: "Profilo non configurato." },
  );
  assert.equal(
    profileFailureFrom({ ok: false, code: "forbidden", message: "Accesso riservato." }).code,
    "forbidden",
  );
  assert.equal(
    profileFailureFrom({ ok: false, code: "rollback", message: "x" }).code,
    "rollback",
  );
});
