"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache.js";
import { getCurrentProfile } from "../../lib/auth/session.ts";
import type { ProfileActionResult } from "../../lib/profile/action-types.ts";
import {
  discardUploadedAvatar,
  removeReplacedAvatar,
  verifyAvatarObject,
} from "../../lib/profile/avatar-storage.ts";
import { profileFailureFrom } from "../../lib/profile/queries.ts";
import { validateUpdateOwnProfile } from "../../lib/profile/validation.ts";
import { createClient } from "../../lib/supabase/server.ts";
import type { TablesUpdate } from "../../lib/supabase/database.types.ts";

const DATABASE_FAILURE_MESSAGE = "Impossibile salvare il profilo. Riprova.";
const ROLLBACK_FAILURE_MESSAGE =
  "Il profilo non e stato aggiornato e il nuovo avatar non e stato rimosso: richiede intervento.";

export async function updateOwnProfile(input: unknown): Promise<ProfileActionResult> {
  const authorization = await getCurrentProfile();
  if (!authorization.ok) return profileFailureFrom(authorization);

  const validation = validateUpdateOwnProfile(input, authorization.user.id);
  if (!validation.ok) {
    return {
      ok: false,
      code: "validation",
      message: validation.message,
      fieldErrors: validation.fieldErrors,
    };
  }

  const { displayName, firstName, lastName, bio, themeColor, avatarPath, removeAvatar } = validation.data;
  const userId = authorization.user.id;
  const client = await createClient("read-write");

  const { data: current, error: lookupError } = await client
    .from("profiles")
    .select("id, avatar_path")
    .eq("id", userId)
    .maybeSingle();
  if (lookupError || !current) {
    console.error("Profile update lookup failed", {
      code: lookupError?.code ?? "missing_profile",
      userId,
    });
    return lookupError
      ? { ok: false, code: "database", message: DATABASE_FAILURE_MESSAGE }
      : { ok: false, code: "not_found", message: "Il profilo non esiste piu." };
  }
  const previousPath = current.avatar_path;

  if (avatarPath) {
    const verified = await verifyAvatarObject(client, userId, avatarPath);
    if (!verified.ok) return verified;
  }

  const update: TablesUpdate<"profiles"> = {
    display_name: displayName,
    first_name: firstName,
    last_name: lastName,
    bio,
    theme_color: themeColor,
  };
  const storedPath = avatarPath ?? (removeAvatar ? null : previousPath);
  if (avatarPath || removeAvatar) update.avatar_path = avatarPath;

  const { data, error } = await client
    .from("profiles")
    .update(update)
    .eq("id", userId)
    .select("id, avatar_path")
    .maybeSingle();
  if (error || !data) {
    console.error("Profile update failed", { code: error?.code ?? "missing_row", userId });
    if (avatarPath && avatarPath !== previousPath && !(await discardUploadedAvatar(client, avatarPath))) {
      console.error("Profile avatar rollback failed", { userId, path: avatarPath });
      return { ok: false, code: "rollback", message: ROLLBACK_FAILURE_MESSAGE };
    }
    if (error?.code === "23514" || error?.code === "42501") {
      return { ok: false, code: "validation", message: "I dati inviati non sono validi." };
    }
    return error
      ? { ok: false, code: "database", message: DATABASE_FAILURE_MESSAGE }
      : { ok: false, code: "not_found", message: "Il profilo non esiste piu." };
  }

  revalidatePath("/");
  revalidatePath("/settings/profile");
  revalidatePath(`/u/${authorization.profile.username}`);

  const removal = await removeReplacedAvatar(
    client,
    userId,
    previousPath,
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
