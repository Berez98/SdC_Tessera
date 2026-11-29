import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";

export const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
export const publicKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
export const secretKey = process.env.SUPABASE_SECRET_KEY;
if (!url || !publicKey?.startsWith("sb_publishable_") || !secretKey?.startsWith("sb_secret_")) {
  throw new Error("Configurare URL, chiave publishable e chiave secret in .env.local.");
}

export async function request(key, path, method = "GET", body, token) {
  const headers = { apikey: key, "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (path.startsWith("/rest/")) headers.Prefer = "return=representation";
  const response = await fetch(new URL(path, url), {
    method, headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    redirect: "error", signal: AbortSignal.timeout(60_000),
  });
  const text = await response.text();
  return { status: response.status, data: text ? JSON.parse(text) : null };
}

export function expectSuccess(response, operation) {
  assert.ok(response.status >= 200 && response.status < 300,
    `${operation}: HTTP ${response.status}`);
  return response.data;
}

export async function createTestUser(role, createdIds, displayName = role ?? "missing") {
  const email = `test_${randomUUID()}@auth-roles-test.invalid`;
  const password = randomBytes(32).toString("base64url");
  const username = `test_${randomUUID().replaceAll("-", "").slice(0, 20)}`;
  const user = expectSuccess(await request(secretKey, "/auth/v1/admin/users", "POST", {
    email, password, email_confirm: true,
  }), "Create temporary Auth user");
  assert.equal(typeof user.id, "string", "Auth creation must return the new id");
  createdIds.push(user.id);
  if (role !== null) {
    expectSuccess(await request(secretKey, "/rest/v1/profiles", "POST", {
      id: user.id, username, display_name: displayName, role,
    }), "Insert temporary profile");
  }
  return { id: user.id, email, password, username, displayName };
}

export async function discoverTestIds(emails) {
  const ids = [];
  for (let page = 1; page <= 100; page++) {
    const data = expectSuccess(
      await request(secretKey, `/auth/v1/admin/users?page=${page}&per_page=100`),
      "Find only accounts attempted by this test",
    );
    assert.ok(Array.isArray(data.users), "Auth list response must contain users");
    for (const user of data.users) {
      if (emails.has(user.email)) ids.push(user.id);
    }
    if (data.users.length < 100) return ids;
  }
  throw new Error("Test account discovery exceeded 100 pages; cleanup requires verification.");
}

export async function cleanupTestUsers(ids) {
  const results = await Promise.allSettled([...new Set(ids)].map(async (id) => {
    expectSuccess(await request(secretKey, `/auth/v1/admin/users/${id}`, "DELETE"),
      `Cleanup Auth id ${id}`);
    const profiles = expectSuccess(
      await request(secretKey, `/rest/v1/profiles?id=eq.${id}`), "Verify cascade",
    );
    assert.deepEqual(profiles, [], `Profile must cascade on Auth deletion: ${id}`);
  }));
  return results.filter((result) => result.status === "rejected").map((result) => result.reason);
}
