import assert from "node:assert/strict";
import { beforeEach, mock, test } from "node:test";
import type { ProfileResult } from "../../lib/auth/session.ts";

const memberId = "00000000-0000-4000-8000-000000000001";
const adminId = "00000000-0000-4000-8000-00000000000a";
const eventId = "00000000-0000-4000-8000-00000000e001";
const pollId = "00000000-0000-4000-8000-00000000p001";

const memberIdentity: ProfileResult = {
  ok: true,
  user: {
    id: memberId,
    aud: "authenticated",
    app_metadata: {},
    user_metadata: {},
    created_at: "2026-12-01T00:00:00Z",
  },
  profile: {
    id: memberId,
    username: "member",
    display_name: "Member",
    role: "user",
    created_at: "2026-12-01T00:00:00Z",
    bio: null,
    avatar_path: null,
    theme_color: "slate",
    updated_at: "2026-12-01T00:00:00Z",
    notify_new_posts: true,
    notify_new_polls: true,
  },
};

const adminIdentity: ProfileResult = {
  ok: true,
  user: {
    id: adminId,
    aud: "authenticated",
    app_metadata: {},
    user_metadata: {},
    created_at: "2026-12-01T00:00:00Z",
  },
  profile: {
    id: adminId,
    username: "admin",
    display_name: "Admin",
    role: "admin",
    created_at: "2026-12-01T00:00:00Z",
    bio: null,
    avatar_path: null,
    theme_color: "rose",
    updated_at: "2026-12-01T00:00:00Z",
    notify_new_posts: true,
    notify_new_polls: true,
  },
};

const state = {
  identity: memberIdentity as ProfileResult,
  finalizeCalls: 0,
  eventsData: [] as Array<Record<string, unknown>>,
  eventsError: null as { code: string } | null,
  votersData: [] as Array<Record<string, unknown>>,
  pollsData: [] as Array<Record<string, unknown>>,
  tiePollsData: [] as Array<Record<string, unknown>>,
  tieOptionsData: [] as Array<Record<string, unknown>>,
  tieVotesData: [] as Array<Record<string, unknown>>,
  signedCalls: [] as string[][],
};

mock.module(new URL("../auth/session.ts", import.meta.url).href, {
  exports: {
    getCurrentProfile: async () => state.identity,
  },
});

mock.module(new URL("./finalize.ts", import.meta.url).href, {
  exports: {
    finalizeDueEventPolls: async () => {
      state.finalizeCalls += 1;
      return { processed: 0, resolved: 0, ties: 0, noVotes: 0, errors: 0 };
    },
  },
});

mock.module(new URL("../supabase/signed-urls.ts", import.meta.url).href, {
  exports: {
    signPaths: async (_client: unknown, _bucket: string, paths: string[]) => {
      state.signedCalls.push(paths);
      return {
        urls: new Map(paths.map((p) => [p, `https://signed/${p}`])),
        failed: new Set<string>(),
      };
    },
  },
});

mock.module(new URL("../supabase/server.ts", import.meta.url).href, {
  exports: {
    createClient: async () => ({
      from: (table: string) => {
        if (table === "calendar_events") {
          return {
            select: () => ({
              gte: () => ({
                lte: () => ({
                  order: () => ({
                    order: () => ({
                      order: () => ({
                        order: async () => ({
                          data: state.eventsData,
                          error: state.eventsError,
                        }),
                      }),
                    }),
                  }),
                }),
              }),
            }),
          };
        }
        if (table === "calendar_event_voters") {
          return {
            select: () => ({
              in: async () => ({ data: state.votersData, error: null }),
            }),
          };
        }
        if (table === "polls") {
          return {
            select: (cols: string) => {
              if (cols === "id, question") {
                return {
                  in: async () => ({ data: state.pollsData, error: null }),
                };
              }
              return {
                eq: () => ({
                  eq: () => ({
                    order: async () => ({ data: state.tiePollsData, error: null }),
                  }),
                }),
              };
            },
          };
        }
        if (table === "poll_options") {
          return {
            select: () => ({
              in: () => ({
                order: async () => ({ data: state.tieOptionsData, error: null }),
              }),
            }),
          };
        }
        if (table === "poll_votes") {
          return {
            select: () => ({
              in: async () => ({ data: state.tieVotesData, error: null }),
            }),
          };
        }
        throw new Error(`Unexpected table: ${table}`);
      },
    }),
  },
});

const { getCalendarMonthData } = await import("./queries.ts");

beforeEach(() => {
  state.identity = memberIdentity;
  state.finalizeCalls = 0;
  state.eventsData = [];
  state.eventsError = null;
  state.votersData = [];
  state.pollsData = [];
  state.tiePollsData = [];
  state.tieOptionsData = [];
  state.tieVotesData = [];
  state.signedCalls = [];
});

test("getCalendarMonthData rejects unauthenticated caller before querying", async () => {
  state.identity = { ok: false, code: "unauthenticated", message: "Accedi." };
  const res = await getCalendarMonthData("2026-12");
  assert.equal(res.ok, false);
  if (!res.ok) assert.equal(res.code, "unauthenticated");
  assert.equal(state.finalizeCalls, 0);
});

test("getCalendarMonthData hydrates events, voters and source poll question, and hides ties from user", async () => {
  state.eventsData = [
    {
      id: eventId,
      title: "Cena sociale",
      description: "Tutti insieme",
      event_date: "2026-12-20",
      event_time: "20:30:00",
      color: "emerald",
      created_by: memberId,
      source_poll_id: pollId,
      source_option_id: "opt-1",
      created_at: "2026-12-01T00:00:00Z",
      updated_at: "2026-12-01T00:00:00Z",
    },
  ];
  state.votersData = [
    {
      event_id: eventId,
      user_id: memberId,
      user: {
        username: "member",
        display_name: "Member",
        avatar_path: "member/a.webp",
        theme_color: "slate",
      },
    },
  ];
  state.pollsData = [{ id: pollId, question: "Quando ceniamo?" }];
  state.tiePollsData = [
    {
      id: "tie-poll",
      question: "Gita?",
      event_color: "amber",
      closed_at: null,
      closes_at: "2026-12-05T10:00:00Z",
    },
  ];

  const memberRes = await getCalendarMonthData("2026-12");
  assert.equal(state.finalizeCalls, 1);
  assert.equal(memberRes.ok, true);
  if (memberRes.ok) {
    assert.equal(memberRes.data.month, "2026-12");
    assert.equal(memberRes.data.events.length, 1);
    assert.equal(memberRes.data.events[0].event_time, "20:30");
    assert.equal(memberRes.data.events[0].sourcePollQuestion, "Quando ceniamo?");
    assert.equal(memberRes.data.events[0].voters[0].avatarUrl, "https://signed/member/a.webp");
    assert.deepEqual(memberRes.data.pendingTiePolls, []);
  }

  state.identity = adminIdentity;
  state.tieOptionsData = [
    { id: "o1", poll_id: "tie-poll", label: "10/12/2026", position: 0, event_date: "2026-12-10", event_time: null },
    { id: "o2", poll_id: "tie-poll", label: "11/12/2026 · 19:00", position: 1, event_date: "2026-12-11", event_time: "19:00:00" },
    { id: "o3", poll_id: "tie-poll", label: "12/12/2026", position: 2, event_date: "2026-12-12", event_time: null },
  ];
  state.tieVotesData = [
    { poll_id: "tie-poll", option_id: "o1" },
    { poll_id: "tie-poll", option_id: "o2" },
  ];

  const adminRes = await getCalendarMonthData("2026-12");
  assert.equal(adminRes.ok, true);
  if (adminRes.ok) {
    assert.equal(adminRes.data.pendingTiePolls.length, 1);
    assert.deepEqual(
      adminRes.data.pendingTiePolls[0].tiedOptions.map((o) => o.id),
      ["o1", "o2"],
    );
    assert.equal(adminRes.data.pendingTiePolls[0].tiedOptions[1].event_time, "19:00");
  }
});
