import { isRole } from "../supabase/roles.ts";
import type { ActionFailure, CreateUserInput, UserField } from "./types.ts";

function validEmail(value: string) {
  return value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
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
  if (password.length < 8 || password.length > 128) fieldErrors.password = "Usa una password di 8-128 caratteri.";
  if (!/^[a-z0-9_]{1,32}$/.test(username)) fieldErrors.username = "Usa 1-32 caratteri lowercase, numeri o underscore.";
  if (displayName.length < 1 || displayName.length > 100) fieldErrors.displayName = "Inserisci un nome di 1-100 caratteri.";
  if (!isRole(role)) fieldErrors.role = "Seleziona admin oppure user.";
  if (Object.keys(fieldErrors).length || !isRole(role)) {
    return { ok: false, code: "validation", message: "Controlla i campi indicati.", fieldErrors };
  }
  return { ok: true, data: { email, password, username, displayName, role } };
}
