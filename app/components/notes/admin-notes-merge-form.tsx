"use client";

import Link from "next/link.js";
import { useRouter } from "next/navigation.js";
import { useMemo, useRef, useState, type FormEvent } from "react";
import { GitMerge } from "lucide-react";
import { MarkdownEditor, clearNoteDraft } from "../../../components/notes/MarkdownEditor.tsx";
import type { CalendarEventItem } from "../../../lib/calendar/types.ts";
import { formatEventDateItalian } from "../../../lib/calendar/validation.ts";
import type { NoteListItem } from "../../../lib/notes/types.ts";
import { mergeNotesAsAdmin } from "../../actions/notes.ts";

type Props = {
  sourceNotes: NoteListItem[];
  events: CalendarEventItem[];
};

function buildInitialMergedContent(notes: NoteListItem[]): string {
  return notes
    .map(
      (note) =>
        `## Appunti di ${note.author.display_name} (@${note.author.username})\n\n${note.content.trim()}`,
    )
    .join("\n\n---\n\n");
}

function resolveSharedEventId(notes: NoteListItem[]): string {
  const firstEventId = notes[0]?.event_id ?? "";
  if (!firstEventId) return "";
  return notes.every((note) => note.event_id === firstEventId)
    ? firstEventId
    : "";
}

function buildSuggestedTitle(notes: NoteListItem[]): string {
  const sharedEvent =
    notes[0]?.event && notes.every((n) => n.event_id === notes[0].event_id)
      ? notes[0].event
      : null;
  const candidate = sharedEvent
    ? `Appunti — ${sharedEvent.title}`
    : notes[0]?.title ?? "Appunti unificati";
  return Array.from(candidate).slice(0, 150).join("");
}

function buildMergedTags(notes: NoteListItem[]): string {
  const merged: string[] = [];
  const seen = new Set<string>();
  for (const note of notes) {
    for (const raw of note.tags) {
      const clean = raw.trim().toLowerCase();
      if (clean && !seen.has(clean)) {
        seen.add(clean);
        merged.push(clean);
      }
      if (merged.length >= 5) return merged.join(", ");
    }
  }
  return merged.join(", ");
}

export function AdminNotesMergeForm({ sourceNotes, events }: Props) {
  const router = useRouter();
  const draftKey = useMemo(
    () => `sdc:note-draft:merge:${sourceNotes.map((n) => n.id).join(",")}`,
    [sourceNotes],
  );

  const [title, setTitle] = useState(() => buildSuggestedTitle(sourceNotes));
  const [content, setContent] = useState(() => buildInitialMergedContent(sourceNotes));
  const [eventId, setEventId] = useState(() => resolveSharedEventId(sourceNotes));
  const [tagsText, setTagsText] = useState(() => buildMergedTags(sourceNotes));
  // Sicurezza: deselezionato per default
  const [deleteSources, setDeleteSources] = useState(false);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setErrorMessage("");
    setFieldErrors({});

    try {
      const result = await mergeNotesAsAdmin({
        sourceNoteIds: sourceNotes.map((n) => n.id),
        title,
        content,
        eventId: eventId || null,
        tags: tagsText,
        deleteSources,
      });

      if (!result.ok) {
        setErrorMessage(result.message);
        setFieldErrors(result.fieldErrors ?? {});
        return;
      }

      clearNoteDraft(draftKey);
      router.push(`/notes/${result.noteId}`);
      router.refresh();
    } catch {
      setErrorMessage("Impossibile completare il merge. Riprova.");
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  return (
    <form className="space-y-5" onSubmit={handleSubmit}>
      <div className="rounded-xl border border-border-subtle bg-surface-muted/50 p-3.5 text-sm">
        <p className="font-semibold text-ink">
          Stai unendo {sourceNotes.length} appunti:
        </p>
        <ul className="mt-1.5 list-disc space-y-1 pl-5 text-xs text-ink-muted">
          {sourceNotes.map((note) => (
            <li key={note.id}>
              <span className="font-medium text-ink">{note.title}</span> —{" "}
              {note.author.display_name} (@{note.author.username})
            </li>
          ))}
        </ul>
      </div>

      <div>
        <label className="text-sm font-medium text-ink" htmlFor="merge-note-title">
          Titolo del documento unificato
        </label>
        <input
          id="merge-note-title"
          type="text"
          className="field"
          maxLength={150}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          disabled={busy}
          required
          aria-invalid={Boolean(fieldErrors.title)}
        />
        {fieldErrors.title && (
          <p className="mt-1 text-sm text-red-700 dark:text-red-400">
            {fieldErrors.title}
          </p>
        )}
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label className="text-sm font-medium text-ink" htmlFor="merge-note-event">
            Evento collegato (facoltativo)
          </label>
          <select
            id="merge-note-event"
            className="field"
            value={eventId}
            onChange={(e) => setEventId(e.target.value)}
            disabled={busy}
          >
            <option value="">Nessun evento collegato</option>
            {events.map((ev) => (
              <option key={ev.id} value={ev.id}>
                {formatEventDateItalian(ev.event_date)} — {ev.title}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="text-sm font-medium text-ink" htmlFor="merge-note-tags">
            Tag (max 5 separati da virgola)
          </label>
          <input
            id="merge-note-tags"
            type="text"
            className="field"
            value={tagsText}
            onChange={(e) => setTagsText(e.target.value)}
            disabled={busy}
            aria-invalid={Boolean(fieldErrors.tags)}
          />
          {fieldErrors.tags && (
            <p className="mt-1 text-sm text-red-700 dark:text-red-400">
              {fieldErrors.tags}
            </p>
          )}
        </div>
      </div>

      <div className="space-y-1.5">
        <label className="text-sm font-medium text-ink" htmlFor="merge-note-content">
          Contenuto unificato (modificabile prima del salvataggio)
        </label>
        <MarkdownEditor
          id="merge-note-content"
          value={content}
          onChange={setContent}
          draftKey={draftKey}
          draftTitle={title}
          onRestoreTitle={setTitle}
          disabled={busy}
          ariaInvalid={Boolean(fieldErrors.content)}
        />
        {fieldErrors.content && (
          <p className="text-sm text-red-700 dark:text-red-400">
            {fieldErrors.content}
          </p>
        )}
      </div>

      <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border border-amber-300/80 bg-amber-50/70 px-3.5 py-2.5 text-sm font-medium text-amber-950 dark:border-amber-800/70 dark:bg-amber-950/30 dark:text-amber-200">
        <input
          type="checkbox"
          checked={deleteSources}
          onChange={(e) => setDeleteSources(e.target.checked)}
          disabled={busy}
          className="h-5 w-5 rounded border-slate-300 accent-accent dark:border-zinc-700"
        />
        <span>Elimina gli appunti originali dopo il merge</span>
      </label>

      {errorMessage && (
        <p role="alert" aria-live="polite" className="text-sm font-medium text-red-700 dark:text-red-400">
          {errorMessage}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <button type="submit" disabled={busy} className="button w-full sm:w-auto">
          <GitMerge className="h-4 w-4" aria-hidden="true" />
          <span>{busy ? "Unione in corso..." : "Conferma e crea appunto unito"}</span>
        </button>
        <Link href="/admin/notes" className="button-secondary w-full sm:w-auto">
          Annulla
        </Link>
      </div>
    </form>
  );
}
