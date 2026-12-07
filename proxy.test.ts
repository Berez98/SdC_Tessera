import assert from "node:assert/strict";
import { beforeEach, mock, test } from "node:test";
import { NextRequest } from "next/server.js";
import type { CookieMethodsServer } from "@supabase/ssr";

const state: {
  user: { id: string } | null;
  role: string | null;
  profileError: { code: string } | null;
  refresh: boolean;
} = { user: null, role: null, profileError: null, refresh: false };

mock.module("@supabase/ssr", {
  exports: {
    createServerClient: (_url: string, _key: string, options: { cookies: CookieMethodsServer }) => ({
      auth: {
        getUser: async () => {
          if (state.refresh) {
            await options.cookies.setAll?.(
              [{ name: "test-session", value: "renewed", options: { path: "/", sameSite: "lax", maxAge: 3600 } }],
              { "Cache-Control": "private, no-store", Pragma: "no-cache" },
            );
          }
          return { data: { user: state.user }, error: null };
        },
      },
      from: () => ({
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({
              data: state.role ? { role: state.role } : null,
              error: state.profileError,
            }),
          }),
        }),
      }),
    }),
  },
});

const { proxy, config } = await import("./proxy.ts");
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_dummy";

beforeEach(() => {
  Object.assign(state, { user: null, role: null, profileError: null, refresh: false });
});

test("anonymous routes redirect to login, but login stays public", async () => {
  const protectedResponse = await proxy(new NextRequest("https://app.test/private"));
  assert.equal(new URL(protectedResponse.headers.get("location")!).pathname, "/login");
  const publicResponse = await proxy(new NextRequest("https://app.test/login"));
  assert.equal(publicResponse.headers.get("location"), null);
});

test("authenticated login redirects home and admin role is checked", async () => {
  state.user = { id: "test-user" };
  state.role = "user";
  for (const path of ["/login", "/admin", "/admin/users"]) {
    const response = await proxy(new NextRequest(`https://app.test${path}`));
    assert.equal(new URL(response.headers.get("location")!).pathname, "/");
  }
  state.role = "admin";
  assert.equal((await proxy(new NextRequest("https://app.test/admin/users"))).headers.get("location"), null);
  state.role = "user";
  assert.equal((await proxy(new NextRequest("https://app.test/administrator"))).headers.get("location"), null);
});

test("missing profile and database errors never grant admin access", async (t) => {
  state.user = { id: "test-user" };
  assert.equal(new URL((await proxy(new NextRequest("https://app.test/admin/users"))).headers.get("location")!).pathname, "/");
  state.role = "admin";
  state.profileError = { code: "database_unavailable" };
  const log = t.mock.method(console, "error", () => {});
  const response = await proxy(new NextRequest("https://app.test/admin/users"));
  assert.equal(new URL(response.headers.get("location")!).pathname, "/");
  assert.equal(log.mock.callCount(), 1);
  assert.deepEqual(log.mock.calls[0].arguments[1], { code: "database_unavailable" });
});

test("refresh cookies, options and cache headers survive next and redirect responses", async () => {
  state.user = { id: "test-user" };
  state.role = "user";
  state.refresh = true;
  for (const path of ["/", "/login"]) {
    const request = new NextRequest(`https://app.test${path}`);
    const response = await proxy(request);
    assert.equal(request.cookies.get("test-session")?.value, "renewed");
    assert.equal(response.cookies.get("test-session")?.value, "renewed");
    assert.match(response.headers.get("set-cookie")!, /SameSite=lax/i);
    assert.match(response.headers.get("set-cookie")!, /Max-Age=3600/i);
    assert.equal(response.headers.get("cache-control"), "private, no-store");
    assert.equal(response.headers.get("pragma"), "no-cache");
  }
});

test("matcher excludes public PWA assets and keeps app routes protected", () => {
  const pattern = config.matcher[0];
  const regex = new RegExp(`^${pattern}$`);
  for (const excluded of [
    "/sw.js",
    "/manifest.webmanifest",
    "/favicon.ico",
    "/icons/logo.png",
    "/icons/favicon-32.png",
    "/icons/icon-192.png",
    "/apple-touch-icon.png",
    "/api/cron/finalize-event-polls",
  ]) {
    assert.equal(regex.test(excluded), false, `${excluded} should be excluded`);
  }
  for (const protectedPath of [
    "/",
    "/calendar",
    "/settings/profile",
    "/admin/polls",
    "/api/cron/finalize-event-polls/extra",
    "/sw.js.backup",
  ]) {
    assert.equal(regex.test(protectedPath), true, `${protectedPath} should match`);
  }
});
