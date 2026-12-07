import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import type { PollField } from "./action-types.ts";
import {
  validateCreatePoll,
  validateUpdatePoll,
  validateVotePoll,
} from "./validation.ts";

const FUTURE = "2027-06-01T12:00:00.000Z";

function validCreate(overrides: Record<string, unknown> = {}) {
  return {
    question: "Domanda del sondaggio?",
    description: null,
    options: ["Prima", "Seconda"],
    allowMultiple: false,
    closesAt: null,
    ...overrides,
  };
}

let realNow: typeof Date.now;
beforeEach(() => {
  if (realNow === undefined) realNow = Date.now;
  Date.now = () => Date.parse("2026-01-01T00:00:00.000Z");
});

test("accepts valid create inputs and normalizes them", () => {
  const result = validateCreatePoll(validCreate({
    question: "  Domanda con spazi?  ",
    description: "  Descrizione  ",
    options: ["  Prima  ", "Seconda"],
    allowMultiple: true,
    closesAt: "2027-06-01T13:30:00+02:00",
  }));
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.data.question, "Domanda con spazi?");
  assert.equal(result.data.description, "Descrizione");
  assert.deepEqual(result.data.options, ["Prima", "Seconda"]);
  assert.equal(result.data.allowMultiple, true);
  assert.equal(result.data.closesAt, "2027-06-01T11:30:00.000Z");

  const minimal = validateCreatePoll(validCreate({ allowMultiple: undefined }));
  assert.equal(minimal.ok, true);
  if (!minimal.ok) return;
  assert.equal(minimal.data.allowMultiple, false);
  assert.equal(minimal.data.description, null);
  assert.equal(minimal.data.closesAt, null);
});

test("rejects create inputs outside the exact boundaries", () => {
  const cases: Array<[Record<string, unknown>, PollField | null]> = [
    [{ question: "ab" }, "question"],
    [{ question: "a" }, "question"],
    [{ question: "" }, "question"],
    [{ question: null }, "question"],
    [{ question: `${"x".repeat(300)}x` }, "question"],
    [{ description: `${"x".repeat(1000)}x` }, "description"],
    [{ description: 42 }, "description"],
    [{ options: ["Solo"] }, "options"],
    [{ options: [] }, "options"],
    [{ options: Array.from({ length: 11 }, (_, i) => `Opzione ${i + 1}`) }, "options"],
    [{ options: ["Prima", "  "] }, "options"],
    [{ options: ["Prima", `${"x".repeat(120)}x`] }, "options"],
    [{ options: ["Prima", "Prima"] }, "options"],
    [{ options: ["Prima", " Prima "] }, "options"],
    [{ options: "no" }, "options"],
    [{ options: [1, 2] }, "options"],
    [{ closesAt: "2026-01-01T00:00:00.000Z" }, "closesAt"],
    [{ closesAt: "2025-12-31T23:59:59.999Z" }, "closesAt"],
    [{ closesAt: "domani" }, "closesAt"],
    [{ closesAt: 42 }, "closesAt"],
    [{ allowMultiple: "yes" }, null],
  ];

  for (const [overrides, expectedField] of cases) {
    const result = validateCreatePoll(validCreate(overrides));
    assert.equal(result.ok, false, JSON.stringify(overrides));
    if (!result.ok) {
      if (expectedField === null) {
        assert.deepEqual(result.fieldErrors, {});
      } else {
        assert.ok(result.fieldErrors[expectedField] !== undefined,
          `expected a field error on ${expectedField} for ${JSON.stringify(overrides)}`);
      }
    }
  }
});

test("accepts exact boundary values for create inputs", () => {
  const result = validateCreatePoll(validCreate({
    question: "abc",
    options: ["x", `${"x".repeat(120)}`, "terza", "quarta", "quinta", "sesta", "settima", "ottava", "nona", "decima"],
    description: "x".repeat(1000),
    closesAt: "2026-01-01T00:00:00.001Z",
  }));
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.data.closesAt, "2026-01-01T00:00:00.001Z");
  assert.equal(result.data.description, "x".repeat(1000));
  assert.equal(result.data.options.length, 10);
});

test("validates update inputs with the unchanged deadline rule", () => {
  const expired = "2026-01-01T00:00:00.000Z";

  const unchanged = validateUpdatePoll({
    question: "Domanda corretta?",
    description: null,
    closesAt: expired,
  }, expired);
  assert.equal(unchanged.ok, true);
  if (!unchanged.ok) return;
  assert.equal(unchanged.data.closesAt, expired);

  const removed = validateUpdatePoll({ question: "Domanda?", description: "x", closesAt: null }, expired);
  assert.equal(removed.ok, true);
  if (!removed.ok) return;
  assert.equal(removed.data.closesAt, null);

  const untouched = validateUpdatePoll({ question: "Domanda?", description: null }, expired);
  assert.equal(untouched.ok, true);
  if (!untouched.ok) return;
  assert.equal(untouched.data.closesAt, undefined);

  const extended = validateUpdatePoll({
    question: "Domanda?",
    description: null,
    closesAt: "2027-01-01T00:00:00.000Z",
  }, expired);
  assert.equal(extended.ok, true);
  if (!extended.ok) return;
  assert.equal(extended.data.closesAt, "2027-01-01T00:00:00.000Z");

  const rejected = validateUpdatePoll({
    question: "Domanda?",
    description: null,
    closesAt: "2025-12-31T00:00:00.000Z",
  }, expired);
  assert.equal(rejected.ok, false);
  if (!rejected.ok) assert.ok(rejected.fieldErrors.closesAt !== undefined);

  const invalid = validateUpdatePoll({ question: "no", description: null }, expired);
  assert.equal(invalid.ok, false);
  if (!invalid.ok) assert.ok(invalid.fieldErrors.question !== undefined);

  const notRecord = validateUpdatePoll("no", expired);
  assert.equal(notRecord.ok, false);
});

test("validates ballots and deduplicates option ids", () => {
  const pollId = "00000000-0000-4000-8000-000000000001";
  const optionId = "00000000-0000-4000-8000-000000000002";
  const otherOption = "00000000-0000-4000-8000-000000000003";

  const single = validateVotePoll(pollId, [optionId]);
  assert.equal(single.ok, true);
  if (!single.ok) return;
  assert.deepEqual(single.data, { pollId, optionIds: [optionId] });

  const empty = validateVotePoll(pollId, []);
  assert.equal(empty.ok, true);
  if (!empty.ok) return;
  assert.deepEqual(empty.data.optionIds, []);

  const deduped = validateVotePoll(pollId, [optionId, optionId, otherOption]);
  assert.equal(deduped.ok, true);
  if (!deduped.ok) return;
  assert.deepEqual(deduped.data.optionIds, [optionId, otherOption]);

  const tooMany = validateVotePoll(pollId, [
    "00000000-0000-4000-8000-000000000011",
    "00000000-0000-4000-8000-000000000012",
    "00000000-0000-4000-8000-000000000013",
    "00000000-0000-4000-8000-000000000014",
    "00000000-0000-4000-8000-000000000015",
    "00000000-0000-4000-8000-000000000016",
    "00000000-0000-4000-8000-000000000017",
    "00000000-0000-4000-8000-000000000018",
    "00000000-0000-4000-8000-000000000019",
    "00000000-0000-4000-8000-00000000001a",
    "00000000-0000-4000-8000-00000000001b",
  ]);
  assert.equal(tooMany.ok, false);
  if (!tooMany.ok) assert.ok(tooMany.fieldErrors.options !== undefined);

  const badOption = validateVotePoll(pollId, [optionId, "nope"]);
  assert.equal(badOption.ok, false);
  if (!badOption.ok) assert.ok(badOption.fieldErrors.options !== undefined);

  const badPoll = validateVotePoll("not-a-uuid", []);
  assert.equal(badPoll.ok, false);
  if (!badPoll.ok) assert.deepEqual(badPoll.fieldErrors, {});

  const notList = validateVotePoll(pollId, "nope");
  assert.equal(notList.ok, false);
});
