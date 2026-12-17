import { mock } from "node:test";
import { createElement, type PropsWithChildren, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { test, expect } from "@playwright/test";
import type { Profile, ProfileResult } from "../lib/auth/session";
import type { Tables } from "../lib/supabase/database.types";
import type { FeedPoll } from "../lib/polls/types";
import type { CalendarMonthResult } from "../lib/calendar/action-types";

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
    notify_new_posts: true, notify_new_polls: true, notify_new_notes: true,
    first_name: null, last_name: null, qr_content: null,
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
    notify_new_posts: true, notify_new_polls: true, notify_new_notes: true,
    first_name: null, last_name: null, qr_content: null,
  },
};
const targetProfile: Profile = {
  id: "test-target", username: "target", display_name: "Target",
  role: "user", created_at: "2020-03-01T00:00:00Z",
  bio: "Bio dell'autore", avatar_path: "test-target/00000000-0000-4000-8000-0000000000aa.webp",
  theme_color: "emerald", updated_at: "2026-01-01T00:00:00Z",
  notify_new_posts: true, notify_new_polls: true, notify_new_notes: true,
  first_name: null, last_name: null, qr_content: null,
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
  notifyNewNotes: boolean;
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
let calendarMonthCalls: Array<{ month: unknown }> = [];
let calendarMonthResult: CalendarMonthResult = {
  ok: true,
  data: {
    month: "2026-12",
    today: "2026-12-07",
    events: [],
    pendingTiePolls: [],
  },
};
let eventsListResult: { ok: true; data: Array<Record<string, unknown>> } | { ok: false; code: string; message: string } = {
  ok: true,
  data: [],
};
let eventWithNotesResult: { ok: true; data: Record<string, unknown> } | { ok: false; code: string; message: string } = {
  ok: false,
  code: "not_found",
  message: "Evento non trovato.",
};
let notesPageResult: { ok: true; data: { items: Array<Record<string, unknown>>; nextCursor: null } } | { ok: false; code: string; message: string } = {
  ok: true,
  data: { items: [], nextCursor: null },
};
let noteDetailResult: { ok: true; data: Record<string, unknown> } | { ok: false; code: string; message: string } = {
  ok: false,
  code: "not_found",
  message: "Appunto non trovato.",
};
let adminNotesResult: { ok: true; data: Array<Record<string, unknown>> } | { ok: false; code: string; message: string } = {
  ok: true,
  data: [],
};
let notesByIdsResult: { ok: true; data: Array<Record<string, unknown>> } | { ok: false; code: string; message: string } = {
  ok: false,
  code: "validation",
  message: "Seleziona almeno due appunti.",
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

const { Avatar } = await import("./components/avatar.tsx");
const { PageHeader } = await import("./components/page-header.tsx");

mock.module(new URL("./components/viewer-avatar.tsx", import.meta.url).href, { exports: {
  ViewerAvatar: ({ profile }: { profile: Profile }) => createElement(Avatar, {
    src: viewerAvatarUrl, name: profile.display_name, themeColor: profile.theme_color,
  }),
} });
mock.module(new URL("../lib/auth/session.ts", import.meta.url).href, { exports: {
  getCurrentProfile: async () => current,
  requireAdmin: async () => authorization,
} });
mock.module(new URL("../lib/profile/queries.ts", import.meta.url).href, { exports: {
  getProfileByUsername: async () => profilePageResult,
  signAvatar: async () => viewerAvatarUrl,
  getViewerAvatarUrl: async () => viewerAvatarUrl,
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
  LogoutButton: ({ variant }: { variant?: string }) =>
    createElement("button", { role: variant === "menuitem" ? "menuitem" : undefined }, "Esci"),
  CreateUserForm: () => createElement("form"),
} });
mock.module(new URL("./components/feed-list.tsx", import.meta.url).href, { exports: {
  FeedList: (
    { initialError, filter }: { initialError: string | null; filter?: string },
  ) => createElement(
    "section",
    null,
    initialError ?? "Feed fixture",
    `filtro:${filter ?? "post"}`,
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
    notifyNewNotes: boolean;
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
mock.module(new URL("./components/change-password-form.tsx", import.meta.url).href, { exports: {
  ChangePasswordForm: () => createElement("section", null, "Form password fixture"),
} });
mock.module(new URL("./components/admin-password-form.tsx", import.meta.url).href, { exports: {
  AdminPasswordForm: ({ userId }: { userId: string }) =>
    createElement("section", null, `Form password admin fixture ${userId}`),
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
  previewPostLink: async (url: string) => ({
    ok: true,
    data: { url, title: null, description: null, imageUrl: null, metadataAvailable: false },
  }),
} });
mock.module(new URL("./actions/polls.ts", import.meta.url).href, { exports: {
  createPoll: async () => ({ ok: true, pollId: "fixture" }),
  createEventPoll: async () => ({ ok: true, pollId: "fixture" }),
  votePoll: async () => ({ ok: true, poll: {} }),
  updatePoll: async () => ({ ok: true, poll: {} }),
  togglePollClosed: async () => ({ ok: true, poll: {} }),
  resolveEventPollTie: async () => ({ ok: true, poll: {} }),
  deletePoll: async () => ({ ok: true, pollId: "fixture" }),
  getFeedPoll: async () => ({ ok: true, data: {} }),
} });
mock.module(new URL("../lib/calendar/queries.ts", import.meta.url).href, { exports: {
  getCalendarMonthData: async (month: unknown) => {
    calendarMonthCalls.push({ month });
    return calendarMonthResult;
  },
  getEvents: async () => eventsListResult,
  getEventWithNotes: async () => eventWithNotesResult,
} });
mock.module(new URL("./actions/calendar.ts", import.meta.url).href, { exports: {
  createCalendarEvent: async () => ({ ok: true, event: {} }),
  updateCalendarEvent: async () => ({ ok: true, event: {} }),
  deleteCalendarEvent: async () => ({ ok: true, eventId: "fixture" }),
} });
mock.module(new URL("../lib/notes/queries.ts", import.meta.url).href, { exports: {
  getNotes: async () => notesPageResult,
  getNoteById: async () => noteDetailResult,
  getNotesByIds: async () => notesByIdsResult,
  getAdminNotes: async () => adminNotesResult,
  getNoteFilterOptions: async () => ({
    ok: true,
    data: { events: [], authors: [], tags: [] },
  }),
} });
mock.module(new URL("./actions/notes.ts", import.meta.url).href, { exports: {
  createNote: async () => ({ ok: true, noteId: "fixture" }),
  updateNote: async () => ({ ok: true, noteId: "fixture" }),
  deleteNote: async () => ({ ok: true, noteId: "fixture" }),
  mergeNotesAsAdmin: async () => ({ ok: true, noteId: "fixture" }),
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

const { default: Home } = await import("./(app)/page.tsx");
const { default: PollsPage } = await import("./(app)/polls/page.tsx");
const { default: CalendarPage } = await import("./(app)/calendar/page.tsx");
const { default: CalendarEventDetailPage } = await import("./(app)/calendar/[id]/page.tsx");
const { default: NotesPage } = await import("./(app)/notes/page.tsx");
const { default: NewNotePage } = await import("./(app)/notes/new/page.tsx");
const { default: NoteDetailPage } = await import("./(app)/notes/[id]/page.tsx");
const { default: EditNotePage } = await import("./(app)/notes/[id]/edit/page.tsx");
const { default: AdminNotesPage } = await import("./(app)/admin/notes/page.tsx");
const { default: AdminNotesMergePage } = await import("./(app)/admin/notes/merge/page.tsx");
const { MarkdownViewer } = await import("../components/notes/MarkdownViewer.tsx");
const { MarkdownEditor } = await import("../components/notes/MarkdownEditor.tsx");
const { AutoResizeTextarea, syncTextareaHeight } = await import("./components/auto-resize-textarea.tsx");
const { CalendarEventForm } = await import("./components/calendar-event-form.tsx");
const { default: AdminUsersPage } = await import("./(app)/admin/users/page.tsx");
const { default: AdminCleanupPage } = await import("./(app)/admin/cleanup/page.tsx");
const { default: AdminPollsPage } = await import("./(app)/admin/polls/page.tsx");
const { default: ProfilePage } = await import("./(app)/u/[username]/page.tsx");
const { default: ProfileSettingsPage } = await import("./(app)/settings/profile/page.tsx");
const { default: AdminUserEditPage } = await import("./(app)/admin/users/[id]/edit/page.tsx");
const { default: AppLayout } = await import("./(app)/layout.tsx");
const { default: RootLoading } = await import("./(app)/loading.tsx");
const { default: PollsLoading } = await import("./(app)/polls/loading.tsx");
const { default: CalendarLoading } = await import("./(app)/calendar/loading.tsx");
const { ThemeSelector } = await import("./components/theme-selector.tsx");
const { ThemeToggle } = await import("./components/theme-toggle.tsx");
const { MobileBottomNav } = await import("./components/mobile-bottom-nav.tsx");
const { ComposerTabs } = await import("./components/composer-tabs.tsx");
const { PostComposer } = await import("./components/post-composer.tsx");
const { PostCard } = await import("./components/post-card.tsx");
const { InternalLinkCard } = await import("./components/internal-link-card.tsx");
const { PollComposer } = await import("./components/poll-composer.tsx");
const { PollCard } = await import("./components/poll-card.tsx");
const { PollEditForm } = await import("./components/poll-edit-form.tsx");
const { FeedFilterBar } = await import("./components/feed-filter-bar.tsx");
const { AdminPollsPanel } = await import("./components/admin-polls-panel.tsx");
const { MembershipCard } = await import("./components/membership-card.tsx");

const profilePage = (username: string) =>
  ProfilePage({ params: Promise.resolve({ username }) });
const adminEditPage = (id: string) =>
  AdminUserEditPage({ params: Promise.resolve({ id }) });
const adminPollsPage = (stato?: string) =>
  AdminPollsPage({ searchParams: Promise.resolve(stato ? { stato } : {}) });
const home = (searchParams: Record<string, string> = {}) =>
  Home({ searchParams: Promise.resolve(searchParams) });
const pollsPage = (searchParams: Record<string, string> = {}) =>
  PollsPage({ searchParams: Promise.resolve(searchParams) });
const calendarPage = (searchParams: Record<string, string> = {}) =>
  CalendarPage({ searchParams: Promise.resolve(searchParams) });
async function renderApp(page: Promise<ReactNode> | ReactNode) {
  return renderToStaticMarkup(await AppLayout({ children: await page }));
}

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
    poll_type: "standard",
    event_color: null,
    resolution_status: "none",
    tie_notified_at: null,
    created_at: "2026-01-01T00:00:00+00:00",
    updated_at: "2026-01-01T00:00:00+00:00",
    itemType: "poll",
    author: {
      username: "mario",
      display_name: "Mario Rossi",
      avatar_path: null,
      theme_color: "slate",
      role: "user",
      avatarUrl: null,
    },
    options: [
      {
        id: optionA,
        poll_id: "00000000-0000-4000-8000-0000000000p1",
        label: "Sabato",
        position: 0,
        event_date: null,
        event_time: null,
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
        event_date: null,
        event_time: null,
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
        event_date: null,
        event_time: null,
        voteCount: 0,
        voters: [],
      },
    ],
    voterCount: 2,
    totalVotes: 4,
    myVotes: [],
    isOpen: true,
    tiedOptionIds: [],
    linkedEvent: null,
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
  calendarMonthCalls = [];
  calendarMonthResult = {
    ok: true,
    data: {
      month: "2026-12",
      today: "2026-12-07",
      events: [],
      pendingTiePolls: [],
    },
  };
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
    const html = await renderApp(home());
    expect(html).toContain(failure.message);
    expect(html).toContain('role="alert"');
    expect(html).toContain("Esci");
    expect(html).not.toContain("<header");
    expect(html).not.toContain("Gestione utenti");
  }
});

test("shared layout renders the shell once and leaves access checks to the pages", async () => {
  current = authorized;
  const html = await renderApp(home());
  expect(html.match(/<header/g)?.length).toBe(1);
  expect(html.match(/<main/g)?.length).toBe(1);
  expect(html).toContain('aria-label="Navigazione principale"');
  expect(html).toContain('src="https://storage.example/signed/viewer"');

  current = { ok: false, code: "unauthenticated", message: "Accedi per continuare." };
  await expectRedirect(() => renderApp(home()), "/login");

  authorization = { ok: false, code: "forbidden", message: "Accesso negato." };
  await expectRedirect(() => renderApp(AdminUsersPage()), "/");
  expect(queries).toBe(0);
});

test("loading skeletons announce an accessible status for feed and calendar", () => {
  const root = renderToStaticMarkup(createElement(RootLoading));
  const polls = renderToStaticMarkup(createElement(PollsLoading));
  const calendar = renderToStaticMarkup(createElement(CalendarLoading));
  for (const [html, variant] of [
    [root, "feed"], [polls, "feed"], [calendar, "calendar"],
  ] as const) {
    expect(html).toContain('role="status"');
    expect(html).toContain('aria-live="polite"');
    expect(html).toContain(`data-skeleton="${variant}"`);
    expect(html).toContain("Caricamento");
    expect(html).toContain("motion-safe:animate-pulse");
    expect(html).toContain("bg-surface-container");
  }
  expect(root).toBe(polls);
  expect(calendar).toContain("grid-cols-7");
  expect(calendar).not.toBe(root);
  expect(root).not.toContain("grid-cols-7");
});

test("home includes the posts feed, user dropdown links in the header and reports feed failures", async () => {
  const html = await renderApp(home());
  expect(html).toContain(">Post</h1>");
  expect(html).toContain("Feed fixture");
  expect(html).toContain("filtro:post");
  expect(feedPageCalls).toEqual([{ filter: "post" }]);
  expect(html).toContain('href="/polls"');
  expect(html).toContain('href="/calendar"');
  expect(html).toContain("Riprendiamoci");
  expect(html).toContain("Il mio profilo");
  expect(html).toContain('href="/admin/cleanup"');
  expect(html).toContain('href="/admin/polls"');
  expect(html).toContain('href="/u/test_admin"');
  expect(html).toContain("Impostazioni profilo");
  expect(html).toContain('role="menuitem"');
  expect(html).toContain('src="https://storage.example/signed/viewer"');
  expect(html).toContain('alt="Avatar di Administrator"');

  feedResult = { ok: false, message: "Impossibile caricare il feed. Riprova." };
  const failed = renderToStaticMarkup(await home());
  expect(failed).toContain("Impossibile caricare il feed. Riprova.");
});

test("the admin items in user dropdown and mobile top bar are hidden from plain members", async () => {
  current = member;
  const html = await renderApp(home());
  expect(html).toContain("Il mio profilo");
  expect(html).toContain("Impostazioni profilo");
  expect(html).toContain('href="/notes"');
  expect(html).not.toContain('href="/admin/polls"');
  expect(html).not.toContain('href="/admin/notes"');
  expect(html).not.toContain('href="/admin/users"');
  expect(html).not.toContain('href="/admin/cleanup"');
  expect(html).not.toContain('aria-label="Menu amministrazione"');

  current = authorized;
  const adminHtml = await renderApp(home());
  expect(adminHtml).toContain('href="/admin/notes"');
  expect(adminHtml).toContain('aria-label="Menu amministrazione"');
});

test("mobile bottom nav links 5 fixed tabs Post, Sondaggi, Appunti, Calendario, Profilo", () => {
  const adminNav = renderToStaticMarkup(createElement(MobileBottomNav, {
    profile: authorized.ok ? authorized.profile : targetProfile,
  }));
  expect(adminNav).toContain('href="/"');
  expect(adminNav).toContain('href="/polls"');
  expect(adminNav).toContain('href="/notes"');
  expect(adminNav).toContain('href="/calendar"');
  expect(adminNav).toContain('href="/u/test_admin"');
  expect(adminNav).toContain(">Post</span>");
  expect(adminNav).toContain(">Sondaggi</span>");
  expect(adminNav).toContain(">Appunti</span>");
  expect(adminNav).toContain(">Calendario</span>");
  expect(adminNav).toContain(">Profilo</span>");
  expect(adminNav).not.toContain(">Admin</span>");
  expect(adminNav).not.toContain(">Crea</span>");

  const memberNav = renderToStaticMarkup(createElement(MobileBottomNav, {
    profile: member.ok ? member.profile : targetProfile,
  }));
  expect(memberNav).toContain(">Appunti</span>");
  expect(memberNav).not.toContain(">Admin</span>");
});

test("theme toggle renders icon-only Sun and Moon controls driven by .dark class", () => {
  const html = renderToStaticMarkup(createElement(ThemeToggle));
  expect(html).toContain('data-theme-icon="sun"');
  expect(html).toContain('data-theme-icon="moon"');
  expect(html).toContain("dark:block");
  expect(html).toContain("dark:hidden");
  expect(html).not.toContain("Sistema");
  expect(html).not.toContain("Chiaro");
  expect(html).not.toContain("Scuro");
});

test("home redirects legacy poll filter and compose query params to /polls", async () => {
  await expectRedirect(() => home({ filter: "poll" }), "/polls");
  await expectRedirect(() => home({ compose: "poll" }), "/polls?compose=poll");
  expect(feedPageCalls).toEqual([]);
});

test("polls page loads only polls, requires auth and reports failures", async () => {
  const html = renderToStaticMarkup(await pollsPage());
  expect(html).toContain(">Sondaggi</h1>");
  expect(html).toContain("Feed fixture");
  expect(html).toContain("filtro:poll");
  expect(feedPageCalls).toEqual([{ filter: "poll" }]);

  feedResult = { ok: false, message: "Impossibile caricare i sondaggi. Riprova." };
  const failed = renderToStaticMarkup(await pollsPage());
  expect(failed).toContain("Impossibile caricare i sondaggi. Riprova.");

  current = { ok: false, code: "unauthenticated", message: "Accedi per continuare." };
  await expectRedirect(() => pollsPage(), "/login");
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

test("composer renders dedicated post or poll composer without dual post/poll switch", () => {
  const postHtml = renderToStaticMarkup(createElement(ComposerTabs, {
    userId: "test-member",
    mode: "post",
    onPostCreated: () => {},
  }));
  expect(postHtml).toContain("Nuovo post");
  expect(postHtml).not.toContain('role="radiogroup"');
  expect(postHtml).toContain('id="post-content"');
  expect(postHtml).toContain("Pubblica");
  expect(postHtml).not.toContain("Pubblica sondaggio");
  expect(postHtml).toContain("hidden");

  const pollHtml = renderToStaticMarkup(createElement(ComposerTabs, {
    userId: "test-member",
    mode: "poll",
    onPollCreated: () => {},
  }));
  expect(pollHtml).toContain("Nuovo sondaggio");
  expect(pollHtml).toContain("Sondaggio classico");
  expect(pollHtml).toContain("Sondaggio evento");
  expect(pollHtml).toContain("Domanda");
  expect(pollHtml).toContain("Crea sondaggio");
  expect(pollHtml).not.toContain('id="post-content"');
  expect(pollHtml).toContain("hidden");
});

test("post composer has no separate URL input and post card avoids duplicate raw link text", () => {
  const composerHtml = renderToStaticMarkup(createElement(PostComposer, {
    userId: "test-member",
    onCreated: () => {},
  }));
  expect(composerHtml).toContain('id="post-content"');
  expect(composerHtml).not.toContain('id="post-link"');
  expect(composerHtml).not.toContain('type="url"');

  const cardHtml = renderToStaticMarkup(createElement(PostCard, {
    post: {
      id: "00000000-0000-4000-8000-0000000000p9",
      author_id: "test-member",
      content: "https://example.com/articolo",
      link_url: "https://example.com/articolo",
      link_title: "Articolo di esempio",
      link_description: "Sommario",
      link_image_url: null,
      image_path: null,
      created_at: "2026-01-01T00:00:00+00:00",
      updated_at: "2026-01-01T00:00:00+00:00",
      itemType: "post",
      author: {
        username: "mario",
        display_name: "Mario Rossi",
        avatar_path: null,
        theme_color: "slate",
        role: "user",
        avatarUrl: null,
      },
      imageUrl: null,
      imageError: false,
      linkTarget: null,
    },
    currentUserId: "someone",
    isAdmin: false,
    onUpdated: async () => {},
    onDeleted: () => {},
    onRefresh: async () => false,
  }));
  expect(cardHtml).toContain("Articolo di esempio");
  expect(cardHtml).toContain('href="https://example.com/articolo"');
  expect(cardHtml).not.toContain("whitespace-pre-wrap");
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
  expect(html).toContain("Crea sondaggio");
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
  expect(html).toContain("75%");
  expect(html).toContain("3 voti");
  expect(html).toContain("25%");
  expect(html).toContain("1 voto");
  expect(html).toContain("Classico");
  expect(html).toContain("2 votanti");
  expect(html).toContain("Vedi votanti (3)");
  expect(html).toContain('href="/u/anna"');
  expect(html).toContain("Nessun votante");
  expect(html).not.toContain("Azioni");
  expect(html).not.toContain("Salva voto");
  expect(html).not.toContain("Registrazione voto...");
  expect(html).not.toContain("Rimozione voto...");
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
  expect(withDeadline).toContain("Aperto · Scade");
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

  const eventEditHtml = renderToStaticMarkup(createElement(PollEditForm, {
    poll: pollFixture({
      poll_type: "event",
      event_color: "emerald",
      resolution_status: "resolved",
      closes_at: "2027-03-01T14:30:00+00:00",
    }),
    onSaved: () => {},
    onCancel: () => {},
  }));
  expect(eventEditHtml).toContain("Nome evento");
  expect(eventEditHtml).toContain("Scadenza (obbligatoria)");
  expect(eventEditHtml).not.toContain("Rimuovi scadenza");
  expect(eventEditHtml).toContain("disabled");
});

test("poll card renders event poll states and restricts tie resolution to admins", () => {
  const tiePoll = pollFixture({
    poll_type: "event",
    event_color: "amber",
    resolution_status: "tie_pending",
    isOpen: false,
    tiedOptionIds: ["00000000-0000-4000-8000-0000000001a1", "00000000-0000-4000-8000-0000000001b2"],
  });

  const memberTieHtml = renderToStaticMarkup(createElement(PollCard, {
    poll: tiePoll,
    currentUserId: "someone-else",
    isAdmin: false,
    onPollUpdated: () => {},
    onDeleted: () => {},
    onRefresh: async () => null,
  }));
  expect(memberTieHtml).toContain("Evento");
  expect(memberTieHtml).toContain("in attesa della scelta di un amministratore");
  expect(memberTieHtml).not.toContain("Conferma data nel calendario");

  const adminTieHtml = renderToStaticMarkup(createElement(PollCard, {
    poll: tiePoll,
    currentUserId: "test-admin",
    isAdmin: true,
    onPollUpdated: () => {},
    onDeleted: () => {},
    onRefresh: async () => null,
  }));
  expect(adminTieHtml).toContain("Conferma data nel calendario");
  expect(adminTieHtml).toContain("Date a pari merito");

  const resolvedHtml = renderToStaticMarkup(createElement(PollCard, {
    poll: pollFixture({
      poll_type: "event",
      event_color: "emerald",
      resolution_status: "resolved",
      isOpen: false,
      linkedEvent: { id: "e1", event_date: "2026-12-20", event_time: "20:00" },
    }),
    currentUserId: "test-member",
    isAdmin: false,
    onPollUpdated: () => {},
    onDeleted: () => {},
    onRefresh: async () => null,
  }));
  expect(resolvedHtml).toContain("Evento inserito in calendario: 20/12/2026 · 20:00");
  expect(resolvedHtml).toContain('href="/calendar?mese=2026-12&amp;giorno=2026-12-20"');
  expect(resolvedHtml).not.toContain("Riapri sondaggio");

  const adminPanelTie = renderToStaticMarkup(createElement(AdminPollsPanel, {
    polls: [tiePoll],
  }));
  expect(adminPanelTie).toContain("Evento");
  expect(adminPanelTie).toContain("Pareggio da risolvere");
  expect(adminPanelTie).toContain("Conferma data nel calendario");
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
  const adminView = await renderApp(profilePage("target"));
  expect(adminView).toContain("bg-linear-to-r from-emerald-500 to-emerald-700");
  expect(adminView).toContain("Riprendiamoci");
  expect(adminView).toContain('src="/icons/logo.png"');
  expect(adminView).toContain('src="https://storage.example/signed/target"');
  expect(adminView).toContain("ring-emerald-400");
  expect(adminView).toContain("Bio dell&#x27;autore");
  expect(adminView).toContain("@target");
  expect(adminView).toContain("Membro dal");
  expect(adminView).toContain("<dd>3</dd>");
  expect(adminView).not.toContain("QR code della tessera");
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
  const adminTarget = await renderApp(profilePage("target"));
  expect(adminTarget.slice(adminTarget.indexOf("<main"), adminTarget.indexOf("</main>"))).toContain(">Admin</span>");
  expect(adminTarget).toContain("Impossibile caricare i post. Riprova.");
  expect(adminTarget).not.toContain("https://storage.example/signed/target");
});

test("membership card shows group identity, labeled names and the QR code", async () => {
  const card = (profile: Profile) =>
    renderToStaticMarkup(
      createElement(MembershipCard, { profile, avatarUrl: null, postCount: 3 }),
    );

  const withNames = card({
    ...targetProfile,
    first_name: "Anna",
    last_name: "Bianchi Neri",
    qr_content: "Tessera\nhttps://riprendiamoci.example/tessera",
  });
  expect(withNames).toContain("Riprendiamoci");
  expect(withNames).toContain(">Tessera Socio</span>");
  expect(withNames).toContain("Scansiona per verificare");
  expect(withNames).toContain("border-dashed");
  expect(withNames).toContain('src="/icons/logo.png"');
  expect(withNames).toContain(">Nome</span>");
  expect(withNames).toContain(">Cognome</span>");
  expect(withNames).toContain('id="profile-first-name">Anna</span>');
  expect(withNames).toContain('id="profile-last-name">Bianchi Neri</span>');
  expect(withNames).toContain('aria-labelledby="profile-first-name profile-last-name"');
  expect(withNames).not.toContain(">Target</h1>");
  expect(withNames).toContain('aria-label="QR code della tessera"');
  expect(withNames).toContain("<path");
  expect(withNames).toContain("bg-white");
  expect(withNames).toContain("Contenuto: Tessera\nhttps://riprendiamoci.example/tessera");
  expect(withNames).not.toContain("<a ");
  expect(withNames).not.toContain("Modifica profilo");

  const withDisplay = card({ ...targetProfile });
  expect(withDisplay).toContain('id="profile-heading">Target</h1>');
  expect(withDisplay).toContain(">Tessera Socio</span>");
  expect(withDisplay).not.toContain("border-dashed");
  expect(withDisplay).not.toContain(">Nome</span>");
  expect(withDisplay).not.toContain(">Cognome</span>");
  expect(withDisplay).not.toContain("QR code della tessera");
  expect(withDisplay).not.toContain("Contenuto:");
  expect(withDisplay).not.toContain("Modifica profilo");
  expect(withDisplay).toContain("Tessera valida ·");

  const partial = card({ ...targetProfile, first_name: "Anna", last_name: "   " });
  expect(partial).toContain('id="profile-heading">Target</h1>');
  expect(partial).not.toContain(">Cognome</span>");

  const withMarkup = card({
    ...targetProfile,
    first_name: "Anna",
    last_name: "Bianchi",
    qr_content: "<script>alert(1)</script> & amici",
  });
  expect(withMarkup).toContain("&lt;script&gt;alert(1)&lt;/script&gt; &amp; amici");
  expect(withMarkup).not.toContain("<script>");
  expect(withMarkup).not.toContain("<a ");
});

test("settings page requires a session and renders the editable form with read-only identity", async () => {
  current = { ok: false, code: "unauthenticated", message: "Accedi per continuare." };
  await expectRedirect(() => ProfileSettingsPage(), "/login");

  current = authorized;
  pushSubscriptionCount = 2;
  pushSubscriptionCountError = null;
  notificationSettingsProps = [];
  const html = await renderApp(ProfileSettingsPage());
  expect(html).toContain("Impostazioni profilo");
  expect(html).not.toContain("Aspetto dell&#x27;app");
  expect(html).not.toContain("Aspetto dell'app");
  expect(html).toContain("Form impostazioni fixture");
  const profileFormIndex = html.indexOf("Form impostazioni fixture");
  const passwordFormIndex = html.indexOf("Form password fixture");
  const notificationsIndex = html.indexOf("Notifiche fixture");
  expect(profileFormIndex).toBeGreaterThanOrEqual(0);
  expect(passwordFormIndex).toBeGreaterThan(profileFormIndex);
  expect(notificationsIndex).toBeGreaterThan(passwordFormIndex);
  expect(html).toContain("Notifiche fixture devices:2");
  expect(html).toContain("@test_admin");
  expect(html).toContain('href="/u/test_admin"');
  expect(notificationSettingsProps[0]).toEqual({
    notifyNewPosts: true,
    notifyNewPolls: true,
    notifyNewNotes: true,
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
  expect(failed).not.toContain("Form password fixture");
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
  const adminEditFormIndex = html.indexOf("Form modifica utente fixture");
  const adminPasswordIndex = html.indexOf("Form password admin fixture test-target");
  expect(adminPasswordIndex).toBeGreaterThan(adminEditFormIndex);
  expect(html).toContain("@target");

  targetResult = { data: null, error: { code: "db_unavailable" } };
  const failed = renderToStaticMarkup(await adminEditPage("test-target"));
  expect(failed).toContain('role="alert"');
  expect(failed).toContain("Impossibile caricare l&#x27;utente. Riprova.");
  expect(failed).not.toContain("Form password admin fixture");
});

test("calendar page enforces auth, allows member event creation, hides others' edit/tie actions, and renders location and notes count", async () => {
  current = { ok: false, code: "unauthenticated", message: "Accedi per continuare." };
  await expectRedirect(() => calendarPage(), "/login");

  current = member;
  calendarMonthResult = {
    ok: true,
    data: {
      month: "2026-12",
      today: "2026-12-07",
      events: [
        {
          id: "00000000-0000-4000-8000-00000000e001",
          title: "Cena natalizia",
          description: "Piazza centrale",
          location: "Sala civica",
          event_date: "2026-12-07",
          event_time: "20:30",
          color: "emerald",
          created_by: "test-admin",
          source_poll_id: "00000000-0000-4000-8000-0000000000p1",
          source_option_id: "00000000-0000-4000-8000-0000000001a1",
          created_at: "2026-12-01T00:00:00Z",
          updated_at: "2026-12-01T00:00:00Z",
          sourcePollQuestion: "Quando facciamo la cena?",
          notesCount: 2,
          voters: [
            {
              id: "u1",
              username: "anna",
              display_name: "Anna Bianchi",
              avatar_path: null,
              theme_color: "rose",
              avatarUrl: null,
            },
          ],
        },
      ],
      pendingTiePolls: [
        {
          id: "tie-1",
          question: "Gita in montagna?",
          event_color: "amber",
          closed_at: null,
          closes_at: "2026-12-06T10:00:00Z",
          tiedOptions: [
            { id: "o1", label: "14/12/2026", event_date: "2026-12-14", event_time: null, voteCount: 2 },
            { id: "o2", label: "15/12/2026", event_date: "2026-12-15", event_time: null, voteCount: 2 },
          ],
        },
      ],
    },
  };

  const memberHtml = renderToStaticMarkup(await calendarPage({ mese: "2026-12", giorno: "2026-12-07" }));
  expect(calendarMonthCalls).toEqual([{ month: "2026-12" }]);
  expect(memberHtml).toContain(">Calendario</h1>");
  expect(memberHtml).toContain("Cena natalizia");
  expect(memberHtml).toContain("20:30");
  expect(memberHtml).toContain("Sala civica");
  expect(memberHtml).toContain("2 appunti");
  expect(memberHtml).toContain('href="/calendar/00000000-0000-4000-8000-00000000e001"');
  expect(memberHtml).toContain("Piazza centrale");
  expect(memberHtml).toContain("bg-emerald-600");
  expect(memberHtml).toContain("Utenti che hanno selezionato questa data (1)");
  expect(memberHtml).toContain("Anna Bianchi");
  expect(memberHtml).toContain('href="/u/anna"');
  expect(memberHtml).toContain("Nuovo evento");
  expect(memberHtml).not.toContain(">Modifica<");
  expect(memberHtml).not.toContain("Sondaggi evento in pareggio da decidere");

  current = authorized;
  const adminHtml = renderToStaticMarkup(await calendarPage({ mese: "2026-12", giorno: "2026-12-07" }));
  expect(adminHtml).toContain("Nuovo evento");
  expect(adminHtml).toContain("Modifica");
  expect(adminHtml).toContain("Elimina");
  expect(adminHtml).toContain("Sondaggi evento in pareggio da decidere (1)");
  expect(adminHtml).toContain("Gita in montagna?");

  calendarMonthResult = { ok: false, code: "database", message: "Impossibile caricare il calendario. Riprova." };
  const errorHtml = renderToStaticMarkup(await calendarPage());
  expect(errorHtml).toContain('role="alert"');
  expect(errorHtml).toContain("Impossibile caricare il calendario. Riprova.");
});

test("MarkdownViewer neutralizes raw HTML and javascript links while rendering GFM", () => {
  const md = [
    "## Ordine del giorno",
    "",
    "<script>alert(1)</script>",
    "<img src=x onerror=alert(1) />",
    "",
    "- [x] Compito svolto",
    "> Citazione",
    "[Ok](https://example.org) [Bad](javascript:alert(1))",
  ].join("\n");
  const html = renderToStaticMarkup(createElement(MarkdownViewer, { content: md }));
  expect(html).not.toContain("<script>");
  expect(html).not.toContain("<img");
  expect(html).not.toContain("javascript:");
  expect(html).toContain("<h2");
  expect(html).toContain("<blockquote");
  expect(html).toContain('type="checkbox"');
  expect(html).toContain('href="https://example.org"');
});

test("calendar detail, notes pages, and admin notes pages enforce auth/roles and render expected links", async () => {
  const evId = "00000000-0000-4000-8000-00000000e001";
  const note1Id = "00000000-0000-4000-8000-00000000a001";
  const note2Id = "00000000-0000-4000-8000-00000000a002";

  const note1 = {
    id: note1Id,
    author_id: "test-member",
    event_id: evId,
    title: "Appunti di Marco",
    content: "## Punti\n- Primo",
    tags: ["verbale"],
    merged_from_authors: [],
    created_at: "2026-12-08T10:00:00Z",
    updated_at: "2026-12-08T10:00:00Z",
    excerpt: "Punti Primo",
    author: {
      username: "test_member",
      display_name: "Member",
      avatar_path: null,
      theme_color: "slate",
      avatarUrl: null,
    },
    event: {
      id: evId,
      title: "Assemblea",
      event_date: "2026-12-20",
      event_time: "20:00",
      color: "blue",
      location: "Sala civica",
    },
  };
  const note2 = {
    ...note1,
    id: note2Id,
    author_id: "test-admin",
    title: "Appunti di Admin",
    author: {
      username: "test_admin",
      display_name: "Administrator",
      avatar_path: null,
      theme_color: "slate",
      avatarUrl: null,
    },
  };

  current = member;
  eventWithNotesResult = {
    ok: true,
    data: {
      event: {
        id: evId,
        title: "Assemblea",
        description: "Ordine",
        location: "Sala civica",
        event_date: "2026-12-20",
        event_time: "20:00",
        color: "blue",
        created_by: "test-admin",
        source_poll_id: null,
        source_option_id: null,
        created_at: "2026-12-01T00:00:00Z",
        updated_at: "2026-12-01T00:00:00Z",
        voters: [],
        sourcePollQuestion: null,
        notesCount: 2,
      },
      notes: [note1, note2],
      viewerNoteId: null,
    },
  };

  const evMemberHtml = renderToStaticMarkup(
    await CalendarEventDetailPage({ params: Promise.resolve({ id: evId }) }),
  );
  expect(evMemberHtml).toContain("Scrivi i tuoi appunti");
  expect(evMemberHtml).toContain(`/notes/new?eventId=${evId}`);
  expect(evMemberHtml).not.toContain("Unisci appunti di questo incontro");

  eventWithNotesResult = {
    ok: true,
    data: {
      ...eventWithNotesResult.data,
      viewerNoteId: note1Id,
    },
  };
  current = authorized;
  const evAdminHtml = renderToStaticMarkup(
    await CalendarEventDetailPage({ params: Promise.resolve({ id: evId }) }),
  );
  expect(evAdminHtml).toContain("Modifica i tuoi appunti");
  expect(evAdminHtml).toContain("Unisci appunti di questo incontro");
  expect(evAdminHtml).toContain(`/admin/notes/merge?ids=${note1Id},${note2Id}`);

  // /notes, /notes/new, /notes/[id], /notes/[id]/edit
  current = member;
  notesPageResult = { ok: true, data: { items: [{ ...note1, merged_from_authors: ["Anna", "Luca"] }], nextCursor: null } };
  const notesHtml = renderToStaticMarkup(await NotesPage({ searchParams: Promise.resolve({}) }));
  expect(notesHtml).toContain("Appunti di Marco");
  expect(notesHtml).toContain("Unito da Anna, Luca");
  expect(notesHtml).toContain("Nuovo appunto");

  eventsListResult = { ok: true, data: [] };
  const newNoteHtml = renderToStaticMarkup(await NewNotePage({ searchParams: Promise.resolve({ eventId: evId }) }));
  expect(newNoteHtml).toContain("Nuovo appunto");
  expect(newNoteHtml).toContain("Invia notifica al gruppo");

  noteDetailResult = { ok: true, data: note1 };
  const detailHtml = renderToStaticMarkup(await NoteDetailPage({ params: Promise.resolve({ id: note1Id }) }));
  expect(detailHtml).toContain("Esporta .md");
  expect(detailHtml).toContain("Modifica");

  const editOwnHtml = renderToStaticMarkup(await EditNotePage({ params: Promise.resolve({ id: note1Id }) }));
  expect(editOwnHtml).toContain("Modifica appunto");

  // Non-author non-admin redirected from /notes/[id]/edit
  noteDetailResult = { ok: true, data: note2 };
  await expectRedirect(() => EditNotePage({ params: Promise.resolve({ id: note2Id }) }), `/notes/${note2Id}`);

  // Admin notes & merge guard + default-unchecked deleteSources
  authorization = { ok: false, code: "forbidden", message: "Accesso negato" };
  await expectRedirect(() => AdminNotesPage({ searchParams: Promise.resolve({}) }), "/");
  await expectRedirect(() => AdminNotesMergePage({ searchParams: Promise.resolve({ ids: `${note1Id},${note2Id}` }) }), "/");

  authorization = authorized;
  adminNotesResult = { ok: true, data: [note1, note2] };
  const adminNotesHtml = renderToStaticMarkup(await AdminNotesPage({ searchParams: Promise.resolve({}) }));
  expect(adminNotesHtml).toContain("Gestione appunti");

  notesByIdsResult = { ok: true, data: [note1, note2] };
  const mergeHtml = renderToStaticMarkup(
    await AdminNotesMergePage({ searchParams: Promise.resolve({ ids: `${note1Id},${note2Id}` }) }),
  );
  expect(mergeHtml).toContain("## Appunti di Member (@test_member)");
  expect(mergeHtml).toContain("## Appunti di Administrator (@test_admin)");
  expect(mergeHtml).toContain("Elimina gli appunti originali dopo il merge");
  expect(mergeHtml).not.toMatch(/<input[^>]*type="checkbox"[^>]*checked=""[^>]*><span>Elimina gli appunti originali/);
});

test("auto-resize textarea calculates height dynamically and keeps MarkdownEditor fixed", () => {
  const autoHtml = renderToStaticMarkup(createElement(AutoResizeTextarea, {
    id: "bio-test",
    className: "field min-h-24",
    value: "Riga 1\nRiga 2",
    onChange: () => {},
  }));
  expect(autoHtml).toContain("<textarea");
  expect(autoHtml).toContain("resize-none");
  expect(autoHtml).not.toContain("resize-y");

  const composerHtml = renderToStaticMarkup(createElement(PostComposer, {
    userId: "test-member",
    onCreated: () => {},
  }));
  expect(composerHtml).toContain("resize-none");
  expect(composerHtml).not.toContain("resize-y");

  const pollComposerHtml = renderToStaticMarkup(createElement(PollComposer, {
    onCreated: () => {},
  }));
  expect(pollComposerHtml).toContain("resize-none");
  expect(pollComposerHtml).not.toContain("resize-y");

  const eventFormHtml = renderToStaticMarkup(createElement(CalendarEventForm, {
    mode: "create",
    defaultDate: "2026-12-20",
    onSaved: () => {},
    onCancel: () => {},
  }));
  expect(eventFormHtml).toContain("resize-none");
  expect(eventFormHtml).not.toContain("resize-y");

  const notesEditorHtml = renderToStaticMarkup(createElement(MarkdownEditor, {
    id: "note-content",
    draftKey: "test-note-draft",
    value: "Testo appunto",
    onChange: () => {},
  }));
  expect(notesEditorHtml).toContain("resize-y");
  expect(notesEditorHtml).toContain('rows="14"');

  let scrollHeight = 140;
  const mockEl = {
    offsetParent: {},
    clientWidth: 300,
    offsetHeight: 98,
    clientHeight: 96,
    get scrollHeight() {
      return scrollHeight;
    },
    style: { height: "", overflowY: "" },
  } as unknown as HTMLTextAreaElement;

  syncTextareaHeight(mockEl, 300);
  expect(mockEl.style.height).toBe("142px");
  expect(mockEl.style.overflowY).toBe("hidden");

  scrollHeight = 420;
  syncTextareaHeight(mockEl, 300);
  expect(mockEl.style.height).toBe("300px");
  expect(mockEl.style.overflowY).toBe("auto");

  scrollHeight = 80;
  syncTextareaHeight(mockEl, 300);
  expect(mockEl.style.height).toBe("82px");
  expect(mockEl.style.overflowY).toBe("hidden");

  const hiddenEl = {
    offsetParent: null,
    clientWidth: 0,
    offsetHeight: 0,
    clientHeight: 0,
    scrollHeight: 0,
    style: { height: "120px", overflowY: "hidden" },
  } as unknown as HTMLTextAreaElement;
  syncTextareaHeight(hiddenEl, 300);
  expect(hiddenEl.style.height).toBe("120px");
});

test("page header renders title and subtitle with an optional action", async () => {
  const withAction = renderToStaticMarkup(
    createElement(
      PageHeader,
      {
        title: "Post",
        subtitle: "Aggiornamenti, link utili e foto condivise dal gruppo.",
        action: createElement("a", { href: "#nuovo", className: "button" }, "Nuovo post"),
      },
    ),
  );
  expect(withAction).toContain(">Post</h1>");
  expect(withAction).toContain("Aggiornamenti, link utili e foto condivise dal gruppo.");
  expect(withAction).toContain(">Nuovo post</a>");

  const withoutAction = renderToStaticMarkup(
    createElement(PageHeader, { title: "Profilo socio", subtitle: "La tessera digitale del socio." }),
  );
  expect(withoutAction).toContain(">Profilo socio</h1>");
  expect(withoutAction).not.toContain("button");
});

test("post card renders internal link previews with in-app navigation", async () => {
  const noteId = "00000000-0000-4000-8000-0000000000a1";
  const html = renderToStaticMarkup(createElement(PostCard, {
    post: {
      id: "00000000-0000-4000-8000-0000000000pi",
      author_id: "test-member",
      content: `Riepilogo: https://app.test/notes/${noteId}`,
      link_url: `https://app.test/notes/${noteId}`,
      link_title: null,
      link_description: null,
      link_image_url: null,
      image_path: null,
      created_at: "2026-01-01T00:00:00+00:00",
      updated_at: "2026-01-01T00:00:00+00:00",
      itemType: "post",
      author: {
        username: "mario",
        display_name: "Mario Rossi",
        avatar_path: null,
        theme_color: "slate",
        role: "user",
        avatarUrl: null,
      },
      imageUrl: null,
      imageError: false,
      linkTarget: { kind: "note", title: "Verbale riunione", context: "di Mario Rossi" },
    },
    currentUserId: "someone",
    isAdmin: false,
    onUpdated: async () => {},
    onDeleted: () => {},
    onRefresh: async () => true,
  }));

  expect(html).toContain("Verbale riunione");
  expect(html).toContain("Appunti · di Mario Rossi");
  expect(html).toContain(`href="/notes/${noteId}"`);
  expect(html).not.toContain('target="_blank"');

  const essential = renderToStaticMarkup(createElement(InternalLinkCard, {
    href: "/polls",
    target: { kind: "page", title: "app.test", context: "/polls" },
  }));
  expect(essential).toContain(">app.test</span>");
  expect(essential).toContain('href="/polls"');
  expect(essential).not.toContain('target="_blank"');
});
