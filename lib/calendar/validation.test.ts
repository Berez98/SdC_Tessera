import assert from "node:assert/strict";
import { test } from "node:test";
import {
  formatEventDateItalian,
  formatEventTimeShort,
  getMonthDateBounds,
  getRomeTodayIso,
  isValidIsoDate,
  normalizeEventTime,
  parseDateParam,
  parseMonthParam,
  validateCalendarEventInput,
} from "./validation.ts";

test("validateCalendarEventInput accepts valid event data and normalizes fields", () => {
  const res = validateCalendarEventInput({
    title: "  Cena di primavera  ",
    description: "  Portate qualcosa da condividere  ",
    location: "  Sala civica  ",
    eventDate: "2026-12-20",
    eventTime: "20:30:00",
    color: "emerald",
  });
  assert.equal(res.ok, true);
  if (res.ok) {
    assert.deepEqual(res.data, {
      title: "Cena di primavera",
      description: "Portate qualcosa da condividere",
      location: "Sala civica",
      eventDate: "2026-12-20",
      eventTime: "20:30",
      color: "emerald",
    });
  }

  const minimal = validateCalendarEventInput({
    title: "OK",
    description: "   ",
    location: "   ",
    eventDate: "2026-12-24",
    eventTime: "",
    color: "blue",
  });
  assert.equal(minimal.ok, true);
  if (minimal.ok) {
    assert.equal(minimal.data.description, null);
    assert.equal(minimal.data.location, null);
    assert.equal(minimal.data.eventTime, null);
  }
});

test("validateCalendarEventInput rejects invalid title, description, date, time, and color", () => {
  const nonObject = validateCalendarEventInput(null);
  assert.equal(nonObject.ok, false);

  const bad = validateCalendarEventInput({
    title: "A",
    description: "x".repeat(2001),
    location: "x".repeat(201),
    eventDate: "2026-02-30",
    eventTime: "25:99",
    color: "magenta",
  });
  assert.equal(bad.ok, false);
  if (!bad.ok) {
    assert.ok(bad.fieldErrors.title);
    assert.ok(bad.fieldErrors.description);
    assert.ok(bad.fieldErrors.location);
    assert.ok(bad.fieldErrors.eventDate);
    assert.ok(bad.fieldErrors.eventTime);
    assert.ok(bad.fieldErrors.color);
  }
});

test("date and time helpers handle valid and invalid inputs", () => {
  assert.equal(isValidIsoDate("2026-02-28"), true);
  assert.equal(isValidIsoDate("2026-02-29"), false);
  assert.equal(isValidIsoDate("2024-02-29"), true);
  assert.equal(normalizeEventTime("09:05:30"), "09:05");
  assert.equal(normalizeEventTime("24:00"), false);
  assert.equal(normalizeEventTime(null), null);
  assert.equal(formatEventDateItalian("2026-12-25"), "25/12/2026");
  assert.equal(formatEventTimeShort("18:45:00"), "18:45");
  assert.equal(formatEventTimeShort(null), null);

  assert.equal(parseMonthParam("2026-12"), "2026-12");
  assert.equal(parseMonthParam("2026-13", new Date("2026-12-07T12:00:00Z")), "2026-12");
  assert.equal(parseDateParam("2026-12-07"), "2026-12-07");
  assert.equal(parseDateParam("2026-02-30"), null);
  assert.deepEqual(getMonthDateBounds("2024-02"), {
    start: "2024-02-01",
    end: "2024-02-29",
  });
  assert.match(getRomeTodayIso(new Date("2026-12-07T23:30:00Z")), /^\d{4}-\d{2}-\d{2}$/);
});
