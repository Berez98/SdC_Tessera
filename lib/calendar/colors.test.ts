import assert from "node:assert/strict";
import { test } from "node:test";
import {
  DEFAULT_EVENT_COLOR,
  EVENT_COLOR_STYLES,
  EVENT_COLOR_VALUES,
  getEventColor,
  getEventColorStyle,
  isEventColor,
} from "./colors.ts";

test("event color palette defines all expected colors and styles", () => {
  assert.deepEqual(EVENT_COLOR_VALUES, [
    "blue",
    "emerald",
    "rose",
    "amber",
    "violet",
    "cyan",
    "orange",
    "slate",
  ]);

  for (const color of EVENT_COLOR_VALUES) {
    const style = EVENT_COLOR_STYLES[color];
    assert.ok(style.label.length > 0);
    assert.ok(style.circle.includes("rounded-full") === false && style.circle.length > 0);
    assert.ok(style.dot.length > 0);
    assert.ok(style.badge.length > 0);
    assert.ok(style.swatch.length > 0);
    assert.ok(style.border.length > 0);
    assert.equal(isEventColor(color), true);
  }

  assert.equal(isEventColor("neon"), false);
  assert.equal(isEventColor(null), false);
  assert.equal(getEventColor("emerald"), "emerald");
  assert.equal(getEventColor("unknown"), DEFAULT_EVENT_COLOR);
  assert.equal(getEventColorStyle("unknown"), EVENT_COLOR_STYLES[DEFAULT_EVENT_COLOR]);
});
