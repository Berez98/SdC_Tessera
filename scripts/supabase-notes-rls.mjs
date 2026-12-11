import assert from "node:assert/strict";
import { createServerClient } from "@supabase/ssr";
import {
  url, publicKey, secretKey, request, expectSuccess, createTestUser, cleanupTestUsers,
} from "./supabase-test-helpers.mjs";

const createdIds = [];
const createdNoteIds = [];
const createdEventIds = [];
let primaryError;

function expectDenied(response, operation) {
  assert.ok(
    response.status === 401 || response.status === 403,
    `${operation}: expected denied, received HTTP ${response.status}`,
  );
}

async function rpc(name, body, token) {
  return request(publicKey, `/rest/v1/rpc/${name}`, "POST", body, token);
}

async function signIn(user) {
  const cookies = new Map();
  const client = createServerClient(url, publicKey, {
    cookies: {
      getAll: () => [...cookies].map(([name, value]) => ({ name, value })),
      setAll: (values) => {
        for (const { name, value } of values) cookies.set(name, value);
      },
    },
  });
  const { data, error } = await client.auth.signInWithPassword({
    email: user.email,
    password: user.password,
  });
  if (error || !data.session) {
    throw new Error(`Temporary test login failed: ${error?.code ?? "missing_session"}`);
  }
  return {
    id: user.id,
    username: user.username,
    displayName: user.displayName,
    token: data.session.access_token,
  };
}

try {
  const adminUser = await createTestUser("admin", createdIds, "Notes Admin");
  const memberUser = await createTestUser("user", createdIds, "Notes Member");
  const otherUser = await createTestUser("user", createdIds, "Notes Other");
  const admin = await signIn(adminUser);
  const member = await signIn(memberUser);
  const other = await signIn(otherUser);

  // Anonymous denied
  expectDenied(
    await request(publicKey, "/rest/v1/notes?select=id&limit=1", "GET"),
    "Anonymous select on notes",
  );
  expectDenied(
    await request(
      publicKey,
      "/rest/v1/notes",
      "POST",
      { author_id: member.id, title: "Anon", content: "Denied" },
    ),
    "Anonymous insert on notes",
  );

  // Event created by member
  const eventRows = expectSuccess(
    await request(
      publicKey,
      "/rest/v1/calendar_events?select=id",
      "POST",
      {
        title: "Incontro per note RLS",
        location: "Sede",
        event_date: new Date(Date.now() + 7 * 86400_000).toISOString().slice(0, 10),
        color: "blue",
        created_by: member.id,
      },
      member.token,
    ),
    "Member creates calendar event for notes",
  );
  const eventId = eventRows[0].id;
  createdEventIds.push(eventId);

  // Member cannot spoof author_id or merged_from_authors
  expectDenied(
    await request(
      publicKey,
      "/rest/v1/notes",
      "POST",
      { author_id: other.id, title: "Falsa nota", content: "Contenuto" },
      member.token,
    ),
    "Member spoofing author_id",
  );
  expectDenied(
    await request(
      publicKey,
      "/rest/v1/notes",
      "POST",
      { author_id: member.id, title: "Spoof merge", content: "Contenuto", merged_from_authors: ["Fake"] },
      member.token,
    ),
    "Member spoofing merged_from_authors",
  );

  // Constraints: >5 tags rejected
  const badTags = await request(
    publicKey,
    "/rest/v1/notes",
    "POST",
    {
      author_id: member.id,
      title: "Troppi tag",
      content: "Contenuto valido",
      tags: ["a", "b", "c", "d", "e", "f"],
    },
    member.token,
  );
  assert.equal(badTags.status, 400, "More than 5 tags must be rejected");

  // Member and other insert notes
  const note1Rows = expectSuccess(
    await request(
      publicKey,
      "/rest/v1/notes?select=id,title,author_id,event_id",
      "POST",
      {
        author_id: member.id,
        event_id: eventId,
        title: "Appunti membro",
        content: "Analisi della sostenibilità del progetto locale.",
        tags: ["progetto", "locale"],
      },
      member.token,
    ),
    "Member inserts note 1",
  );
  const note1Id = note1Rows[0].id;
  createdNoteIds.push(note1Id);

  const note2Rows = expectSuccess(
    await request(
      publicKey,
      "/rest/v1/notes?select=id",
      "POST",
      {
        author_id: other.id,
        event_id: eventId,
        title: "Appunti altro membro",
        content: "Proposte operative per la prossima riunione.",
        tags: ["proposte"],
      },
      other.token,
    ),
    "Other inserts note 2",
  );
  const note2Id = note2Rows[0].id;
  createdNoteIds.push(note2Id);

  // Authenticated read all
  const readAll = expectSuccess(
    await request(publicKey, `/rest/v1/notes?event_id=eq.${eventId}&select=id,title`, "GET", undefined, member.token),
    "Member reads all notes on event",
  );
  assert.equal(readAll.length, 2);

  // Other cannot update or delete member's note; author_id is immutable
  const otherPatch = await request(
    publicKey,
    `/rest/v1/notes?id=eq.${note1Id}`,
    "PATCH",
    { title: "Manomesso" },
    other.token,
  );
  assert.equal(otherPatch.status, 200);
  assert.deepEqual(otherPatch.data, [], "Other member cannot update note1");

  const otherDelete = await request(
    publicKey,
    `/rest/v1/notes?id=eq.${note1Id}`,
    "DELETE",
    undefined,
    other.token,
  );
  assert.equal(otherDelete.status, 200);
  assert.deepEqual(otherDelete.data, [], "Other member cannot delete note1");

  expectDenied(
    await request(
      publicKey,
      `/rest/v1/notes?id=eq.${note1Id}`,
      "PATCH",
      { author_id: other.id },
      member.token,
    ),
    "Member cannot mutate author_id",
  );

  // Member cannot call merge_notes_as_admin
  expectDenied(
    await rpc("merge_notes_as_admin", {
      p_source_note_ids: [note1Id, note2Id],
      p_title: "Merge non autorizzato",
      p_content: "Testo",
      p_event_id: eventId,
      p_tags: [],
      p_delete_sources: false,
    }, member.token),
    "Member cannot invoke merge_notes_as_admin",
  );

  // Admin merge keeping sources
  const mergedKeepId = expectSuccess(
    await rpc("merge_notes_as_admin", {
      p_source_note_ids: [note1Id, note2Id],
      p_title: "Verbale unificato RLS",
      p_content: "## Note unite\n\nContenuto completo",
      p_event_id: eventId,
      p_tags: ["Progetto", "verbale"],
      p_delete_sources: false,
    }, admin.token),
    "Admin merges notes keeping sources",
  );
  createdNoteIds.push(mergedKeepId);

  const mergedRow = expectSuccess(
    await request(
      publicKey,
      `/rest/v1/notes?id=eq.${mergedKeepId}&select=id,tags,merged_from_authors`,
      "GET",
      undefined,
      member.token,
    ),
    "Read merged note",
  );
  assert.deepEqual(mergedRow[0].tags, ["progetto", "verbale"]);
  assert.equal(mergedRow[0].merged_from_authors.length, 2);

  // Admin merge deleting sources atomically
  const mergedDeleteId = expectSuccess(
    await rpc("merge_notes_as_admin", {
      p_source_note_ids: [note1Id, note2Id],
      p_title: "Verbale definitivo RLS",
      p_content: "Contenuto definitivo",
      p_event_id: eventId,
      p_tags: ["definitivo"],
      p_delete_sources: true,
    }, admin.token),
    "Admin merges notes deleting sources",
  );
  createdNoteIds.push(mergedDeleteId);

  const remainingSources = expectSuccess(
    await request(
      publicKey,
      `/rest/v1/notes?id=in.(${note1Id},${note2Id})&select=id`,
      "GET",
      undefined,
      admin.token,
    ),
    "Verify sources deleted",
  );
  assert.equal(remainingSources.length, 0);

  // Event deletion sets event_id = NULL on linked note
  expectSuccess(
    await request(
      publicKey,
      `/rest/v1/calendar_events?id=eq.${eventId}&select=id`,
      "DELETE",
      undefined,
      admin.token,
    ),
    "Admin deletes linked event",
  );
  const afterEventDelete = expectSuccess(
    await request(
      publicKey,
      `/rest/v1/notes?id=eq.${mergedDeleteId}&select=id,event_id`,
      "GET",
      undefined,
      admin.token,
    ),
    "Verify event_id became NULL",
  );
  assert.equal(afterEventDelete[0].event_id, null);
} catch (error) {
  primaryError = error;
} finally {
  for (const noteId of createdNoteIds) {
    await request(secretKey, `/rest/v1/notes?id=eq.${noteId}`, "DELETE", undefined, secretKey).catch(() => {});
  }
  for (const eventId of createdEventIds) {
    await request(secretKey, `/rest/v1/calendar_events?id=eq.${eventId}`, "DELETE", undefined, secretKey).catch(() => {});
  }
  const userCleanupErrors = await cleanupTestUsers(createdIds);
  if (primaryError || userCleanupErrors.length) {
    for (const error of [primaryError, ...userCleanupErrors].filter(Boolean)) {
      console.error(error);
    }
    process.exitCode = 1;
  } else {
    console.log("notes-rls: REST matrix passed; temporary accounts and fixtures removed");
  }
}
