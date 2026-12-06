import assert from "node:assert/strict";
import { test } from "node:test";
import { validateCreatePost, validateUpdatePost } from "./validation.ts";

const userId = "00000000-0000-4000-8000-000000000001";

test("validates post combinations and counts Unicode characters like PostgreSQL", () => {
  const valid = validateCreatePost({
    content: `${"a".repeat(1999)}😀`,
    linkUrl: " https://example.test/article ",
  }, userId);
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(Array.from(valid.data.content ?? "").length, 2000);
    assert.equal(valid.data.linkUrl, "https://example.test/article");
  }

  assert.equal(validateCreatePost({ content: "😀".repeat(2001) }, userId).ok, false);
  assert.equal(validateCreatePost({ content: " \n ", linkUrl: "" }, userId).ok, false);
  assert.equal(validateCreatePost({ linkUrl: "javascript:alert(1)" }, userId).ok, false);
});

test("accepts only a fresh WebP path under the authenticated user's UUID folder", () => {
  const path = `${userId}/00000000-0000-4000-8000-000000000002.webp`;
  assert.equal(validateCreatePost({ imagePath: path }, userId).ok, true);
  for (const invalid of [
    `00000000-0000-4000-8000-000000000003/${path.split("/")[1]}`,
    `${userId}/../00000000-0000-4000-8000-000000000002.webp`,
    `${userId}/photo.jpg`,
  ]) {
    assert.equal(validateCreatePost({ imagePath: invalid }, userId).ok, false);
  }
});

test("updates preserve the nonempty-post invariant, including an existing image", () => {
  assert.equal(validateUpdatePost({ content: "", linkUrl: null }, false).ok, false);
  assert.equal(validateUpdatePost({ content: "", linkUrl: null }, true).ok, true);
  assert.equal(
    validateUpdatePost({ content: "text", linkUrl: "https://example.test" }, false).ok,
    true,
  );
});
