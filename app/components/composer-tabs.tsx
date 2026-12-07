"use client";

import { useEffect, useRef, useState } from "react";
import { BarChart3, ChevronUp, PenSquare, Sparkles } from "lucide-react";
import { OPEN_COMPOSER_EVENT } from "./mobile-bottom-nav.tsx";
import { PostComposer } from "./post-composer.tsx";
import { PollComposer } from "./poll-composer.tsx";

type Props = {
  userId: string;
  initialCompose?: "post" | "poll" | null;
  onPostCreated: (postId: string) => void;
  onPollCreated: (pollId: string) => void;
};

type ComposerMode = "post" | "poll";

export function ComposerTabs({
  userId,
  initialCompose = null,
  onPostCreated,
  onPollCreated,
}: Props) {
  const [expanded, setExpanded] = useState(initialCompose !== null);
  const [mode, setMode] = useState<ComposerMode>(initialCompose ?? "post");
  const sectionRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const handleOpen = (event: Event) => {
      const detail = (event as CustomEvent<unknown>).detail;
      const targetMode: ComposerMode = detail === "poll" ? "poll" : "post";
      setMode(targetMode);
      setExpanded(true);
      requestAnimationFrame(() => {
        const input = document.getElementById(
          targetMode === "poll" ? "poll-question" : "post-content",
        );
        input?.focus();
      });
    };
    window.addEventListener(OPEN_COMPOSER_EVENT, handleOpen);
    return () => window.removeEventListener(OPEN_COMPOSER_EVENT, handleOpen);
  }, []);

  function openWithMode(nextMode: ComposerMode) {
    setMode(nextMode);
    setExpanded(true);
    requestAnimationFrame(() => {
      const input = document.getElementById(
        nextMode === "poll" ? "poll-question" : "post-content",
      );
      input?.focus();
    });
  }

  return (
    <section
      id="composer-section"
      ref={sectionRef}
      className="card space-y-4"
      aria-labelledby="composer-heading"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span
            aria-hidden="true"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent/10 text-accent"
          >
            <Sparkles className="h-4 w-4" />
          </span>
          <div>
            <h2 className="text-base font-semibold text-ink sm:text-lg" id="composer-heading">
              Condividi con il gruppo
            </h2>
            {!expanded && (
              <p className="text-xs text-ink-muted">
                Pubblica un aggiornamento, una foto, un link o un sondaggio.
              </p>
            )}
          </div>
        </div>

        {expanded ? (
          <button
            type="button"
            aria-expanded="true"
            onClick={() => setExpanded(false)}
            className="button-ghost min-h-10 px-3 text-xs sm:text-sm"
          >
            <ChevronUp className="h-4 w-4" aria-hidden="true" />
            <span>Riduci</span>
          </button>
        ) : (
          <div className="flex w-full flex-wrap gap-2 sm:w-auto">
            <button
              type="button"
              aria-expanded="false"
              onClick={() => openWithMode("post")}
              className="button flex-1 sm:flex-initial"
            >
              <PenSquare className="h-4 w-4" aria-hidden="true" />
              <span>Nuovo post</span>
            </button>
            <button
              type="button"
              aria-expanded="false"
              onClick={() => openWithMode("poll")}
              className="button-secondary flex-1 sm:flex-initial"
            >
              <BarChart3 className="h-4 w-4" aria-hidden="true" />
              <span>Nuovo sondaggio</span>
            </button>
          </div>
        )}
      </div>

      <div hidden={!expanded} className="space-y-4 border-t border-border-subtle pt-4">
        <div
          className="inline-flex rounded-xl border border-border-subtle bg-surface-muted p-1"
          role="radiogroup"
          aria-label="Tipo di contenuto"
        >
          <button
            type="button"
            role="radio"
            aria-checked={mode === "post"}
            onClick={() => setMode("post")}
            className={mode === "post"
              ? "inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-surface px-4 py-1.5 text-sm font-semibold text-ink shadow-xs"
              : "inline-flex min-h-9 items-center gap-1.5 rounded-lg px-4 py-1.5 text-sm font-medium text-ink-muted transition-colors hover:text-ink"}
          >
            <PenSquare className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Post</span>
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={mode === "poll"}
            onClick={() => setMode("poll")}
            className={mode === "poll"
              ? "inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-surface px-4 py-1.5 text-sm font-semibold text-ink shadow-xs"
              : "inline-flex min-h-9 items-center gap-1.5 rounded-lg px-4 py-1.5 text-sm font-medium text-ink-muted transition-colors hover:text-ink"}
          >
            <BarChart3 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Sondaggio</span>
          </button>
        </div>

        <div hidden={mode !== "post"}>
          <PostComposer userId={userId} onCreated={onPostCreated} />
        </div>
        <div hidden={mode !== "poll"}>
          <PollComposer onCreated={onPollCreated} />
        </div>
      </div>
    </section>
  );
}
