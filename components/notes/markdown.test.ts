import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  extractPlainTextExcerpt,
  sanitizeMarkdownUrl,
  slugifyNoteTitle,
} from "./markdown-utils.ts";
import {
  MAX_IMPORT_BYTES,
  applyMarkdownToolbarAction,
  clearLocalDraft,
  readLocalDraft,
  validateImportFile,
  writeLocalDraft,
} from "./editor-helpers.ts";

test("package.json includes react-markdown and remark-gfm without rehype-raw or PDF libraries", () => {
  const pkg = JSON.parse(readFileSync("package.json", "utf8")) as {
    dependencies?: Record<string, string>;
    devDependencies?: Record<string, string>;
  };
  const allDeps = { ...pkg.dependencies, ...pkg.devDependencies };
  assert.ok(allDeps["react-markdown"]);
  assert.ok(allDeps["remark-gfm"]);
  assert.equal(allDeps["rehype-raw"], undefined);
  assert.equal(allDeps["pdfjs-dist"], undefined);
  assert.equal(allDeps["jspdf"], undefined);
});

test("sanitizeMarkdownUrl allows safe protocols and blocks javascript/data/protocol-relative URLs", () => {
  assert.equal(sanitizeMarkdownUrl("https://example.org/path?a=1"), "https://example.org/path?a=1");
  assert.equal(sanitizeMarkdownUrl("http://localhost:3000"), "http://localhost:3000");
  assert.equal(sanitizeMarkdownUrl("mailto:team@example.org"), "mailto:team@example.org");
  assert.equal(sanitizeMarkdownUrl("/notes/123"), "/notes/123");
  assert.equal(sanitizeMarkdownUrl("#sezione"), "#sezione");

  assert.equal(sanitizeMarkdownUrl("javascript:alert(1)"), "");
  assert.equal(sanitizeMarkdownUrl("JAVASCRIPT:alert(1)"), "");
  assert.equal(sanitizeMarkdownUrl("data:text/html,<script>alert(1)</script>"), "");
  assert.equal(sanitizeMarkdownUrl("vbscript:msgbox(1)"), "");
  assert.equal(sanitizeMarkdownUrl("//evil.example/steal"), "");
  assert.equal(sanitizeMarkdownUrl("   "), "");
});

test("extractPlainTextExcerpt and slugifyNoteTitle produce clean previews and filenames", () => {
  const excerpt = extractPlainTextExcerpt("## Titolo\n\n- [x] Prima **voce** con [link](https://x.it)");
  assert.equal(excerpt, "Titolo Prima voce con link");
  assert.equal(slugifyNoteTitle("Verbale Riunione — Città!"), "verbale-riunione-citta");
  assert.equal(slugifyNoteTitle("   "), "appunto");
});

test("applyMarkdownToolbarAction transforms cursor selections for all 7 actions", () => {
  const bold = applyMarkdownToolbarAction("Ciao mondo", 5, 10, "bold");
  assert.equal(bold.nextValue, "Ciao **mondo**");

  const italic = applyMarkdownToolbarAction("Ciao mondo", 5, 10, "italic");
  assert.equal(italic.nextValue, "Ciao *mondo*");

  const h2 = applyMarkdownToolbarAction("Titolo", 0, 6, "h2");
  assert.equal(h2.nextValue, "## Titolo");

  const list = applyMarkdownToolbarAction("Uno\nDue", 0, 7, "list");
  assert.equal(list.nextValue, "- Uno\n- Due");

  const checklist = applyMarkdownToolbarAction("Task A\nTask B", 0, 13, "checklist");
  assert.equal(checklist.nextValue, "- [ ] Task A\n- [ ] Task B");

  const quote = applyMarkdownToolbarAction("Frase", 0, 5, "quote");
  assert.equal(quote.nextValue, "> Frase");

  const link = applyMarkdownToolbarAction("Apri sito", 5, 9, "link");
  assert.equal(link.nextValue, "Apri [sito](https://)");
});

test("validateImportFile enforces .md/.txt extensions and 200 KB max size", () => {
  assert.deepEqual(validateImportFile({ name: "appunti.MD", size: 1024 }), { ok: true });
  assert.deepEqual(validateImportFile({ name: "note.txt", size: MAX_IMPORT_BYTES }), { ok: true });
  assert.equal(validateImportFile({ name: "documento.pdf", size: 500 }).ok, false);
  assert.equal(validateImportFile({ name: "grande.md", size: MAX_IMPORT_BYTES + 1 }).ok, false);
});

test("local draft helpers read, write, and clear safely", () => {
  const map = new Map<string, string>();
  const mockStorage = {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
    removeItem: (k: string) => {
      map.delete(k);
    },
  };

  assert.equal(writeLocalDraft("k", { content: "bozza", title: "T", savedAt: "2026-12-11" }, mockStorage), true);
  assert.equal(readLocalDraft("k", mockStorage)?.content, "bozza");
  clearLocalDraft("k", mockStorage);
  assert.equal(readLocalDraft("k", mockStorage), null);
});
