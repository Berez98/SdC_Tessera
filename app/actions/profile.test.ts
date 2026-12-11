import assert from "node:assert/strict";
import { beforeEach, mock, test } from "node:test";
import type { ProfileResult } from "../../lib/auth/session.ts";

const userId = "00000000-0000-4000-8000-000000000001";
const otherId = "00000000-0000-4000-8000-000000000002";
const newFile = "00000000-0000-4000-8000-0000000000aa.webp";
const oldFile = "00000000-0000-4000-8000-0000000000bb.webp";
const newPath = `${userId}/${newFile}`;
const oldPath = `${userId}/${oldFile}`;

const state = {
  identity: null as ProfileResult | null,
  modes: [] as string[],
  current: null as { id: string; avatar_path: string | null } | null,
  lookupError: null as { code: string } | null,
  objects: [] as Array<{ name: string }>,
  listFailures: 0,
  removed: [] as string[][],
  removeError: null as { name: string } | null,
  stuck: false,
  references: [] as Array<{ id: string }>,
  updateResult: null as { id: string; avatar_path: string | null } | null,
  updateError: null as { code: string } | null,
  updates: [] as Array<Record<string, unknown>>,
  invalidated: [] as string[],
};

mock.module(new URL("../../lib/auth/session.ts", import.meta.url).href, {
  exports: { getCurrentProfile: async () => state.identity, requireAdmin: async () => state.identity },
});
mock.module(new URL("../../lib/supabase/server.ts", import.meta.url).href, {
  exports: {
    createClient: async (mode = "read-only") => {
      state.modes.push(mode);
      return {
        from: (table: string) => {
          assert.equal(table, "profiles");
          return {
            select: () => ({
              eq: (column: string) => {
                if (column === "avatar_path") {
                  return { limit: () => Promise.resolve({ data: state.references, error: null }) };
                }
                assert.equal(column, "id");
                return {
                  maybeSingle: async () => ({ data: state.current, error: state.lookupError }),
                };
              },
            }),
            update: (values: Record<string, unknown>) => {
              state.updates.push(values);
              return {
                eq: () => ({
                  select: () => ({
                    maybeSingle: async () => ({
                      data: state.updateResult,
                      error: state.updateError,
                    }),
                  }),
                }),
              };
            },
          };
        },
        storage: {
          from: (bucket: string) => {
            assert.equal(bucket, "avatars");
            return {
              list: async (_folder: string, options: { search: string }) => {
                if (state.listFailures > 0) {
                  state.listFailures--;
                  return { data: null, error: { name: "StorageError" } };
                }
                return {
                  data: state.objects.filter((object) => object.name.includes(options.search)),
                  error: null,
                };
              },
              remove: async (paths: string[]) => {
                state.removed.push(paths);
                if (state.removeError) return { error: state.removeError };
                if (!state.stuck) {
                  for (const path of paths) {
                    const file = path.slice(path.indexOf("/") + 1);
                    state.objects = state.objects.filter((object) => object.name !== file);
                  }
                }
                return { error: null };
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

const { updateOwnProfile } = await import("./profile.ts");

const identity: ProfileResult = {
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
const baseInput = {
  displayName: "Member",
  firstName: null,
  lastName: null,
  bio: null,
  themeColor: "slate",
  avatarPath: null,
  removeAvatar: false,
};

beforeEach(() => {
  Object.assign(state, {
    identity,
    current: { id: userId, avatar_path: null },
    lookupError: null,
    objects: [],
    listFailures: 0,
    removeError: null,
    stuck: false,
    references: [],
    updateResult: { id: userId, avatar_path: null },
    updateError: null,
  });
  state.modes.length = 0;
  state.removed.length = 0;
  state.updates.length = 0;
  state.invalidated.length = 0;
});

test("anonymous, profile-less and invalid requests never reach the profile", async () => {
  state.identity = { ok: false, code: "unauthenticated", message: "Accedi per continuare." };
  const anonymous = await updateOwnProfile(baseInput);
  assert.equal(anonymous.ok, false);
  if (!anonymous.ok) assert.equal(anonymous.code, "unauthenticated");

  state.identity = { ok: false, code: "profile_missing", message: "Profilo non configurato." };
  const profileless = await updateOwnProfile(baseInput);
  assert.equal(profileless.ok, false);
  if (!profileless.ok) assert.equal(profileless.code, "profile_missing");

  state.identity = identity;
  const blank = await updateOwnProfile({ ...baseInput, displayName: "   " });
  assert.equal(blank.ok, false);
  if (!blank.ok) {
    assert.equal(blank.code, "validation");
    assert.ok(blank.fieldErrors?.displayName);
  }
  const foreign = await updateOwnProfile({ ...baseInput, avatarPath: `${otherId}/${newFile}` });
  assert.equal(foreign.ok, false);
  if (!foreign.ok) assert.ok(foreign.fieldErrors?.avatarPath);
  const both = await updateOwnProfile({ ...baseInput, avatarPath: newPath, removeAvatar: true });
  assert.equal(both.ok, false);
  if (!both.ok) assert.ok(both.fieldErrors?.avatarPath);

  assert.equal(state.modes.length, 0);
  assert.equal(state.updates.length, 0);
});

test("verifies the uploaded object and the stored profile before updating", async (t) => {
  t.mock.method(console, "error", () => {});
  const missing = await updateOwnProfile({ ...baseInput, avatarPath: newPath });
  assert.equal(missing.ok, false);
  if (!missing.ok) {
    assert.equal(missing.code, "validation");
    assert.ok(missing.fieldErrors?.avatarPath);
  }

  state.objects = [{ name: newFile }];
  state.listFailures = 1;
  const unreachable = await updateOwnProfile({ ...baseInput, avatarPath: newPath });
  assert.equal(unreachable.ok, false);
  if (!unreachable.ok) assert.equal(unreachable.code, "storage");

  state.lookupError = { code: "database_unavailable" };
  const lookup = await updateOwnProfile({ ...baseInput });
  assert.equal(lookup.ok, false);
  if (!lookup.ok) assert.equal(lookup.code, "database");

  state.lookupError = null;
  state.current = null;
  const vanished = await updateOwnProfile({ ...baseInput });
  assert.equal(vanished.ok, false);
  if (!vanished.ok) assert.equal(vanished.code, "not_found");
  assert.equal(state.updates.length, 0);
  assert.deepEqual(state.removed, []);
});

test("keeps the stored avatar when no avatar change is requested", async () => {
  state.current = { id: userId, avatar_path: oldPath };
  state.objects = [{ name: oldFile }];
  const result = await updateOwnProfile({
    ...baseInput,
    displayName: "  Renamed  ",
    bio: "  Bio  ",
    themeColor: "rose",
  });
  assert.deepEqual(result, { ok: true, message: "Profilo aggiornato.", removedPreviousAvatar: false });
  assert.deepEqual(state.updates, [{
    display_name: "Renamed",
    first_name: null,
    last_name: null,
    bio: "Bio",
    theme_color: "rose",
  }]);
  assert.deepEqual(state.removed, []);
  assert.deepEqual(state.objects, [{ name: oldFile }]);
  assert.deepEqual(state.invalidated, ["/", "/settings/profile", "/u/member"]);
  assert.deepEqual(state.modes, ["read-write"]);
});

test("ignores the QR content sent by a member and stores names instead", async () => {
  const result = await updateOwnProfile({
    ...baseInput,
    firstName: "Mario",
    lastName: "Rossi",
    qrContent: "https://example.com/tessera",
  });
  assert.deepEqual(result, { ok: true, message: "Profilo aggiornato.", removedPreviousAvatar: false });
  assert.deepEqual(state.updates, [{
    display_name: "Member",
    first_name: "Mario",
    last_name: "Rossi",
    bio: null,
    theme_color: "slate",
  }]);
  assert.ok(!("qr_content" in state.updates[0]));
});

test("replaces the avatar, deletes only the old file and logs a safe manifest", async (t) => {
  const info = t.mock.method(console, "info", () => {});
  state.current = { id: userId, avatar_path: oldPath };
  state.objects = [{ name: oldFile }, { name: newFile }];
  const result = await updateOwnProfile({ ...baseInput, avatarPath: newPath, bio: "private bio" });
  assert.deepEqual(result, { ok: true, message: "Profilo aggiornato.", removedPreviousAvatar: true });
  assert.deepEqual(state.updates, [{
    display_name: "Member",
    first_name: null,
    last_name: null,
    bio: "private bio",
    theme_color: "slate",
    avatar_path: newPath,
  }]);
  assert.deepEqual(state.removed, [[oldPath]]);
  assert.deepEqual(state.objects, [{ name: newFile }]);
  const logged = JSON.stringify(info.mock.calls.map((call) => call.arguments));
  assert.ok(logged.includes(oldPath));
  assert.ok(!logged.includes("private bio"));
});

test("removes the avatar on request and tolerates a profile without one", async () => {
  state.current = { id: userId, avatar_path: oldPath };
  state.objects = [{ name: oldFile }];
  const removed = await updateOwnProfile({ ...baseInput, removeAvatar: true });
  assert.deepEqual(removed, { ok: true, message: "Profilo aggiornato.", removedPreviousAvatar: true });
  assert.deepEqual(state.updates, [{
    display_name: "Member",
    first_name: null,
    last_name: null,
    bio: null,
    theme_color: "slate",
    avatar_path: null,
  }]);
  assert.deepEqual(state.removed, [[oldPath]]);

  state.updates.length = 0;
  state.removed.length = 0;
  state.current = { id: userId, avatar_path: null };
  const empty = await updateOwnProfile({ ...baseInput, removeAvatar: true });
  assert.deepEqual(empty, { ok: true, message: "Profilo aggiornato.", removedPreviousAvatar: false });
  assert.equal(state.updates[0].avatar_path, null);
  assert.deepEqual(state.removed, []);
});

test("reports a failed cleanup of the previous file as partial", async (t) => {
  const log = t.mock.method(console, "error", () => {});
  state.current = { id: userId, avatar_path: oldPath };
  state.objects = [{ name: oldFile }];
  state.removeError = { name: "StorageError" };
  const failed = await updateOwnProfile({ ...baseInput, removeAvatar: true, bio: "secret bio" });
  assert.equal(failed.ok, false);
  if (!failed.ok) {
    assert.equal(failed.code, "partial");
    assert.deepEqual(failed.pendingPaths, [oldPath]);
    assert.match(failed.message, /riconciliato/);
  }
  assert.equal(state.updates.length, 1);
  assert.ok(state.invalidated.includes("/"));
  const logged = JSON.stringify(log.mock.calls.map((call) => call.arguments));
  assert.ok(logged.includes(oldPath));
  assert.ok(!logged.includes("secret bio"));

  state.removeError = null;
  state.stuck = true;
  const stuck = await updateOwnProfile({ ...baseInput, removeAvatar: true });
  assert.equal(stuck.ok, false);
  if (!stuck.ok) assert.deepEqual(stuck.pendingPaths, [oldPath]);

  state.stuck = false;
  state.listFailures = 1;
  const unverified = await updateOwnProfile({ ...baseInput, removeAvatar: true });
  assert.equal(unverified.ok, false);
  if (!unverified.ok) assert.equal(unverified.code, "partial");

  state.listFailures = 0;
  state.current = { id: userId, avatar_path: `${otherId}/${oldFile}` };
  state.removed.length = 0;
  const unsafe = await updateOwnProfile({ ...baseInput, removeAvatar: true });
  assert.equal(unsafe.ok, false);
  if (!unsafe.ok) assert.deepEqual(unsafe.pendingPaths, [`${otherId}/${oldFile}`]);
  assert.deepEqual(state.removed, []);
});

test("treats an already absent previous file as completed", async () => {
  state.current = { id: userId, avatar_path: oldPath };
  state.objects = [];
  const result = await updateOwnProfile({ ...baseInput, removeAvatar: true });
  assert.deepEqual(result, { ok: true, message: "Profilo aggiornato.", removedPreviousAvatar: false });
  assert.deepEqual(state.removed, []);
});

test("rolls back only the new upload when the update fails", async (t) => {
  t.mock.method(console, "error", () => {});
  state.current = { id: userId, avatar_path: oldPath };
  state.objects = [{ name: oldFile }, { name: newFile }];
  state.updateError = { code: "XX000" };
  const failed = await updateOwnProfile({ ...baseInput, avatarPath: newPath });
  assert.equal(failed.ok, false);
  if (!failed.ok) assert.equal(failed.code, "database");
  assert.deepEqual(state.removed, [[newPath]]);
  assert.deepEqual(state.objects, [{ name: oldFile }]);
  assert.deepEqual(state.invalidated, []);

  state.objects.push({ name: newFile });
  state.removed.length = 0;
  state.removeError = { name: "StorageError" };
  const rollback = await updateOwnProfile({ ...baseInput, avatarPath: newPath });
  assert.equal(rollback.ok, false);
  if (!rollback.ok) assert.equal(rollback.code, "rollback");

  state.removeError = null;
  state.updateError = { code: "23514" };
  const invalid = await updateOwnProfile({ ...baseInput, avatarPath: newPath });
  assert.equal(invalid.ok, false);
  if (!invalid.ok) assert.equal(invalid.code, "validation");
  assert.deepEqual(state.removed.at(-1), [newPath]);

  state.objects.push({ name: newFile });
  state.updateError = { code: "23505" };
  state.references = [{ id: userId }];
  const referenced = await updateOwnProfile({ ...baseInput, avatarPath: newPath });
  assert.equal(referenced.ok, false);
  assert.deepEqual(state.objects.some((object) => object.name === newFile), true);

  state.references = [];
  state.updateError = null;
  state.updateResult = null;
  const vanished = await updateOwnProfile({ ...baseInput, avatarPath: newPath });
  assert.equal(vanished.ok, false);
  if (!vanished.ok) assert.equal(vanished.code, "not_found");
});

test("does not touch Storage when a failed update carried no new upload", async (t) => {
  t.mock.method(console, "error", () => {});
  state.current = { id: userId, avatar_path: oldPath };
  state.objects = [{ name: oldFile }];
  state.updateError = { code: "XX000" };
  const failed = await updateOwnProfile({ ...baseInput, removeAvatar: true });
  assert.equal(failed.ok, false);
  assert.deepEqual(state.removed, []);
  assert.deepEqual(state.objects, [{ name: oldFile }]);
});
