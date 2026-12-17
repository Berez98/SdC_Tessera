"use server";

import { redirect } from "next/navigation.js";
import { getCurrentProfile } from "../../lib/auth/session.ts";
import { createClient } from "../../lib/supabase/server.ts";
import { validatePasswordChange, validateSignIn } from "../../lib/auth/validation.ts";
import type { ActionFailure, FormState } from "../../lib/auth/types.ts";

const VERIFY_FAILURE_MESSAGE = "Impossibile verificare la password attuale. Riprova.";
const RATE_LIMIT_MESSAGE = "Troppi tentativi: riprova tra qualche minuto.";
const WRONG_CURRENT_PASSWORD_MESSAGE = "Password attuale non corretta.";
const NEW_PASSWORD_MESSAGE = "La nuova password non soddisfa i requisiti di sicurezza. Scegli un'altra password.";
const REAUTHENTICATION_MESSAGE = "Esci, rientra e riprova a cambiare la password.";
const EXPIRED_SESSION_MESSAGE = "Sessione scaduta. Accedi di nuovo.";
const UPDATE_FAILURE_MESSAGE = "Impossibile aggiornare la password. Riprova.";

export async function signIn(email: unknown, password: unknown): Promise<ActionFailure> {
  const input = validateSignIn(email, password);
  if (!input.ok) return input;
  const client = await createClient("read-write");
  const { error } = await client.auth.signInWithPassword({
    email: input.email, password: input.password,
  });
  if (error) {
    console.error("Sign in failed", { code: error.code, status: error.status });
    return { ok: false, code: "auth", message: "Accesso non riuscito. Controlla email e password o riprova." };
  }
  redirect("/");
}

export async function signOut(): Promise<ActionFailure> {
  const client = await createClient("read-write");
  const { error } = await client.auth.signOut({ scope: "local" });
  if (error) {
    console.error("Sign out failed", { code: error.code, status: error.status });
    return { ok: false, code: "auth", message: "Disconnessione non riuscita. Riprova." };
  }
  redirect("/login");
}

export async function submitSignIn(_state: FormState, form: FormData): Promise<FormState> {
  return signIn(form.get("email"), form.get("password"));
}

export async function submitSignOut(_state: FormState): Promise<FormState> {
  return signOut();
}

export async function changeOwnPassword(input: unknown): Promise<ActionFailure | { ok: true; message: string }> {
  const authorization = await getCurrentProfile();
  if (!authorization.ok) return authorization;
  const validation = validatePasswordChange(input);
  if (!validation.ok) return validation;
  const email = authorization.user.email;
  if (!email) {
    console.error("Password change refused for an account without email", { userId: authorization.user.id });
    return { ok: false, code: "auth", message: VERIFY_FAILURE_MESSAGE };
  }
  const client = await createClient("read-write");
  const { data, error } = await client.auth.signInWithPassword({
    email, password: validation.data.currentPassword,
  });
  if (error) {
    console.error("Password change verification failed", {
      code: error.code, status: error.status, userId: authorization.user.id,
    });
    if (error.code === "invalid_credentials") {
      return {
        ok: false, code: "auth", message: WRONG_CURRENT_PASSWORD_MESSAGE,
        fieldErrors: { currentPassword: WRONG_CURRENT_PASSWORD_MESSAGE },
      };
    }
    if (error.code === "over_request_rate_limit") {
      return { ok: false, code: "auth", message: RATE_LIMIT_MESSAGE };
    }
    return { ok: false, code: "auth", message: VERIFY_FAILURE_MESSAGE };
  }
  if (!data.user || data.user.id !== authorization.user.id) {
    console.error("Password change verification returned another user", { userId: authorization.user.id });
    return { ok: false, code: "auth", message: VERIFY_FAILURE_MESSAGE };
  }
  const { error: updateError } = await client.auth.updateUser({
    password: validation.data.newPassword,
    current_password: validation.data.currentPassword,
  });
  if (updateError) {
    console.error("Password update failed", {
      code: updateError.code, status: updateError.status, userId: authorization.user.id,
    });
    if (updateError.code === "same_password" || updateError.code === "weak_password"
      || updateError.code === "validation_failed") {
      return {
        ok: false, code: "validation", message: NEW_PASSWORD_MESSAGE,
        fieldErrors: { newPassword: NEW_PASSWORD_MESSAGE },
      };
    }
    if (updateError.code === "reauthentication_needed") {
      return { ok: false, code: "auth", message: REAUTHENTICATION_MESSAGE };
    }
    if (updateError.code === "session_not_found" || updateError.code === "session_expired") {
      return { ok: false, code: "unauthenticated", message: EXPIRED_SESSION_MESSAGE };
    }
    return { ok: false, code: "auth", message: UPDATE_FAILURE_MESSAGE };
  }
  return { ok: true, message: "Password aggiornata." };
}
