import { mock } from "node:test";
import { createElement, type PropsWithChildren } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { test, expect } from "@playwright/test";
import type { Profile, ProfileResult } from "../lib/auth/session";
import type { Tables } from "../lib/supabase/database.types";
import type { FeedPoll } from "../lib/polls/types";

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
    notify_new_posts: true, notify_new_polls: true,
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
    notify_new_posts: true, notify_new_polls: true,
  },
};
const targetProfile: Profile = {
  id: "test-target", username: "target", display_name: "Target",
  role: "user", created_at: "2020-03-01T00:00:00Z",
  bio: "Bio dell'autore", avatar_path: "test-target/00000000-0000-4000-8000-0000000000aa.webp",
  theme_color: "emerald", updated_at: "2026-01-01T00:00:00Z",
  notify_new_posts: true, notify_new_polls: true,
};

const emptyPage = { items: [], nextCursor: null };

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
let feedPageCalls: Array<{ filter: unknown }> = [];
let pushSubscriptionCount: number | null = 2;
let pushSubscriptionCountError: { code: string } | null = null;
let notificationSettingsProps: Array<{
  notifyNewPosts: boolean;
  notifyNewPolls: boolean;
  deviceCount: number | null;
}> = [];
let feedResult:
  | { ok: true; data: { items: Array<Record<string, unknown>>; nextCursor: null } }
  | { ok: false; message: string } = {
  ok: true,
  data: { items: [], nextCursor: null },
};
let adminPollsCalls: Array<{ status: unknown }> = [];
let adminPollsResult:
  | { ok: true; data: { polls: FeedPoll[] } }
  | { ok: false; message: string } = {
  ok: true,
  data: { polls: [] },
};
let viewerAvatarUrl: string | null = "https://storage.example/signed/viewer";
let profilePageResult:
  | {
    ok: true;
    data: {
      profile: Profile;
      avatarUrl: string | null;
      postCount: number;
      firstPage: { items: []; nextCursor: null } | null;
      pageError: string | null;
    };
  }
  | { ok: false; code: string; message: string } = {
  ok: true,
  data: {
    profile: targetProfile,
    avatarUrl: "https://storage.example/signed/target",
    postCount: 3,
    firstPage: { items: [], nextCursor: null },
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
    from: (table?: string) => {
      if (table === "push_subscriptions") {
        return {
          select: () => ({
            eq: async () => ({
              count: pushSubscriptionCount,
              error: pushSubscriptionCountError,
            }),
          }),
        };
      }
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
  FeedList: (
    { initialError, filter, showFilters }: { initialError: string | null; filter: string; showFilters: boolean },
  ) => createElement(
    "section",
    null,
    initialError ?? "Feed fixture",
    `filtro:${filter}`,
    showFilters ? "filtri:si" : "filtri:no",
  ),
} });
mock.module(new URL("./components/profile-settings-form.tsx", import.meta.url).href, { exports: {
  ProfileSettingsForm: ({ profile }: { profile: Profile }) =>
    createElement("section", null, "Form impostazioni fixture", `@${profile.username}`),
} });
mock.module(new URL("./components/install-pwa-banner.tsx", import.meta.url).href, { exports: {
  InstallPwaBanner: () => createElement("aside", null, "Install PWA banner fixture"),
} });
mock.module(new URL("./components/notification-settings.tsx", import.meta.url).href, { exports: {
  NotificationSettings: (props: {
    notifyNewPosts: boolean;
    notifyNewPolls: boolean;
    deviceCount: number | null;
  }) => {
    notificationSettingsProps.push(props);
    return createElement(
      "section",
      null,
      `Notifiche fixture devices:${props.deviceCount === null ? "null" : props.deviceCount}`,
    );
  },
} });
mock.module(new URL("./components/admin-user-edit-form.tsx", import.meta.url).href, { exports: {
  AdminUserEditForm: ({ profile }: { profile: Profile }) =>
    createElement("section", null, "Form modifica utente fixture", `@${profile.username}`),
} });
mock.module(new URL("../lib/feed/queries.ts", import.meta.url).href, { exports: {
  getFeedPage: async (_cursor: unknown, options: { filter?: unknown } = {}) => {
    feedPageCalls.push({ filter: options.filter });
    return feedResult;
  },
  parseFeedFilter: (value: unknown) => (value === "post" || value === "poll" ? value : "all"),
} });
mock.module(new URL("../lib/polls/queries.ts", import.meta.url).href, { exports: {
  getAdminPolls: async (status: unknown) => {
    adminPollsCalls.push({ status });
    return adminPollsResult;
  },
  parsePollStatus: (value: unknown) => (value === "open" || value === "closed" ? value : "all"),
} });
mock.module(new URL("./actions/post-cleanup.ts", import.meta.url).href, { exports: {
  getOldPostsCleanupPreview: async () => ({ ok: false, code: "forbidden", message: "Accesso negato" }),
  cleanupOldPosts: async () => ({ ok: false, code: "forbidden", message: "Accesso negato" }),
} });
mock.module(new URL("./actions/posts.ts", import.meta.url).href, { exports: {
  createPost: async () => ({ ok: true, postId: "fixture" }),
  updatePost: async () => ({ ok: true }),
  deletePost: async () => ({ ok: true, postId: "fixture", operationId: "op", deletedFiles: 0 }),
} });
mock.module(new URL("./actions/polls.ts", import.meta.url).href, { exports: {
  createPoll: async () => ({ ok: true, pollId: "fixture" }),
  votePoll: async () => ({ ok: true, poll: {} }),
  updatePoll: async () => ({ ok: true, poll: {} }),
  togglePollClosed: async () => ({ ok: true, poll: {} }),
  deletePoll: async () => ({ ok: true, pollId: "fixture" }),
  getFeedPoll: async () => ({ ok: true, data: {} }),
} });
mock.module("next/link.js", { exports: {
  default: ({
    href, children, className, "aria-current": ariaCurrent,
  }: PropsWithChildren<{ href: string; className?: string; "aria-current"?: string }>) =>
    createElement("a", { href, className, "aria-current": ariaCurrent }, children),
} });
mock.module("next/navigation.js", { exports: {
  redirect: (path: string) => { throw new RedirectSignal(path); },
  notFound: () => { throw new NotFoundSignal(); },
  useRouter: () => ({ refresh: () => {}, push: () => {} }),
  usePathname: () => "/",
} });

const { default: Home } = await import("./page.tsx");
const { default: AdminUsersPage } = await import("./admin/users/page.tsx");
const { default: AdminCleanupPage } = await import("./admin/cleanup/page.tsx");
const { default: AdminPollsPage } = await import("./admin/polls/page.tsx");
const { default: ProfilePage } = await import("./u/[username]/page.tsx");
const { default: ProfileSettingsPage } = await import("./settings/profile/page.tsx");
const { default: AdminUserEditPage } = await import("./admin/users/[id]/edit/page.tsx");
const { Avatar } = await import("./components/avatar.tsx");
const { ThemeSelector } = await import("./components/theme-selector.tsx");
const { ComposerTabs } = await import("./components/composer-tabs.tsx");
const { PollComposer } = await import("./components/poll-composer.tsx");
const { PollCard } = await import("./components/poll-card.tsx");
const { PollEditForm } = await import("./components/poll-edit-form.tsx");
const { FeedFilterBar } = await import("./components/feed-filter-bar.tsx");
const { AdminPollsPanel } = await import("./components/admin-polls-panel.tsx");

const profilePage = (username: string) =>
  ProfilePage({ params: Promise.resolve({ username }) });
const adminEditPage = (id: string) =>
  AdminUserEditPage({ params: Promise.resolve({ id }) });
const adminPollsPage = (stato?: string) =>
  AdminPollsPage({ searchParams: Promise.resolve(stato ? { stato } : {}) });
const home = (filter?: string) =>
  Home({ searchParams: Promise.resolve(filter ? { filter } : {}) });

function pollFixture(overrides: Record<string, unknown> = {}): FeedPoll {
  const optionA = "00000000-0000-4000-8000-0000000001a1";
  const optionB = "00000000-0000-4000-8000-0000000001b2";
  const voterOne = "00000000-0000-4000-8000-0000000002v1";
  const voterTwo = "00000000-0000-4000-8000-0000000002v2";
  return {
    id: "00000000-0000-4000-8000-0000000000p1",
    author_id: "test-member",
    question: "Prossima uscita del gruppo?",
    description: "Proponete una data.",
    allow_multiple: false,
    closes_at: null,
    closed_at: null,
    created_at: "2026-01-01T00:00:00+00:00",
    updated_at: "2026-01-01T00:00:00+00:00",
    itemType: "poll",
    author: {
      username: "mario",
      display_name: "Mario Rossi",
      avatar_path: null,
      theme_color: "slate",
      avatarUrl: null,
    },
    options: [
      {
        id: optionA,
        poll_id: "00000000-0000-4000-8000-0000000000p1",
        label: "Sabato",
        position: 0,
        voteCount: 3,
        voters: [
          { id: voterOne, username: "anna", display_name: "Anna Bianchi", avatar_path: null, theme_color: "rose", avatarUrl: null },
          { id: voterTwo, username: "luca", display_name: "Luca Verdi", avatar_path: null, theme_color: "amber", avatarUrl: null },
        ],
      },
      {
        id: optionB,
        poll_id: "00000000-0000-4000-8000-0000000000p1",
        label: "Domenica",
        position: 1,
        voteCount: 1,
        voters: [
          { id: "00000000-0000-4000-8000-0000000002v3", username: "sara", display_name: "Sara Neri", avatar_path: null, theme_color: "emerald", avatarUrl: null },
        ],
      },
      {
        id: "00000000-0000-4000-8000-0000000001c3",
        poll_id: "00000000-0000-4000-8000-0000000000p1",
        label: "Lunedì",
        position: 2,
        voteCount: 0,
        voters: [],
      },
    ],
    voterCount: 2,
    totalVotes: 4,
    myVotes: [],
    isOpen: true,
    ...overrides,
  };
}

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
  feedPageCalls = [];
  feedResult = { ok: true, data: { items: [], nextCursor: null } };
  adminPollsCalls = [];
  adminPollsResult = { ok: true, data: { polls: [] } };
  viewerAvatarUrl = "https://storage.example/signed/viewer";
  profilePageResult = {
    ok: true,
    data: {
      profile: targetProfile,
      avatarUrl: "https://storage.example/signed/target",
      postCount: 3,
      firstPage: { items: [], nextCursor: null },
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
    const html = renderToStaticMarkup(await home());
    expect(html).toContain(failure.message);
    expect(html).toContain('role="alert"');
    expect(html).toContain("Esci");
    expect(html).not.toContain("Gestione utenti");
  }
});

test("home includes the feed, the profile links in the header and reports feed failures", async () => {
  const html = renderToStaticMarkup(await home());
  expect(html).toContain("Feed del gruppo");
  expect(html).toContain("Feed fixture");
  expect(html).toContain("filtro:all");
  expect(html).toContain("filtri:si");
  expect(html).toContain('href="/admin/cleanup"');
  expect(html).toContain('href="/admin/polls"');
  expect(html).toContain('href="/u/test_admin"');
  expect(html).toContain("Impostazioni profilo");
  expect(html).toContain('src="https://storage.example/signed/viewer"');
  expect(html).toContain('alt="Avatar di Administrator"');

  feedResult = { ok: false, message: "Impossibile caricare il feed. Riprova." };
  const failed = renderToStaticMarkup(await home());
  expect(failed).toContain("Impossibile caricare il feed. Riprova.");
});

test("the polls admin link is hidden from plain members", async () => {
  current = member;
  const html = renderToStaticMarkup(await home());
  expect(html).not.toContain('href="/admin/polls"');
});

test("home reads the feed filter from the address and normalizes invalid values", async () => {
  const pollView = renderToStaticMarkup(await home("poll"));
  expect(pollView).toContain("filtro:poll");
  expect(feedPageCalls).toEqual([{ filter: "poll" }]);

  feedPageCalls = [];
  const postView = renderToStaticMarkup(await home("post"));
  expect(postView).toContain("filtro:post");
  expect(feedPageCalls).toEqual([{ filter: "post" }]);

  feedPageCalls = [];
  const invalid = renderToStaticMarkup(await home("sondaggi"));
  expect(invalid).toContain("filtro:all");
  expect(feedPageCalls).toEqual([{ filter: "all" }]);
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

test("admin polls page denies access before querying polls", async () => {
  for (const [code, path] of [
    ["unauthenticated", "/login"], ["forbidden", "/"],
  ] as const) {
    authorization = { ok: false, code, message: "Accesso negato" };
    await expectRedirect(() => adminPollsPage(), path);
  }
  expect(adminPollsCalls.length).toBe(0);
});

test("admin polls page passes the status filter and marks the active one", async () => {
  adminPollsResult = {
    ok: true,
    data: { polls: [pollFixture({ question: "Sondaggio elenco?" })] },
  };
  const html = renderToStaticMarkup(await adminPollsPage());
  expect(adminPollsCalls).toEqual([{ status: "all" }]);
  expect(html).toContain("Gestione sondaggi");
  expect(html).toContain('href="/admin/polls?stato=open"');
  expect(html).toContain('href="/admin/polls?stato=closed"');
  expect(html).toContain('aria-current="page"');
  expect(html).toContain("Sondaggio elenco?");

  adminPollsCalls = [];
  await adminPollsPage("open");
  expect(adminPollsCalls).toEqual([{ status: "open" }]);

  adminPollsCalls = [];
  await adminPollsPage("non-valido");
  expect(adminPollsCalls).toEqual([{ status: "all" }]);
});

test("admin polls page distinguishes an empty list from a read failure", async () => {
  const empty = renderToStaticMarkup(await adminPollsPage("closed"));
  expect(empty).toContain("Nessun sondaggio per questo filtro.");
  expect(empty).not.toContain("Impossibile caricare i sondaggi");

  adminPollsResult = { ok: false, message: "Impossibile caricare i sondaggi. Riprova." };
  const log = mock.method(console, "error", () => {});
  try {
    const failed = renderToStaticMarkup(await adminPollsPage());
    expect(failed).toContain('role="alert"');
    expect(failed).toContain("Impossibile caricare i sondaggi. Riprova.");
    expect(failed).not.toContain("Nessun sondaggio per questo filtro.");
  } finally {
    log.mock.restore();
  }
});

test("admin polls panel renders rows with author, voters and quick actions", () => {
  const html = renderToStaticMarkup(createElement(AdminPollsPanel, {
    polls: [pollFixture({
      question: "Sondaggio elenco?",
      author: {
        username: "mario", display_name: "Mario Rossi", avatar_path: null,
        theme_color: "slate", avatarUrl: "https://storage.example/signed/mario",
      },
      voterCount: 5,
      totalVotes: 7,
      closed_at: "2026-01-02T00:00:00+00:00",
      isOpen: false,
    })],
  }));
  expect(html).toContain("Sondaggio elenco?");
  expect(html).toContain('href="/u/mario"');
  expect(html).toContain('src="https://storage.example/signed/mario"');
  expect(html).toContain("Chiusura: ");
  expect(html).toContain("Votanti: </dt><dd class=\"inline\">5");
  expect(html).toContain("Modifica");
  expect(html).toContain("Riapri sondaggio");
  expect(html).toContain("Elimina");

  const empty = renderToStaticMarkup(createElement(AdminPollsPanel, { polls: [] }));
  expect(empty).toContain("Nessun sondaggio per questo filtro.");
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

test("composer tabs offer the post and poll composers keeping both drafts mounted", () => {
  const html = renderToStaticMarkup(createElement(ComposerTabs, {
    userId: "test-member",
    onPostCreated: () => {},
    onPollCreated: () => {},
  }));
  expect(html).toContain("Condividi con il gruppo");
  expect(html).toContain('role="radiogroup"');
  expect(html).toContain('aria-checked="true"');
  expect(html).toContain('aria-checked="false"');
  expect(html).toContain("Post");
  expect(html).toContain("Sondaggio");
  expect(html).toContain('id="post-content"');
  expect(html).toContain("Pubblica");
  expect(html).toContain("Pubblica sondaggio");
  expect(html).toContain("Domanda");
  expect(html).toContain("hidden");
});

test("poll composer collects question, description, options, choice mode and deadline", () => {
  const html = renderToStaticMarkup(createElement(PollComposer, { onCreated: () => {} }));
  expect(html).toContain('for="poll-question"');
  expect(html).toContain("Domanda");
  expect(html).toContain("0/300");
  expect(html).toContain('for="poll-description"');
  expect(html).toContain("Descrizione (facoltativa)");
  expect(html).toContain("0/1000");
  expect(html).toContain('aria-label="Opzione 1"');
  expect(html).toContain('aria-label="Opzione 2"');
  expect(html).toContain("Aggiungi opzione");
  expect(html).toContain('aria-label="Rimuovi opzione 1"');
  expect(html).toContain("Scelta multipla");
  expect(html).toContain('for="poll-closes-at"');
  expect(html).toContain("Scadenza (facoltativa)");
  expect(html).toContain("Pubblica sondaggio");
  expect(html).toContain('type="datetime-local"');
});

test("feed filter bar marks the active filter and links the others", () => {
  const html = renderToStaticMarkup(createElement(FeedFilterBar, { filter: "poll" }));
  expect(html).toContain('href="/?filter=post"');
  expect(html).toContain('href="/?filter=poll"');
  expect(html).toContain('href="/"');
  expect(html).toContain('aria-current="page"');
  expect(html).toContain("Tutti");
  expect(html).toContain("Post");
  expect(html).toContain("Sondaggi");
});

test("poll card renders state badges, results, percentages and voters", () => {
  const html = renderToStaticMarkup(createElement(PollCard, {
    poll: pollFixture(),
    currentUserId: "someone-else",
    isAdmin: false,
    onPollUpdated: () => {},
    onDeleted: () => {},
    onRefresh: async () => null,
  }));
  expect(html).toContain("Prossima uscita del gruppo?");
  expect(html).toContain("Proponete una data.");
  expect(html).toContain("Aperto");
  expect(html).toContain("Sabato");
  expect(html).toContain("3 voti (75%)");
  expect(html).toContain("1 voto (25%)");
  expect(html).toContain("2 votanti · 4 voti espressi");
  expect(html).toContain("Vedi votanti (3)");
  expect(html).toContain('href="/u/anna"');
  expect(html).toContain("Nessun votante");
  expect(html).not.toContain("Azioni");
  expect(html).not.toContain("Salva voto");
  expect(html).toContain('aria-pressed="false"');
  expect(html).toContain("MR");
  expect(html).toContain('href="/u/mario"');
});

test("poll card hides the actions from members and shows them to author and admin", () => {
  const authorView = renderToStaticMarkup(createElement(PollCard, {
    poll: pollFixture(),
    currentUserId: "test-member",
    isAdmin: false,
    onPollUpdated: () => {},
    onDeleted: () => {},
    onRefresh: async () => null,
  }));
  expect(authorView).toContain("Azioni");
  expect(authorView).toContain("Modifica");
  expect(authorView).toContain("Chiudi sondaggio");
  expect(authorView).toContain("Elimina");

  const adminView = renderToStaticMarkup(createElement(PollCard, {
    poll: { ...pollFixture(), author_id: "someone-else" },
    currentUserId: "test-admin",
    isAdmin: true,
    onPollUpdated: () => {},
    onDeleted: () => {},
    onRefresh: async () => null,
  }));
  expect(adminView).toContain("Azioni");

  const memberView = renderToStaticMarkup(createElement(PollCard, {
    poll: { ...pollFixture(), author_id: "someone-else" },
    currentUserId: "test-member",
    isAdmin: false,
    onPollUpdated: () => {},
    onDeleted: () => {},
    onRefresh: async () => null,
  }));
  expect(memberView).not.toContain("Azioni");
});

test("poll card distinguishes closed polls and multi choice ballots", () => {
  const closed = renderToStaticMarkup(createElement(PollCard, {
    poll: pollFixture({ isOpen: false }),
    currentUserId: "test-member",
    isAdmin: false,
    onPollUpdated: () => {},
    onDeleted: () => {},
    onRefresh: async () => null,
  }));
  expect(closed).toContain("Chiuso");
  expect(closed).not.toContain('aria-pressed');
  expect(closed).not.toContain("Chiudi sondaggio");

  const authorClosed = renderToStaticMarkup(createElement(PollCard, {
    poll: pollFixture({ isOpen: false }),
    currentUserId: "test-member",
    isAdmin: false,
    onPollUpdated: () => {},
    onDeleted: () => {},
    onRefresh: async () => null,
  }));
  expect(authorClosed).toContain("Riapri sondaggio");

  const multi = renderToStaticMarkup(createElement(PollCard, {
    poll: pollFixture({
      allow_multiple: true,
      myVotes: ["00000000-0000-4000-8000-0000000001a1"],
    }),
    currentUserId: "test-member",
    isAdmin: false,
    onPollUpdated: () => {},
    onDeleted: () => {},
    onRefresh: async () => null,
  }));
  expect(multi).toContain("Scelta multipla");
  expect(multi).toContain("Salva voto");
  expect(multi).toContain('aria-pressed="true"');

  const withDeadline = renderToStaticMarkup(createElement(PollCard, {
    poll: pollFixture({ closes_at: "2999-01-01T00:00:00+00:00" }),
    currentUserId: "test-member",
    isAdmin: false,
    onPollUpdated: () => {},
    onDeleted: () => {},
    onRefresh: async () => null,
  }));
  expect(withDeadline).toContain("Aperto · scade");
});

test("poll edit form precompiles question, description and deadline", () => {
  const html = renderToStaticMarkup(createElement(PollEditForm, {
    poll: pollFixture({ closes_at: "2027-03-01T14:30:00+00:00" }),
    onSaved: () => {},
    onCancel: () => {},
  }));
  expect(html).toContain('for="poll-edit-question"');
  expect(html).toContain("Prossima uscita del gruppo?");
  expect(html).toContain("Proponete una data.");
  expect(html).toContain('value="2027-03-01T15:30"');
  expect(html).toContain("Rimuovi scadenza");
  expect(html).toContain("Salva modifiche");
  expect(html).toContain("Annulla");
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
  expect(adminView.slice(adminView.indexOf("<main"), adminView.indexOf("</main>"))).not.toContain(">Admin</span>");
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
  expect(adminTarget.slice(adminTarget.indexOf("<main"), adminTarget.indexOf("</main>"))).toContain(">Admin</span>");
  expect(adminTarget).toContain("Impossibile caricare i post. Riprova.");
  expect(adminTarget).not.toContain("https://storage.example/signed/target");
});

test("settings page requires a session and renders the editable form with read-only identity", async () => {
  current = { ok: false, code: "unauthenticated", message: "Accedi per continuare." };
  await expectRedirect(() => ProfileSettingsPage(), "/login");

  current = authorized;
  pushSubscriptionCount = 2;
  pushSubscriptionCountError = null;
  notificationSettingsProps = [];
  const html = renderToStaticMarkup(await ProfileSettingsPage());
  expect(html).toContain("Impostazioni profilo");
  expect(html).toContain("Form impostazioni fixture");
  expect(html).toContain("Notifiche fixture devices:2");
  expect(html).toContain("@test_admin");
  expect(html).toContain('href="/u/test_admin"');
  expect(notificationSettingsProps[0]).toEqual({
    notifyNewPosts: true,
    notifyNewPolls: true,
    deviceCount: 2,
  });

  const homeHtml = renderToStaticMarkup(await home());
  expect(homeHtml).toContain("Install PWA banner fixture");

  pushSubscriptionCountError = { code: "XX000" };
  const origError = console.error;
  console.error = () => {};
  try {
    const countErrorHtml = renderToStaticMarkup(await ProfileSettingsPage());
    expect(countErrorHtml).toContain("Form impostazioni fixture");
    expect(countErrorHtml).toContain("Notifiche fixture devices:null");
  } finally {
    console.error = origError;
  }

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
