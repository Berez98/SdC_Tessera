import assert from "node:assert/strict";
import { createServerClient } from "@supabase/ssr";
import {
  url, publicKey, secretKey, request, expectSuccess, createTestUser, cleanupTestUsers,
} from "./supabase-test-helpers.mjs";

const createdIds = [];
let primaryError;

function expectDenied(response, operation) {
  assert.ok(response.status === 401 || response.status === 403,
    `${operation}: expected denied, received HTTP ${response.status}`);
}

async function rpc(name, body, token) {
  return request(publicKey, `/rest/v1/rpc/${name}`, "POST", body, token);
}

async function pollIdOfQuestion(question, token) {
  const rows = expectSuccess(await request(
    publicKey,
    `/rest/v1/polls?question=eq.${encodeURIComponent(question)}&select=id,author_id,allow_multiple,closes_at,closed_at,created_at,updated_at`,
    "GET", undefined, token,
  ), "Read created poll");
  assert.equal(rows.length, 1, `Expected one poll with question ${question}`);
  return rows[0];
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

try {
  const adminUser = await createTestUser("admin", createdIds, "Polls admin");
  const authorUser = await createTestUser("user", createdIds, "Polls author");
  const otherUser = await createTestUser("user", createdIds, "Polls other");
  const admin = await signIn(adminUser);
  const author = await signIn(authorUser);
  const other = await signIn(otherUser);

  // Creation through the RPC function
  const pollId = expectSuccess(await rpc("create_poll_with_options", {
    p_question: "Prima domanda del sondaggio?",
    p_description: "Descrizione della prima domanda",
    p_allow_multiple: false,
    p_closes_at: null,
    p_options: ["Prima", "Seconda"],
  }, author.token), "Create single choice poll");
  assert.equal(typeof pollId, "string", "The RPC must return the poll id");

  const poll = await pollIdOfQuestion("Prima domanda del sondaggio?", author.token);
  assert.equal(poll.author_id, author.id, "The poll belongs to the caller");
  assert.equal(poll.allow_multiple, false);
  assert.equal(poll.closed_at, null);
  assert.equal(poll.closes_at, null);
  assert.ok(poll.created_at && poll.updated_at, "The poll receives server timestamps");

  const options = expectSuccess(await request(
    publicKey,
    `/rest/v1/poll_options?poll_id=eq.${pollId}&select=id,label,position&order=position.asc`,
    "GET", undefined, author.token,
  ), "Read poll options");
  assert.deepEqual(options.map((option) => option.position), [0, 1]);
  const [firstOption, secondOption] = options;

  // Voting through the RPC function
  assert.equal(expectSuccess(await rpc("set_poll_votes", {
    p_poll_id: pollId, p_option_ids: [firstOption.id],
  }, author.token), "Vote on the single choice poll"), 1);

  const votes = expectSuccess(await request(
    publicKey,
    `/rest/v1/poll_votes?poll_id=eq.${pollId}&select=option_id,user_id&order=created_at.asc`,
    "GET", undefined, author.token,
  ), "Read poll votes");
  assert.deepEqual(votes, [{ option_id: firstOption.id, user_id: author.id }]);

  expectDenied(await request(
    publicKey, "/rest/v1/poll_votes", "POST",
    { poll_id: pollId, option_id: firstOption.id, user_id: other.id },
    author.token,
  ), "Forged vote for another user");

  expectSuccess(await request(
    publicKey, "/rest/v1/poll_votes", "POST",
    { poll_id: pollId, option_id: secondOption.id, user_id: other.id },
    other.token,
  ), "Another member votes the own ballot on an open poll");

  const rejected = await rpc("set_poll_votes", {
    p_poll_id: pollId, p_option_ids: [firstOption.id, secondOption.id],
  }, author.token);
  assert.equal(rejected.status, 400, "Two options on a single choice poll must be rejected");
  assert.equal(rejected.data.code, "P0001");
  assert.equal(rejected.data.message, "poll_ballot_invalid");

  // Multi choice poll: replace and withdraw the whole ballot
  const multiId = expectSuccess(await rpc("create_poll_with_options", {
    p_question: "Domanda a scelta multipla?",
    p_description: null,
    p_allow_multiple: true,
    p_closes_at: null,
    p_options: ["Uno", "Due", "Tre"],
  }, author.token), "Create multi choice poll");
  const multiOptions = expectSuccess(await request(
    publicKey,
    `/rest/v1/poll_options?poll_id=eq.${multiId}&select=id&order=position.asc`,
    "GET", undefined, author.token,
  ), "Read multi choice options");

  assert.equal(expectSuccess(await rpc("set_poll_votes", {
    p_poll_id: multiId, p_option_ids: [multiOptions[0].id, multiOptions[2].id],
  }, author.token), "Vote on the multi choice poll"), 2);
  assert.equal(expectSuccess(await rpc("set_poll_votes", {
    p_poll_id: multiId, p_option_ids: [multiOptions[1].id],
  }, author.token), "Replace the multi choice ballot"), 1);
  assert.equal(expectSuccess(await rpc("set_poll_votes", {
    p_poll_id: multiId, p_option_ids: [],
  }, author.token), "Withdraw the multi choice ballot"), 0);

  const foreign = await rpc("set_poll_votes", {
    p_poll_id: multiId, p_option_ids: [firstOption.id],
  }, author.token);
  assert.equal(foreign.status, 400, "A foreign option must be rejected");
  assert.equal(foreign.data.message, "poll_option_invalid");

  expectSuccess(await rpc("set_poll_votes", {
    p_poll_id: multiId, p_option_ids: [multiOptions[0].id],
  }, author.token), "Vote again on the multi choice poll");

  // Update and delete authorization: RLS filters the rows, so the API answers
  // 200 with no changes instead of an error
  const foreignUpdate = await request(
    publicKey,
    `/rest/v1/polls?id=eq.${pollId}`,
    "PATCH",
    { question: "Domanda di un altro membro?" },
    other.token,
  );
  assert.equal(foreignUpdate.status, 200, "The request must not fail");
  assert.deepEqual(foreignUpdate.data, [], "Another member cannot update a poll");

  const foreignDelete = await request(
    publicKey,
    `/rest/v1/polls?id=eq.${pollId}`,
    "DELETE",
    undefined,
    other.token,
  );
  assert.equal(foreignDelete.status, 200, "The request must not fail");
  assert.deepEqual(foreignDelete.data, [], "Another member cannot delete a poll");

  expectSuccess(await request(
    publicKey,
    `/rest/v1/polls?id=eq.${pollId}&select=id,question,updated_at`,
    "PATCH",
    { question: "Domanda aggiornata dall'admin?" },
    admin.token,
  ), "The admin updates the poll of another member");

  expectSuccess(await request(
    publicKey,
    `/rest/v1/polls?id=eq.${pollId}&select=question`,
    "PATCH",
    { question: "Domanda aggiornata dall'autore?", description: null, closes_at: null },
    author.token,
  ), "The author updates the own poll");

  expectDenied(await request(
    publicKey,
    `/rest/v1/poll_options?id=eq.${firstOption.id}`,
    "PATCH",
    { label: "Opzione manomessa" },
    admin.token,
  ), "Options cannot be updated by clients");
  expectDenied(await request(
    publicKey,
    `/rest/v1/poll_options?id=eq.${firstOption.id}`,
    "DELETE",
    undefined,
    admin.token,
  ), "Options cannot be deleted by clients");

  expectDenied(await request(
    publicKey, "/rest/v1/poll_options", "POST",
    { poll_id: pollId, label: "Opzione intrusa", position: 2 },
    other.token,
  ), "Another member cannot add options");
  expectSuccess(await request(
    publicKey, "/rest/v1/poll_options", "POST",
    { poll_id: pollId, label: "Opzione dell'autore", position: 2 },
    author.token,
  ), "The author adds an option to the own poll");
  expectSuccess(await request(
    publicKey, "/rest/v1/poll_options", "POST",
    { poll_id: multiId, label: "Opzione dell'admin", position: 3 },
    admin.token,
  ), "The admin adds an option to the poll of another member");

  // Closed and expired polls reject votes
  const closableId = expectSuccess(await rpc("create_poll_with_options", {
    p_question: "Domanda da chiudere?",
    p_description: null,
    p_allow_multiple: false,
    p_closes_at: null,
    p_options: ["Si", "No"],
  }, author.token), "Create the poll to close");
  const closableOptions = expectSuccess(await request(
    publicKey,
    `/rest/v1/poll_options?poll_id=eq.${closableId}&select=id&order=position.asc`,
    "GET", undefined, author.token,
  ), "Read closable poll options");
  assert.equal(expectSuccess(await rpc("set_poll_votes", {
    p_poll_id: closableId, p_option_ids: [closableOptions[0].id],
  }, author.token), "Vote before closing"), 1);

  expectSuccess(await request(
    publicKey,
    `/rest/v1/polls?id=eq.${closableId}&select=closed_at`,
    "PATCH",
    { closed_at: new Date().toISOString() },
    admin.token,
  ), "The admin closes the poll of another member");

  const closed = await rpc("set_poll_votes", {
    p_poll_id: closableId, p_option_ids: [closableOptions[1].id],
  }, author.token);
  assert.equal(closed.status, 400, "A closed poll must reject votes");
  assert.equal(closed.data.message, "poll_closed");

  const closedInsert = await request(
    publicKey, "/rest/v1/poll_votes", "POST",
    { poll_id: closableId, option_id: closableOptions[1].id, user_id: author.id },
    author.token,
  );
  assert.ok(closedInsert.status >= 400,
    `A closed poll rejects direct inserts, received HTTP ${closedInsert.status}`);

  const withdraw = await request(
    publicKey,
    `/rest/v1/poll_votes?poll_id=eq.${closableId}&user_id=eq.${author.id}`,
    "DELETE",
    undefined,
    author.token,
  );
  assert.equal(withdraw.status, 200, "The withdrawal request must not fail");
  assert.deepEqual(withdraw.data, [], "The closed poll must not delete rows");

  const remaining = expectSuccess(await request(
    secretKey,
    `/rest/v1/poll_votes?poll_id=eq.${closableId}&select=option_id,user_id`,
    "GET",
  ), "Verify the closed poll kept its votes");
  assert.equal(remaining.length, 1, "The closed poll must keep its vote");

  const expiredId = expectSuccess(await rpc("create_poll_with_options", {
    p_question: "Domanda con scadenza?",
    p_description: null,
    p_allow_multiple: false,
    p_closes_at: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
    p_options: ["Prima", "Dopo"],
  }, author.token), "Create the expiring poll");

  expectSuccess(await request(
    publicKey,
    `/rest/v1/polls?id=eq.${expiredId}&select=closes_at`,
    "PATCH",
    { closes_at: new Date(Date.now() - 60 * 60 * 1000).toISOString() },
    author.token,
  ), "The deadline moves to the past");

  const expired = await rpc("set_poll_votes", {
    p_poll_id: expiredId, p_option_ids: [],
  }, author.token);
  assert.equal(expired.status, 400, "An expired poll must reject even a withdrawal");
  assert.equal(expired.data.message, "poll_closed");

  expectSuccess(await request(
    publicKey,
    `/rest/v1/polls?id=eq.${closableId}`,
    "DELETE",
    undefined,
    author.token,
  ), "The author deletes the own closed poll");
  const cascade = expectSuccess(await request(
    secretKey,
    `/rest/v1/poll_options?poll_id=eq.${closableId}&select=id`,
    "GET",
  ), "Verify options cascade");
  assert.deepEqual(cascade, [], "Deleting the poll cascades to the options");

  // The mixed feed view exposes posts and polls
  expectSuccess(await request(
    publicKey, "/rest/v1/posts", "POST",
    { author_id: author.id, content: "Post di prova per feed_items" },
    author.token,
  ), "Create a fixture post");

  const feed = expectSuccess(await request(
    publicKey,
    `/rest/v1/feed_items?select=item_type,item_id,author_id,created_at&order=created_at.desc,item_id.desc&limit=50`,
    "GET", undefined, author.token,
  ), "Read the mixed feed view");
  const feedTypes = new Set(feed.map((item) => item.item_type));
  assert.ok(feedTypes.has("post"), "The view exposes the fixture post");
  assert.ok(feedTypes.has("poll"), "The view exposes the fixture polls");

  const onlyPolls = expectSuccess(await request(
    publicKey,
    `/rest/v1/feed_items?select=item_type,item_id&item_type=eq.poll&order=created_at.desc`,
    "GET", undefined, author.token,
  ), "Filter the view by poll type");
  assert.ok(onlyPolls.length >= 3, "The filtered view returns only polls");
  assert.ok(onlyPolls.every((item) => item.item_type === "poll"));

  expectDenied(await request(
    publicKey,
    `/rest/v1/feed_items?select=item_type&limit=1`,
    "GET",
  ), "Anonymous access to the view");

  // Poll deletion cascades and member restrictions
  expectSuccess(await request(
    publicKey,
    `/rest/v1/polls?id=eq.${pollId}`,
    "DELETE",
    undefined,
    author.token,
  ), "The author deletes the own poll");
  const pollCascade = expectSuccess(await request(
    secretKey,
    `/rest/v1/poll_options?poll_id=eq.${pollId}&select=id`,
    "GET",
  ), "Verify the deleted poll options");
  assert.deepEqual(pollCascade, []);

  expectSuccess(await request(
    publicKey,
    `/rest/v1/polls?id=eq.${multiId}`,
    "DELETE",
    undefined,
    admin.token,
  ), "The admin deletes the poll of another member");

  expectDenied(await request(
    publicKey,
    `/rest/v1/polls?select=id&limit=1`,
    "GET",
  ), "Anonymous access to polls");
} catch (error) {
  primaryError = error;
} finally {
  const userCleanupErrors = await cleanupTestUsers(createdIds);
  if (primaryError || userCleanupErrors.length) {
    for (const error of [primaryError, ...userCleanupErrors].filter(Boolean)) {
      console.error(error);
    }
    process.exitCode = 1;
  } else {
    console.log("polls-rls: REST matrix passed; temporary accounts removed");
  }
}
