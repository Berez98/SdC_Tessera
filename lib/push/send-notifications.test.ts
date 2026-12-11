import assert from "node:assert/strict";
import { beforeEach, mock, test } from "node:test";

const state = {
  vapidCalls: [] as Array<{ subject: string; publicKey: string; privateKey: string }>,
  sentCalls: [] as Array<{
    subscription: { endpoint: string; keys: { p256dh: string; auth: string } };
    payload: string;
    options: Record<string, unknown>;
  }>,
  sendImpl: async (_sub: unknown, _payload: string, _options: Record<string, unknown>) => ({}),
  afterPromises: [] as Array<Promise<void>>,
  profileFilters: [] as Array<{ col: string; val: unknown }>,
  profileNeq: [] as Array<{ col: string; val: unknown }>,
  profilesData: [] as Array<{ id: string }>,
  profilesError: null as { code: string } | null,
  subsInIds: null as string[] | null,
  subsEqUserId: null as string | null,
  subsData: [] as Array<{ endpoint: string; p256dh: string; auth: string }>,
  subsError: null as { code: string } | null,
  deletedEndpoints: [] as string[],
  deleteError: null as { code: string } | null,
};

mock.module("web-push", {
  exports: {
    setVapidDetails: (subject: string, publicKey: string, privateKey: string) => {
      state.vapidCalls.push({ subject, publicKey, privateKey });
    },
    sendNotification: async (
      subscription: { endpoint: string; keys: { p256dh: string; auth: string } },
      payload: string,
      options: Record<string, unknown>,
    ) => {
      state.sentCalls.push({ subscription, payload, options });
      return state.sendImpl(subscription, payload, options);
    },
  },
});

mock.module("next/server.js", {
  exports: {
    after: (cb: () => Promise<void> | void) => {
      const p = Promise.resolve(cb());
      state.afterPromises.push(p);
      return p;
    },
  },
});

mock.module(new URL("../supabase/admin.ts", import.meta.url).href, {
  exports: {
    createAdminClient: () => ({
      from: (table: string) => {
        if (table === "profiles") {
          return {
            select: () => ({
              eq: (col: string, val: unknown) => {
                state.profileFilters.push({ col, val });
                const resultPromise = Promise.resolve({
                  data: state.profilesData,
                  error: state.profilesError,
                });
                return {
                  then: resultPromise.then.bind(resultPromise),
                  neq: async (neqCol: string, neqVal: unknown) => {
                    state.profileNeq.push({ col: neqCol, val: neqVal });
                    return { data: state.profilesData, error: state.profilesError };
                  },
                };
              },
            }),
          };
        }

        if (table === "push_subscriptions") {
          return {
            select: () => ({
              in: async (_col: string, ids: string[]) => {
                state.subsInIds = ids;
                return { data: state.subsData, error: state.subsError };
              },
              eq: async (_col: string, userId: string) => {
                state.subsEqUserId = userId;
                return { data: state.subsData, error: state.subsError };
              },
            }),
            delete: () => ({
              in: async (_col: string, endpoints: string[]) => {
                state.deletedEndpoints.push(...endpoints);
                return { error: state.deleteError };
              },
            }),
          };
        }

        throw new Error(`Unexpected table: ${table}`);
      },
    }),
  },
});

const {
  readVapidConfig,
  sendPushToGroup,
  sendPushToAdmins,
  sendPushToUser,
  notifyGroupOfNewPost,
  notifyGroupOfNewPoll,
  notifyGroupOfNewNote,
  notifyAdminsOfEventPollTie,
} = await import("./send-notifications.ts");

function setValidVapidEnv() {
  process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY = "BOkOAZZLM68eBa64sMVsAUV_cLTyAe-apRkhM6XQGBqwZpRA";
  process.env.VAPID_PRIVATE_KEY = "Hp0rHXtEzkzP1f_SOcRuUxVb3DrrPB7d0wfX6vQ3bc0";
  process.env.VAPID_SUBJECT = "mailto:admin@example.com";
}

function clearVapidEnv() {
  delete process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  delete process.env.VAPID_PRIVATE_KEY;
  delete process.env.VAPID_SUBJECT;
}

beforeEach(() => {
  state.vapidCalls = [];
  state.sentCalls = [];
  state.sendImpl = async () => ({});
  state.afterPromises = [];
  state.profileFilters = [];
  state.profileNeq = [];
  state.profilesData = [];
  state.profilesError = null;
  state.subsInIds = null;
  state.subsEqUserId = null;
  state.subsData = [];
  state.subsError = null;
  state.deletedEndpoints = [];
  state.deleteError = null;
});

test("missing or partial VAPID keys warn once and return configured: false without throwing", async (t) => {
  clearVapidEnv();
  const warn = t.mock.method(console, "warn", () => {});

  const first = await sendPushToGroup({
    excludeUserId: "author-1",
    eventType: "post",
    title: "T",
    body: "B",
    url: "/",
  });
  assert.deepEqual(first, { configured: false, sent: 0, failed: 0, removed: 0 });
  assert.equal(warn.mock.callCount(), 1);

  process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY = "BOkOAZZLM68eBa64sMVsAUV";
  assert.equal(readVapidConfig(), null);

  const second = await sendPushToUser("user-1", { title: "T", body: "B", url: "/" });
  assert.deepEqual(second, { configured: false, sent: 0, failed: 0, removed: 0 });
  assert.equal(warn.mock.callCount(), 1);
  assert.equal(state.sentCalls.length, 0);
});

test("sendPushToGroup filters by event preference, excludes author, and skips send when empty", async () => {
  setValidVapidEnv();
  state.profilesData = [];

  const emptyRes = await sendPushToGroup({
    excludeUserId: "author-1",
    eventType: "poll",
    title: "Poll",
    body: "Q",
    url: "/",
    tag: "new-poll",
  });
  assert.deepEqual(emptyRes, { configured: true, sent: 0, failed: 0, removed: 0 });
  assert.deepEqual(state.profileFilters, [{ col: "notify_new_polls", val: true }]);
  assert.deepEqual(state.profileNeq, [{ col: "id", val: "author-1" }]);
  assert.equal(state.sentCalls.length, 0);
});

test("sendPushToGroup sends in parallel, isolates failures, and deletes only 404/410 endpoints", async (t) => {
  setValidVapidEnv();
  t.mock.method(console, "error", () => {});

  state.profilesData = [{ id: "u-1" }, { id: "u-2" }];
  state.subsData = [
    { endpoint: "https://push.example/ok", p256dh: "k1", auth: "a1" },
    { endpoint: "https://push.example/gone", p256dh: "k2", auth: "a2" },
    { endpoint: "https://push.example/notfound", p256dh: "k3", auth: "a3" },
    { endpoint: "https://push.example/temp500", p256dh: "k4", auth: "a4" },
  ];

  state.sendImpl = async (sub: unknown) => {
    const endpoint = (sub as { endpoint: string }).endpoint;
    if (endpoint.endsWith("/gone")) throw Object.assign(new Error("Gone"), { statusCode: 410 });
    if (endpoint.endsWith("/notfound")) throw Object.assign(new Error("Missing"), { statusCode: 404 });
    if (endpoint.endsWith("/temp500")) throw Object.assign(new Error("Server error"), { statusCode: 500 });
    return {};
  };

  const result = await sendPushToGroup({
    excludeUserId: "author-1",
    eventType: "post",
    title: "Marco ha pubblicato un nuovo post",
    body: "Ciao",
    url: "/",
    tag: "new-post",
  });

  assert.deepEqual(result, { configured: true, sent: 1, failed: 3, removed: 2 });
  assert.deepEqual(state.subsInIds, ["u-1", "u-2"]);
  assert.deepEqual(state.deletedEndpoints, [
    "https://push.example/gone",
    "https://push.example/notfound",
  ]);
  assert.equal(state.sentCalls[0].options.TTL, 43200);
  assert.equal(state.sentCalls[0].options.timeout, 10000);
  assert.equal(state.sentCalls[0].options.topic, "new-post");
});

test("notifyGroupOfNewPost and notifyGroupOfNewPoll format payloads and schedule via after()", async () => {
  setValidVapidEnv();
  state.profilesData = [{ id: "u-2" }];
  state.subsData = [{ endpoint: "https://push.example/u2", p256dh: "k", auth: "a" }];

  const longText = "a".repeat(120);
  notifyGroupOfNewPost({
    excludeUserId: "author-1",
    authorName: "Marco",
    content: `  ${longText}  `,
    hasImage: false,
    hasLink: false,
  });
  await Promise.all(state.afterPromises.splice(0));
  const firstPayload = JSON.parse(state.sentCalls[0].payload);
  assert.equal(firstPayload.title, "Marco ha pubblicato un nuovo post");
  assert.equal(firstPayload.body, `${"a".repeat(100)}…`);
  assert.equal(firstPayload.url, "/");
  assert.equal(firstPayload.tag, "new-post");

  state.sentCalls = [];
  notifyGroupOfNewPost({
    excludeUserId: "author-1",
    authorName: "Marco",
    content: null,
    hasImage: true,
    hasLink: false,
  });
  await Promise.all(state.afterPromises.splice(0));
  assert.equal(JSON.parse(state.sentCalls[0].payload).body, "Ha condiviso una foto.");

  state.sentCalls = [];
  notifyGroupOfNewPost({
    excludeUserId: "author-1",
    authorName: "Marco",
    content: null,
    hasImage: false,
    hasLink: true,
  });
  await Promise.all(state.afterPromises.splice(0));
  assert.equal(JSON.parse(state.sentCalls[0].payload).body, "Ha condiviso un articolo.");

  state.sentCalls = [];
  notifyGroupOfNewPost({
    excludeUserId: "author-1",
    authorName: "Marco",
    content: null,
    hasImage: true,
    hasLink: true,
  });
  await Promise.all(state.afterPromises.splice(0));
  assert.equal(JSON.parse(state.sentCalls[0].payload).body, "Ha condiviso una foto e un articolo.");

  state.sentCalls = [];
  notifyGroupOfNewPoll({
    excludeUserId: "author-1",
    authorName: "Elena",
    question: "b".repeat(110),
  });
  await Promise.all(state.afterPromises.splice(0));
  const pollPayload = JSON.parse(state.sentCalls[0].payload);
  assert.equal(pollPayload.title, "Nuovo sondaggio da Elena");
  assert.equal(pollPayload.body, `${"b".repeat(100)}…`);
  assert.equal(pollPayload.url, "/polls");
  assert.equal(pollPayload.tag, "new-poll");
  assert.equal(state.sentCalls[0].options.topic, "new-poll");

  state.sentCalls = [];
  state.profileFilters = [];
  notifyGroupOfNewNote({
    excludeUserId: "author-1",
    authorName: "Luca",
    title: "Verbale della riunione di quartiere",
    noteId: "note-123",
  });
  await Promise.all(state.afterPromises.splice(0));
  assert.deepEqual(state.profileFilters, [{ col: "notify_new_notes", val: true }]);
  const notePayload = JSON.parse(state.sentCalls[0].payload);
  assert.equal(notePayload.title, "Luca ha condiviso nuovi appunti");
  assert.equal(notePayload.body, "Verbale della riunione di quartiere");
  assert.equal(notePayload.url, "/notes/note-123");
  assert.equal(notePayload.tag, "new-note");
});

test("sendPushToAdmins and notifyAdminsOfEventPollTie target only admins and degrade safely", async () => {
  clearVapidEnv();
  const unconfigured = await sendPushToAdmins({
    title: "Pareggio",
    body: "Testo",
    url: "/polls",
  });
  assert.deepEqual(unconfigured, { configured: false, sent: 0, failed: 0, removed: 0 });

  setValidVapidEnv();
  state.profilesData = [{ id: "admin-1" }];
  state.subsData = [{ endpoint: "https://push.example/admin1", p256dh: "k", auth: "a" }];

  notifyAdminsOfEventPollTie({
    pollId: "00000000-0000-4000-8000-0000000000p1",
    question: "Cena di Natale",
  });
  await Promise.all(state.afterPromises.splice(0));

  assert.deepEqual(state.profileFilters, [{ col: "role", val: "admin" }]);
  assert.deepEqual(state.subsInIds, ["admin-1"]);
  const tiePayload = JSON.parse(state.sentCalls[0].payload);
  assert.equal(tiePayload.title, "Pareggio nel sondaggio evento");
  assert.equal(tiePayload.body, "Scegli la data per: Cena di Natale");
  assert.equal(tiePayload.url, "/polls");
  assert.ok(tiePayload.tag.startsWith("tie-"));
  assert.ok(tiePayload.tag.length <= 32);

  state.sentCalls = [];
  const immediateRes = await notifyAdminsOfEventPollTie({
    pollId: "00000000-0000-4000-8000-0000000000p2",
    question: "Riunione",
    immediate: true,
  });
  assert.deepEqual(immediateRes, { configured: true, sent: 1, failed: 0, removed: 0 });
  assert.equal(state.sentCalls.length, 1);
});
