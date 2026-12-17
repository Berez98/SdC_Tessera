"use client";

import Link from "next/link.js";
import { useRouter } from "next/navigation.js";
import { useRef, useState, type FormEvent } from "react";
import { Save } from "lucide-react";
import { MarkdownEditor, clearNoteDraft } from "../../../components/notes/MarkdownEditor.tsx";
import { formatEventDateItalian } from "../../../lib/calendar/validation.ts";
import type { CalendarEventItem } from "../../../lib/calendar/types.ts";
import { createNote, updateNote } from "../../actions/notes.ts";

type Props = {
  mode: "create" | "edit";
  events: CalendarEventItem[];
  initialNote?: {
    id: string;
    title: string;
    content: string;
    event_id: string | null;
    tags: string[];
  };
  initialEventId?: string | null;
};

export function NoteForm({
  mode,
  events,
  initialNote,
  initialEventId = null,
}: Props) {
  const router = useRouter();
  const draftKey =
    mode === "edit" && initialNote
      ? `sdc:note-draft:edit:${initialNote.id}`
      : "sdc:note-draft:new";

  const [title, setTitle] = useState(initialNote?.title ?? "");
  const [content, setContent] = useState(initialNote?.content ?? "");
  const [eventId, setEventId] = useState(
    initialNote?.event_id ?? initialEventId ?? "",
  );
  const [tagsText, setTagsText] = useState(
    initialNote?.tags.join(", ") ?? "",
  );
  const [sendNotification, setSendNotification] = useState(true);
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
      const payload = {
        title,
        content,
        eventId: eventId || null,
        tags: tagsText,
        sendNotification: mode === "create" ? sendNotification : false,
      };
      const result =
        mode === "edit" && initialNote
          ? await updateNote(initialNote.id, payload)
          : await createNote(payload);

      if (!result.ok) {
        setErrorMessage(result.message);
        setFieldErrors(result.fieldErrors ?? {});
        return;
      }

      clearNoteDraft(draftKey);
      router.push(`/notes/${result.noteId}`);
      router.refresh();
    } catch {
      setErrorMessage("Impossibile salvare l'appunto. Riprova.");
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  return (
    <form className="space-y-5" onSubmit={handleSubmit}>
      <div>
        <label className="font-label text-label-lg text-on-surface" htmlFor="note-title">
          Titolo
        </label>
        <input
          id="note-title"
          type="text"
          className="field"
          maxLength={150}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          disabled={busy}
          required
          aria-invalid={Boolean(fieldErrors.title)}
          aria-describedby={fieldErrors.title ? "note-title-error" : undefined}
          placeholder="Es. Verbale riunione di quartiere"
        />
        {fieldErrors.title && (
          <p id="note-title-error" className="mt-1 font-body text-body-md text-on-error">
            {fieldErrors.title}
          </p>
        )}
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label className="font-label text-label-lg text-on-surface" htmlFor="note-event-id">
            Evento collegato (facoltativo)
          </label>
          <select
            id="note-event-id"
            className="field"
            value={eventId}
            onChange={(e) => setEventId(e.target.value)}
            disabled={busy}
            aria-invalid={Boolean(fieldErrors.eventId)}
          >
            <option value="">Nessun evento collegato</option>
            {events.map((ev) => (
              <option key={ev.id} value={ev.id}>
                {formatEventDateItalian(ev.event_date)} — {ev.title}
              </option>
            ))}
          </select>
          {fieldErrors.eventId && (
            <p className="mt-1 font-body text-body-md text-on-error">
              {fieldErrors.eventId}
            </p>
          )}
        </div>

        <div>
          <label className="font-label text-label-lg text-on-surface" htmlFor="note-tags">
            Tag (facoltativi, max 5 separati da virgola)
          </label>
          <input
            id="note-tags"
            type="text"
            className="field"
            value={tagsText}
            onChange={(e) => setTagsText(e.target.value)}
            disabled={busy}
            aria-invalid={Boolean(fieldErrors.tags)}
            placeholder="Es. verbale, bilancio, quartiere"
          />
          {fieldErrors.tags && (
            <p className="mt-1 font-body text-body-md text-on-error">
              {fieldErrors.tags}
            </p>
          )}
        </div>
      </div>

      <div className="space-y-1.5">
        <label className="font-label text-label-lg text-on-surface" htmlFor="note-content">
          Contenuto (Markdown)
        </label>
        <MarkdownEditor
          id="note-content"
          value={content}
          onChange={setContent}
          draftKey={draftKey}
          draftTitle={title}
          onRestoreTitle={setTitle}
          disabled={busy}
          ariaInvalid={Boolean(fieldErrors.content)}
          ariaDescribedBy={fieldErrors.content ? "note-content-error" : undefined}
        />
        {fieldErrors.content && (
          <p id="note-content-error" className="font-body text-body-md text-on-error">
            {fieldErrors.content}
          </p>
        )}
      </div>

      {mode === "create" && (
        <label className="flex min-h-11 cursor-pointer items-center gap-3 font-body text-body-md text-on-surface">
          <input
            type="checkbox"
            checked={sendNotification}
            onChange={(e) => setSendNotification(e.target.checked)}
            disabled={busy}
            className="h-5 w-5 rounded border-outline accent-primary"
          />
          <span>Invia notifica al gruppo</span>
        </label>
      )}

      {errorMessage && (
        <p role="alert" aria-live="polite" className="font-body text-body-md font-medium text-on-error">
          {errorMessage}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <button type="submit" disabled={busy} className="button w-full sm:w-auto">
          <Save className="h-4 w-4" aria-hidden="true" />
          <span>
            {busy
              ? "Salvataggio..."
              : mode === "edit"
                ? "Salva modifiche"
                : "Pubblica appunto"}
          </span>
        </button>
        <Link
          href={mode === "edit" && initialNote ? `/notes/${initialNote.id}` : "/notes"}
          className="button-tonal w-full sm:w-auto"
        >
          Annulla
        </Link>
      </div>
    </form>
  );
}
