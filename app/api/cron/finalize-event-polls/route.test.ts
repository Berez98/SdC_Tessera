import assert from "node:assert/strict";
import { beforeEach, mock, test } from "node:test";
import { NextRequest } from "next/server.js";

const state = {
  calls: [] as Array<{ awaitNotifications?: boolean }>,
  summary: { processed: 2, resolved: 1, ties: 1, noVotes: 0, errors: 0 },
};

mock.module(new URL("../../../../lib/calendar/finalize.ts", import.meta.url).href, {
  exports: {
    finalizeDueEventPolls: async (options: { awaitNotifications?: boolean } = {}) => {
      state.calls.push(options);
      return state.summary;
    },
  },
});

const { GET } = await import("./route.ts");

beforeEach(() => {
  state.calls = [];
  delete process.env.CRON_SECRET;
});

test("GET /api/cron/finalize-event-polls returns 503 when CRON_SECRET is missing", async () => {
  const response = await GET(new NextRequest("https://app.test/api/cron/finalize-event-polls"));
  assert.equal(response.status, 503);
  assert.equal(state.calls.length, 0);
});

test("GET /api/cron/finalize-event-polls returns 401 for missing or invalid token", async () => {
  process.env.CRON_SECRET = "super-secret-cron-token";

  const missing = await GET(new NextRequest("https://app.test/api/cron/finalize-event-polls"));
  assert.equal(missing.status, 401);

  const wrong = await GET(
    new NextRequest("https://app.test/api/cron/finalize-event-polls", {
      headers: { authorization: "Bearer wrong-token" },
    }),
  );
  assert.equal(wrong.status, 401);
  assert.equal(state.calls.length, 0);
});

test("GET /api/cron/finalize-event-polls executes finalization with awaitNotifications when authorized", async () => {
  process.env.CRON_SECRET = "super-secret-cron-token";

  const response = await GET(
    new NextRequest("https://app.test/api/cron/finalize-event-polls", {
      headers: { authorization: "Bearer super-secret-cron-token" },
    }),
  );
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.deepEqual(body, { ok: true, ...state.summary });
  assert.deepEqual(state.calls, [{ awaitNotifications: true }]);
});
