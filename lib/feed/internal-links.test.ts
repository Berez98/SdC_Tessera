import assert from "node:assert/strict";
import { test } from "node:test";
import {
  formatDayMonth,
  formatEventContext,
  formatNoteContext,
  hostnameOf,
  parseInternalLink,
  sameOriginUrl,
} from "./internal-links.ts";

const NOTE_ID = "00000000-0000-4000-8000-0000000000a1";
const EVENT_ID = "00000000-0000-4000-8000-0000000000b2";
const ORIGIN = "https://app.riprendiamoci.example";

test("parseInternalLink classifies same-origin note, event and page links", () => {
  assert.deepEqual(
    parseInternalLink(new URL(`https://app.riprendiamoci.example/notes/${NOTE_ID}`), ORIGIN),
    { kind: "note", id: NOTE_ID },
  );
  assert.deepEqual(
    parseInternalLink(new URL(`https://app.riprendiamoci.example/calendar/${EVENT_ID}/`), ORIGIN),
    { kind: "event", id: EVENT_ID },
  );
  assert.deepEqual(
    parseInternalLink(new URL("https://app.riprendiamoci.example/polls"), ORIGIN),
    { kind: "page", id: null },
  );
});

test("parseInternalLink ignores other origins and malformed ids", () => {
  assert.equal(
    parseInternalLink(new URL(`https://other.example/notes/${NOTE_ID}`), ORIGIN),
    null,
  );
  assert.deepEqual(
    parseInternalLink(new URL(`https://app.riprendiamoci.example/notes/not-a-uuid`), ORIGIN),
    { kind: "page", id: null },
    "un id non valido resta un link interno senza oggetto",
  );
  assert.equal(parseInternalLink(new URL(`https://app.riprendiamoci.example/notes/${NOTE_ID}`), null), null);
});

test("sameOriginUrl compares origins without credentials or paths", () => {
  assert.equal(sameOriginUrl("https://app.example", "https://app.example/x?y=1"), true);
  assert.equal(sameOriginUrl("http://app.example", "https://app.example/x"), false);
  assert.equal(sameOriginUrl(null, "https://app.example"), false);
  assert.equal(sameOriginUrl("non e un url", "https://app.example"), false);
});

test("context formatters produce the mockup copy", () => {
  assert.equal(formatDayMonth("2026-12-17"), "17/12");
  assert.equal(formatDayMonth("non una data"), null);
  const eventContext = formatEventContext("2026-12-17", "21:00:00");
  assert.match(eventContext ?? "", /dic/);
  assert.ok((eventContext ?? "").includes("21:00"));
  assert.equal(
    formatNoteContext({ authorDisplayName: "Mario Rossi", eventTitle: null, eventDate: null }),
    "di Mario Rossi",
  );
  assert.equal(
    formatNoteContext({ authorDisplayName: "Mario", eventTitle: "SdC", eventDate: "2026-12-17" }),
    "Collegato all'evento SdC del 17/12",
  );
  assert.equal(formatNoteContext({ authorDisplayName: null, eventTitle: null, eventDate: null }), null);
});

test("hostnameOf strips only the www prefix", () => {
  assert.equal(hostnameOf(new URL("https://www.example.com/x")), "example.com");
  assert.equal(hostnameOf(new URL("https://app.example.com")), "app.example.com");
});
