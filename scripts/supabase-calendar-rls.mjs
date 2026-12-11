import assert from "node:assert/strict";
import { createServerClient } from "@supabase/ssr";
import {
  url, publicKey, secretKey, request, expectSuccess, createTestUser, cleanupTestUsers,
} from "./supabase-test-helpers.mjs";

const createdIds = [];
const createdEventIds = [];
const createdPollIds = [];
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

async function serviceRpc(name, body) {
  return request(secretKey, `/rest/v1/rpc/${name}`, "POST", body, secretKey);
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
  return { id: user.id, username: user.username, token: data.session.access_token };
}

function futureDateIso(daysAhead) {
  const d = new Date(Date.now() + daysAhead * 24 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 10);
}

try {
  const adminUser = await createTestUser("admin", createdIds, "Cal RLS admin");
  const memberUser = await createTestUser("user", createdIds, "Cal RLS member");
  const otherUser = await createTestUser("user", createdIds, "Cal RLS other");
  const admin = await signIn(adminUser);
  const member = await signIn(memberUser);
  const other = await signIn(otherUser);

  // Anonymous denied
  expectDenied(
    await request(publicKey, "/rest/v1/calendar_events?select=id&limit=1", "GET"),
    "Anonymous select on calendar_events",
  );
  expectDenied(
    await request(publicKey, "/rest/v1/calendar_event_voters?select=event_id&limit=1", "GET"),
    "Anonymous select on calendar_event_voters",
  );

  // Member cannot spoof created_by for another user
  expectDenied(
    await request(
      publicKey,
      "/rest/v1/calendar_events",
      "POST",
      { title: "Evento con autore falso", event_date: futureDateIso(5), color: "blue", created_by: other.id },
      member.token,
    ),
    "Member spoofing created_by on calendar_events",
  );

  // Member cannot set location longer than 200 chars
  const tooLongLocation = await request(
    publicKey,
    "/rest/v1/calendar_events",
    "POST",
    {
      title: "Evento luogo troppo lungo",
      location: "x".repeat(201),
      event_date: futureDateIso(5),
      color: "blue",
      created_by: member.id,
    },
    member.token,
  );
  assert.equal(tooLongLocation.status, 400, "location > 200 chars must fail check constraint");

  // Member can insert, update, and delete own event; other cannot; admin can update/delete member event
  const memberInserted = expectSuccess(
    await request(
      publicKey,
      "/rest/v1/calendar_events?select=id,title,location,color",
      "POST",
      {
        title: "Evento creato da membro",
        location: "Sala civica",
        event_date: futureDateIso(6),
        color: "emerald",
        created_by: member.id,
      },
      member.token,
    ),
    "Member inserts own calendar event",
  );
  assert.equal(memberInserted[0].location, "Sala civica");
  const memberEventId = memberInserted[0].id;
  createdEventIds.push(memberEventId);

  const memberPatchOwn = expectSuccess(
    await request(
      publicKey,
      `/rest/v1/calendar_events?id=eq.${memberEventId}&select=id,location`,
      "PATCH",
      { location: "Biblioteca" },
      member.token,
    ),
    "Member updates own calendar event",
  );
  assert.equal(memberPatchOwn[0].location, "Biblioteca");

  const otherPatchMember = await request(
    publicKey,
    `/rest/v1/calendar_events?id=eq.${memberEventId}`,
    "PATCH",
    { title: "Manomesso da altro" },
    other.token,
  );
  assert.equal(otherPatchMember.status, 200);
  assert.deepEqual(otherPatchMember.data, [], "Other member cannot update member event");

  const adminDeleteMemberEvent = expectSuccess(
    await request(
      publicKey,
      `/rest/v1/calendar_events?id=eq.${memberEventId}&select=id`,
      "DELETE",
      undefined,
      admin.token,
    ),
    "Admin deletes member event",
  );
  assert.equal(adminDeleteMemberEvent.length, 1);

  // Admin can insert, member can read, member cannot update/delete admin event
  const inserted = expectSuccess(
    await request(
      publicKey,
      "/rest/v1/calendar_events?select=id,title,location,color,event_date,event_time,created_at,updated_at",
      "POST",
      {
        title: "Evento di prova calendario",
        description: "Dettaglio prova",
        location: "Centro sociale",
        event_date: futureDateIso(7),
        event_time: "19:30",
        color: "rose",
        created_by: admin.id,
      },
      admin.token,
    ),
    "Admin inserts calendar event",
  );
  assert.equal(inserted.length, 1);
  assert.equal(inserted[0].location, "Centro sociale");
  const eventId = inserted[0].id;
  createdEventIds.push(eventId);

  const memberRead = expectSuccess(
    await request(publicKey, `/rest/v1/calendar_events?id=eq.${eventId}&select=id,title,location,color`, "GET", undefined, member.token),
    "Member reads calendar event",
  );
  assert.equal(memberRead[0].color, "rose");
  assert.equal(memberRead[0].location, "Centro sociale");

  const memberPatch = await request(
    publicKey,
    `/rest/v1/calendar_events?id=eq.${eventId}`,
    "PATCH",
    { title: "Manomesso" },
    member.token,
  );
  assert.equal(memberPatch.status, 200);
  assert.deepEqual(memberPatch.data, [], "Member cannot update admin calendar_events");

  const memberDelete = await request(
    publicKey,
    `/rest/v1/calendar_events?id=eq.${eventId}`,
    "DELETE",
    undefined,
    member.token,
  );
  assert.equal(memberDelete.status, 200);
  assert.deepEqual(memberDelete.data, [], "Member cannot delete admin calendar_events");

  // Direct client insert on calendar_event_voters must be denied
  expectDenied(
    await request(
      publicKey,
      "/rest/v1/calendar_event_voters",
      "POST",
      { event_id: eventId, user_id: admin.id },
      admin.token,
    ),
    "Direct write on calendar_event_voters",
  );

  // Member creates an event poll via RPC
  const eventPollId = expectSuccess(
    await rpc("create_event_poll_with_options", {
      p_question: "Evento RLS da sondaggio",
      p_description: "Descrizione evento",
      p_event_color: "emerald",
      p_allow_multiple: true,
      p_closes_at: new Date(Date.now() + 3600_000).toISOString(),
      p_dates: [futureDateIso(12), futureDateIso(13)],
      p_times: ["20:00", null],
    }, member.token),
    "Member creates event poll",
  );
  createdPollIds.push(eventPollId);

  const pollOptions = expectSuccess(
    await request(
      publicKey,
      `/rest/v1/poll_options?poll_id=eq.${eventPollId}&select=id,position,event_date,event_time&order=position.asc`,
      "GET",
      undefined,
      member.token,
    ),
    "Read event poll options",
  );
  assert.equal(pollOptions.length, 2);

  // Member and other vote for option 0
  expectSuccess(await rpc("set_poll_votes", { p_poll_id: eventPollId, p_option_ids: [pollOptions[0].id] }, member.token), "Member votes");
  expectSuccess(await rpc("set_poll_votes", { p_poll_id: eventPollId, p_option_ids: [pollOptions[0].id] }, other.token), "Other votes");

  // Client cannot forge resolution_status
  const forgeRes = await request(
    publicKey,
    `/rest/v1/polls?id=eq.${eventPollId}`,
    "PATCH",
    { resolution_status: "resolved" },
    member.token,
  );
  assert.equal(forgeRes.status, 403, "Client cannot directly forge resolution_status");

  // Client cannot call finalize_event_poll directly
  expectDenied(
    await rpc("finalize_event_poll", { p_poll_id: eventPollId }, admin.token),
    "Authenticated client cannot call finalize_event_poll",
  );

  // Close poll as author and finalize via service_role
  expectSuccess(
    await request(publicKey, `/rest/v1/polls?id=eq.${eventPollId}&select=id`, "PATCH", { closed_at: new Date().toISOString() }, member.token),
    "Author closes event poll",
  );

  const finalized = expectSuccess(
    await serviceRpc("finalize_event_poll", { p_poll_id: eventPollId }),
    "Service role finalizes event poll",
  );
  assert.equal(finalized[0].outcome, "resolved");
  assert.ok(finalized[0].event_id);
  createdEventIds.push(finalized[0].event_id);

  // Voters snapshot readable by authenticated member
  const voters = expectSuccess(
    await request(
      publicKey,
      `/rest/v1/calendar_event_voters?event_id=eq.${finalized[0].event_id}&select=user_id`,
      "GET",
      undefined,
      member.token,
    ),
    "Member reads calendar event voters",
  );
  assert.equal(voters.length, 2);
} catch (error) {
  primaryError = error;
} finally {
  for (const eventId of createdEventIds) {
    await request(secretKey, `/rest/v1/calendar_events?id=eq.${eventId}`, "DELETE", undefined, secretKey).catch(() => {});
  }
  for (const pollId of createdPollIds) {
    await request(secretKey, `/rest/v1/polls?id=eq.${pollId}`, "DELETE", undefined, secretKey).catch(() => {});
  }
  const userCleanupErrors = await cleanupTestUsers(createdIds);
  if (primaryError || userCleanupErrors.length) {
    for (const error of [primaryError, ...userCleanupErrors].filter(Boolean)) {
      console.error(error);
    }
    process.exitCode = 1;
  } else {
    console.log("calendar-rls: REST matrix passed; temporary accounts and fixtures removed");
  }
}
