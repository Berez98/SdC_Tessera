import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const CSS_PATH = fileURLToPath(new URL("../app/globals.css", import.meta.url));

function parseThemeVariables(css, selector) {
  const match = css.match(new RegExp(`${selector}\\s*\\{([\\s\\S]*?)\\n\\}`));
  assert.ok(match, `blocco ${selector} non trovato in app/globals.css`);
  const variables = new Map();
  for (const [, name, value] of match[1].matchAll(/--([a-z0-9-]+):\s*(#[0-9a-f]{6})/g)) {
    variables.set(name, value);
  }
  return variables;
}

function linearChannel(channel) {
  const value = channel / 255;
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}

function relativeLuminance(hex) {
  const raw = hex.replace("#", "");
  return (
    0.2126 * linearChannel(parseInt(raw.slice(0, 2), 16))
    + 0.7152 * linearChannel(parseInt(raw.slice(2, 4), 16))
    + 0.0722 * linearChannel(parseInt(raw.slice(4, 6), 16))
  );
}

function contrastRatio(first, second) {
  const a = relativeLuminance(first);
  const b = relativeLuminance(second);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

const TEXT_PAIRS = [
  ["background", "on-surface"],
  ["background", "on-surface-variant"],
  ["surface-container-lowest", "on-surface"],
  ["surface-container-low", "on-surface-variant"],
  ["surface-container-high", "on-surface-variant"],
  ["surface-container-highest", "on-surface"],
  ["primary", "on-primary"],
  ["primary-hover", "on-primary-hover"],
  ["primary-soft", "on-primary-soft"],
  ["error", "on-error"],
  ["error-container", "on-error-container"],
  ["success-container", "on-success-container"],
  ["warning-container", "on-warning-container"],
  ["info-container", "on-info-container"],
];

const NON_TEXT_PAIRS = [
  ["surface-container-lowest", "outline"],
  ["surface-container-low", "outline"],
  ["background", "primary"],
  ["surface-container-lowest", "primary"],
];

for (const theme of ["root", "dark"]) {
  test(`contrast tokens in ${theme === "root" ? "light" : "dark"} mode meet WCAG thresholds`, () => {
    const css = readFileSync(CSS_PATH, "utf8");
    const variables = parseThemeVariables(css, theme === "root" ? ":root" : "\\.dark");
    assert.ok(variables.get("background"), "token background mancante");

    for (const [backgroundName, textName] of TEXT_PAIRS) {
      const background = variables.get(backgroundName);
      const text = variables.get(textName);
      assert.ok(background && text, `token mancanti: ${backgroundName}/${textName}`);
      const ratio = contrastRatio(background, text);
      assert.ok(
        ratio >= 4.5,
        `testo ${textName} su ${backgroundName} in ${theme}: contrasto ${ratio.toFixed(2)} < 4.5`,
      );
    }

    for (const [surfaceName, borderName] of NON_TEXT_PAIRS) {
      const surface = variables.get(surfaceName);
      const border = variables.get(borderName);
      assert.ok(surface && border, `token mancanti: ${surfaceName}/${borderName}`);
      const ratio = contrastRatio(surface, border);
      assert.ok(
        ratio >= 3,
        `contorno ${borderName} su ${surfaceName} in ${theme}: contrasto ${ratio.toFixed(2)} < 3`,
      );
    }
  });
}
