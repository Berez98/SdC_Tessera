import { mock } from "node:test";
import { createElement, type PropsWithChildren } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { test, expect } from "@playwright/test";
import type { Profile, ProfileResult } from "../lib/auth/session";
import type { Tables } from "../lib/supabase/database.types";

class RedirectSignal extends Error {
  path: string;
  constructor(path: string) {
    super("Redirect");
    this.path = path;
  }
}

class NotFoundSignal extends Error {}

const authorized: ProfileResult = {
  ok: true,
  user: {
    id: "test-admin", aud: "authenticated", app_metadata: {}, user_metadata: {},
    created_at: "2026-11-29T00:00:00Z",
  },
  profile: {
    id: "test-admin", username: "test_admin", display_name: "Administrator",
    role: "admin", created_at: "2026-11-29T00:00:00Z",
    bio: null, avatar_path: null, theme_color: "slate",
    updated_at: "2026-11-29T00:00:00Z",
  },
};
const member: ProfileResult = {
  ok: true,
  user: {
    id: "test-member", aud: "authenticated", app_metadata: {}, user_metadata: {},
    created_at: "2026-11-29T00:00:00Z",
  },
  profile: {
    id: "test-member", username: "test_member", display_name: "Member",
    role: "user", created_at: "2026-11-29T00:00:00Z",
    bio: null, avatar_path: null, theme_color: "slate",
    updated_at: "2026-11-29T00:00:00Z",
  },
};
const targetProfile: Profile = {
  id: "test-target", username: "target", display_name: "Target",
  role: "user", created_at: "2020-03-01T00:00:00Z",
  bio: "Bio dell'autore", avatar_path: "test-target/00000000-0000-4000-8000-0000000000aa.webp",
  theme_color: "emerald", updated_at: "2026-01-01T00:00:00Z",
};

let current: ProfileResult = authorized;
let authorization: ProfileResult = authorized;
let queries = 0;
let queryResult: {
  data: Pick<
    Tables<"profiles">,
    "id" | "username" | "display_name" | "role" | "created_at" | "avatar_path" | "theme_color"
  >[] | null;
  error: { code: string } | null;
} = { data: [], error: null };
let signedCalls: Array<{ bucket: string; paths: string[]; seconds: number }> = [];
let targetResult: { data: Record<string, unknown> | null; error: { code: string } | null } = {
  data: null,
  error: null,
};
let feedResult:
  | { ok: true; data: { posts: []; nextCursor: null } }
  | { ok: false; message: string } = {
  ok: true,
  data: { posts: [], nextCursor: null },
};
let viewerAvatarUrl: string | null = "https://storage.example/signed/viewer";
let profilePageResult:
  | {
    ok: true;
    data: {
      profile: Profile;
      avatarUrl: string | null;
      postCount: number;
      firstPage: { posts: []; nextCursor: null } | null;
      pageError: string | null;
    };
  }
  | { ok: false; code: string; message: string } = {
  ok: true,
  data: {
    profile: targetProfile,
    avatarUrl: "https://storage.example/signed/target",
    postCount: 3,
    firstPage: { posts: [], nextCursor: null },
    pageError: null,
  },
};

mock.module(new URL("../lib/auth/session.ts", import.meta.url).href, { exports: {
  getCurrentProfile: async () => current,
  requireAdmin: async () => authorization,
} });
mock.module(new URL("../lib/profile/queries.ts", import.meta.url).href, { exports: {
  getProfileByUsername: async () => profilePageResult,
  signAvatar: async () => viewerAvatarUrl,
} });
mock.module(new URL("../lib/supabase/server.ts", import.meta.url).href, { exports: {
  createClient: async () => ({
    from: () => {
      queries++;
      return {
        select: () => ({
          order: () => ({ order: async () => queryResult }),
          eq: () => ({ maybeSingle: async () => targetResult }),
        }),
      };
    },
  }),
} });
mock.module(new URL("../lib/supabase/signed-urls.ts", import.meta.url).href, { exports: {
  signPaths: async (
    _client: unknown,
    bucket: string,
    paths: string[],
    seconds: number,
  ) => {
    signedCalls.push({ bucket, paths, seconds });
    return {
      urls: new Map(paths.map((path) => [path, `https://signed/${path}`])),
      failed: new Set<string>(),
    };
  },
} });
mock.module(new URL("./components/auth-forms.tsx", import.meta.url).href, { exports: {
  LogoutButton: () => createElement("button", null, "Esci"),
  CreateUserForm: () => createElement("form"),
} });
mock.module(new URL("./components/feed-list.tsx", import.meta.url).href, { exports: {
  FeedList: ({ initialError }: { initialError: string | null }) =>
    createElement("section", null, initialError ?? "Feed fixture"),
} });
mock.module(new URL("./components/profile-settings-form.tsx", import.meta.url).href, { exports: {
  ProfileSettingsForm: ({ profile }: { profile: Profile }) =>
    createElement("section", null, "Form impostazioni fixture", `@${profile.username}`),
} });
mock.module(new URL("./components/admin-user-edit-form.tsx", import.meta.url).href, { exports: {
  AdminUserEditForm: ({ profile }: { profile: Profile }) =>
    createElement("section", null, "Form modifica utente fixture", `@${profile.username}`),
} });
mock.module(new URL("../lib/feed/queries.ts", import.meta.url).href, { exports: {
  getFeedPage: async () => feedResult,
} });
mock.module(new URL("./actions/post-cleanup.ts", import.meta.url).href, { exports: {
  getOldPostsCleanupPreview: async () => ({ ok: false, code: "forbidden", message: "Accesso negato" }),
  cleanupOldPosts: async () => ({ ok: false, code: "forbidden", message: "Accesso negato" }),
} });
mock.module("next/link.js", { exports: {
  default: ({ href, children }: PropsWithChildren<{ href: string }>) =>
    createElement("a", { href }, children),
} });
mock.module("next/navigation.js", { exports: {
  redirect: (path: string) => { throw new RedirectSignal(path); },
  notFound: () => { throw new NotFoundSignal(); },
} });

const { default: Home } = await import("./page.tsx");
const { default: AdminUsersPage } = await import("./admin/users/page.tsx");
const { default: AdminCleanupPage } = await import("./admin/cleanup/page.tsx");
const { default: ProfilePage } = await import("./u/[username]/page.tsx");
const { default: ProfileSettingsPage } = await import("./settings/profile/page.tsx");
const { default: AdminUserEditPage } = await import("./admin/users/[id]/edit/page.tsx");
const { Avatar } = await import("./components/avatar.tsx");
const { ThemeSelector } = await import("./components/theme-selector.tsx");

const profilePage = (username: string) =>
  ProfilePage({ params: Promise.resolve({ username }) });
const adminEditPage = (id: string) =>
  AdminUserEditPage({ params: Promise.resolve({ id }) });

async function expectRedirect(action: () => Promise<unknown>, path: string) {
  try {
    await action();
    throw new Error("Expected a redirect that was never raised");
  } catch (error) {
    expect(error).toBeInstanceOf(RedirectSignal);
    if (error instanceof RedirectSignal) expect(error.path).toBe(path);
  }
}

test.beforeEach(() => {
  current = authorized;
  authorization = authorized;
  queries = 0;
  queryResult = { data: [], error: null };
  signedCalls = [];
  targetResult = { data: null, error: null };
  feedResult = { ok: true, data: { posts: [], nextCursor: null } };
  viewerAvatarUrl = "https://storage.example/signed/viewer";
  profilePageResult = {
    ok: true,
    data: {
      profile: targetProfile,
      avatarUrl: "https://storage.example/signed/target",
      postCount: 3,
      firstPage: { posts: [], nextCursor: null },
      pageError: null,
    },
  };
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

test("home includes the feed, the profile links in the header and reports feed failures", async () => {
  const html = renderToStaticMarkup(await Home());
  expect(html).toContain("Feed del gruppo");
  expect(html).toContain("Feed fixture");
  expect(html).toContain('href="/admin/cleanup"');
  expect(html).toContain('href="/u/test_admin"');
  expect(html).toContain("Impostazioni profilo");
  expect(html).toContain('src="https://storage.example/signed/viewer"');
  expect(html).toContain('alt="Avatar di Administrator"');

  feedResult = { ok: false, message: "Impossibile caricare il feed. Riprova." };
  const failed = renderToStaticMarkup(await Home());
  expect(failed).toContain("Impossibile caricare il feed. Riprova.");
});

test("admin page denies access before querying users", async () => {
  for (const [code, path] of [
    ["unauthenticated", "/login"], ["forbidden", "/"],
  ] as const) {
    authorization = { ok: false, code, message: "Accesso negato" };
    await expectRedirect(() => AdminUsersPage(), path);
  }
  expect(queries).toBe(0);
});

test("cleanup page requires an admin and renders the temporal presets", async () => {
  for (const [code, path] of [
    ["unauthenticated", "/login"], ["forbidden", "/"],
  ] as const) {
    authorization = { ok: false, code, message: "Accesso negato" };
    await expectRedirect(() => AdminCleanupPage(), path);
  }
  expect(queries).toBe(0);

  authorization = authorized;
  const html = renderToStaticMarkup(await AdminCleanupPage());
  expect(html).toContain("Pulizia post");
  expect(html).toContain("30 giorni");
  expect(html).toContain("90 giorni");
  expect(html).toContain("180 giorni");
  expect(html).toContain("Giorni personalizzati");
});

test("user list distinguishes empty data from database errors", async () => {
  const empty = renderToStaticMarkup(await AdminUsersPage());
  expect(empty).toContain("Nessun utente presente.");
  expect(empty).not.toContain("Impossibile caricare gli utenti.");
  expect(signedCalls).toEqual([{ bucket: "avatars", paths: [], seconds: 3600 }]);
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

test("user list links each row to the profile and the admin edit page", async () => {
  const avatarPath = "u1/00000000-0000-4000-8000-0000000000aa.webp";
  queryResult = {
    data: [{
      id: "u1", username: "alpha", display_name: "Alpha", role: "user",
      created_at: "2026-01-01T00:00:00Z", avatar_path: avatarPath, theme_color: "violet",
    }],
    error: null,
  };
  const html = renderToStaticMarkup(await AdminUsersPage());
  expect(html).toContain('href="/u/alpha"');
  expect(html).toContain('href="/admin/users/u1/edit"');
  expect(html).toContain("Modifica");
  expect(html).toContain("ring-violet-400");
  expect(html).toContain(`src="https://signed/${avatarPath}"`);
  expect(html).toContain('alt="Avatar di Alpha"');
  expect(signedCalls).toEqual([
    { bucket: "avatars", paths: [avatarPath], seconds: 3600 },
  ]);
});

test("avatar renders the image with the theme ring or initials with the fallback theme", () => {
  const withImage = renderToStaticMarkup(createElement(Avatar, {
    src: "https://storage.example/a.webp", name: "Mario Rossi", themeColor: "indigo", size: "lg",
  }));
  expect(withImage).toContain("<img");
  expect(withImage).toContain("ring-indigo-400");
  expect(withImage).toContain('alt="Avatar di Mario Rossi"');

  const initials = renderToStaticMarkup(createElement(Avatar, {
    src: null, name: "Mario Rossi", themeColor: "rose",
  }));
  expect(initials).toContain("MR");
  expect(initials).toContain("ring-rose-400");
  expect(initials).not.toContain("<img");

  const fallback = renderToStaticMarkup(createElement(Avatar, {
    src: null, name: ":-)", themeColor: "not-a-theme",
  }));
  expect(fallback).toContain("?");
  expect(fallback).toContain("ring-slate-400");
});

test("theme selector previews the selected theme with an accessible radio state", () => {
  const html = renderToStaticMarkup(createElement(ThemeSelector, {
    value: "emerald", onChange: () => {},
  }));
  expect(html).toContain('role="radiogroup"');
  expect(html).toContain('aria-checked="true"');
  expect(html).toContain('aria-checked="false"');
  expect(html).toContain("bg-emerald-500");
  expect(html).toContain("from-emerald-500");
  expect(html).not.toContain("from-rose-500");
});

test("profile page redirects anonymous visitors and returns 404 for unknown usernames", async () => {
  current = { ok: false, code: "unauthenticated", message: "Accedi per continuare." };
  await expectRedirect(() => profilePage("target"), "/login");

  current = authorized;
  profilePageResult = { ok: false, code: "not_found", message: "Profilo non trovato." };
  await expect(profilePage("nobody")).rejects.toBeInstanceOf(NotFoundSignal);
});

test("profile page distinguishes database failures from 404 and offers logout", async () => {
  profilePageResult = { ok: false, code: "database", message: "Impossibile caricare il profilo. Riprova." };
  const html = renderToStaticMarkup(await profilePage("target"));
  expect(html).toContain('role="alert"');
  expect(html).toContain("Impossibile caricare il profilo. Riprova.");
  expect(html).toContain("Esci");
  expect(html).not.toContain("Modifica profilo");
  expect(html).not.toContain("Modifica utente");
});

test("profile page renders the themed header, the counts and the contextual action", async () => {
  const adminView = renderToStaticMarkup(await profilePage("target"));
  expect(adminView).toContain("bg-linear-to-r from-emerald-500 to-emerald-700");
  expect(adminView).toContain('src="https://storage.example/signed/target"');
  expect(adminView).toContain("ring-emerald-400");
  expect(adminView).toContain("Bio dell&#x27;autore");
  expect(adminView).toContain("@target");
  expect(adminView).toContain("Membro dal");
  expect(adminView).toContain("<dd>3</dd>");
  expect(adminView).toContain('href="/admin/users/test-target/edit"');
  expect(adminView).toContain("Modifica utente");
  expect(adminView).not.toContain("Modifica profilo");
  expect(adminView).not.toContain(">Admin</span>");
  expect(adminView).toContain("Feed fixture");

  current = {
    ...authorized,
    user: { ...authorized.user, id: "test-target" },
    profile: { ...authorized.profile, id: "test-target", username: "target", role: "user" },
  };
  const ownerView = renderToStaticMarkup(await profilePage("target"));
  expect(ownerView).toContain("Modifica profilo");
  expect(ownerView).toContain('href="/settings/profile"');
  expect(ownerView).not.toContain("Modifica utente");

  current = member;
  const memberView = renderToStaticMarkup(await profilePage("target"));
  expect(memberView).not.toContain("Modifica utente");
  expect(memberView).not.toContain("Modifica profilo");

  profilePageResult = {
    ok: true,
    data: {
      profile: { ...targetProfile, role: "admin" },
      avatarUrl: null,
      postCount: 12,
      firstPage: null,
      pageError: "Impossibile caricare i post. Riprova.",
    },
  };
  const adminTarget = renderToStaticMarkup(await profilePage("target"));
  expect(adminTarget).toContain(">Admin</span>");
  expect(adminTarget).toContain("Impossibile caricare i post. Riprova.");
  expect(adminTarget).not.toContain("https://storage.example/signed/target");
});

test("settings page requires a session and renders the editable form with read-only identity", async () => {
  current = { ok: false, code: "unauthenticated", message: "Accedi per continuare." };
  await expectRedirect(() => ProfileSettingsPage(), "/login");

  current = authorized;
  const html = renderToStaticMarkup(await ProfileSettingsPage());
  expect(html).toContain("Impostazioni profilo");
  expect(html).toContain("Form impostazioni fixture");
  expect(html).toContain("@test_admin");
  expect(html).toContain('href="/u/test_admin"');

  current = { ok: false, code: "profile_missing", message: "Profilo non configurato." };
  const failed = renderToStaticMarkup(await ProfileSettingsPage());
  expect(failed).toContain("Profilo non configurato.");
  expect(failed).toContain("Esci");
  expect(failed).not.toContain("Form impostazioni fixture");
});

test("admin edit page guards access, returns 404 and precompiles the target identity", async () => {
  for (const [code, path] of [
    ["unauthenticated", "/login"], ["forbidden", "/"],
  ] as const) {
    authorization = { ok: false, code, message: "Accesso negato" };
    await expectRedirect(() => adminEditPage("test-target"), path);
  }
  expect(queries).toBe(0);

  authorization = authorized;
  targetResult = { data: null, error: null };
  await expect(adminEditPage("missing")).rejects.toBeInstanceOf(NotFoundSignal);

  targetResult = {
    data: {
      id: "test-target", username: "target", display_name: "Target", role: "user",
      created_at: "2020-03-01T00:00:00Z", bio: "Bio dell'autore", avatar_path: null,
      theme_color: "rose", updated_at: "2026-01-01T00:00:00Z",
    },
    error: null,
  };
  const html = renderToStaticMarkup(await adminEditPage("test-target"));
  expect(html).toContain("Modifica utente");
  expect(html).toContain("Torna alla gestione utenti");
  expect(html).toContain("Form modifica utente fixture");
  expect(html).toContain("@target");

  targetResult = { data: null, error: { code: "db_unavailable" } };
  const failed = renderToStaticMarkup(await adminEditPage("test-target"));
  expect(failed).toContain('role="alert"');
  expect(failed).toContain("Impossibile caricare l&#x27;utente. Riprova.");
});
