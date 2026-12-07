import assert from "node:assert/strict";
import { test } from "node:test";
import {
  APP_THEME_VALUES,
  THEME_STORAGE_KEY,
  getNextToggledTheme,
  parseThemePreference,
  readStoredThemePreference,
  resolveEffectiveTheme,
  writeStoredThemePreference,
} from "./client.ts";

test("parseThemePreference accepts system, light, dark and falls back to system", () => {
  assert.deepEqual([...APP_THEME_VALUES], ["system", "light", "dark"]);
  assert.equal(parseThemePreference("system"), "system");
  assert.equal(parseThemePreference("light"), "light");
  assert.equal(parseThemePreference("dark"), "dark");
  for (const invalid of ["auto", "", null, undefined, 123, {}]) {
    assert.equal(parseThemePreference(invalid), "system");
  }
});

test("resolveEffectiveTheme respects explicit override and system preference", () => {
  assert.equal(resolveEffectiveTheme("light", true), "light");
  assert.equal(resolveEffectiveTheme("light", false), "light");
  assert.equal(resolveEffectiveTheme("dark", false), "dark");
  assert.equal(resolveEffectiveTheme("dark", true), "dark");
  assert.equal(resolveEffectiveTheme("system", true), "dark");
  assert.equal(resolveEffectiveTheme("system", false), "light");
});

test("readStoredThemePreference and writeStoredThemePreference handle storage and errors safely", () => {
  const map = new Map<string, string>();
  const mockStorage = {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
  };

  assert.equal(readStoredThemePreference(mockStorage), "system");
  writeStoredThemePreference("dark", mockStorage);
  assert.equal(map.get(THEME_STORAGE_KEY), "dark");
  assert.equal(readStoredThemePreference(mockStorage), "dark");

  map.set(THEME_STORAGE_KEY, "invalid-value");
  assert.equal(readStoredThemePreference(mockStorage), "system");

  const brokenStorage = {
    getItem: () => {
      throw new Error("denied");
    },
    setItem: () => {
      throw new Error("denied");
    },
  };
  assert.equal(readStoredThemePreference(brokenStorage), "system");
  assert.doesNotThrow(() => writeStoredThemePreference("light", brokenStorage));
});

test("getNextToggledTheme inverts the effective theme across system and explicit modes", () => {
  assert.equal(getNextToggledTheme("system", true), "light");
  assert.equal(getNextToggledTheme("system", false), "dark");
  assert.equal(getNextToggledTheme("dark", false), "light");
  assert.equal(getNextToggledTheme("dark", true), "light");
  assert.equal(getNextToggledTheme("light", true), "dark");
  assert.equal(getNextToggledTheme("light", false), "dark");
});
