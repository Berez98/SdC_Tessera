import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import type { PollField } from "./action-types.ts";
import {
  validateCreateEventPoll,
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

test("validateCreateEventPoll validates future dates, optional times, uniqueness, color and required deadline", () => {
  const valid = validateCreateEventPoll({
    question: "  Gita sociale  ",
    description: "  Dettagli  ",
    eventColor: "emerald",
    closesAt: "2026-01-05T12:00:00Z",
    options: [
      { eventDate: "2026-01-10", eventTime: "10:30:00" },
      { eventDate: "2026-01-10", eventTime: null },
      { eventDate: "2026-01-11", eventTime: "" },
    ],
  });
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.data.allowMultiple, true);
    assert.equal(valid.data.eventColor, "emerald");
    assert.deepEqual(valid.data.options, [
      { eventDate: "2026-01-10", eventTime: "10:30" },
      { eventDate: "2026-01-10", eventTime: null },
      { eventDate: "2026-01-11", eventTime: null },
    ]);
  }

  const missingDeadline = validateCreateEventPoll({
    question: "Gita",
    eventColor: "blue",
    closesAt: null,
    options: [
      { eventDate: "2026-01-10", eventTime: null },
      { eventDate: "2026-01-11", eventTime: null },
    ],
  });
  assert.equal(missingDeadline.ok, false);
  if (!missingDeadline.ok) assert.ok(missingDeadline.fieldErrors.closesAt);

  const duplicateSlot = validateCreateEventPoll({
    question: "Gita",
    eventColor: "blue",
    closesAt: "2026-01-05T12:00:00Z",
    options: [
      { eventDate: "2026-01-10", eventTime: "09:00" },
      { eventDate: "2026-01-10", eventTime: "09:00:00" },
    ],
  });
  assert.equal(duplicateSlot.ok, false);
  if (!duplicateSlot.ok) assert.ok(duplicateSlot.fieldErrors.eventDates);

  const pastDate = validateCreateEventPoll({
    question: "Gita",
    eventColor: "blue",
    closesAt: "2026-01-05T12:00:00Z",
    options: [
      { eventDate: "2025-12-31", eventTime: null },
      { eventDate: "2026-01-10", eventTime: null },
    ],
  });
  assert.equal(pastDate.ok, false);
  if (!pastDate.ok) assert.ok(pastDate.fieldErrors.eventDates);
});

test("validateUpdatePoll enforces event poll deadline and color rules", () => {
  const current = "2026-01-02T00:00:00.000Z";
  const removeDeadline = validateUpdatePoll(
    { question: "Gita", description: null, closesAt: null },
    current,
    { pollType: "event", resolutionStatus: "pending" },
  );
  assert.equal(removeDeadline.ok, false);
  if (!removeDeadline.ok) assert.ok(removeDeadline.fieldErrors.closesAt);

  const resolvedChange = validateUpdatePoll(
    { question: "Gita", description: null, closesAt: "2027-01-01T00:00:00.000Z" },
    current,
    { pollType: "event", resolutionStatus: "resolved" },
  );
  assert.equal(resolvedChange.ok, false);
  if (!resolvedChange.ok) assert.ok(resolvedChange.fieldErrors.closesAt);

  const updateColor = validateUpdatePoll(
    { question: "Gita", description: null, eventColor: "violet" },
    current,
    { pollType: "event", resolutionStatus: "pending" },
  );
  assert.equal(updateColor.ok, true);
  if (updateColor.ok) assert.equal(updateColor.data.eventColor, "violet");
});
