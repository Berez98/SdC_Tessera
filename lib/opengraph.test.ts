import assert from "node:assert/strict";
import { test } from "node:test";
import type { LookupAddress } from "node:dns";
import {
  fetchOpenGraph,
  isPublicIpAddress,
  parseHttpUrl,
  parseOpenGraphHtml,
  type OpenGraphNetwork,
} from "./opengraph.ts";

const publicAddress: LookupAddress = { address: "93.184.216.34", family: 4 };

function htmlResponse(html: string) {
  return {
    status: 200,
    headers: { "content-type": "text/html; charset=utf-8" },
    body: Buffer.from(html),
  };
}

test("parses OpenGraph regardless of attribute order and falls back to title", () => {
  const result = parseOpenGraphHtml(
    `<!doctype html><html><head>
      <title>Fallback &amp; title</title>
      <meta content="A &amp; B" property="og:description">
      <meta content="../cover.jpg" property="og:image">
      <meta content="Open &amp; Graph" property="og:title">
    </head></html>`,
    new URL("https://public.example/articles/one"),
  );
  assert.deepEqual(result, {
    title: "Open & Graph",
    description: "A & B",
    imageUrl: "https://public.example/cover.jpg",
  });

  assert.equal(parseOpenGraphHtml(
    "<title>Fallback &amp; title</title>",
    new URL("https://public.example"),
  ).title, "Fallback & title");
});

test("rejects localhost and non-public IPv4/IPv6 ranges", () => {
  for (const address of [
    "127.0.0.1",
    "10.1.2.3",
    "172.20.1.1",
    "192.168.1.1",
    "169.254.1.1",
    "100.64.0.1",
    "0.0.0.0",
    "224.0.0.1",
    "::",
    "::1",
    "fc00::1",
    "fe80::1",
    "::ffff:127.0.0.1",
    "2001:db8::1",
  ]) {
    assert.equal(isPublicIpAddress(address), false, address);
  }
  assert.equal(isPublicIpAddress("8.8.8.8"), true);
  assert.equal(isPublicIpAddress("2606:4700:4700::1111"), true);
  assert.equal(parseHttpUrl("http://2130706433")?.hostname, "127.0.0.1");
  assert.equal(parseHttpUrl("http://0x7f000001")?.hostname, "127.0.0.1");
  assert.equal(parseHttpUrl("file:///etc/passwd"), null);
  assert.equal(parseHttpUrl("https://user:pass@public.example"), null);
  assert.equal(
    parseOpenGraphHtml(
      "<meta property=og:image content='http://127.0.0.1/secret'>",
      new URL("https://public.example"),
    ).imageUrl,
    null,
  );
});

test("does not make requests to literal private addresses or mixed DNS answers", async () => {
  let requestCount = 0;
  const network: OpenGraphNetwork = {
    lookup: async () => [
      publicAddress,
      { address: "10.0.0.1", family: 4 },
    ],
    request: async () => {
      requestCount++;
      return htmlResponse("<title>must not fetch</title>");
    },
  };
  assert.deepEqual(await fetchOpenGraph("http://127.0.0.1/", network), {
    ok: false,
    reason: "unsafe-destination",
  });
  assert.deepEqual(await fetchOpenGraph("https://public.example/", network), {
    ok: false,
    reason: "unsafe-destination",
  });
  assert.equal(requestCount, 0);
});

test("pins each request to the address verified before the connection", async () => {
  let lookups = 0;
  const requestedAddresses: string[] = [];
  const network: OpenGraphNetwork = {
    lookup: async () => {
      lookups++;
      return [publicAddress];
    },
    request: async (_url, address) => {
      requestedAddresses.push(address.address);
      return htmlResponse("<meta property=og:title content='Pinned'>");
    },
  };

  assert.deepEqual(await fetchOpenGraph("https://public.example/article", network), {
    ok: true,
    metadata: { title: "Pinned", description: null, imageUrl: null },
  });
  assert.equal(lookups, 1);
  assert.deepEqual(requestedAddresses, ["93.184.216.34"]);
});

test("revalidates redirect destinations and enforces response limits and encoding", async () => {
  let requests = 0;
  const redirectNetwork: OpenGraphNetwork = {
    lookup: async (host) => host === "public.example"
      ? [publicAddress]
      : [{ address: "127.0.0.1", family: 4 }],
    request: async () => {
      requests++;
      return {
        status: 302,
        headers: { location: "http://localhost/private" },
        body: Buffer.alloc(0),
      };
    },
  };
  assert.deepEqual(await fetchOpenGraph("https://public.example", redirectNetwork), {
    ok: false,
    reason: "unsafe-destination",
  });
  assert.equal(requests, 1);

  const malformedRedirect: OpenGraphNetwork = {
    lookup: async () => [publicAddress],
    request: async () => ({
      status: 302,
      headers: { location: "http://[" },
      body: Buffer.alloc(0),
    }),
  };
  assert.deepEqual(await fetchOpenGraph("https://public.example", malformedRedirect), {
    ok: false,
    reason: "unsafe-destination",
  });

  const oversized: OpenGraphNetwork = {
    lookup: async () => [publicAddress],
    request: async () => ({
      ...htmlResponse(""),
      body: Buffer.alloc(512 * 1024 + 1),
    }),
  };
  assert.deepEqual(await fetchOpenGraph("https://public.example", oversized), {
    ok: false,
    reason: "response-too-large",
  });

  const compressed: OpenGraphNetwork = {
    lookup: async () => [publicAddress],
    request: async () => ({
      ...htmlResponse("<title>Hidden</title>"),
      headers: {
        "content-type": "text/html",
        "content-encoding": "gzip",
      },
    }),
  };
  assert.deepEqual(await fetchOpenGraph("https://public.example", compressed), {
    ok: false,
    reason: "unsupported-encoding",
  });
});

test("falls back after the four-second total deadline", async () => {
  const hanging: OpenGraphNetwork = {
    lookup: async () => [publicAddress],
    request: async () => new Promise(() => {}),
  };
  assert.deepEqual(await fetchOpenGraph("https://public.example", hanging), {
    ok: false,
    reason: "timeout",
  });
});
