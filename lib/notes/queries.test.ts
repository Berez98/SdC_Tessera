import assert from "node:assert/strict";
import { beforeEach, mock, test } from "node:test";
import type { ProfileResult } from "../auth/session.ts";

const memberId = "00000000-0000-4000-8000-000000000001";
const adminId = "00000000-0000-4000-8000-00000000000a";
const note1Id = "00000000-0000-4000-8000-00000000a001";
const note2Id = "00000000-0000-4000-8000-00000000a002";
const eventId = "00000000-0000-4000-8000-00000000e001";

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
    first_name: null,
    last_name: null,
    qr_content: null,
  },
};

const adminIdentity: ProfileResult = {
  ...memberIdentity,
  user: { ...memberIdentity.user, id: adminId },
  profile: {
    ...memberIdentity.profile,
    id: adminId,
    username: "admin",
    display_name: "Admin",
    role: "admin",
  },
};

const state = {
  identity: memberIdentity as ProfileResult,
  rows: [] as Array<Record<string, unknown>>,
  singleRow: null as Record<string, unknown> | null,
  calls: {
    textSearch: [] as Array<{ col: string; q: string; opts: unknown }>,
    eq: [] as Array<{ col: string; val: unknown }>,
    contains: [] as Array<{ col: string; val: unknown }>,
    or: [] as string[],
    inCalls: [] as Array<{ col: string; val: unknown[] }>,
    limit: [] as number[],
  },
};

function makeQueryBuilder() {
  const builder = {
    select: () => builder,
    order: () => builder,
    limit: (n: number) => {
      state.calls.limit.push(n);
      return builder;
    },
    textSearch: (col: string, q: string, opts: unknown) => {
      state.calls.textSearch.push({ col, q, opts });
      return builder;
    },
    eq: (col: string, val: unknown) => {
      state.calls.eq.push({ col, val });
      return builder;
    },
    contains: (col: string, val: unknown) => {
      state.calls.contains.push({ col, val });
      return builder;
    },
    or: (expr: string) => {
      state.calls.or.push(expr);
      return builder;
    },
    in: (col: string, val: unknown[]) => {
      state.calls.inCalls.push({ col, val });
      return builder;
    },
    returns: async () => ({ data: state.rows, error: null }),
    maybeSingle: async () => ({ data: state.singleRow, error: null }),
  };
  return builder;
}

mock.module(new URL("../auth/session.ts", import.meta.url).href, {
  exports: {
    getCurrentProfile: async () => state.identity,
    requireAdmin: async () => {
      if (!state.identity.ok) return state.identity;
      if (state.identity.profile.role !== "admin") {
        return { ok: false, code: "forbidden", message: "Accesso riservato agli amministratori." };
      }
      return state.identity;
    },
  },
});

mock.module(new URL("../supabase/server.ts", import.meta.url).href, {
  exports: {
    createClient: async () => ({
      from: () => makeQueryBuilder(),
    }),
  },
});

mock.module(new URL("../supabase/signed-urls.ts", import.meta.url).href, {
  exports: {
    signPaths: async (_c: unknown, _b: string, paths: string[]) => ({
      urls: new Map(paths.map((p) => [p, `https://signed.test/${p}`])),
      failed: new Set<string>(),
    }),
  },
});

const { getNotes, getNoteById, getNotesByIds } = await import("./queries.ts");

function makeNoteRow(id: string, index: number) {
  return {
    id,
    author_id: memberId,
    event_id: eventId,
    title: `Appunto ${index}`,
    content: `## Sezione ${index}\n\nContenuto testuale **importante**.`,
    tags: ["verbale"],
    merged_from_authors: [],
    created_at: `2026-12-10T10:${String(index).padStart(2, "0")}:00Z`,
    updated_at: `2026-12-10T10:${String(index).padStart(2, "0")}:00Z`,
    author: {
      username: "member",
      display_name: "Member",
      avatar_path: "member/av.webp",
      theme_color: "slate",
    },
    event: {
      id: eventId,
      title: "Assemblea",
      event_date: "2026-12-20",
      event_time: "20:00:00",
      color: "emerald",
      location: "Sala civica",
    },
  };
}

beforeEach(() => {
  state.identity = memberIdentity;
  state.rows = [];
  state.singleRow = null;
  state.calls = { textSearch: [], eq: [], contains: [], or: [], inCalls: [], limit: [] };
});

test("getNotes applies Italian websearch, filters, cursor, and paginates 20 items", async () => {
  state.rows = Array.from({ length: 21 }, (_, idx) =>
    makeNoteRow(`00000000-0000-4000-8000-${String(idx + 1).padStart(12, "0")}`, idx + 1),
  );

  const res = await getNotes({
    query: "giardini pubblici",
    eventId,
    authorId: memberId,
    tag: "Verbale",
    cursor: { createdAt: "2026-12-11T00:00:00Z", id: note1Id },
  });

  assert.equal(res.ok, true);
  if (res.ok) {
    assert.equal(res.data.items.length, 20);
    assert.ok(res.data.nextCursor);
    assert.equal(res.data.items[0].author.avatarUrl, "https://signed.test/member/av.webp");
    assert.equal(res.data.items[0].event?.event_time, "20:00");
    assert.equal(res.data.items[0].excerpt, "Sezione 1 Contenuto testuale importante.");
  }

  assert.deepEqual(state.calls.textSearch, [
    { col: "search_vector", q: "giardini pubblici", opts: { type: "websearch", config: "italian" } },
  ]);
  assert.deepEqual(state.calls.contains, [{ col: "tags", val: ["verbale"] }]);
  assert.equal(state.calls.limit[0], 21);
});

test("getNoteById validates UUID and loads single note", async () => {
  const invalid = await getNoteById("not-uuid");
  assert.equal(invalid.ok, false);

  state.singleRow = makeNoteRow(note1Id, 1);
  const loaded = await getNoteById(note1Id);
  assert.equal(loaded.ok, true);
  if (loaded.ok) {
    assert.equal(loaded.data.id, note1Id);
  }
});

test("getNotesByIds enforces admin role and preserves requested order", async () => {
  const forbidden = await getNotesByIds([note1Id, note2Id]);
  assert.equal(forbidden.ok, false);
  if (!forbidden.ok) assert.equal(forbidden.code, "forbidden");

  state.identity = adminIdentity;
  state.rows = [makeNoteRow(note2Id, 2), makeNoteRow(note1Id, 1)];
  const adminRes = await getNotesByIds([note1Id, note2Id]);
  assert.equal(adminRes.ok, true);
  if (adminRes.ok) {
    assert.deepEqual(
      adminRes.data.map((n) => n.id),
      [note1Id, note2Id],
    );
  }
});
