import assert from "node:assert/strict";
import { beforeEach, mock, test } from "node:test";
import type { ProfileResult } from "../../lib/auth/session.ts";
import type { OpenGraphResult } from "../../lib/opengraph.ts";

const userId = "00000000-0000-4000-8000-000000000001";
const postId = "00000000-0000-4000-8000-000000000010";
const imagePath = `${userId}/00000000-0000-4000-8000-000000000002.webp`;
const profile: ProfileResult = {
  ok: true,
  user: {
    id: userId,
    aud: "authenticated",
    app_metadata: {},
    user_metadata: {},
    created_at: "2026-01-01T00:00:00Z",
  },
  profile: {
    id: userId,
    username: "member",
    display_name: "Member",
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

const state = {
  identity: profile as ProfileResult,
  existingPost: null as Record<string, unknown> | null,
  postInsertReference: null as { id: string } | null,
  referenceCalls: 0,
  objects: [] as Array<{ name: string }>,
  insertError: null as { code: string } | null,
  updateResult: { id: postId } as { id: string } | null,
  updateError: null as { code: string } | null,
  deleteResult: null as Record<string, unknown> | null,
  deleteError: null as { code: string } | null,
  deletionVerificationPost: null as Record<string, unknown> | null,
  removeError: null as { name: string } | null,
  storageRemoved: false,
  openGraph: { ok: true, metadata: { title: "title", description: null, imageUrl: null } } as OpenGraphResult,
  requestOrigin: null as string | null,
  internalNotes: [] as Array<Record<string, unknown>>,
  internalEvents: [] as Array<Record<string, unknown>>,
  clientModes: [] as string[],
};
const inserted: Array<Record<string, unknown>> = [];
const updated: Array<Record<string, unknown>> = [];
const updateFilters: Array<[string, unknown]> = [];
const signedActions: string[] = [];
const invalidated: string[] = [];
const postNotifications: Array<Record<string, unknown>> = [];

mock.module(new URL("../../lib/push/send-notifications.ts", import.meta.url).href, {
  exports: {
    notifyGroupOfNewPost: (params: Record<string, unknown>) => {
      postNotifications.push(params);
    },
  },
});

mock.module(new URL("../../lib/auth/session.ts", import.meta.url).href, {
  exports: { getCurrentProfile: async () => state.identity, requireAdmin: async () => state.identity },
});
mock.module(new URL("../../lib/opengraph.ts", import.meta.url).href, {
  exports: {
    parseHttpUrl: (value: unknown) => {
      if (typeof value !== "string") return null;
      try {
        const url = new URL(value.trim());
        return url.protocol === "http:" || url.protocol === "https:" ? url : null;
      } catch {
        return null;
      }
    },
    fetchOpenGraph: async () => {
      signedActions.push("opengraph");
      return state.openGraph;
    },
  },
});
mock.module(new URL("../../lib/supabase/server.ts", import.meta.url).href, {
  exports: {
    createClient: async (mode: string) => {
      state.clientModes.push(mode);
      return {
        storage: {
          from: (bucket: string) => ({
            list: async (folder: string) => {
              assert.equal(bucket, "post-images");
              assert.equal(folder, userId);
              return {
                data: state.storageRemoved ? [] : state.objects,
                error: null,
              };
            },
            remove: async (paths: string[]) => {
              signedActions.push(`remove:${paths.join(",")}`);
              if (!state.removeError) state.storageRemoved = true;
              return { error: state.removeError };
            },
          }),
        },
        from: (table: string) => {
          if (table === "notes" || table === "calendar_events") {
            const rows = table === "notes" ? state.internalNotes : state.internalEvents;
            return {
              select: () => ({
                eq(_column: string, value: unknown) {
                  return {
                    maybeSingle: async () => ({
                      data: rows.find((row) => row.id === value) ?? null,
                      error: null,
                    }),
                  };
                },
              }),
            };
          }
          assert.equal(table, "posts");
          assert.equal(mode, "read-write");
          return {
            select: (columns: string) => {
              const filters: Array<[string, unknown]> = [];
              const query = {
                eq(column: string, value: unknown) {
                  filters.push([column, value]);
                  return this;
                },
                maybeSingle: async () => {
                  if (columns === "id" && filters.some(([column]) => column === "image_path")) {
                    state.referenceCalls++;
                    return {
                      data: state.referenceCalls === 1
                        ? null
                        : state.postInsertReference,
                      error: null,
                    };
                  }
                  if (columns === "id") {
                    return { data: state.deletionVerificationPost, error: null };
                  }
                  return { data: state.existingPost, error: null };
                },
              };
              return query;
            },
            insert: (row: Record<string, unknown>) => {
              inserted.push(row);
              return {
                select: () => ({
                  single: async () => ({
                    data: state.insertError ? null : { id: postId },
                    error: state.insertError,
                  }),
                }),
              };
            },
            update: (row: Record<string, unknown>) => {
              updated.push(row);
              const query = {
                eq(column: string, value: unknown) {
                  updateFilters.push([column, value]);
                  return this;
                },
                select: () => ({
                  maybeSingle: async () => ({
                    data: state.updateError ? null : state.updateResult,
                    error: state.updateError,
                  }),
                }),
              };
              return query;
            },
            delete: () => {
              const query = {
                eq(column: string, value: unknown) {
                  updateFilters.push([column, value]);
                  return this;
                },
                select: () => ({
                  maybeSingle: async () => ({
                    data: state.deleteResult,
                    error: state.deleteError,
                  }),
                }),
              };
              return query;
            },
          };
        },
      };
    },
  },
});
mock.module("next/cache.js", {
  exports: { revalidatePath: (path: string) => invalidated.push(path) },
});
mock.module(new URL("../../lib/feed/request-origin.ts", import.meta.url).href, {
  exports: { getRequestOrigin: async () => state.requestOrigin },
});

const { createPost, updatePost, deletePost, previewPostLink } = await import("./posts.ts");

beforeEach(() => {
  state.identity = profile;
  state.existingPost = null;
  state.postInsertReference = null;
  state.referenceCalls = 0;
  state.objects = [{ name: imagePath.split("/")[1] }];
  state.insertError = null;
  state.updateResult = { id: postId };
  state.updateError = null;
  state.deleteResult = null;
  state.deleteError = null;
  state.deletionVerificationPost = null;
  state.removeError = null;
  state.storageRemoved = false;
  state.openGraph = { ok: true, metadata: { title: "title", description: null, imageUrl: null } };
  state.requestOrigin = null;
  state.internalNotes = [];
  state.internalEvents = [];
  state.clientModes.length = 0;
  for (const values of [inserted, updated, updateFilters, signedActions, invalidated, postNotifications]) values.length = 0;
});

test("createPost uses the authenticated author and persists OpenGraph in database columns", async () => {
  const result = await createPost({
    content: "hello",
    linkUrl: "https://example.test/story",
    author_id: "00000000-0000-4000-8000-000000000099",
  });
  assert.deepEqual(result, { ok: true, postId });
  assert.deepEqual(inserted, [{
    author_id: userId,
    content: "hello",
    link_url: "https://example.test/story",
    image_path: null,
    link_title: "title",
    link_description: null,
    link_image_url: null,
  }]);
  assert.deepEqual(signedActions, ["opengraph"]);
  assert.deepEqual(invalidated, ["/"]);
  assert.deepEqual(postNotifications, [{
    excludeUserId: userId,
    authorName: "Member",
    content: "hello",
    hasImage: false,
    hasLink: true,
  }]);
});

test("createPost does not schedule push notification on validation, db error, or missing auth", async (t) => {
  t.mock.method(console, "error", () => {});
  assert.equal((await createPost({})).ok, false);
  assert.equal(postNotifications.length, 0);

  state.insertError = { code: "XX000" };
  assert.equal((await createPost({ content: "fail" })).ok, false);
  assert.equal(postNotifications.length, 0);

  state.insertError = null;
  state.identity = { ok: false, code: "unauthenticated", message: "Accedi." };
  assert.equal((await createPost({ content: "unauth" })).ok, false);
  assert.equal(postNotifications.length, 0);

  state.identity = { ok: false, code: "profile_missing", message: "Profilo mancante." };
  assert.equal((await createPost({ content: "missing" })).ok, false);
  assert.equal(postNotifications.length, 0);
});

test("createPost verifies the uploaded object and still accepts a link when OpenGraph fails", async (t) => {
  t.mock.method(console, "warn", () => {});
  const uploaded = await createPost({ imagePath });
  assert.equal(uploaded.ok, true);

  state.objects = [];
  const unavailable = await createPost({ imagePath });
  assert.equal(unavailable.ok, false);
  assert.equal(inserted.length, 1);

  state.openGraph = { ok: false, reason: "timeout" };
  const linkOnly = await createPost({ linkUrl: "https://example.test/slow" });
  assert.equal(linkOnly.ok, true);
  assert.equal(inserted[1].link_url, "https://example.test/slow");
  assert.equal(inserted[1].link_title, null);
});

test("createPost rejects another user's path and rolls back only an unreferenced upload", async (t) => {
  t.mock.method(console, "error", () => {});
  const forged = await createPost({
    content: "hello",
    imagePath: `00000000-0000-4000-8000-000000000003/${imagePath.split("/")[1]}`,
  });
  assert.equal(forged.ok, false);
  assert.equal(inserted.length, 0);

  state.insertError = { code: "database_unavailable" };
  const failed = await createPost({ imagePath });
  assert.equal(failed.ok, false);
  assert.ok(signedActions.includes(`remove:${imagePath}`));

  state.referenceCalls = 0;
  signedActions.length = 0;
  state.postInsertReference = { id: postId };
  const preserved = await createPost({ imagePath });
  assert.equal(preserved.ok, false);
  assert.ok(!signedActions.some((action) => action.startsWith("remove:")));
});

test("updatePost is author-only, conditionally updates, and refreshes metadata only on link change", async (t) => {
  t.mock.method(console, "error", () => {});
  state.existingPost = {
    id: postId,
    author_id: userId,
    content: "before",
    link_url: "https://example.test/old",
    link_title: "old",
    link_description: null,
    link_image_url: null,
    image_path: null,
    updated_at: "2026-01-01T00:00:00+00:00",
  };
  const unchanged = await updatePost(postId, {
    content: "after",
    linkUrl: "https://example.test/old",
  });
  assert.deepEqual(unchanged, { ok: true, postId });
  assert.deepEqual(updated[0], { content: "after" });
  assert.deepEqual(signedActions, []);
  assert.deepEqual(updateFilters, [
    ["id", postId],
    ["author_id", userId],
    ["updated_at", "2026-01-01T00:00:00+00:00"],
  ]);

  state.openGraph = { ok: false, reason: "timeout" };
  const changed = await updatePost(postId, {
    content: "after",
    linkUrl: "https://example.test/new",
  });
  assert.equal(changed.ok, true);
  assert.equal(updated[1].link_title, null);
  assert.equal(updated[1].link_description, null);
  assert.equal(updated[1].link_image_url, null);
  assert.deepEqual(signedActions, ["opengraph"]);
});

test("updatePost rejects non-authors and treats concurrent changes as conflicts", async (t) => {
  t.mock.method(console, "error", () => {});
  state.identity = {
    ...profile,
    profile: { ...profile.profile, role: "admin" },
  };
  state.existingPost = {
    id: postId,
    author_id: "00000000-0000-4000-8000-000000000099",
    image_path: null,
    link_url: null,
  };
  assert.equal((await updatePost(postId, { content: "text" })).ok, false);
  assert.equal(updated.length, 0);

  state.identity = profile;
  state.existingPost.author_id = userId;
  state.existingPost.image_path = imagePath;
  const keptImage = await updatePost(postId, { content: "", linkUrl: null });
  assert.equal(keptImage.ok, true);
  assert.deepEqual(updated[0], { content: null });
  assert.equal("image_path" in updated[0], false);

  state.updateResult = null;
  const result = await updatePost(postId, { content: "text" });
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.code, "conflict");
});

test("deletePost removes only an authorized row and verifies its stored image", async (t) => {
  const manifest = t.mock.method(console, "info", () => {});
  state.existingPost = {
    id: postId,
    author_id: userId,
    image_path: imagePath,
    updated_at: "2026-01-01T00:00:00+00:00",
  };
  state.deleteResult = { id: postId, image_path: imagePath };
  const result = await deletePost(postId);
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.deletedFiles, 1);
    assert.ok(result.operationId);
  }
  assert.deepEqual(signedActions, [`remove:${imagePath}`]);
  assert.deepEqual(invalidated, ["/"]);
  const loggedManifest = JSON.stringify(manifest.mock.calls[0]?.arguments);
  assert.ok(loggedManifest.includes(postId));
  assert.ok(loggedManifest.includes(imagePath));
  assert.ok(!loggedManifest.includes("content"));
});

test("deletePost handles no image, verified missing files, authorization and conflicts", async (t) => {
  t.mock.method(console, "info", () => {});
  state.existingPost = { id: postId, author_id: userId, image_path: null, updated_at: "v1" };
  state.deleteResult = { id: postId, image_path: null };
  const noImage = await deletePost(postId);
  assert.equal(noImage.ok, true);
  if (noImage.ok) assert.equal(noImage.deletedFiles, 0);

  state.existingPost = { id: postId, author_id: userId, image_path: imagePath, updated_at: "v1" };
  state.deleteResult = { id: postId, image_path: imagePath };
  state.objects = [];
  const missingFile = await deletePost(postId);
  assert.equal(missingFile.ok, true);
  if (missingFile.ok) assert.equal(missingFile.deletedFiles, 0);
  assert.deepEqual(signedActions, []);

  state.existingPost.author_id = "00000000-0000-4000-8000-000000000099";
  assert.equal((await deletePost(postId)).ok, false);
  assert.equal(signedActions.length, 0);

  state.identity = { ...profile, profile: { ...profile.profile, role: "admin" } };
  state.deleteResult = { id: postId, image_path: null };
  const adminDelete = await deletePost(postId);
  assert.equal(adminDelete.ok, true);

  state.identity = profile;
  state.existingPost.author_id = userId;
  state.deleteResult = null;
  const conflict = await deletePost(postId);
  assert.equal(conflict.ok, false);
  if (!conflict.ok) assert.equal(conflict.code, "conflict");
});

test("deletePost reports Database/Storage partial outcomes with reconciliation paths", async (t) => {
  const log = t.mock.method(console, "error", () => {});
  t.mock.method(console, "info", () => {});
  state.existingPost = {
    id: postId,
    author_id: userId,
    image_path: imagePath,
    updated_at: "v1",
  };
  state.deleteResult = { id: postId, image_path: imagePath };
  state.removeError = { name: "storage_unavailable" };
  const partial = await deletePost(postId);
  assert.equal(partial.ok, false);
  if (!partial.ok) {
    assert.equal(partial.code, "partial");
    assert.deepEqual(partial.pendingPaths, [imagePath]);
    assert.ok(partial.operationId);
  }
  assert.ok(JSON.stringify(log.mock.calls).includes(imagePath));

  state.deleteResult = null;
  state.deleteError = { code: "database_unavailable" };
  state.deletionVerificationPost = { id: postId };
  const databaseFailure = await deletePost(postId);
  assert.equal(databaseFailure.ok, false);
  if (!databaseFailure.ok) assert.equal(databaseFailure.code, "database");
  assert.equal(signedActions.length, 1);
});

test("previewPostLink checks authentication, validates URLs/SSRF, and returns metadata or fallback", async (t) => {
  t.mock.method(console, "warn", () => {});

  state.identity = { ok: false, code: "unauthenticated", message: "Accedi." };
  const unauth = await previewPostLink("https://example.test/article");
  assert.equal(unauth.ok, false);
  if (!unauth.ok) assert.equal(unauth.code, "unauthenticated");
  assert.equal(signedActions.length, 0);

  state.identity = profile;
  const invalid = await previewPostLink("javascript:alert(1)");
  assert.equal(invalid.ok, false);
  if (!invalid.ok) assert.equal(invalid.code, "validation");
  assert.equal(signedActions.length, 0);

  state.openGraph = { ok: false, reason: "unsafe-destination" };
  const unsafe = await previewPostLink("https://127.0.0.1/secret");
  assert.equal(unsafe.ok, false);
  if (!unsafe.ok) assert.equal(unsafe.code, "validation");

  state.openGraph = {
    ok: true,
    metadata: {
      title: "Titolo articolo",
      description: "Descrizione",
      imageUrl: "https://example.test/og.jpg",
    },
  };
  const success = await previewPostLink(" https://example.test/article ");
  assert.deepEqual(success, {
    ok: true,
    data: {
      url: "https://example.test/article",
      title: "Titolo articolo",
      description: "Descrizione",
      imageUrl: "https://example.test/og.jpg",
      metadataAvailable: true,
    },
  });

  state.openGraph = { ok: false, reason: "timeout" };
  const fallback = await previewPostLink("https://example.test/slow");
  assert.deepEqual(fallback, {
    ok: true,
    data: {
      url: "https://example.test/slow",
      title: null,
      description: null,
      imageUrl: null,
      metadataAvailable: false,
    },
  });
});

const noteId = "00000000-0000-4000-8000-0000000000a1";
const eventId = "00000000-0000-4000-8000-0000000000b2";

test("previewPostLink describes internal notes without OpenGraph fetches", async () => {
  state.requestOrigin = "http://127.0.0.1:3000";
  state.internalNotes = [{
    id: noteId,
    title: "Verbale riunione",
    author: { display_name: "Member" },
    event: null,
  }];

  const result = await previewPostLink(`http://127.0.0.1:3000/notes/${noteId}`);
  assert.deepEqual(result, {
    ok: true,
    data: {
      url: `http://127.0.0.1:3000/notes/${noteId}`,
      title: "Verbale riunione",
      description: "di Member",
      imageUrl: null,
      metadataAvailable: true,
      internal: { kind: "note", title: "Verbale riunione", context: "di Member" },
    },
  });
  assert.deepEqual(signedActions, [], "nessuna richiesta OpenGraph per i link interni");
  assert.ok(state.clientModes.every((mode) => mode === "read-only"));
});

test("previewPostLink describes internal events with date and time", async () => {
  state.requestOrigin = "http://127.0.0.1:3000";
  state.internalEvents = [{
    id: eventId,
    title: "SdC di quartiere",
    event_date: "2026-12-17",
    event_time: "21:00:00",
  }];

  const result = await previewPostLink(`http://127.0.0.1:3000/calendar/${eventId}`);
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.data.internal?.kind, "event");
  assert.equal(result.data.internal?.title, "SdC di quartiere");
  assert.match(result.data.internal?.context ?? "", /17 dic · 21:00$/);
  assert.deepEqual(signedActions, []);
});

test("previewPostLink falls back to the essential card for missing internal objects", async () => {
  state.requestOrigin = "http://127.0.0.1:3000";
  state.internalNotes = [];

  const result = await previewPostLink(`http://127.0.0.1:3000/notes/${noteId}`);
  assert.deepEqual(result, {
    ok: true,
    data: {
      url: `http://127.0.0.1:3000/notes/${noteId}`,
      title: "127.0.0.1",
      description: `/notes/${noteId}`,
      imageUrl: null,
      metadataAvailable: false,
      internal: null,
    },
  });
  assert.deepEqual(signedActions, []);
});

test("createPost and updatePost store internal links without OpenGraph metadata", async () => {
  state.requestOrigin = "http://127.0.0.1:3000";

  const created = await createPost({
    content: `Riepilogo: http://127.0.0.1:3000/notes/${noteId}`,
    linkUrl: `http://127.0.0.1:3000/notes/${noteId}`,
  });
  assert.deepEqual(created, { ok: true, postId });
  assert.deepEqual(inserted, [{
    author_id: userId,
    content: `Riepilogo: http://127.0.0.1:3000/notes/${noteId}`,
    link_url: `http://127.0.0.1:3000/notes/${noteId}`,
    image_path: null,
    link_title: null,
    link_description: null,
    link_image_url: null,
  }]);
  assert.deepEqual(signedActions, []);

  state.existingPost = {
    id: postId,
    author_id: userId,
    content: "prima",
    link_url: "https://example.test/vecchio",
    link_title: "vecchio",
    link_description: null,
    link_image_url: null,
    image_path: null,
    updated_at: "2026-01-01T00:00:00+00:00",
  };
  const updatedResult = await updatePost(postId, {
    content: "nuovo",
    linkUrl: `http://127.0.0.1:3000/calendar/${eventId}`,
  });
  assert.deepEqual(updatedResult, { ok: true, postId });
  assert.deepEqual(updated, [{
    content: "nuovo",
    link_url: `http://127.0.0.1:3000/calendar/${eventId}`,
    link_title: null,
    link_description: null,
    link_image_url: null,
  }]);
  assert.deepEqual(signedActions, []);
  assert.ok(state.clientModes.includes("read-write"));
});
