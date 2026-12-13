"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache.js";
import { requireAdmin } from "../../lib/auth/session.ts";
import { validateAdminPasswordChange, validateCreateUser } from "../../lib/auth/validation.ts";
import type { ProfileActionResult } from "../../lib/profile/action-types.ts";
import {
  discardUploadedAvatar,
  removeReplacedAvatar,
  verifyAvatarObject,
} from "../../lib/profile/avatar-storage.ts";
import { profileFailureFrom } from "../../lib/profile/queries.ts";
import { isUuid, validateAdminProfileUpdate } from "../../lib/profile/validation.ts";
import { createAdminClient } from "../../lib/supabase/admin.ts";
import { isRole } from "../../lib/supabase/roles.ts";
import { createClient } from "../../lib/supabase/server.ts";
import type { TablesUpdate } from "../../lib/supabase/database.types.ts";
import type { ActionFailure, FormState } from "../../lib/auth/types.ts";

const DATABASE_FAILURE_MESSAGE = "Impossibile salvare il profilo. Riprova.";
const ROLLBACK_FAILURE_MESSAGE =
  "Il profilo non e stato aggiornato e il nuovo avatar non e stato rimosso: richiede intervento.";
const NEW_PASSWORD_MESSAGE = "La nuova password non soddisfa i requisiti di sicurezza. Scegli un'altra password.";
const UPDATE_FAILURE_MESSAGE = "Impossibile aggiornare la password. Riprova.";
const AUTH_ACCOUNT_MISSING_MESSAGE = "L'account di accesso di questo utente non esiste piu.";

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

export async function updateUserProfileAsAdmin(
  targetUserId: unknown,
  input: unknown,
): Promise<ProfileActionResult> {
  const authorization = await requireAdmin();
  if (!authorization.ok) return profileFailureFrom(authorization);
  if (!isUuid(targetUserId)) {
    return { ok: false, code: "validation", message: "L'utente selezionato non e valido." };
  }

  const client = await createClient("read-write");
  const { data: target, error: targetError } = await client
    .from("profiles")
    .select("id, username, role, avatar_path")
    .eq("id", targetUserId)
    .maybeSingle();
  if (targetError) {
    console.error("Admin profile lookup failed", { code: targetError.code, targetUserId });
    return { ok: false, code: "database", message: DATABASE_FAILURE_MESSAGE };
  }
  if (!target) {
    return { ok: false, code: "not_found", message: "L'utente non esiste piu." };
  }
  if (!isRole(target.role)) {
    console.error("Admin profile lookup found an invalid role", { targetUserId });
    return { ok: false, code: "database", message: "Il profilo dell'utente non e valido." };
  }

  const validation = validateAdminProfileUpdate(input, {
    id: target.id,
    username: target.username,
  });
  if (!validation.ok) {
    return {
      ok: false,
      code: "validation",
      message: validation.message,
      fieldErrors: validation.fieldErrors,
    };
  }
  const { displayName, username, firstName, lastName, bio, themeColor, role, qrContent, avatarPath, removeAvatar } = validation.data;

  if (target.id === authorization.user.id && target.role === "admin" && role === "user") {
    const { data: otherAdmins, error: adminError } = await client
      .from("profiles")
      .select("id")
      .eq("role", "admin")
      .neq("id", authorization.user.id)
      .limit(1);
    if (adminError || !otherAdmins) {
      console.error("Admin count failed", { code: adminError?.code ?? "missing_data" });
      return {
        ok: false,
        code: "database",
        message: "Impossibile verificare gli amministratori. Riprova.",
      };
    }
    if (otherAdmins.length === 0) {
      return {
        ok: false,
        code: "last_admin",
        message: "Sei l'unico amministratore: promuovi un altro utente prima di rimuovere il tuo ruolo.",
        fieldErrors: { role: "Serve almeno un altro amministratore." },
      };
    }
  }

  if (avatarPath) {
    const verified = await verifyAvatarObject(client, target.id, avatarPath);
    if (!verified.ok) return verified;
  }

  const update: TablesUpdate<"profiles"> = {
    display_name: displayName,
    first_name: firstName,
    last_name: lastName,
    username,
    bio,
    theme_color: themeColor,
    role,
    qr_content: qrContent,
  };
  const storedPath = avatarPath ?? (removeAvatar ? null : target.avatar_path);
  if (avatarPath || removeAvatar) update.avatar_path = avatarPath;

  const { data, error } = await client
    .from("profiles")
    .update(update)
    .eq("id", target.id)
    .select("id, username, avatar_path")
    .maybeSingle();
  if (error || !data) {
    console.error("Admin profile update failed", {
      code: error?.code ?? "missing_row",
      targetUserId,
    });
    if (
      avatarPath
      && avatarPath !== target.avatar_path
      && !(await discardUploadedAvatar(client, avatarPath))
    ) {
      console.error("Profile avatar rollback failed", { targetUserId, path: avatarPath });
      return { ok: false, code: "rollback", message: ROLLBACK_FAILURE_MESSAGE };
    }
    if (error?.code === "23505") {
      return {
        ok: false,
        code: "validation",
        message: "Username gia utilizzato.",
        fieldErrors: { username: "Username gia utilizzato." },
      };
    }
    if (error?.code === "23514" || error?.code === "42501") {
      return { ok: false, code: "validation", message: "I dati inviati non sono validi." };
    }
    return error
      ? { ok: false, code: "database", message: DATABASE_FAILURE_MESSAGE }
      : { ok: false, code: "not_found", message: "L'utente non esiste piu." };
  }

  revalidatePath("/");
  revalidatePath("/admin/users");
  revalidatePath(`/admin/users/${target.id}/edit`);
  revalidatePath(`/u/${target.username}`);
  if (username !== target.username) revalidatePath(`/u/${username}`);

  const removal = await removeReplacedAvatar(
    client,
    target.id,
    target.avatar_path,
    storedPath,
    randomUUID(),
  );
  if (!removal.ok) {
    return {
      ok: false,
      code: "partial",
      message: removal.message,
      pendingPaths: removal.pendingPaths,
    };
  }
  return { ok: true, message: "Profilo aggiornato.", removedPreviousAvatar: removal.removed };
}

export async function updateUserPasswordAsAdmin(
  targetUserId: unknown,
  input: unknown,
): Promise<ActionFailure | { ok: true; message: string }> {
  const authorization = await requireAdmin();
  if (!authorization.ok) return authorization;
  if (!isUuid(targetUserId)) {
    return { ok: false, code: "validation", message: "L'utente selezionato non e valido." };
  }
  const validation = validateAdminPasswordChange(input);
  if (!validation.ok) return validation;
  const client = await createClient("read-only");
  const { data: target, error: targetError } = await client
    .from("profiles")
    .select("id")
    .eq("id", targetUserId)
    .maybeSingle();
  if (targetError) {
    console.error("Admin password target lookup failed", { code: targetError.code, targetUserId });
    return { ok: false, code: "database", message: DATABASE_FAILURE_MESSAGE };
  }
  if (!target) {
    return { ok: false, code: "not_found", message: "L'utente non esiste piu." };
  }
  const admin = createAdminClient();
  const { error } = await admin.auth.admin.updateUserById(
    target.id,
    { password: validation.data.newPassword },
  );
  if (error) {
    console.error("Admin password update failed", { code: error.code, status: error.status, targetUserId });
    if (error.code === "user_not_found") {
      return { ok: false, code: "not_found", message: AUTH_ACCOUNT_MISSING_MESSAGE };
    }
    if (error.code === "weak_password" || error.code === "validation_failed") {
      return {
        ok: false, code: "validation", message: NEW_PASSWORD_MESSAGE,
        fieldErrors: { newPassword: NEW_PASSWORD_MESSAGE },
      };
    }
    return { ok: false, code: "auth", message: UPDATE_FAILURE_MESSAGE };
  }
  return { ok: true, message: "Password aggiornata." };
}

export async function submitCreateUser(_state: FormState, form: FormData): Promise<FormState> {
  return createUserAsAdmin({
    email: form.get("email"), password: form.get("password"),
    username: form.get("username"), displayName: form.get("displayName"),
    role: form.get("role"),
  });
}
