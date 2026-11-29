import assert from "node:assert/strict";
import { test } from "node:test";
import { validateCreateUser, validateSignIn } from "./validation.ts";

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
