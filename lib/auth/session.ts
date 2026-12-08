import "server-only";

import { isAuthSessionMissingError, type User } from "@supabase/supabase-js";
import { cache } from "react";
import { createClient } from "../supabase/server.ts";
import { isRole, type Role } from "../supabase/roles.ts";
import type { Tables } from "../supabase/database.types";
import type { ActionFailure } from "./types.ts";

export type Profile = Omit<Tables<"profiles">, "role"> & { role: Role };
export type ProfileResult = { ok: true; user: User; profile: Profile } | ActionFailure;

export const getCurrentProfile = cache(async (): Promise<ProfileResult> => {
  const client = await createClient();
  const { data: { user }, error } = await client.auth.getUser();
  if (error && !isAuthSessionMissingError(error)) {
    console.error("Identity verification failed", { code: error.code, status: error.status });
    return { ok: false, code: "auth", message: "Impossibile verificare la sessione. Riprova." };
  }
  if (!user) {
    return { ok: false, code: "unauthenticated", message: "Accedi per continuare." };
  }
  const { data: profile, error: profileError } = await client
    .from("profiles").select("*").eq("id", user.id).maybeSingle();
  if (profileError) {
    console.error("Profile lookup failed", { code: profileError.code });
    return { ok: false, code: "database", message: "Impossibile caricare il profilo. Riprova." };
  }
  if (!profile) {
    return { ok: false, code: "profile_missing", message: "Profilo non configurato. Contatta un amministratore." };
  }
  if (!isRole(profile.role)) {
    console.error("Profile contains an invalid role", { userId: user.id });
    return { ok: false, code: "database", message: "Il profilo non e valido. Contatta un amministratore." };
  }
  return { ok: true, user, profile: { ...profile, role: profile.role } };
});

export async function requireAdmin(): Promise<ProfileResult> {
  const result = await getCurrentProfile();
  if (!result.ok) return result;
  if (result.profile.role !== "admin") {
    return { ok: false, code: "forbidden", message: "Accesso riservato agli amministratori." };
  }
  return result;
}
