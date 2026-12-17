import { isProfileTheme, type ProfileTheme } from "../profile-themes.ts";
import { isRole, type Role } from "../supabase/roles.ts";
import type {
  AdminProfileUpdateInput,
  ProfileAvatarInput,
  ProfileField,
  ProfileInputValidation,
  UpdateOwnProfileInput,
} from "./action-types.ts";

const DISPLAY_NAME_MAX_LENGTH = 100;
const BIO_MAX_LENGTH = 300;
const NAME_MAX_LENGTH = 60;
const QR_CONTENT_MAX_LENGTH = 200;
const QR_CONTENT_CONTROL_PATTERN = /[\u0000-\u0009\u000B-\u001F\u007F]/;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const AVATAR_FILE_SOURCE =
  "[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\\.webp";
const USERNAME_PATTERN = /^[a-z0-9_]{3,24}$/;
const USERNAME_STORAGE_PATTERN = /^[a-z0-9_]+$/;
const USERNAME_MESSAGE = "Usa 3-24 caratteri lowercase, numeri o underscore.";

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_PATTERN.test(value);
}

type FieldResult<T> =
  | { ok: true; value: T }
  | { ok: false; field: ProfileField; message: string };

function recordInput(input: unknown): input is Record<string, unknown> {
  return typeof input === "object" && input !== null && !Array.isArray(input);
}

function failed(
  results: Array<FieldResult<unknown>>,
  message = "Controlla i campi indicati.",
): ProfileInputValidation<never> {
  const fieldErrors: Partial<Record<ProfileField, string>> = {};
  for (const result of results) {
    if (!result.ok) fieldErrors[result.field] = result.message;
  }
  return { ok: false, message, fieldErrors };
}

function readDisplayName(value: unknown): FieldResult<string> {
  const displayName = typeof value === "string" ? value.trim() : "";
  if (displayName.length < 1 || displayName.length > DISPLAY_NAME_MAX_LENGTH) {
    return {
      ok: false,
      field: "displayName",
      message: "Inserisci un nome di 1-100 caratteri.",
    };
  }
  return { ok: true, value: displayName };
}

function readBio(value: unknown): FieldResult<string | null> {
  if (value === undefined || value === null) return { ok: true, value: null };
  if (typeof value !== "string") {
    return { ok: false, field: "bio", message: "Inserisci una bio valida." };
  }
  if (Array.from(value).length > BIO_MAX_LENGTH) {
    return {
      ok: false,
      field: "bio",
      message: "La bio puo avere al massimo 300 caratteri.",
    };
  }
  return { ok: true, value: value.trim() || null };
}

function readCardName(
  value: unknown,
  field: "firstName" | "lastName",
  noun: string,
): FieldResult<string | null> {
  if (value === undefined || value === null) return { ok: true, value: null };
  if (typeof value !== "string") {
    return { ok: false, field, message: `Inserisci un ${noun} valido.` };
  }
  const name = value.trim();
  if (Array.from(name).length > NAME_MAX_LENGTH) {
    return {
      ok: false,
      field,
      message: `Il ${noun} puo avere al massimo 60 caratteri.`,
    };
  }
  return { ok: true, value: name || null };
}

function readQrContent(value: unknown): FieldResult<string | null> {
  if (value === undefined || value === null) return { ok: true, value: null };
  if (typeof value !== "string") {
    return {
      ok: false,
      field: "qrContent",
      message: "Inserisci un contenuto QR valido.",
    };
  }
  const content = value.replace(/\r\n?/g, "\n").trim();
  if (QR_CONTENT_CONTROL_PATTERN.test(content)) {
    return {
      ok: false,
      field: "qrContent",
      message: "Il contenuto QR non puo contenere caratteri di controllo.",
    };
  }
  if (Array.from(content).length > QR_CONTENT_MAX_LENGTH) {
    return {
      ok: false,
      field: "qrContent",
      message: "Il contenuto QR puo avere al massimo 200 caratteri.",
    };
  }
  return { ok: true, value: content || null };
}

function readThemeColor(value: unknown): FieldResult<ProfileTheme> {
  if (!isProfileTheme(value)) {
    return {
      ok: false,
      field: "themeColor",
      message: "Seleziona uno dei temi disponibili.",
    };
  }
  return { ok: true, value };
}

function readAvatar(
  ownerId: string,
  removeAvatar: unknown,
  avatarPath: unknown,
  ownerMessage: string,
): FieldResult<ProfileAvatarInput> {
  const remove = removeAvatar === undefined ? false : removeAvatar;
  if (typeof remove !== "boolean") {
    return { ok: false, field: "avatarPath", message: "Valore non valido." };
  }

  let path: string | null = null;
  if (avatarPath !== undefined && avatarPath !== null) {
    if (typeof avatarPath !== "string") {
      return { ok: false, field: "avatarPath", message: "Seleziona un avatar valido." };
    }
    path = avatarPath.trim() || null;
  }

  if (remove && path) {
    return {
      ok: false,
      field: "avatarPath",
      message: "Scegli tra un nuovo avatar e la rimozione dell'avatar.",
    };
  }
  if (path && !(isUuid(ownerId) && new RegExp(`^${ownerId}/${AVATAR_FILE_SOURCE}$`, "i").test(path))) {
    return { ok: false, field: "avatarPath", message: ownerMessage };
  }
  return { ok: true, value: { avatarPath: path, removeAvatar: remove } };
}

function readUsername(value: unknown, currentUsername: string): FieldResult<string> {
  if (typeof value !== "string") {
    return { ok: false, field: "username", message: USERNAME_MESSAGE };
  }
  if (value === currentUsername && USERNAME_STORAGE_PATTERN.test(value)) {
    return { ok: true, value };
  }
  if (!USERNAME_PATTERN.test(value)) {
    return { ok: false, field: "username", message: USERNAME_MESSAGE };
  }
  return { ok: true, value };
}

function readRole(value: unknown): FieldResult<Role> {
  if (!isRole(value)) {
    return { ok: false, field: "role", message: "Seleziona admin oppure user." };
  }
  return { ok: true, value };
}

export function validateUpdateOwnProfile(
  input: unknown,
  ownerId: string,
): ProfileInputValidation<UpdateOwnProfileInput> {
  if (!recordInput(input)) {
    return { ok: false, message: "I dati del profilo non sono validi." };
  }

  const displayName = readDisplayName(input.displayName);
  const firstName = readCardName(input.firstName, "firstName", "nome");
  const lastName = readCardName(input.lastName, "lastName", "cognome");
  const bio = readBio(input.bio);
  const themeColor = readThemeColor(input.themeColor);
  const avatar = readAvatar(
    ownerId,
    input.removeAvatar,
    input.avatarPath,
    "Carica l'avatar nel tuo spazio personale.",
  );
  if (!displayName.ok || !firstName.ok || !lastName.ok || !bio.ok || !themeColor.ok || !avatar.ok) {
    return failed([displayName, firstName, lastName, bio, themeColor, avatar]);
  }
  return {
    ok: true,
    data: {
      displayName: displayName.value,
      firstName: firstName.value,
      lastName: lastName.value,
      bio: bio.value,
      themeColor: themeColor.value,
      avatarPath: avatar.value.avatarPath,
      removeAvatar: avatar.value.removeAvatar,
    },
  };
}

export function validateAdminProfileUpdate(
  input: unknown,
  target: { id: string; username: string },
): ProfileInputValidation<AdminProfileUpdateInput> {
  if (!recordInput(input)) {
    return { ok: false, message: "I dati dell'utente non sono validi." };
  }
  if (!isUuid(target.id)) {
    return { ok: false, message: "L'utente selezionato non e valido." };
  }

  const displayName = readDisplayName(input.displayName);
  const username = readUsername(input.username, target.username);
  const firstName = readCardName(input.firstName, "firstName", "nome");
  const lastName = readCardName(input.lastName, "lastName", "cognome");
  const bio = readBio(input.bio);
  const themeColor = readThemeColor(input.themeColor);
  const role = readRole(input.role);
  const qrContent = readQrContent(input.qrContent);
  const avatar = readAvatar(
    target.id,
    input.removeAvatar,
    input.avatarPath,
    "L'avatar deve stare nella cartella dell'utente selezionato.",
  );
  if (
    !displayName.ok
    || !username.ok
    || !firstName.ok
    || !lastName.ok
    || !bio.ok
    || !themeColor.ok
    || !role.ok
    || !qrContent.ok
    || !avatar.ok
  ) {
    return failed([
      displayName,
      username,
      firstName,
      lastName,
      bio,
      themeColor,
      role,
      qrContent,
      avatar,
    ]);
  }
  return {
    ok: true,
    data: {
      displayName: displayName.value,
      username: username.value,
      firstName: firstName.value,
      lastName: lastName.value,
      bio: bio.value,
      themeColor: themeColor.value,
      role: role.value,
      qrContent: qrContent.value,
      avatarPath: avatar.value.avatarPath,
      removeAvatar: avatar.value.removeAvatar,
    },
  };
}
