import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../supabase/database.types.ts";
import { isUuid } from "./validation.ts";

type AvatarClient = SupabaseClient<Database>;

const AVATAR_FILE_SOURCE =
  "[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\\.webp";

export type AvatarObjectCheck =
  | { ok: true }
  | {
    ok: false;
    code: "validation" | "storage";
    message: string;
    fieldErrors: { avatarPath: string };
  };

export type AvatarRemoval =
  | { ok: true; removed: boolean }
  | { ok: false; pendingPaths: string[]; message: string };

export const AVATAR_REMOVAL_PENDING_MESSAGE =
  "Profilo aggiornato, ma il vecchio avatar non e stato rimosso e va riconciliato.";

function fileNameOf(path: string): string {
  const file = path.slice(path.indexOf("/") + 1);
  return file;
}

async function findAvatar(
  client: AvatarClient,
  ownerId: string,
  path: string,
): Promise<{ present: boolean; failed: boolean }> {
  const file = fileNameOf(path);
  const { data, error } = await client.storage
    .from("avatars")
    .list(ownerId, { limit: 100, search: file });
  if (error) return { present: false, failed: true };
  return { present: Boolean(data?.some((object) => object.name === file)), failed: false };
}

export function isOwnedAvatarPath(ownerId: unknown, path: unknown): path is string {
  return isUuid(ownerId)
    && typeof path === "string"
    && new RegExp(`^${ownerId}/${AVATAR_FILE_SOURCE}$`, "i").test(path);
}

export async function verifyAvatarObject(
  client: AvatarClient,
  ownerId: string,
  avatarPath: string,
): Promise<AvatarObjectCheck> {
  const found = await findAvatar(client, ownerId, avatarPath);
  if (found.failed) {
    console.error("Avatar object lookup failed", { ownerId });
    return {
      ok: false,
      code: "storage",
      message: "Impossibile verificare l'avatar caricato. Riprova.",
      fieldErrors: { avatarPath: "Riprova il caricamento dell'avatar." },
    };
  }
  if (!found.present) {
    return {
      ok: false,
      code: "validation",
      message: "L'avatar caricato non e disponibile.",
      fieldErrors: { avatarPath: "Carica di nuovo l'avatar." },
    };
  }
  return { ok: true };
}

export async function removeReplacedAvatar(
  client: AvatarClient,
  ownerId: string,
  previousPath: string | null,
  storedPath: string | null,
  operationId: string,
): Promise<AvatarRemoval> {
  if (!previousPath || previousPath === storedPath) return { ok: true, removed: false };

  const pending: AvatarRemoval = {
    ok: false,
    pendingPaths: [previousPath],
    message: AVATAR_REMOVAL_PENDING_MESSAGE,
  };
  if (!isOwnedAvatarPath(ownerId, previousPath)) {
    console.error("Profile avatar cleanup skipped an unsafe stored path", { operationId, ownerId });
    return pending;
  }

  const before = await findAvatar(client, ownerId, previousPath);
  if (before.failed) {
    console.error("Profile avatar cleanup lookup failed", { operationId, ownerId, previousPath });
    return pending;
  }
  if (!before.present) return { ok: true, removed: false };

  console.info("Profile avatar replacement", { operationId, ownerId, previousPath });
  const { error } = await client.storage.from("avatars").remove([previousPath]);
  const after = error ? before : await findAvatar(client, ownerId, previousPath);
  if (error || after.failed || after.present) {
    console.error("Profile avatar cleanup failed", {
      operationId,
      ownerId,
      previousPath,
      code: error?.name ?? (after.failed ? "lookup_failed" : "still_present"),
    });
    return pending;
  }
  return { ok: true, removed: true };
}

export async function discardUploadedAvatar(
  client: AvatarClient,
  path: string,
): Promise<boolean> {
  const references = await client
    .from("profiles")
    .select("id")
    .eq("avatar_path", path)
    .limit(1);
  if (references.error) return false;
  if ((references.data?.length ?? 0) > 0) return true;

  const folder = path.slice(0, path.indexOf("/"));
  const before = await findAvatar(client, folder, path);
  if (before.failed || !before.present) return !before.failed;

  const { error } = await client.storage.from("avatars").remove([path]);
  if (error) return false;
  const after = await findAvatar(client, folder, path);
  return !after.failed && !after.present;
}
