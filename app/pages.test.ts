import { mock } from "node:test";
import { createElement, type PropsWithChildren } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { test, expect } from "@playwright/test";
import type { ProfileResult } from "../lib/auth/session";
import type { Tables } from "../lib/supabase/database.types";

class RedirectSignal extends Error {
  path: string;
  constructor(path: string) {
    super("Redirect");
    this.path = path;
  }
}

const authorized: ProfileResult = {
  ok: true,
  user: {
    id: "test-admin", aud: "authenticated", app_metadata: {}, user_metadata: {},
    created_at: "2026-11-29T00:00:00Z",
  },
  profile: {
    id: "test-admin", username: "test_admin", display_name: "Administrator",
    role: "admin", created_at: "2026-11-29T00:00:00Z",
  },
};
let current: ProfileResult = authorized;
let authorization: ProfileResult = authorized;
let queries = 0;
let queryResult: {
  data: Pick<Tables<"profiles">, "username" | "display_name" | "role" | "created_at">[] | null;
  error: { code: string } | null;
} = { data: [], error: null };

mock.module(new URL("../lib/auth/session.ts", import.meta.url).href, { exports: {
  getCurrentProfile: async () => current,
  requireAdmin: async () => authorization,
} });
mock.module(new URL("../lib/supabase/server.ts", import.meta.url).href, { exports: {
  createClient: async () => ({
    from: () => {
      queries++;
      return { select: () => ({ order: () => ({ order: async () => queryResult }) }) };
    },
  }),
} });
mock.module(new URL("./components/auth-forms.tsx", import.meta.url).href, { exports: {
  LogoutButton: () => createElement("button", null, "Esci"),
  CreateUserForm: () => createElement("form"),
} });
mock.module("next/link.js", { exports: {
  default: ({ href, children }: PropsWithChildren<{ href: string }>) =>
    createElement("a", { href }, children),
} });
mock.module("next/navigation.js", { exports: {
  redirect: (path: string) => { throw new RedirectSignal(path); },
} });

const { default: Home } = await import("./page.tsx");
const { default: AdminUsersPage } = await import("./admin/users/page.tsx");

test.beforeEach(() => {
  current = authorized;
  authorization = authorized;
  queries = 0;
  queryResult = { data: [], error: null };
});

test("shell distinguishes missing profile from database failure and still offers logout", async () => {
  for (const failure of [
    { ok: false, code: "profile_missing", message: "Profilo non configurato." },
    { ok: false, code: "database", message: "Impossibile caricare il profilo. Riprova." },
  ] as const) {
    current = failure;
    const html = renderToStaticMarkup(await Home());
    expect(html).toContain(failure.message);
    expect(html).toContain('role="alert"');
    expect(html).toContain("Esci");
    expect(html).not.toContain("Gestione utenti");
  }
});

test("admin page denies access before querying users", async () => {
  for (const [code, path] of [
    ["unauthenticated", "/login"], ["forbidden", "/"],
  ] as const) {
    authorization = { ok: false, code, message: "Accesso negato" };
    try {
      await AdminUsersPage();
      throw new Error("Unauthorized page did not redirect");
    } catch (error) {
      expect(error).toBeInstanceOf(RedirectSignal);
      if (error instanceof RedirectSignal) expect(error.path).toBe(path);
    }
  }
  expect(queries).toBe(0);
});

test("user list distinguishes empty data from database errors", async () => {
  const empty = renderToStaticMarkup(await AdminUsersPage());
  expect(empty).toContain("Nessun utente presente.");
  expect(empty).not.toContain("Impossibile caricare gli utenti.");
  queryResult = { data: null, error: { code: "db_unavailable" } };
  const log = mock.method(console, "error", () => {});
  try {
    const failed = renderToStaticMarkup(await AdminUsersPage());
    expect(failed).toContain('role="alert"');
    expect(failed).toContain("Impossibile caricare gli utenti. Riprova.");
    expect(failed).not.toContain("Nessun utente presente.");
    expect(log.mock.calls.length).toBe(1);
  } finally {
    log.mock.restore();
  }
});
