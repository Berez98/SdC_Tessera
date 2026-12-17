import assert from "node:assert/strict";
import { beforeEach, mock, test } from "node:test";
import type { ProfileResult } from "../auth/session.ts";

const adminId = "00000000-0000-4000-8000-00000000000a";
const memberId = "00000000-0000-4000-8000-000000000001";
const otherId = "00000000-0000-4000-8000-000000000002";

function uuid(index: number) {
  return `00000000-0000-4000-8000-${index.toString().padStart(12, "0")}`;
}

function stamp(index: number) {
  return `2026-01-01T00:00:${(index % 60).toString().padStart(2, "0")}.123456+00:00`;
}

function authorData(avatarPath: string | null = null, username = "member") {
  return {
    username,
    display_name: "Member",
    avatar_path: avatarPath,
    theme_color: "slate",
  };
}

const memberProfile: ProfileResult = {
  ok: true,
  user: {
    id: memberId,
    aud: "authenticated",
    app_metadata: {},
    user_metadata: {},
    created_at: "2026-01-01T00:00:00Z",
  },
  profile: {
    id: memberId,
    username: "member",
    display_name: "Member",
    role: "user",
    created_at: "2026-01-01T00:00:00Z",
    bio: null,
    avatar_path: null,
    theme_color: "slate",
    updated_at: "2026-01-01T00:00:00Z",
    notify_new_posts: true,
    notify_new_polls: true,
    notify_new_notes: true,
    first_name: null, last_name: null, qr_content: null,
  },
};

const adminProfile: ProfileResult = {
  ok: true,
  user: {
    id: adminId,
    aud: "authenticated",
    app_metadata: {},
    user_metadata: {},
    created_at: "2026-01-01T00:00:00Z",
  },
  profile: {
    id: adminId,
    username: "admin",
    display_name: "Admin",
    role: "admin",
    created_at: "2026-01-01T00:00:00Z",
    bio: null,
    avatar_path: null,
    theme_color: "rose",
    updated_at: "2026-01-01T00:00:00Z",
    notify_new_posts: true,
    notify_new_polls: true,
    notify_new_notes: true,
    first_name: null, last_name: null, qr_content: null,
  },
};

const state = {
  identity: memberProfile as ProfileResult,
  clients: 0,
  polls: [] as Array<Record<string, unknown>>,
  pollOptions: [] as Array<Record<string, unknown>>,
  pollVotes: [] as Array<Record<string, unknown>>,
  pollsError: null as { code: string } | null,
  detailError: null as { code: string } | null,
  selection: "",
  orders: [] as Array<{ column: string; ascending: boolean }>,
  eqFilters: [] as Array<[string, unknown]>,
  inFilters: [] as Array<[string, unknown[]]>,
  orFilters: [] as string[],
  limit: -1,
  signedCalls: [] as Array<{ bucket: string; paths: string[]; expiresIn: number }>,
  calendarEvents: [] as Array<Record<string, unknown>>,
  finalizeCalls: 0,
};

function makePollRow(index: number, overrides: Record<string, unknown> = {}) {
  return {
    id: uuid(index),
    author_id: memberId,
    question: `Domanda ${index}`,
    description: null,
    allow_multiple: false,
    closes_at: null,
    closed_at: null,
    poll_type: "standard",
    event_color: null,
    resolution_status: "none",
    tie_notified_at: null,
    created_at: stamp(index),
    updated_at: stamp(index),
    author: authorData(),
    ...overrides,
  };
}

function makeOption(pollIndex: number, position: number, label = `Opzione ${position}`) {
  return {
    id: uuid(1000 + pollIndex * 10 + position),
    poll_id: uuid(pollIndex),
    label,
    position,
    event_date: null,
    event_time: null,
  };
}

function makeVote(pollIndex: number, position: number, userId: string) {
  return {
    poll_id: uuid(pollIndex),
    option_id: uuid(1000 + pollIndex * 10 + position),
    user_id: userId,
    created_at: "2026-01-01T00:05:00+00:00",
    user: authorData("member/avatar.webp"),
  };
}

mock.module(new URL("../calendar/finalize.ts", import.meta.url).href, {
  exports: {
    finalizeDueEventPolls: async () => {
      state.finalizeCalls += 1;
      return { processed: 0, resolved: 0, ties: 0, noVotes: 0, errors: 0 };
    },
  },
});

mock.module(new URL("../auth/session.ts", import.meta.url).href, {
  exports: {
    getCurrentProfile: async () => state.identity,
    requireAdmin: async () => {
      const current = state.identity;
      if (!current.ok) return current;
      if (current.profile.role !== "admin") {
        return {
          ok: false as const,
          code: "forbidden" as const,
          message: "Accesso riservato agli amministratori.",
        };
      }
      return current;
    },
  },
});

mock.module(new URL("../supabase/server.ts", import.meta.url).href, {
  exports: {
    createClient: async () => {
      state.clients++;
      return {
        from: (table: string) => {
          let result: { data: unknown; error: unknown } = { data: null, error: null };
          let usedIn = false;
          const builder = {
            select(value: string) {
              if (table === "polls") state.selection = value;
              return this;
            },
            order(column: string, options: { ascending: boolean }) {
              state.orders.push({ column, ascending: options.ascending });
              return this;
            },
            eq(column: string, value: unknown) {
              state.eqFilters.push([column, value]);
              if (table === "polls") {
                const id = String(value);
                const row = state.polls.find((poll) => poll.id === id) ?? null;
                result = { data: state.pollsError ? null : row, error: state.pollsError };
              }
              return this;
            },
            or(value: string) {
              state.orFilters.push(value);
              return this;
            },
            limit(value: number) {
              state.limit = value;
              return this;
            },
            in(column: string, values: unknown[]) {
              usedIn = true;
              state.inFilters.push([`${table}.${column}`, values]);
              if (table === "polls") {
                result = { data: state.polls, error: state.pollsError };
                return this;
              }
              const ids = values.map(String);
              const rows = table === "poll_options"
                ? state.pollOptions
                : table === "calendar_events"
                  ? state.calendarEvents
                  : state.pollVotes;
              result = {
                data: rows.filter((row) =>
                  ids.includes(String(row.poll_id)) || ids.includes(String(row.source_poll_id)),
                ),
                error: state.detailError,
              };
              return this;
            },
            maybeSingle: async () => result,
            then(
              onFulfilled: (value: { data: unknown; error: unknown }) => unknown,
              onRejected?: (reason: unknown) => unknown,
            ) {
              if (table === "polls" && !usedIn) {
                return Promise.resolve({ data: state.polls, error: state.pollsError })
                  .then(onFulfilled, onRejected);
              }
              return Promise.resolve(result).then(onFulfilled, onRejected);
            },
          };
          return builder;
        },
        storage: {
          from: (bucket: string) => ({
            createSignedUrls: async (paths: string[], expiresIn: number) => {
              state.signedCalls.push({ bucket, paths: [...paths], expiresIn });
              return {
                data: paths.map((path) => ({
                  path,
                  signedUrl: `https://storage.local/signed/${bucket}/${path}`,
                  error: null,
                })),
                error: null,
              };
            },
          }),
        },
      };
    },
  },
});

const {
  isPollOpen,
  parsePollStatus,
  loadPollDetails,
  withSignedAvatars,
  pollAvatarPaths,
  getFeedPoll,
  getAdminPolls,
} = await import("./queries.ts");

beforeEach(() => {
  state.identity = memberProfile;
  state.clients = 0;
  state.polls = [];
  state.pollOptions = [];
  state.pollVotes = [];
  state.pollsError = null;
  state.detailError = null;
  state.selection = "";
  state.orders.length = 0;
  state.eqFilters.length = 0;
  state.inFilters.length = 0;
  state.orFilters.length = 0;
  state.limit = -1;
  state.signedCalls.length = 0;
  state.calendarEvents = [];
  state.finalizeCalls = 0;
});

test("computes the open state from closure and deadline", () => {
  assert.equal(isPollOpen({ closed_at: null, closes_at: null }), true);
  assert.equal(
    isPollOpen({ closed_at: null, closes_at: "2999-01-01T00:00:00+00:00" }),
    true,
  );
  assert.equal(
    isPollOpen({ closed_at: null, closes_at: "2000-01-01T00:00:00+00:00" }),
    false,
  );
  assert.equal(
    isPollOpen({ closed_at: "2026-01-01T00:00:00+00:00", closes_at: null }),
    false,
  );
});

test("separates details of multiple polls, voters and signed paths", async () => {
  state.identity = adminProfile;
  const polls = [
    makePollRow(1, { allow_multiple: true }),
    makePollRow(2, { author_id: otherId, author: authorData("other/avatar.webp", "other") }),
  ] as Parameters<typeof loadPollDetails>[1];
  state.pollOptions = [makeOption(1, 0), makeOption(1, 1), makeOption(2, 0)];
  state.pollVotes = [
    makeVote(1, 0, memberId),
    makeVote(1, 0, otherId),
    makeVote(1, 1, memberId),
    makeVote(2, 0, otherId),
  ];

  const client = await (await import("../supabase/server.ts")).createClient();
  const details = await loadPollDetails(client, polls, memberId);
  assert.equal(details.ok, true);
  if (!details.ok) return;
  assert.deepEqual(state.inFilters, [
    ["poll_options.poll_id", [uuid(1), uuid(2)]],
    ["poll_votes.poll_id", [uuid(1), uuid(2)]],
  ]);

  const [multi, single] = details.data;
  assert.equal(multi.id, uuid(1));
  assert.deepEqual(
    multi.options.map((option) => option.position),
    [0, 1],
  );
  assert.equal(multi.options[0].voteCount, 2);
  assert.deepEqual(
    multi.options[0].voters.map((voter) => voter.id),
    [memberId, otherId],
  );
  assert.equal(multi.options[1].voteCount, 1);
  assert.equal(multi.voterCount, 2);
  assert.equal(multi.totalVotes, 3);
  assert.deepEqual(multi.myVotes, [multi.options[0].id, multi.options[1].id]);
  assert.equal(multi.isOpen, true);
  assert.equal(single.voterCount, 1);
  assert.equal(single.totalVotes, 1);
  assert.deepEqual(single.myVotes, []);

  assert.deepEqual(pollAvatarPaths(details.data), [
    "member/avatar.webp",
    "other/avatar.webp",
  ]);

  const signed = {
    urls: new Map([
      ["member/avatar.webp", "https://signed/member"],
      ["other/avatar.webp", "https://signed/other"],
    ]),
    failed: new Set<string>(),
  };
  const withUrls = withSignedAvatars(details.data, signed);
  assert.equal(withUrls[0].author.avatarUrl, null);
  assert.equal(withUrls[0].options[0].voters[0].avatarUrl, "https://signed/member");
  assert.equal(withUrls[0].options[0].voters[1].avatarUrl, "https://signed/member");
  assert.equal(withUrls[1].author.avatarUrl, "https://signed/other");

  const viewerless = await loadPollDetails(client, [], memberId);
  assert.equal(viewerless.ok, true);
  if (viewerless.ok) assert.deepEqual(viewerless.data, []);
});

test("marks a closed or expired poll and the visitor votes", async () => {
  const closed = makePollRow(1, { closed_at: "2026-01-01T00:04:00+00:00" });
  const expired = makePollRow(2, { closes_at: "2000-01-01T00:00:00+00:00" });
  const future = makePollRow(3, { closes_at: "2999-01-01T00:00:00+00:00" });
  state.pollOptions = [
    makeOption(1, 0),
    makeOption(2, 0),
    makeOption(3, 0),
  ];
  state.pollVotes = [makeVote(1, 0, memberId)];

  const client = await (await import("../supabase/server.ts")).createClient();
  const details = await loadPollDetails(
    client,
    [closed, expired, future] as Parameters<typeof loadPollDetails>[1],
    otherId,
  );
  assert.equal(details.ok, true);
  if (!details.ok) return;
  assert.equal(details.data[0].isOpen, false);
  assert.equal(details.data[1].isOpen, false);
  assert.equal(details.data[2].isOpen, true);
  assert.deepEqual(details.data[0].myVotes, []);
  assert.deepEqual(details.data.map((poll) => poll.voterCount), [1, 0, 0]);
});

test("reloads a single poll with details and signed avatars", async () => {
  state.polls = [makePollRow(1, { author: authorData("member/avatar.webp") })];
  state.pollOptions = [makeOption(1, 0), makeOption(1, 1)];
  state.pollVotes = [makeVote(1, 0, memberId), makeVote(1, 0, otherId)];

  const result = await getFeedPoll(uuid(1));
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.deepEqual(state.eqFilters, [["id", uuid(1)]]);
  assert.match(state.selection, /author:profiles!polls_author_id_fkey\(username, display_name, avatar_path, theme_color, role\)/);
  assert.equal(result.data.voterCount, 2);
  assert.equal(
    result.data.author.avatarUrl,
    "https://storage.local/signed/avatars/member/avatar.webp",
  );
  assert.equal(
    result.data.options[0].voters[0].avatarUrl,
    "https://storage.local/signed/avatars/member/avatar.webp",
  );
  assert.deepEqual(state.signedCalls, [{
    bucket: "avatars",
    paths: ["member/avatar.webp"],
    expiresIn: 3600,
  }]);

  state.polls = [];
  state.signedCalls.length = 0;
  const missing = await getFeedPoll(uuid(9));
  assert.equal(missing.ok, false);
  if (!missing.ok) assert.equal(missing.code, "not_found");

  const invalid = await getFeedPoll("not-a-uuid");
  assert.equal(invalid.ok, false);
  if (!invalid.ok) assert.equal(invalid.code, "validation");
});

test("denies unauthenticated access before creating a database client", async () => {
  state.identity = {
    ok: false,
    code: "unauthenticated",
    message: "Accedi per continuare.",
  };
  const result = await getFeedPoll(uuid(1));
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.code, "unauthenticated");
  assert.equal(state.clients, 0);
});

test("parses the admin status filter", () => {
  assert.equal(parsePollStatus(undefined), "all");
  assert.equal(parsePollStatus("all"), "all");
  assert.equal(parsePollStatus("open"), "open");
  assert.equal(parsePollStatus("closed"), "closed");
  assert.equal(parsePollStatus("recenti"), "all");
  assert.equal(parsePollStatus(["open"]), "all");
});

test("denies non admin readers before querying polls", async (t) => {
  t.mock.method(console, "error", () => {});
  const denied = await getAdminPolls("open");
  assert.equal(denied.ok, false);
  if (!denied.ok) assert.equal(denied.code, "forbidden");
  assert.equal(state.clients, 0);

  state.identity = {
    ok: false,
    code: "unauthenticated",
    message: "Accedi per continuare.",
  };
  const anonymous = await getAdminPolls();
  assert.equal(anonymous.ok, false);
  if (!anonymous.ok) assert.equal(anonymous.code, "unauthenticated");
  assert.equal(state.clients, 0);
});

test("lists all polls for the admin without pagination", async () => {
  state.identity = adminProfile;
  state.polls = [makePollRow(2), makePollRow(1)];
  state.pollOptions = [makeOption(1, 0)];
  state.pollVotes = [makeVote(1, 0, memberId)];

  const result = await getAdminPolls(undefined);
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(state.limit, -1);
  assert.deepEqual(state.orders, [
    { column: "created_at", ascending: false },
    { column: "id", ascending: false },
    { column: "position", ascending: true },
  ]);
  assert.deepEqual(state.orFilters, []);
  assert.deepEqual(
    result.data.polls.map((poll) => poll.id),
    [uuid(2), uuid(1)],
  );
  assert.equal(result.data.polls[1].voterCount, 1);
  assert.equal(result.data.polls[1].author.avatarUrl, null);
  assert.equal(
    result.data.polls[1].options[0].voters[0].avatarUrl,
    "https://storage.local/signed/avatars/member/avatar.webp",
  );
  assert.equal(result.data.polls[0].author.avatarUrl, null);
  assert.deepEqual(state.signedCalls, [{
    bucket: "avatars",
    paths: ["member/avatar.webp"],
    expiresIn: 3600,
  }]);

  state.orders.length = 0;
  state.signedCalls.length = 0;
  state.polls = [];
  state.pollOptions = [];
  state.pollVotes = [];
  const empty = await getAdminPolls("closed");
  assert.equal(empty.ok, true);
  if (empty.ok) assert.deepEqual(empty.data.polls, []);
});

test("applies open and closed status filters with server timestamps", async () => {
  state.identity = adminProfile;
  const open = await getAdminPolls("open");
  assert.equal(open.ok, true);
  assert.equal(state.orFilters.length, 1);
  assert.match(state.orFilters[0], /^and\(closed_at\.is\.null,or\(closes_at\.is\.null,closes_at\.gt\.\d{4}-\d{2}-\d{2}T/);

  state.orFilters.length = 0;
  const closed = await getAdminPolls("closed");
  assert.equal(closed.ok, true);
  assert.match(state.orFilters[0], /^closed_at\.not\.is\.null,closes_at\.lte\./);
});

test("distinguishes an empty list from a database failure", async (t) => {
  state.identity = adminProfile;
  const empty = await getAdminPolls("all");
  assert.equal(empty.ok, true);
  if (empty.ok) assert.deepEqual(empty.data.polls, []);

  t.mock.method(console, "error", () => {});
  state.pollsError = { code: "database_unavailable" };
  const failed = await getAdminPolls("all");
  assert.equal(failed.ok, false);
  if (!failed.ok) assert.equal(failed.code, "database");

  state.pollsError = null;
  state.polls = [makePollRow(1)];
  state.detailError = { code: "database_unavailable" };
  const detailFailed = await getAdminPolls("all");
  assert.equal(detailFailed.ok, false);
  if (!detailFailed.ok) assert.equal(detailFailed.code, "database");
});

test("computes tiedOptionIds for tie_pending and linkedEvent for resolved event polls", async () => {
  state.polls = [
    makePollRow(1, {
      poll_type: "event",
      event_color: "emerald",
      resolution_status: "tie_pending",
      closes_at: "2026-01-01T00:00:00Z",
    }),
    makePollRow(2, {
      poll_type: "event",
      event_color: "rose",
      resolution_status: "resolved",
      closes_at: "2026-01-01T00:00:00Z",
    }),
  ];
  state.pollOptions = [
    { ...makeOption(1, 0, "10/01/2026"), event_date: "2026-01-10", event_time: null },
    { ...makeOption(1, 1, "11/01/2026 · 20:00"), event_date: "2026-01-11", event_time: "20:00:00" },
    { ...makeOption(1, 2, "12/01/2026"), event_date: "2026-01-12", event_time: null },
    { ...makeOption(2, 0, "15/01/2026"), event_date: "2026-01-15", event_time: "19:30:00" },
  ];
  state.pollVotes = [
    makeVote(1, 0, memberId),
    makeVote(1, 1, otherId),
  ];
  state.calendarEvents = [
    {
      id: uuid(99),
      source_poll_id: uuid(2),
      event_date: "2026-01-15",
      event_time: "19:30:00",
    },
  ];

  const client = await (await import("../supabase/server.ts")).createClient();
  const details = await loadPollDetails(
    client,
    state.polls as Parameters<typeof loadPollDetails>[1],
    memberId,
  );
  assert.equal(details.ok, true);
  if (!details.ok) return;
  assert.deepEqual(details.data[0].tiedOptionIds, [uuid(1010), uuid(1011)]);
  assert.equal(details.data[0].options[1].event_time, "20:00");
  assert.deepEqual(details.data[1].linkedEvent, {
    id: uuid(99),
    event_date: "2026-01-15",
    event_time: "19:30",
  });
});
