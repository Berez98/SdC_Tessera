import assert from "node:assert/strict";
import { test } from "node:test";
import {
  PROFILE_THEME_CLASSES,
  PROFILE_THEME_VALUES,
  getProfileTheme,
  getProfileThemeClasses,
  isProfileTheme,
} from "./profile-themes.ts";

test("profile themes accept exactly the six documented values", () => {
  assert.deepEqual([...PROFILE_THEME_VALUES], [
    "slate", "indigo", "emerald", "rose", "amber", "violet",
  ]);
  for (const value of PROFILE_THEME_VALUES) {
    assert.equal(isProfileTheme(value), true);
    assert.equal(getProfileTheme(value), value);
  }
  for (const value of ["teal", "", "Slate", " slate", null, undefined, 1, true, {}, ["slate"]]) {
    assert.equal(isProfileTheme(value), false);
    assert.equal(getProfileTheme(value), "slate");
  }
});

test("every theme declares complete literal light and dark classes in its own color", () => {
  assert.equal(PROFILE_THEME_VALUES.length, 6);
  assert.equal(new Set(PROFILE_THEME_VALUES.map((value) => PROFILE_THEME_CLASSES[value].banner)).size, 6);
  for (const value of PROFILE_THEME_VALUES) {
    const classes = PROFILE_THEME_CLASSES[value];
    assert.deepEqual(Object.keys(classes).sort(), [
      "avatarRing", "badge", "banner", "button", "swatch",
    ]);
    for (const key of Object.keys(classes) as Array<keyof typeof classes>) {
      assert.equal(typeof classes[key], "string");
      assert.ok(classes[key].length > 0, `${value}.${key} must not be empty`);
      assert.ok(!classes[key].includes("${"), `${value}.${key} must be a literal class string`);
    }
    assert.match(
      classes.banner,
      new RegExp(`^bg-linear-to-r from-${value}-\\d+ to-${value}-\\d+ dark:from-${value}-\\d+ dark:to-${value}-\\d+$`),
    );
    assert.match(
      classes.avatarRing,
      new RegExp(`^ring-${value}-\\d+ dark:ring-${value}-\\d+$`),
    );
    assert.match(
      classes.badge,
      new RegExp(`^bg-${value}-100 text-${value}-800 dark:bg-${value}-\\d+(?:/\\d+)? dark:text-${value}-200$`),
    );
    assert.match(
      classes.button,
      new RegExp(`^bg-${value}-\\d+ text-white hover:bg-${value}-\\d+ dark:bg-${value}-\\d+ dark:hover:bg-${value}-\\d+$`),
    );
    assert.equal(classes.swatch, `bg-${value}-500`);
  }
});

test("class lookup falls back to the slate theme for unknown values", () => {
  assert.equal(getProfileThemeClasses("emerald"), PROFILE_THEME_CLASSES.emerald);
  assert.equal(getProfileThemeClasses("rose"), PROFILE_THEME_CLASSES.rose);
  assert.equal(getProfileThemeClasses("teal"), PROFILE_THEME_CLASSES.slate);
  assert.equal(getProfileThemeClasses(null), PROFILE_THEME_CLASSES.slate);
});
