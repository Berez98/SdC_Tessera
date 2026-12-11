"use client";

import Link from "next/link.js";
import { useRouter } from "next/navigation.js";
import { useState, type FormEvent } from "react";
import {
  Calendar,
  FileText,
  GitMerge,
  Plus,
  Search,
  Tag,
  X,
} from "lucide-react";
import { getEventColorStyle } from "../../../lib/calendar/colors.ts";
import { formatEventDateItalian } from "../../../lib/calendar/validation.ts";
import type {
  NoteCursor,
  NoteFilterOptions,
  NoteListItem,
} from "../../../lib/notes/types.ts";
import { Avatar } from "../avatar.tsx";

type Props = {
  items: NoteListItem[];
  nextCursor: NoteCursor | null;
  filterOptions: NoteFilterOptions;
  initialQuery: string;
  initialEventId: string;
  initialAuthorId: string;
  initialTag: string;
  initialError?: string | null;
};

export function NotesList({
  items,
  nextCursor,
  filterOptions,
  initialQuery,
  initialEventId,
  initialAuthorId,
  initialTag,
  initialError = null,
}: Props) {
  const router = useRouter();
  const [query, setQuery] = useState(initialQuery);
  const [eventId, setEventId] = useState(initialEventId);
  const [authorId, setAuthorId] = useState(initialAuthorId);
  const [tag, setTag] = useState(initialTag);

  function buildUrl(overrides?: {
    query?: string;
    eventId?: string;
    authorId?: string;
    tag?: string;
    cursor?: NoteCursor | null;
  }) {
    const params = new URLSearchParams();
    const q = (overrides?.query ?? query).trim();
    const ev = overrides?.eventId ?? eventId;
    const au = overrides?.authorId ?? authorId;
    const tg = overrides?.tag ?? tag;
    if (q) params.set("q", q);
    if (ev) params.set("eventId", ev);
    if (au) params.set("authorId", au);
    if (tg) params.set("tag", tg);
    if (overrides?.cursor) {
      params.set("cursorCreatedAt", overrides.cursor.createdAt);
      params.set("cursorId", overrides.cursor.id);
    }
    const qs = params.toString();
    return qs ? `/notes?${qs}` : "/notes";
  }

  function handleSearchSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    router.push(buildUrl());
  }

  function handleReset() {
    setQuery("");
    setEventId("");
    setAuthorId("");
    setTag("");
    router.push("/notes");
  }

  const hasFilters = Boolean(
    initialQuery || initialEventId || initialAuthorId || initialTag,
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span
            aria-hidden="true"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent/10 text-accent"
          >
            <FileText className="h-4 w-4" />
          </span>
          <h1 className="text-2xl font-bold tracking-tight text-ink">Appunti</h1>
        </div>

        <Link href="/notes/new" className="button w-full sm:w-auto">
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>Nuovo appunto</span>
        </Link>
      </div>

      <form className="card space-y-3" onSubmit={handleSearchSubmit}>
        <div className="flex flex-col gap-2 sm:flex-row">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-ink-muted"
              aria-hidden="true"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Cerca negli appunti (titolo o testo)..."
              aria-label="Cerca negli appunti"
              className="field mt-0 pl-10"
            />
          </div>
          <button type="submit" className="button-accent w-full sm:w-auto">
            Cerca
          </button>
          {hasFilters && (
            <button
              type="button"
              onClick={handleReset}
              className="button-secondary w-full sm:w-auto"
            >
              <X className="h-4 w-4" aria-hidden="true" />
              <span>Azzera</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <select
            aria-label="Filtra per evento"
            value={eventId}
            onChange={(e) => {
              const next = e.target.value;
              setEventId(next);
              router.push(buildUrl({ eventId: next }));
            }}
            className="field mt-0 text-sm"
          >
            <option value="">Tutti gli eventi</option>
            {filterOptions.events.map((ev) => (
              <option key={ev.id} value={ev.id}>
                {formatEventDateItalian(ev.event_date)} — {ev.title}
              </option>
            ))}
          </select>

          <select
            aria-label="Filtra per autore"
            value={authorId}
            onChange={(e) => {
              const next = e.target.value;
              setAuthorId(next);
              router.push(buildUrl({ authorId: next }));
            }}
            className="field mt-0 text-sm"
          >
            <option value="">Tutti gli autori</option>
            {filterOptions.authors.map((au) => (
              <option key={au.id} value={au.id}>
                {au.display_name} (@{au.username})
              </option>
            ))}
          </select>

          <select
            aria-label="Filtra per tag"
            value={tag}
            onChange={(e) => {
              const next = e.target.value;
              setTag(next);
              router.push(buildUrl({ tag: next }));
            }}
            className="field mt-0 text-sm"
          >
            <option value="">Tutti i tag</option>
            {filterOptions.tags.map((t) => (
              <option key={t} value={t}>
                #{t}
              </option>
            ))}
          </select>
        </div>
      </form>

      {initialError ? (
        <section className="card border-red-200 dark:border-red-900/60">
          <p role="alert" className="text-sm font-medium text-red-700 dark:text-red-400">
            {initialError}
          </p>
        </section>
      ) : items.length === 0 ? (
        <section className="card space-y-2 py-8 text-center">
          <p className="text-sm font-medium text-ink">
            {hasFilters
              ? "Nessun appunto corrisponde ai filtri selezionati."
              : "Non ci sono ancora appunti pubblicati."}
          </p>
          <p className="text-xs text-ink-muted">
            {hasFilters
              ? "Prova a modificare i criteri di ricerca."
              : "Inizia condividendo il primo verbale o riepilogo."}
          </p>
        </section>
      ) : (
        <>
          <ul className="space-y-3">
            {items.map((note) => {
              const eventStyle = note.event
                ? getEventColorStyle(note.event.color)
                : null;
              return (
                <li key={note.id} className="card space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <h2 className="break-words text-lg font-bold text-ink">
                        <Link href={`/notes/${note.id}`} className="hover:underline">
                          {note.title}
                        </Link>
                      </h2>

                      <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                        <Link
                          href={`/u/${note.author.username}`}
                          className="inline-flex items-center gap-1.5 font-medium text-ink hover:underline"
                        >
                          <Avatar
                            src={note.author.avatarUrl}
                            name={note.author.display_name}
                            themeColor={note.author.theme_color}
                            size="sm"
                          />
                          <span>{note.author.display_name}</span>
                        </Link>
                        <span>·</span>
                        <span>
                          {new Date(note.updated_at).toLocaleDateString("it-IT", {
                            day: "2-digit",
                            month: "short",
                            year: "numeric",
                          })}
                        </span>
                      </div>
                    </div>

                    {note.merged_from_authors.length > 0 && (
                      <span className="badge">
                        <GitMerge className="h-3 w-3" aria-hidden="true" />
                        <span>Unito da {note.merged_from_authors.join(", ")}</span>
                      </span>
                    )}
                  </div>

                  {note.excerpt && (
                    <p className="line-clamp-3 break-words text-sm leading-relaxed text-ink-muted">
                      {note.excerpt}
                    </p>
                  )}

                  <div className="flex flex-wrap items-center gap-2 pt-0.5">
                    {note.event && eventStyle && (
                      <Link
                        href={`/calendar/${note.event.id}`}
                        className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold transition-opacity hover:opacity-85 ${eventStyle.badge}`}
                      >
                        <Calendar className="h-3 w-3" aria-hidden="true" />
                        <span className="max-w-52 truncate">
                          {note.event.title} ({formatEventDateItalian(note.event.event_date)})
                        </span>
                      </Link>
                    )}

                    {note.tags.map((t) => (
                      <Link
                        key={t}
                        href={buildUrl({ tag: t, cursor: null })}
                        className="badge hover:bg-accent/10 hover:text-accent"
                      >
                        <Tag className="h-3 w-3" aria-hidden="true" />
                        <span>#{t}</span>
                      </Link>
                    ))}
                  </div>
                </li>
              );
            })}
          </ul>

          {nextCursor && (
            <div className="flex justify-center pt-2">
              <Link
                href={buildUrl({ cursor: nextCursor })}
                className="button-secondary w-full sm:w-auto"
              >
                Carica appunti più vecchi
              </Link>
            </div>
          )}
        </>
      )}
    </div>
  );
}
