"use client";

import Link from "next/link.js";
import { useRouter } from "next/navigation.js";
import { useMemo, useRef, useState, type FormEvent } from "react";
import {
  Calendar,
  FileText,
  GitMerge,
  Pencil,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { formatEventDateItalian } from "../../../lib/calendar/validation.ts";
import type { NoteFilterOptions, NoteListItem } from "../../../lib/notes/types.ts";
import { deleteNote } from "../../actions/notes.ts";
import { ConfirmDialog } from "../confirm-dialog.tsx";

type Props = {
  initialNotes: NoteListItem[];
  filterOptions: NoteFilterOptions;
  initialQuery: string;
  initialEventId: string;
  initialAuthorId: string;
  initialError?: string | null;
};

export function AdminNotesPanel({
  initialNotes,
  filterOptions,
  initialQuery,
  initialEventId,
  initialAuthorId,
  initialError = null,
}: Props) {
  const router = useRouter();
  const [notes, setNotes] = useState<NoteListItem[]>(initialNotes);
  const [query, setQuery] = useState(initialQuery);
  const [eventId, setEventId] = useState(initialEventId);
  const [authorId, setAuthorId] = useState(initialAuthorId);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [confirmDelete, setConfirmDelete] = useState<NoteListItem | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [feedbackIsError, setFeedbackIsError] = useState(false);
  const busyRef = useRef(false);

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const allVisibleSelected =
    notes.length > 0 && notes.every((note) => selectedSet.has(note.id));

  function buildFilterUrl(overrides?: {
    query?: string;
    eventId?: string;
    authorId?: string;
  }) {
    const params = new URLSearchParams();
    const q = (overrides?.query ?? query).trim();
    const ev = overrides?.eventId ?? eventId;
    const au = overrides?.authorId ?? authorId;
    if (q) params.set("q", q);
    if (ev) params.set("eventId", ev);
    if (au) params.set("authorId", au);
    const qs = params.toString();
    return qs ? `/admin/notes?${qs}` : "/admin/notes";
  }

  function toggleSelection(noteId: string) {
    setSelectedIds((current) =>
      current.includes(noteId)
        ? current.filter((id) => id !== noteId)
        : [...current, noteId],
    );
  }

  function toggleAllVisible() {
    if (allVisibleSelected) {
      setSelectedIds([]);
      return;
    }
    setSelectedIds(notes.map((n) => n.id));
  }

  function handleFilterSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    router.push(buildFilterUrl());
  }

  async function executeDelete() {
    if (busyRef.current || !confirmDelete) return;
    busyRef.current = true;
    setBusy(true);
    setFeedback("");
    setFeedbackIsError(false);

    try {
      const targetId = confirmDelete.id;
      const result = await deleteNote(targetId);
      if (!result.ok) {
        setConfirmDelete(null);
        setFeedback(result.message);
        setFeedbackIsError(true);
        return;
      }

      setNotes((current) => current.filter((n) => n.id !== targetId));
      setSelectedIds((current) => current.filter((id) => id !== targetId));
      setConfirmDelete(null);
      setFeedback("Appunto eliminato.");
      router.refresh();
    } catch {
      setConfirmDelete(null);
      setFeedback("Impossibile eliminare l'appunto. Riprova.");
      setFeedbackIsError(true);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  const mergeHref =
    selectedIds.length >= 2
      ? `/admin/notes/merge?ids=${selectedIds.join(",")}`
      : "";

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span
            aria-hidden="true"
            className="icon-tile"
          >
            <FileText className="h-4 w-4" />
          </span>
          <div>
            <h1 className="page-title">
              Gestione appunti
            </h1>
            <p className="font-body text-body-md text-on-surface-variant">
              Modera, modifica o unisci più appunti in un unico verbale.
            </p>
          </div>
        </div>
      </div>

      <form className="card space-y-3" onSubmit={handleFilterSubmit}>
        <div className="flex flex-col gap-2 sm:flex-row">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-on-surface-variant"
              aria-hidden="true"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Cerca per titolo o testo..."
              aria-label="Cerca appunti admin"
              className="field mt-0 pl-10"
            />
          </div>
          <button type="submit" className="button w-full sm:w-auto">
            Filtra
          </button>
          {(initialQuery || initialEventId || initialAuthorId) && (
            <button
              type="button"
              onClick={() => {
                setQuery("");
                setEventId("");
                setAuthorId("");
                router.push("/admin/notes");
              }}
              className="button-tonal w-full sm:w-auto"
            >
              <X className="h-4 w-4" aria-hidden="true" />
              <span>Azzera</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <select
            aria-label="Filtra per evento"
            value={eventId}
            onChange={(e) => {
              const next = e.target.value;
              setEventId(next);
              router.push(buildFilterUrl({ eventId: next }));
            }}
            className="field mt-0"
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
              router.push(buildFilterUrl({ authorId: next }));
            }}
            className="field mt-0"
          >
            <option value="">Tutti gli autori</option>
            {filterOptions.authors.map((au) => (
              <option key={au.id} value={au.id}>
                {au.display_name} (@{au.username})
              </option>
            ))}
          </select>
        </div>
      </form>

      {selectedIds.length > 0 && (
        <div
          role="region"
          aria-label="Azioni selezione multipla"
          className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-primary-soft-border bg-primary-soft p-3.5"
        >
          <p className="text-sm font-semibold text-on-surface">
            {selectedIds.length}{" "}
            {selectedIds.length === 1 ? "appunto selezionato" : "appunti selezionati"}
            {selectedIds.length < 2 && (
              <span className="ml-1.5 font-normal text-on-surface-variant">
                (selezionane almeno 2 per il merge)
              </span>
            )}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setSelectedIds([])}
              className="button-tonal min-h-11 px-3 md:min-h-9"
            >
              Deseleziona
            </button>
            {mergeHref ? (
              <Link href={mergeHref} className="button min-h-11 px-3 md:min-h-9">
                <GitMerge className="h-4 w-4" aria-hidden="true" />
                <span>Unisci selezionati ({selectedIds.length})</span>
              </Link>
            ) : (
              <button
                type="button"
                disabled
                className="button min-h-11 px-3 md:min-h-9"
              >
                <GitMerge className="h-4 w-4" aria-hidden="true" />
                <span>Unisci selezionati ({selectedIds.length})</span>
              </button>
            )}
          </div>
        </div>
      )}

      {feedback && (
        <p
          role={feedbackIsError ? "alert" : "status"}
          className={feedbackIsError
            ? "alert-error"
            : "alert-success"}
        >
          {feedback}
        </p>
      )}

      {initialError ? (
        <section className="card border-error-container">
          <p role="alert" className="font-body text-body-md font-medium text-on-error">
            {initialError}
          </p>
        </section>
      ) : notes.length === 0 ? (
        <section className="card py-8 text-center font-body text-body-md text-on-surface-variant">
          Nessun appunto trovato.
        </section>
      ) : (
        <div className="space-y-3">
          <div className="flex items-center justify-between px-1 font-body text-label-sm text-on-surface-variant">
            <label className="inline-flex min-h-10 cursor-pointer items-center gap-2 font-label text-label-lg text-on-surface">
              <input
                type="checkbox"
                checked={allVisibleSelected}
                onChange={toggleAllVisible}
                className="h-4 w-4 rounded border-outline accent-primary"
              />
              <span>Seleziona tutti ({notes.length})</span>
            </label>
          </div>

          <ul className="space-y-3">
            {notes.map((note) => {
              const checked = selectedSet.has(note.id);
              return (
                <li key={note.id} className="card space-y-2.5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex min-w-0 flex-1 items-start gap-3">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleSelection(note.id)}
                        aria-label={`Seleziona ${note.title}`}
                        className="mt-1 h-5 w-5 shrink-0 rounded border-outline accent-primary"
                      />
                      <div className="min-w-0 flex-1 space-y-1">
                        <Link
                          href={`/notes/${note.id}`}
                          className="block break-words font-body text-body-lg font-semibold text-on-surface hover:underline"
                        >
                          {note.title}
                        </Link>
                        <p className="font-body text-label-sm text-on-surface-variant">
                          {note.author.display_name} (@{note.author.username}) ·{" "}
                          {new Date(note.updated_at).toLocaleDateString("it-IT")}
                        </p>
                        {note.event && (
                          <p className="inline-flex items-center gap-1 font-body text-label-sm text-on-surface-variant">
                            <Calendar className="h-3 w-3" aria-hidden="true" />
                            <span>{note.event.title}</span>
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      <Link
                        href={`/notes/${note.id}/edit`}
                        className="button-tonal min-h-11 px-3 md:min-h-9"
                      >
                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Modifica</span>
                      </Link>
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(note)}
                        disabled={busy}
                        className="button-danger min-h-11 px-3 md:min-h-9"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Elimina</span>
                      </button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <ConfirmDialog
        open={confirmDelete !== null}
        title="Eliminare questo appunto?"
        description="L'appunto verrà rimosso definitivamente."
        confirmLabel="Elimina"
        busy={busy}
        onCancel={() => setConfirmDelete(null)}
        onConfirm={() => void executeDelete()}
      />
    </div>
  );
}
