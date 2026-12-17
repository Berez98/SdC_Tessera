import assert from "node:assert/strict";
import { test } from "node:test";
import {
  isUuid,
  validateAdminProfileUpdate,
  validateUpdateOwnProfile,
} from "./validation.ts";

const ownerId = "00000000-0000-4000-8000-0000000000aa";
const otherId = "00000000-0000-4000-8000-0000000000bb";
const avatarPath = (owner = ownerId) =>
  `${owner}/00000000-0000-4000-8000-0000000000cc.webp`;
const ownInput = {
  displayName: "Member",
  firstName: null,
  lastName: null,
  bio: null,
  themeColor: "slate",
  avatarPath: null,
  removeAvatar: false,
};
const adminInput = { ...ownInput, username: "new_member", role: "user", qrContent: null };
const target = { id: ownerId, username: "old_member" };

function fieldError(
  result: { ok: boolean; fieldErrors?: Record<string, string | undefined> },
  field: string,
): string {
  assert.equal(result.ok, false);
  if (result.ok) throw new Error(`expected a ${field} error`);
  const message = result.fieldErrors?.[field];
  assert.ok(message, `expected a ${field} error`);
  return message;
}

test("accepts a valid own profile, trims text and keeps the avatar when none is supplied", () => {
  assert.deepEqual(
    validateUpdateOwnProfile(
      { ...ownInput, displayName: "  Member  ", bio: "  Bio  ", firstName: " Mario ", lastName: " Rossi " },
      ownerId,
    ),
    {
      ok: true,
      data: {
        displayName: "Member",
        firstName: "Mario",
        lastName: "Rossi",
        bio: "Bio",
        themeColor: "slate",
        avatarPath: null,
        removeAvatar: false,
      },
    },
  );
  assert.deepEqual(
    validateUpdateOwnProfile({ ...ownInput, avatarPath: avatarPath() }, ownerId),
    { ok: true, data: { ...ownInput, avatarPath: avatarPath() } },
  );
  assert.deepEqual(
    validateUpdateOwnProfile({ ...ownInput, removeAvatar: true }, ownerId),
    { ok: true, data: { ...ownInput, avatarPath: null, removeAvatar: true } },
  );
  assert.deepEqual(
    validateUpdateOwnProfile({ displayName: "Member", themeColor: "rose" }, ownerId),
    {
      ok: true,
      data: {
        displayName: "Member",
        firstName: null,
        lastName: null,
        bio: null,
        themeColor: "rose",
        avatarPath: null,
        removeAvatar: false,
      },
    },
  );
});

test("first and last name are optional, trimmed and limited to 60 code points", () => {
  for (const firstName of [undefined, null, "", "   "]) {
    const result = validateUpdateOwnProfile({ ...ownInput, firstName }, ownerId);
    assert.equal(result.ok, true);
    if (result.ok) assert.equal(result.data.firstName, null);
  }
  for (const firstName of ["x".repeat(60), `   ${"x".repeat(60)}`]) {
    assert.equal(validateUpdateOwnProfile({ ...ownInput, firstName }, ownerId).ok, true);
  }
  for (const firstName of ["x".repeat(61), "\u{1F600}".repeat(61), 42, {}]) {
    assert.match(
      fieldError(validateUpdateOwnProfile({ ...ownInput, firstName }, ownerId), "firstName"),
      /60 caratteri|un nome valido/,
    );
  }
  fieldError(validateUpdateOwnProfile({ ...ownInput, lastName: "x".repeat(61) }, ownerId), "lastName");
  assert.match(
    fieldError(validateUpdateOwnProfile({ ...ownInput, lastName: 42 }, ownerId), "lastName"),
    /un cognome valido/,
  );
});

test("QR content is optional, supports multiline LF text and is limited to 200 code points", () => {
  for (const qrContent of [undefined, null, "", "   ", "\n", " \r\n "]) {
    const result = validateAdminProfileUpdate({ ...adminInput, qrContent }, target);
    assert.equal(result.ok, true);
    if (result.ok) assert.equal(result.data.qrContent, null);
  }
  const trimmed = validateAdminProfileUpdate(
    { ...adminInput, qrContent: "  https://riprendiamoci.example/tessera  " },
    target,
  );
  assert.equal(trimmed.ok, true);
  if (trimmed.ok) {
    assert.equal(trimmed.data.qrContent, "https://riprendiamoci.example/tessera");
  }
  const multiline = validateAdminProfileUpdate(
    { ...adminInput, qrContent: "  riga1\r\nriga2\rriga3\n  " },
    target,
  );
  assert.equal(multiline.ok, true);
  if (multiline.ok) {
    assert.equal(multiline.data.qrContent, "riga1\nriga2\nriga3");
  }
  for (const qrContent of ["x".repeat(200), "\u{1F600}".repeat(200), `${"x".repeat(99)}\n${"y".repeat(100)}`]) {
    assert.equal(validateAdminProfileUpdate({ ...adminInput, qrContent }, target).ok, true);
  }
  for (const qrContent of [
    "x".repeat(201),
    "colonna\ttab",
    "fine\u007F",
    42,
    {},
  ]) {
    assert.match(
      fieldError(validateAdminProfileUpdate({ ...adminInput, qrContent }, target), "qrContent"),
      /200 caratteri|caratteri di controllo|contenuto QR valido/,
    );
  }
});

test("display name must hold 1-100 characters after trim", () => {
  for (const displayName of ["x", "x".repeat(100), ` ${"x".repeat(100)} `]) {
    assert.equal(validateUpdateOwnProfile({ ...ownInput, displayName }, ownerId).ok, true);
  }
  for (const displayName of ["", "   ", "x".repeat(101), undefined, null, 42, {}]) {
    fieldError(validateUpdateOwnProfile({ ...ownInput, displayName }, ownerId), "displayName");
  }
});

test("bio is optional, counts code points and turns blanks into null", () => {
  for (const bio of [undefined, null, "", "   "]) {
    const result = validateUpdateOwnProfile({ ...ownInput, bio }, ownerId);
    assert.equal(result.ok, true);
    if (result.ok) assert.equal(result.data.bio, null);
  }
  for (const bio of ["x".repeat(300), "\u{1F600}".repeat(300)]) {
    assert.equal(validateUpdateOwnProfile({ ...ownInput, bio }, ownerId).ok, true);
  }
  for (const bio of ["x".repeat(301), "\u{1F600}".repeat(301), 42, {}]) {
    assert.match(fieldError(validateUpdateOwnProfile({ ...ownInput, bio }, ownerId), "bio"), /300 caratteri|bio valida/);
  }
});

test("theme must be one of the six documented values", () => {
  for (const themeColor of ["slate", "indigo", "emerald", "rose", "amber", "violet"]) {
    assert.equal(validateUpdateOwnProfile({ ...ownInput, themeColor }, ownerId).ok, true);
  }
  for (const themeColor of ["teal", "Slate", "", undefined, null, 1]) {
    fieldError(validateUpdateOwnProfile({ ...ownInput, themeColor }, ownerId), "themeColor");
  }
});

test("avatar path must be a fresh webp inside the owner folder", () => {
  for (const path of [avatarPath(), ` ${avatarPath()} `]) {
    assert.equal(validateUpdateOwnProfile({ ...ownInput, avatarPath: path }, ownerId).ok, true);
  }
  for (const path of [
    avatarPath(otherId),
    `${ownerId}/../${avatarPath()}`,
    `/${avatarPath()}`,
    `${avatarPath()}?x=1`,
    `${ownerId}/00000000-0000-4000-8000-0000000000cc.png`,
    `${ownerId}/00000000-0000-1000-8000-0000000000cc.webp`,
    `${ownerId}//00000000-0000-4000-8000-0000000000cc.webp`,
    `${ownerId}`,
    "avatar.webp",
    42,
    {},
  ]) {
    fieldError(validateUpdateOwnProfile({ ...ownInput, avatarPath: path }, ownerId), "avatarPath");
  }
  assert.match(
    fieldError(validateUpdateOwnProfile({ ...ownInput, avatarPath: `${ownerId}/not-a-uuid.webp` }, ownerId), "avatarPath"),
    /spazio personale/,
  );
  assert.equal(
    validateUpdateOwnProfile({ ...ownInput, avatarPath: avatarPath() }, "not-a-uuid").ok,
    false,
  );
});

test("removal and replacement are mutually exclusive and strictly boolean", () => {
  fieldError(validateUpdateOwnProfile({ ...ownInput, avatarPath: avatarPath(), removeAvatar: true }, ownerId), "avatarPath");
  fieldError(validateUpdateOwnProfile({ ...ownInput, removeAvatar: "yes" }, ownerId), "avatarPath");
  fieldError(validateUpdateOwnProfile({ ...ownInput, removeAvatar: 1 }, ownerId), "avatarPath");
  assert.equal(validateUpdateOwnProfile({ ...ownInput, removeAvatar: false }, ownerId).ok, true);
});

test("admin username uses 3-24 for new values and accepts an unchanged stored one", () => {
  for (const username of ["abc", "a_b_2", "x".repeat(24)]) {
    assert.equal(validateAdminProfileUpdate({ ...adminInput, username }, target).ok, true);
  }
  for (const username of ["ab", "x".repeat(25), "Abc", "ab-c", "abc ", " abc", "", "àbc", 42, undefined]) {
    assert.match(
      fieldError(validateAdminProfileUpdate({ ...adminInput, username }, target), "username"),
      /3-24 caratteri/,
    );
  }
  for (const username of ["ab", "x".repeat(30), "a"]) {
    assert.equal(
      validateAdminProfileUpdate({ ...adminInput, username }, { id: ownerId, username }).ok,
      true,
    );
  }
  fieldError(
    validateAdminProfileUpdate({ ...adminInput, username: "old member" }, { id: ownerId, username: "old member" }),
    "username",
  );
});

test("admin role, target and input shape are validated", () => {
  for (const role of ["admin", "user"]) {
    assert.equal(validateAdminProfileUpdate({ ...adminInput, role }, target).ok, true);
  }
  fieldError(validateAdminProfileUpdate({ ...adminInput, role: "owner" }, target), "role");
  fieldError(
    validateAdminProfileUpdate({ ...adminInput, avatarPath: avatarPath(otherId) }, target),
    "avatarPath",
  );
  assert.equal(validateAdminProfileUpdate({ ...adminInput, avatarPath: avatarPath() }, target).ok, true);
  assert.deepEqual(validateAdminProfileUpdate({ ...adminInput }, { id: "nope", username: "x" }), {
    ok: false,
    message: "L'utente selezionato non e valido.",
  });
  assert.deepEqual(validateAdminProfileUpdate(null, target), {
    ok: false,
    message: "I dati dell'utente non sono validi.",
  });
  assert.deepEqual(validateUpdateOwnProfile([], ownerId), {
    ok: false,
    message: "I dati del profilo non sono validi.",
  });
});

test("reports every failing field at once", () => {
  const result = validateAdminProfileUpdate(
    {
      displayName: "",
      username: "AB",
      firstName: "x".repeat(61),
      lastName: "x".repeat(61),
      bio: "x".repeat(301),
      themeColor: "teal",
      role: "owner",
      qrContent: "colonna\ttab",
      avatarPath: "/abs.webp",
    },
    target,
  );
  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.deepEqual(
      Object.keys(result.fieldErrors ?? {}).sort(),
      [
        "avatarPath", "bio", "displayName", "firstName", "lastName",
        "qrContent", "role", "themeColor", "username",
      ],
    );
  }
});

test("UUID guard accepts versioned identifiers only", () => {
  assert.equal(isUuid(ownerId), true);
  assert.equal(isUuid(ownerId.toUpperCase()), true);
  for (const value of ["", "nope", 42, null, undefined, "{}"]) {
    assert.equal(isUuid(value), false);
  }
});
