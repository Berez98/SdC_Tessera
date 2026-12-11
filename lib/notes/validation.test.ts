import assert from "node:assert/strict";
import { test } from "node:test";
import {
  normalizeNoteTags,
  validateMergeNotesInput,
  validateNoteInput,
} from "./validation.ts";

const id1 = "00000000-0000-4000-8000-000000000001";
const id2 = "00000000-0000-4000-8000-000000000002";
const eventId = "00000000-0000-4000-8000-00000000e001";

test("normalizeNoteTags trims, lowercases, deduplicates, and caps at 5", () => {
  assert.deepEqual(normalizeNoteTags(" Verbale,  progetto, VERBALE , , Territorio "), {
    ok: true,
    value: ["verbale", "progetto", "territorio"],
  });
  assert.deepEqual(normalizeNoteTags(["  A ", "a", "B"]), {
    ok: true,
    value: ["a", "b"],
  });
  assert.equal(normalizeNoteTags(["1", "2", "3", "4", "5", "6"]).ok, false);
  assert.equal(normalizeNoteTags(["x".repeat(41)]).ok, false);
});

test("validateNoteInput validates title, content, eventId, tags, and sendNotification", () => {
  const valid = validateNoteInput({
    title: "  Verbale assemblea  ",
    content: "## Punti\n- Uno",
    eventId,
    tags: "Verbale, Assemblea",
    sendNotification: true,
  });
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.data.title, "Verbale assemblea");
    assert.equal(valid.data.eventId, eventId);
    assert.deepEqual(valid.data.tags, ["verbale", "assemblea"]);
    assert.equal(valid.data.sendNotification, true);
  }

  const invalid = validateNoteInput({
    title: "A",
    content: "   ",
    eventId: "not-a-uuid",
    tags: ["1", "2", "3", "4", "5", "6"],
  });
  assert.equal(invalid.ok, false);
  if (!invalid.ok) {
    assert.ok(invalid.fieldErrors.title);
    assert.ok(invalid.fieldErrors.content);
    assert.ok(invalid.fieldErrors.eventId);
    assert.ok(invalid.fieldErrors.tags);
  }
});

test("validateMergeNotesInput requires at least 2 distinct valid UUIDs and defaults deleteSources to false", () => {
  const sameId = validateMergeNotesInput({
    sourceNoteIds: [id1, id1],
    title: "Merge",
    content: "Contenuto",
  });
  assert.equal(sameId.ok, false);
  if (!sameId.ok) assert.ok(sameId.fieldErrors.sourceNoteIds);

  const valid = validateMergeNotesInput({
    sourceNoteIds: [id1, id2],
    title: "Verbale Unificato",
    content: "## Unito",
    eventId: "",
    tags: ["Uno", "due"],
  });
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.data.eventId, null);
    assert.equal(valid.data.deleteSources, false);
    assert.deepEqual(valid.data.tags, ["uno", "due"]);
  }
});
