import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { deflateSync } from "node:zlib";

const BG_COLOR = [15, 23, 42, 255]; // #0f172a (slate-900)
const FG_COLOR = [248, 250, 252, 255]; // #f8fafc (slate-50)
const TRANSPARENT = [0, 0, 0, 0];

const crcTable = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buffer) {
  let c = 0xffffffff;
  for (let i = 0; i < buffer.length; i += 1) {
    c = crcTable[(c ^ buffer[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const typeBytes = Buffer.from(type, "ascii");
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBytes, data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([length, typeBytes, data, crc]);
}

function insideRoundedRect(x, y, size, radius) {
  if (x < 0 || y < 0 || x >= size || y >= size) return false;
  const cx = x < radius ? radius - 0.5 : x >= size - radius ? size - radius - 0.5 : x;
  const cy = y < radius ? radius - 0.5 : y >= size - radius ? size - radius - 0.5 : y;
  if (cx === x && cy === y) return true;
  const dx = x - cx;
  const dy = y - cy;
  return dx * dx + dy * dy <= radius * radius;
}

/**
 * Render a deterministic RGBA PNG buffer for the SdC Tessera monogram.
 */
export function renderIconPng(size, { maskable = false } = {}) {
  const stride = size * 4 + 1;
  const raw = Buffer.alloc(stride * size);
  const radius = maskable ? 0 : Math.round(size * 0.2);

  // Monogram "T" bounds: within central 60% safe zone for maskable
  const scale = maskable ? 0.52 : 0.62;
  const glyphSize = size * scale;
  const offset = (size - glyphSize) / 2;
  const barHeight = glyphSize * 0.22;
  const stemWidth = glyphSize * 0.24;
  const stemLeft = offset + (glyphSize - stemWidth) / 2;
  const stemRight = stemLeft + stemWidth;
  const top = offset;
  const bottom = offset + glyphSize;
  const left = offset;
  const right = offset + glyphSize;

  for (let y = 0; y < size; y += 1) {
    const rowStart = y * stride;
    raw[rowStart] = 0; // filter type None
    for (let x = 0; x < size; x += 1) {
      const idx = rowStart + 1 + x * 4;
      const inBg = maskable || insideRoundedRect(x, y, size, radius);
      const inTopBar = y >= top && y <= top + barHeight && x >= left && x <= right;
      const inStem = y >= top && y <= bottom && x >= stemLeft && x <= stemRight;
      const color = !inBg ? TRANSPARENT : (inTopBar || inStem) ? FG_COLOR : BG_COLOR;
      raw[idx] = color[0];
      raw[idx + 1] = color[1];
      raw[idx + 2] = color[2];
      raw[idx + 3] = color[3];
    }
  }

  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace

  const idat = deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    makeChunk("IHDR", ihdr),
    makeChunk("IDAT", idat),
    makeChunk("IEND", Buffer.alloc(0)),
  ]);
}

export function renderIconSvg() {
  return [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" role="img" aria-label="SdC Tessera">',
    '  <rect width="512" height="512" rx="102" fill="#0f172a" />',
    '  <rect x="97" y="97" width="318" height="70" rx="8" fill="#f8fafc" />',
    '  <rect x="218" y="97" width="76" height="318" rx="8" fill="#f8fafc" />',
    "</svg>",
    "",
  ].join("\n");
}

export async function generatePwaIcons(publicDir = path.resolve(process.cwd(), "public")) {
  const iconsDir = path.join(publicDir, "icons");
  await mkdir(iconsDir, { recursive: true });

  await Promise.all([
    writeFile(path.join(iconsDir, "icon-192.png"), renderIconPng(192)),
    writeFile(path.join(iconsDir, "icon-512.png"), renderIconPng(512)),
    writeFile(path.join(iconsDir, "icon-maskable-512.png"), renderIconPng(512, { maskable: true })),
    writeFile(path.join(publicDir, "apple-touch-icon.png"), renderIconPng(180)),
    writeFile(path.join(iconsDir, "icon.svg"), renderIconSvg(), "utf8"),
  ]);
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  await generatePwaIcons();
  console.log("PWA icons generated in public/icons/ and public/apple-touch-icon.png");
}
