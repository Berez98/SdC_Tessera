import assert from "node:assert/strict";
import { test } from "node:test";
import {
  extractTypes,
  getConfiguration,
  managementRequest,
} from "./supabase-db.mjs";

const ref = "abcdefghijklmnopqrst";
const token = "dummy-management-token";

test("database tooling rejects missing credentials and mismatched projects", () => {
  const env = {
    SUPABASE_PROJECT_REF: ref,
    SUPABASE_ACCESS_TOKEN: token,
    NEXT_PUBLIC_SUPABASE_URL: `https://${ref}.supabase.co`,
  };
  assert.throws(
    () => getConfiguration({ ...env, SUPABASE_ACCESS_TOKEN: "" }),
    /SUPABASE_ACCESS_TOKEN/,
  );
  assert.throws(
    () => getConfiguration({ ...env, SUPABASE_PROJECT_REF: "../other" }),
    /SUPABASE_PROJECT_REF/,
  );
  assert.throws(
    () => getConfiguration({ ...env, NEXT_PUBLIC_SUPABASE_URL: "https://other.supabase.co" }),
    /non coincidono/,
  );
});

test("SQL requests target only the configured project with the supplied query", async (t) => {
  const query = "SELECT 1";
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(url, `https://api.supabase.com/v1/projects/${ref}/database/query`);
    assert.equal(options.method, "POST");
    assert.equal(options.headers.Authorization, `Bearer ${token}`);
    assert.deepEqual(JSON.parse(options.body), { query, read_only: false });
    assert.equal(options.redirect, "error");
    return Response.json({});
  });
  await managementRequest({ ref, token }, "database/query", query);
});

test("API errors fail explicitly and redact the management token", async (t) => {
  t.mock.method(globalThis, "fetch", async () =>
    new Response(`SQL error: syntax error; ${token}`, { status: 500 }),
  );
  await assert.rejects(
    managementRequest({ ref, token }, "database/query", "invalid SQL"),
    (error) => {
      assert.match(error.message, /HTTP 500/);
      assert.match(error.message, /syntax error/);
      assert.ok(!error.message.includes(token));
      return true;
    },
  );
});

test("type generation rejects unexpected responses and an unmigrated schema", () => {
  for (const response of [
    null,
    {},
    { types: "" },
    { types: "export type Database = { public: {} };" },
  ]) {
    assert.throws(() => extractTypes(response), /nessun file scritto/);
  }
  const types = "export type Database = { profiles: unknown; is_admin: unknown };";
  assert.equal(extractTypes({ types }), types);
});
