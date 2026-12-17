"use server";

import { revalidatePath } from "next/cache.js";
import { randomUUID } from "node:crypto";
import { getCurrentProfile } from "../../lib/auth/session.ts";
import { createClient } from "../../lib/supabase/server.ts";
import { fetchOpenGraph, parseHttpUrl } from "../../lib/opengraph.ts";
import { notifyGroupOfNewPost } from "../../lib/push/send-notifications.ts";
import { validateCreatePost, validateUpdatePost } from "../../lib/feed/validation.ts";
import {
  formatEventContext,
  formatNoteContext,
  hostnameOf,
  parseInternalLink,
  type InternalLink,
  type InternalLinkPreviewSummary,
} from "../../lib/feed/internal-links.ts";
import { getRequestOrigin } from "../../lib/feed/request-origin.ts";
import type {
  LinkPreviewResult,
  PostActionFailure,
  PostActionResult,
  PostDeletionResult,
} from "../../lib/feed/action-types.ts";

function failureFromProfile(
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
          : result.code === "rollback"
            ? "rollback"
            : result.code === "validation"
              ? "validation"
              : "auth";
  return { ok: false, code, message: result.message };
}

function logOpenGraphFailure(result: Awaited<ReturnType<typeof fetchOpenGraph>>) {
  if (!result.ok) {
    console.warn("OpenGraph preview unavailable", { reason: result.reason });
    return { link_title: null, link_description: null, link_image_url: null };
  }
  return {
    link_title: result.metadata.title,
    link_description: result.metadata.description,
    link_image_url: result.metadata.imageUrl,
  };
}

const EMPTY_LINK_METADATA = {
  link_title: null,
  link_description: null,
  link_image_url: null,
};

async function classifyInternalLink(linkUrl: string): Promise<InternalLink | null> {
  const origin = await getRequestOrigin();
  try {
    return parseInternalLink(new URL(linkUrl), origin);
  } catch {
    return null;
  }
}

type InternalSummaryClient = Awaited<ReturnType<typeof createClient>>;

async function describeInternalLink(
  client: InternalSummaryClient,
  internal: InternalLink,
): Promise<InternalLinkPreviewSummary | null> {
  if (internal.kind === "note") {
    const { data: note } = await client
      .from("notes")
      .select("title, author:profiles!notes_author_id_fkey(display_name), event:calendar_events!notes_event_id_fkey(id, title, event_date)")
      .eq("id", internal.id)
      .maybeSingle();
    if (!note) return null;
    return {
      kind: "note",
      title: note.title,
      context: formatNoteContext({
        authorDisplayName: note.author?.display_name ?? null,
        eventTitle: note.event?.title ?? null,
        eventDate: note.event?.event_date ?? null,
      }) ?? "",
    };
  }
  if (internal.kind === "event") {
    const { data: event } = await client
      .from("calendar_events")
      .select("title, event_date, event_time")
      .eq("id", internal.id)
      .maybeSingle();
    if (!event) return null;
    return {
      kind: "event",
      title: event.title,
      context: formatEventContext(event.event_date, event.event_time) ?? "",
    };
  }
  return null;
}

export async function previewPostLink(urlInput: unknown): Promise<LinkPreviewResult> {
  const authorization = await getCurrentProfile();
  if (!authorization.ok) return failureFromProfile(authorization);

  const parsed = parseHttpUrl(urlInput);
  if (!parsed) {
    return {
      ok: false,
      code: "validation",
      message: "Inserisci un link HTTP o HTTPS valido.",
    };
  }

  let internalUrl: URL | null = null;
  try {
    internalUrl = new URL(parsed.href);
  } catch {
    internalUrl = null;
  }
  const internal = internalUrl ? parseInternalLink(internalUrl, await getRequestOrigin()) : null;
  if (internal) {
    const summary = await describeInternalLink(await createClient("read-only"), internal);
    return {
      ok: true,
      data: {
        url: parsed.href,
        title: summary?.title ?? hostnameOf(internalUrl as URL),
        description: summary?.context ?? (internalUrl as URL).pathname,
        imageUrl: null,
        metadataAvailable: Boolean(summary),
        internal: summary,
      },
    };
  }

  const og = await fetchOpenGraph(parsed.href);
  if (!og.ok) {
    if (og.reason === "unsafe-destination" || og.reason === "invalid-url") {
      return {
        ok: false,
        code: "validation",
        message: "Questo link non puo essere visualizzato in anteprima.",
      };
    }
    console.warn("OpenGraph preview unavailable", { reason: og.reason });
    return {
      ok: true,
      data: {
        url: parsed.href,
        title: null,
        description: null,
        imageUrl: null,
        metadataAvailable: false,
      },
    };
  }

  const { title, description, imageUrl } = og.metadata;
  return {
    ok: true,
    data: {
      url: parsed.href,
      title,
      description,
      imageUrl,
      metadataAvailable: Boolean(title || description || imageUrl),
    },
  };
}

export async function createPost(input: unknown): Promise<PostActionResult> {
  const authorization = await getCurrentProfile();
  if (!authorization.ok) return failureFromProfile(authorization);

  const validation = validateCreatePost(input, authorization.user.id);
  if (!validation.ok) {
    return {
      ok: false,
      code: "validation",
      message: validation.message,
      fieldErrors: validation.fieldErrors,
    };
  }
  const { content, linkUrl, imagePath } = validation.data;
  const client = await createClient("read-write");
  let linkMetadata = {
    link_title: null as string | null,
    link_description: null as string | null,
    link_image_url: null as string | null,
  };

  if (linkUrl) {
    const internal = await classifyInternalLink(linkUrl);
    linkMetadata = internal
      ? EMPTY_LINK_METADATA
      : logOpenGraphFailure(await fetchOpenGraph(linkUrl));
  }

  if (imagePath) {
    const [, fileName] = imagePath.split("/");
    const { data: objects, error: storageError } = await client.storage
      .from("post-images")
      .list(authorization.user.id, { limit: 100, search: fileName });
    if (storageError || !objects?.some((object) => object.name === fileName)) {
      console.error("Post image verification failed", {
        code: storageError?.name ?? "object_not_found",
      });
      return {
        ok: false,
        code: storageError ? "storage" : "validation",
        message: storageError
          ? "Impossibile verificare la foto caricata."
          : "La foto caricata non e disponibile.",
        ...(storageError ? {} : { fieldErrors: { imagePath: "Seleziona nuovamente la foto." } }),
      };
    }

    const { data: existingReference, error: referenceError } = await client
      .from("posts")
      .select("id")
      .eq("image_path", imagePath)
      .maybeSingle();
    if (referenceError) {
      console.error("Post image reference check failed", { code: referenceError.code });
      return {
        ok: false,
        code: "database",
        message: "Impossibile verificare la foto. Riprova.",
      };
    }
    if (existingReference) {
      return {
        ok: false,
        code: "validation",
        message: "Questa foto e gia associata a un post.",
        fieldErrors: { imagePath: "Carica una nuova foto." },
      };
    }
  }

  const { data, error } = await client
    .from("posts")
    .insert({
      author_id: authorization.user.id,
      content,
      link_url: linkUrl,
      image_path: imagePath,
      ...linkMetadata,
    })
    .select("id")
    .single();
  if (error || !data) {
    console.error("Post insertion failed", {
      code: error?.code ?? "missing_data",
      authorId: authorization.user.id,
    });

    if (imagePath) {
      const { data: reference, error: lookupError } = await client
        .from("posts")
        .select("id")
        .eq("image_path", imagePath)
        .maybeSingle();
      if (lookupError) {
        console.error("Post upload rollback reference check failed", {
          code: lookupError.code,
          authorId: authorization.user.id,
        });
        return {
          ok: false,
          code: "rollback",
          message: "Il post non e stato salvato; la foto va riconciliata manualmente.",
        };
      }

      if (!reference) {
        const { error: removeError } = await client.storage
          .from("post-images")
          .remove([imagePath]);
        if (removeError) {
          console.error("Post upload rollback failed", {
            code: removeError.name,
            imagePath,
            authorId: authorization.user.id,
          });
          return {
            ok: false,
            code: "rollback",
            message: "Il post non e stato salvato e la foto non e stata rimossa.",
          };
        }
      }
    }

    return { ok: false, code: "database", message: "Impossibile pubblicare il post. Riprova." };
  }

  revalidatePath("/");
  notifyGroupOfNewPost({
    excludeUserId: authorization.user.id,
    authorName: authorization.profile.display_name,
    content,
    hasImage: Boolean(imagePath),
    hasLink: Boolean(linkUrl),
  });
  return { ok: true, postId: data.id };
}

export async function updatePost(postId: unknown, input: unknown): Promise<PostActionResult> {
  const authorization = await getCurrentProfile();
  if (!authorization.ok) return failureFromProfile(authorization);
  if (typeof postId !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(postId)) {
    return { ok: false, code: "validation", message: "Il post richiesto non e valido." };
  }

  const client = await createClient("read-write");
  const { data: existing, error: lookupError } = await client
    .from("posts")
    .select("id, author_id, content, link_url, link_title, link_description, link_image_url, image_path, updated_at")
    .eq("id", postId)
    .maybeSingle();
  if (lookupError) {
    console.error("Post lookup failed", { code: lookupError.code, postId });
    return { ok: false, code: "database", message: "Impossibile caricare il post. Riprova." };
  }
  if (!existing) return { ok: false, code: "not_found", message: "Il post non esiste piu." };
  if (existing.author_id !== authorization.user.id) {
    return { ok: false, code: "forbidden", message: "Solo l'autore puo modificare questo post." };
  }

  const validation = validateUpdatePost(input, Boolean(existing.image_path));
  if (!validation.ok) {
    return {
      ok: false,
      code: "validation",
      message: validation.message,
      fieldErrors: validation.fieldErrors,
    };
  }

  const { content, linkUrl } = validation.data;
  const update = { content };
  const linkChanged = linkUrl !== existing.link_url;
  let updateData: {
    content: string | null;
    link_url?: string | null;
    link_title?: string | null;
    link_description?: string | null;
    link_image_url?: string | null;
  } = update;
  if (linkChanged) {
    const internal = linkUrl ? await classifyInternalLink(linkUrl) : null;
    const linkMetadata = linkUrl && !internal
      ? logOpenGraphFailure(await fetchOpenGraph(linkUrl))
      : EMPTY_LINK_METADATA;
    updateData = {
      content,
      link_url: linkUrl,
      link_title: linkMetadata.link_title,
      link_description: linkMetadata.link_description,
      link_image_url: linkMetadata.link_image_url,
    };
  }

  const { data, error } = await client
    .from("posts")
    .update(updateData)
    .eq("id", postId)
    .eq("author_id", authorization.user.id)
    .eq("updated_at", existing.updated_at)
    .select("id")
    .maybeSingle();
  if (error) {
    console.error("Post update failed", { code: error.code, postId });
    return { ok: false, code: "database", message: "Impossibile modificare il post. Riprova." };
  }
  if (!data) {
    return { ok: false, code: "conflict", message: "Il post e cambiato. Ricaricalo prima di riprovare." };
  }

  revalidatePath("/");
  return { ok: true, postId };
}

export async function deletePost(postId: unknown): Promise<PostDeletionResult> {
  const authorization = await getCurrentProfile();
  if (!authorization.ok) return failureFromProfile(authorization);
  if (typeof postId !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(postId)) {
    return { ok: false, code: "validation", message: "Il post richiesto non e valido." };
  }

  const client = await createClient("read-write");
  const { data: existing, error: lookupError } = await client
    .from("posts")
    .select("id, author_id, image_path, updated_at")
    .eq("id", postId)
    .maybeSingle();
  if (lookupError) {
    console.error("Post deletion lookup failed", { code: lookupError.code, postId });
    return { ok: false, code: "database", message: "Impossibile caricare il post. Riprova." };
  }
  if (!existing) return { ok: false, code: "not_found", message: "Il post non esiste piu." };
  if (
    existing.author_id !== authorization.user.id
    && authorization.profile.role !== "admin"
  ) {
    return { ok: false, code: "forbidden", message: "Non puoi eliminare questo post." };
  }

  const operationId = randomUUID();
  console.info("Post deletion manifest", {
    operationId,
    postId: existing.id,
    authorId: existing.author_id,
    updatedAt: existing.updated_at,
    imagePath: existing.image_path,
  });

  const { data: deletedPost, error: deleteError } = await client
    .from("posts")
    .delete()
    .eq("id", postId)
    .eq("author_id", existing.author_id)
    .eq("updated_at", existing.updated_at)
    .select("id, image_path")
    .maybeSingle();

  let removedPost = deletedPost;
  if (deleteError) {
    console.error("Post deletion failed", { code: deleteError.code, operationId, postId });
    const { data: remainingPost, error: verifyError } = await client
      .from("posts")
      .select("id")
      .eq("id", postId)
      .maybeSingle();
    if (verifyError) {
      console.error("Post deletion verification failed", {
        code: verifyError.code,
        operationId,
        postId,
      });
      return {
        ok: false,
        code: "partial",
        message: "Esito Database incerto; verifica il manifest prima di riprovare.",
        operationId,
        ...(existing.image_path ? { pendingPaths: [existing.image_path] } : {}),
      };
    }
    if (remainingPost) {
      return {
        ok: false,
        code: "database",
        message: "Il post non e stato eliminato. Riprova.",
        operationId,
      };
    }
    removedPost = { id: existing.id, image_path: existing.image_path };
  }

  if (!removedPost) {
    console.error("Post deletion affected no rows", { operationId, postId });
    return {
      ok: false,
      code: "conflict",
      message: "Il post e cambiato o e stato eliminato da un'altra operazione.",
      operationId,
      ...(existing.image_path ? { pendingPaths: [existing.image_path] } : {}),
    };
  }

  revalidatePath("/");
  const imagePath = removedPost.image_path;
  if (!imagePath) {
    return { ok: true, postId, operationId, deletedFiles: 0 };
  }

  const pathParts = imagePath.split("/");
  const validOwnedPath = pathParts.length === 2
    && pathParts[0] === existing.author_id
    && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.webp$/i.test(pathParts[1]);
  if (!validOwnedPath) {
    console.error("Post deletion has an unsafe stored image path", { operationId, postId });
    return {
      ok: false,
      code: "partial",
      message: "Il post e stato eliminato, ma il percorso della foto richiede riconciliazione.",
      operationId,
      pendingPaths: [imagePath],
      recordDeleted: true,
    };
  }

  const storage = client.storage.from("post-images");
  const findImage = async () => {
    const { data, error } = await storage.list(pathParts[0], {
      limit: 100,
      search: pathParts[1],
    });
    if (error) return { present: false, error };
    return { present: Boolean(data?.some((object) => object.name === pathParts[1])), error: null };
  };

  const beforeRemoval = await findImage();
  if (beforeRemoval.error) {
    console.error("Post image presence check failed", {
      code: beforeRemoval.error.name,
      operationId,
      postId,
    });
    return {
      ok: false,
      code: "partial",
      message: "Il post e stato eliminato, ma non e stato possibile verificare la foto.",
      operationId,
      pendingPaths: [imagePath],
      recordDeleted: true,
    };
  }
  if (!beforeRemoval.present) {
    return { ok: true, postId, operationId, deletedFiles: 0 };
  }

  const { error: storageError } = await storage.remove([imagePath]);
  const afterRemoval = await findImage();
  if (afterRemoval.error || afterRemoval.present) {
    console.error("Post image removal could not be verified", {
      code: storageError?.name ?? afterRemoval.error?.name ?? "object_still_present",
      operationId,
      postId,
      imagePath,
    });
    return {
      ok: false,
      code: "partial",
      message: "Il post e stato eliminato, ma la foto e ancora da rimuovere o verificare.",
      operationId,
      pendingPaths: [imagePath],
      recordDeleted: true,
    };
  }

  return { ok: true, postId, operationId, deletedFiles: 1 };
}
