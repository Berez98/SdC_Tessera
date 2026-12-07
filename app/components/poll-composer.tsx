"use client";

import { useRef, useState, type FormEvent } from "react";
import { createPoll } from "../actions/polls.ts";
import { datetimeLocalToIso, toDatetimeLocalValue } from "../../lib/polls/datetime.ts";

type Props = {
  onCreated: (pollId: string) => void;
};

const QUESTION_MAX_LENGTH = 300;
const DESCRIPTION_MAX_LENGTH = 1000;
const OPTION_LABEL_MAX_LENGTH = 120;
const OPTIONS_MIN_COUNT = 2;
const OPTIONS_MAX_COUNT = 10;

export function PollComposer({ onCreated }: Props) {
  const [question, setQuestion] = useState("");
  const [description, setDescription] = useState("");
  const [options, setOptions] = useState<Array<string>>(["", ""]);
  const [allowMultiple, setAllowMultiple] = useState(false);
  const [closesAt, setClosesAt] = useState("");
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState("");

  function setOption(index: number, value: string) {
    setOptions((current) => current.map((label, i) => (i === index ? value : label)));
  }

  function addOption() {
    setOptions((current) => (current.length >= OPTIONS_MAX_COUNT ? current : [...current, ""]));
  }

  function removeOption(index: number) {
    setOptions((current) => (current.length <= OPTIONS_MIN_COUNT ? current : current.filter((_, i) => i !== index)));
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
      const result = await createPoll({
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
      setAllowMultiple(false);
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

  const canAddOption = options.length < OPTIONS_MAX_COUNT;
  const canRemoveOption = options.length > OPTIONS_MIN_COUNT;
  const minClosesAt = toDatetimeLocalValue(new Date());

  return (
    <form className="space-y-3" onSubmit={submit}>
      <div>
        <label htmlFor="poll-question">Domanda</label>
        <textarea
          className="field min-h-16 resize-y"
          id="poll-question"
          maxLength={QUESTION_MAX_LENGTH}
          value={question}
          onChange={(event) => setQuestion(event.target.value)}
          disabled={busy}
          aria-invalid={Boolean(fieldErrors.question)}
          aria-describedby={fieldErrors.question ? "poll-question-error" : "poll-question-help"}
          placeholder="Cosa vuoi chiedere al gruppo?"
        />
        <p className="mt-1 text-right text-sm text-slate-600" id="poll-question-help">
          {Array.from(question).length}/{QUESTION_MAX_LENGTH}
        </p>
        {fieldErrors.question && (
          <p className="text-sm text-red-800" id="poll-question-error">{fieldErrors.question}</p>
        )}
      </div>
      <div>
        <label htmlFor="poll-description">Descrizione (facoltativa)</label>
        <textarea
          className="field min-h-16 resize-y"
          id="poll-description"
          maxLength={DESCRIPTION_MAX_LENGTH}
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          disabled={busy}
          aria-invalid={Boolean(fieldErrors.description)}
          aria-describedby={fieldErrors.description ? "poll-description-error" : "poll-description-help"}
          placeholder="Aggiungi dettagli o il contesto della proposta..."
        />
        <p className="mt-1 text-right text-sm text-slate-600" id="poll-description-help">
          {Array.from(description).length}/{DESCRIPTION_MAX_LENGTH}
        </p>
        {fieldErrors.description && (
          <p className="text-sm text-red-800" id="poll-description-error">{fieldErrors.description}</p>
        )}
      </div>
      <div>
        <p className="font-medium">Opzioni</p>
        {fieldErrors.options && (
          <p className="mt-1 text-sm text-red-800" role="alert">{fieldErrors.options}</p>
        )}
        {options.map((label, index) => (
          <div key={index} className="mt-2 flex items-center gap-2">
            <label className="sr-only" htmlFor={`poll-option-${index}`}>Opzione {index + 1}</label>
            <input
              className="field"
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
              className="button"
              type="button"
              onClick={() => removeOption(index)}
              disabled={busy || !canRemoveOption}
              aria-label={`Rimuovi opzione ${index + 1}`}
            >
              Rimuovi
            </button>
            {fieldErrors.options && (
              <span className="sr-only" id={`poll-option-${index}-error`}>{fieldErrors.options}</span>
            )}
          </div>
        ))}
        <button
          className="button mt-2 w-full sm:w-auto"
          type="button"
          onClick={addOption}
          disabled={busy || !canAddOption}
        >
          Aggiungi opzione
        </button>
      </div>
      <div>
        <label className="flex items-center gap-2" htmlFor="poll-multiple">
          <input
            id="poll-multiple"
            type="checkbox"
            checked={allowMultiple}
            onChange={(event) => setAllowMultiple(event.target.checked)}
            disabled={busy}
          />
          Scelta multipla
        </label>
      </div>
      <div>
        <label htmlFor="poll-closes-at">Scadenza (facoltativa)</label>
        <input
          className="field"
          id="poll-closes-at"
          type="datetime-local"
          min={minClosesAt}
          value={closesAt}
          onChange={(event) => setClosesAt(event.target.value)}
          disabled={busy}
          aria-invalid={Boolean(fieldErrors.closesAt)}
          aria-describedby={fieldErrors.closesAt ? "poll-closes-error" : "poll-closes-help"}
        />
        <p className="mt-1 text-sm text-slate-600" id="poll-closes-help">
          Data e ora nel tuo fuso locale; scaduto il termine il sondaggio si chiude da solo.
        </p>
        {fieldErrors.closesAt && (
          <p className="text-sm text-red-800" id="poll-closes-error">{fieldErrors.closesAt}</p>
        )}
      </div>
      {notice && <p role="status" aria-live="polite" className="text-green-800">{notice}</p>}
      {errorMessage && <p role="alert" aria-live="polite" className="text-red-800">{errorMessage}</p>}
      <button className="button w-full sm:w-auto" type="submit" disabled={busy}>
        {busy ? "Attendi..." : "Pubblica sondaggio"}
      </button>
    </form>
  );
}
