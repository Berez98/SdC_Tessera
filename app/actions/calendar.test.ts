import assert from "node:assert/strict";
import { beforeEach, mock, test } from "node:test";
import type { ProfileResult } from "../../lib/auth/session.ts";
import type { CalendarEventItem } from "../../lib/calendar/types.ts";

const adminId = "00000000-0000-4000-8000-00000000000a";
const eventId = "00000000-0000-4000-8000-00000000e001";

const adminProfile: ProfileResult = {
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
    first_name: null, last_name: null, qr_content: null,
  },
};

const eventFixture: CalendarEventItem = {
  id: eventId,
  title: "Assemblea",
  description: null,
  event_date: "2026-12-20",
  event_time: "20:00",
  color: "rose",
  created_by: adminId,
  source_poll_id: null,
  source_option_id: null,
  created_at: "2026-12-01T00:00:00Z",
  updated_at: "2026-12-01T00:00:00Z",
  voters: [],
  sourcePollQuestion: null,
};

const state = {
  adminResult: adminProfile as ProfileResult,
  clientCalls: 0,
  insertPayload: null as Record<string, unknown> | null,
  insertError: null as { code: string; message: string } | null,
  lookupRow: { id: eventId, updated_at: "2026-12-01T00:00:00Z" } as Record<string, unknown> | null,
  updateResult: { data: { id: eventId } as unknown, error: null as { code: string; message: string } | null },
  deleteResult: { data: { id: eventId } as unknown, error: null as { code: string; message: string } | null },
  loadedEvent: { ok: true, data: eventFixture } as
    | { ok: true; data: CalendarEventItem }
    | { ok: false; code: string; message: string },
  revalidated: [] as string[],
};

mock.module(new URL("../../lib/auth/session.ts", import.meta.url).href, {
  exports: {
    requireAdmin: async () => state.adminResult,
    getCurrentProfile: async () => state.adminResult,
  },
});

mock.module("next/cache.js", {
  exports: {
    revalidatePath: (path: string) => {
      state.revalidated.push(path);
    },
  },
});

mock.module(new URL("../../lib/calendar/queries.ts", import.meta.url).href, {
  exports: {
    calendarFailureFrom: (res: { code: string; message: string }) => ({
      ok: false,
      code: res.code,
      message: res.message,
    }),
    getCalendarEventById: async () => state.loadedEvent,
  },
});

mock.module(new URL("../../lib/supabase/server.ts", import.meta.url).href, {
  exports: {
    createClient: async () => {
      state.clientCalls += 1;
      return {
        from: () => ({
          insert: (payload: Record<string, unknown>) => {
            state.insertPayload = payload;
            return {
              select: () => ({
                single: async () => ({
                  data: state.insertError ? null : { id: eventId },
                  error: state.insertError,
                }),
              }),
            };
          },
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: state.lookupRow, error: null }),
            }),
          }),
          update: () => ({
            eq: () => ({
              eq: () => ({
                select: () => ({
                  maybeSingle: async () => state.updateResult,
                }),
              }),
            }),
          }),
          delete: () => ({
            eq: () => ({
              select: () => ({
                maybeSingle: async () => state.deleteResult,
              }),
            }),
          }),
        }),
      };
    },
  },
});

const { createCalendarEvent, updateCalendarEvent, deleteCalendarEvent } = await import("./calendar.ts");

beforeEach(() => {
  state.adminResult = adminProfile;
  state.clientCalls = 0;
  state.insertPayload = null;
  state.insertError = null;
  state.lookupRow = { id: eventId, updated_at: "2026-12-01T00:00:00Z" };
  state.updateResult = { data: { id: eventId }, error: null };
  state.deleteResult = { data: { id: eventId }, error: null };
  state.loadedEvent = { ok: true, data: eventFixture };
  state.revalidated = [];
});

test("calendar mutations reject non-admin and unauthenticated callers before touching DB", async () => {
  for (const failure of [
    { ok: false, code: "unauthenticated", message: "Accedi." },
    { ok: false, code: "forbidden", message: "Solo admin." },
  ] as const) {
    state.adminResult = failure;
    assert.equal((await createCalendarEvent({ title: "Test", eventDate: "2026-12-20", color: "blue" })).ok, false);
    assert.equal((await updateCalendarEvent(eventId, { title: "Test", eventDate: "2026-12-20", color: "blue" })).ok, false);
    assert.equal((await deleteCalendarEvent(eventId)).ok, false);
  }
  assert.equal(state.clientCalls, 0);
});

test("createCalendarEvent, updateCalendarEvent, and deleteCalendarEvent validate, persist, and revalidate", async () => {
  const invalid = await createCalendarEvent({
    title: "A",
    eventDate: "bad",
    color: "blue",
  });
  assert.equal(invalid.ok, false);
  if (!invalid.ok) assert.equal(invalid.code, "validation");
  assert.equal(state.clientCalls, 0);

  const created = await createCalendarEvent({
    title: "Assemblea",
    description: "Sala grande",
    eventDate: "2026-12-20",
    eventTime: "20:00",
    color: "rose",
  });
  assert.equal(created.ok, true);
  assert.equal(state.insertPayload?.created_by, adminId);
  assert.equal(state.insertPayload?.color, "rose");
  assert.deepEqual(state.revalidated, ["/calendar"]);

  const updated = await updateCalendarEvent(eventId, {
    title: "Assemblea bis",
    description: null,
    eventDate: "2026-12-21",
    eventTime: null,
    color: "violet",
  });
  assert.equal(updated.ok, true);

  state.updateResult = { data: null, error: null };
  const conflict = await updateCalendarEvent(eventId, {
    title: "Assemblea bis",
    description: null,
    eventDate: "2026-12-21",
    eventTime: null,
    color: "violet",
  });
  assert.equal(conflict.ok, false);
  if (!conflict.ok) assert.equal(conflict.code, "conflict");

  const deleted = await deleteCalendarEvent(eventId);
  assert.deepEqual(deleted, { ok: true, eventId });
});
