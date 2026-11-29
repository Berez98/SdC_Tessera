"use server";

import { revalidatePath } from "next/cache.js";
import { requireAdmin } from "../../lib/auth/session.ts";
import { validateCreateUser } from "../../lib/auth/validation.ts";
import { createAdminClient } from "../../lib/supabase/admin.ts";
import type { ActionFailure, FormState } from "../../lib/auth/types.ts";

export async function createUserAsAdmin(input: unknown):
  Promise<ActionFailure | { ok: true; message: string; userId: string }> {
  const authorization = await requireAdmin();
  if (!authorization.ok) return authorization;
  const validation = validateCreateUser(input);
  if (!validation.ok) return validation;
  const { email, password, username, displayName, role } = validation.data;
  const admin = createAdminClient();
  const { data, error } = await admin.auth.admin.createUser({
    email, password, email_confirm: true,
  });
  if (error || !data.user) {
    console.error("Auth user creation failed", { code: error?.code ?? "missing_user" });
    return {
      ok: false, code: "auth",
      message: error?.code === "email_exists" || error?.code === "user_already_exists"
        ? "Email gia utilizzata." : "Impossibile creare l'account. Riprova.",
    };
  }

  const { error: profileError } = await admin.from("profiles").insert({
    id: data.user.id, username, display_name: displayName, role,
  });
  if (profileError) {
    console.error("Profile insertion failed", { code: profileError.code, userId: data.user.id });
    const { error: rollbackError } = await admin.auth.admin.deleteUser(data.user.id);
    if (rollbackError) {
      console.error("Auth user rollback failed", { code: rollbackError.code, userId: data.user.id });
      return {
        ok: false, code: "rollback",
        message: "Creazione incompleta. Verificare i log server e riconciliare l'account.",
      };
    }
    return {
      ok: false, code: "database", message: profileError.code === "23505"
        ? "Username gia utilizzato." : "Creazione annullata: impossibile salvare il profilo.",
      ...(profileError.code === "23505" ? { fieldErrors: { username: "Username gia utilizzato." } } : {}),
    };
  }
  revalidatePath("/admin/users");
  return { ok: true, message: "Utente creato.", userId: data.user.id };
}

export async function submitCreateUser(_state: FormState, form: FormData): Promise<FormState> {
  return createUserAsAdmin({
    email: form.get("email"), password: form.get("password"),
    username: form.get("username"), displayName: form.get("displayName"),
    role: form.get("role"),
  });
}
