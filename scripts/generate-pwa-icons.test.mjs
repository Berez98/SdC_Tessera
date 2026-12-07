import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { test } from "node:test";
import { renderFaviconIco, renderIconPng } from "./generate-pwa-icons.mjs";

const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

function readPngDimensions(buffer) {
  assert.ok(buffer.subarray(0, 8).equals(PNG_SIGNATURE), "Valid PNG signature");
  assert.equal(buffer.subarray(12, 16).toString("ascii"), "IHDR", "First chunk is IHDR");
  return {
    width: buffer.readUInt32BE(16),
    height: buffer.readUInt32BE(20),
  };
}

function assertValidFaviconIco(buffer) {
  assert.equal(buffer.readUInt16LE(0), 0, "ICO reserved header must be 0");
  assert.equal(buffer.readUInt16LE(2), 1, "ICO type must be 1");
  const count = buffer.readUInt16LE(4);
  assert.equal(count, 2, "ICO should contain 16x16 and 32x32 entries");

  const sizes = [];
  for (let i = 0; i < count; i += 1) {
    const entryOffset = 6 + i * 16;
    const width = buffer.readUInt8(entryOffset) || 256;
    const height = buffer.readUInt8(entryOffset + 1) || 256;
    const bytesInRes = buffer.readUInt32LE(entryOffset + 8);
    const imageOffset = buffer.readUInt32LE(entryOffset + 12);
    const pngSlice = buffer.subarray(imageOffset, imageOffset + bytesInRes);
    assert.deepEqual(readPngDimensions(pngSlice), { width, height });
    sizes.push(width);
  }

  assert.deepEqual(sizes, [16, 32]);
}

test("renderIconPng and renderFaviconIco produce valid assets at requested dimensions", async () => {
  for (const [size, options] of [
    [192, { maskable: false }],
    [512, { maskable: false }],
    [512, { maskable: true }],
    [180, { maskable: false }],
    [256, { contentScale: 0.88 }],
    [32, { rounded: true }],
  ]) {
    const png = await renderIconPng(size, options);
    assert.deepEqual(readPngDimensions(png), { width: size, height: size });
  }

  const ico = await renderFaviconIco();
  assertValidFaviconIco(ico);
});

test("committed PWA icons, site logo, and favicons exist with expected dimensions", async () => {
  const publicDir = path.resolve(process.cwd(), "public");
  const expected = [
    ["icons/icon-192.png", 192],
    ["icons/icon-512.png", 512],
    ["icons/icon-maskable-512.png", 512],
    ["icons/logo.png", 256],
    ["icons/favicon-32.png", 32],
    ["apple-touch-icon.png", 180],
  ];

  for (const [relPath, size] of expected) {
    const buf = await readFile(path.join(publicDir, relPath));
    assert.deepEqual(readPngDimensions(buf), { width: size, height: size }, relPath);
  }

  const icoBuf = await readFile(path.join(publicDir, "favicon.ico"));
  assertValidFaviconIco(icoBuf);
});
