import assert from "node:assert/strict";
import { test } from "node:test";
import { getCardName } from "./card-name.ts";

const base = { display_name: "Mario R.", first_name: null, last_name: null };

test("shows the display name unless both dedicated fields are filled", () => {
  assert.deepEqual(getCardName(base), { kind: "display", fullName: "Mario R." });
  assert.deepEqual(
    getCardName({ ...base, first_name: "Mario", last_name: null }),
    { kind: "display", fullName: "Mario R." },
  );
  assert.deepEqual(
    getCardName({ ...base, first_name: null, last_name: "Rossi" }),
    { kind: "display", fullName: "Mario R." },
  );
  assert.deepEqual(
    getCardName({ ...base, first_name: "   ", last_name: "Rossi" }),
    { kind: "display", fullName: "Mario R." },
  );
  assert.deepEqual(
    getCardName({ ...base, first_name: "Mario", last_name: "   " }),
    { kind: "display", fullName: "Mario R." },
  );
});

test("trims and joins both dedicated fields when present", () => {
  assert.deepEqual(
    getCardName({ ...base, first_name: " Mario ", last_name: "Rossi Neri" }),
    {
      kind: "split",
      firstName: "Mario",
      lastName: "Rossi Neri",
      fullName: "Mario Rossi Neri",
    },
  );
});
