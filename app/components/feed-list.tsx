"use client";

import { useRouter } from "next/navigation.js";
import { useRef, useState } from "react";
import { getFeedPost, loadFeedPage } from "../actions/feed.ts";
import { getFeedPoll } from "../actions/polls.ts";
import type {
  FeedPage,
  FeedCursor,
  FeedItem,
} from "../../lib/feed/queries.ts";
import type { FeedFilter } from "../../lib/feed/types.ts";
import type { FeedPoll } from "../../lib/polls/types.ts";
import type { PostDeletionResult } from "../../lib/feed/action-types.ts";
import { ComposerTabs } from "./composer-tabs.tsx";
import { FeedFilterBar } from "./feed-filter-bar.tsx";
import { PollCard } from "./poll-card.tsx";
import { PostCard } from "./post-card.tsx";

type Props = {
  initialPage: FeedPage | null;
  initialError: string | null;
  currentUserId: string;
  isAdmin: boolean;
  authorId?: string;
  filter?: FeedFilter;
  initialCompose?: "post" | "poll" | null;
  showComposer?: boolean;
  showFilters?: boolean;
  emptyMessage?: string;
};

function mergeFreshPage(current: FeedItem[], fresh: FeedItem[]): FeedItem[] {
  const freshIds = new Set(fresh.map((item) => item.id));
  const merged = new Map(current.map((item) => [item.id, item]));
  fresh.forEach((item) => merged.set(item.id, item));
  return [
    ...fresh,
    ...[...merged.values()].filter((item) => !freshIds.has(item.id)),
  ];
}

const FILTER_LABELS: Record<FeedFilter, string> = {
  all: "Tutti",
  post: "Post",
  poll: "Sondaggi",
};

export function FeedList({
  initialPage,
  initialError,
  currentUserId,
  isAdmin,
  authorId,
  filter = "all",
  initialCompose = null,
  showComposer = true,
  showFilters = false,
  emptyMessage,
}: Props) {
  const router = useRouter();
  const [items, setItems] = useState<FeedItem[]>(initialPage?.items ?? []);
  const [nextCursor, setNextCursor] = useState<FeedCursor | null>(
    initialPage?.nextCursor ?? null,
  );
  const [feedError, setFeedError] = useState(initialError);
  const [pageError, setPageError] = useState("");
  const [feedback, setFeedback] = useState("");
  const [feedbackIsError, setFeedbackIsError] = useState(false);
  const [loading, setLoading] = useState(false);
  const loadingRef = useRef(false);

  const resolvedEmptyMessage = emptyMessage ?? (authorId
    ? "Nessun post pubblicato."
    : filter === "post"
      ? "Nessun post pubblicato."
      : filter === "poll"
        ? "Nessun sondaggio pubblicato."
        : "Il feed e ancora vuoto.");

  async function loadFirstPage() {
    if (loadingRef.current) return;
    loadingRef.current = true;
    setLoading(true);
    setFeedError(null);
    setPageError("");
    try {
      const result = await loadFeedPage(undefined, authorId, filter);
      if (!result.ok) {
        setFeedError(result.message);
        return;
      }
      setItems(result.data.items);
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
      const result = await loadFeedPage(nextCursor, authorId, filter);
      if (!result.ok) {
        setPageError(result.message);
        return;
      }
      setItems((current) => {
        const ids = new Set(current.map((item) => item.id));
        return [...current, ...result.data.items.filter((item) => !ids.has(item.id))];
      });
      setNextCursor(result.data.nextCursor);
    } catch {
      setPageError("Impossibile caricare altri contenuti. Riprova.");
    } finally {
      loadingRef.current = false;
      setLoading(false);
    }
  }

  async function refreshRecentPage(publishedId: string, kind: "post" | "poll") {
    const result = await loadFeedPage(undefined, authorId, filter);
    if (!result.ok) {
      setFeedback(result.message);
      setFeedbackIsError(true);
      return;
    }
    setItems((current) => mergeFreshPage(current, result.data.items));
    setNextCursor((current) => current ?? result.data.nextCursor);
    setFeedError(null);
    const kindLabel = kind === "poll" ? "Sondaggio" : "Post";
    const filterExcludesKind = (filter === "post" && kind === "poll")
      || (filter === "poll" && kind === "post");
    setFeedback(result.data.items.some((item) => item.id === publishedId)
      ? `${kindLabel} pubblicato.`
      : filterExcludesKind
        ? `${kindLabel} pubblicato. Seleziona "Tutti" o "${FILTER_LABELS[filter]}" per vederlo.`
        : `${kindLabel} pubblicato; ricarica il feed per verificarlo.`);
    setFeedbackIsError(false);
  }

  async function refreshOnePost(postId: string) {
    const result = await getFeedPost(postId);
    if (!result.ok) {
      setFeedback(result.message);
      setFeedbackIsError(true);
      return false;
    }
    setItems((current) => current.map((item) =>
      item.itemType === "post" && item.id === postId ? result.data : item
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
    setItems((current) => current.map((item) =>
      item.itemType === "post" && item.id === postId ? result.data : item
    ));
    setFeedback("Modifiche salvate.");
    setFeedbackIsError(false);
  }

  function deleteOnePost(postId: string, result: PostDeletionResult) {
    setItems((current) => current.filter((item) => !(item.itemType === "post" && item.id === postId)));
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

  function updateOnePoll(fresh: FeedPoll) {
    setItems((current) => current.map((item) =>
      item.itemType === "poll" && item.id === fresh.id ? fresh : item
    ));
    setFeedback("");
    setFeedbackIsError(false);
  }

  function deleteOnePoll(pollId: string) {
    setItems((current) => current.filter((item) => !(item.itemType === "poll" && item.id === pollId)));
    if (authorId) {
      router.refresh();
    }
    setFeedback("Sondaggio eliminato.");
    setFeedbackIsError(false);
  }

  async function refreshOnePoll(pollId: string): Promise<FeedPoll | null> {
    const result = await getFeedPoll(pollId);
    if (!result.ok) {
      setFeedback(result.message);
      setFeedbackIsError(true);
      return null;
    }
    updateOnePoll(result.data);
    return result.data;
  }

  return (
    <div className="space-y-5">
      {showComposer && (
        <ComposerTabs
          userId={currentUserId}
          initialCompose={initialCompose}
          onPostCreated={(postId) => void refreshRecentPage(postId, "post")}
          onPollCreated={(pollId) => void refreshRecentPage(pollId, "poll")}
        />
      )}
      {showFilters && <FeedFilterBar filter={filter} />}
      {feedback && (
        <p
          role={feedbackIsError ? "alert" : "status"}
          aria-live="polite"
          className={feedbackIsError
            ? "break-words rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm font-medium text-red-900 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-200"
            : "rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm font-medium text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/50 dark:text-emerald-200"}
        >
          {feedback}
        </p>
      )}
      {feedError && (
        <section className="card border-red-200 dark:border-red-900/60" aria-label="Errore feed">
          <p role="alert" className="text-sm font-medium text-red-700 dark:text-red-400">{feedError}</p>
          <button className="button mt-3" type="button" onClick={loadFirstPage} disabled={loading}>
            {loading ? "Caricamento..." : "Riprova"}
          </button>
        </section>
      )}
      {!feedError && items.length === 0 && (
        <p className="card text-center text-sm text-ink-muted">{resolvedEmptyMessage}</p>
      )}
      {items.map((item) => (item.itemType === "post" ? (
        <PostCard
          key={item.id}
          post={item}
          currentUserId={currentUserId}
          isAdmin={isAdmin}
          onUpdated={updateOnePost}
          onDeleted={deleteOnePost}
          onRefresh={refreshOnePost}
        />
      ) : (
        <PollCard
          key={item.id}
          poll={item}
          currentUserId={currentUserId}
          isAdmin={isAdmin}
          onPollUpdated={updateOnePoll}
          onDeleted={deleteOnePoll}
          onRefresh={refreshOnePoll}
        />
      )))}
      {pageError && (
        <p role="alert" className="text-sm font-medium text-red-700 dark:text-red-400">
          {pageError}
          <button className="link ml-2" type="button" onClick={loadMore} disabled={loading}>
            Riprova
          </button>
        </p>
      )}
      {nextCursor && (
        <button className="button-secondary w-full" type="button" onClick={loadMore} disabled={loading}>
          {loading ? "Caricamento..." : "Carica altri"}
        </button>
      )}
    </div>
  );
}
