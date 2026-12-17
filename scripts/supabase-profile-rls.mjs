import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { createServerClient } from "@supabase/ssr";
import {
  url, publicKey, secretKey, request, expectSuccess, createTestUser, cleanupTestUsers,
} from "./supabase-test-helpers.mjs";

const createdIds = [];
const uploadedPaths = new Set();
const identities = {};

function expectDenied(response, operation) {
  assert.ok(response.status === 401 || response.status === 403,
    `${operation}: expected denied, received HTTP ${response.status}`);
}

function expectRejected(response, operation) {
  assert.ok(response.status >= 400 && response.status < 500,
    `${operation}: expected a client error, received HTTP ${response.status}`);
}

function expectStorageDenied(response, operation) {
  assert.ok(response.status >= 400 && response.status < 500,
    `${operation}: expected a client authorization error, received HTTP ${response.status}`);
}

async function storageRequest(path, method, token, body, contentType, upsert = false) {
  const headers = { apikey: publicKey };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (contentType) headers["Content-Type"] = contentType;
  if (method === "POST") headers["x-upsert"] = String(upsert);
  const response = await fetch(new URL(`/storage/v1${path}`, url), {
    method,
    headers,
    body,
    redirect: "error",
    signal: AbortSignal.timeout(60_000),
  });
  return response;
}

function webpBytes(size = 4) {
  const bytes = new Uint8Array(size);
  bytes.set([0x52, 0x49, 0x46, 0x46]);
  return bytes;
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
  return { id: user.id, username: user.username, token: data.session.access_token };
}

async function readProfile(id) {
  const rows = expectSuccess(
    await request(secretKey, `/rest/v1/profiles?id=eq.${id}`), "Read persisted profile",
  );
  assert.equal(rows.length, 1, "Expected exactly one persisted profile");
  return rows[0];
}

async function expectAvatarPresent(token, path, present, message) {
  const response = await storageRequest(`/object/avatars/${path}`, "GET", token);
  await response.arrayBuffer();
  assert.equal(response.status === 200, present, message);
}

let primaryError;
try {
  const adminUser = await createTestUser("admin", createdIds, "profile admin");
  const authorUser = await createTestUser("user", createdIds, "profile author");
  const otherUser = await createTestUser("user", createdIds, "profile other");
  const targetUser = await createTestUser("user", createdIds, "profile target");
  identities.admin = await signIn(adminUser);
  identities.author = await signIn(authorUser);
  identities.other = await signIn(otherUser);

  const { admin, author, other } = identities;
  const profiles = expectSuccess(await request(
    publicKey,
    `/rest/v1/profiles?id=in.(${admin.id},${author.id},${other.id})&select=id,theme_color,bio,avatar_path`,
    "GET", undefined, author.token,
  ), "Authenticated profiles SELECT");
  assert.equal(profiles.length, 3, "Authenticated members can read other profiles");
  assert.ok(profiles.every((profile) =>
    profile.theme_color === "slate" && profile.bio === null && profile.avatar_path === null),
  "New profiles receive the default theme without bio or avatar");

  const ownUpdate = expectSuccess(await request(
    publicKey, `/rest/v1/profiles?id=eq.${author.id}&select=display_name,bio,theme_color,updated_at`,
    "PATCH",
    {
      display_name: "Owner update", bio: "Bio of the author", theme_color: "indigo",
      updated_at: "2000-01-01T00:00:00Z",
    },
    author.token,
  ), "Own profile UPDATE");
  assert.equal(ownUpdate.length, 1);
  assert.equal(ownUpdate[0].display_name, "Owner update");
  assert.equal(ownUpdate[0].bio, "Bio of the author");
  assert.equal(ownUpdate[0].theme_color, "indigo");
  assert.ok(Date.parse(ownUpdate[0].updated_at) > Date.parse("2020-01-01T00:00:00Z"),
    "updated_at is controlled by the server");

  expectDenied(await request(
    publicKey, `/rest/v1/profiles?id=eq.${author.id}`, "PATCH",
    { username: "renamed_by_member", display_name: "Must not persist" }, author.token,
  ), "Username change by member");
  let persisted = await readProfile(author.id);
  assert.equal(persisted.username, author.username, "The member username is unchanged");
  assert.equal(persisted.display_name, "Owner update",
    "A rejected username change discards the whole UPDATE");

  expectDenied(await request(
    publicKey, `/rest/v1/profiles?id=eq.${author.id}`, "PATCH",
    { role: "admin" }, author.token,
  ), "Role escalation");
  expectDenied(await request(
    publicKey, `/rest/v1/profiles?id=eq.${author.id}`, "PATCH",
    { created_at: "2000-01-01T00:00:00Z" }, author.token,
  ), "Creation time change");

  expectRejected(await request(
    publicKey, `/rest/v1/profiles?id=eq.${author.id}`, "PATCH",
    { bio: "x".repeat(301) }, author.token,
  ), "Oversized bio");
  expectRejected(await request(
    publicKey, `/rest/v1/profiles?id=eq.${author.id}`, "PATCH",
    { theme_color: "teal" }, author.token,
  ), "Unknown theme");
  expectRejected(await request(
    publicKey, `/rest/v1/profiles?id=eq.${author.id}`, "PATCH",
    { avatar_path: "../escape.webp" }, author.token,
  ), "Non-relative avatar path");
  persisted = await readProfile(author.id);
  assert.equal(persisted.bio, "Bio of the author");
  assert.equal(persisted.theme_color, "indigo");
  assert.equal(persisted.avatar_path, null);
  assert.equal(persisted.role, "user");

  expectDenied(await request(
    publicKey, `/rest/v1/profiles?id=eq.${author.id}`, "PATCH",
    { qr_content: "member-attempt", display_name: "Must not persist" }, author.token,
  ), "QR content change by member");
  const ownNames = expectSuccess(await request(
    publicKey,
    `/rest/v1/profiles?id=eq.${author.id}&select=first_name,last_name,qr_content,display_name`,
    "PATCH",
    { first_name: "Mario", last_name: "Rossi" },
    author.token,
  ), "Own first and last name UPDATE");
  assert.equal(ownNames.length, 1);
  assert.equal(ownNames[0].first_name, "Mario");
  assert.equal(ownNames[0].last_name, "Rossi");
  assert.equal(ownNames[0].qr_content, null,
    "The member QR content stays untouched by the names UPDATE");
  expectRejected(await request(
    publicKey, `/rest/v1/profiles?id=eq.${author.id}`, "PATCH",
    { first_name: "x".repeat(61) }, author.token,
  ), "Oversized first name");
  expectRejected(await request(
    publicKey, `/rest/v1/profiles?id=eq.${author.id}`, "PATCH",
    { last_name: "x".repeat(61) }, author.token,
  ), "Oversized last name");
  expectRejected(await request(
    publicKey, `/rest/v1/profiles?id=eq.${author.id}`, "PATCH",
    { qr_content: "colonna\ttab" }, author.token,
  ), "Control character in QR content");
  expectRejected(await request(
    publicKey, `/rest/v1/profiles?id=eq.${author.id}`, "PATCH",
    { qr_content: "" }, author.token,
  ), "Empty QR content");
  persisted = await readProfile(author.id);
  assert.equal(persisted.display_name, "Owner update",
    "Rejected names and QR content attempts discard the whole UPDATE");
  assert.equal(persisted.first_name, "Mario");

  const filtered = expectSuccess(await request(
    publicKey, `/rest/v1/profiles?id=eq.${other.id}`, "PATCH",
    { display_name: "Unauthorized" }, author.token,
  ), "RLS-filtered profile update");
  assert.deepEqual(filtered, [], "Another member cannot update a profile");
  assert.equal((await readProfile(other.id)).display_name, "profile other");

  const renamed = `renamed_${randomUUID().replaceAll("-", "").slice(0, 12)}`;
  const adminUpdate = expectSuccess(await request(
    publicKey, `/rest/v1/profiles?id=eq.${targetUser.id}&select=username,role`, "PATCH",
    {
      username: renamed, display_name: "Admin edit", bio: "Admin bio",
      theme_color: "rose", role: "admin",
    },
    admin.token,
  ), "Admin profile UPDATE");
  assert.equal(adminUpdate.length, 1);
  assert.equal(adminUpdate[0].username, renamed);
  assert.equal(adminUpdate[0].role, "admin");

  const qrSet = expectSuccess(await request(
    publicKey, `/rest/v1/profiles?id=eq.${targetUser.id}&select=qr_content`, "PATCH",
    { qr_content: "tessera-2026-0001\nSocio ordinario" }, admin.token,
  ), "Admin multiline QR content set");
  assert.equal(qrSet.length, 1);
  assert.equal(qrSet[0].qr_content, "tessera-2026-0001\nSocio ordinario");
  expectRejected(await request(
    publicKey, `/rest/v1/profiles?id=eq.${targetUser.id}`, "PATCH",
    { qr_content: "colonna\ttab" }, admin.token,
  ), "Admin QR content with tab");
  expectRejected(await request(
    publicKey, `/rest/v1/profiles?id=eq.${targetUser.id}`, "PATCH",
    { qr_content: "\n" }, admin.token,
  ), "Admin QR content with newline only");
  const qrCleared = expectSuccess(await request(
    publicKey, `/rest/v1/profiles?id=eq.${targetUser.id}&select=qr_content`, "PATCH",
    { qr_content: null }, admin.token,
  ), "Admin QR content removal");
  assert.equal(qrCleared.length, 1);
  assert.equal(qrCleared[0].qr_content, null);

  expectDenied(await request(
    publicKey, `/rest/v1/profiles?id=eq.${author.id}`, "PATCH",
    { created_at: "2000-01-01T00:00:00Z" }, admin.token,
  ), "Creation time change by admin");

  for (const identity of [author, admin]) {
    expectDenied(await request(publicKey, "/rest/v1/profiles", "POST", {
      id: randomUUID(), username: "must_not_insert", display_name: "Forbidden",
    }, identity.token), "Client INSERT");
    expectDenied(await request(publicKey, `/rest/v1/profiles?id=eq.${author.id}`,
      "DELETE", undefined, identity.token), "Client DELETE");
  }
  expectDenied(await request(publicKey, "/rest/v1/profiles"), "Anonymous profiles SELECT");
  expectDenied(await request(publicKey, `/rest/v1/profiles?id=eq.${author.id}`,
    "PATCH", { bio: "anon" }), "Anonymous profile UPDATE");
  console.log("Profiles RLS, trigger protections, card fields and defaults verified through REST.");

  const ownPath = `${author.id}/${randomUUID()}.webp`;
  uploadedPaths.add(ownPath);
  const ownUpload = await storageRequest(
    `/object/avatars/${ownPath}`, "POST", author.token, webpBytes(), "image/webp",
  );
  assert.ok(ownUpload.status >= 200 && ownUpload.status < 300,
    `Own-folder upload: HTTP ${ownUpload.status}`);

  expectStorageDenied(await storageRequest(
    `/object/avatars/${other.id}/${randomUUID()}.webp`, "POST",
    author.token, webpBytes(), "image/webp",
  ), "Cross-folder upload");

  await expectAvatarPresent(other.token, ownPath, true,
    "An authenticated member can read the avatar of another member");
  expectStorageDenied(await storageRequest(
    `/object/avatars/${ownPath}`, "GET", undefined,
  ), "Anonymous avatar read");

  expectStorageDenied(await storageRequest(
    `/object/avatars/${ownPath}`, "POST", other.token, webpBytes(12), "image/webp", true,
  ), "Cross-folder overwrite");
  const ownOverwrite = await storageRequest(
    `/object/avatars/${ownPath}`, "POST", author.token, webpBytes(16), "image/webp", true,
  );
  assert.ok(ownOverwrite.status >= 200 && ownOverwrite.status < 300,
    `Owner overwrite: HTTP ${ownOverwrite.status}`);

  const adminPath = `${other.id}/${randomUUID()}.webp`;
  uploadedPaths.add(adminPath);
  const adminUpload = await storageRequest(
    `/object/avatars/${adminPath}`, "POST", admin.token, webpBytes(), "image/webp",
  );
  assert.ok(adminUpload.status >= 200 && adminUpload.status < 300,
    `Admin upload in the folder of another member: HTTP ${adminUpload.status}`);

  const forbiddenDelete = await storageRequest(
    "/object/avatars", "DELETE", author.token,
    JSON.stringify({ prefixes: [adminPath] }), "application/json",
  );
  assert.ok(forbiddenDelete.status >= 200 && forbiddenDelete.status < 300,
    `RLS-filtered avatar DELETE request: HTTP ${forbiddenDelete.status}`);
  await expectAvatarPresent(author.token, adminPath, true,
    "Another member cannot remove the avatar");

  const adminOverwrite = await storageRequest(
    `/object/avatars/${adminPath}`, "POST", admin.token, webpBytes(20), "image/webp", true,
  );
  assert.ok(adminOverwrite.status >= 200 && adminOverwrite.status < 300,
    `Admin overwrite in the folder of another member: HTTP ${adminOverwrite.status}`);

  const forbiddenMime = await storageRequest(
    `/object/avatars/${author.id}/${randomUUID()}.gif`, "POST",
    author.token, new Uint8Array([0x47, 0x49, 0x46]), "image/gif",
  );
  assert.ok(forbiddenMime.status >= 400, "The bucket rejects non-allowed MIME types");

  const oversized = await storageRequest(
    `/object/avatars/${author.id}/${randomUUID()}.webp`, "POST",
    author.token, webpBytes(524289), "image/webp",
  );
  assert.ok(oversized.status >= 400, "The bucket rejects files larger than 512 KB");

  const limitPath = `${author.id}/${randomUUID()}.webp`;
  uploadedPaths.add(limitPath);
  const exactLimit = await storageRequest(
    `/object/avatars/${limitPath}`, "POST", author.token, webpBytes(524288), "image/webp",
  );
  assert.ok(exactLimit.status >= 200 && exactLimit.status < 300,
    `Upload at the exact 512 KB limit: HTTP ${exactLimit.status}`);

  expectStorageDenied(await storageRequest(
    `/object/avatars/${author.id}/${randomUUID()}.webp`, "POST",
    undefined, webpBytes(), "image/webp",
  ), "Anonymous avatar upload");

  const adminDelete = await storageRequest(
    "/object/avatars", "DELETE", admin.token,
    JSON.stringify({ prefixes: [ownPath] }), "application/json",
  );
  assert.ok(adminDelete.status >= 200 && adminDelete.status < 300,
    `Admin avatar DELETE: HTTP ${adminDelete.status}`);
  uploadedPaths.delete(ownPath);
  await expectAvatarPresent(author.token, ownPath, false,
    "Admin DELETE removes the avatar of another member");

  const ownerDelete = await storageRequest(
    "/object/avatars", "DELETE", other.token,
    JSON.stringify({ prefixes: [adminPath] }), "application/json",
  );
  assert.ok(ownerDelete.status >= 200 && ownerDelete.status < 300,
    `Folder owner avatar DELETE: HTTP ${ownerDelete.status}`);
  uploadedPaths.delete(adminPath);
  await expectAvatarPresent(other.token, adminPath, false,
    "The member of the folder can remove the avatar");
  console.log("avatars Storage API policies and limits verified.");
} catch (error) {
  primaryError = error;
} finally {
  const cleanupResults = await Promise.allSettled([...uploadedPaths].map(async (path) => {
    const response = await fetch(new URL("/storage/v1/object/avatars", url), {
      method: "DELETE",
      headers: {
        apikey: secretKey,
        Authorization: `Bearer ${secretKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ prefixes: [path] }),
      redirect: "error",
      signal: AbortSignal.timeout(60_000),
    });
    if (!response.ok) throw new Error(`Storage fixture cleanup: HTTP ${response.status}`);
  }));
  const cleanupErrors = cleanupResults
    .filter((result) => result.status === "rejected")
    .map((result) => result.reason);
  const userCleanupErrors = await cleanupTestUsers(createdIds);
  if (primaryError || cleanupErrors.length || userCleanupErrors.length) {
    for (const error of [primaryError, ...cleanupErrors, ...userCleanupErrors].filter(Boolean)) {
      console.error(error instanceof Error ? error.message : error);
    }
    process.exitCode = 1;
  } else {
    console.log("Profile test fixtures cleaned up.");
  }
}
