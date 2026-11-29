"use server";

import { redirect } from "next/navigation.js";
import { createClient } from "../../lib/supabase/server.ts";
import { validateSignIn } from "../../lib/auth/validation.ts";
import type { ActionFailure, FormState } from "../../lib/auth/types.ts";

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
