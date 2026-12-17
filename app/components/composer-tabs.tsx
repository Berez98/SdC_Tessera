"use client";

import { useEffect, useState } from "react";
import { BarChart3, ChevronUp, PenSquare, Plus } from "lucide-react";
import { OPEN_COMPOSER_EVENT } from "./mobile-bottom-nav.tsx";
import { CLOSE_COMPOSER_EVENT, COMPOSER_STATE_EVENT } from "./composer-toggle-button.tsx";
import { PostComposer } from "./post-composer.tsx";
import { PollComposer } from "./poll-composer.tsx";

export type ComposerMode = "post" | "poll";

type Props = {
  userId: string;
  mode?: ComposerMode;
  initialCompose?: ComposerMode | null;
  onPostCreated?: (postId: string) => void;
  onPollCreated?: (pollId: string) => void;
};

export function ComposerTabs({
  userId,
  mode = "post",
  initialCompose = null,
  onPostCreated,
  onPollCreated,
}: Props) {
  const [expanded, setExpanded] = useState(initialCompose === mode);

  useEffect(() => {
    const handleOpen = (event: Event) => {
      const detail = (event as CustomEvent<unknown>).detail;
      if (detail && detail !== mode) return;
      setExpanded(true);
      requestAnimationFrame(() => {
        const input = document.getElementById(
          mode === "poll" ? "poll-question" : "post-content",
        );
        input?.focus();
      });
    };
    const handleClose = (event: Event) => {
      const detail = (event as CustomEvent<unknown>).detail;
      if (detail && detail !== mode) return;
      setExpanded(false);
    };
    window.addEventListener(OPEN_COMPOSER_EVENT, handleOpen);
    window.addEventListener(CLOSE_COMPOSER_EVENT, handleClose);
    return () => {
      window.removeEventListener(OPEN_COMPOSER_EVENT, handleOpen);
      window.removeEventListener(CLOSE_COMPOSER_EVENT, handleClose);
    };
  }, [mode]);

  useEffect(() => {
    window.dispatchEvent(
      new CustomEvent(COMPOSER_STATE_EVENT, { detail: { mode, expanded } }),
    );
  }, [mode, expanded]);

  function openComposer() {
    setExpanded(true);
    requestAnimationFrame(() => {
      const input = document.getElementById(
        mode === "poll" ? "poll-question" : "post-content",
      );
      input?.focus();
    });
  }

  const isPoll = mode === "poll";
  const Icon = isPoll ? BarChart3 : PenSquare;
  const heading = isPoll ? "Nuovo sondaggio" : "Nuovo post";
  const triggerText = isPoll
    ? "Chiedi un parere o organizza una votazione del gruppo."
    : "Scrivi un aggiornamento o incolla un link...";

  return (
    <section
      id="composer-section"
      aria-label={heading}
      className={expanded ? "card-panel space-y-4" : "space-y-3"}
    >
      {expanded ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span aria-hidden="true" className="icon-tile">
              <Icon className="h-4 w-4" />
            </span>
            <h2 id="composer-heading" className="font-headline text-headline-md text-on-surface">
              {heading}
            </h2>
          </div>
          <button
            type="button"
            aria-expanded="true"
            aria-controls="composer-panel"
            onClick={() => setExpanded(false)}
            className="button-ghost min-h-9 px-3 text-label-sm md:min-h-0"
          >
            <ChevronUp className="h-4 w-4" aria-hidden="true" />
            <span>Riduci</span>
          </button>
        </div>
      ) : (
        <button
          type="button"
          aria-expanded="false"
          aria-controls="composer-panel"
          onClick={openComposer}
          className="flex min-h-11 w-full items-center gap-gutter-md rounded-md border border-outline-variant bg-surface-container p-gutter-md text-left transition-colors hover:bg-surface-container-high"
        >
          <span aria-hidden="true" className="icon-tile h-8 w-8">
            <Plus className="h-4 w-4" />
          </span>
          <span className="min-w-0 flex-1 truncate font-body text-body-md text-on-surface-variant">
            {triggerText}
          </span>
        </button>
      )}

      <div id="composer-panel" hidden={!expanded} className="border-t border-outline-variant pt-4">
        {isPoll ? (
          <PollComposer onCreated={(id) => onPollCreated?.(id)} />
        ) : (
          <PostComposer userId={userId} onCreated={(id) => onPostCreated?.(id)} />
        )}
      </div>
    </section>
  );
}
