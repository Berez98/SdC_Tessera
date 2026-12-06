"use client";

import { useRouter } from "next/navigation.js";
import { useRef, useState } from "react";
import { getFeedPost, loadFeedPage } from "../actions/feed.ts";
import type {
  FeedPage,
  FeedCursor,
  FeedPost,
} from "../../lib/feed/queries.ts";
import type { PostDeletionResult } from "../../lib/feed/action-types.ts";
import { PostCard } from "./post-card.tsx";
import { PostComposer } from "./post-composer.tsx";

type Props = {
  initialPage: FeedPage | null;
  initialError: string | null;
  currentUserId: string;
  isAdmin: boolean;
  authorId?: string;
  showComposer?: boolean;
  emptyMessage?: string;
};

function mergeFreshPage(current: FeedPost[], fresh: FeedPost[]): FeedPost[] {
  const freshIds = new Set(fresh.map((post) => post.id));
  const merged = new Map(current.map((post) => [post.id, post]));
  fresh.forEach((post) => merged.set(post.id, post));
  return [
    ...fresh,
    ...[...merged.values()].filter((post) => !freshIds.has(post.id)),
  ];
}

export function FeedList({
  initialPage,
  initialError,
  currentUserId,
  isAdmin,
  authorId,
  showComposer = true,
  emptyMessage = "Il feed e ancora vuoto.",
}: Props) {
  const router = useRouter();
  const [posts, setPosts] = useState<FeedPost[]>(initialPage?.posts ?? []);
  const [nextCursor, setNextCursor] = useState<FeedCursor | null>(
    initialPage?.nextCursor ?? null,
  );
  const [feedError, setFeedError] = useState(initialError);
  const [pageError, setPageError] = useState("");
  const [feedback, setFeedback] = useState("");
  const [feedbackIsError, setFeedbackIsError] = useState(false);
  const [loading, setLoading] = useState(false);
  const loadingRef = useRef(false);

  async function loadFirstPage() {
    if (loadingRef.current) return;
    loadingRef.current = true;
    setLoading(true);
    setFeedError(null);
    setPageError("");
    try {
      const result = await loadFeedPage(undefined, authorId);
      if (!result.ok) {
        setFeedError(result.message);
        return;
      }
      setPosts(result.data.posts);
      setNextCursor(result.data.nextCursor);
    } catch {
      setFeedError("Impossibile caricare il feed. Riprova.");
    } finally {
      loadingRef.current = false;
      setLoading(false);
    }
  }

  async function loadMore() {
    if (!nextCursor || loadingRef.current) return;
    loadingRef.current = true;
    setLoading(true);
    setPageError("");
    try {
      const result = await loadFeedPage(nextCursor, authorId);
      if (!result.ok) {
        setPageError(result.message);
        return;
      }
      setPosts((current) => {
        const ids = new Set(current.map((post) => post.id));
        return [...current, ...result.data.posts.filter((post) => !ids.has(post.id))];
      });
      setNextCursor(result.data.nextCursor);
    } catch {
      setPageError("Impossibile caricare altri post. Riprova.");
    } finally {
      loadingRef.current = false;
      setLoading(false);
    }
  }

  async function refreshRecentPage(postId: string) {
    const result = await loadFeedPage(undefined, authorId);
    if (!result.ok) {
      setFeedback(result.message);
      setFeedbackIsError(true);
      return;
    }
    setPosts((current) => mergeFreshPage(current, result.data.posts));
    setNextCursor((current) => current ?? result.data.nextCursor);
    setFeedError(null);
    setFeedback(result.data.posts.some((post) => post.id === postId)
      ? "Post pubblicato."
      : "Post pubblicato; ricarica il feed per verificarlo.");
    setFeedbackIsError(false);
  }

  async function refreshOnePost(postId: string) {
    const result = await getFeedPost(postId);
    if (!result.ok) {
      setFeedback(result.message);
      setFeedbackIsError(true);
      return false;
    }
    setPosts((current) => current.map((post) =>
      post.id === postId ? result.data : post
    ));
    setFeedback("");
    setFeedbackIsError(false);
    return !result.data.imageError && Boolean(result.data.imageUrl);
  }

  async function updateOnePost(postId: string) {
    const result = await getFeedPost(postId);
    if (!result.ok) {
      setFeedback(result.message);
      setFeedbackIsError(true);
      return;
    }
    setPosts((current) => current.map((post) =>
      post.id === postId ? result.data : post
    ));
    setFeedback("Modifiche salvate.");
    setFeedbackIsError(false);
  }

  function deleteOnePost(postId: string, result: PostDeletionResult) {
    setPosts((current) => current.filter((post) => post.id !== postId));
    if (authorId) {
      router.refresh();
    }
    if (result.ok) {
      setFeedback("Post eliminato.");
      setFeedbackIsError(false);
    } else {
      const paths = result.pendingPaths?.join(", ");
      setFeedback(paths
        ? `Post eliminato; file da riconciliare: ${paths}`
        : result.message);
      setFeedbackIsError(true);
    }
  }

  return (
    <div className="space-y-5">
      {showComposer && (
        <PostComposer userId={currentUserId} onCreated={(postId) => void refreshRecentPage(postId)} />
      )}
      {feedback && (
        <p role={feedbackIsError ? "alert" : "status"} aria-live="polite"
          className={feedbackIsError ? "break-words text-red-800" : "text-green-800"}>
          {feedback}
        </p>
      )}
      {feedError && (
        <section className="rounded-lg border border-red-200 bg-white p-4" aria-label="Errore feed">
          <p role="alert" className="text-red-800">{feedError}</p>
          <button className="button mt-3" type="button" onClick={loadFirstPage} disabled={loading}>
            {loading ? "Caricamento..." : "Riprova"}
          </button>
        </section>
      )}
      {!feedError && posts.length === 0 && (
        <p className="rounded-lg border bg-white p-4 text-slate-600">{emptyMessage}</p>
      )}
      {posts.map((post) => (
        <PostCard
          key={post.id}
          post={post}
          currentUserId={currentUserId}
          isAdmin={isAdmin}
          onUpdated={updateOnePost}
          onDeleted={deleteOnePost}
          onRefresh={refreshOnePost}
        />
      ))}
      {pageError && (
        <p role="alert" className="text-red-800">
          {pageError}
          <button className="link ml-2" type="button" onClick={loadMore} disabled={loading}>
            Riprova
          </button>
        </p>
      )}
      {nextCursor && (
        <button className="button w-full" type="button" onClick={loadMore} disabled={loading}>
          {loading ? "Caricamento..." : "Carica altri"}
        </button>
      )}
    </div>
  );
}
