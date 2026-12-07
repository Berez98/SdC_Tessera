import { mkdir, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import sharp from "sharp";

const DEFAULT_SOURCE_PATH = path.resolve(process.cwd(), "Logo.jpeg");

async function loadTrimmedLogo(sourcePath = DEFAULT_SOURCE_PATH) {
  return sharp(sourcePath)
    .trim({ background: "#ffffff", threshold: 15 })
    .png()
    .toBuffer();
}

/**
 * Render a square PNG icon centered from Logo.jpeg at the requested size.
 */
export async function renderIconPng(
  size,
  { maskable = false, rounded = false, contentScale, sourcePath = DEFAULT_SOURCE_PATH } = {},
) {
  const scale = contentScale ?? (maskable ? 0.68 : rounded ? 0.86 : 0.84);
  const innerSize = Math.max(1, Math.round(size * scale));
  const trimmed = await loadTrimmedLogo(sourcePath);

  const resized = await sharp(trimmed)
    .resize(innerSize, innerSize, {
      fit: "contain",
      background: { r: 255, g: 255, b: 255, alpha: 1 },
    })
    .png()
    .toBuffer();

  const offset = Math.floor((size - innerSize) / 2);
  let pipeline = sharp({
    create: {
      width: size,
      height: size,
      channels: 4,
      background: { r: 255, g: 255, b: 255, alpha: 1 },
    },
  }).composite([{ input: resized, left: offset, top: offset }]);

  if (rounded) {
    const radius = Math.round(size * 0.2);
    const maskSvg = Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><rect x="0" y="0" width="${size}" height="${size}" rx="${radius}" ry="${radius}" fill="#ffffff"/></svg>`,
    );
    const composited = await pipeline.png().toBuffer();
    return sharp(composited)
      .composite([{ input: maskSvg, blend: "dest-in" }])
      .png()
      .toBuffer();
  }

  return pipeline
    .flatten({ background: "#ffffff" })
    .png()
    .toBuffer();
}

/**
 * Render a multi-size favicon.ico containing 16x16 and 32x32 PNG frames.
 */
export async function renderFaviconIco(sourcePath = DEFAULT_SOURCE_PATH) {
  const sizes = [16, 32];
  const frames = await Promise.all(
    sizes.map(async (size) => ({
      size,
      buffer: await renderIconPng(size, { rounded: true, sourcePath }),
    })),
  );

  const headerSize = 6;
  const entrySize = 16;
  const header = Buffer.alloc(headerSize);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type = ICO
  header.writeUInt16LE(frames.length, 4);

  const entries = [];
  let offset = headerSize + entrySize * frames.length;
  for (const { size, buffer } of frames) {
    const entry = Buffer.alloc(entrySize);
    entry.writeUInt8(size === 256 ? 0 : size, 0); // width
    entry.writeUInt8(size === 256 ? 0 : size, 1); // height
    entry.writeUInt8(0, 2); // colorCount
    entry.writeUInt8(0, 3); // reserved
    entry.writeUInt16LE(1, 4); // planes
    entry.writeUInt16LE(32, 6); // bitCount
    entry.writeUInt32LE(buffer.length, 8); // bytesInRes
    entry.writeUInt32LE(offset, 12); // imageOffset
    entries.push(entry);
    offset += buffer.length;
  }

  return Buffer.concat([header, ...entries, ...frames.map((frame) => frame.buffer)]);
}

export async function generatePwaIcons(
  publicDir = path.resolve(process.cwd(), "public"),
  sourcePath = DEFAULT_SOURCE_PATH,
) {
  const iconsDir = path.join(publicDir, "icons");
  await mkdir(iconsDir, { recursive: true });

  await Promise.all([
    writeFile(path.join(iconsDir, "logo.png"), await renderIconPng(256, { contentScale: 0.88, sourcePath })),
    writeFile(path.join(iconsDir, "icon-192.png"), await renderIconPng(192, { sourcePath })),
    writeFile(path.join(iconsDir, "icon-512.png"), await renderIconPng(512, { sourcePath })),
    writeFile(path.join(iconsDir, "icon-maskable-512.png"), await renderIconPng(512, { maskable: true, sourcePath })),
    writeFile(path.join(iconsDir, "favicon-32.png"), await renderIconPng(32, { rounded: true, sourcePath })),
    writeFile(path.join(publicDir, "apple-touch-icon.png"), await renderIconPng(180, { contentScale: 0.8, sourcePath })),
    writeFile(path.join(publicDir, "favicon.ico"), await renderFaviconIco(sourcePath)),
    unlink(path.join(iconsDir, "icon.svg")).catch((error) => {
      if (error?.code !== "ENOENT") throw error;
    }),
  ]);
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  await generatePwaIcons();
  console.log("PWA icons, logo, and favicons generated from Logo.jpeg");
}
