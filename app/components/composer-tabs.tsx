"use client";

import { useEffect, useRef, useState } from "react";
import { BarChart3, ChevronUp, PenSquare } from "lucide-react";
import { OPEN_COMPOSER_EVENT } from "./mobile-bottom-nav.tsx";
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
  const sectionRef = useRef<HTMLElement>(null);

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
    window.addEventListener(OPEN_COMPOSER_EVENT, handleOpen);
    return () => window.removeEventListener(OPEN_COMPOSER_EVENT, handleOpen);
  }, [mode]);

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
  const subtitle = isPoll
    ? "Chiedi un parere o organizza una votazione del gruppo."
    : "Pubblica un aggiornamento, una foto o un link.";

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
            <Icon className="h-4 w-4" />
          </span>
          <div>
            <h2 className="text-base font-semibold text-ink sm:text-lg" id="composer-heading">
              {heading}
            </h2>
            {!expanded && (
              <p className="text-xs text-ink-muted">
                {subtitle}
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
          <button
            type="button"
            aria-expanded="false"
            onClick={openComposer}
            className="button w-full sm:w-auto"
          >
            <Icon className="h-4 w-4" aria-hidden="true" />
            <span>{heading}</span>
          </button>
        )}
      </div>

      <div hidden={!expanded} className="border-t border-border-subtle pt-4">
        {isPoll ? (
          <PollComposer onCreated={(id) => onPollCreated?.(id)} />
        ) : (
          <PostComposer userId={userId} onCreated={(id) => onPostCreated?.(id)} />
        )}
      </div>
    </section>
  );
}
