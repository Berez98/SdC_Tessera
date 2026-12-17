import assert from "node:assert/strict";
import { beforeEach, mock, test } from "node:test";
import type { ProfileResult } from "../auth/session.ts";

const authorId = "00000000-0000-4000-8000-0000000000aa";
const state = {
  identity: null as ProfileResult | null,
  clients: 0,
  feedRows: [] as Array<Record<string, unknown>>,
  feedError: null as { code: string } | null,
  posts: [] as Array<Record<string, unknown>>,
  polls: [] as Array<Record<string, unknown>>,
  pollOptions: [] as Array<Record<string, unknown>>,
  pollVotes: [] as Array<Record<string, unknown>>,
  detailError: null as { code: string } | null,
  clientsLog: [] as string[],
  selection: "",
  orders: [] as Array<{ column: string; ascending: boolean }>,
  eqFilters: [] as Array<[string, unknown]>,
  inFilters: [] as Array<[string, unknown[]]>,
  limit: 0,
  cursorFilter: "",
  signedCalls: [] as Array<{ bucket: string; paths: string[]; expiresIn: number }>,
  events: [] as string[],
  finalizeCalls: 0,
  finalizeGate: null as Promise<void> | null,
  finalizeError: null as unknown,
  requestOrigin: null as string | null,
  internalNotes: [] as Array<Record<string, unknown>>,
  internalEvents: [] as Array<Record<string, unknown>>,
};

function uuid(index: number) {
  return `00000000-0000-4000-8000-${index.toString().padStart(12, "0")}`;
}

function stamp(index: number) {
  return `2026-01-01T00:00:${(index % 60).toString().padStart(2, "0")}.123456+00:00`;
}

function authorData(avatarPath: string | null = null) {
  return {
    username: "member",
    display_name: "Member",
    avatar_path: avatarPath,
    theme_color: "slate",
  };
}

function makePostRow(index: number, avatarPath: string | null = null, imagePath: string | null = null) {
  return {
    id: uuid(index),
    author_id: authorId,
    content: `Post ${index}`,
    link_url: null as string | null,
    link_title: null,
    link_description: null,
    link_image_url: null,
    image_path: imagePath,
    created_at: stamp(index),
    updated_at: stamp(index),
    author: authorData(avatarPath),
  };
}

function makePollRow(index: number, avatarPath: string | null = null) {
  return {
    id: uuid(index),
    author_id: authorId,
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
    author: authorData(avatarPath),
  };
}

function makeFeedRow(index: number, itemType: "post" | "poll") {
  return { item_type: itemType, item_id: uuid(index), created_at: stamp(index) };
}

function makeOption(pollIndex: number, position: number) {
  return {
    id: uuid(1000 + pollIndex * 10 + position),
    poll_id: uuid(pollIndex),
    label: `Opzione ${position}`,
    position,
    event_date: null,
    event_time: null,
  };
}

function makeVote(
  pollIndex: number,
  position: number,
  userId: string,
  createdAt = "2026-01-01T00:05:00+00:00",
) {
  return {
    poll_id: uuid(pollIndex),
    option_id: uuid(1000 + pollIndex * 10 + position),
    user_id: userId,
    created_at: createdAt,
    user: authorData(),
  };
}

const voterId = "00000000-0000-4000-8000-000000000002";

mock.module(new URL("../calendar/finalize.ts", import.meta.url).href, {
  exports: {
    finalizeDueEventPolls: async () => {
      state.finalizeCalls += 1;
      state.events.push("finalize:start");
      if (state.finalizeGate) await state.finalizeGate;
      if (state.finalizeError) throw state.finalizeError;
      state.events.push("finalize:end");
      return {
        processed: 0,
        resolved: 0,
        ties: 0,
        noVotes: 0,
        errors: 0,
      };
    },
  },
});

mock.module(new URL("../auth/session.ts", import.meta.url).href, {
  exports: {
    getCurrentProfile: async () => state.identity,
    requireAdmin: async () => state.identity,
  },
});

mock.module(new URL("../supabase/server.ts", import.meta.url).href, {
  exports: {
    createClient: async () => {
      state.clients++;
      return {
        from: (table: string) => {
          state.clientsLog.push(table);
          const detailTables: Record<string, Array<Record<string, unknown>>> = {
            posts: state.posts,
            polls: state.polls,
            poll_options: state.pollOptions,
            poll_votes: state.pollVotes,
            notes: state.internalNotes,
            calendar_events: state.internalEvents,
          };
          let result: { data: unknown; error: unknown } = { data: [], error: null };
          const builder = {
            select(value: string) {
              if (table === "feed_items") state.selection = value;
              return this;
            },
            order(column: string, options: { ascending: boolean }) {
              state.orders.push({ column, ascending: options.ascending });
              return this;
            },
            eq(column: string, value: unknown) {
              state.eqFilters.push([column, value]);
              return this;
            },
            limit(value: number) {
              state.limit = value;
              return this;
            },
            or(value: string) {
              state.cursorFilter = value;
              return this;
            },
            in(column: string, values: unknown[]) {
              state.inFilters.push([`${table}.${column}`, values]);
              if (table === "feed_items") {
                result = { data: state.feedRows, error: state.feedError };
                return this;
              }
              const ids = values.map(String);
              result = {
                data: (detailTables[table] ?? []).filter(
                  (row) => ids.includes(String((row as Record<string, unknown>).id))
                    || ids.includes(String((row as Record<string, unknown>)[column])),
                ),
                error: state.detailError,
              };
              return this;
            },
            returns() {
              return this;
            },
            then(
              onFulfilled: (value: { data: unknown; error: unknown }) => unknown,
              onRejected?: (reason: unknown) => unknown,
            ) {
              state.events.push(`then:${table}`);
              if (table === "feed_items") {
                return Promise.resolve({ data: state.feedRows, error: state.feedError })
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
              return { data: [], error: null };
            },
          }),
        },
      };
    },
  },
});

mock.module(new URL("./request-origin.ts", import.meta.url).href, {
  exports: {
    getRequestOrigin: async () => state.requestOrigin,
  },
});

const { getFeedPage, parseFeedCursor, parseFeedFilter } = await import("./queries.ts");

const profile: ProfileResult = {
  ok: true,
  user: {
    id: "00000000-0000-4000-8000-000000000001",
    aud: "authenticated",
    app_metadata: {},
    user_metadata: {},
    created_at: "2026-01-01T00:00:00Z",
  },
  profile: {
    id: "00000000-0000-4000-8000-000000000001",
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

beforeEach(() => {
  state.identity = profile;
  state.clients = 0;
  state.feedRows = [];
  state.feedError = null;
  state.posts = [];
  state.polls = [];
  state.pollOptions = [];
  state.pollVotes = [];
  state.detailError = null;
  state.clientsLog = [];
  state.selection = "";
  state.orders.length = 0;
  state.eqFilters.length = 0;
  state.inFilters.length = 0;
  state.limit = 0;
  state.cursorFilter = "";
  state.signedCalls.length = 0;
  state.events.length = 0;
  state.finalizeCalls = 0;
  state.finalizeGate = null;
  state.finalizeError = null;
  state.requestOrigin = null;
  state.internalNotes = [];
  state.internalEvents = [];
});

test("validates cursor, filter and author without losing timestamp precision", async () => {
  const cursor = {
    createdAt: "2026-01-01T00:00:00.123456+00:00",
    id: "00000000-0000-4000-8000-000000000001",
  };
  assert.deepEqual(parseFeedCursor(cursor), cursor);
  assert.equal(parseFeedCursor({ ...cursor, id: "invalid" }), false);
  assert.equal(parseFeedCursor({ ...cursor, createdAt: "today" }), false);
  assert.equal(parseFeedCursor("not-json"), false);
  assert.equal(parseFeedCursor(undefined), null);

  assert.equal(parseFeedFilter("all"), "all");
  assert.equal(parseFeedFilter("post"), "post");
  assert.equal(parseFeedFilter("poll"), "poll");
  assert.equal(parseFeedFilter("sondaggi"), "all");
  assert.equal(parseFeedFilter(undefined), "all");
  assert.equal(parseFeedFilter(["post"]), "all");

  state.feedRows = [makeFeedRow(1, "post")];
  state.posts = [makePostRow(1)];
  const result = await getFeedPage(cursor);
  assert.equal(result.ok, true);
  assert.equal(
    state.cursorFilter,
    "created_at.lt.2026-01-01T00:00:00.123456+00:00,and(created_at.eq.2026-01-01T00:00:00.123456+00:00,item_id.lt.00000000-0000-4000-8000-000000000001)",
  );

  for (const invalidAuthor of ["not-a-uuid", "", 42, {}, [authorId]]) {
    const invalid = await getFeedPage(undefined, { authorId: invalidAuthor });
    assert.equal(invalid.ok, false);
    if (!invalid.ok) assert.equal(invalid.code, "validation");
  }
  assert.ok(!state.eqFilters.some(([column]) => column === "author_id"));
});

test("reads the mixed page in two phases keeping the read order", async () => {
  state.feedRows = [
    makeFeedRow(1, "poll"),
    makeFeedRow(2, "post"),
    makeFeedRow(3, "poll"),
  ];
  state.posts = [makePostRow(2, "member/avatar.webp", "author/photo.webp")];
  state.polls = [makePollRow(1, "member/avatar.webp"), makePollRow(3)];
  state.pollOptions = [makeOption(1, 0), makeOption(1, 1), makeOption(3, 0)];
  state.pollVotes = [
    makeVote(1, 0, "00000000-0000-4000-8000-000000000001"),
    makeVote(1, 0, voterId),
    makeVote(1, 1, voterId),
  ];

  const result = await getFeedPage(undefined, { filter: "all" });
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.deepEqual(
    result.data.items.map((item) => item.itemType),
    ["poll", "post", "poll"],
  );
  assert.deepEqual(state.orders, [
    { column: "created_at", ascending: false },
    { column: "item_id", ascending: false },
    { column: "position", ascending: true },
  ]);
  assert.deepEqual(state.eqFilters, []);
  assert.deepEqual(state.inFilters, [
    ["posts.id", [uuid(2)]],
    ["polls.id", [uuid(1), uuid(3)]],
    ["poll_options.poll_id", [uuid(1), uuid(3)]],
    ["poll_votes.poll_id", [uuid(1), uuid(3)]],
  ]);

  const [firstPoll, post, secondPoll] = result.data.items;
  assert.equal(firstPoll.itemType, "poll");
  if (firstPoll.itemType === "poll") {
    assert.deepEqual(
      firstPoll.options.map((option) => option.position),
      [0, 1],
    );
    assert.equal(firstPoll.options[0].voteCount, 2);
    assert.equal(firstPoll.options[1].voteCount, 1);
    assert.equal(firstPoll.voterCount, 2);
    assert.equal(firstPoll.totalVotes, 3);
    assert.deepEqual(firstPoll.myVotes, [firstPoll.options[0].id]);
    assert.equal(firstPoll.isOpen, true);
    assert.equal(firstPoll.author.username, "member");
  }
  assert.equal(post.itemType, "post");
  assert.equal(post.imageUrl, null);
  assert.equal(secondPoll.itemType, "poll");
  if (secondPoll.itemType === "poll") {
    assert.deepEqual(secondPoll.myVotes, []);
    assert.equal(secondPoll.totalVotes, 0);
    assert.equal(secondPoll.voterCount, 0);
  }

  const avatarCall = state.signedCalls.find((call) => call.bucket === "avatars");
  assert.deepEqual(avatarCall, {
    bucket: "avatars",
    paths: ["member/avatar.webp"],
    expiresIn: 3600,
  });
  const imageCall = state.signedCalls.find((call) => call.bucket === "post-images");
  assert.deepEqual(imageCall, {
    bucket: "post-images",
    paths: ["author/photo.webp"],
    expiresIn: 3600,
  });
});

test("returns 20 items and derives the cursor from the read id page", async () => {
  state.feedRows = Array.from({ length: 21 }, (_, index) => makeFeedRow(index + 1, index % 2 === 0 ? "post" : "poll"));
  state.posts = state.feedRows
    .filter((row) => row.item_type === "post")
    .map((row) => makePostRow(Number((row.item_id as string).slice(-12))));
  state.polls = state.feedRows
    .filter((row) => row.item_type === "poll")
    .map((row) => makePollRow(Number((row.item_id as string).slice(-12))));

  const result = await getFeedPage();
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(state.limit, 21);
  assert.equal(result.data.items.length, 20);
  assert.deepEqual(result.data.nextCursor, {
    createdAt: state.feedRows[19].created_at,
    id: state.feedRows[19].item_id,
  });
});

test("omits a detail missing in the second phase without moving the cursor", async () => {
  state.feedRows = Array.from({ length: 21 }, (_, index) => makeFeedRow(index + 1, index % 2 === 0 ? "post" : "poll"));
  state.posts = state.feedRows
    .filter((row) => row.item_type === "post")
    .map((row) => makePostRow(Number((row.item_id as string).slice(-12))));
  state.polls = state.feedRows
    .filter((row) => row.item_type === "poll" && row.item_id !== uuid(20))
    .map((row) => makePollRow(Number((row.item_id as string).slice(-12))));

  const result = await getFeedPage();
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.data.items.length, 19);
  assert.equal(result.data.items.some((item) => item.id === uuid(20)), false);
  assert.deepEqual(result.data.nextCursor, {
    createdAt: stamp(20),
    id: uuid(20),
  });
});

test("applies the item type filter and forces posts for an author page", async () => {
  state.feedRows = [makeFeedRow(1, "poll")];
  state.polls = [makePollRow(1)];
  state.pollOptions = [makeOption(1, 0)];

  const pollResult = await getFeedPage(undefined, { filter: "poll" });
  assert.equal(pollResult.ok, true);
  assert.deepEqual(state.eqFilters, [["item_type", "poll"]]);
  assert.equal(pollResult.ok && pollResult.data.items.length, 1);

  state.eqFilters.length = 0;
  state.feedRows = [makeFeedRow(2, "post")];
  state.posts = [makePostRow(2)];
  state.polls = [];
  state.pollOptions = [];
  state.pollVotes = [];

  const authorResult = await getFeedPage(undefined, { authorId, filter: "poll" });
  assert.equal(authorResult.ok, true);
  assert.deepEqual(state.eqFilters, [
    ["item_type", "post"],
    ["author_id", authorId],
  ]);
  assert.equal(authorResult.ok && authorResult.data.items.length, 1);
  assert.equal(authorResult.ok && authorResult.data.items[0].itemType, "post");
});

test("distinguishes end of feed from query failures", async (t) => {
  const empty = await getFeedPage();
  assert.equal(empty.ok, true);
  if (empty.ok) {
    assert.equal(empty.data.nextCursor, null);
    assert.deepEqual(empty.data.items, []);
  }
  assert.deepEqual(state.inFilters, []);
  assert.equal(state.signedCalls.length, 0);

  t.mock.method(console, "error", () => {});
  state.feedError = { code: "database_unavailable" };
  state.feedRows = [makeFeedRow(1, "post")];
  const failed = await getFeedPage();
  assert.equal(failed.ok, false);
  if (!failed.ok) assert.equal(failed.code, "database");

  state.feedError = null;
  state.posts = [makePostRow(1)];
  state.detailError = { code: "database_unavailable" };
  const detailFailed = await getFeedPage();
  assert.equal(detailFailed.ok, false);
  if (!detailFailed.ok) assert.equal(detailFailed.code, "database");
});

test("denies unauthenticated access before creating a database client", async () => {
  state.identity = {
    ok: false,
    code: "unauthenticated",
    message: "Accedi per continuare.",
  };
  const result = await getFeedPage();
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.code, "unauthenticated");
  assert.equal(state.clients, 0);
  assert.deepEqual(state.clientsLog, []);
  assert.equal(state.finalizeCalls, 0);
});

test("reads ids and posts while finalization is still running and poll details only after it", async () => {
  state.feedRows = [makeFeedRow(1, "poll"), makeFeedRow(2, "post")];
  state.posts = [makePostRow(2)];
  state.polls = [makePollRow(1)];
  state.pollOptions = [makeOption(1, 0)];
  let release!: () => void;
  state.finalizeGate = new Promise<void>((resolve) => {
    release = resolve;
  });

  const pending = getFeedPage(undefined, { filter: "all" });
  await new Promise<void>((resolve) => setImmediate(resolve));
  assert.deepEqual(state.events, ["finalize:start", "then:feed_items", "then:posts"]);

  release();
  const result = await pending;
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.deepEqual(
      result.data.items.map((item) => item.itemType),
      ["poll", "post"],
    );
  }
  assert.deepEqual(state.events, [
    "finalize:start",
    "then:feed_items",
    "then:posts",
    "finalize:end",
    "then:polls",
    "then:poll_options",
    "then:poll_votes",
  ]);
  assert.equal(state.finalizeCalls, 1);
});

test("runs finalization once per page only for filters that include polls", async () => {
  state.feedRows = [makeFeedRow(2, "post"), makeFeedRow(1, "poll")];
  state.posts = [makePostRow(2)];
  state.polls = [makePollRow(1)];
  state.pollOptions = [makeOption(1, 0)];

  assert.equal((await getFeedPage(undefined, { filter: "post" })).ok, true);
  assert.equal((await getFeedPage(undefined, { authorId })).ok, true);
  assert.equal(state.finalizeCalls, 0);

  assert.equal((await getFeedPage(undefined, { filter: "poll" })).ok, true);
  assert.equal(state.finalizeCalls, 1);
  assert.equal(state.finalizeCalls, state.events.filter((event) => event === "finalize:start").length);
});

test("keeps the page usable when finalization fails and leaves no rejected promise behind", async (t) => {
  t.mock.method(console, "error", () => {});
  const unhandled: unknown[] = [];
  const listener = (reason: unknown) => {
    unhandled.push(reason);
  };
  process.on("unhandledRejection", listener);
  try {
    state.feedRows = [makeFeedRow(1, "poll")];
    state.polls = [makePollRow(1)];
    state.pollOptions = [makeOption(1, 0)];
    state.finalizeError = new Error("finalization exploded");
    const recovered = await getFeedPage(undefined, { filter: "poll" });
    assert.equal(recovered.ok, true);
    assert.equal(recovered.ok && recovered.data.items.length, 1);
    assert.deepEqual(state.events, [
      "finalize:start",
      "then:feed_items",
      "then:polls",
      "then:poll_options",
      "then:poll_votes",
    ]);

    state.events.length = 0;
    state.finalizeError = null;
    let release!: () => void;
    state.finalizeGate = new Promise<void>((resolve) => {
      release = resolve;
    });
    state.feedError = { code: "database_unavailable" };
    const failed = await getFeedPage(undefined, { filter: "poll" });
    assert.equal(failed.ok, false);
    if (!failed.ok) assert.equal(failed.code, "database");
    assert.equal(state.finalizeCalls, 2);
    assert.deepEqual(state.events, ["finalize:start", "then:feed_items"]);

    release();
    await new Promise<void>((resolve) => setImmediate(resolve));
    assert.deepEqual(state.events, ["finalize:start", "then:feed_items", "finalize:end"]);
  } finally {
    process.off("unhandledRejection", listener);
  }
  assert.deepEqual(unhandled, []);
});

test("getFeedPage resolves internal note and event links and falls back on missing objects", async () => {
  const noteId = uuid(50);
  const eventId = uuid(51);
  state.requestOrigin = "https://app.test";

  const notePost = makePostRow(10);
  notePost.link_url = `https://app.test/notes/${noteId}`;
  const eventPost = makePostRow(11);
  eventPost.link_url = `https://app.test/calendar/${eventId}`;
  const pagePost = makePostRow(12);
  pagePost.link_url = "https://app.test/polls";
  const missingPost = makePostRow(13);
  missingPost.link_url = `https://app.test/notes/${uuid(52)}`;
  const externalPost = makePostRow(14);
  externalPost.link_url = "https://example.com/articolo";
  state.posts = [notePost, eventPost, pagePost, missingPost, externalPost];
  state.feedRows = [10, 11, 12, 13, 14].map((index) => makeFeedRow(index, "post"));
  state.internalNotes = [
    {
      id: noteId,
      title: "Verbale riunione",
      author: { display_name: "Member" },
      event: { id: eventId, title: "SdC", event_date: "2026-12-17" },
    },
  ];
  state.internalEvents = [
    { id: eventId, title: "SdC di quartiere", event_date: "2026-12-17", event_time: "21:00:00" },
  ];

  const result = await getFeedPage(undefined, { filter: "post" });
  assert.equal(result.ok, true);
  if (!result.ok) return;
  const items = result.data.items as Array<{
    id: string;
    linkTarget: { kind: string; title: string | null; context: string | null } | null;
  }>;
  assert.equal(items.length, 5);
  assert.deepEqual(items[0].linkTarget, {
    kind: "note",
    title: "Verbale riunione",
    context: "Collegato all'evento SdC del 17/12",
  });
  assert.deepEqual(items[1].linkTarget, {
    kind: "event",
    title: "SdC di quartiere",
    context: "giovedì 17 dic · 21:00",
  });
  assert.deepEqual(items[2].linkTarget, { kind: "page", title: "app.test", context: "/polls" });
  assert.deepEqual(items[3].linkTarget, { kind: "page", title: "app.test", context: `/notes/${uuid(52)}` });
  assert.equal(items[4].linkTarget, null);
  assert.ok(state.inFilters.some(([key]) => key === "notes.id"));
  assert.ok(state.inFilters.some(([key]) => key === "calendar_events.id"));
});

test("getFeedPage skips internal resolution without a request origin", async () => {
  const noteId = uuid(50);
  state.requestOrigin = null;
  const post = makePostRow(10);
  post.link_url = `http://localhost:3000/notes/${noteId}`;
  state.posts = [post];
  state.feedRows = [makeFeedRow(10, "post")];

  const result = await getFeedPage(undefined, { filter: "post" });
  assert.equal(result.ok, true);
  if (!result.ok) return;
  const items = result.data.items as Array<{ linkTarget: unknown }>;
  assert.equal(items[0].linkTarget, null);
  assert.ok(!state.inFilters.some(([key]) => key === "notes.id"));
});
