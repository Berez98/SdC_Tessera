import assert from "node:assert/strict";
import { test } from "node:test";
import { buildQrMatrix, qrSvgPath } from "./qr-code.ts";

function assertFinderPattern(
  matrix: ReturnType<typeof buildQrMatrix>,
  top: number,
  left: number,
): void {
  for (let row = 0; row < 7; row += 1) {
    for (let col = 0; col < 7; col += 1) {
      const border = row === 0 || row === 6 || col === 0 || col === 6;
      const core = row >= 2 && row <= 4 && col >= 2 && col <= 4;
      assert.equal(
        matrix.isDark(top + row, left + col),
        border || core,
        `finder module (${row}, ${col})`,
      );
    }
  }
}

test("HELLO WORLD yields a version 1 code with finder and timing patterns", () => {
  const matrix = buildQrMatrix("HELLO WORLD");
  assert.equal(matrix.moduleCount, 21);
  assertFinderPattern(matrix, 0, 0);
  assertFinderPattern(matrix, 0, 14);
  assertFinderPattern(matrix, 14, 0);
  for (const offset of [8, 10, 12]) {
    assert.equal(matrix.isDark(6, offset), true, `timing row module ${offset}`);
    assert.equal(matrix.isDark(offset, 6), true, `timing column module ${offset}`);
    assert.equal(matrix.isDark(6, offset + 1), false);
    assert.equal(matrix.isDark(offset + 1, 6), false);
  }
});

test("non-ASCII content is encoded as UTF-8, not truncated per code unit", () => {
  assert.equal(buildQrMatrix("é".repeat(14)).moduleCount, 29);
  assert.equal(buildQrMatrix("a".repeat(14)).moduleCount, 21);
});

test("200 ASCII characters stay within a version 10 code", () => {
  assert.equal(buildQrMatrix("x".repeat(200)).moduleCount, 57);
});

test("the same content always produces the same matrix and path", () => {
  const first = buildQrMatrix("https://riprendiamoci.example/tessera");
  const second = buildQrMatrix("https://riprendiamoci.example/tessera");
  assert.equal(qrSvgPath(first), qrSvgPath(second));
  const other = buildQrMatrix("https://riprendiamoci.example/altrove");
  assert.notEqual(qrSvgPath(first), qrSvgPath(other));
});

test("multiline content with LF produces a distinct deterministic matrix", () => {
  const multiline = buildQrMatrix("Riga 1\nRiga 2\nSocietà");
  const singleLine = buildQrMatrix("Riga 1 Riga 2 Società");
  assert.ok(multiline.moduleCount >= 21);
  assert.notEqual(qrSvgPath(multiline), qrSvgPath(singleLine));
});

test("qrSvgPath merges horizontal runs of dark modules", () => {
  const matrix = {
    moduleCount: 3,
    isDark: (row: number, col: number) => (row === 0 ? col < 2 : row === 2),
  };
  assert.equal(qrSvgPath(matrix), "M0 0h2v1h-2zM0 2h3v1h-3z");
});
