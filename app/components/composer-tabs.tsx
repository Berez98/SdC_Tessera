"use client";

import { useState } from "react";
import { PostComposer } from "./post-composer.tsx";
import { PollComposer } from "./poll-composer.tsx";

type Props = {
  userId: string;
  onPostCreated: (postId: string) => void;
  onPollCreated: (pollId: string) => void;
};

type ComposerMode = "post" | "poll";

export function ComposerTabs({ userId, onPostCreated, onPollCreated }: Props) {
  const [mode, setMode] = useState<ComposerMode>("post");

  return (
    <section className="rounded-xl border bg-white p-4 shadow-sm" aria-labelledby="composer-heading">
      <h2 className="text-lg font-semibold" id="composer-heading">Condividi con il gruppo</h2>
      <div
        className="mt-3 inline-flex rounded-lg border border-slate-300 bg-slate-50 p-1"
        role="radiogroup"
        aria-label="Tipo di contenuto"
      >
        <button
          type="button"
          role="radio"
          aria-checked={mode === "post"}
          onClick={() => setMode("post")}
          className={mode === "post"
            ? "rounded-md bg-slate-900 px-4 py-1.5 text-sm font-medium text-white"
            : "rounded-md px-4 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-100"}
        >
          Post
        </button>
        <button
          type="button"
          role="radio"
          aria-checked={mode === "poll"}
          onClick={() => setMode("poll")}
          className={mode === "poll"
            ? "rounded-md bg-slate-900 px-4 py-1.5 text-sm font-medium text-white"
            : "rounded-md px-4 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-100"}
        >
          Sondaggio
        </button>
      </div>
      <div className="mt-4" hidden={mode !== "post"}>
        <PostComposer userId={userId} onCreated={onPostCreated} />
      </div>
      <div className="mt-4" hidden={mode !== "poll"}>
        <PollComposer onCreated={onPollCreated} />
      </div>
    </section>
  );
}
