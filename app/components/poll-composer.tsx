"use client";

import { useRef, useState, type FormEvent } from "react";
import { BarChart3, CalendarDays, Plus, Send, Trash2 } from "lucide-react";
import { createEventPoll, createPoll } from "../actions/polls.ts";
import { DEFAULT_EVENT_COLOR, type EventColor } from "../../lib/calendar/colors.ts";
import { getRomeTodayIso } from "../../lib/calendar/validation.ts";
import { datetimeLocalToIso, toDatetimeLocalValue } from "../../lib/polls/datetime.ts";
import type { PollType } from "../../lib/polls/types.ts";
import { AutoResizeTextarea } from "./auto-resize-textarea.tsx";
import { CalendarColorPicker } from "./calendar-color-picker.tsx";

type Props = {
  onCreated: (pollId: string) => void;
};

type EventDateDraft = {
  eventDate: string;
  eventTime: string;
};

const QUESTION_MAX_LENGTH = 300;
const DESCRIPTION_MAX_LENGTH = 1000;
const OPTION_LABEL_MAX_LENGTH = 120;
const OPTIONS_MIN_COUNT = 2;
const OPTIONS_MAX_COUNT = 10;

export function PollComposer({ onCreated }: Props) {
  const [pollType, setPollType] = useState<PollType>("standard");
  const [question, setQuestion] = useState("");
  const [description, setDescription] = useState("");
  const [options, setOptions] = useState<Array<string>>(["", ""]);
  const [eventColor, setEventColor] = useState<EventColor>(DEFAULT_EVENT_COLOR);
  const [eventDates, setEventDates] = useState<Array<EventDateDraft>>([
    { eventDate: "", eventTime: "" },
    { eventDate: "", eventTime: "" },
  ]);
  const [allowMultiple, setAllowMultiple] = useState(false);
  const [closesAt, setClosesAt] = useState("");
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState("");

  function switchType(nextType: PollType) {
    if (busy || nextType === pollType) return;
    setPollType(nextType);
    setAllowMultiple(nextType === "event");
    setErrorMessage("");
    setFieldErrors({});
    setNotice("");
  }

  function setOption(index: number, value: string) {
    setOptions((current) => current.map((label, i) => (i === index ? value : label)));
  }

  function addOption() {
    setOptions((current) => (current.length >= OPTIONS_MAX_COUNT ? current : [...current, ""]));
  }

  function removeOption(index: number) {
    setOptions((current) => (current.length <= OPTIONS_MIN_COUNT ? current : current.filter((_, i) => i !== index)));
  }

  function setEventDateField(index: number, patch: Partial<EventDateDraft>) {
    setEventDates((current) =>
      current.map((row, i) => (i === index ? { ...row, ...patch } : row)),
    );
  }

  function addEventDate() {
    setEventDates((current) =>
      current.length >= OPTIONS_MAX_COUNT
        ? current
        : [...current, { eventDate: "", eventTime: "" }],
    );
  }

  function removeEventDate(index: number) {
    setEventDates((current) =>
      current.length <= OPTIONS_MIN_COUNT
        ? current
        : current.filter((_, i) => i !== index),
    );
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setErrorMessage("");
    setFieldErrors({});
    setNotice("");

    try {
      const result = pollType === "event"
        ? await createEventPoll({
            question,
            description: description || null,
            eventColor,
            allowMultiple,
            closesAt: datetimeLocalToIso(closesAt),
            options: eventDates.map((item) => ({
              eventDate: item.eventDate,
              eventTime: item.eventTime || null,
            })),
          })
        : await createPoll({
            question,
            description: description || null,
            options,
            allowMultiple,
            closesAt: datetimeLocalToIso(closesAt),
          });

      if (!result.ok) {
        setErrorMessage(result.message);
        setFieldErrors(result.fieldErrors ?? {});
        return;
      }

      setQuestion("");
      setDescription("");
      setOptions(["", ""]);
      setEventDates([
        { eventDate: "", eventTime: "" },
        { eventDate: "", eventTime: "" },
      ]);
      setEventColor(DEFAULT_EVENT_COLOR);
      setAllowMultiple(pollType === "event");
      setClosesAt("");
      setNotice("Sondaggio pubblicato.");
      onCreated(result.pollId);
    } catch {
      setErrorMessage("Impossibile pubblicare il sondaggio. Riprova.");
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  const isEvent = pollType === "event";
  const canAddOption = (isEvent ? eventDates.length : options.length) < OPTIONS_MAX_COUNT;
  const canRemoveOption = (isEvent ? eventDates.length : options.length) > OPTIONS_MIN_COUNT;
  const minClosesAt = toDatetimeLocalValue(new Date());
  const minEventDate = getRomeTodayIso();

  return (
    <form className="space-y-4" onSubmit={submit}>
      <div
        role="radiogroup"
        aria-label="Tipo di sondaggio"
        className="grid grid-cols-2 gap-1.5 rounded-md border border-outline-variant bg-surface-container p-1"
      >
        <button
          type="button"
          role="radio"
          aria-checked={!isEvent}
          disabled={busy}
          onClick={() => switchType("standard")}
          className={`flex min-h-11 items-center justify-center gap-1.5 rounded-sm px-3 py-2 font-label text-label-lg transition-colors ${
            !isEvent
              ? "bg-surface-container-lowest text-on-surface shadow-xs"
              : "text-on-surface-variant hover:text-on-surface"
          }`}
        >
          <BarChart3 className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Sondaggio classico</span>
        </button>
        <button
          type="button"
          role="radio"
          aria-checked={isEvent}
          disabled={busy}
          onClick={() => switchType("event")}
          className={`flex min-h-11 items-center justify-center gap-1.5 rounded-sm px-3 py-2 font-label text-label-lg transition-colors ${
            isEvent
              ? "bg-surface-container-lowest text-on-surface shadow-xs"
              : "text-on-surface-variant hover:text-on-surface"
          }`}
        >
          <CalendarDays className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Sondaggio evento</span>
        </button>
      </div>

      <div>
        <label className="font-label text-label-lg text-on-surface" htmlFor="poll-question">
          {isEvent ? "Nome evento" : "Domanda"}
        </label>
        <AutoResizeTextarea
          className="field min-h-16"
          id="poll-question"
          maxLength={QUESTION_MAX_LENGTH}
          value={question}
          onChange={(event) => setQuestion(event.target.value)}
          disabled={busy}
          aria-invalid={Boolean(fieldErrors.question)}
          aria-describedby={fieldErrors.question ? "poll-question-error" : "poll-question-help"}
          placeholder={isEvent ? "Es. Cena di primavera o Assemblea" : "Cosa vuoi chiedere al gruppo?"}
        />
        <p className="mt-1 text-right font-body text-label-sm text-on-surface-variant" id="poll-question-help">
          {Array.from(question).length}/{QUESTION_MAX_LENGTH}
        </p>
        {fieldErrors.question && (
          <p className="font-body text-body-md text-on-error" id="poll-question-error">{fieldErrors.question}</p>
        )}
      </div>

      <div>
        <label className="font-label text-label-lg text-on-surface" htmlFor="poll-description">Descrizione (facoltativa)</label>
        <AutoResizeTextarea
          className="field min-h-16"
          id="poll-description"
          maxLength={DESCRIPTION_MAX_LENGTH}
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          disabled={busy}
          aria-invalid={Boolean(fieldErrors.description)}
          aria-describedby={fieldErrors.description ? "poll-description-error" : "poll-description-help"}
          placeholder="Aggiungi dettagli o il contesto della proposta..."
        />
        <p className="mt-1 text-right font-body text-label-sm text-on-surface-variant" id="poll-description-help">
          {Array.from(description).length}/{DESCRIPTION_MAX_LENGTH}
        </p>
        {fieldErrors.description && (
          <p className="font-body text-body-md text-on-error" id="poll-description-error">{fieldErrors.description}</p>
        )}
      </div>

      {isEvent && (
        <div>
          <CalendarColorPicker
            value={eventColor}
            onChange={setEventColor}
            disabled={busy}
          />
          {fieldErrors.eventColor && (
            <p className="mt-1 font-body text-body-md text-on-error" role="alert">
              {fieldErrors.eventColor}
            </p>
          )}
        </div>
      )}

      {isEvent ? (
        <div>
          <p className="font-label text-label-lg text-on-surface">Date candidate</p>
          <p className="mt-0.5 font-body text-label-sm text-on-surface-variant">
            Ogni data può avere un orario facoltativo dedicato. Alla scadenza la data più votata entrerà in calendario.
          </p>
          {fieldErrors.eventDates && (
            <p className="mt-1 font-body text-body-md text-on-error" role="alert">{fieldErrors.eventDates}</p>
          )}
          <div className="mt-2 space-y-2.5">
            {eventDates.map((item, index) => (
              <div key={index} className="flex flex-wrap items-center gap-2 rounded-md border border-outline-variant bg-surface-container p-2.5">
                <div className="min-w-0 flex-1 space-y-1">
                  <label className="block font-body text-label-sm font-medium text-on-surface-variant" htmlFor={`poll-event-date-${index}`}>
                    Data {index + 1}
                  </label>
                  <input
                    className="field mt-0"
                    id={`poll-event-date-${index}`}
                    type="date"
                    min={minEventDate}
                    value={item.eventDate}
                    onChange={(event) => setEventDateField(index, { eventDate: event.target.value })}
                    disabled={busy}
                    aria-label={`Data opzione ${index + 1}`}
                  />
                </div>
                <div className="w-full space-y-1 sm:w-36">
                  <label className="block font-body text-label-sm font-medium text-on-surface-variant" htmlFor={`poll-event-time-${index}`}>
                    Ora (facoltativa)
                  </label>
                  <input
                    className="field mt-0"
                    id={`poll-event-time-${index}`}
                    type="time"
                    value={item.eventTime}
                    onChange={(event) => setEventDateField(index, { eventTime: event.target.value })}
                    disabled={busy}
                    aria-label={`Orario opzione ${index + 1} (facoltativo)`}
                  />
                </div>
                <button
                  className="button-tonal mt-4 shrink-0 px-3 sm:mt-5"
                  type="button"
                  onClick={() => removeEventDate(index)}
                  disabled={busy || !canRemoveOption}
                  aria-label={`Rimuovi data ${index + 1}`}
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                  <span className="sr-only sm:not-sr-only">Rimuovi</span>
                </button>
              </div>
            ))}
          </div>
          <button
            className="button-tonal mt-3 w-full sm:w-auto"
            type="button"
            onClick={addEventDate}
            disabled={busy || !canAddOption}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Aggiungi data</span>
          </button>
        </div>
      ) : (
        <div>
          <p className="font-label text-label-lg text-on-surface">Opzioni</p>
          {fieldErrors.options && (
            <p className="mt-1 font-body text-body-md text-on-error" role="alert">{fieldErrors.options}</p>
          )}
          <div className="mt-2 space-y-2">
            {options.map((label, index) => (
              <div key={index} className="flex items-center gap-2">
                <label className="sr-only" htmlFor={`poll-option-${index}`}>Opzione {index + 1}</label>
                <input
                  className="field mt-0"
                  id={`poll-option-${index}`}
                  type="text"
                  maxLength={OPTION_LABEL_MAX_LENGTH}
                  value={label}
                  onChange={(event) => setOption(index, event.target.value)}
                  disabled={busy}
                  placeholder={`Opzione ${index + 1}`}
                  aria-label={`Opzione ${index + 1}`}
                  aria-describedby={fieldErrors.options ? `poll-option-${index}-error` : undefined}
                />
                <button
                  className="button-tonal shrink-0 px-3"
                  type="button"
                  onClick={() => removeOption(index)}
                  disabled={busy || !canRemoveOption}
                  aria-label={`Rimuovi opzione ${index + 1}`}
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                  <span className="hidden sm:inline">Rimuovi</span>
                </button>
                {fieldErrors.options && (
                  <span className="sr-only" id={`poll-option-${index}-error`}>{fieldErrors.options}</span>
                )}
              </div>
            ))}
          </div>
          <button
            className="button-tonal mt-3 w-full sm:w-auto"
            type="button"
            onClick={addOption}
            disabled={busy || !canAddOption}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Aggiungi opzione</span>
          </button>
        </div>
      )}

      <div>
        <label className="inline-flex min-h-11 cursor-pointer items-center gap-2.5 font-label text-label-lg text-on-surface" htmlFor="poll-multiple">
          <input
            id="poll-multiple"
            type="checkbox"
            className="h-4 w-4 rounded-sm border-outline accent-primary"
            checked={allowMultiple}
            onChange={(event) => setAllowMultiple(event.target.checked)}
            disabled={busy}
          />
          <span>Scelta multipla</span>
        </label>
      </div>

      <div>
        <label className="font-label text-label-lg text-on-surface" htmlFor="poll-closes-at">
          {isEvent ? "Scadenza (obbligatoria)" : "Scadenza (facoltativa)"}
        </label>
        <input
          className="field"
          id="poll-closes-at"
          type="datetime-local"
          min={minClosesAt}
          value={closesAt}
          onChange={(event) => setClosesAt(event.target.value)}
          disabled={busy}
          required={isEvent}
          aria-invalid={Boolean(fieldErrors.closesAt)}
          aria-describedby={fieldErrors.closesAt ? "poll-closes-error" : "poll-closes-help"}
        />
        <p className="mt-1 font-body text-label-sm text-on-surface-variant" id="poll-closes-help">
          {isEvent
            ? "Data e ora nel tuo fuso locale; allo scadere il sistema inserisce automaticamente la data vincente nel calendario."
            : "Data e ora nel tuo fuso locale; scaduto il termine il sondaggio si chiude da solo."}
        </p>
        {fieldErrors.closesAt && (
          <p className="font-body text-body-md text-on-error" id="poll-closes-error">{fieldErrors.closesAt}</p>
        )}
      </div>

      {notice && <p role="status" aria-live="polite" className="font-body text-body-md font-medium text-on-success-container">{notice}</p>}
      {errorMessage && <p role="alert" aria-live="polite" className="font-body text-body-md font-medium text-on-error">{errorMessage}</p>}

      <button className="button w-full sm:w-auto" type="submit" disabled={busy}>
        <Send className="h-4 w-4" aria-hidden="true" />
        <span>{busy ? "Attendi..." : "Crea sondaggio"}</span>
      </button>
    </form>
  );
}
