import assert from "node:assert/strict";
import { beforeEach, mock, test } from "node:test";
import type { ProfileResult } from "../../lib/auth/session.ts";
import type { ActionFailure } from "../../lib/auth/types.ts";

const adminId = "00000000-0000-4000-8000-000000000001";
const targetId = "00000000-0000-4000-8000-000000000002";
const thirdId = "00000000-0000-4000-8000-000000000003";
const currentPassword = "current-password";
const newPassword = "brand-new-password";
const changeInput = {
  currentPassword,
  newPassword,
  confirmPassword: newPassword,
};
const adminInput = { newPassword, confirmPassword: newPassword };

const state = {
  identity: null as ProfileResult | null,
  modes: [] as string[],
  adminClients: 0,
  verifyCalls: [] as Array<{ email: unknown; password: unknown }>,
  verifyUser: { id: adminId } as { id: string } | null,
  verifyError: null as { code: string; status?: number } | null,
  updateCalls: [] as unknown[],
  updateError: null as { code: string; status?: number } | null,
  profile: { id: targetId, username: "target", role: "user", avatar_path: null } as Record<string, unknown> | null,
  profileError: null as { code: string } | null,
  updateUserByIdCalls: [] as Array<[string, unknown]>,
  updateUserByIdError: null as { code: string; status?: number } | null,
  invalidated: [] as string[],
};

function makeIdentity(id: string, role: "admin" | "user", email?: string): ProfileResult {
  return {
    ok: true,
    user: {
      id, aud: "authenticated", app_metadata: {}, user_metadata: {},
      created_at: "2026-01-01T00:00:00Z",
      ...(email ? { email } : {}),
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
mock.module(new URL("../../lib/supabase/server.ts", import.meta.url).href, {
  exports: {
    createClient: async (mode = "read-only") => {
      state.modes.push(mode);
      return {
        auth: {
          signInWithPassword: async (credentials: { email: unknown; password: unknown }) => {
            state.verifyCalls.push(credentials);
            return { data: { user: state.verifyUser }, error: state.verifyError };
          },
          updateUser: async (attributes: unknown) => {
            state.updateCalls.push(attributes);
            return { data: { user: {} }, error: state.updateError };
          },
        },
        from: (table: string) => {
          assert.equal(table, "profiles");
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({ data: state.profile, error: state.profileError }),
              }),
            }),
          };
        },
      };
    },
  },
});
mock.module(new URL("../../lib/supabase/admin.ts", import.meta.url).href, {
  exports: {
    createAdminClient: () => {
      state.adminClients++;
      return {
        auth: {
          admin: {
            updateUserById: async (uid: string, attributes: unknown) => {
              state.updateUserByIdCalls.push([uid, attributes]);
              return { data: { user: {} }, error: state.updateUserByIdError };
            },
          },
        },
      };
    },
  },
});
mock.module("next/navigation.js", { exports: {
  redirect: () => {
    throw new Error("Redirect must not be reached by password actions");
  },
} });
mock.module("next/cache.js", {
  exports: { revalidatePath: (path: string) => state.invalidated.push(path) },
});

const { changeOwnPassword } = await import("./auth.ts");
const { updateUserPasswordAsAdmin } = await import("./admin.ts");

function loggedJson(log: { mock: { calls: Array<{ arguments: unknown[] }> } }) {
  return JSON.stringify(log.mock.calls.map((call) => call.arguments));
}

const guardFailures: ActionFailure[] = [
  { ok: false, code: "unauthenticated", message: "Accedi per continuare." },
  { ok: false, code: "profile_missing", message: "Profilo non configurato." },
  { ok: false, code: "database", message: "Impossibile caricare il profilo. Riprova." },
];

beforeEach(() => {
  Object.assign(state, {
    identity: makeIdentity(adminId, "user", "member@example.test"),
    verifyUser: { id: adminId },
    verifyError: null,
    updateError: null,
    profile: { id: targetId, username: "target", role: "user", avatar_path: null },
    profileError: null,
    updateUserByIdError: null,
  });
  state.modes.length = 0;
  state.adminClients = 0;
  state.verifyCalls.length = 0;
  state.updateCalls.length = 0;
  state.updateUserByIdCalls.length = 0;
  state.invalidated.length = 0;
});

test("guards refuse the own change before contacting the provider", async () => {
  for (const identity of guardFailures) {
    state.identity = identity;
    const result = await changeOwnPassword(changeInput);
    assert.equal(result.ok, false);
    if (!result.ok) assert.equal(result.code, identity.code);
  }
  assert.equal(state.verifyCalls.length, 0);
  assert.equal(state.updateCalls.length, 0);
  assert.equal(state.adminClients, 0);
  assert.equal(state.modes.length, 0);
});

test("invalid input never reaches the provider", async () => {
  state.identity = makeIdentity(adminId, "user", "member@example.test");
  for (const input of [
    null, {}, { currentPassword, newPassword: "short", confirmPassword: "short" },
    { newPassword, confirmPassword: newPassword },
    { ...changeInput, confirmPassword: "different-password" },
    { ...changeInput, newPassword: currentPassword, confirmPassword: currentPassword },
  ]) {
    const result = await changeOwnPassword(input);
    assert.equal(result.ok, false);
    if (!result.ok) assert.equal(result.code, "validation");
  }
  assert.equal(state.verifyCalls.length, 0);
  assert.equal(state.updateCalls.length, 0);
  assert.equal(state.modes.length, 0);
});

test("a wrong current password is reported on the field without any update", async (t) => {
  const log = t.mock.method(console, "error", () => {});
  state.verifyError = { code: "invalid_credentials", status: 400 };
  const result = await changeOwnPassword(changeInput);
  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.equal(result.code, "auth");
    assert.equal(result.message, "Password attuale non corretta.");
    assert.equal(result.fieldErrors?.currentPassword, "Password attuale non corretta.");
  }
  assert.equal(state.verifyCalls.length, 1);
  assert.equal(state.updateCalls.length, 0);
  assert.ok(!loggedJson(log).includes(currentPassword));
  assert.ok(!loggedJson(log).includes(newPassword));
});

test("other provider failures never claim a wrong current password", async (t) => {
  const log = t.mock.method(console, "error", () => {});
  state.verifyError = { code: "request_timeout", status: 500 };
  const failed = await changeOwnPassword(changeInput);
  assert.equal(failed.ok, false);
  if (!failed.ok) {
    assert.equal(failed.message, "Impossibile verificare la password attuale. Riprova.");
    assert.equal(failed.fieldErrors, undefined);
  }
  state.verifyError = { code: "over_request_rate_limit", status: 429 };
  const limited = await changeOwnPassword(changeInput);
  assert.equal(limited.ok, false);
  if (!limited.ok) assert.equal(limited.message, "Troppi tentativi: riprova tra qualche minuto.");
  assert.equal(state.updateCalls.length, 0);
  assert.ok(!loggedJson(log).includes(currentPassword));
});

test("a verification that returns another user refuses without updating", async (t) => {
  t.mock.method(console, "error", () => {});
  state.verifyUser = { id: thirdId };
  const result = await changeOwnPassword(changeInput);
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.message, "Impossibile verificare la password attuale. Riprova.");
  assert.equal(state.updateCalls.length, 0);
});

test("an account without email is refused before verification", async (t) => {
  t.mock.method(console, "error", () => {});
  state.identity = makeIdentity(adminId, "user");
  const result = await changeOwnPassword(changeInput);
  assert.equal(result.ok, false);
  assert.equal(state.verifyCalls.length, 0);
  assert.equal(state.updateCalls.length, 0);
});

test("a successful change verifies with the session email and ignores foreign fields", async (t) => {
  const log = t.mock.method(console, "error", () => {});
  state.identity = makeIdentity(adminId, "user", "member@example.test");
  const result = await changeOwnPassword({
    ...changeInput,
    email: "other@example.test",
    id: thirdId,
  });
  assert.ok(result.ok && result.message === "Password aggiornata.");
  assert.deepEqual(state.verifyCalls, [{ email: "member@example.test", password: currentPassword }]);
  assert.deepEqual(state.updateCalls, [{ password: newPassword, current_password: currentPassword }]);
  assert.ok(state.modes.every((mode) => mode === "read-write"));
  assert.ok(!JSON.stringify(result).includes(currentPassword));
  assert.ok(!JSON.stringify(result).includes(newPassword));
  assert.ok(!loggedJson(log).includes(currentPassword));
  assert.ok(!loggedJson(log).includes(newPassword));
});

test("a rejected new password is an error on the field without confirmation", async (t) => {
  const log = t.mock.method(console, "error", () => {});
  for (const code of ["same_password", "weak_password", "validation_failed"]) {
    state.updateError = { code, status: 422 };
    const result = await changeOwnPassword(changeInput);
    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.equal(result.code, "validation");
      assert.equal(result.message, "La nuova password non soddisfa i requisiti di sicurezza. Scegli un'altra password.");
      assert.equal(result.fieldErrors?.newPassword, result.message);
    }
    state.updateError = null;
  }
  assert.ok(!loggedJson(log).includes(newPassword));
});

test("update failures map to actionable outcomes without fake success", async (t) => {
  const log = t.mock.method(console, "error", () => {});
  state.updateError = { code: "reauthentication_needed", status: 403 };
  const reauth = await changeOwnPassword(changeInput);
  assert.equal(reauth.ok, false);
  if (!reauth.ok) assert.equal(reauth.message, "Esci, rientra e riprova a cambiare la password.");

  state.updateError = { code: "session_expired", status: 401 };
  const expired = await changeOwnPassword(changeInput);
  assert.equal(expired.ok, false);
  if (!expired.ok) assert.equal(expired.code, "unauthenticated");

  state.updateError = { code: "unexpected_failure", status: 500 };
  const failed = await changeOwnPassword(changeInput);
  assert.equal(failed.ok, false);
  if (!failed.ok) assert.equal(failed.message, "Impossibile aggiornare la password. Riprova.");
  assert.ok(!loggedJson(log).includes(newPassword));
});

test("anonymous, members and revoked admins are rejected before any lookup", async () => {
  for (const identity of [...guardFailures, makeIdentity(thirdId, "user", "other@example.test")]) {
    state.identity = identity;
    const result = await updateUserPasswordAsAdmin(targetId, adminInput);
    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.equal(identity.ok ? "forbidden" : identity.code, result.code);
    }
  }
  assert.equal(state.modes.length, 0);
  assert.equal(state.updateUserByIdCalls.length, 0);
  assert.equal(state.adminClients, 0);
});

test("invalid UUID, invalid input and missing targets never use the service client", async (t) => {
  t.mock.method(console, "error", () => {});
  state.identity = makeIdentity(adminId, "admin", "admin@example.test");

  const invalidId = await updateUserPasswordAsAdmin("not-a-uuid", adminInput);
  assert.equal(invalidId.ok, false);
  if (!invalidId.ok) assert.equal(invalidId.code, "validation");
  assert.equal(state.modes.length, 0);

  for (const input of [
    null, {}, { newPassword: "short", confirmPassword: "short" },
    { newPassword, confirmPassword: "different" },
  ]) {
    const result = await updateUserPasswordAsAdmin(targetId, input);
    assert.equal(result.ok, false);
    if (!result.ok) assert.equal(result.code, "validation");
  }
  assert.equal(state.modes.length, 0);

  state.profile = null;
  const missing = await updateUserPasswordAsAdmin(targetId, adminInput);
  assert.equal(missing.ok, false);
  if (!missing.ok) {
    assert.equal(missing.code, "not_found");
    assert.equal(missing.message, "L'utente non esiste piu.");
  }

  state.profile = { id: targetId, username: "target", role: "user", avatar_path: null };
  state.profileError = { code: "database_unavailable" };
  const failed = await updateUserPasswordAsAdmin(targetId, adminInput);
  assert.equal(failed.ok, false);
  if (!failed.ok) assert.equal(failed.code, "database");
  assert.equal(state.adminClients, 0);
  assert.equal(state.updateUserByIdCalls.length, 0);
});

test("a successful reset reads the target with the cookie client and sends only the password", async (t) => {
  const log = t.mock.method(console, "error", () => {});
  state.identity = makeIdentity(adminId, "admin", "admin@example.test");
  const result = await updateUserPasswordAsAdmin(targetId, {
    ...adminInput,
    currentPassword: "irrelevant",
    email: "other@example.test",
  });
  assert.ok(result.ok && result.message === "Password aggiornata.");
  assert.deepEqual(state.updateUserByIdCalls, [[targetId, { password: newPassword }]]);
  assert.deepEqual(state.modes, ["read-only"]);
  assert.equal(state.adminClients, 1);
  assert.deepEqual(state.invalidated, []);
  assert.ok(!JSON.stringify(result).includes(newPassword));
  assert.ok(!loggedJson(log).includes(newPassword));
});

test("provider rejections map to explicit outcomes without fake success", async (t) => {
  const log = t.mock.method(console, "error", () => {});
  state.identity = makeIdentity(adminId, "admin", "admin@example.test");

  state.updateUserByIdError = { code: "user_not_found", status: 404 };
  const missing = await updateUserPasswordAsAdmin(targetId, adminInput);
  assert.equal(missing.ok, false);
  if (!missing.ok) {
    assert.equal(missing.code, "not_found");
    assert.equal(missing.message, "L'account di accesso di questo utente non esiste piu.");
  }

  for (const code of ["weak_password", "validation_failed"]) {
    state.updateUserByIdError = { code, status: 422 };
    const rejected = await updateUserPasswordAsAdmin(targetId, adminInput);
    assert.equal(rejected.ok, false);
    if (!rejected.ok) {
      assert.equal(rejected.code, "validation");
      assert.equal(rejected.fieldErrors?.newPassword, "La nuova password non soddisfa i requisiti di sicurezza. Scegli un'altra password.");
    }
  }

  state.updateUserByIdError = { code: "unexpected_failure", status: 500 };
  const failed = await updateUserPasswordAsAdmin(targetId, adminInput);
  assert.equal(failed.ok, false);
  if (!failed.ok) assert.equal(failed.message, "Impossibile aggiornare la password. Riprova.");
  const logged = loggedJson(log);
  assert.ok(logged.includes(targetId));
  assert.ok(!logged.includes(newPassword));
});
