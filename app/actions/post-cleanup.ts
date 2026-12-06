"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache.js";
import { requireAdmin } from "../../lib/auth/session.ts";
import {
  type CleanupExecutionFailure,
  type CleanupExecutionResult,
  type CleanupPreviewResult,
  type PostActionFailure,
} from "../../lib/feed/action-types.ts";
import {
  CLEANUP_CONFIRMATION_TTL_MS,
  createCleanupConfirmationToken,
  fingerprintCleanupSnapshot,
  type CleanupObjectSnapshot,
  type CleanupPostSnapshot,
  validateCleanupDays,
  verifyCleanupConfirmationToken,
} from "../../lib/feed/cleanup-token.ts";
import { createClient } from "../../lib/supabase/server.ts";

type ServerClient = Awaited<ReturnType<typeof createClient>>;
type Snapshot = {
  posts: CleanupPostSnapshot[];
  objects: CleanupObjectSnapshot[];
  fingerprint: string;
  imageCount: number;
};
type SnapshotResult =
  | { ok: true; snapshot: Snapshot }
  | { ok: false; code: "database" | "storage" | "invalid_path" };

const PAGE_SIZE = 1000;
const BATCH_SIZE = 100;
const POST_IMAGE_PATH =
  /^([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})\/([0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.webp)$/i;

function failureFromAdmin(
  result: { ok: false; code: string; message: string },
): PostActionFailure {
  const code = result.code === "profile_missing"
    ? "profile_missing"
    : result.code === "unauthenticated"
      ? "unauthenticated"
      : result.code === "forbidden"
        ? "forbidden"
        : result.code === "database"
          ? "database"
          : "auth";
  return { ok: false, code, message: result.message };
}

function cleanupSecret(): string | null {
  const secret = process.env.CLEANUP_CONFIRMATION_SECRET;
  if (!secret || Buffer.byteLength(secret, "utf8") < 32) return null;
  return secret;
}

async function inspectObjects(
  client: ServerClient,
  paths: string[],
): Promise<{ ok: true; objects: CleanupObjectSnapshot[] } | { ok: false }> {
  const wanted = new Map<string, { folder: string; fileName: string }>();
  for (const path of paths) {
    const match = POST_IMAGE_PATH.exec(path);
    if (!match) return { ok: false };
    wanted.set(path, { folder: match[1], fileName: match[2] });
  }

  const folders = [...new Set([...wanted.values()].map(({ folder }) => folder))];
  const listed = new Map<string, CleanupObjectSnapshot>();
  const storage = client.storage.from("post-images");
  for (const folder of folders) {
    let offset = 0;
    for (;;) {
      const { data, error } = await storage.list(folder, {
        limit: PAGE_SIZE,
        offset,
        sortBy: { column: "name", order: "asc" },
      });
      if (error || !data) return { ok: false };
      for (const file of data) {
        const path = `${folder}/${file.name}`;
        if (!wanted.has(path)) continue;
        if (file.id === null) return { ok: false };
        listed.set(path, {
          path,
          present: true,
          objectId: file.id,
          version: file.version ?? null,
          createdAt: file.created_at,
          updatedAt: file.updated_at,
        });
      }
      if (data.length < PAGE_SIZE) break;
      offset += PAGE_SIZE;
    }
  }

  return {
    ok: true,
    objects: [...wanted.keys()].map((path) => listed.get(path) ?? {
      path,
      present: false,
      objectId: null,
      version: null,
      createdAt: null,
      updatedAt: null,
    }),
  };
}

async function readSnapshot(client: ServerClient, cutoff: string): Promise<SnapshotResult> {
  const posts: CleanupPostSnapshot[] = [];
  let lastId: string | null = null;
  for (;;) {
    let query = client
      .from("posts")
      .select("id, author_id, created_at, updated_at, image_path")
      .lt("created_at", cutoff)
      .order("id", { ascending: true })
      .limit(PAGE_SIZE);
    if (lastId) query = query.gt("id", lastId);

    const { data, error } = await query;
    if (error || !data) {
      console.error("Cleanup post enumeration failed", { code: error?.code ?? "missing_data" });
      return { ok: false, code: "database" };
    }
    posts.push(...data);
    if (data.length < PAGE_SIZE) break;
    lastId = data[data.length - 1].id;
  }

  const imagePaths = [...new Set(
    posts.flatMap((post) => post.image_path ? [post.image_path] : []),
  )].sort();
  for (const post of posts) {
    if (!post.image_path) continue;
    const match = POST_IMAGE_PATH.exec(post.image_path);
    if (!match || match[1] !== post.author_id) {
      console.error("Cleanup candidate has an invalid image path", { postId: post.id });
      return { ok: false, code: "invalid_path" };
    }
  }

  const inspected = await inspectObjects(client, imagePaths);
  if (!inspected.ok) {
    console.error("Cleanup storage enumeration failed", { pathCount: imagePaths.length });
    return { ok: false, code: "storage" };
  }
  const objects = inspected.objects.sort((left, right) =>
    left.path < right.path ? -1 : left.path > right.path ? 1 : 0
  );
  return {
    ok: true,
    snapshot: {
      posts,
      objects,
      fingerprint: fingerprintCleanupSnapshot(posts, objects),
      imageCount: objects.filter((object) => object.present).length,
    },
  };
}

function snapshotFailure(code: "database" | "storage" | "invalid_path"): PostActionFailure {
  const messages = {
    database: "Impossibile enumerare tutti i post candidati. Nessuna pulizia e stata avviata.",
    storage: "Impossibile verificare tutti i file candidati. Nessuna pulizia e stata avviata.",
    invalid_path: "Un post contiene un percorso foto non valido; correggilo prima della pulizia.",
  };
  return { ok: false, code: code === "invalid_path" ? "validation" : code, message: messages[code] };
}

export async function getOldPostsCleanupPreview(
  olderThanDays: unknown,
): Promise<CleanupPreviewResult> {
  const authorization = await requireAdmin();
  if (!authorization.ok) return failureFromAdmin(authorization);

  const threshold = validateCleanupDays(olderThanDays);
  if (!threshold.ok) {
    return {
      ok: false,
      code: "validation",
      message: "Inserisci un numero intero positivo di giorni con cutoff rappresentabile.",
    };
  }
  const secret = cleanupSecret();
  if (!secret) {
    console.error("Cleanup confirmation secret is missing or too short");
    return {
      ok: false,
      code: "configuration",
      message: "La chiave server per la conferma della pulizia non e configurata.",
    };
  }

  const client = await createClient();
  const result = await readSnapshot(client, threshold.cutoff);
  if (!result.ok) return snapshotFailure(result.code);

  const issuedAt = Date.now();
  const expiresAt = issuedAt + CLEANUP_CONFIRMATION_TTL_MS;
  const confirmationToken = createCleanupConfirmationToken({
    version: 1,
    adminId: authorization.user.id,
    olderThanDays: threshold.olderThanDays,
    cutoff: threshold.cutoff,
    issuedAt,
    expiresAt,
    postCount: result.snapshot.posts.length,
    imageCount: result.snapshot.imageCount,
    fingerprint: result.snapshot.fingerprint,
  }, secret);

  return {
    ok: true,
    data: {
      olderThanDays: threshold.olderThanDays,
      cutoff: threshold.cutoff,
      postCount: result.snapshot.posts.length,
      imageCount: result.snapshot.imageCount,
      confirmationToken,
      expiresAt: new Date(expiresAt).toISOString(),
    },
  };
}

function sameObject(left: CleanupObjectSnapshot, right: CleanupObjectSnapshot): boolean {
  return left.present === right.present
    && left.objectId === right.objectId
    && left.version === right.version
    && left.createdAt === right.createdAt
    && left.updatedAt === right.updatedAt;
}

async function removeDeletedPostImages(
  client: ServerClient,
  rows: CleanupPostSnapshot[],
  expectedObjects: Map<string, CleanupObjectSnapshot>,
  operationId: string,
): Promise<{ ok: true; deletedFiles: number } | { ok: false; deletedFiles: number; pendingPaths: string[] }> {
  const paths = [...new Set(rows.flatMap((row) => row.image_path ? [row.image_path] : []))];
  const expectedPaths = paths.filter((path) => expectedObjects.get(path)?.present);
  if (expectedPaths.length === 0) return { ok: true, deletedFiles: 0 };

  const before = await inspectObjects(client, expectedPaths);
  if (!before.ok) {
    return { ok: false, deletedFiles: 0, pendingPaths: expectedPaths };
  }
  const beforeByPath = new Map(before.objects.map((object) => [object.path, object]));
  const safeToRemove: string[] = [];
  const pendingPaths: string[] = [];
  for (const path of expectedPaths) {
    const expected = expectedObjects.get(path);
    const current = beforeByPath.get(path);
    if (!expected || !current) {
      pendingPaths.push(path);
      continue;
    }
    if (!current.present) continue;
    if (!sameObject(expected, current)) {
      pendingPaths.push(path);
      continue;
    }
    safeToRemove.push(path);
  }
  if (pendingPaths.length) {
    return { ok: false, deletedFiles: 0, pendingPaths };
  }

  let deletedFiles = 0;
  for (let start = 0; start < safeToRemove.length; start += BATCH_SIZE) {
    const batch = safeToRemove.slice(start, start + BATCH_SIZE);
    const { error: removeError } = await client.storage
      .from("post-images")
      .remove(batch);
    const after = await inspectObjects(client, batch);
    if (!after.ok) {
      return {
        ok: false,
        deletedFiles,
        pendingPaths: batch,
      };
    }
    const remaining = after.objects.filter((object) => object.present);
    const disappeared = after.objects.filter((object) => !object.present).length;
    deletedFiles += disappeared;
    if (remaining.length) {
      console.error("Cleanup image batch is incomplete", {
        code: removeError?.name ?? "object_still_present",
        operationId,
        pathCount: remaining.length,
      });
      return {
        ok: false,
        deletedFiles,
        pendingPaths: remaining.map((object) => object.path),
      };
    }
  }

  return { ok: true, deletedFiles };
}

function partialCleanup(
  operationId: string,
  deletedPosts: number,
  deletedFiles: number,
  message: string,
  pendingPaths: string[] = [],
): CleanupExecutionFailure {
  return {
    ok: false,
    code: "partial",
    message,
    operationId,
    deletedPosts,
    deletedFiles,
    pendingPaths: [...new Set(pendingPaths)],
  };
}

export async function cleanupOldPosts(
  olderThanDays: unknown,
  confirmation: unknown,
): Promise<CleanupExecutionResult> {
  const authorization = await requireAdmin();
  if (!authorization.ok) return failureFromAdmin(authorization);

  const threshold = validateCleanupDays(olderThanDays);
  if (!threshold.ok) {
    return { ok: false, code: "validation", message: "La soglia in giorni non e valida." };
  }
  const secret = cleanupSecret();
  if (!secret) {
    console.error("Cleanup confirmation secret is missing or too short");
    return {
      ok: false,
      code: "configuration",
      message: "La chiave server per la conferma della pulizia non e configurata.",
    };
  }
  const payload = verifyCleanupConfirmationToken(
    confirmation,
    secret,
    authorization.user.id,
    threshold.olderThanDays,
  );
  if (!payload) {
    return {
      ok: false,
      code: "confirmation_invalid",
      message: "La conferma non e valida o e scaduta. Richiedi una nuova anteprima.",
    };
  }

  const client = await createClient("read-write");
  const snapshotResult = await readSnapshot(client, payload.cutoff);
  if (!snapshotResult.ok) return snapshotFailure(snapshotResult.code);
  const snapshot = snapshotResult.snapshot;
  if (
    snapshot.fingerprint !== payload.fingerprint
    || snapshot.posts.length !== payload.postCount
    || snapshot.imageCount !== payload.imageCount
  ) {
    return {
      ok: false,
      code: "confirmation_stale",
      message: "Post o file sono cambiati dopo l'anteprima. Richiedi una nuova conferma.",
    };
  }

  const operationId = randomUUID();
  const expectedObjects = new Map(snapshot.objects.map((object) => [object.path, object]));
  console.info("Old posts cleanup manifest", {
    operationId,
    adminId: authorization.user.id,
    olderThanDays: threshold.olderThanDays,
    cutoff: payload.cutoff,
    postCount: snapshot.posts.length,
    imageCount: snapshot.imageCount,
    fingerprint: snapshot.fingerprint,
  });

  let deletedPosts = 0;
  let deletedFiles = 0;
  for (let start = 0; start < snapshot.posts.length; start += BATCH_SIZE) {
    const batch = snapshot.posts.slice(start, start + BATCH_SIZE);
    const conditions = batch.map((post) =>
      `and(id.eq.${post.id},author_id.eq.${post.author_id},created_at.eq.${post.created_at},updated_at.eq.${post.updated_at})`
    );
    console.info("Old posts cleanup batch manifest", {
      operationId,
      postIds: batch.map((post) => post.id),
      imagePaths: batch.flatMap((post) => post.image_path ? [post.image_path] : []),
    });

    const { data, error } = await client
      .from("posts")
      .delete()
      .or(conditions.join(","))
      .select("id, author_id, created_at, updated_at, image_path");

    let removedRows: CleanupPostSnapshot[] = data ?? [];
    let batchComplete = !error && removedRows.length === batch.length;
    if (!batchComplete) {
      if (error) {
        console.error("Cleanup post batch failed", { code: error.code, operationId });
      } else {
        console.error("Cleanup post batch affected fewer rows than expected", {
          operationId,
          expected: batch.length,
          affected: removedRows.length,
        });
      }
      const { data: remainingRows, error: verifyError } = await client
        .from("posts")
        .select("id")
        .in("id", batch.map((post) => post.id));
      if (verifyError || !remainingRows) {
        const pendingPaths = batch.flatMap((post) => post.image_path ? [post.image_path] : []);
        revalidatePath("/");
        revalidatePath("/admin/cleanup");
        return partialCleanup(
          operationId,
          deletedPosts,
          deletedFiles,
          "Impossibile verificare il batch Database; controlla il manifest prima di riprovare.",
          pendingPaths,
        );
      }
      const remainingIds = new Set(remainingRows.map((post) => post.id));
      const returnedIds = new Set(removedRows.map((post) => post.id));
      removedRows = batch.filter((post) =>
        returnedIds.has(post.id) || !remainingIds.has(post.id)
      );
      batchComplete = false;
    }

    deletedPosts += removedRows.length;
    const fileResult = await removeDeletedPostImages(
      client,
      removedRows,
      expectedObjects,
      operationId,
    );
    deletedFiles += fileResult.deletedFiles;
    if (!fileResult.ok) {
      revalidatePath("/");
      revalidatePath("/admin/cleanup");
      return partialCleanup(
        operationId,
        deletedPosts,
        deletedFiles,
        "Pulizia parziale: alcuni file non sono stati eliminati o verificati.",
        fileResult.pendingPaths,
      );
    }
    if (!batchComplete) {
      revalidatePath("/");
      revalidatePath("/admin/cleanup");
      return partialCleanup(
        operationId,
        deletedPosts,
        deletedFiles,
        "Pulizia parziale: il batch Database e cambiato durante l'esecuzione.",
        removedRows.flatMap((post) => post.image_path ? [post.image_path] : []),
      );
    }
  }

  revalidatePath("/");
  revalidatePath("/admin/cleanup");
  return {
    ok: true,
    data: { operationId, deletedPosts, deletedFiles, pendingPaths: [] },
  };
}
