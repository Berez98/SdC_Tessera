"use client";

import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { ExternalLink, RefreshCw, X } from "lucide-react";
import { deletePost, updatePost } from "../actions/posts.ts";
import type { PostDeletionResult } from "../../lib/feed/action-types.ts";
import type { FeedPost } from "../../lib/feed/queries.ts";
import { ActionMenu, type ActionMenuItem } from "./action-menu.tsx";
import { AutoResizeTextarea } from "./auto-resize-textarea.tsx";
import { CardAuthor } from "./card-author.tsx";
import { ConfirmDialog } from "./confirm-dialog.tsx";
import { InternalLinkCard } from "./internal-link-card.tsx";
import { LinkPreviewCard, useDynamicLinkPreview } from "./link-preview-card.tsx";
import { extractFirstHttpUrl } from "../../lib/feed/link-detection.ts";

type Props = {
  post: FeedPost;
  currentUserId: string;
  isAdmin: boolean;
  onUpdated: (postId: string) => Promise<void>;
  onDeleted: (postId: string, result: PostDeletionResult) => void;
  onRefresh: (postId: string) => Promise<boolean>;
};

function safeHttpUrl(value: string | null): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (
      (url.protocol !== "http:" && url.protocol !== "https:")
      || !url.hostname
      || url.username
      || url.password
    ) {
      return null;
    }
    return url.href;
  } catch {
    return null;
  }
}

export function PostCard({
  post,
  currentUserId,
  isAdmin,
  onUpdated,
  onDeleted,
  onRefresh,
}: Props) {
  const isAuthor = post.author_id === currentUserId;
  const canDelete = isAuthor || isAdmin;
  const [editing, setEditing] = useState(false);
  const [content, setContent] = useState(post.content ?? post.link_url ?? "");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [imageError, setImageError] = useState(post.imageError);
  const [previewImageError, setPreviewImageError] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const busyRef = useRef(false);
  const imageButton = useRef<HTMLButtonElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const link = safeHttpUrl(post.link_url);
  const linkImage = safeHttpUrl(post.link_image_url);
  const hideRedundantContent = Boolean(post.content && link && post.content.trim() === link);
  const editPreview = useDynamicLinkPreview(editing ? content : "");

  useEffect(() => {
    setContent(post.content ?? post.link_url ?? "");
    setImageError(post.imageError);
    setPreviewImageError(false);
  }, [post.content, post.link_url, post.imageError, post.link_image_url]);

  useEffect(() => {
    if (!lightboxOpen) return;
    const previouslyFocused = document.activeElement;
    closeButton.current?.focus();
    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setLightboxOpen(false);
      } else if (event.key === "Tab") {
        event.preventDefault();
        closeButton.current?.focus();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      if (previouslyFocused instanceof HTMLElement) previouslyFocused.focus();
    };
  }, [lightboxOpen]);

  function onLightboxKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape") setLightboxOpen(false);
  }

  async function saveEdit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setMessage("");
    try {
      const result = await updatePost(post.id, {
        content,
        linkUrl: editPreview.activeLinkUrl,
      });
      if (!result.ok) {
        setMessage(result.message);
        return;
      }
      setEditing(false);
      await onUpdated(post.id);
    } catch {
      setMessage("Impossibile salvare le modifiche. Riprova.");
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  async function executeDelete() {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setMessage("");
    try {
      const result = await deletePost(post.id);
      if (result.ok || result.recordDeleted) {
        setConfirmOpen(false);
        onDeleted(post.id, result);
      } else {
        setConfirmOpen(false);
        setMessage(result.message);
      }
    } catch {
      setConfirmOpen(false);
      setMessage("Esito dell'eliminazione non verificato. Ricarica il feed prima di riprovare.");
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  async function refreshImage() {
    if (refreshing) return;
    setRefreshing(true);
    try {
      setImageError(!(await onRefresh(post.id)));
    } catch {
      setImageError(true);
    } finally {
      setRefreshing(false);
    }
  }

  const menuItems: ActionMenuItem[] = [];
  if (isAuthor) {
    menuItems.push({
      label: "Modifica",
      onSelect: () => {
        setMessage("");
        const initialText = post.content ?? post.link_url ?? "";
        setContent(initialText);
        const initialDetected = extractFirstHttpUrl(initialText);
        if (link && initialDetected === link) {
          editPreview.reset({
            url: link,
            title: post.link_title,
            description: post.link_description,
            imageUrl: linkImage,
            metadataAvailable: Boolean(post.link_title || post.link_description || linkImage),
          });
        } else {
          editPreview.reset(null);
        }
        setEditing(true);
      },
    });
  }
  if (canDelete) {
    menuItems.push({
      label: "Elimina",
      variant: "danger",
      onSelect: () => setConfirmOpen(true),
    });
  }

  return (
    <article className="card min-w-0" aria-labelledby={`post-author-${post.id}`}>
      <CardAuthor
        author={post.author}
        createdAt={post.created_at}
        headingId={`post-author-${post.id}`}
        menu={menuItems.length > 0 ? <ActionMenu items={menuItems} disabled={busy} /> : null}
      />

      {editing ? (
        <form className="mt-4 space-y-3 border-t border-outline-variant pt-4" onSubmit={saveEdit}>
          <div>
            <label className="font-label text-label-lg text-on-surface" htmlFor={`edit-content-${post.id}`}>Testo</label>
            <AutoResizeTextarea
              className="field min-h-24"
              id={`edit-content-${post.id}`}
              maxLength={2000}
              value={content}
              onPaste={() => editPreview.markPaste()}
              onChange={(event) => setContent(event.target.value)}
              disabled={busy}
            />
          </div>
          {editPreview.activeLinkUrl && (
            <LinkPreviewCard
              url={editPreview.activeLinkUrl}
              loading={editPreview.loading}
              preview={editPreview.preview}
              disabled={busy}
              onRemove={editPreview.dismiss}
            />
          )}
          <div className="flex flex-wrap gap-2">
            <button className="button" type="submit" disabled={busy}>
              {busy ? "Salvataggio..." : "Salva modifiche"}
            </button>
            <button className="button-tonal" type="button" onClick={() => setEditing(false)} disabled={busy}>
              Annulla
            </button>
          </div>
        </form>
      ) : (
        <>
          {post.content && !hideRedundantContent && (
            <p className="mt-4 break-words whitespace-pre-wrap font-body text-body-lg leading-relaxed text-on-surface">
              {post.content}
            </p>
          )}
          {link && post.linkTarget ? (
            <InternalLinkCard href={new URL(link).pathname} target={post.linkTarget} />
          ) : link && (
            <a
              className="mt-4 block overflow-hidden rounded-md border border-outline-variant bg-surface-container transition-colors hover:bg-surface-container-high"
              href={link}
              target="_blank"
              rel="noopener noreferrer"
            >
              {linkImage && !previewImageError && (
                <img
                  className="max-h-64 w-full object-cover"
                  src={linkImage}
                  alt=""
                  referrerPolicy="no-referrer"
                  onError={() => setPreviewImageError(true)}
                />
              )}
              <span className="block space-y-1 p-3.5">
                <span className="flex items-start justify-between gap-2 font-title text-title-lg text-on-surface">
                  <span className="break-words">{post.link_title || link}</span>
                  <ExternalLink className="mt-0.5 h-4 w-4 shrink-0 text-on-surface-variant" aria-hidden="true" />
                </span>
                {post.link_description && (
                  <span className="block break-words font-body text-body-md text-on-surface-variant">
                    {post.link_description}
                  </span>
                )}
                <span className="block break-all font-body text-label-sm font-medium text-primary">
                  {link}
                </span>
              </span>
            </a>
          )}
          {post.image_path && (
            <div className="mt-4">
              {imageError || !post.imageUrl ? (
                <div className="rounded-md border border-outline-variant bg-surface-container p-4 font-body text-body-md text-on-surface-variant">
                  <p role="status">La foto non e disponibile al momento.</p>
                  <button
                    className="button-tonal mt-3"
                    type="button"
                    onClick={refreshImage}
                    disabled={refreshing}
                  >
                    <RefreshCw className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`} aria-hidden="true" />
                    <span>{refreshing ? "Ricaricamento..." : "Ricarica foto"}</span>
                  </button>
                </div>
              ) : (
                <button
                  className="block max-w-full overflow-hidden rounded-md border border-outline-variant bg-surface-container transition-opacity hover:opacity-95 focus-visible:outline"
                  type="button"
                  ref={imageButton}
                  onClick={() => setLightboxOpen(true)}
                  aria-label={`Ingrandisci la foto del post di ${post.author.display_name}`}
                >
                  <img
                    className="max-h-[28rem] max-w-full rounded-md object-contain"
                    src={post.imageUrl}
                    alt={`Foto condivisa da ${post.author.display_name}`}
                    referrerPolicy="no-referrer"
                    onError={() => setImageError(true)}
                  />
                </button>
              )}
            </div>
          )}
        </>
      )}
      {message && (
        <p className="mt-3 font-body text-body-md font-medium text-on-error" role="alert" aria-live="polite">
          {message}
        </p>
      )}

      <ConfirmDialog
        open={confirmOpen}
        title="Eliminare questo post?"
        description="Il post e la sua eventuale foto verranno eliminati definitivamente."
        confirmLabel="Elimina"
        busy={busy}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={() => void executeDelete()}
      />

      {lightboxOpen && post.imageUrl && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-[max(4rem,env(safe-area-inset-top))]"
          role="dialog"
          aria-modal="true"
          aria-label={`Foto del post di ${post.author.display_name}`}
          onKeyDown={onLightboxKeyDown}
          onClick={() => setLightboxOpen(false)}
        >
          <button
            className="absolute right-4 top-[max(1rem,env(safe-area-inset-top))] inline-flex min-h-11 items-center gap-1.5 rounded-md bg-surface-container-lowest/95 px-4 py-2 font-label text-label-lg text-on-surface shadow-lg"
            type="button"
            ref={closeButton}
            onClick={(event) => {
              event.stopPropagation();
              setLightboxOpen(false);
            }}
          >
            <X className="h-4 w-4" aria-hidden="true" />
            <span>Chiudi</span>
          </button>
          <img
            className="max-h-[82dvh] max-w-full rounded-md object-contain"
            src={post.imageUrl}
            alt={`Foto condivisa da ${post.author.display_name}`}
            referrerPolicy="no-referrer"
            onClick={(event) => event.stopPropagation()}
            onError={() => {
              setImageError(true);
              setLightboxOpen(false);
            }}
          />
        </div>
      )}
    </article>
  );
}
