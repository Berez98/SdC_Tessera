import assert from "node:assert/strict";
import { beforeEach, mock, test } from "node:test";
import type { ProfileResult } from "../auth/session.ts";

const authorId = "00000000-0000-4000-8000-0000000000aa";
const state = {
  identity: null as ProfileResult | null,
  clients: 0,
  rows: [] as Array<Record<string, unknown>>,
  queryError: null as { code: string } | null,
  signingError: null as { name: string } | null,
  signingResults: [] as Array<{
    path: string | null;
    signedUrl: string | null;
    error: string | null;
  }>,
  selection: "",
  orders: [] as Array<{ column: string; ascending: boolean }>,
  eqFilters: [] as Array<[string, unknown]>,
  limit: 0,
  cursorFilter: "",
  signedCalls: [] as Array<{ bucket: string; paths: string[]; expiresIn: number }>,
};

mock.module(new URL("../auth/session.ts", import.meta.url).href, {
  exports: { getCurrentProfile: async () => state.identity },
});
mock.module(new URL("../supabase/server.ts", import.meta.url).href, {
  exports: {
    createClient: async () => {
      state.clients++;
      return {
        from: (table: string) => {
          assert.equal(table, "posts");
          const builder = {
            select(value: string) {
              state.selection = value;
              return this;
            },
            order(column: string, options: { ascending: boolean }) {
              state.orders.push({ column, ascending: options.ascending });
              return this;
            },
            eq(column: string, value: unknown) {
              state.eqFilters.push([column, value]);
              return this;
            },
            limit(value: number) {
              state.limit = value;
              return this;
            },
            or(value: string) {
              state.cursorFilter = value;
              return this;
            },
            then(resolve: (value: unknown) => void) {
              return Promise.resolve(resolve({
                data: state.rows,
                error: state.queryError,
              }));
            },
          };
          return builder;
        },
        storage: {
          from: (bucket: string) => ({
            createSignedUrls: async (paths: string[], expiresIn: number) => {
              state.signedCalls.push({ bucket, paths, expiresIn });
              return { data: state.signingResults, error: state.signingError };
            },
          }),
        },
      };
    },
  },
});

const { getFeedPage, parseFeedCursor } = await import("./queries.ts");
const profile: ProfileResult = {
  ok: true,
  user: {
    id: "00000000-0000-4000-8000-000000000001",
    aud: "authenticated",
    app_metadata: {},
    user_metadata: {},
    created_at: "2026-01-01T00:00:00Z",
  },
  profile: {
    id: "00000000-0000-4000-8000-000000000001",
    username: "member",
    display_name: "Member",
    role: "user",
    created_at: "2026-01-01T00:00:00Z",
    bio: null,
    avatar_path: null,
    theme_color: "slate",
    updated_at: "2026-01-01T00:00:00Z",
  },
};

function makePost(index: number, imagePath: string | null = null, avatarPath: string | null = null) {
  return {
    id: `00000000-0000-4000-8000-${index.toString().padStart(12, "0")}`,
    author_id: profile.ok ? profile.profile.id : "",
    content: `Post ${index}`,
    link_url: null,
    link_title: null,
    link_description: null,
    link_image_url: null,
    image_path: imagePath,
    created_at: `2026-01-01T00:00:${(index % 60).toString().padStart(2, "0")}.123456+00:00`,
    updated_at: "2026-01-01T00:00:00+00:00",
    author: {
      username: "member",
      display_name: "Member",
      avatar_path: avatarPath,
      theme_color: "slate",
    },
  };
}

beforeEach(() => {
  state.identity = profile;
  state.clients = 0;
  state.rows = [];
  state.queryError = null;
  state.signingError = null;
  state.signingResults = [];
  state.selection = "";
  state.orders.length = 0;
  state.eqFilters.length = 0;
  state.limit = 0;
  state.cursorFilter = "";
  state.signedCalls.length = 0;
});

test("validates cursor and author without losing timestamp precision", async () => {
  const cursor = {
    createdAt: "2026-01-01T00:00:00.123456+00:00",
    id: "00000000-0000-4000-8000-000000000001",
  };
  assert.deepEqual(parseFeedCursor(cursor), cursor);
  assert.equal(parseFeedCursor({ ...cursor, id: "invalid" }), false);
  assert.equal(parseFeedCursor({ ...cursor, createdAt: "today" }), false);
  assert.equal(parseFeedCursor("not-json"), false);
  assert.equal(parseFeedCursor(undefined), null);

  state.rows = [makePost(1)];
  const result = await getFeedPage(cursor);
  assert.equal(result.ok, true);
  assert.equal(
    state.cursorFilter,
    "created_at.lt.2026-01-01T00:00:00.123456+00:00,and(created_at.eq.2026-01-01T00:00:00.123456+00:00,id.lt.00000000-0000-4000-8000-000000000001)",
  );

  for (const authorIdInput of ["not-a-uuid", "", 42, {}, ["00000000-0000-4000-8000-0000000000aa"]]) {
    const invalid = await getFeedPage(undefined, { authorId: authorIdInput });
    assert.equal(invalid.ok, false);
    if (!invalid.ok) assert.equal(invalid.code, "validation");
  }
  assert.equal(state.eqFilters.length, 0);
});

test("orders by the stable composite cursor, returns 20 and batch-signs images and avatars", async () => {
  state.rows = Array.from({ length: 21 }, (_, index) => makePost(
    index + 1,
    index < 3 ? "author/shared.webp" : null,
    index < 3 ? "member/avatar-a.webp" : index < 6 ? "member/avatar-b.webp" : null,
  ));
  state.signingResults = [
    { path: "author/shared.webp", signedUrl: "https://storage.example/signed/shared", error: null },
    { path: "member/avatar-a.webp", signedUrl: "https://storage.example/signed/avatar-a", error: null },
    { path: "member/avatar-b.webp", signedUrl: "https://storage.example/signed/avatar-b", error: null },
  ];

  const result = await getFeedPage();
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(state.limit, 21);
  assert.deepEqual(state.orders, [
    { column: "created_at", ascending: false },
    { column: "id", ascending: false },
  ]);
  assert.match(state.selection, /author:profiles!posts_author_id_fkey\(username, display_name, avatar_path, theme_color\)/);
  assert.deepEqual(state.eqFilters, []);
  assert.equal(result.data.posts.length, 20);
  assert.deepEqual(result.data.nextCursor, {
    createdAt: result.data.posts[19].created_at,
    id: result.data.posts[19].id,
  });
  assert.deepEqual(state.signedCalls, [
    { bucket: "post-images", paths: ["author/shared.webp"], expiresIn: 3600 },
    {
      bucket: "avatars",
      paths: ["member/avatar-a.webp", "member/avatar-b.webp"],
      expiresIn: 3600,
    },
  ]);
  assert.equal(result.data.posts[0].imageUrl, "https://storage.example/signed/shared");
  assert.equal(result.data.posts[0].author.avatarUrl, "https://storage.example/signed/avatar-a");
  assert.equal(result.data.posts[4].author.avatarUrl, "https://storage.example/signed/avatar-b");
  assert.equal(result.data.posts[19].author.avatarUrl, null);
  assert.equal(result.data.posts[19].author.theme_color, "slate");
});

test("restricts the page to a validated author and keeps the cursor", async () => {
  state.rows = [makePost(1), makePost(2)];
  const result = await getFeedPage(undefined, { authorId });
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.deepEqual(state.eqFilters, [["author_id", authorId]]);
  assert.equal(result.data.posts.length, 2);
  assert.deepEqual(state.signedCalls, []);

  state.eqFilters.length = 0;
  await getFeedPage(
    { createdAt: "2026-01-01T00:00:00.123456+00:00", id: "00000000-0000-4000-8000-000000000002" },
    { authorId },
  );
  assert.deepEqual(state.eqFilters, [["author_id", authorId]]);
  assert.match(state.cursorFilter, /^created_at\.lt\.2026-01-01T00:00:00\.123456\+00:00,and\(/);
});

test("distinguishes end of feed, query failures and per-image or avatar signing failures", async (t) => {
  state.rows = [makePost(1)];
  const empty = await getFeedPage();
  assert.equal(empty.ok, true);
  if (empty.ok) {
    assert.equal(empty.data.nextCursor, null);
    assert.equal(empty.data.posts[0].author.avatarUrl, null);
  }
  assert.equal(state.signedCalls.length, 0);

  state.rows = [makePost(2, "author/missing.webp")];
  state.signingResults = [{
    path: "author/missing.webp",
    signedUrl: null,
    error: "Object not found",
  }];
  const imageFailed = await getFeedPage();
  assert.equal(imageFailed.ok, true);
  if (imageFailed.ok) {
    assert.equal(imageFailed.data.posts[0].imageUrl, null);
    assert.equal(imageFailed.data.posts[0].imageError, true);
  }
  assert.deepEqual(state.signedCalls.map((call) => call.bucket), ["post-images"]);

  state.signedCalls.length = 0;
  state.rows = [makePost(3, null, "member/missing-avatar.webp")];
  state.signingResults = [{
    path: "member/missing-avatar.webp",
    signedUrl: null,
    error: "Object not found",
  }];
  const avatarFailed = await getFeedPage();
  assert.equal(avatarFailed.ok, true);
  if (avatarFailed.ok) {
    assert.equal(avatarFailed.data.posts[0].author.avatarUrl, null);
    assert.equal(avatarFailed.data.posts[0].imageError, false);
  }
  assert.deepEqual(state.signedCalls, [{
    bucket: "avatars",
    paths: ["member/missing-avatar.webp"],
    expiresIn: 3600,
  }]);

  t.mock.method(console, "error", () => {});
  state.signingError = { name: "StorageUnknownError" };
  const batchFailed = await getFeedPage();
  assert.equal(batchFailed.ok, true);
  if (batchFailed.ok) assert.equal(batchFailed.data.posts[0].author.avatarUrl, null);

  state.signingError = null;
  state.queryError = { code: "database_unavailable" };
  const failed = await getFeedPage();
  assert.equal(failed.ok, false);
  if (!failed.ok) assert.equal(failed.code, "database");
});

test("denies unauthenticated access before creating a database client", async () => {
  state.identity = {
    ok: false,
    code: "unauthenticated",
    message: "Accedi per continuare.",
  };
  const result = await getFeedPage();
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.code, "unauthenticated");
  assert.equal(state.clients, 0);
});
