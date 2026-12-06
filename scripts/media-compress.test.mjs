import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import ts from "typescript";
import { chromium } from "@playwright/test";

const source = await readFile(new URL("../lib/media/compress-image.ts", import.meta.url), "utf8");
const compiled = ts.transpile(source, {
  target: ts.ScriptTarget.ES2022,
  module: ts.ModuleKind.ESNext,
});
const browser = await chromium.launch();
const page = await browser.newPage();
await page.setContent("<!doctype html><html><body></body></html>");
await page.addScriptTag({
  type: "module",
  content: `${compiled}
window.compressImageForTest = compressImage;
window.compressAvatarForTest = compressAvatar;`,
});

async function makeJpeg(page, width, height, sizeLimit) {
  return page.evaluate(async ({ width, height, sizeLimit }) => {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Missing Canvas 2D");
    context.fillStyle = "#316a92";
    context.fillRect(0, 0, width, height);
    const jpeg = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.9));
    if (!jpeg) throw new Error("JPEG encoder unavailable");
    const jpegBytes = new Uint8Array(await jpeg.arrayBuffer());
    const padded = sizeLimit === undefined ? jpegBytes : new Uint8Array(sizeLimit);
    if (sizeLimit !== undefined) padded.set(jpegBytes);
    window.fixtureJpeg = new File([padded], "fixture.jpg", { type: "image/jpeg" });
    return window.fixtureJpeg.size;
  }, { width, height, sizeLimit });
}

async function avatarOf(fixture) {
  return page.evaluate(async (fixture) => {
    const blob = await window.compressAvatarForTest(window[fixture]);
    const bitmap = await createImageBitmap(blob);
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const context = canvas.getContext("2d");
    context.drawImage(bitmap, 0, 0);
    const corner = Array.from(context.getImageData(0, 0, 1, 1).data);
    const center = Array.from(
      context.getImageData(Math.floor(bitmap.width / 2), Math.floor(bitmap.height / 2), 1, 1).data,
    );
    const dimensions = { width: bitmap.width, height: bitmap.height };
    bitmap.close();
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const text = new TextDecoder().decode(bytes);
    return { type: blob.type, size: blob.size, dimensions, corner, center, hasExif: text.includes("Exif") };
  }, fixture);
}

async function avatarError(fixture) {
  return page.evaluate(async (fixture) => {
    try {
      await window.compressAvatarForTest(window[fixture]);
      return null;
    } catch (error) {
      return { name: error.name, code: error.code, message: error.message };
    }
  }, fixture);
}

test("compresses large photos, respects EXIF orientation and strips metadata", async () => {
  await makeJpeg(page, 2000, 1000);
  await page.evaluate(async () => {
    const bytes = new Uint8Array(await window.fixtureJpeg.arrayBuffer());
    const tiff = new Uint8Array(44);
    tiff.set([0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00]);
    const view = new DataView(tiff.buffer);
    view.setUint16(8, 2, true);
    view.setUint16(10, 0x0112, true);
    view.setUint16(12, 3, true);
    view.setUint32(14, 1, true);
    view.setUint16(18, 6, true);
    view.setUint16(22, 0x8825, true);
    view.setUint16(24, 4, true);
    view.setUint32(26, 1, true);
    view.setUint32(30, 38, true);
    view.setUint16(38, 0, true);
    view.setUint32(40, 0, true);
    const signature = new TextEncoder().encode("Exif\u0000\u0000");
    const payload = new Uint8Array(signature.length + tiff.length);
    payload.set(signature);
    payload.set(tiff, signature.length);
    const segmentLength = payload.length + 2;
    const segment = new Uint8Array(4 + payload.length);
    segment.set([0xff, 0xe1, segmentLength >> 8, segmentLength & 0xff], 0);
    segment.set(payload, 4);
    window.fixtureExif = new File(
      [bytes.slice(0, 2), segment, bytes.slice(2)],
      "fixture-with-exif.jpg",
      { type: "image/jpeg" },
    );
  });
  const result = await page.evaluate(async () => {
    const blob = await window.compressImageForTest(window.fixtureExif);
    const bitmap = await createImageBitmap(blob);
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const text = new TextDecoder().decode(bytes);
    const dimensions = { width: bitmap.width, height: bitmap.height };
    bitmap.close();
    return { type: blob.type, size: blob.size, dimensions, hasExif: text.includes("Exif") };
  });
  assert.equal(result.type, "image/webp");
  assert.ok(result.size < 1024 * 1024);
  assert.ok(Math.max(result.dimensions.width, result.dimensions.height) <= 1600);
  assert.ok(Math.abs(result.dimensions.width / result.dimensions.height - 0.5) < 0.01);
  assert.equal(result.hasExif, false);

  await makeJpeg(page, 40, 20);
  const smallDimensions = await page.evaluate(async () => {
    const blob = await window.compressImageForTest(window.fixtureJpeg);
    const bitmap = await createImageBitmap(blob);
    const dimensions = { width: bitmap.width, height: bitmap.height };
    bitmap.close();
    return { type: blob.type, dimensions };
  });
  assert.equal(smallDimensions.type, "image/webp");
  assert.deepEqual(smallDimensions.dimensions, { width: 40, height: 20 });
});

test("rejects oversized originals and compressed outputs at the exact limits", async () => {
  await makeJpeg(page, 20, 20, 10 * 1024 * 1024 + 1);
  const originalError = await page.evaluate(async () => {
    try {
      await window.compressImageForTest(window.fixtureJpeg);
      return null;
    } catch (error) {
      return { name: error.name, code: error.code };
    }
  });
  assert.deepEqual(originalError, { name: "ImageCompressionError", code: "too-large" });

  await makeJpeg(page, 20, 20, 10 * 1024 * 1024);
  const exactOriginalLimit = await page.evaluate(async () => {
    const blob = await window.compressImageForTest(window.fixtureJpeg);
    return { type: blob.type, size: blob.size };
  });
  assert.equal(exactOriginalLimit.type, "image/webp");
  assert.ok(exactOriginalLimit.size < 1024 * 1024);

  await makeJpeg(page, 20, 20);
  const compressedError = await page.evaluate(async () => {
    const originalToBlob = HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob = function (callback) {
      callback(new Blob([new Uint8Array(1024 * 1024)], { type: "image/webp" }));
    };
    try {
      await window.compressImageForTest(window.fixtureJpeg);
      return null;
    } catch (error) {
      return { name: error.name, code: error.code };
    } finally {
      HTMLCanvasElement.prototype.toBlob = originalToBlob;
    }
  });
  assert.deepEqual(
    compressedError,
    { name: "ImageCompressionError", code: "compressed-too-large" },
  );
});

test("does not fall back when the file cannot be decoded or WebP is unavailable", async () => {
  const decodeError = await page.evaluate(async () => {
    try {
      await window.compressImageForTest(new File(["not an image"], "invalid.jpg", {
        type: "image/jpeg",
      }));
      return null;
    } catch (error) {
      return error.code;
    }
  });
  assert.equal(decodeError, "invalid-image");

  await makeJpeg(page, 20, 20);
  const encoderError = await page.evaluate(async () => {
    const originalToBlob = HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob = function (callback) {
      callback(new Blob(["not WebP"], { type: "image/png" }));
    };
    try {
      await window.compressImageForTest(window.fixtureJpeg);
      return null;
    } catch (error) {
      return error.code;
    } finally {
      HTMLCanvasElement.prototype.toBlob = originalToBlob;
    }
  });
  assert.equal(encoderError, "webp-unavailable");
});

test("compressAvatar crops a centered square, caps it at 400 and strips metadata", async () => {
  await makeJpeg(page, 1600, 800);
  const large = await avatarOf("fixtureJpeg");
  assert.equal(large.type, "image/webp");
  assert.deepEqual(large.dimensions, { width: 400, height: 400 });
  assert.ok(large.size < 512 * 1024);
  assert.equal(large.hasExif, false);

  await makeJpeg(page, 64, 48);
  const small = await avatarOf("fixtureJpeg");
  assert.deepEqual(small.dimensions, { width: 48, height: 48 });
  assert.equal(small.type, "image/webp");

  await makeJpeg(page, 400, 400);
  const exact = await avatarOf("fixtureJpeg");
  assert.deepEqual(exact.dimensions, { width: 400, height: 400 });

  await page.evaluate(async () => {
    const canvas = document.createElement("canvas");
    canvas.width = 400;
    canvas.height = 200;
    const context = canvas.getContext("2d");
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, 400, 200);
    context.fillStyle = "#000000";
    context.fillRect(100, 0, 200, 200);
    const jpeg = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.9));
    window.fixtureMarked = new File([jpeg], "marked.jpg", { type: "image/jpeg" });
  });
  const marked = await avatarOf("fixtureMarked");
  assert.deepEqual(marked.dimensions, { width: 200, height: 200 });
  assert.ok(marked.corner[0] < 48, `center crop keeps the centered square: corner ${marked.corner}`);
  assert.ok(marked.center[0] < 48, `center crop keeps the centered square: center ${marked.center}`);
});

test("compressAvatar decodes with the visual orientation and releases resources", async () => {
  await makeJpeg(page, 2000, 1000);
  const probe = await page.evaluate(async () => {
    const original = window.createImageBitmap;
    const calls = [];
    let closed = false;
    window.createImageBitmap = async (file, options) => {
      calls.push(options?.imageOrientation ?? null);
      const bitmap = await original(file, options);
      const close = bitmap.close.bind(bitmap);
      bitmap.close = () => {
        closed = true;
        close();
      };
      return bitmap;
    };
    try {
      await window.compressAvatarForTest(window.fixtureJpeg);
    } finally {
      window.createImageBitmap = original;
    }
    return { calls, closed };
  });
  assert.deepEqual(probe.calls, ["from-image"]);
  assert.equal(probe.closed, true);
});

test("compressAvatar rejects oversized originals and outputs at the exact limits", async () => {
  await makeJpeg(page, 20, 20, 10 * 1024 * 1024 + 1);
  assert.deepEqual(await avatarError("fixtureJpeg"), {
    name: "ImageCompressionError",
    code: "too-large",
    message: "L'avatar originale non puo superare 10 MiB.",
  });

  await makeJpeg(page, 20, 20, 10 * 1024 * 1024);
  const exactOriginal = await avatarOf("fixtureJpeg");
  assert.equal(exactOriginal.type, "image/webp");

  await makeJpeg(page, 20, 20);
  for (const [size, code] of [[512 * 1024, "compressed-too-large"], [512 * 1024 - 1, null]]) {
    const outcome = await page.evaluate(async (size) => {
      const originalToBlob = HTMLCanvasElement.prototype.toBlob;
      HTMLCanvasElement.prototype.toBlob = function (callback) {
        callback(new Blob([new Uint8Array(size)], { type: "image/webp" }));
      };
      try {
        const blob = await window.compressAvatarForTest(window.fixtureJpeg);
        return { code: null, size: blob.size };
      } catch (error) {
        return { code: error.code, message: error.message };
      } finally {
        HTMLCanvasElement.prototype.toBlob = originalToBlob;
      }
    }, size);
    assert.equal(outcome.code, code);
    if (code) assert.equal(outcome.message, "L'avatar compresso deve essere inferiore a 512 KB.");
  }
});

test("compressAvatar fails explicitly on undecodable files and missing WebP", async () => {
  await page.evaluate(() => {
    window.fixtureInvalid = new File(["not an image"], "invalid.jpg", { type: "image/jpeg" });
  });
  assert.deepEqual(await avatarError("fixtureInvalid"), {
    name: "ImageCompressionError",
    code: "invalid-image",
    message: "Il file selezionato non e un'immagine decodificabile.",
  });

  await makeJpeg(page, 20, 20);
  const encoderError = await page.evaluate(async () => {
    const originalToBlob = HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob = function (callback) {
      callback(new Blob(["not WebP"], { type: "image/png" }));
    };
    try {
      await window.compressAvatarForTest(window.fixtureJpeg);
      return null;
    } catch (error) {
      return error.code;
    } finally {
      HTMLCanvasElement.prototype.toBlob = originalToBlob;
    }
  });
  assert.equal(encoderError, "webp-unavailable");
});

test.after(async () => {
  await page.close();
  await browser.close();
});
