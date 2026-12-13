import assert from "node:assert/strict";
import { test } from "node:test";
import {
  validateAdminPasswordChange,
  validateCreateUser,
  validatePasswordChange,
  validateSignIn,
} from "./validation.ts";

const valid = {
  email: "member@example.test", password: "12345678",
  username: "member", displayName: "Member", role: "user",
};

test("creation validates password, username and display name boundaries", () => {
  for (const [length, expected] of [[7, false], [8, true], [128, true], [129, false]] as const) {
    assert.equal(validateCreateUser({ ...valid, password: "p".repeat(length) }).ok, expected);
  }
  for (const [length, expected] of [[0, false], [1, true], [32, true], [33, false]] as const) {
    assert.equal(validateCreateUser({ ...valid, username: "u".repeat(length) }).ok, expected);
  }
  for (const [length, expected] of [[0, false], [100, true], [101, false]] as const) {
    assert.equal(validateCreateUser({ ...valid, displayName: "n".repeat(length) }).ok, expected);
  }
});

test("creation rejects missing fields, invalid roles and noncanonical usernames", () => {
  for (const input of [null, {}, { ...valid, role: "owner" }, { ...valid, username: "Upper" },
    { ...valid, username: "has-hyphen" }, { ...valid, email: "invalid" }]) {
    assert.equal(validateCreateUser(input).ok, false);
  }
  const atLimit = `${"a".repeat(242)}@example.test`;
  assert.equal(atLimit.length, 255);
  assert.equal(validateCreateUser({ ...valid, email: atLimit }).ok, false);
  assert.equal(validateCreateUser({ ...valid, email: atLimit.slice(1) }).ok, true);
});

test("normalization never changes passwords and login does not impose provisioning limits", () => {
  const password = " secret ";
  const created = validateCreateUser({ ...valid, password, email: " member@example.test ", displayName: " Member " });
  assert.ok(created.ok);
  assert.equal(created.data.password, password);
  assert.equal(created.data.email, "member@example.test");
  assert.equal(created.data.displayName, "Member");
  const login = validateSignIn(" member@example.test ", "  pw  ");
  assert.ok(login.ok);
  assert.equal(login.password, "  pw  ");
  assert.equal(validateSignIn(null, "password").ok, false);
});

const change = {
  currentPassword: "old-password",
  newPassword: "brand-new-password",
  confirmPassword: "brand-new-password",
};

test("password change validates length, equality with current and confirmation", () => {
  for (const [length, expected] of [[7, false], [8, true], [128, true], [129, false]] as const) {
    const input = { ...change, newPassword: "p".repeat(length), confirmPassword: "p".repeat(length) };
    assert.equal(validatePasswordChange(input).ok, expected);
    assert.equal(validateAdminPasswordChange(input).ok, expected);
  }
  const mismatch = validatePasswordChange({ ...change, confirmPassword: "another-password" });
  assert.equal(mismatch.ok, false);
  if (!mismatch.ok) {
    assert.equal(mismatch.fieldErrors?.confirmPassword, "Le due password non coincidono.");
  }
  const same = validatePasswordChange({
    currentPassword: "old-password", newPassword: "old-password", confirmPassword: "old-password",
  });
  assert.equal(same.ok, false);
  if (!same.ok) assert.equal(same.fieldErrors?.newPassword, "La nuova password deve essere diversa da quella attuale.");
  const sameForAdmin = validateAdminPasswordChange({
    newPassword: "old-password", confirmPassword: "old-password",
  });
  assert.ok(sameForAdmin.ok && sameForAdmin.data.newPassword === "old-password");
  const missingCurrent = validatePasswordChange({
    newPassword: "brand-new-password", confirmPassword: "brand-new-password",
  });
  assert.equal(missingCurrent.ok, false);
  if (!missingCurrent.ok) {
    assert.equal(missingCurrent.fieldErrors?.currentPassword, "Inserisci la password attuale.");
  }
});

test("password change keeps typed values and ignores foreign fields", () => {
  const spaced = validatePasswordChange({ ...change, newPassword: "  padded  ", confirmPassword: "  padded  " });
  assert.ok(spaced.ok);
  assert.equal(spaced.data.newPassword, "  padded  ");
  assert.equal(spaced.data.currentPassword, "old-password");

  const admin = validateAdminPasswordChange({
    ...change,
    currentPassword: "irrelevant",
    email: "other@example.test",
    id: "00000000-0000-4000-8000-0000000000aa",
  });
  assert.ok(admin.ok);
  assert.equal(admin.data.newPassword, "brand-new-password");
  assert.equal(Object.keys(admin.data).length, 1);

  for (const input of [
    null, [], {}, { ...change, newPassword: 42 }, { ...change, confirmPassword: null },
    { newPassword: "brand-new-password", confirmPassword: "brand-new-password" },
  ]) {
    assert.equal(validatePasswordChange(input).ok, false);
  }
  const invalid = validatePasswordChange({ ...change, newPassword: 42 });
  assert.equal(invalid.ok, false);
  if (!invalid.ok) {
    assert.equal(invalid.fieldErrors?.newPassword, "Usa una password di 8-128 caratteri.");
    assert.equal(invalid.fieldErrors?.confirmPassword, "Le due password non coincidono.");
  }
});
