"use client";

import { useRef, useState, type FormEvent } from "react";
import { updatePoll } from "../actions/polls.ts";
import { getEventColor, type EventColor } from "../../lib/calendar/colors.ts";
import type { FeedPoll } from "../../lib/polls/types.ts";
import { datetimeLocalToIso, isoToDatetimeLocal } from "../../lib/polls/datetime.ts";
import { AutoResizeTextarea } from "./auto-resize-textarea.tsx";
import { CalendarColorPicker } from "./calendar-color-picker.tsx";

type Props = {
  poll: FeedPoll;
  onSaved: (poll: FeedPoll) => void;
  onCancel: () => void;
};

const QUESTION_MAX_LENGTH = 300;
const DESCRIPTION_MAX_LENGTH = 1000;

export function PollEditForm({ poll, onSaved, onCancel }: Props) {
  const isEvent = poll.poll_type === "event";
  const isResolvedEvent = isEvent && poll.resolution_status === "resolved";

  const [question, setQuestion] = useState(poll.question);
  const [description, setDescription] = useState(poll.description ?? "");
  const [eventColor, setEventColor] = useState<EventColor>(getEventColor(poll.event_color));
  const [closesAtValue, setClosesAtValue] = useState(isoToDatetimeLocal(poll.closes_at));
  const [closesAtTouched, setClosesAtTouched] = useState(false);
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
      const closesAt = !closesAtTouched
        ? undefined
        : datetimeLocalToIso(closesAtValue);
      const result = await updatePoll(poll.id, {
        question,
        description: description || null,
        closesAt,
        ...(isEvent && !isResolvedEvent ? { eventColor } : {}),
      });
      if (!result.ok) {
        setErrorMessage(result.message);
        setFieldErrors(result.fieldErrors ?? {});
        return;
      }
      onSaved(result.poll);
    } catch {
      setErrorMessage("Impossibile salvare le modifiche. Riprova.");
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  return (
    <form className="space-y-4" onSubmit={submit}>
      <div>
        <label className="font-label text-label-lg text-on-surface" htmlFor="poll-edit-question">
          {isEvent ? "Nome evento" : "Domanda"}
        </label>
        <AutoResizeTextarea
          className="field min-h-16"
          id="poll-edit-question"
          maxLength={QUESTION_MAX_LENGTH}
          value={question}
          onChange={(event) => setQuestion(event.target.value)}
          disabled={busy}
          aria-invalid={Boolean(fieldErrors.question)}
          aria-describedby={fieldErrors.question ? "poll-edit-question-error" : "poll-edit-question-help"}
        />
        <p className="mt-1 text-right font-body text-label-sm text-on-surface-variant" id="poll-edit-question-help">
          {Array.from(question).length}/{QUESTION_MAX_LENGTH}
        </p>
        {fieldErrors.question && (
          <p className="font-body text-body-md text-on-error" id="poll-edit-question-error">{fieldErrors.question}</p>
        )}
      </div>
      <div>
        <label className="font-label text-label-lg text-on-surface" htmlFor="poll-edit-description">Descrizione (facoltativa)</label>
        <AutoResizeTextarea
          className="field min-h-16"
          id="poll-edit-description"
          maxLength={DESCRIPTION_MAX_LENGTH}
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          disabled={busy}
          aria-invalid={Boolean(fieldErrors.description)}
          aria-describedby={fieldErrors.description ? "poll-edit-description-error" : undefined}
        />
        {fieldErrors.description && (
          <p className="font-body text-body-md text-on-error" id="poll-edit-description-error">{fieldErrors.description}</p>
        )}
      </div>
      {isEvent && !isResolvedEvent && (
        <div>
          <CalendarColorPicker
            value={eventColor}
            onChange={setEventColor}
            disabled={busy}
          />
        </div>
      )}
      <div>
        <label className="font-label text-label-lg text-on-surface" htmlFor="poll-edit-closes-at">
          {isEvent ? "Scadenza (obbligatoria)" : "Scadenza (facoltativa)"}
        </label>
        <input
          className="field"
          id="poll-edit-closes-at"
          type="datetime-local"
          value={closesAtValue}
          onChange={(event) => {
            setClosesAtValue(event.target.value);
            setClosesAtTouched(true);
          }}
          disabled={busy || isResolvedEvent}
          required={isEvent}
          aria-invalid={Boolean(fieldErrors.closesAt)}
          aria-describedby={fieldErrors.closesAt ? "poll-edit-closes-error" : "poll-edit-closes-help"}
        />
        <p className="mt-1 font-body text-label-sm text-on-surface-variant" id="poll-edit-closes-help">
          {isResolvedEvent
            ? "Sondaggio evento gia risolto in calendario: la scadenza non e piu modificabile."
            : "Data e ora nel tuo fuso locale. Salvando senza modifiche la scadenza resta com'era."}
        </p>
        {fieldErrors.closesAt && (
          <p className="font-body text-body-md text-on-error" id="poll-edit-closes-error">{fieldErrors.closesAt}</p>
        )}
        {!isEvent && (
          <button
            className="link mt-2 font-body text-body-md"
            type="button"
            onClick={() => {
              setClosesAtValue("");
              setClosesAtTouched(true);
            }}
            disabled={busy}
          >
            Rimuovi scadenza
          </button>
        )}
      </div>
      {errorMessage && (
        <p role="alert" aria-live="polite" className="font-body text-body-md font-medium text-on-error">
          {errorMessage}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button className="button" type="submit" disabled={busy}>
          {busy ? "Attendi..." : "Salva modifiche"}
        </button>
        <button className="button-tonal" type="button" onClick={onCancel} disabled={busy}>
          Annulla
        </button>
      </div>
    </form>
  );
}
