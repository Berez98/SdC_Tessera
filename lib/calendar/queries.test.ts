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
    notify_new_notes: true,
    first_name: null, last_name: null, qr_content: null,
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
    notify_new_notes: true,
    first_name: null, last_name: null, qr_content: null,
  },
};

const state = {
  identity: memberIdentity as ProfileResult,
  finalizeCalls: 0,
  eventsData: [] as Array<Record<string, unknown>>,
  eventsError: null as { code: string } | null,
  votersData: [] as Array<Record<string, unknown>>,
  pollsData: [] as Array<Record<string, unknown>>,
  notesCountData: [] as Array<{ event_id: string | null }>,
  eventNotesData: [] as Array<Record<string, unknown>>,
  singleEventData: null as Record<string, unknown> | null,
  tiePollsData: [] as Array<Record<string, unknown>>,
  tieOptionsData: [] as Array<Record<string, unknown>>,
  tieVotesData: [] as Array<Record<string, unknown>>,
  signedCalls: [] as string[][],
  reads: [] as string[],
  events: [] as string[],
  finalizeGate: null as Promise<void> | null,
  finalizeSummary: { processed: 0, resolved: 0, ties: 0, noVotes: 0, errors: 0 },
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
      state.events.push("finalize:start");
      if (state.finalizeGate) await state.finalizeGate;
      state.events.push("finalize:end");
      return state.finalizeSummary;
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
              eq: () => ({
                maybeSingle: async () => {
                  state.reads.push("calendar_event_by_id");
                  return { data: state.singleEventData, error: null };
                },
              }),
              gte: () => ({
                lte: () => ({
                  order: () => ({
                    order: () => ({
                      order: () => ({
                        order: async () => {
                          state.reads.push(table);
                          return {
                            data: state.eventsData,
                            error: state.eventsError,
                          };
                        },
                      }),
                    }),
                  }),
                }),
              }),
              order: () => ({
                order: () => ({
                  order: () => ({
                    limit: async () => {
                      state.reads.push("calendar_events_list");
                      return { data: state.eventsData, error: state.eventsError };
                    },
                  }),
                }),
              }),
            }),
          };
        }
        if (table === "notes") {
          return {
            select: (cols: string) => {
              if (cols === "event_id") {
                return {
                  in: async () => {
                    state.reads.push("notes_counts");
                    return { data: state.notesCountData, error: null };
                  },
                };
              }
              return {
                eq: () => ({
                  order: () => ({
                    order: () => ({
                      returns: async () => {
                        state.reads.push("event_notes");
                        return { data: state.eventNotesData, error: null };
                      },
                    }),
                  }),
                }),
              };
            },
          };
        }
        if (table === "calendar_event_voters") {
          return {
            select: () => ({
              in: async () => {
                state.reads.push(table);
                return { data: state.votersData, error: null };
              },
            }),
          };
        }
        if (table === "polls") {
          return {
            select: (cols: string) => {
              if (cols === "id, question") {
                return {
                  in: async () => {
                    state.reads.push(table);
                    return { data: state.pollsData, error: null };
                  },
                };
              }
              return {
                eq: () => ({
                  eq: () => ({
                    order: async () => {
                      state.reads.push("tie_polls");
                      return { data: state.tiePollsData, error: null };
                    },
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
                order: async () => {
                  state.reads.push(table);
                  return { data: state.tieOptionsData, error: null };
                },
              }),
            }),
          };
        }
        if (table === "poll_votes") {
          return {
            select: () => ({
              in: async () => {
                state.reads.push(table);
                return { data: state.tieVotesData, error: null };
              },
            }),
          };
        }
        throw new Error(`Unexpected table: ${table}`);
      },
    }),
  },
});

const { getCalendarMonthData, getEvents, getEventWithNotes } = await import("./queries.ts");

beforeEach(() => {
  state.identity = memberIdentity;
  state.finalizeCalls = 0;
  state.eventsData = [];
  state.eventsError = null;
  state.votersData = [];
  state.pollsData = [];
  state.notesCountData = [];
  state.eventNotesData = [];
  state.singleEventData = null;
  state.tiePollsData = [];
  state.tieOptionsData = [];
  state.tieVotesData = [];
  state.signedCalls = [];
  state.reads = [];
  state.events = [];
  state.finalizeGate = null;
  state.finalizeSummary = { processed: 0, resolved: 0, ties: 0, noVotes: 0, errors: 0 };
});

test("getCalendarMonthData rejects unauthenticated caller before querying", async () => {
  state.identity = { ok: false, code: "unauthenticated", message: "Accedi." };
  const res = await getCalendarMonthData("2026-12");
  assert.equal(res.ok, false);
  if (!res.ok) assert.equal(res.code, "unauthenticated");
  assert.equal(state.finalizeCalls, 0);
  assert.deepEqual(state.reads, []);
});

test("getCalendarMonthData reads the month while finalization runs and once more only if it changed something", async () => {
  state.eventsData = [
    {
      id: eventId,
      title: "Cena sociale",
      description: null,
      location: null,
      event_date: "2026-12-20",
      event_time: null,
      color: "emerald",
      created_by: memberId,
      source_poll_id: null,
      source_option_id: null,
      created_at: "2026-12-01T00:00:00Z",
      updated_at: "2026-12-01T00:00:00Z",
    },
  ];
  let release!: () => void;
  state.finalizeGate = new Promise<void>((resolve) => {
    release = resolve;
  });

  const pending = getCalendarMonthData("2026-12");
  await new Promise<void>((resolve) => setImmediate(resolve));
  assert.deepEqual(state.events, ["finalize:start"]);
  assert.deepEqual(state.reads, ["calendar_events", "calendar_event_voters", "notes_counts"]);

  release();
  const untouched = await pending;
  assert.equal(untouched.ok, true);
  assert.deepEqual(state.reads, ["calendar_events", "calendar_event_voters", "notes_counts"]);
  assert.deepEqual(state.events, ["finalize:start", "finalize:end"]);
  assert.equal(state.finalizeCalls, 1);

  state.finalizeSummary = { processed: 1, resolved: 1, ties: 0, noVotes: 0, errors: 0 };
  const finalized = await getCalendarMonthData("2026-12");
  assert.equal(finalized.ok, true);
  if (finalized.ok) {
    assert.equal(finalized.data.month, "2026-12");
    assert.equal(finalized.data.events.length, 1);
  }
  assert.deepEqual(state.reads, [
    "calendar_events", "calendar_event_voters", "notes_counts",
    "calendar_events", "calendar_event_voters", "notes_counts",
    "calendar_events", "calendar_event_voters", "notes_counts",
  ]);
  assert.equal(state.finalizeCalls, 2);

  state.finalizeSummary = { processed: 0, resolved: 0, ties: 0, noVotes: 0, errors: 2 };
  const failedFinalization = await getCalendarMonthData("2026-11");
  assert.equal(failedFinalization.ok, true);
  assert.equal(state.reads.length, 12);
});

test("getCalendarMonthData re-reads admin tie polls only when finalization produced something", async () => {
  state.identity = adminIdentity;
  state.tiePollsData = [
    {
      id: "tie-poll",
      question: "Gita?",
      event_color: "amber",
      closed_at: null,
      closes_at: "2026-12-05T10:00:00Z",
    },
  ];
  state.tieOptionsData = [
    { id: "o1", poll_id: "tie-poll", label: "10/12/2026", position: 0, event_date: "2026-12-10", event_time: null },
    { id: "o2", poll_id: "tie-poll", label: "11/12/2026", position: 1, event_date: "2026-12-11", event_time: null },
  ];
  state.tieVotesData = [
    { poll_id: "tie-poll", option_id: "o1" },
    { poll_id: "tie-poll", option_id: "o2" },
  ];

  const once = await getCalendarMonthData("2026-12");
  assert.equal(once.ok, true);
  assert.deepEqual(state.reads, ["calendar_events", "tie_polls", "poll_options", "poll_votes"]);

  state.reads = [];
  state.finalizeSummary = { processed: 2, resolved: 0, ties: 1, noVotes: 1, errors: 0 };
  const twice = await getCalendarMonthData("2026-12");
  assert.equal(twice.ok, true);
  if (twice.ok) assert.equal(twice.data.pendingTiePolls.length, 1);
  assert.deepEqual(state.reads, [
    "calendar_events", "tie_polls", "poll_options", "poll_votes",
    "calendar_events", "tie_polls", "poll_options", "poll_votes",
  ]);
});

test("getCalendarMonthData hydrates events, voters and source poll question, and hides ties from user", async () => {
  state.eventsData = [
    {
      id: eventId,
      title: "Cena sociale",
      description: "Tutti insieme",
      location: "Sala civica",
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
  state.notesCountData = [{ event_id: eventId }, { event_id: eventId }];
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

test("getEvents and getEventWithNotes return notesCount, linked notes, and viewerNoteId", async () => {
  const row = {
    id: eventId,
    title: "Assemblea",
    description: "Ordine del giorno",
    location: "Sala civica",
    event_date: "2026-12-20",
    event_time: "20:00:00",
    color: "blue",
    created_by: memberId,
    source_poll_id: null,
    source_option_id: null,
    created_at: "2026-12-01T00:00:00Z",
    updated_at: "2026-12-01T00:00:00Z",
  };
  state.eventsData = [row];
  state.singleEventData = row;
  state.notesCountData = [{ event_id: eventId }];
  state.eventNotesData = [
    {
      id: "00000000-0000-4000-8000-00000000n001",
      author_id: memberId,
      event_id: eventId,
      title: "Miei appunti",
      content: "Testo **appunto**",
      tags: ["verbale"],
      merged_from_authors: [],
      created_at: "2026-12-02T10:00:00Z",
      updated_at: "2026-12-02T10:00:00Z",
      author: {
        username: "member",
        display_name: "Member",
        avatar_path: null,
        theme_color: "slate",
      },
    },
  ];

  const list = await getEvents();
  assert.equal(list.ok, true);
  if (list.ok) {
    assert.equal(list.data[0].notesCount, 1);
    assert.equal(list.data[0].location, "Sala civica");
  }

  const detail = await getEventWithNotes(eventId);
  assert.equal(detail.ok, true);
  if (detail.ok) {
    assert.equal(detail.data.notes.length, 1);
    assert.equal(detail.data.viewerNoteId, "00000000-0000-4000-8000-00000000n001");
  }
});
