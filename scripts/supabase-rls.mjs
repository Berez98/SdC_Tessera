import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { createServerClient } from "@supabase/ssr";
import {
  url, publicKey, secretKey, request, expectSuccess, createTestUser, cleanupTestUsers,
} from "./supabase-test-helpers.mjs";

const createdIds = [];
const identities = {};

function expectDenied(response, operation) {
  assert.ok(response.status === 401 || response.status === 403,
    `${operation}: expected denied, received HTTP ${response.status}`);
}

async function readProfile(id) {
  const rows = expectSuccess(
    await request(secretKey, `/rest/v1/profiles?id=eq.${id}`), "Read persisted profile",
  );
  assert.ok(Array.isArray(rows) && rows.length === 1, "Expected persisted profile");
  return rows[0];
}

let primaryError;
try {
  const signup = await request(publicKey, "/auth/v1/signup", "POST", {
    email: `signup_${randomUUID()}@auth-roles-test.invalid`,
    password: randomBytes(32).toString("base64url"),
  });
  if (signup.status >= 200 && signup.status < 300) {
    const id = signup.data?.id ?? signup.data?.user?.id;
    if (typeof id === "string") createdIds.push(id);
    throw new Error("La registrazione pubblica e ancora consentita.");
  }
  assert.equal(signup.data?.error_code, "signup_disabled",
    "Public signup must be refused specifically because signup is disabled");
  console.log("Signup pubblico disabilitato: API Auth confermata.");

  for (const name of ["admin", "user", "other", "missing"]) {
    const user = await createTestUser(
      name === "admin" ? "admin" : name === "missing" ? null : "user", createdIds, name,
    );
    const cookies = new Map();
    const client = createServerClient(url, publicKey, {
      cookies: {
        getAll: () => [...cookies].map(([name, value]) => ({ name, value })),
        setAll: (values) => {
          for (const { name, value } of values) cookies.set(name, value);
        },
      },
    });
    const { data, error } = await client.auth.signInWithPassword({ email: user.email, password: user.password });
    if (error) throw new Error(`Login temporary user: ${error.code}`);
    const session = data.session;
    assert.ok(session, "Login must return a session");
    assert.equal(typeof session.access_token, "string", "Login must return a token");
    identities[name] = { id: user.id, token: session.access_token, cookies };
  }

  const { admin, user, other, missing } = identities;
  const rows = expectSuccess(await request(
    publicKey, `/rest/v1/profiles?id=in.(${admin.id},${user.id},${other.id})`,
    "GET", undefined, user.token,
  ), "Authenticated SELECT");
  assert.equal(rows.length, 3, "Authenticated users can read other profiles");

  expectSuccess(await request(publicKey, `/rest/v1/profiles?id=eq.${user.id}`,
    "PATCH", { display_name: "Owner update", role: "user" }, user.token),
  "Own update with unchanged role");
  assert.equal((await readProfile(user.id)).display_name, "Owner update");

  const unauthorized = expectSuccess(await request(
    publicKey, `/rest/v1/profiles?id=eq.${other.id}`, "PATCH",
    { display_name: "Unauthorized" }, user.token,
  ), "RLS-filtered update");
  assert.deepEqual(unauthorized, [], "Another user's row must be filtered out");
  assert.equal((await readProfile(other.id)).display_name, "other");

  expectDenied(await request(publicKey, `/rest/v1/profiles?id=eq.${user.id}`,
    "PATCH", { role: "admin", display_name: "Escalated" }, user.token),
  "Role escalation");
  const persistedUser = await readProfile(user.id);
  assert.equal(persistedUser.role, "user");
  assert.equal(persistedUser.display_name, "Owner update");
  expectDenied(await request(publicKey, `/rest/v1/profiles?id=eq.${user.id}`,
    "PATCH", { id: missing.id }, user.token), "Moving profile id");

  expectSuccess(await request(publicKey, `/rest/v1/profiles?id=eq.${other.id}`,
    "PATCH", { role: "admin", display_name: "Admin update" }, admin.token),
  "Admin update");
  assert.equal((await readProfile(other.id)).role, "admin");

  for (const identity of [user, admin, missing]) {
    expectDenied(await request(publicKey, "/rest/v1/profiles", "POST", {
      id: missing.id, username: "must_not_insert", display_name: "Forbidden",
    }, identity.token), "Client INSERT");
    expectDenied(await request(publicKey, `/rest/v1/profiles?id=eq.${user.id}`,
      "DELETE", undefined, identity.token), "Client DELETE");
  }
  expectDenied(await request(publicKey, "/rest/v1/profiles"), "Anonymous SELECT");
  expectDenied(await request(publicKey, `/rest/v1/profiles?id=eq.${user.id}`,
    "PATCH", { role: "admin" }), "Anonymous UPDATE");
  expectDenied(await request(publicKey, `/rest/v1/profiles?id=eq.${user.id}`,
    "DELETE"), "Anonymous DELETE");
  await readProfile(user.id);
  console.log("REST: SELECT/UPDATE, admin, escalation, id, INSERT/DELETE e anonimo verificati.");

  if (process.env.LOCAL_TEST_URL) {
    const base = new URL(process.env.LOCAL_TEST_URL);
    assert.ok(["127.0.0.1", "localhost"].includes(base.hostname),
      "Session cookies must only be sent to a local test server");
    const appRequest = (path, cookies = new Map()) => fetch(new URL(path, base), {
      redirect: "manual",
      headers: { Cookie: [...cookies].map(([name, value]) => `${name}=${value}`).join("; ") },
      signal: AbortSignal.timeout(60_000),
    });
    const expectRedirect = async (path, target, cookies) => {
      const response = await appRequest(path, cookies);
      assert.equal(response.status, 307, `Redirect ${path}`);
      assert.equal(new URL(response.headers.get("location"), base).pathname, target);
      return response;
    };
    await expectRedirect("/", "/login");
    await expectRedirect("/private.with.dot", "/login");
    const loginPage = await appRequest("/login");
    assert.ok(loginPage.status === 200 || loginPage.status === 404,
      "Login must not redirect anonymous users");
    const html = await loginPage.text();
    const staticPath = html.match(/src="([^"]*\/_next\/static\/[^"]+\.js)"/)?.[1];
    assert.ok(staticPath, "Login/404 must load actual framework assets");
    assert.equal((await appRequest(staticPath)).status, 200, "Static assets are public");
    await expectRedirect("/login", "/", user.cookies);
    await expectRedirect("/admin", "/", user.cookies);
    await expectRedirect("/admin/users", "/", user.cookies);
    await expectRedirect("/admin/users", "/", missing.cookies);
    assert.notEqual((await appRequest("/admin/users", admin.cookies)).status, 307,
      "Admin is allowed through middleware");
    assert.notEqual((await appRequest("/administrator", user.cookies)).status, 307,
      "Administrator is not an admin route");

    const tokenName = `sb-${new URL(url).hostname.split(".")[0]}-auth-token`;
    const parts = [...user.cookies].filter(([name]) =>
      name === tokenName || name.startsWith(`${tokenName}.`));
    parts.sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true }));
    const encoded = parts.map(([, value]) => value).join("");
    assert.ok(encoded.startsWith("base64-"), "Expected SSR cookie encoding");
    const storedSession = JSON.parse(Buffer.from(encoded.slice(7), "base64url").toString());
    storedSession.expires_at = Math.floor(Date.now() / 1000) - 60;
    const expired = `base64-${Buffer.from(JSON.stringify(storedSession)).toString("base64url")}`;
    assert.equal(expired.length, encoded.length, "Only the timestamp is changed");
    const expiredCookies = new Map(user.cookies);
    let offset = 0;
    for (const [name, value] of parts) {
      expiredCookies.set(name, expired.slice(offset, offset + value.length));
      offset += value.length;
    }
    const refreshed = await expectRedirect("/login", "/", expiredCookies);
    assert.ok(refreshed.headers.getSetCookie().length > 0, "Refresh cookies survive redirect");
    assert.match(refreshed.headers.get("cache-control"), /no-store/,
      "Refreshed session must not be cached");
    storedSession.refresh_token = "invalid-test-refresh-token";
    const invalidSession = `base64-${Buffer.from(JSON.stringify(storedSession)).toString("base64url")}`;
    const invalidCookies = new Map(user.cookies);
    for (const [name] of parts) invalidCookies.delete(name);
    invalidCookies.set(tokenName, invalidSession);
    await expectRedirect("/", "/login", invalidCookies);
    console.log("Middleware: redirect, ruoli, profilo mancante, asset e session refresh reali verificati.");
  }
} catch (error) {
  primaryError = error;
} finally {
  const cleanupErrors = await cleanupTestUsers(createdIds);
  if (primaryError || cleanupErrors.length) {
    for (const error of [primaryError, ...cleanupErrors].filter(Boolean)) {
      console.error(error instanceof Error ? error.message : error);
    }
    process.exitCode = 1;
  } else {
    console.log("Cleanup completato: utenti temporanei e profili eliminati.");
  }
}
