import assert from "node:assert/strict";
import { createServerClient } from "@supabase/ssr";
import {
  url, publicKey, secretKey, request, expectSuccess, createTestUser, cleanupTestUsers,
} from "./supabase-test-helpers.mjs";

const createdIds = [];
let primaryError;

function expectDenied(response, operation) {
  assert.ok(
    response.status === 401 || response.status === 403,
    `${operation}: expected denied (401/403), received HTTP ${response.status}`,
  );
}

async function signIn(user) {
  const cookies = new Map();
  const client = createServerClient(url, publicKey, {
    cookies: {
      getAll: () => [...cookies].map(([name, value]) => ({ name, value })),
      setAll: (values) => {
        for (const { name, value } of values) cookies.set(name, value);
      },
    },
  });
  const { data, error } = await client.auth.signInWithPassword({
    email: user.email,
    password: user.password,
  });
  if (error || !data.session) {
    throw new Error(`Temporary test login failed: ${error?.code ?? "missing_session"}`);
  }
  return { id: user.id, token: data.session.access_token };
}

try {
  const ownerUser = await createTestUser("user", createdIds, "Push owner");
  const otherUser = await createTestUser("user", createdIds, "Push other");
  const owner = await signIn(ownerUser);
  const other = await signIn(otherUser);

  const endpoint = `https://push.example/rls-${Date.now()}-${Math.random().toString(16).slice(2)}`;

  // Owner inserts own subscription
  expectSuccess(await request(
    publicKey,
    "/rest/v1/push_subscriptions",
    "POST",
    {
      user_id: owner.id,
      endpoint,
      p256dh: "p256dh_initial",
      auth: "auth_initial",
      user_agent: "TestBrowser/1.0",
    },
    owner.token,
  ), "Owner inserts own push subscription");

  // Owner reads own subscription
  const ownerRows = expectSuccess(await request(
    publicKey,
    `/rest/v1/push_subscriptions?endpoint=eq.${encodeURIComponent(endpoint)}&select=id,user_id,endpoint,p256dh,auth,user_agent`,
    "GET",
    undefined,
    owner.token,
  ), "Owner reads own push subscription");
  assert.equal(ownerRows.length, 1);
  assert.equal(ownerRows[0].user_id, owner.id);
  assert.equal(ownerRows[0].p256dh, "p256dh_initial");

  // Owner updates own subscription keys
  expectSuccess(await request(
    publicKey,
    `/rest/v1/push_subscriptions?endpoint=eq.${encodeURIComponent(endpoint)}`,
    "PATCH",
    { p256dh: "p256dh_updated" },
    owner.token,
  ), "Owner updates own push subscription");

  // Trigger prevents changing user_id
  expectDenied(await request(
    publicKey,
    `/rest/v1/push_subscriptions?endpoint=eq.${encodeURIComponent(endpoint)}`,
    "PATCH",
    { user_id: other.id },
    owner.token,
  ), "Owner cannot reassign user_id");

  // Other member cannot read owner's subscription
  const otherRows = expectSuccess(await request(
    publicKey,
    `/rest/v1/push_subscriptions?endpoint=eq.${encodeURIComponent(endpoint)}&select=id`,
    "GET",
    undefined,
    other.token,
  ), "Other member queries owner subscription");
  assert.deepEqual(otherRows, []);

  // Other member cannot update or delete owner's subscription
  await request(
    publicKey,
    `/rest/v1/push_subscriptions?endpoint=eq.${encodeURIComponent(endpoint)}`,
    "PATCH",
    { p256dh: "hijacked" },
    other.token,
  );
  await request(
    publicKey,
    `/rest/v1/push_subscriptions?endpoint=eq.${encodeURIComponent(endpoint)}`,
    "DELETE",
    undefined,
    other.token,
  );

  const afterOther = expectSuccess(await request(
    publicKey,
    `/rest/v1/push_subscriptions?endpoint=eq.${encodeURIComponent(endpoint)}&select=p256dh`,
    "GET",
    undefined,
    owner.token,
  ), "Verify owner subscription unchanged after other member attempts");
  assert.equal(afterOther.length, 1);
  assert.equal(afterOther[0].p256dh, "p256dh_updated");

  // Other member cannot insert with owner's user_id
  expectDenied(await request(
    publicKey,
    "/rest/v1/push_subscriptions",
    "POST",
    {
      user_id: owner.id,
      endpoint: `${endpoint}-forged`,
      p256dh: "p256dh_f",
      auth: "auth_f",
    },
    other.token,
  ), "Other member cannot insert for owner");

  // Anonymous access denied
  expectDenied(await request(
    publicKey,
    "/rest/v1/push_subscriptions?select=id&limit=1",
    "GET",
  ), "Anonymous read on push_subscriptions");
  expectDenied(await request(
    publicKey,
    "/rest/v1/push_subscriptions",
    "POST",
    {
      user_id: owner.id,
      endpoint: `${endpoint}-anon`,
      p256dh: "p256dh_a",
      auth: "auth_a",
    },
  ), "Anonymous insert on push_subscriptions");

  // Owner deletes own subscription, then inserts another to test cascade on user delete
  expectSuccess(await request(
    publicKey,
    `/rest/v1/push_subscriptions?endpoint=eq.${encodeURIComponent(endpoint)}`,
    "DELETE",
    undefined,
    owner.token,
  ), "Owner deletes own push subscription");

  const afterDelete = expectSuccess(await request(
    publicKey,
    `/rest/v1/push_subscriptions?endpoint=eq.${encodeURIComponent(endpoint)}&select=id`,
    "GET",
    undefined,
    owner.token,
  ), "Verify owner subscription deleted");
  assert.deepEqual(afterDelete, []);

  expectSuccess(await request(
    publicKey,
    "/rest/v1/push_subscriptions",
    "POST",
    {
      user_id: owner.id,
      endpoint: `${endpoint}-cascade`,
      p256dh: "p256dh_c",
      auth: "auth_c",
    },
    owner.token,
  ), "Owner inserts subscription for cascade test");

  // Delete auth user and verify cascade deletion of push_subscriptions
  expectSuccess(await request(
    secretKey,
    `/auth/v1/admin/users/${owner.id}`,
    "DELETE",
  ), "Delete owner auth user");
  const idx = createdIds.indexOf(owner.id);
  if (idx !== -1) createdIds.splice(idx, 1);

  const afterCascade = expectSuccess(await request(
    secretKey,
    `/rest/v1/push_subscriptions?user_id=eq.${owner.id}&select=id`,
    "GET",
  ), "Verify push_subscriptions cascade deleted");
  assert.deepEqual(afterCascade, []);
} catch (error) {
  primaryError = error;
} finally {
  const userCleanupErrors = await cleanupTestUsers(createdIds);
  if (primaryError || userCleanupErrors.length) {
    for (const error of [primaryError, ...userCleanupErrors].filter(Boolean)) {
      console.error(error);
    }
    process.exitCode = 1;
  } else {
    console.log("push-rls: REST matrix passed; temporary accounts removed");
  }
}
