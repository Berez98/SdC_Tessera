"use client";

import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import Link from "next/link.js";
import { deletePost, updatePost } from "../actions/posts.ts";
import type { PostDeletionResult } from "../../lib/feed/action-types.ts";
import type { FeedPost } from "../../lib/feed/queries.ts";
import { Avatar } from "./avatar.tsx";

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

function formatRelativeDate(value: string): { relative: string; absolute: string } {
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp)) return { relative: "Data non disponibile", absolute: "" };
  const seconds = Math.round((timestamp - Date.now()) / 1000);
  const absolute = new Intl.DateTimeFormat("it-IT", {
    dateStyle: "long",
    timeStyle: "short",
  }).format(timestamp);
  const units: Array<[number, Intl.RelativeTimeFormatUnit]> = [
    [60, "second"],
    [60, "minute"],
    [24, "hour"],
    [7, "day"],
    [4.35, "week"],
    [12, "month"],
    [Number.POSITIVE_INFINITY, "year"],
  ];
  let amount = seconds;
  for (const [step, unit] of units) {
    if (Math.abs(amount) < step) {
      return {
        relative: new Intl.RelativeTimeFormat("it-IT", { numeric: "auto" })
          .format(Math.round(amount), unit),
        absolute,
      };
    }
    amount /= step;
  }
  return { relative: absolute, absolute };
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
  const [content, setContent] = useState(post.content ?? "");
  const [linkUrl, setLinkUrl] = useState(post.link_url ?? "");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [imageError, setImageError] = useState(post.imageError);
  const [previewImageError, setPreviewImageError] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const busyRef = useRef(false);
  const imageButton = useRef<HTMLButtonElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const time = formatRelativeDate(post.created_at);
  const link = safeHttpUrl(post.link_url);
  const linkImage = safeHttpUrl(post.link_image_url);

  useEffect(() => {
    setContent(post.content ?? "");
    setLinkUrl(post.link_url ?? "");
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
      const result = await updatePost(post.id, { content, linkUrl });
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

  async function confirmDelete() {
    if (busyRef.current || !window.confirm("Eliminare questo post e la sua eventuale foto?")) return;
    busyRef.current = true;
    setBusy(true);
    setMessage("");
    try {
      const result = await deletePost(post.id);
      if (result.ok || result.recordDeleted) {
        onDeleted(post.id, result);
      } else {
        setMessage(result.message);
      }
    } catch {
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

  return (
    <article className="min-w-0 rounded-xl border bg-white p-4 shadow-sm" aria-labelledby={`post-author-${post.id}`}>
      <header className="flex min-w-0 items-start gap-3">
        <Link
          className="shrink-0 rounded-full"
          href={`/u/${post.author.username}`}
          aria-label={`Apri il profilo di ${post.author.display_name}`}
        >
          <Avatar
            src={post.author.avatarUrl}
            name={post.author.display_name}
            themeColor={post.author.theme_color}
          />
        </Link>
        <div className="min-w-0 flex-1">
          <h2 className="break-words font-semibold" id={`post-author-${post.id}`}>
            <Link className="hover:underline" href={`/u/${post.author.username}`}>
              {post.author.display_name}
            </Link>
          </h2>
          <p className="break-all text-sm text-slate-600">@{post.author.username}</p>
        </div>
        <time
          className="shrink-0 text-right text-xs text-slate-600"
          dateTime={post.created_at}
          title={time.absolute}
          suppressHydrationWarning
        >
          {time.relative}
        </time>
        {canDelete && (
          <details className="relative shrink-0">
            <summary className="min-h-11 cursor-pointer list-none rounded-md px-2 py-2 text-sm underline underline-offset-4">
              Azioni
            </summary>
            <div className="absolute right-0 z-10 mt-1 flex min-w-36 flex-col gap-1 rounded-lg border bg-white p-2 shadow-lg">
              {isAuthor && (
                <button
                  type="button"
                  className="min-h-10 rounded px-2 text-left hover:bg-slate-100"
                  onClick={() => {
                    setMessage("");
                    setContent(post.content ?? "");
                    setLinkUrl(post.link_url ?? "");
                    setEditing(true);
                  }}
                  disabled={busy}
                >
                  Modifica
                </button>
              )}
              <button
                type="button"
                className="min-h-10 rounded px-2 text-left text-red-800 hover:bg-red-50"
                onClick={confirmDelete}
                disabled={busy}
              >
                Elimina
              </button>
            </div>
          </details>
        )}
      </header>

      {editing ? (
        <form className="mt-4 space-y-3" onSubmit={saveEdit}>
          <div>
            <label htmlFor={`edit-content-${post.id}`}>Testo</label>
            <textarea
              className="field min-h-24 resize-y"
              id={`edit-content-${post.id}`}
              maxLength={2000}
              value={content}
              onChange={(event) => setContent(event.target.value)}
              disabled={busy}
            />
          </div>
          <div>
            <label htmlFor={`edit-link-${post.id}`}>Link</label>
            <input
              className="field"
              id={`edit-link-${post.id}`}
              type="url"
              value={linkUrl}
              onChange={(event) => setLinkUrl(event.target.value)}
              disabled={busy}
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <button className="button" type="submit" disabled={busy}>
              {busy ? "Salvataggio..." : "Salva modifiche"}
            </button>
            <button className="button bg-slate-600" type="button" onClick={() => setEditing(false)} disabled={busy}>
              Annulla
            </button>
          </div>
        </form>
      ) : (
        <>
          {post.content && (
            <p className="mt-4 break-words whitespace-pre-wrap">{post.content}</p>
          )}
          {link && (
            <a
              className="mt-4 block overflow-hidden rounded-lg border hover:bg-slate-50"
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
              <span className="block p-3">
                <span className="block break-words font-medium">
                  {post.link_title || link}
                </span>
                {post.link_description && (
                  <span className="mt-1 block break-words text-sm text-slate-600">
                    {post.link_description}
                  </span>
                )}
                <span className="mt-2 block break-all text-sm text-blue-800">{link}</span>
              </span>
            </a>
          )}
          {post.image_path && (
            <div className="mt-4">
              {imageError || !post.imageUrl ? (
                <div className="rounded-lg bg-slate-100 p-3 text-sm">
                  <p role="status">La foto non e disponibile al momento.</p>
                  <button className="link mt-2" type="button" onClick={refreshImage} disabled={refreshing}>
                    {refreshing ? "Ricaricamento..." : "Ricarica foto"}
                  </button>
                </div>
              ) : (
                <button
                  className="block max-w-full overflow-hidden rounded-lg focus-visible:outline"
                  type="button"
                  ref={imageButton}
                  onClick={() => setLightboxOpen(true)}
                  aria-label={`Ingrandisci la foto del post di ${post.author.display_name}`}
                >
                  <img
                    className="max-h-[28rem] max-w-full rounded-lg object-contain"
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
      {message && <p className="mt-3 text-sm text-red-800" role="alert" aria-live="polite">{message}</p>}

      {lightboxOpen && post.imageUrl && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Foto del post di ${post.author.display_name}`}
          onKeyDown={onLightboxKeyDown}
        >
          <button
            className="absolute right-4 top-4 min-h-11 rounded-md bg-white px-4 py-2 text-slate-900"
            type="button"
            ref={closeButton}
            onClick={() => setLightboxOpen(false)}
          >
            Chiudi
          </button>
          <img
            className="max-h-[85vh] max-w-full object-contain"
            src={post.imageUrl}
            alt={`Foto condivisa da ${post.author.display_name}`}
            referrerPolicy="no-referrer"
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
