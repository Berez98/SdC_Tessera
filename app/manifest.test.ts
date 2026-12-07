import assert from "node:assert/strict";
import { test } from "node:test";
import manifest from "./manifest.ts";

test("manifest exposes required PWA metadata and icons", () => {
  const result = manifest();
  assert.equal(result.id, "/");
  assert.equal(result.name, "SdC Tessera");
  assert.equal(result.short_name, "SdC Tessera");
  assert.ok(typeof result.description === "string" && result.description.length > 0);
  assert.equal(result.start_url, "/");
  assert.equal(result.scope, "/");
  assert.equal(result.display, "standalone");
  assert.equal(result.orientation, "portrait");
  assert.equal(result.background_color, "#f8fafc");
  assert.equal(result.theme_color, "#0f172a");
  assert.deepEqual(result.icons, [
    { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
    { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
    { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
  ]);
});
