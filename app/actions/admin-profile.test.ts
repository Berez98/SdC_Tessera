import assert from "node:assert/strict";
import { beforeEach, mock, test } from "node:test";
import type { ProfileResult } from "../../lib/auth/session.ts";

const adminId = "00000000-0000-4000-8000-000000000001";
const targetId = "00000000-0000-4000-8000-000000000002";
const thirdId = "00000000-0000-4000-8000-000000000003";
const newFile = "00000000-0000-4000-8000-0000000000aa.webp";
const oldFile = "00000000-0000-4000-8000-0000000000bb.webp";
const newPath = `${targetId}/${newFile}`;
const oldPath = `${targetId}/${oldFile}`;

const state = {
  identity: null as ProfileResult | null,
  adminClients: 0,
  modes: [] as string[],
  profile: null as Record<string, unknown> | null,
  profileError: null as { code: string } | null,
  filters: [] as Array<[string, unknown]>,
  otherAdmins: [{ id: thirdId }] as Array<{ id: string }>,
  countError: null as { code: string } | null,
  objects: [] as Array<{ name: string }>,
  listFailures: 0,
  removed: [] as string[][],
  removeError: null as { name: string } | null,
  references: [] as Array<{ id: string }>,
  updateResult: { id: targetId, username: "new_name", avatar_path: null } as Record<string, unknown> | null,
  updateError: null as { code: string } | null,
  updates: [] as Array<Record<string, unknown>>,
  invalidated: [] as string[],
};

function makeIdentity(id: string, role: "admin" | "user"): ProfileResult {
  return {
    ok: true,
    user: {
      id, aud: "authenticated", app_metadata: {}, user_metadata: {},
      created_at: "2026-01-01T00:00:00Z",
    },
    profile: {
      id, username: `user_${id.slice(-1)}`, display_name: `User ${id.slice(-1)}`, role,
      created_at: "2026-01-01T00:00:00Z", bio: null, avatar_path: null, theme_color: "slate",
      updated_at: "2026-01-01T00:00:00Z", notify_new_posts: true, notify_new_polls: true, notify_new_notes: true,
      first_name: null, last_name: null, qr_content: null,
    },
  };
}

mock.module(new URL("../../lib/auth/session.ts", import.meta.url).href, {
  exports: {
    getCurrentProfile: async () => state.identity,
    requireAdmin: async () => {
      const result = state.identity;
      if (!result?.ok) return result;
      return result.profile.role === "admin"
        ? result
        : { ok: false, code: "forbidden", message: "Accesso riservato agli amministratori." };
    },
  },
});
mock.module(new URL("../../lib/supabase/admin.ts", import.meta.url).href, {
  exports: {
    createAdminClient: () => {
      state.adminClients++;
      throw new Error("The privileged client must not be used for profile updates");
    },
  },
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
              eq: (column: string, value: unknown) => {
                state.filters.push([column, value]);
                const builder = {
                  maybeSingle: async () => ({ data: state.profile, error: state.profileError }),
                  neq: (neqColumn: string, neqValue: unknown) => {
                    state.filters.push([neqColumn, neqValue]);
                    return builder;
                  },
                  limit: async () => (column === "role"
                    ? { data: state.otherAdmins, error: state.countError }
                    : { data: state.references, error: null }),
                };
                return builder;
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
                for (const path of paths) {
                  const file = path.slice(path.indexOf("/") + 1);
                  state.objects = state.objects.filter((object) => object.name !== file);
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

const { updateUserProfileAsAdmin } = await import("./admin.ts");

const input = {
  displayName: "Target User",
  firstName: null,
  lastName: null,
  username: "target",
  bio: null,
  themeColor: "slate",
  role: "user",
  qrContent: null,
  avatarPath: null,
  removeAvatar: false,
};

beforeEach(() => {
  Object.assign(state, {
    identity: makeIdentity(adminId, "admin"),
    profile: {
      id: targetId, username: "target", role: "user", avatar_path: null,
    },
    profileError: null,
    otherAdmins: [{ id: thirdId }],
    countError: null,
    objects: [],
    listFailures: 0,
    removeError: null,
    references: [],
    updateResult: { id: targetId, username: "target", avatar_path: null },
    updateError: null,
  });
  state.adminClients = 0;
  state.modes.length = 0;
  state.filters.length = 0;
  state.removed.length = 0;
  state.updates.length = 0;
  state.invalidated.length = 0;
});

test("anonymous visitors, members and revoked admins are rejected before any lookup", async () => {
  for (const identity of [
    { ok: false as const, code: "unauthenticated" as const, message: "Accedi per continuare." },
    makeIdentity(thirdId, "user"),
  ]) {
    state.identity = identity;
    const result = await updateUserProfileAsAdmin(targetId, { ...input, role: "admin" });
    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.equal(identity.ok ? "forbidden" : "unauthenticated", result.code);
    }
  }
  assert.deepEqual(state.filters, []);
  assert.equal(state.modes.length, 0);
  assert.equal(state.updates.length, 0);
  assert.equal(state.adminClients, 0);
});

test("rejects an invalid or missing target without writing", async (t) => {
  t.mock.method(console, "error", () => {});
  const invalid = await updateUserProfileAsAdmin("not-a-uuid", input);
  assert.equal(invalid.ok, false);
  if (!invalid.ok) assert.equal(invalid.code, "validation");

  state.profile = null;
  const missing = await updateUserProfileAsAdmin(targetId, input);
  assert.equal(missing.ok, false);
  if (!missing.ok) assert.equal(missing.code, "not_found");

  state.profileError = { code: "database_unavailable" };
  const failed = await updateUserProfileAsAdmin(targetId, input);
  assert.equal(failed.ok, false);
  if (!failed.ok) assert.equal(failed.code, "database");

  state.profileError = null;
  state.profile = { id: targetId, username: "target", role: "owner", avatar_path: null };
  const corrupt = await updateUserProfileAsAdmin(targetId, input);
  assert.equal(corrupt.ok, false);
  if (!corrupt.ok) assert.equal(corrupt.code, "database");
  assert.equal(state.updates.length, 0);
});

test("validates every field and accepts an unchanged legacy username", async () => {
  const invalid = await updateUserProfileAsAdmin(targetId, {
    ...input,
    displayName: "", username: "AB", bio: "x".repeat(301), themeColor: "teal",
    firstName: "x".repeat(61), lastName: "x".repeat(61), qrContent: "colonna\ttab",
    role: "owner", avatarPath: `${adminId}/${newFile}`,
  });
  assert.equal(invalid.ok, false);
  if (!invalid.ok) {
    assert.equal(invalid.code, "validation");
    assert.deepEqual(Object.keys(invalid.fieldErrors ?? {}).sort(), [
      "avatarPath", "bio", "displayName", "firstName", "lastName",
      "qrContent", "role", "themeColor", "username",
    ]);
  }
  assert.equal(state.updates.length, 0);

  state.profile = { id: targetId, username: "ab", role: "user", avatar_path: null };
  const legacy = await updateUserProfileAsAdmin(targetId, { ...input, username: "ab" });
  assert.equal(legacy.ok, true);
  assert.equal(state.updates[0].username, "ab");
});

test("blocks the self-demotion of the last admin", async () => {
  state.identity = makeIdentity(adminId, "admin");
  state.profile = { id: adminId, username: "user_1", role: "admin", avatar_path: null };
  state.otherAdmins = [];
  const blocked = await updateUserProfileAsAdmin(adminId, { ...input, username: "user_1", role: "user" });
  assert.equal(blocked.ok, false);
  if (!blocked.ok) {
    assert.equal(blocked.code, "last_admin");
    assert.match(blocked.message, /unico amministratore/);
    assert.ok(blocked.fieldErrors?.role);
  }
  assert.equal(state.updates.length, 0);
  assert.ok(state.filters.some(([column, value]) => column === "role" && value === "admin"));
  assert.ok(state.filters.some(([column, value]) => column === "id" && value === adminId));

  state.countError = { code: "database_unavailable" };
  const unverified = await updateUserProfileAsAdmin(adminId, { ...input, username: "user_1", role: "user" });
  assert.equal(unverified.ok, false);
  if (!unverified.ok) assert.equal(unverified.code, "database");
  assert.equal(state.updates.length, 0);

  state.countError = null;
  state.otherAdmins = [{ id: thirdId }];
  const allowed = await updateUserProfileAsAdmin(adminId, { ...input, username: "user_1", role: "user" });
  assert.equal(allowed.ok, true);
  assert.equal(state.updates[0].role, "user");
});

test("sets, replaces and clears the QR content of another user", async () => {
  const set = await updateUserProfileAsAdmin(targetId, {
    ...input,
    firstName: "Anna",
    lastName: "Bianchi",
    qrContent: "tessera-2026-0001",
  });
  assert.equal(set.ok, true);
  assert.deepEqual(state.updates[0], {
    display_name: "Target User",
    first_name: "Anna",
    last_name: "Bianchi",
    username: "target",
    bio: null,
    theme_color: "slate",
    role: "user",
    qr_content: "tessera-2026-0001",
  });

  state.updates.length = 0;
  state.invalidated.length = 0;
  const replaced = await updateUserProfileAsAdmin(targetId, { ...input, qrContent: "tessera-2026-0002\nSocio" });
  assert.equal(replaced.ok, true);
  assert.equal(state.updates[0].qr_content, "tessera-2026-0002\nSocio");

  state.updates.length = 0;
  state.invalidated.length = 0;
  const cleared = await updateUserProfileAsAdmin(targetId, { ...input, qrContent: null });
  assert.equal(cleared.ok, true);
  assert.equal(state.updates[0].qr_content, null);
  assert.deepEqual(state.invalidated, ["/", "/admin/users", `/admin/users/${targetId}/edit`, "/u/target"]);
});

test("lets an admin change the role or username of another user without a self-check", async () => {
  state.profile = { id: targetId, username: "target", role: "admin", avatar_path: null };
  const demoted = await updateUserProfileAsAdmin(targetId, { ...input, role: "user" });
  assert.equal(demoted.ok, true);
  assert.equal(state.updates[0].role, "user");
  assert.equal(state.filters.some(([column]) => column === "role"), false);

  state.updates.length = 0;
  state.profile = { id: targetId, username: "target", role: "user", avatar_path: null };
  const promoted = await updateUserProfileAsAdmin(targetId, { ...input, role: "admin" });
  assert.equal(promoted.ok, true);
  assert.equal(state.updates[0].role, "admin");
  assert.equal(state.adminClients, 0);
  assert.ok(state.modes.every((mode) => mode === "read-write"));
});

test("renames a user, revalidates both profile addresses and reports duplicates readably", async () => {
  const renamed = await updateUserProfileAsAdmin(targetId, { ...input, username: "new_name" });
  assert.equal(renamed.ok, true);
  assert.deepEqual(state.updates, [{
    display_name: "Target User",
    first_name: null,
    last_name: null,
    username: "new_name",
    bio: null,
    theme_color: "slate",
    role: "user",
    qr_content: null,
  }]);
  assert.deepEqual([...state.invalidated].sort(), [
    "/", "/admin/users", `/admin/users/${targetId}/edit`, "/u/new_name", "/u/target",
  ].sort());

  state.invalidated.length = 0;
  state.updates.length = 0;
  state.updateError = { code: "23505" };
  const duplicate = await updateUserProfileAsAdmin(targetId, { ...input, username: "taken" });
  assert.equal(duplicate.ok, false);
  if (!duplicate.ok) {
    assert.equal(duplicate.code, "validation");
    assert.equal(duplicate.message, "Username gia utilizzato.");
    assert.equal(duplicate.fieldErrors?.username, "Username gia utilizzato.");
  }
  assert.deepEqual(state.invalidated, []);
  assert.deepEqual(state.removed, []);

  state.updateError = { code: "42501" };
  const rejected = await updateUserProfileAsAdmin(targetId, input);
  assert.equal(rejected.ok, false);
  if (!rejected.ok) assert.equal(rejected.code, "validation");

  state.updateError = { code: "XX000" };
  const failed = await updateUserProfileAsAdmin(targetId, input);
  assert.equal(failed.ok, false);
  if (!failed.ok) assert.equal(failed.code, "database");

  state.updateError = null;
  state.updateResult = null;
  const vanished = await updateUserProfileAsAdmin(targetId, input);
  assert.equal(vanished.ok, false);
  if (!vanished.ok) assert.equal(vanished.code, "not_found");
});

test("lets an admin replace the avatar of another user and clean up the old file", async (t) => {
  t.mock.method(console, "info", () => {});
  state.profile = { id: targetId, username: "target", role: "user", avatar_path: oldPath };
  state.objects = [{ name: oldFile }, { name: newFile }];
  const replaced = await updateUserProfileAsAdmin(targetId, { ...input, avatarPath: newPath });
  assert.equal(replaced.ok, true);
  if (replaced.ok) assert.equal(replaced.removedPreviousAvatar, true);
  assert.equal(state.updates[0].avatar_path, newPath);
  assert.deepEqual(state.removed, [[oldPath]]);
  assert.deepEqual(state.objects, [{ name: newFile }]);

  state.profile = { id: targetId, username: "target", role: "user", avatar_path: oldPath };
  state.objects = [{ name: oldFile }];
  const removed = await updateUserProfileAsAdmin(targetId, { ...input, removeAvatar: true });
  assert.equal(removed.ok, true);
  assert.equal(state.updates.at(-1)?.avatar_path, null);
  assert.deepEqual(state.removed.at(-1), [oldPath]);

  state.objects = [];
  const missing = await updateUserProfileAsAdmin(targetId, { ...input, avatarPath: newPath });
  assert.equal(missing.ok, false);
  if (!missing.ok) assert.equal(missing.code, "validation");
  assert.equal(state.updates.length, 2);

  state.objects = [{ name: newFile }];
  state.updateError = { code: "XX000" };
  t.mock.method(console, "error", () => {});
  const failed = await updateUserProfileAsAdmin(targetId, { ...input, avatarPath: newPath });
  assert.equal(failed.ok, false);
  if (!failed.ok) assert.equal(failed.code, "database");
  assert.deepEqual(state.removed.at(-1), [newPath]);
  assert.deepEqual(state.objects, []);
  assert.equal(state.adminClients, 0);
});

test("reports a failed cleanup of the previous avatar as partial", async (t) => {
  t.mock.method(console, "error", () => {});
  state.profile = { id: targetId, username: "target", role: "user", avatar_path: oldPath };
  state.objects = [{ name: oldFile }];
  state.removeError = { name: "StorageError" };
  const partial = await updateUserProfileAsAdmin(targetId, { ...input, removeAvatar: true });
  assert.equal(partial.ok, false);
  if (!partial.ok) {
    assert.equal(partial.code, "partial");
    assert.deepEqual(partial.pendingPaths, [oldPath]);
  }
  assert.equal(state.updates.length, 1);
});
