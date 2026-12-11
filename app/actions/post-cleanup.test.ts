import assert from "node:assert/strict";
import { beforeEach, mock, test } from "node:test";
import type { ProfileResult } from "../../lib/auth/session.ts";

const userId = "00000000-0000-4000-8000-000000000001";
const secret = "local-test-cleanup-secret-has-at-least-32-bytes";
const state = {
  identity: null as ProfileResult | null,
  posts: [] as Array<Record<string, unknown>>,
  objects: [] as Array<Record<string, unknown>>,
  readError: null as { code: string } | null,
  storageError: null as { name: string } | null,
  deleteError: null as { code: string } | null,
  removeError: null as { name: string } | null,
  mutateBeforeDelete: null as { id: string; updated_at: string } | null,
  createClientCalls: 0,
  readPageSizes: [] as number[],
  deleteBatchSizes: [] as number[],
  removeBatchSizes: [] as number[],
  removedPaths: [] as string[],
  invalidated: [] as string[],
};

function makeProfile(id = userId, role: "admin" | "user" = "admin"): ProfileResult {
  return {
    ok: true,
    user: {
      id,
      aud: "authenticated",
      app_metadata: {},
      user_metadata: {},
      created_at: "2026-01-01T00:00:00Z",
    },
    profile: {
      id,
      username: role,
      display_name: role,
      role,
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
}

function makePost(index: number, imagePath: string | null = null) {
  const suffix = index.toString(16).padStart(12, "0");
  return {
    id: `00000000-0000-4000-8000-${suffix}`,
    author_id: userId,
    created_at: "2020-01-01T00:00:00.000000+00:00",
    updated_at: "2020-01-02T00:00:00.000000+00:00",
    image_path: imagePath,
  };
}

function makeImage(index: number) {
  const suffix = (index + 100000).toString(16).padStart(12, "0");
  return {
    name: `00000000-0000-4000-8000-${suffix}.webp`,
    folder: userId,
    id: `storage-object-${index}`,
    version: `version-${index}`,
    created_at: "2020-01-01T00:00:00.000Z",
    updated_at: "2020-01-02T00:00:00.000Z",
    metadata: { size: 1024, mimetype: "image/webp" },
  };
}

mock.module(new URL("../../lib/auth/session.ts", import.meta.url).href, {
  exports: {
    requireAdmin: async () => {
      if (!state.identity?.ok) {
        return state.identity ?? { ok: false, code: "unauthenticated", message: "Accedi." };
      }
      if (state.identity.profile.role !== "admin") {
        return { ok: false, code: "forbidden", message: "Solo admin." };
      }
      return state.identity;
    },
  },
});
mock.module(new URL("../../lib/supabase/server.ts", import.meta.url).href, {
  exports: {
    createClient: async (mode: string | undefined) => {
      state.createClientCalls++;
      assert.ok(mode === undefined || mode === "read-write");
      return {
        from: (table: string) => {
          assert.equal(table, "posts");
          let selected = "";
          let cutoff: string | null = null;
          let afterId: string | null = null;
          let ids: string[] | null = null;
          let deleteFilter: string | null = null;
          let deleting = false;
          const query = {
            select(columns: string) {
              selected = columns;
              return this;
            },
            lt(column: string, value: string) {
              assert.equal(column, "created_at");
              cutoff = value;
              return this;
            },
            gt(column: string, value: string) {
              assert.equal(column, "id");
              afterId = value;
              return this;
            },
            order() {
              return this;
            },
            limit(value: number) {
              state.readPageSizes.push(value);
              return this;
            },
            in(column: string, values: string[]) {
              assert.equal(column, "id");
              ids = values;
              return this;
            },
            delete() {
              deleting = true;
              return this;
            },
            or(value: string) {
              deleteFilter = value;
              return this;
            },
            then(resolve: (value: unknown) => unknown) {
              if (state.readError) {
                return Promise.resolve(resolve({ data: null, error: state.readError }));
              }
              if (deleting) {
                const requestedIds = [...(deleteFilter?.matchAll(/[,(]id\.eq\.([0-9a-f-]+)/g) ?? [])]
                  .map((match) => match[1]);
                state.deleteBatchSizes.push(requestedIds.length);
                if (state.deleteError) {
                  return Promise.resolve(resolve({ data: null, error: state.deleteError }));
                }
                if (state.mutateBeforeDelete) {
                  const mutation = state.mutateBeforeDelete;
                  const post = state.posts.find((item) => item.id === mutation.id);
                  if (post) post.updated_at = mutation.updated_at;
                  state.mutateBeforeDelete = null;
                }
                const removed = state.posts.filter((post) =>
                  requestedIds.includes(String(post.id))
                  && deleteFilter?.includes(`author_id.eq.${post.author_id}`)
                  && deleteFilter?.includes(`created_at.eq.${post.created_at}`)
                  && deleteFilter?.includes(`updated_at.eq.${post.updated_at}`)
                );
                const removedIds = new Set(removed.map((post) => post.id));
                state.posts = state.posts.filter((post) => !removedIds.has(post.id));
                return Promise.resolve(resolve({ data: removed, error: null }));
              }

              if (ids) {
                return Promise.resolve(resolve({
                  data: state.posts
                    .filter((post) => ids?.includes(String(post.id)))
                    .map(({ id }) => ({ id })),
                  error: null,
                }));
              }
              let rows = state.posts
                .filter((post) => cutoff === null || String(post.created_at) < cutoff)
                .filter((post) => afterId === null || String(post.id) > afterId)
                .sort((left, right) => String(left.id).localeCompare(String(right.id)));
              if (selected === "id") rows = rows.map(({ id }) => ({ id }));
              return Promise.resolve(resolve({ data: rows.slice(0, 1000), error: null }));
            },
          };
          return query;
        },
        storage: {
          from: (bucket: string) => {
            assert.equal(bucket, "post-images");
            return {
              list: async (folder: string, options: { limit: number; offset: number }) => {
                if (state.storageError) return { data: null, error: state.storageError };
                const files = state.objects
                  .filter((object) => state.posts.some((post) =>
                    String(post.image_path) === `${folder}/${object.name}`
                    || String(object.name) === String(post.image_path).split("/")[1],
                  ) || String(object.folder) === folder)
                  .sort((left, right) => String(left.name).localeCompare(String(right.name)));
                return {
                  data: files.slice(options.offset, options.offset + options.limit),
                  error: null,
                };
              },
              remove: async (paths: string[]) => {
                state.removeBatchSizes.push(paths.length);
                if (state.removeError) return { data: null, error: state.removeError };
                state.removedPaths.push(...paths);
                const pathSet = new Set(paths);
                state.objects = state.objects.filter((object) =>
                  !pathSet.has(`${userId}/${object.name}`),
                );
                return { data: paths.map((path) => ({ name: path })), error: null };
              },
            };
          },
        },
      };
    },
  },
});
mock.module("next/cache.js", {
  exports: { revalidatePath: (path: string) => state.invalidated.push(path) },
});

const { cleanupOldPosts, getOldPostsCleanupPreview } = await import("./post-cleanup.ts");

beforeEach(() => {
  process.env.CLEANUP_CONFIRMATION_SECRET = secret;
  state.identity = makeProfile();
  state.posts = [];
  state.objects = [];
  state.readError = null;
  state.storageError = null;
  state.deleteError = null;
  state.removeError = null;
  state.mutateBeforeDelete = null;
  state.createClientCalls = 0;
  for (const values of [
    state.readPageSizes,
    state.deleteBatchSizes,
    state.removeBatchSizes,
    state.removedPaths,
    state.invalidated,
  ]) values.length = 0;
});

test("preview enumerates beyond 1000, counts distinct present files, and is read-only", async () => {
  const firstPath = `${userId}/${makeImage(1).name}`;
  const secondPath = `${userId}/${makeImage(2).name}`;
  state.posts = Array.from({ length: 1001 }, (_, index) =>
    makePost(index + 1, index < 2 ? (index === 0 ? firstPath : secondPath) : null));
  state.objects = [makeImage(1)];

  const preview = await getOldPostsCleanupPreview(30);
  assert.equal(preview.ok, true);
  if (!preview.ok) return;
  assert.equal(preview.data.postCount, 1001);
  assert.equal(preview.data.imageCount, 1);
  assert.equal(preview.data.olderThanDays, 30);
  assert.deepEqual(state.readPageSizes, [1000, 1000]);
  assert.deepEqual(state.deleteBatchSizes, []);
  assert.deepEqual(state.removedPaths, []);
  assert.ok(!preview.data.confirmationToken.includes(firstPath));
  assert.ok(!preview.data.confirmationToken.includes(state.posts[0].id as string));
});

test("preview distinguishes empty candidates from Database and Storage failures", async (t) => {
  t.mock.method(console, "error", () => {});
  const empty = await getOldPostsCleanupPreview(90);
  assert.equal(empty.ok, true);
  if (empty.ok) {
    assert.equal(empty.data.postCount, 0);
    assert.equal(empty.data.imageCount, 0);
  }

  state.readError = { code: "database_unavailable" };
  const databaseFailure = await getOldPostsCleanupPreview(90);
  assert.equal(databaseFailure.ok, false);
  if (!databaseFailure.ok) assert.equal(databaseFailure.code, "database");

  state.readError = null;
  state.posts = [makePost(1, `${userId}/${makeImage(1).name}`)];
  state.storageError = { name: "storage_unavailable" };
  const storageFailure = await getOldPostsCleanupPreview(90);
  assert.equal(storageFailure.ok, false);
  if (!storageFailure.ok) assert.equal(storageFailure.code, "storage");
});

test("admin authorization and configuration fail before candidate reads", async (t) => {
  t.mock.method(console, "error", () => {});
  state.identity = makeProfile(userId, "user");
  assert.equal((await getOldPostsCleanupPreview(30)).ok, false);
  assert.equal((await cleanupOldPosts(30, "forged")).ok, false);
  assert.equal(state.createClientCalls, 0);

  state.identity = makeProfile();
  delete process.env.CLEANUP_CONFIRMATION_SECRET;
  const missingSecret = await getOldPostsCleanupPreview(30);
  assert.equal(missingSecret.ok, false);
  if (!missingSecret.ok) assert.equal(missingSecret.code, "configuration");
  assert.equal(state.createClientCalls, 0);
});

test("confirmed cleanup removes only the snapshot posts and present files", async (t) => {
  t.mock.method(console, "info", () => {});
  const path = `${userId}/${makeImage(1).name}`;
  state.posts = [makePost(1, path), makePost(2)];
  state.objects = [makeImage(1)];
  const preview = await getOldPostsCleanupPreview(30);
  assert.equal(preview.ok, true);
  if (!preview.ok) return;

  const result = await cleanupOldPosts(30, preview.data.confirmationToken);
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.data.deletedPosts, 2);
    assert.equal(result.data.deletedFiles, 1);
    assert.deepEqual(result.data.pendingPaths, []);
  }
  assert.equal(state.posts.length, 0);
  assert.equal(state.objects.length, 0);
  assert.deepEqual(state.deleteBatchSizes, [2]);
  assert.deepEqual(state.removeBatchSizes, [1]);
});

test("stale, altered, expired or differently scoped confirmations cause no mutations", async (t) => {
  t.mock.method(console, "error", () => {});
  state.posts = [makePost(1)];
  const preview = await getOldPostsCleanupPreview(30);
  assert.equal(preview.ok, true);
  if (!preview.ok) return;

  const staleToken = preview.data.confirmationToken;
  state.posts[0].updated_at = "2021-01-01T00:00:00.000000+00:00";
  const stale = await cleanupOldPosts(30, staleToken);
  assert.equal(stale.ok, false);
  if (!stale.ok) assert.equal(stale.code, "confirmation_stale");
  assert.deepEqual(state.deleteBatchSizes, []);

  const filePost = makePost(2, `${userId}/${makeImage(2).name}`);
  state.posts = [filePost];
  state.objects = [makeImage(2)];
  const filePreview = await getOldPostsCleanupPreview(30);
  assert.equal(filePreview.ok, true);
  if (!filePreview.ok) return;
  state.objects[0].version = "replacement-version";
  const replacedFile = await cleanupOldPosts(30, filePreview.data.confirmationToken);
  assert.equal(replacedFile.ok, false);
  if (!replacedFile.ok) assert.equal(replacedFile.code, "confirmation_stale");
  assert.deepEqual(state.deleteBatchSizes, []);

  state.posts = [makePost(1)];
  state.objects = [];
  const rolePreview = await getOldPostsCleanupPreview(30);
  assert.equal(rolePreview.ok, true);
  if (!rolePreview.ok) return;
  state.identity = makeProfile(userId, "user");
  const revoked = await cleanupOldPosts(30, rolePreview.data.confirmationToken);
  assert.equal(revoked.ok, false);
  if (!revoked.ok) assert.equal(revoked.code, "forbidden");
  assert.deepEqual(state.deleteBatchSizes, []);

  state.identity = makeProfile();
  const staleAgain = await getOldPostsCleanupPreview(30);
  assert.equal(staleAgain.ok, true);
  if (!staleAgain.ok) return;
  const staleToken2 = staleAgain.data.confirmationToken;
  const tampered = await cleanupOldPosts(30, `${staleToken2}x`);
  assert.equal(tampered.ok, false);
  if (!tampered.ok) assert.equal(tampered.code, "confirmation_invalid");
  const changedThreshold = await cleanupOldPosts(90, staleToken2);
  assert.equal(changedThreshold.ok, false);
  if (!changedThreshold.ok) assert.equal(changedThreshold.code, "confirmation_invalid");

  state.identity = makeProfile("00000000-0000-4000-8000-000000000099");
  const otherAdmin = await cleanupOldPosts(30, staleToken2);
  assert.equal(otherAdmin.ok, false);
  if (!otherAdmin.ok) assert.equal(otherAdmin.code, "confirmation_invalid");
  assert.deepEqual(state.deleteBatchSizes, []);
});

test("cleanup stops on concurrent row changes and preserves live post media", async (t) => {
  t.mock.method(console, "error", () => {});
  t.mock.method(console, "info", () => {});
  const firstPath = `${userId}/${makeImage(1).name}`;
  const secondPath = `${userId}/${makeImage(2).name}`;
  state.posts = [makePost(1, firstPath), makePost(2, secondPath)];
  state.objects = [makeImage(1), makeImage(2)];
  const preview = await getOldPostsCleanupPreview(30);
  assert.equal(preview.ok, true);
  if (!preview.ok) return;

  state.mutateBeforeDelete = {
    id: String(state.posts[1].id),
    updated_at: "2021-01-01T00:00:00.000000+00:00",
  };
  const result = await cleanupOldPosts(30, preview.data.confirmationToken);
  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.equal(result.code, "partial");
    assert.equal(result.deletedPosts, 1);
  }
  assert.equal(state.posts.length, 1);
  assert.equal(state.posts[0].id, makePost(2).id);
  assert.equal(state.objects.length, 1);
  assert.equal(state.removedPaths.length, 1);
  assert.deepEqual(state.deleteBatchSizes, [2]);
});

test("database and storage batches never exceed 100", async (t) => {
  t.mock.method(console, "info", () => {});
  state.posts = Array.from({ length: 101 }, (_, index) =>
    makePost(index + 1, `${userId}/${makeImage(index + 1).name}`));
  state.objects = Array.from({ length: 101 }, (_, index) => makeImage(index + 1));
  const preview = await getOldPostsCleanupPreview(180);
  assert.equal(preview.ok, true);
  if (!preview.ok) return;
  const result = await cleanupOldPosts(180, preview.data.confirmationToken);
  assert.equal(result.ok, true);
  assert.deepEqual(state.deleteBatchSizes, [100, 1]);
  assert.deepEqual(state.removeBatchSizes, [100, 1]);
  assert.ok(state.deleteBatchSizes.every((size) => size <= 100));
  assert.ok(state.removeBatchSizes.every((size) => size <= 100));
});

test("cutoff is strict, invalid thresholds do not query, and Storage failures are partial", async (t) => {
  t.mock.method(console, "error", () => {});
  t.mock.method(console, "info", () => {});
  const now = Date.parse("2026-03-01T00:00:00.000Z");
  t.mock.method(Date, "now", () => now);
  const cutoff = now - 30 * 24 * 60 * 60 * 1000;
  state.posts = [
    { ...makePost(1), created_at: new Date(cutoff - 1).toISOString() },
    { ...makePost(2), created_at: new Date(cutoff).toISOString() },
    { ...makePost(3), created_at: new Date(cutoff + 1).toISOString() },
  ];
  for (const invalid of [0, -1, 1.5, Number.MAX_SAFE_INTEGER]) {
    assert.equal((await getOldPostsCleanupPreview(invalid)).ok, false);
  }
  assert.equal(state.createClientCalls, 0);

  const preview = await getOldPostsCleanupPreview(30);
  assert.equal(preview.ok, true);
  if (!preview.ok) return;
  assert.equal(preview.data.postCount, 1);
  assert.equal(preview.data.cutoff, new Date(cutoff).toISOString());

  const imagePath = `${userId}/${makeImage(3).name}`;
  state.posts = [makePost(4, imagePath)];
  state.objects = [makeImage(3)];
  const storagePreview = await getOldPostsCleanupPreview(30);
  assert.equal(storagePreview.ok, true);
  if (!storagePreview.ok) return;
  state.removeError = { name: "storage_unavailable" };
  const partial = await cleanupOldPosts(30, storagePreview.data.confirmationToken);
  assert.equal(partial.ok, false);
  if (!partial.ok) {
    assert.equal(partial.code, "partial");
    assert.equal(partial.deletedPosts, 1);
    assert.equal(partial.deletedFiles, 0);
    assert.deepEqual(partial.pendingPaths, [imagePath]);
  }
  assert.equal(state.posts.length, 0);
  assert.equal(state.objects.length, 1);
});
