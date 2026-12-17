import assert from "node:assert/strict";
import { test } from "node:test";
import { extractFirstHttpUrl, isLikelyPublicHostname, parseClientHttpUrl } from "./link-detection.ts";

test("extractFirstHttpUrl extracts pasted or embedded HTTP/HTTPS URLs cleanly", () => {
  assert.equal(
    extractFirstHttpUrl("https://example.com/articolo"),
    "https://example.com/articolo",
  );
  assert.equal(
    extractFirstHttpUrl("Leggi questo articolo: https://example.com/news?id=42!"),
    "https://example.com/news?id=42",
  );
  assert.equal(
    extractFirstHttpUrl("Vedi (https://example.com/guida), oppure scrivi dopo."),
    "https://example.com/guida",
  );
  assert.equal(
    extractFirstHttpUrl("Voce: https://it.wikipedia.org/wiki/Roma_(comune)."),
    "https://it.wikipedia.org/wiki/Roma_(comune)",
  );
  assert.equal(
    extractFirstHttpUrl("Primo https://first.example/a e secondo https://second.example/b"),
    "https://first.example/a",
  );
});

test("extractFirstHttpUrl rejects disallowed schemes, credentials, and private/local hosts", () => {
  assert.equal(extractFirstHttpUrl("Solo testo senza collegamenti."), null);
  assert.equal(extractFirstHttpUrl("javascript:alert(1) ftp://example.com/file"), null);
  assert.equal(extractFirstHttpUrl("https://user:pass@example.com/private"), null);
  assert.equal(extractFirstHttpUrl("http://localhost:3000/test"), null);
  assert.equal(extractFirstHttpUrl("http://127.0.0.1:8080/api"), null);
  assert.equal(extractFirstHttpUrl("http://192.168.1.10/admin"), null);
  assert.equal(extractFirstHttpUrl("http://10.0.0.5/internal"), null);
  assert.equal(extractFirstHttpUrl("http://[::1]/test"), null);

  assert.equal(
    extractFirstHttpUrl("Locale http://localhost:3000 ma pubblico https://example.com/ok"),
    "https://example.com/ok",
  );
});

test("parseClientHttpUrl and isLikelyPublicHostname handle edge inputs safely", () => {
  assert.equal(parseClientHttpUrl(null), null);
  assert.equal(parseClientHttpUrl("   "), null);
  assert.equal(parseClientHttpUrl(`https://example.com/${"a".repeat(2050)}`), null);
  assert.equal(isLikelyPublicHostname("172.16.0.1"), false);
  assert.equal(isLikelyPublicHostname("172.32.0.1"), true);
  assert.equal(isLikelyPublicHostname("myserver.local"), false);
  assert.equal(isLikelyPublicHostname("example.org"), true);
});

test("extractFirstHttpUrl accepts same-origin links even on local hosts", () => {
  const origin = "http://localhost:3000";
  assert.equal(
    extractFirstHttpUrl("Riepilogo: http://localhost:3000/notes/00000000-0000-4000-8000-0000000000a1", origin),
    "http://localhost:3000/notes/00000000-0000-4000-8000-0000000000a1",
  );
  assert.equal(
    extractFirstHttpUrl("Evento: http://127.0.0.1:3000/calendar/00000000-0000-4000-8000-0000000000b2.", origin),
    null,
    "stesso host ma origine diversa: non e un link interno",
  );
  assert.equal(
    extractFirstHttpUrl("Esterno http://example.com/a e interno http://localhost:3000/x", origin),
    "http://example.com/a",
    "il primo collegamento valido resta quello pubblico",
  );
  assert.equal(
    extractFirstHttpUrl("http://192.168.1.10/admin", "http://192.168.1.10:80"),
    "http://192.168.1.10/admin",
    "la stessa origine e accettata anche su host privato",
  );
});
