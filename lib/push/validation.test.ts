import assert from "node:assert/strict";
import { test } from "node:test";
import {
  MAX_AUTH_LENGTH,
  MAX_ENDPOINT_LENGTH,
  MAX_P256DH_LENGTH,
  MAX_USER_AGENT_LENGTH,
  validateNotificationPreferences,
  validatePushEndpoint,
  validateSavePushSubscription,
} from "./validation.ts";

const validSub = {
  endpoint: "https://fcm.googleapis.com/fcm/send/abc123",
  p256dh: "BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM",
  auth: "tBHItJI5svbpez7KI4CCXg",
  userAgent: "Mozilla/5.0",
};

test("validateSavePushSubscription accepts valid subscription and trims fields", () => {
  const result = validateSavePushSubscription({
    endpoint: `  ${validSub.endpoint}  `,
    p256dh: ` ${validSub.p256dh} `,
    auth: ` ${validSub.auth} `,
    userAgent: "  TestAgent/1.0  ",
  });
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.value.endpoint, validSub.endpoint);
    assert.equal(result.value.p256dh, validSub.p256dh);
    assert.equal(result.value.auth, validSub.auth);
    assert.equal(result.value.userAgent, "TestAgent/1.0");
  }
});

test("validateSavePushSubscription enforces endpoint protocol and length boundaries", () => {
  const httpRes = validateSavePushSubscription({ ...validSub, endpoint: "http://push.example/1" });
  assert.equal(httpRes.ok, false);
  if (!httpRes.ok) assert.ok(httpRes.fieldErrors.endpoint);

  const prefix = "https://push.example/";
  const exactEndpoint = prefix + "a".repeat(MAX_ENDPOINT_LENGTH - prefix.length);
  assert.equal(validatePushEndpoint(exactEndpoint).ok, true);

  const overEndpoint = exactEndpoint + "a";
  const overRes = validatePushEndpoint(overEndpoint);
  assert.equal(overRes.ok, false);
  if (!overRes.ok) assert.ok(overRes.fieldErrors.endpoint);
});

test("validateSavePushSubscription enforces p256dh and auth base64url and length limits", () => {
  const exactP256dh = "A".repeat(MAX_P256DH_LENGTH);
  assert.equal(validateSavePushSubscription({ ...validSub, p256dh: exactP256dh }).ok, true);
  assert.equal(validateSavePushSubscription({ ...validSub, p256dh: exactP256dh + "A" }).ok, false);
  assert.equal(validateSavePushSubscription({ ...validSub, p256dh: "invalid+pad=" }).ok, false);

  const exactAuth = "B".repeat(MAX_AUTH_LENGTH);
  assert.equal(validateSavePushSubscription({ ...validSub, auth: exactAuth }).ok, true);
  assert.equal(validateSavePushSubscription({ ...validSub, auth: exactAuth + "B" }).ok, false);
  assert.equal(validateSavePushSubscription({ ...validSub, auth: "" }).ok, false);
});

test("validateSavePushSubscription truncates userAgent to 300 code points and handles non-strings", () => {
  const overUa = "😀".repeat(MAX_USER_AGENT_LENGTH + 15);
  const res = validateSavePushSubscription({ ...validSub, userAgent: overUa });
  assert.equal(res.ok, true);
  if (res.ok) {
    assert.equal(Array.from(res.value.userAgent!).length, MAX_USER_AGENT_LENGTH);
  }

  const missingUa = validateSavePushSubscription({ ...validSub, userAgent: 123 });
  assert.equal(missingUa.ok, true);
  if (missingUa.ok) {
    assert.equal(missingUa.value.userAgent, null);
  }
});

test("validateNotificationPreferences requires booleans for all three fields", () => {
  assert.deepEqual(
    validateNotificationPreferences({
      notifyNewPosts: true,
      notifyNewPolls: false,
      notifyNewNotes: true,
    }),
    {
      ok: true,
      value: { notifyNewPosts: true, notifyNewPolls: false, notifyNewNotes: true },
    },
  );

  const invalid = validateNotificationPreferences({
    notifyNewPosts: "true",
    notifyNewPolls: 1,
    notifyNewNotes: null,
  });
  assert.equal(invalid.ok, false);
  if (!invalid.ok) {
    assert.ok(invalid.fieldErrors.notifyNewPosts);
    assert.ok(invalid.fieldErrors.notifyNewPolls);
    assert.ok(invalid.fieldErrors.notifyNewNotes);
  }
});
