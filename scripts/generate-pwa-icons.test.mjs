import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { test } from "node:test";
import { renderIconPng, renderIconSvg } from "./generate-pwa-icons.mjs";

const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

function readPngDimensions(buffer) {
  assert.ok(buffer.subarray(0, 8).equals(PNG_SIGNATURE), "Valid PNG signature");
  assert.equal(buffer.subarray(12, 16).toString("ascii"), "IHDR", "First chunk is IHDR");
  return {
    width: buffer.readUInt32BE(16),
    height: buffer.readUInt32BE(20),
  };
}

test("renderIconPng produces valid PNGs at requested dimensions", () => {
  for (const [size, maskable] of [[192, false], [512, false], [512, true], [180, false]]) {
    const png = renderIconPng(size, { maskable });
    assert.deepEqual(readPngDimensions(png), { width: size, height: size });
  }
  assert.match(renderIconSvg(), /viewBox="0 0 512 512"/);
});

test("committed PWA icons exist with expected dimensions", async () => {
  const publicDir = path.resolve(process.cwd(), "public");
  const expected = [
    ["icons/icon-192.png", 192],
    ["icons/icon-512.png", 512],
    ["icons/icon-maskable-512.png", 512],
    ["apple-touch-icon.png", 180],
  ];

  for (const [relPath, size] of expected) {
    const buf = await readFile(path.join(publicDir, relPath));
    assert.deepEqual(readPngDimensions(buf), { width: size, height: size }, relPath);
  }
});
