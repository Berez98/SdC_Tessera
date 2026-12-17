"use client";

import { useRef, useState, type FormEvent } from "react";
import { Save } from "lucide-react";
import { createCalendarEvent, updateCalendarEvent } from "../actions/calendar.ts";
import { DEFAULT_EVENT_COLOR, type EventColor } from "../../lib/calendar/colors.ts";
import type { CalendarEventItem } from "../../lib/calendar/types.ts";
import { AutoResizeTextarea } from "./auto-resize-textarea.tsx";
import { CalendarColorPicker } from "./calendar-color-picker.tsx";

type Props = {
  mode: "create" | "edit";
  initialEvent?: CalendarEventItem;
  defaultDate: string;
  onSaved: (event: CalendarEventItem) => void;
  onCancel: () => void;
};

const TITLE_MAX_LENGTH = 300;
const DESCRIPTION_MAX_LENGTH = 2000;
const LOCATION_MAX_LENGTH = 200;

export function CalendarEventForm({
  mode,
  initialEvent,
  defaultDate,
  onSaved,
  onCancel,
}: Props) {
  const [title, setTitle] = useState(initialEvent?.title ?? "");
  const [description, setDescription] = useState(initialEvent?.description ?? "");
  const [location, setLocation] = useState(initialEvent?.location ?? "");
  const [eventDate, setEventDate] = useState(initialEvent?.event_date ?? defaultDate);
  const [eventTime, setEventTime] = useState(initialEvent?.event_time ?? "");
  const [color, setColor] = useState<EventColor>(initialEvent?.color ?? DEFAULT_EVENT_COLOR);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setErrorMessage("");
    setFieldErrors({});

    try {
      const payload = {
        title,
        description: description || null,
        location: location || null,
        eventDate,
        eventTime: eventTime || null,
        color,
      };
      const result = mode === "edit" && initialEvent
        ? await updateCalendarEvent(initialEvent.id, payload)
        : await createCalendarEvent(payload);

      if (!result.ok) {
        setErrorMessage(result.message);
        setFieldErrors(result.fieldErrors ?? {});
        return;
      }

      onSaved(result.event);
    } catch {
      setErrorMessage("Impossibile salvare l'evento. Riprova.");
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  return (
    <form className="space-y-4" onSubmit={submit}>
      <div>
        <label className="font-label text-label-lg text-on-surface" htmlFor="calendar-event-title">
          Nome evento
        </label>
        <input
          className="field"
          id="calendar-event-title"
          type="text"
          maxLength={TITLE_MAX_LENGTH}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          disabled={busy}
          required
          aria-invalid={Boolean(fieldErrors.title)}
          aria-describedby={fieldErrors.title ? "calendar-title-error" : undefined}
          placeholder="Es. Riunione di quartiere"
        />
        {fieldErrors.title && (
          <p className="mt-1 font-body text-body-md text-on-error" id="calendar-title-error">
            {fieldErrors.title}
          </p>
        )}
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label className="font-label text-label-lg text-on-surface" htmlFor="calendar-event-date">
            Data
          </label>
          <input
            className="field"
            id="calendar-event-date"
            type="date"
            value={eventDate}
            onChange={(e) => setEventDate(e.target.value)}
            disabled={busy}
            required
            aria-invalid={Boolean(fieldErrors.eventDate)}
            aria-describedby={fieldErrors.eventDate ? "calendar-date-error" : undefined}
          />
          {fieldErrors.eventDate && (
            <p className="mt-1 font-body text-body-md text-on-error" id="calendar-date-error">
              {fieldErrors.eventDate}
            </p>
          )}
        </div>

        <div>
          <label className="font-label text-label-lg text-on-surface" htmlFor="calendar-event-time">
            Orario (facoltativo)
          </label>
          <input
            className="field"
            id="calendar-event-time"
            type="time"
            value={eventTime}
            onChange={(e) => setEventTime(e.target.value)}
            disabled={busy}
            aria-invalid={Boolean(fieldErrors.eventTime)}
            aria-describedby={fieldErrors.eventTime ? "calendar-time-error" : undefined}
          />
          {fieldErrors.eventTime && (
            <p className="mt-1 font-body text-body-md text-on-error" id="calendar-time-error">
              {fieldErrors.eventTime}
            </p>
          )}
        </div>
      </div>

      <div>
        <label className="font-label text-label-lg text-on-surface" htmlFor="calendar-event-location">
          Luogo (facoltativo)
        </label>
        <input
          className="field"
          id="calendar-event-location"
          type="text"
          maxLength={LOCATION_MAX_LENGTH}
          value={location}
          onChange={(e) => setLocation(e.target.value)}
          disabled={busy}
          aria-invalid={Boolean(fieldErrors.location)}
          aria-describedby={fieldErrors.location ? "calendar-location-error" : undefined}
          placeholder="Es. Sala civica, Piazza centrale..."
        />
        {fieldErrors.location && (
          <p className="mt-1 font-body text-body-md text-on-error" id="calendar-location-error">
            {fieldErrors.location}
          </p>
        )}
      </div>

      <div>
        <label className="font-label text-label-lg text-on-surface" htmlFor="calendar-event-description">
          Descrizione (facoltativa)
        </label>
        <AutoResizeTextarea
          className="field min-h-20"
          id="calendar-event-description"
          maxLength={DESCRIPTION_MAX_LENGTH}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          disabled={busy}
          aria-invalid={Boolean(fieldErrors.description)}
          aria-describedby={fieldErrors.description ? "calendar-description-error" : undefined}
          placeholder="Luogo, programma o note utili..."
        />
        {fieldErrors.description && (
          <p className="mt-1 font-body text-body-md text-on-error" id="calendar-description-error">
            {fieldErrors.description}
          </p>
        )}
      </div>

      <div>
        <CalendarColorPicker
          value={color}
          onChange={setColor}
          disabled={busy}
        />
        {fieldErrors.color && (
          <p className="mt-1 font-body text-body-md text-on-error" role="alert">
            {fieldErrors.color}
          </p>
        )}
      </div>

      {errorMessage && (
        <p role="alert" aria-live="polite" className="font-body text-body-md font-medium text-on-error">
          {errorMessage}
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        <button className="button" type="submit" disabled={busy}>
          <Save className="h-4 w-4" aria-hidden="true" />
          <span>{busy ? "Salvataggio..." : mode === "edit" ? "Salva modifiche" : "Crea evento"}</span>
        </button>
        <button className="button-tonal" type="button" onClick={onCancel} disabled={busy}>
          Annulla
        </button>
      </div>
    </form>
  );
}
