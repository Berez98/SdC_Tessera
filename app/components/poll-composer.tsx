"use client";

import { useRef, useState, type FormEvent } from "react";
import { Plus, Send, Trash2 } from "lucide-react";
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
    <form className="space-y-4" onSubmit={submit}>
      <div>
        <label className="text-sm font-medium text-ink" htmlFor="poll-question">Domanda</label>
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
        <p className="mt-1 text-right text-xs text-ink-muted" id="poll-question-help">
          {Array.from(question).length}/{QUESTION_MAX_LENGTH}
        </p>
        {fieldErrors.question && (
          <p className="text-sm text-red-700 dark:text-red-400" id="poll-question-error">{fieldErrors.question}</p>
        )}
      </div>
      <div>
        <label className="text-sm font-medium text-ink" htmlFor="poll-description">Descrizione (facoltativa)</label>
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
        <p className="mt-1 text-right text-xs text-ink-muted" id="poll-description-help">
          {Array.from(description).length}/{DESCRIPTION_MAX_LENGTH}
        </p>
        {fieldErrors.description && (
          <p className="text-sm text-red-700 dark:text-red-400" id="poll-description-error">{fieldErrors.description}</p>
        )}
      </div>
      <div>
        <p className="text-sm font-medium text-ink">Opzioni</p>
        {fieldErrors.options && (
          <p className="mt-1 text-sm text-red-700 dark:text-red-400" role="alert">{fieldErrors.options}</p>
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
                className="button-secondary shrink-0 px-3"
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
          className="button-secondary mt-3 w-full sm:w-auto"
          type="button"
          onClick={addOption}
          disabled={busy || !canAddOption}
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>Aggiungi opzione</span>
        </button>
      </div>
      <div>
        <label className="inline-flex min-h-11 cursor-pointer items-center gap-2.5 text-sm font-medium text-ink" htmlFor="poll-multiple">
          <input
            id="poll-multiple"
            type="checkbox"
            className="h-4 w-4 rounded border-slate-300 accent-accent dark:border-zinc-700"
            checked={allowMultiple}
            onChange={(event) => setAllowMultiple(event.target.checked)}
            disabled={busy}
          />
          <span>Scelta multipla</span>
        </label>
      </div>
      <div>
        <label className="text-sm font-medium text-ink" htmlFor="poll-closes-at">Scadenza (facoltativa)</label>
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
        <p className="mt-1 text-xs text-ink-muted" id="poll-closes-help">
          Data e ora nel tuo fuso locale; scaduto il termine il sondaggio si chiude da solo.
        </p>
        {fieldErrors.closesAt && (
          <p className="text-sm text-red-700 dark:text-red-400" id="poll-closes-error">{fieldErrors.closesAt}</p>
        )}
      </div>
      {notice && <p role="status" aria-live="polite" className="text-sm font-medium text-emerald-700 dark:text-emerald-400">{notice}</p>}
      {errorMessage && <p role="alert" aria-live="polite" className="text-sm font-medium text-red-700 dark:text-red-400">{errorMessage}</p>}
      <button className="button w-full sm:w-auto" type="submit" disabled={busy}>
        <Send className="h-4 w-4" aria-hidden="true" />
        <span>{busy ? "Attendi..." : "Pubblica sondaggio"}</span>
      </button>
    </form>
  );
}
