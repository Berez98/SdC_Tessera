import { isRole } from "../supabase/roles.ts";
import type {
  ActionFailure,
  AdminPasswordChangeInput,
  CreateUserInput,
  PasswordChangeInput,
  UserField,
} from "./types.ts";

const PASSWORD_LENGTH_MESSAGE = "Usa una password di 8-128 caratteri.";
const CURRENT_PASSWORD_MESSAGE = "Inserisci la password attuale.";
const SAME_PASSWORD_MESSAGE = "La nuova password deve essere diversa da quella attuale.";
const CONFIRM_PASSWORD_MESSAGE = "Le due password non coincidono.";

function validEmail(value: string) {
  return value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function isAcceptablePassword(value: string) {
  return value.length >= 8 && value.length <= 128;
}

export function validateSignIn(email: unknown, password: unknown) {
  if (typeof email !== "string" || !validEmail(email.trim()) ||
    typeof password !== "string" || password.length === 0) {
    return { ok: false, code: "validation", message: "Inserisci email e password valide." } satisfies ActionFailure;
  }
  return { ok: true as const, email: email.trim(), password };
}

export function validateCreateUser(input: unknown):
  { ok: true; data: CreateUserInput } | ActionFailure {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    return { ok: false, code: "validation", message: "Dati utente non validi." };
  }
  const email = "email" in input && typeof input.email === "string" ? input.email.trim() : "";
  const password = "password" in input && typeof input.password === "string" ? input.password : "";
  const username = "username" in input && typeof input.username === "string" ? input.username : "";
  const displayName = "displayName" in input && typeof input.displayName === "string" ? input.displayName.trim() : "";
  const role = "role" in input ? input.role : undefined;
  const fieldErrors: Partial<Record<UserField, string>> = {};
  if (!validEmail(email)) fieldErrors.email = "Inserisci un'email valida (massimo 254 caratteri).";
  if (!isAcceptablePassword(password)) fieldErrors.password = PASSWORD_LENGTH_MESSAGE;
  if (!/^[a-z0-9_]{1,32}$/.test(username)) fieldErrors.username = "Usa 1-32 caratteri lowercase, numeri o underscore.";
  if (displayName.length < 1 || displayName.length > 100) fieldErrors.displayName = "Inserisci un nome di 1-100 caratteri.";
  if (!isRole(role)) fieldErrors.role = "Seleziona admin oppure user.";
  if (Object.keys(fieldErrors).length || !isRole(role)) {
    return { ok: false, code: "validation", message: "Controlla i campi indicati.", fieldErrors };
  }
  return { ok: true, data: { email, password, username, displayName, role } };
}

function readPasswordFields(
  input: unknown,
  requireCurrent: boolean,
): { ok: true; data: { currentPassword: string; newPassword: string } } | ActionFailure {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    return { ok: false, code: "validation", message: "Dati della password non validi." };
  }
  const currentPassword = "currentPassword" in input && typeof input.currentPassword === "string"
    ? input.currentPassword
    : "";
  const newPassword = "newPassword" in input && typeof input.newPassword === "string" ? input.newPassword : "";
  const confirmPassword = "confirmPassword" in input && typeof input.confirmPassword === "string"
    ? input.confirmPassword
    : "";
  const fieldErrors: Partial<Record<UserField, string>> = {};
  if (requireCurrent && currentPassword.length === 0) {
    fieldErrors.currentPassword = CURRENT_PASSWORD_MESSAGE;
  }
  if (!isAcceptablePassword(newPassword)) {
    fieldErrors.newPassword = PASSWORD_LENGTH_MESSAGE;
  } else if (requireCurrent && newPassword === currentPassword) {
    fieldErrors.newPassword = SAME_PASSWORD_MESSAGE;
  }
  if (confirmPassword !== newPassword) {
    fieldErrors.confirmPassword = CONFIRM_PASSWORD_MESSAGE;
  }
  if (Object.keys(fieldErrors).length) {
    return { ok: false, code: "validation", message: "Controlla i campi indicati.", fieldErrors };
  }
  return { ok: true, data: { currentPassword, newPassword } };
}

export function validatePasswordChange(input: unknown):
  { ok: true; data: PasswordChangeInput } | ActionFailure {
  const result = readPasswordFields(input, true);
  return result.ok
    ? { ok: true, data: { currentPassword: result.data.currentPassword, newPassword: result.data.newPassword } }
    : result;
}

export function validateAdminPasswordChange(input: unknown):
  { ok: true; data: AdminPasswordChangeInput } | ActionFailure {
  const result = readPasswordFields(input, false);
  return result.ok ? { ok: true, data: { newPassword: result.data.newPassword } } : result;
}
