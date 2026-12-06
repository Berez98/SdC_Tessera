import assert from "node:assert/strict";
import { test } from "node:test";
import {
  CLEANUP_CONFIRMATION_TTL_MS,
  createCleanupConfirmationToken,
  fingerprintCleanupSnapshot,
  validateCleanupDays,
  verifyCleanupConfirmationToken,
} from "./cleanup-token.ts";

const secret = "test-cleanup-secret-with-at-least-32-bytes";
const adminId = "00000000-0000-4000-8000-000000000001";
const post = {
  id: "00000000-0000-4000-8000-000000000002",
  author_id: adminId,
  created_at: "2020-01-01T00:00:00.000000+00:00",
  updated_at: "2020-01-02T00:00:00.000000+00:00",
  image_path: null,
};

test("validates positive integer thresholds and representable cutoffs", () => {
  const now = Date.parse("2026-01-31T12:00:00.000Z");
  assert.deepEqual(validateCleanupDays(30, now), {
    ok: true,
    olderThanDays: 30,
    cutoff: "2026-01-01T12:00:00.000Z",
  });
  for (const invalid of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, Number.MAX_SAFE_INTEGER]) {
    assert.deepEqual(validateCleanupDays(invalid, now), { ok: false });
  }
});

test("confirmation token is time-limited and bound to admin and threshold", () => {
  const now = 1_800_000_000_000;
  const payload = {
    version: 1 as const,
    adminId,
    olderThanDays: 30,
    cutoff: "2026-01-01T00:00:00.000Z",
    issuedAt: now,
    expiresAt: now + CLEANUP_CONFIRMATION_TTL_MS,
    postCount: 1,
    imageCount: 0,
    fingerprint: "a".repeat(64),
  };
  const token = createCleanupConfirmationToken(payload, secret);
  assert.deepEqual(
    verifyCleanupConfirmationToken(token, secret, adminId, 30, now + 1),
    payload,
  );
  assert.equal(verifyCleanupConfirmationToken(token, secret, "other-admin", 30, now + 1), null);
  assert.equal(verifyCleanupConfirmationToken(token, secret, adminId, 90, now + 1), null);
  assert.equal(
    verifyCleanupConfirmationToken(token, secret, adminId, 30, payload.expiresAt),
    null,
  );
  assert.equal(verifyCleanupConfirmationToken(`${token}x`, secret, adminId, 30, now), null);
});

test("snapshot fingerprint is order-independent but changes with post or storage versions", () => {
  const photo = {
    path: `${adminId}/00000000-0000-4000-8000-000000000003.webp`,
    present: true,
    objectId: "object-a",
    version: null,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  };
  const base = fingerprintCleanupSnapshot([post], [photo]);
  assert.equal(fingerprintCleanupSnapshot([post], [photo]), base);
  assert.equal(
    fingerprintCleanupSnapshot([{ ...post, updated_at: "2020-01-03T00:00:00Z" }], [photo]) === base,
    false,
  );
  assert.equal(
    fingerprintCleanupSnapshot([post], [{ ...photo, objectId: "object-b" }]) === base,
    false,
  );
});
