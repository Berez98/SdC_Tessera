import assert from "node:assert/strict";
import { beforeEach, mock, test } from "node:test";
import type { ProfileResult } from "../../lib/auth/session.ts";

const memberId = "00000000-0000-4000-8000-000000000001";
const otherId = "00000000-0000-4000-8000-000000000002";
const adminId = "00000000-0000-4000-8000-00000000000a";
const noteId = "00000000-0000-4000-8000-00000000a001";
const note2Id = "00000000-0000-4000-8000-00000000a002";
const mergedId = "00000000-0000-4000-8000-00000000a999";
const eventId = "00000000-0000-4000-8000-00000000e001";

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
    first_name: null,
    last_name: null,
    qr_content: null,
  },
};

const adminProfile: ProfileResult = {
  ...memberProfile,
  user: { ...memberProfile.user, id: adminId },
  profile: {
    ...memberProfile.profile,
    id: adminId,
    username: "admin",
    display_name: "Admin",
    role: "admin",
  },
};

const state = {
  identity: memberProfile as ProfileResult,
  clientCalls: 0,
  insertPayload: null as Record<string, unknown> | null,
  updatePayload: null as Record<string, unknown> | null,
  existingRow: {
    id: noteId,
    author_id: memberId,
    event_id: eventId,
  } as Record<string, unknown> | null,
  rpcCalls: [] as Array<{ fn: string; args: Record<string, unknown> }>,
  rpcResult: { data: mergedId as string | null, error: null as { code: string; message: string } | null },
  notifyCalls: [] as Array<Record<string, unknown>>,
  revalidated: [] as string[],
};

mock.module(new URL("../../lib/auth/session.ts", import.meta.url).href, {
  exports: {
    getCurrentProfile: async () => state.identity,
    requireAdmin: async () => {
      if (!state.identity.ok) return state.identity;
      if (state.identity.profile.role !== "admin") {
        return { ok: false, code: "forbidden", message: "Solo admin." };
      }
      return state.identity;
    },
  },
});

mock.module("next/cache.js", {
  exports: {
    revalidatePath: (path: string) => {
      state.revalidated.push(path);
    },
  },
});

mock.module(new URL("../../lib/push/send-notifications.ts", import.meta.url).href, {
  exports: {
    notifyGroupOfNewNote: (params: Record<string, unknown>) => {
      state.notifyCalls.push(params);
    },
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
                single: async () => ({ data: { id: noteId }, error: null }),
              }),
            };
          },
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: state.existingRow, error: null }),
            }),
          }),
          update: (payload: Record<string, unknown>) => {
            state.updatePayload = payload;
            return {
              eq: () => ({
                select: () => ({
                  maybeSingle: async () => ({ data: { id: noteId }, error: null }),
                }),
              }),
            };
          },
          delete: () => ({
            eq: () => ({
              select: () => ({
                maybeSingle: async () => ({ data: { id: noteId }, error: null }),
              }),
            }),
          }),
        }),
        rpc: async (fn: string, args: Record<string, unknown>) => {
          state.rpcCalls.push({ fn, args });
          return state.rpcResult;
        },
      };
    },
  },
});

const { createNote, updateNote, deleteNote, mergeNotesAsAdmin } = await import(
  "./notes.ts"
);

beforeEach(() => {
  state.identity = memberProfile;
  state.clientCalls = 0;
  state.insertPayload = null;
  state.updatePayload = null;
  state.existingRow = { id: noteId, author_id: memberId, event_id: eventId };
  state.rpcCalls = [];
  state.rpcResult = { data: mergedId, error: null };
  state.notifyCalls = [];
  state.revalidated = [];
});

test("createNote validates input, inserts with normalized tags, and triggers push only when requested", async () => {
  const withoutPush = await createNote({
    title: "Verbale 1",
    content: "## Testo",
    eventId,
    tags: ["Verbale", "verbale", "Quartiere"],
    sendNotification: false,
  });
  assert.deepEqual(withoutPush, { ok: true, noteId });
  assert.deepEqual(state.insertPayload?.tags, ["verbale", "quartiere"]);
  assert.equal(state.notifyCalls.length, 0);

  const withPush = await createNote({
    title: "Verbale 2",
    content: "## Testo 2",
    tags: [],
    sendNotification: true,
  });
  assert.deepEqual(withPush, { ok: true, noteId });
  assert.equal(state.notifyCalls.length, 1);
  assert.equal(state.notifyCalls[0].noteId, noteId);
});

test("updateNote and deleteNote allow author or admin and forbid other users", async () => {
  state.existingRow = { id: noteId, author_id: otherId, event_id: eventId };

  const forbiddenUpdate = await updateNote(noteId, {
    title: "Modifica non permessa",
    content: "Contenuto",
  });
  assert.equal(forbiddenUpdate.ok, false);
  if (!forbiddenUpdate.ok) assert.equal(forbiddenUpdate.code, "forbidden");

  const forbiddenDelete = await deleteNote(noteId);
  assert.equal(forbiddenDelete.ok, false);
  if (!forbiddenDelete.ok) assert.equal(forbiddenDelete.code, "forbidden");

  state.identity = adminProfile;
  const adminUpdate = await updateNote(noteId, {
    title: "Modifica admin",
    content: "Contenuto admin",
    eventId,
    tags: ["admin"],
  });
  assert.deepEqual(adminUpdate, { ok: true, noteId });

  const adminDelete = await deleteNote(noteId);
  assert.deepEqual(adminDelete, { ok: true, noteId });
});

test("mergeNotesAsAdmin requires admin role, validates >= 2 notes, and invokes merge_notes_as_admin RPC", async () => {
  const deniedMember = await mergeNotesAsAdmin({
    sourceNoteIds: [noteId, note2Id],
    title: "Unito",
    content: "Testo",
    deleteSources: false,
  });
  assert.equal(deniedMember.ok, false);
  if (!deniedMember.ok) assert.equal(deniedMember.code, "forbidden");
  assert.equal(state.clientCalls, 0);

  state.identity = adminProfile;
  const invalid = await mergeNotesAsAdmin({
    sourceNoteIds: [noteId],
    title: "Unito",
    content: "Testo",
    deleteSources: false,
  });
  assert.equal(invalid.ok, false);
  if (!invalid.ok) assert.equal(invalid.code, "validation");

  const merged = await mergeNotesAsAdmin({
    sourceNoteIds: [noteId, note2Id],
    title: "Verbale unificato",
    content: "## Unito",
    eventId,
    tags: ["Verbale", "Riunione"],
    deleteSources: true,
  });
  assert.deepEqual(merged, { ok: true, noteId: mergedId });
  assert.equal(state.rpcCalls.length, 1);
  assert.equal(state.rpcCalls[0].fn, "merge_notes_as_admin");
  assert.deepEqual(state.rpcCalls[0].args, {
    p_source_note_ids: [noteId, note2Id],
    p_title: "Verbale unificato",
    p_content: "## Unito",
    p_event_id: eventId,
    p_tags: ["verbale", "riunione"],
    p_delete_sources: true,
  });
});
