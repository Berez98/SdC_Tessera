import assert from "node:assert/strict";
import { beforeEach, mock, test } from "node:test";
import type { ProfileResult } from "../../lib/auth/session.ts";
import type { CalendarEventItem } from "../../lib/calendar/types.ts";

const adminId = "00000000-0000-4000-8000-00000000000a";
const memberId = "00000000-0000-4000-8000-000000000001";
const otherId = "00000000-0000-4000-8000-000000000002";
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
    notify_new_notes: true,
    first_name: null,
    last_name: null,
    qr_content: null,
  },
};

const memberProfile: ProfileResult = {
  ok: true,
  user: {
    id: memberId,
    aud: "authenticated",
    app_metadata: {},
    user_metadata: {},
    created_at: "2026-12-01T00:00:00Z",
  },
  profile: {
    ...adminProfile.profile,
    id: memberId,
    username: "member",
    display_name: "Member",
    role: "user",
  },
};

const eventFixture: CalendarEventItem = {
  id: eventId,
  title: "Assemblea",
  description: null,
  location: "Sala civica",
  event_date: "2026-12-20",
  event_time: "20:00",
  color: "rose",
  created_by: memberId,
  source_poll_id: null,
  source_option_id: null,
  created_at: "2026-12-01T00:00:00Z",
  updated_at: "2026-12-01T00:00:00Z",
  voters: [],
  sourcePollQuestion: null,
  notesCount: 0,
};

const state = {
  currentResult: adminProfile as ProfileResult,
  clientCalls: 0,
  insertPayload: null as Record<string, unknown> | null,
  updatePayload: null as Record<string, unknown> | null,
  insertError: null as { code: string; message: string } | null,
  lookupRow: {
    id: eventId,
    created_by: memberId,
    updated_at: "2026-12-01T00:00:00Z",
  } as Record<string, unknown> | null,
  updateResult: {
    data: { id: eventId } as unknown,
    error: null as { code: string; message: string } | null,
  },
  deleteResult: {
    data: { id: eventId } as unknown,
    error: null as { code: string; message: string } | null,
  },
  loadedEvent: { ok: true, data: eventFixture } as
    | { ok: true; data: CalendarEventItem }
    | { ok: false; code: string; message: string },
  revalidated: [] as string[],
};

mock.module(new URL("../../lib/auth/session.ts", import.meta.url).href, {
  exports: {
    requireAdmin: async () => state.currentResult,
    getCurrentProfile: async () => state.currentResult,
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
          update: (payload: Record<string, unknown>) => {
            state.updatePayload = payload;
            return {
              eq: () => ({
                eq: () => ({
                  select: () => ({
                    maybeSingle: async () => state.updateResult,
                  }),
                }),
              }),
            };
          },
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

const { createCalendarEvent, updateCalendarEvent, deleteCalendarEvent } =
  await import("./calendar.ts");

beforeEach(() => {
  state.currentResult = adminProfile;
  state.clientCalls = 0;
  state.insertPayload = null;
  state.updatePayload = null;
  state.insertError = null;
  state.lookupRow = {
    id: eventId,
    created_by: memberId,
    updated_at: "2026-12-01T00:00:00Z",
  };
  state.updateResult = { data: { id: eventId }, error: null };
  state.deleteResult = { data: { id: eventId }, error: null };
  state.loadedEvent = { ok: true, data: eventFixture };
  state.revalidated = [];
});

test("calendar mutations reject unauthenticated callers before touching DB", async () => {
  state.currentResult = { ok: false, code: "unauthenticated", message: "Accedi." };
  assert.equal(
    (await createCalendarEvent({ title: "Test", eventDate: "2026-12-20", color: "blue" })).ok,
    false,
  );
  assert.equal(
    (await updateCalendarEvent(eventId, { title: "Test", eventDate: "2026-12-20", color: "blue" }))
      .ok,
    false,
  );
  assert.equal((await deleteCalendarEvent(eventId)).ok, false);
  assert.equal(state.clientCalls, 0);
});

test("members can create and edit/delete their own events, but cannot modify events created by others", async () => {
  state.currentResult = memberProfile;
  const created = await createCalendarEvent({
    title: "Riunione membri",
    location: "Sala civica",
    eventDate: "2026-12-20",
    color: "emerald",
  });
  assert.equal(created.ok, true);
  assert.equal(state.insertPayload?.created_by, memberId);
  assert.equal(state.insertPayload?.location, "Sala civica");

  const updatedOwn = await updateCalendarEvent(eventId, {
    title: "Riunione aggiornata",
    location: "Biblioteca",
    eventDate: "2026-12-21",
    color: "blue",
  });
  assert.equal(updatedOwn.ok, true);
  assert.equal(state.updatePayload?.location, "Biblioteca");

  state.lookupRow = {
    id: eventId,
    created_by: otherId,
    updated_at: "2026-12-01T00:00:00Z",
  };
  const forbiddenUpdate = await updateCalendarEvent(eventId, {
    title: "Altrui",
    eventDate: "2026-12-21",
    color: "blue",
  });
  assert.equal(forbiddenUpdate.ok, false);
  if (!forbiddenUpdate.ok) assert.equal(forbiddenUpdate.code, "forbidden");

  const forbiddenDelete = await deleteCalendarEvent(eventId);
  assert.equal(forbiddenDelete.ok, false);
  if (!forbiddenDelete.ok) assert.equal(forbiddenDelete.code, "forbidden");
});

test("admins can manage any event and optimistic locking conflict is reported", async () => {
  state.lookupRow = {
    id: eventId,
    created_by: otherId,
    updated_at: "2026-12-01T00:00:00Z",
  };

  const invalid = await createCalendarEvent({
    title: "A",
    eventDate: "bad",
    color: "blue",
  });
  assert.equal(invalid.ok, false);
  if (!invalid.ok) assert.equal(invalid.code, "validation");
  assert.equal(state.clientCalls, 0);

  const updatedByAdmin = await updateCalendarEvent(eventId, {
    title: "Assemblea bis",
    description: null,
    location: "Sede centrale",
    eventDate: "2026-12-21",
    eventTime: null,
    color: "violet",
  });
  assert.equal(updatedByAdmin.ok, true);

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
