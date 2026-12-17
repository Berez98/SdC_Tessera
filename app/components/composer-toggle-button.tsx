"use client";

import { useEffect, useState } from "react";
import { OPEN_COMPOSER_EVENT } from "./mobile-bottom-nav.tsx";

export const COMPOSER_STATE_EVENT = "sdc:composer-state";
export const CLOSE_COMPOSER_EVENT = "sdc:close-composer";

type Props = {
  mode: "post" | "poll";
  label: string;
};

export function ComposerToggleButton({ mode, label }: Props) {
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    const handleState = (event: Event) => {
      const detail = (event as CustomEvent<{ mode: string; expanded: boolean }>).detail;
      if (detail?.mode === mode) setExpanded(detail.expanded);
    };
    window.addEventListener(COMPOSER_STATE_EVENT, handleState);
    return () => window.removeEventListener(COMPOSER_STATE_EVENT, handleState);
  }, [mode]);

  return (
    <button
      type="button"
      className="button w-full sm:w-auto"
      aria-expanded={expanded}
      aria-controls="composer-panel"
      onClick={() => {
        window.dispatchEvent(
          new CustomEvent(expanded ? CLOSE_COMPOSER_EVENT : OPEN_COMPOSER_EVENT, { detail: mode }),
        );
      }}
    >
      {label}
    </button>
  );
}
