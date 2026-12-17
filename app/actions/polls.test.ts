import assert from "node:assert/strict";
import { beforeEach, mock, test } from "node:test";
import type { ProfileResult } from "../../lib/auth/session.ts";
import type { FeedPoll } from "../../lib/polls/types.ts";

const memberId = "00000000-0000-4000-8000-000000000001";
const pollId = "00000000-0000-4000-8000-00000000000b";
const optionId = "00000000-0000-4000-8000-00000000000c";

const pollFixture: FeedPoll = {
  id: pollId,
  author_id: memberId,
  question: "Domanda?",
  description: null,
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
    username: "member",
    display_name: "Member",
    avatar_path: null,
    theme_color: "slate",
    role: "user",
    avatarUrl: null,
  },
  options: [],
  voterCount: 0,
  totalVotes: 0,
  myVotes: [],
  isOpen: true,
  tiedOptionIds: [],
  linkedEvent: null,
};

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
    id: "00000000-0000-4000-8000-00000000000a",
    aud: "authenticated",
    app_metadata: {},
    user_metadata: {},
    created_at: "2026-01-01T00:00:00Z",
  },
  profile: {
    id: "00000000-0000-4000-8000-00000000000a",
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
  rpcCalls: [] as Array<{ name: string; args: Record<string, unknown> }>,
  rpcError: null as { code: string | null; message: string | null } | null,
  rpcData: pollId as unknown,
  lookupRow: {
    id: pollId,
    author_id: memberId,
    closes_at: null,
    closed_at: null,
    updated_at: "2026-01-01T00:00:00+00:00",
  } as Record<string, unknown> | null,
  lookupError: null as { code: string } | null,
  updateCalls: [] as Array<Record<string, unknown>>,
  updateResult: { data: { id: pollId }, error: null } as { data: unknown; error: { code: string } | null },
  deleteCalls: 0,
  deleteResult: { data: { id: pollId }, error: null } as { data: unknown; error: { code: string } | null },
  pollResult: { ok: true, data: pollFixture } as
    | { ok: true; data: FeedPoll }
    | { ok: false; code: string; message: string },
  revalidated: [] as string[],
  pollNotifications: [] as Array<Record<string, unknown>>,
  finalizeCalls: [] as Array<{ pollId?: string }>,
  adminRpcCalls: [] as Array<{ name: string; args: Record<string, unknown> }>,
  adminRpcError: null as { code: string | null; message: string | null } | null,
};

function failureFromProfile(result: { code: string; message: string }) {
  const code = result.code === "profile_missing"
    ? "profile_missing"
    : result.code === "unauthenticated"
      ? "unauthenticated"
      : result.code === "forbidden"
        ? "forbidden"
        : result.code === "database"
          ? "database"
          : "auth";
  return { ok: false as const, code, message: result.message };
}

mock.module(new URL("../../lib/auth/session.ts", import.meta.url).href, {
  exports: {
    getCurrentProfile: async () => state.identity,
    requireAdmin: async () => {
      if (!state.identity.ok) return state.identity;
      if (state.identity.profile.role !== "admin") {
        return {
          ok: false as const,
          code: "forbidden" as const,
          message: "Accesso riservato agli amministratori.",
        };
      }
      return state.identity;
    },
  },
});

mock.module(new URL("../../lib/calendar/finalize.ts", import.meta.url).href, {
  exports: {
    finalizeDueEventPolls: async (options: { pollId?: string } = {}) => {
      state.finalizeCalls.push(options);
      return { processed: 0, resolved: 0, ties: 0, noVotes: 0, errors: 0 };
    },
  },
});

mock.module(new URL("../../lib/supabase/admin.ts", import.meta.url).href, {
  exports: {
    createAdminClient: () => ({
      rpc: async (name: string, args: Record<string, unknown>) => {
        state.adminRpcCalls.push({ name, args });
        if (state.adminRpcError) return { data: null, error: state.adminRpcError };
        return { data: "00000000-0000-4000-8000-00000000e001", error: null };
      },
    }),
  },
});

mock.module("next/cache.js", {
  exports: { revalidatePath: (path: string) => state.revalidated.push(path) },
});
mock.module(new URL("../../lib/push/send-notifications.ts", import.meta.url).href, {
  exports: {
    notifyGroupOfNewPoll: (params: Record<string, unknown>) => {
      state.pollNotifications.push(params);
    },
  },
});

mock.module(new URL("../../lib/polls/queries.ts", import.meta.url).href, {
  exports: {
    getFeedPoll: async (requested: unknown) => {
      if (requested !== pollId) {
        return { ok: false as const, code: "not_found", message: "Il sondaggio non esiste piu." };
      }
      return state.pollResult;
    },
    pollFailureFrom: failureFromProfile,
  },
});

mock.module(new URL("../../lib/supabase/server.ts", import.meta.url).href, {
  exports: {
    createClient: async () => {
      state.clients++;
      let pending: { data: unknown; error: { code: string } | null } = {
        data: state.lookupRow,
        error: state.lookupError,
      };
      return {
        rpc: async (name: string, args: Record<string, unknown>) => {
          state.rpcCalls.push({ name, args });
          if (state.rpcError) return { data: null, error: state.rpcError };
          return { data: state.rpcData, error: null };
        },
        from: (table: string) => {
          assert.equal(table, "polls");
          const builder = {
        select() {
          if (state.updateCalls.length === 0 && state.deleteCalls === 0) {
            pending = { data: state.lookupRow, error: state.lookupError };
          }
          return builder;
        },
            update(patch: Record<string, unknown>) {
              state.updateCalls.push(patch);
              pending = state.updateResult;
              return builder;
            },
            delete() {
              state.deleteCalls++;
              pending = state.deleteResult;
              return builder;
            },
            eq(column: string, value: unknown) {
              void column;
              void value;
              return builder;
            },
            maybeSingle: async () => pending,
            then(
              onFulfilled: (value: { data: unknown; error: { code: string } | null }) => unknown,
              onRejected?: (reason: unknown) => unknown,
            ) {
              return Promise.resolve(pending).then(onFulfilled, onRejected);
            },
          };
          return builder;
        },
      };
    },
  },
});

const {
  createPoll,
  createEventPoll,
  votePoll,
  updatePoll,
  togglePollClosed,
  resolveEventPollTie,
  deletePoll,
  getFeedPoll,
} = await import("./polls.ts");

const UPDATE_AT = "2026-01-01T00:00:00+00:00";

beforeEach(() => {
  state.identity = memberProfile;
  state.clients = 0;
  state.rpcCalls.length = 0;
  state.rpcError = null;
  state.rpcData = pollId;
  state.pollNotifications.length = 0;
  state.finalizeCalls.length = 0;
  state.adminRpcCalls.length = 0;
  state.adminRpcError = null;
  state.lookupRow = {
    id: pollId,
    author_id: memberId,
    closes_at: null,
    closed_at: null,
    poll_type: "standard",
    resolution_status: "none",
    event_color: null,
    updated_at: UPDATE_AT,
  };
  state.lookupError = null;
  state.updateCalls.length = 0;
  state.updateResult = { data: { id: pollId }, error: null };
  state.deleteCalls = 0;
  state.deleteResult = { data: { id: pollId }, error: null };
  state.pollResult = { ok: true, data: pollFixture };
  state.revalidated.length = 0;
});

function validCreate() {
  return {
    question: "Domanda del sondaggio?",
    description: null,
    options: ["Prima", "Seconda"],
    allowMultiple: false,
    closesAt: null,
  };
}

test("creates a poll with the validated rpc arguments", async () => {
  const result = await createPoll(validCreate());
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.pollId, pollId);
  assert.deepEqual(state.rpcCalls, [{
    name: "create_poll_with_options",
    args: {
      p_question: "Domanda del sondaggio?",
      p_description: null,
      p_allow_multiple: false,
      p_closes_at: null,
      p_options: ["Prima", "Seconda"],
    },
  }]);
  assert.deepEqual(state.revalidated, ["/", "/polls"]);
});

test("denies anonymous callers and rejects invalid inputs before writing", async () => {
  state.identity = {
    ok: false,
    code: "unauthenticated",
    message: "Accedi per continuare.",
  };
  const denied = await createPoll(validCreate());
  assert.equal(denied.ok, false);
  if (!denied.ok) assert.equal(denied.code, "unauthenticated");
  assert.equal(state.clients, 0);
  assert.deepEqual(state.rpcCalls, []);

  state.identity = {
    ok: false,
    code: "profile_missing",
    message: "Profilo non configurato. Contatta un amministratore.",
  };
  const missing = await createPoll(validCreate());
  assert.equal(missing.ok, false);
  if (!missing.ok) assert.equal(missing.code, "profile_missing");

  state.identity = memberProfile;
  const invalid = await createPoll({ ...validCreate(), options: ["Solo"] });
  assert.equal(invalid.ok, false);
  if (!invalid.ok) {
    assert.equal(invalid.code, "validation");
    assert.ok(invalid.fieldErrors?.options !== undefined);
  }
  assert.deepEqual(state.rpcCalls, []);

  const notRecord = await createPoll("nope");
  assert.equal(notRecord.ok, false);
});

test("maps rpc failures to readable outcomes on creation", async (t) => {
  t.mock.method(console, "error", () => {});
  state.rpcError = { code: "P0001", message: "poll_invalid_options" };
  const rejected = await createPoll(validCreate());
  assert.equal(rejected.ok, false);
  if (!rejected.ok) assert.equal(rejected.code, "validation");

  state.rpcError = { code: "42501", message: "permission denied" };
  const forbidden = await createPoll(validCreate());
  assert.equal(forbidden.ok, false);
  if (!forbidden.ok) assert.equal(forbidden.code, "forbidden");

  state.rpcError = { code: "XX000", message: "boom" };
  const failed = await createPoll(validCreate());
  assert.equal(failed.ok, false);
  if (!failed.ok) assert.equal(failed.code, "database");
});

test("votes through set_poll_votes and returns the refreshed poll", async () => {
  const result = await votePoll(pollId, [optionId, optionId]);
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.deepEqual(state.rpcCalls, [{
    name: "set_poll_votes",
    args: { p_poll_id: pollId, p_option_ids: [optionId] },
  }]);
  assert.deepEqual(state.revalidated, ["/polls"]);
  assert.equal(result.poll.id, pollId);

  const invalid = await votePoll("not-a-uuid", []);
  assert.equal(invalid.ok, false);
  if (!invalid.ok) assert.equal(invalid.code, "validation");
  assert.deepEqual(state.rpcCalls, [{
    name: "set_poll_votes",
    args: { p_poll_id: pollId, p_option_ids: [optionId] },
  }]);

  state.identity = {
    ok: false,
    code: "unauthenticated",
    message: "Accedi per continuare.",
  };
  const denied = await votePoll(pollId, []);
  assert.equal(denied.ok, false);
  if (!denied.ok) assert.equal(denied.code, "unauthenticated");
});

test("reports a readable failure when the poll closed", async (t) => {
  t.mock.method(console, "error", () => {});
  state.rpcError = { code: "P0001", message: "poll_closed" };
  const result = await votePoll(pollId, [optionId]);
  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.equal(result.code, "poll_closed");
    assert.equal(result.message, "Il sondaggio e chiuso o scaduto.");
  }

  state.rpcError = { code: "P0001", message: "poll_option_invalid" };
  const foreign = await votePoll(pollId, [optionId]);
  assert.equal(foreign.ok, false);
  if (!foreign.ok) assert.equal(foreign.code, "validation");
});

test("updates question, description and deadline for author or admin", async (t) => {
  t.mock.method(console, "error", () => {});
  const result = await updatePoll(pollId, {
    question: "Domanda aggiornata?",
    description: "Descrizione",
    closesAt: "2027-01-01T00:00:00.000Z",
  });
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.deepEqual(state.updateCalls, [{
    question: "Domanda aggiornata?",
    description: "Descrizione",
    closes_at: "2027-01-01T00:00:00.000Z",
  }]);
  assert.deepEqual(state.revalidated, ["/", "/polls", "/admin/polls"]);
  assert.equal(result.poll.id, pollId);

  state.updateCalls.length = 0;
  const unchanged = await updatePoll(pollId, { question: "Domanda?", description: null });
  assert.equal(unchanged.ok, true);
  assert.deepEqual(state.updateCalls, [{
    question: "Domanda?",
    description: null,
    closes_at: null,
  }]);

  state.identity = adminProfile;
  state.updateCalls.length = 0;
  const adminUpdate = await updatePoll(pollId, { question: "Domanda admin?", description: null });
  assert.equal(adminUpdate.ok, true);

  state.updateCalls.length = 0;
  const invalidInput = await updatePoll(pollId, { question: "no", description: null });
  assert.equal(invalidInput.ok, false);
  if (!invalidInput.ok) assert.ok(invalidInput.fieldErrors?.question !== undefined);
  assert.equal(state.updateCalls.length, 0);

  const badId = await updatePoll("not-a-uuid", { question: "Domanda?", description: null });
  assert.equal(badId.ok, false);
  if (!badId.ok) assert.equal(badId.code, "validation");
});

test("rejects updates from other members and honours optimistic concurrency", async (t) => {
  t.mock.method(console, "error", () => {});
  state.lookupRow = { ...state.lookupRow!, author_id: "00000000-0000-4000-8000-000000000009" };
  const foreign = await updatePoll(pollId, { question: "Domanda intrusa?", description: null });
  assert.equal(foreign.ok, false);
  if (!foreign.ok) {
    assert.equal(foreign.code, "forbidden");
    assert.match(foreign.message, /modificare/);
  }

  state.identity = adminProfile;
  const adminAllowed = await updatePoll(pollId, { question: "Domanda admin?", description: null });
  assert.equal(adminAllowed.ok, true);

  state.identity = memberProfile;
  state.lookupRow = null;
  const missing = await updatePoll(pollId, { question: "Domanda?", description: null });
  assert.equal(missing.ok, false);
  if (!missing.ok) assert.equal(missing.code, "not_found");

  state.lookupRow = {
    id: pollId,
    author_id: memberId,
    closes_at: null,
    closed_at: null,
    updated_at: UPDATE_AT,
  };
  state.updateResult = { data: null, error: null };
  const conflict = await updatePoll(pollId, { question: "Domanda?", description: null });
  assert.equal(conflict.ok, false);
  if (!conflict.ok) assert.equal(conflict.code, "conflict");

  state.updateResult = { data: { id: pollId }, error: { code: "23514" } };
  const constraint = await updatePoll(pollId, { question: "Domanda?", description: null });
  assert.equal(constraint.ok, false);
  if (!constraint.ok) assert.equal(constraint.code, "validation");

  state.updateResult = { data: { id: pollId }, error: { code: "42501" } };
  const forbiddenByDb = await updatePoll(pollId, { question: "Domanda?", description: null });
  assert.equal(forbiddenByDb.ok, false);
  if (!forbiddenByDb.ok) assert.equal(forbiddenByDb.code, "forbidden");
});

test("closes and reopens polls writing only the state change", async () => {
  const closed = await togglePollClosed(pollId, true);
  assert.equal(closed.ok, true);
  assert.equal(state.updateCalls.length, 1);
  assert.ok(typeof state.updateCalls[0].closed_at === "string");
  assert.deepEqual(state.revalidated, ["/", "/polls", "/admin/polls"]);

  state.updateCalls.length = 0;
  state.lookupRow = {
    id: pollId,
    author_id: memberId,
    closes_at: null,
    closed_at: "2026-01-02T00:00:00+00:00",
    updated_at: UPDATE_AT,
  };
  await togglePollClosed(pollId, true);
  assert.equal(state.updateCalls.length, 0);

  const reopened = await togglePollClosed(pollId, false);
  assert.equal(reopened.ok, true);
  assert.deepEqual(state.updateCalls, [{ closed_at: null }]);

  state.lookupRow = {
    id: pollId,
    author_id: memberId,
    closes_at: "2025-01-01T00:00:00+00:00",
    closed_at: null,
    updated_at: UPDATE_AT,
  };
  state.updateCalls.length = 0;
  const expiredReopened = await togglePollClosed(pollId, false);
  assert.equal(expiredReopened.ok, true);
  assert.deepEqual(state.updateCalls, [{ closed_at: null, closes_at: null }]);

  state.lookupRow = {
    id: pollId,
    author_id: memberId,
    closes_at: "2999-01-01T00:00:00+00:00",
    closed_at: null,
    updated_at: UPDATE_AT,
  };
  state.updateCalls.length = 0;
  await togglePollClosed(pollId, false);
  assert.equal(state.updateCalls.length, 0);

  const badState = await togglePollClosed(pollId, "yes");
  assert.equal(badState.ok, false);
  if (!badState.ok) assert.equal(badState.code, "validation");
});

test("rejects the toggle from other members", async (t) => {
  t.mock.method(console, "error", () => {});
  state.lookupRow = { ...state.lookupRow!, author_id: "00000000-0000-4000-8000-000000000009" };
  const foreign = await togglePollClosed(pollId, true);
  assert.equal(foreign.ok, false);
  if (!foreign.ok) assert.equal(foreign.code, "forbidden");
});

test("deletes polls for author or admin and revalidates the pages", async () => {
  const result = await deletePoll(pollId);
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.pollId, pollId);
  assert.equal(state.deleteCalls, 1);
  assert.deepEqual(state.revalidated, ["/", "/polls", "/admin/polls"]);

  state.lookupRow = { ...state.lookupRow!, author_id: "00000000-0000-4000-8000-000000000009" };
  const foreign = await deletePoll(pollId);
  assert.equal(foreign.ok, false);
  if (!foreign.ok) {
    assert.equal(foreign.code, "forbidden");
    assert.match(foreign.message, /eliminare/);
  }

  state.identity = adminProfile;
  const adminDeletion = await deletePoll(pollId);
  assert.equal(adminDeletion.ok, true);

  state.identity = memberProfile;
  state.lookupRow = {
    id: pollId,
    author_id: memberId,
    closes_at: null,
    closed_at: null,
    updated_at: UPDATE_AT,
  };
  state.deleteResult = { data: null, error: null };
  const conflict = await deletePoll(pollId);
  assert.equal(conflict.ok, false);
  if (!conflict.ok) assert.equal(conflict.code, "conflict");

  state.deleteResult = { data: { id: pollId }, error: { code: "XX000" } };
  const failed = await deletePoll(pollId);
  assert.equal(failed.ok, false);
  if (!failed.ok) assert.equal(failed.code, "database");
});

test("exposes the read-only poll action", async () => {
  const result = await getFeedPoll(pollId);
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.data.id, pollId);

  const missing = await getFeedPoll("00000000-0000-4000-8000-0000000000ff");
  assert.equal(missing.ok, false);
  if (!missing.ok) assert.equal(missing.code, "not_found");
});

test("createPoll schedules push notification once on success and never on failure", async (t) => {
  t.mock.method(console, "error", () => {});
  const ok = await createPoll({
    question: "Dove andiamo a cena?",
    options: ["Pizza", "Sushi"],
  });
  assert.equal(ok.ok, true);
  assert.deepEqual(state.pollNotifications, [{
    excludeUserId: memberId,
    authorName: "Member",
    question: "Dove andiamo a cena?",
  }]);

  state.pollNotifications.length = 0;
  assert.equal((await createPoll({ question: "?", options: ["A"] })).ok, false);
  assert.equal(state.pollNotifications.length, 0);

  state.rpcError = { code: "XX000", message: "db error" };
  assert.equal((await createPoll({ question: "Valida?", options: ["A", "B"] })).ok, false);
  assert.equal(state.pollNotifications.length, 0);

  state.rpcError = null;
  state.identity = { ok: false, code: "unauthenticated", message: "Accedi." };
  assert.equal((await createPoll({ question: "Valida?", options: ["A", "B"] })).ok, false);
  assert.equal(state.pollNotifications.length, 0);

  state.identity = { ok: false, code: "profile_missing", message: "Profilo mancante." };
  assert.equal((await createPoll({ question: "Valida?", options: ["A", "B"] })).ok, false);
  assert.equal(state.pollNotifications.length, 0);
});

test("createEventPoll allows members, validates dates, invokes RPC and notifies group", async () => {
  const futureDate = "2099-05-10";
  const futureDate2 = "2099-05-11";
  const closesAt = "2099-05-01T12:00:00.000Z";

  const created = await createEventPoll({
    question: "  Gita sociale  ",
    description: "  In montagna  ",
    eventColor: "emerald",
    allowMultiple: true,
    closesAt,
    options: [
      { eventDate: futureDate, eventTime: "09:30" },
      { eventDate: futureDate2, eventTime: null },
    ],
  });
  assert.equal(created.ok, true);
  assert.deepEqual(state.rpcCalls, [{
    name: "create_event_poll_with_options",
    args: {
      p_question: "Gita sociale",
      p_description: "In montagna",
      p_event_color: "emerald",
      p_allow_multiple: true,
      p_closes_at: closesAt,
      p_dates: [futureDate, futureDate2],
      p_times: ["09:30", null],
    },
  }]);
  assert.deepEqual(state.revalidated, ["/", "/polls", "/calendar"]);
  assert.equal(state.pollNotifications.length, 1);
});

test("event poll manual close triggers finalization and resolved event polls cannot reopen", async () => {
  state.lookupRow = {
    id: pollId,
    author_id: memberId,
    closes_at: "2099-05-01T12:00:00.000Z",
    closed_at: null,
    poll_type: "event",
    resolution_status: "pending",
    event_color: "blue",
    updated_at: UPDATE_AT,
  };

  const closed = await togglePollClosed(pollId, true);
  assert.equal(closed.ok, true);
  assert.deepEqual(state.finalizeCalls, [{ pollId }]);
  assert.deepEqual(state.revalidated, ["/", "/polls", "/admin/polls", "/calendar"]);

  state.lookupRow = {
    ...state.lookupRow,
    closed_at: "2026-01-02T00:00:00.000Z",
    resolution_status: "resolved",
  };
  const reopenResolved = await togglePollClosed(pollId, false);
  assert.equal(reopenResolved.ok, false);
  if (!reopenResolved.ok) assert.equal(reopenResolved.code, "forbidden");
});

test("resolveEventPollTie requires admin role and invokes resolve_event_poll_tie RPC", async () => {
  const denied = await resolveEventPollTie(pollId, optionId);
  assert.equal(denied.ok, false);
  if (!denied.ok) assert.equal(denied.code, "forbidden");
  assert.equal(state.adminRpcCalls.length, 0);

  state.identity = adminProfile;
  const resolved = await resolveEventPollTie(pollId, optionId);
  assert.equal(resolved.ok, true);
  assert.deepEqual(state.adminRpcCalls, [{
    name: "resolve_event_poll_tie",
    args: {
      p_poll_id: pollId,
      p_option_id: optionId,
      p_admin_id: adminProfile.user.id,
    },
  }]);
  assert.deepEqual(state.revalidated, ["/", "/polls", "/admin/polls", "/calendar"]);
});
