import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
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

function expectStorageDenied(response, operation) {
  assert.ok(response.status >= 400 && response.status < 500,
    `${operation}: expected a client authorization error, received HTTP ${response.status}`);
}

async function storageRequest(path, method, token, body, contentType) {
  const headers = { apikey: publicKey };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (contentType) headers["Content-Type"] = contentType;
  if (method === "POST") headers["x-upsert"] = "false";
  const response = await fetch(new URL(`/storage/v1${path}`, url), {
    method,
    headers,
    body,
    redirect: "error",
    signal: AbortSignal.timeout(60_000),
  });
  return response;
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

let primaryError;
try {
  const adminUser = await createTestUser("admin", createdIds, "feed admin");
  const authorUser = await createTestUser("user", createdIds, "feed author");
  const otherUser = await createTestUser("user", createdIds, "feed other");
  identities.admin = await signIn(adminUser);
  identities.author = await signIn(authorUser);
  identities.other = await signIn(otherUser);

  const { admin, author, other } = identities;
  const inserted = expectSuccess(await request(
    publicKey, "/rest/v1/posts?select=id,author_id,content", "POST",
    { author_id: author.id, content: "API feed fixture" }, author.token,
  ), "Authenticated post INSERT");
  assert.equal(inserted.length, 1);
  assert.equal(inserted[0].author_id, author.id);
  assert.equal(inserted[0].content, "API feed fixture");
  const postId = inserted[0].id;

  const visiblePosts = expectSuccess(await request(
    publicKey, `/rest/v1/posts?id=eq.${postId}&select=id`, "GET",
    undefined, other.token,
  ), "Group post SELECT");
  assert.equal(visiblePosts.length, 1, "Authenticated members can read group posts");

  expectDenied(await request(
    publicKey, "/rest/v1/posts", "POST",
    { author_id: other.id, content: "Forged author" }, author.token,
  ), "Forged author INSERT");

  const deniedUpdate = expectSuccess(await request(
    publicKey, `/rest/v1/posts?id=eq.${postId}`, "PATCH",
    { content: "Updated by another user" }, other.token,
  ), "RLS-filtered UPDATE");
  assert.deepEqual(deniedUpdate, [], "A different member cannot update a post");

  const forbiddenAdminUpdate = expectSuccess(await request(
    publicKey, `/rest/v1/posts?id=eq.${postId}`, "PATCH",
    { content: "Updated by admin" }, admin.token,
  ), "RLS-filtered admin UPDATE");
  assert.deepEqual(forbiddenAdminUpdate, [], "An admin cannot update another author's post");

  const forbiddenDelete = expectSuccess(await request(
    publicKey, `/rest/v1/posts?id=eq.${postId}`, "DELETE",
    undefined, other.token,
  ), "RLS-filtered DELETE");
  assert.deepEqual(forbiddenDelete, [], "A different member cannot delete a post");

  const updated = expectSuccess(await request(
    publicKey, `/rest/v1/posts?id=eq.${postId}&select=content`, "PATCH",
    { content: "Updated by author" }, author.token,
  ), "Author UPDATE");
  assert.equal(updated[0].content, "Updated by author");

  const ownImagePath = `${author.id}/${randomUUID()}.webp`;
  uploadedPaths.add(ownImagePath);
  const upload = await storageRequest(
    `/object/post-images/${ownImagePath}`,
    "POST",
    author.token,
    new Uint8Array([0x52, 0x49, 0x46, 0x46]),
    "image/webp",
  );
  assert.ok(upload.status >= 200 && upload.status < 300,
    `Own-folder upload: HTTP ${upload.status}`);

  const otherImagePath = `${other.id}/${randomUUID()}.webp`;
  uploadedPaths.add(otherImagePath);
  const otherUpload = await storageRequest(
    `/object/post-images/${otherImagePath}`,
    "POST", other.token,
    new Uint8Array([0x52, 0x49, 0x46, 0x46]),
    "image/webp",
  );
  assert.ok(otherUpload.status >= 200 && otherUpload.status < 300,
    `Other member own-folder upload: HTTP ${otherUpload.status}`);

  const crossFolderPath = `${other.id}/${randomUUID()}.webp`;
  expectStorageDenied(await storageRequest(
    `/object/post-images/${crossFolderPath}`,
    "POST", author.token,
    new Uint8Array([0x52, 0x49, 0x46, 0x46]),
    "image/webp",
  ), "Cross-folder upload");

  const otherRead = await storageRequest(
    `/object/post-images/${ownImagePath}`,
    "GET",
    other.token,
  );
  assert.equal(otherRead.status, 200, "Authenticated group member can read private image");
  await otherRead.arrayBuffer();

  expectStorageDenied(await storageRequest(
    `/object/post-images/${ownImagePath}`,
    "GET",
    undefined,
  ), "Anonymous private image read");

  const forbiddenImageDelete = await storageRequest(
    "/object/post-images",
    "DELETE", author.token,
    JSON.stringify({ prefixes: [otherImagePath] }), "application/json",
  );
  assert.ok(forbiddenImageDelete.status >= 200 && forbiddenImageDelete.status < 300,
    `RLS-filtered image DELETE request: HTTP ${forbiddenImageDelete.status}`);
  const stillPresent = await storageRequest(
    `/object/post-images/${otherImagePath}`,
    "GET", other.token,
  );
  assert.equal(stillPresent.status, 200, "Another member cannot remove the image");
  await stillPresent.arrayBuffer();

  const ownerImageDelete = await storageRequest(
    "/object/post-images",
    "DELETE", author.token,
    JSON.stringify({ prefixes: [ownImagePath] }), "application/json",
  );
  assert.ok(ownerImageDelete.status >= 200 && ownerImageDelete.status < 300,
    `Owner image DELETE: HTTP ${ownerImageDelete.status}`);
  uploadedPaths.delete(ownImagePath);
  const ownerImageGone = await storageRequest(
    `/object/post-images/${ownImagePath}`, "GET", author.token,
  );
  assert.notEqual(ownerImageGone.status, 200, "Owner DELETE removes own image");
  await ownerImageGone.arrayBuffer();

  const forbiddenMime = await storageRequest(
    `/object/post-images/${author.id}/${randomUUID()}.gif`,
    "POST",
    author.token,
    new Uint8Array([0x47, 0x49, 0x46]),
    "image/gif",
  );
  assert.ok(forbiddenMime.status >= 400, "The bucket rejects non-allowed MIME types");

  const oversized = await storageRequest(
    `/object/post-images/${author.id}/${randomUUID()}.webp`,
    "POST",
    author.token,
    new Uint8Array(1048577),
    "image/webp",
  );
  assert.ok(oversized.status >= 400, "The bucket rejects files larger than 1 MiB");

  const adminDelete = await storageRequest(
    "/object/post-images",
    "DELETE", admin.token,
    JSON.stringify({ prefixes: [otherImagePath] }), "application/json",
  );
  assert.ok(adminDelete.status >= 200 && adminDelete.status < 300,
    `Admin image DELETE: HTTP ${adminDelete.status}`);
  uploadedPaths.delete(otherImagePath);
  const adminImageGone = await storageRequest(
    `/object/post-images/${otherImagePath}`, "GET", admin.token,
  );
  assert.notEqual(adminImageGone.status, 200, "Admin DELETE removes another member image");
  await adminImageGone.arrayBuffer();

  const ownerDelete = expectSuccess(await request(
    publicKey, `/rest/v1/posts?id=eq.${postId}&select=id`, "DELETE",
    undefined, author.token,
  ), "Author DELETE");
  assert.equal(ownerDelete.length, 1);

  const adminPost = expectSuccess(await request(
    publicKey, "/rest/v1/posts?select=id", "POST",
    { author_id: admin.id, content: "Admin-owned post" }, admin.token,
  ), "Admin can create own post");
  assert.equal(adminPost.length, 1);
  const adminPostDelete = expectSuccess(await request(
    publicKey, `/rest/v1/posts?id=eq.${adminPost[0].id}&select=id`, "DELETE",
    undefined, admin.token,
  ), "Author admin DELETE");
  assert.equal(adminPostDelete.length, 1);

  expectDenied(await request(publicKey, "/rest/v1/posts"), "Anonymous posts SELECT");
  console.log("Posts RLS and private post-images Storage API policies verified.");
} catch (error) {
  primaryError = error;
} finally {
  const cleanupResults = await Promise.allSettled([...uploadedPaths].map(async (path) => {
    const response = await fetch(new URL("/storage/v1/object/post-images", url), {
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
    console.log("Feed and media test fixtures cleaned up.");
  }
}
