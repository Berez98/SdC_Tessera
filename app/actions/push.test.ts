import assert from "node:assert/strict";
import { beforeEach, mock, test } from "node:test";
import type { ProfileResult } from "../../lib/auth/session.ts";

const userId = "00000000-0000-4000-8000-000000000001";

const memberIdentity: ProfileResult = {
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
  identity: memberIdentity as ProfileResult,
  clientCalls: 0,
  adminCalls: 0,
  operations: [] as string[],
  adminDeleteFilters: [] as Array<{ op: string; col: string; val: unknown }>,
  adminDeleteError: null as { code: string } | null,
  upsertPayload: null as Record<string, unknown> | null,
  upsertOptions: null as Record<string, unknown> | null,
  upsertError: null as { code: string } | null,
  cookieDeleteFilters: [] as Array<{ col: string; val: unknown }>,
  cookieDeleteError: null as { code: string } | null,
  profileUpdatePayload: null as Record<string, unknown> | null,
  profileUpdateId: null as string | null,
  profileUpdateResult: { notify_new_posts: false, notify_new_polls: true, notify_new_notes: true } as
    | { notify_new_posts: boolean; notify_new_polls: boolean; notify_new_notes: boolean }
    | null,
  profileUpdateError: null as { code: string } | null,
  revalidated: [] as string[],
  testPushCalls: [] as Array<{ userId: string; payload: unknown }>,
  testPushResult: { configured: true, sent: 2, failed: 0, removed: 0 },
};

mock.module(new URL("../../lib/auth/session.ts", import.meta.url).href, {
  exports: {
    getCurrentProfile: async () => state.identity,
  },
});

mock.module("next/cache.js", {
  exports: {
    revalidatePath: (path: string) => {
      state.revalidated.push(path);
    },
  },
});

mock.module(new URL("../../lib/push/send-notifications.ts", import.meta.url).href, {
  exports: {
    sendPushToUser: async (uid: string, payload: unknown) => {
      state.testPushCalls.push({ userId: uid, payload });
      return state.testPushResult;
    },
  },
});

mock.module(new URL("../../lib/supabase/admin.ts", import.meta.url).href, {
  exports: {
    createAdminClient: () => {
      state.adminCalls += 1;
      return {
        from: (table: string) => {
          assert.equal(table, "push_subscriptions");
          return {
            delete: () => ({
              eq: (col: string, val: unknown) => {
                state.adminDeleteFilters.push({ op: "eq", col, val });
                return {
                  neq: async (neqCol: string, neqVal: unknown) => {
                    state.operations.push("admin_delete");
                    state.adminDeleteFilters.push({ op: "neq", col: neqCol, val: neqVal });
                    return { error: state.adminDeleteError };
                  },
                };
              },
            }),
          };
        },
      };
    },
  },
});

mock.module(new URL("../../lib/supabase/server.ts", import.meta.url).href, {
  exports: {
    createClient: async () => {
      state.clientCalls += 1;
      return {
        from: (table: string) => {
          if (table === "push_subscriptions") {
            return {
              upsert: async (payload: Record<string, unknown>, options: Record<string, unknown>) => {
                state.operations.push("cookie_upsert");
                state.upsertPayload = payload;
                state.upsertOptions = options;
                return { error: state.upsertError };
              },
              delete: () => ({
                eq: (col1: string, val1: unknown) => {
                  state.cookieDeleteFilters.push({ col: col1, val: val1 });
                  return {
                    eq: async (col2: string, val2: unknown) => {
                      state.cookieDeleteFilters.push({ col: col2, val: val2 });
                      return { error: state.cookieDeleteError };
                    },
                  };
                },
              }),
            };
          }

          if (table === "profiles") {
            return {
              update: (values: Record<string, unknown>) => {
                state.profileUpdatePayload = values;
                return {
                  eq: (_col: string, val: string) => {
                    state.profileUpdateId = val;
                    return {
                      select: () => ({
                        single: async () => ({
                          data: state.profileUpdateResult,
                          error: state.profileUpdateError,
                        }),
                      }),
                    };
                  },
                };
              },
            };
          }

          throw new Error(`Unexpected table: ${table}`);
        },
      };
    },
  },
});

const {
  savePushSubscription,
  removePushSubscription,
  updateNotificationPreferences,
  sendTestPushNotification,
} = await import("./push.ts");

const validInput = {
  endpoint: "https://push.example/device-1",
  p256dh: "BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQ",
  auth: "tBHItJI5svbpez7KI4CCXg",
  userAgent: "TestBrowser/1.0",
};

beforeEach(() => {
  state.identity = memberIdentity;
  state.clientCalls = 0;
  state.adminCalls = 0;
  state.operations = [];
  state.adminDeleteFilters = [];
  state.adminDeleteError = null;
  state.upsertPayload = null;
  state.upsertOptions = null;
  state.upsertError = null;
  state.cookieDeleteFilters = [];
  state.cookieDeleteError = null;
  state.profileUpdatePayload = null;
  state.profileUpdateId = null;
  state.profileUpdateResult = { notify_new_posts: false, notify_new_polls: true, notify_new_notes: false };
  state.profileUpdateError = null;
  state.revalidated = [];
  state.testPushCalls = [];
  state.testPushResult = { configured: true, sent: 2, failed: 0, removed: 0 };
});

test("unauthenticated and missing profile are denied before creating any client", async () => {
  for (const failure of [
    { ok: false, code: "unauthenticated", message: "Devi accedere." },
    { ok: false, code: "profile_missing", message: "Profilo mancante." },
  ] as const) {
    state.identity = failure;
    assert.equal((await savePushSubscription(validInput)).ok, false);
    assert.equal((await removePushSubscription(validInput.endpoint)).ok, false);
    assert.equal(
      (await updateNotificationPreferences({ notifyNewPosts: true, notifyNewPolls: false, notifyNewNotes: true })).ok,
      false,
    );
    assert.equal((await sendTestPushNotification()).ok, false);
  }
  assert.equal(state.clientCalls, 0);
  assert.equal(state.adminCalls, 0);
  assert.equal(state.testPushCalls.length, 0);
});

test("savePushSubscription rejects non-https endpoint without writes", async () => {
  const res = await savePushSubscription({ ...validInput, endpoint: "http://push.example/1" });
  assert.equal(res.ok, false);
  if (!res.ok) assert.equal(res.code, "validation");
  assert.equal(state.clientCalls, 0);
  assert.equal(state.adminCalls, 0);
});

test("savePushSubscription runs admin reassignment delete before cookie upsert with caller user_id", async () => {
  const res = await savePushSubscription({ ...validInput, user_id: "forged-user" });
  assert.deepEqual(res, { ok: true });
  assert.deepEqual(state.operations, ["admin_delete", "cookie_upsert"]);
  assert.deepEqual(state.adminDeleteFilters, [
    { op: "eq", col: "endpoint", val: validInput.endpoint },
    { op: "neq", col: "user_id", val: userId },
  ]);
  assert.deepEqual(state.upsertPayload, {
    user_id: userId,
    endpoint: validInput.endpoint,
    p256dh: validInput.p256dh,
    auth: validInput.auth,
    user_agent: validInput.userAgent,
  });
  assert.deepEqual(state.upsertOptions, { onConflict: "endpoint" });
});

test("savePushSubscription maps database errors without throwing", async (t) => {
  t.mock.method(console, "error", () => {});
  state.upsertError = { code: "23505" };
  const res = await savePushSubscription(validInput);
  assert.equal(res.ok, false);
  if (!res.ok) assert.equal(res.code, "database");
});

test("removePushSubscription filters by both endpoint and caller user_id", async () => {
  const res = await removePushSubscription(validInput.endpoint);
  assert.deepEqual(res, { ok: true });
  assert.deepEqual(state.cookieDeleteFilters, [
    { col: "endpoint", val: validInput.endpoint },
    { col: "user_id", val: userId },
  ]);
});

test("updateNotificationPreferences validates booleans, updates own profile, and revalidates", async () => {
  const bad = await updateNotificationPreferences({ notifyNewPosts: "no", notifyNewPolls: true, notifyNewNotes: true });
  assert.equal(bad.ok, false);
  if (!bad.ok) assert.equal(bad.code, "validation");
  assert.equal(state.clientCalls, 0);

  const ok = await updateNotificationPreferences({ notifyNewPosts: false, notifyNewPolls: true, notifyNewNotes: false });
  assert.deepEqual(ok, { ok: true, notifyNewPosts: false, notifyNewPolls: true, notifyNewNotes: false });
  assert.equal(state.profileUpdateId, userId);
  assert.deepEqual(state.profileUpdatePayload, {
    notify_new_posts: false,
    notify_new_polls: true,
    notify_new_notes: false,
  });
  assert.deepEqual(state.revalidated, ["/settings/profile"]);
});

test("sendTestPushNotification sends only to current user and handles unconfigured env", async () => {
  const ok = await sendTestPushNotification();
  assert.deepEqual(ok, { ok: true, sent: 2, failed: 0 });
  assert.equal(state.testPushCalls.length, 1);
  assert.equal(state.testPushCalls[0].userId, userId);
  assert.deepEqual(state.testPushCalls[0].payload, {
    title: "Riprendiamoci",
    body: "Notifica di prova funzionante.",
    url: "/settings/profile",
    tag: "test-push",
  });

  state.testPushResult = { configured: false, sent: 0, failed: 0, removed: 0 };
  const unconfigured = await sendTestPushNotification();
  assert.equal(unconfigured.ok, false);
  if (!unconfigured.ok) {
    assert.equal(unconfigured.code, "not_configured");
  }
});
