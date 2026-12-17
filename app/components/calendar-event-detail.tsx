"use client";

import Link from "next/link.js";
import { useRouter } from "next/navigation.js";
import { useRef, useState } from "react";
import {
  ArrowLeft,
  Calendar as CalendarIcon,
  Clock,
  FileText,
  GitMerge,
  MapPin,
  Pencil,
  Plus,
  Trash2,
  Users,
} from "lucide-react";
import { deleteCalendarEvent } from "../actions/calendar.ts";
import { getEventColorStyle } from "../../lib/calendar/colors.ts";
import type { CalendarEventItem } from "../../lib/calendar/types.ts";
import { formatEventDateItalian } from "../../lib/calendar/validation.ts";
import type { NoteListItem } from "../../lib/notes/types.ts";
import { Avatar } from "./avatar.tsx";
import { CalendarEventForm } from "./calendar-event-form.tsx";
import { ConfirmDialog } from "./confirm-dialog.tsx";

type Props = {
  initialEvent: CalendarEventItem;
  notes: NoteListItem[];
  viewerNoteId: string | null;
  canManageEvent: boolean;
  isAdmin: boolean;
};

export function CalendarEventDetail({
  initialEvent,
  notes,
  viewerNoteId,
  canManageEvent,
  isAdmin,
}: Props) {
  const router = useRouter();
  const [event, setEvent] = useState<CalendarEventItem>(initialEvent);
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const busyRef = useRef(false);

  const style = getEventColorStyle(event.color);
  const mergeHref =
    notes.length >= 2
      ? `/admin/notes/merge?ids=${notes.map((n) => n.id).join(",")}`
      : null;

  async function handleDelete() {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setErrorMessage("");
    try {
      const result = await deleteCalendarEvent(event.id);
      if (!result.ok) {
        setConfirmDelete(false);
        setErrorMessage(result.message);
        return;
      }
      router.push("/calendar");
      router.refresh();
    } catch {
      setConfirmDelete(false);
      setErrorMessage("Impossibile eliminare l'evento. Riprova.");
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <Link
          href={`/calendar?mese=${event.event_date.slice(0, 7)}&giorno=${event.event_date}`}
          className="inline-flex min-h-11 items-center gap-1.5 font-body text-body-md font-medium text-on-surface-variant transition-colors hover:text-on-surface"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Torna al calendario</span>
        </Link>
      </div>

      {errorMessage && (
        <p
          role="alert"
          className="alert-error"
        >
          {errorMessage}
        </p>
      )}

      {editing ? (
        <section className="card space-y-3" aria-label="Modifica evento">
          <h1 className="font-headline text-headline-md text-on-surface">Modifica evento</h1>
          <CalendarEventForm
            mode="edit"
            initialEvent={event}
            defaultDate={event.event_date}
            onSaved={(saved) => {
              setEvent(saved);
              setEditing(false);
              router.refresh();
            }}
            onCancel={() => setEditing(false)}
          />
        </section>
      ) : (
        <section className={`card space-y-4 ${style.border}`}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 flex-1 space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 font-label text-label-sm ${style.badge}`}>
                  <span className={`h-2 w-2 rounded-full ${style.dot}`} aria-hidden="true" />
                  <span>{style.label}</span>
                </span>
                <span className="inline-flex items-center gap-1 font-mono text-mono-md text-on-surface-variant">
                  <CalendarIcon className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{formatEventDateItalian(event.event_date)}</span>
                </span>
                {event.event_time && (
                  <span className="inline-flex items-center gap-1 font-mono text-mono-md text-on-surface-variant">
                    <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{event.event_time}</span>
                  </span>
                )}
              </div>

              <h1 className="break-words page-title">
                {event.title}
              </h1>

              {event.location && (
                <p className="inline-flex items-center gap-1.5 font-body text-body-md text-on-surface-variant">
                  <MapPin className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                  <span className="break-words">{event.location}</span>
                </p>
              )}
            </div>

            {canManageEvent && (
              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  className="button-tonal min-h-11 px-3 md:min-h-9"
                  disabled={busy}
                  onClick={() => setEditing(true)}
                >
                  <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Modifica</span>
                </button>
                <button
                  type="button"
                  className="button-danger min-h-11 px-3 md:min-h-9"
                  disabled={busy}
                  onClick={() => setConfirmDelete(true)}
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Elimina</span>
                </button>
              </div>
            )}
          </div>

          {event.description && (
            <p className="break-words whitespace-pre-wrap font-body text-body-md text-on-surface-variant">
              {event.description}
            </p>
          )}

          {event.source_poll_id && (
            <div className="space-y-2 rounded-md border border-outline-variant bg-surface-container p-3">
              <p className="flex items-center gap-1.5 font-body text-label-sm font-semibold text-on-surface">
                <Users className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                <span>
                  Utenti che hanno selezionato questa data ({event.voters.length})
                </span>
              </p>
              {event.sourcePollQuestion && (
                <p className="text-on-surface-variant">
                  Sondaggio: {event.sourcePollQuestion}
                </p>
              )}
              {event.voters.length > 0 ? (
                <ul className="flex flex-wrap gap-2">
                  {event.voters.map((voter) => (
                    <li key={voter.id}>
                      <Link
                        href={`/u/${voter.username}`}
                        className="inline-flex items-center gap-1.5 rounded-full border border-outline-variant bg-surface-container-lowest px-2.5 py-1 font-body text-label-sm font-medium text-on-surface transition-colors hover:bg-surface-container"
                      >
                        <Avatar
                          src={voter.avatarUrl}
                          name={voter.display_name}
                          themeColor={voter.theme_color}
                          size="sm"
                        />
                        <span className="max-w-36 truncate">{voter.display_name}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-on-surface-variant">Nessun votante registrato.</p>
              )}
            </div>
          )}
        </section>
      )}

      <section className="space-y-4" aria-labelledby="event-notes-heading">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <FileText className="h-5 w-5 text-primary" aria-hidden="true" />
            <h2 id="event-notes-heading" className="font-headline text-headline-md text-on-surface">
              Appunti dell&apos;incontro ({notes.length})
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {viewerNoteId ? (
              <Link href={`/notes/${viewerNoteId}/edit`} className="button w-full sm:w-auto">
                <Pencil className="h-4 w-4" aria-hidden="true" />
                <span>Modifica i tuoi appunti</span>
              </Link>
            ) : (
              <Link href={`/notes/new?eventId=${event.id}`} className="button w-full sm:w-auto">
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>Scrivi i tuoi appunti</span>
              </Link>
            )}

            {isAdmin && mergeHref && (
              <Link href={mergeHref} className="button-tonal w-full sm:w-auto">
                <GitMerge className="h-4 w-4" aria-hidden="true" />
                <span>Unisci appunti di questo incontro</span>
              </Link>
            )}
          </div>
        </div>

        {notes.length === 0 ? (
          <div className="card text-center font-body text-body-md text-on-surface-variant">
            Nessun appunto ancora condiviso per questo incontro.
          </div>
        ) : (
          <ul className="space-y-3">
            {notes.map((note) => (
              <li key={note.id} className="card space-y-2.5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1 space-y-1">
                    <Link
                      href={`/notes/${note.id}`}
                      className="block break-words font-body text-body-lg font-semibold text-on-surface hover:underline"
                    >
                      {note.title}
                    </Link>
                    <div className="flex flex-wrap items-center gap-2 text-on-surface-variant">
                      <Link
                        href={`/u/${note.author.username}`}
                        className="inline-flex items-center gap-1.5 font-medium text-on-surface hover:underline"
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
                      Unito da {note.merged_from_authors.join(", ")}
                    </span>
                  )}
                </div>

                {note.excerpt && (
                  <p className="line-clamp-2 break-words font-body text-body-md text-on-surface-variant">
                    {note.excerpt}
                  </p>
                )}

                {note.tags.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {note.tags.map((tag) => (
                      <Link
                        key={tag}
                        href={`/notes?tag=${encodeURIComponent(tag)}`}
                        className="badge-chip hover:text-primary"
                      >
                        #{tag}
                      </Link>
                    ))}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <ConfirmDialog
        open={confirmDelete}
        title="Eliminare questo evento?"
        description="L'evento verrà rimosso dal calendario. Gli eventuali appunti collegati resteranno salvati."
        confirmLabel="Elimina"
        busy={busy}
        onCancel={() => setConfirmDelete(false)}
        onConfirm={() => void handleDelete()}
      />
    </div>
  );
}
