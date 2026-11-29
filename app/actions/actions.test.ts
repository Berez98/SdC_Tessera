import assert from "node:assert/strict";
import { beforeEach, mock, test } from "node:test";

class RedirectSignal extends Error {
  path: string;
  constructor(path: string) {
    super("Redirect");
    this.path = path;
  }
}

const state: {
  user: { id: string } | null;
  role: string | null;
  profileError: { code: string } | null;
  createError: { code: string } | null;
  insertError: { code: string } | null;
  rollbackError: { code: string } | null;
  signInError: { code: string; status: number } | null;
  signOutError: { code: string; status: number } | null;
} = {
  user: { id: "existing-admin" }, role: "admin", profileError: null,
  createError: null, insertError: null, rollbackError: null,
  signInError: null, signOutError: null,
};
const created: unknown[] = [];
const inserted: unknown[] = [];
const deleted: string[] = [];
const invalidated: string[] = [];
const modes: string[] = [];
let adminClients = 0;
let logoutScope = "";

mock.module(new URL("../../lib/supabase/server.ts", import.meta.url).href, {
  exports: {
    createClient: async (mode = "read-only") => {
      modes.push(mode);
      return {
        auth: {
          getUser: async () => ({ data: { user: state.user }, error: null }),
          signInWithPassword: async () => ({ error: state.signInError }),
          signOut: async ({ scope }: { scope: string }) => {
            logoutScope = scope;
            return { error: state.signOutError };
          },
        },
        from: () => ({
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: state.role ? {
                  id: state.user?.id, username: "existing_admin", display_name: "Admin",
                  role: state.role, created_at: "2026-11-29T00:00:00Z",
                } : null,
                error: state.profileError,
              }),
            }),
          }),
        }),
      };
    },
  },
});
mock.module(new URL("../../lib/supabase/admin.ts", import.meta.url).href, {
  exports: {
    createAdminClient: () => {
      adminClients++;
      return {
        auth: { admin: {
          createUser: async (input: unknown) => {
            created.push(input);
            return { data: { user: state.createError ? null : { id: "new-auth-id" } }, error: state.createError };
          },
          deleteUser: async (id: string) => {
            deleted.push(id);
            return { error: state.rollbackError };
          },
        } },
        from: () => ({
          insert: async (input: unknown) => {
            inserted.push(input);
            return { error: state.insertError };
          },
        }),
      };
    },
  },
});
mock.module("next/navigation.js", { exports: {
  redirect: (path: string) => { throw new RedirectSignal(path); },
} });
mock.module("next/cache.js", { exports: {
  revalidatePath: (path: string) => invalidated.push(path),
} });

const { createUserAsAdmin } = await import("./admin.ts");
const { signIn, signOut } = await import("./auth.ts");
const { requireAdmin } = await import("../../lib/auth/session.ts");
const input = {
  email: "new@example.test", password: " test-password ", username: "new_user",
  displayName: "New User", role: "user",
};

beforeEach(() => {
  Object.assign(state, {
    user: { id: "existing-admin" }, role: "admin", profileError: null,
    createError: null, insertError: null, rollbackError: null,
    signInError: null, signOutError: null,
  });
  for (const values of [created, inserted, deleted, invalidated, modes]) values.length = 0;
  adminClients = 0;
  logoutScope = "";
});

test("anonymous, non-admin, missing/invalid profile and DB failure cannot provision", async (t) => {
  t.mock.method(console, "error", () => {});
  for (const role of [null, "user", "owner"]) {
    state.role = role;
    assert.equal((await createUserAsAdmin({ ...input, role: "admin" })).ok, false);
  }
  state.role = "admin";
  state.user = null;
  assert.equal((await createUserAsAdmin(input)).ok, false);
  state.user = { id: "existing-admin" };
  state.profileError = { code: "db_unavailable" };
  assert.equal((await createUserAsAdmin(input)).ok, false);
  assert.equal(adminClients, 0);
  assert.equal(created.length, 0);
});

test("admin role is reread after revocation and invalid input never reaches Auth", async () => {
  assert.equal((await requireAdmin()).ok, true);
  state.role = "user";
  assert.equal((await createUserAsAdmin(input)).ok, false);
  state.role = "admin";
  assert.equal((await createUserAsAdmin({ ...input, password: "short" })).ok, false);
  assert.equal(adminClients, 0);
});

test("successful provisioning confirms email, inserts profile and returns no password", async () => {
  const result = await createUserAsAdmin(input);
  assert.equal(result.ok, true);
  assert.deepEqual(created, [{ email: input.email, password: input.password, email_confirm: true }]);
  assert.deepEqual(inserted, [{
    id: "new-auth-id", username: input.username, display_name: input.displayName, role: "user",
  }]);
  assert.deepEqual(invalidated, ["/admin/users"]);
  assert.deepEqual(deleted, []);
  assert.ok(!JSON.stringify(result).includes(input.password));
});

test("insert failure rolls back only the new account; Auth failure never deletes existing users", async (t) => {
  t.mock.method(console, "error", () => {});
  state.insertError = { code: "23505" };
  const result = await createUserAsAdmin(input);
  assert.equal(result.ok, false);
  assert.deepEqual(deleted, ["new-auth-id"]);
  assert.deepEqual(invalidated, []);
  deleted.length = 0;
  inserted.length = 0;
  state.createError = { code: "email_exists" };
  assert.equal((await createUserAsAdmin(input)).ok, false);
  assert.deepEqual(deleted, []);
  assert.deepEqual(inserted, []);
});

test("failed rollback exposes intervention, logs orphan id but not credentials", async (t) => {
  const log = t.mock.method(console, "error", () => {});
  state.insertError = { code: "23505" };
  state.rollbackError = { code: "provider_unavailable" };
  const result = await createUserAsAdmin(input);
  assert.ok(!result.ok);
  assert.equal(result.code, "rollback");
  const logged = JSON.stringify(log.mock.calls.map((call) => call.arguments));
  assert.ok(logged.includes("new-auth-id"));
  assert.ok(!logged.includes(input.password));
  assert.ok(!logged.includes(input.email));
});

test("login/logout use writable cookies and redirect only after provider success", async (t) => {
  t.mock.method(console, "error", () => {});
  state.signInError = { code: "invalid_credentials", status: 400 };
  assert.equal((await signIn(input.email, input.password)).ok, false);
  state.signInError = null;
  await assert.rejects(signIn(input.email, input.password),
    (error: unknown) => error instanceof RedirectSignal && error.path === "/");
  state.signOutError = { code: "provider_unavailable", status: 500 };
  assert.equal((await signOut()).ok, false);
  state.signOutError = null;
  await assert.rejects(signOut(),
    (error: unknown) => error instanceof RedirectSignal && error.path === "/login");
  assert.ok(modes.every((mode) => mode === "read-write"));
  assert.equal(logoutScope, "local");
});
