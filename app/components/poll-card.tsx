"use client";

import { useRef, useState } from "react";
import Link from "next/link.js";
import { deletePoll, togglePollClosed, votePoll } from "../actions/polls.ts";
import type { FeedPoll } from "../../lib/polls/types.ts";
import { formatRelativeDate } from "../../lib/relative-date.ts";
import { Avatar } from "./avatar.tsx";
import { PollEditForm } from "./poll-edit-form.tsx";

type Props = {
  poll: FeedPoll;
  currentUserId: string;
  isAdmin: boolean;
  onPollUpdated: (poll: FeedPoll) => void;
  onDeleted: (pollId: string) => void;
  onRefresh: (pollId: string) => Promise<FeedPoll | null>;
};

export function PollCard({
  poll,
  currentUserId,
  isAdmin,
  onPollUpdated,
  onDeleted,
  onRefresh,
}: Props) {
  const isAuthor = poll.author_id === currentUserId;
  const canManage = isAuthor || isAdmin;
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [message, setMessage] = useState("");
  const [messageIsError, setMessageIsError] = useState(false);
  const [editing, setEditing] = useState(false);
  const [selection, setSelection] = useState<Array<string> | null>(null);

  const open = poll.isOpen && (!poll.closes_at || Date.parse(poll.closes_at) > Date.now());
  const time = formatRelativeDate(poll.created_at);
  const deadline = poll.closes_at ? formatRelativeDate(poll.closes_at) : null;
  const effectiveSelection = selection ?? poll.myVotes;
  const selectionChanged = selection !== null
    && (selection.length !== poll.myVotes.length
      || selection.some((optionId) => !poll.myVotes.includes(optionId)));

  function setFeedback(text: string, isError = false) {
    setMessage(text);
    setMessageIsError(isError);
  }

  async function submitVote(optionIds: Array<string>) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setMessage("");
    try {
      const result = await votePoll(poll.id, optionIds);
      if (!result.ok) {
        setFeedback(result.message, true);
        if (result.code === "poll_closed") await onRefresh(poll.id);
        return;
      }
      setSelection(null);
      setFeedback(result.poll.myVotes.length > 0 ? "Voto registrato." : "Voto ritirato.");
      onPollUpdated(result.poll);
    } catch {
      setFeedback("Impossibile registrare il voto. Riprova.", true);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  function toggleSingleChoice(optionId: string) {
    const alreadyVoted = poll.myVotes.includes(optionId);
    void submitVote(alreadyVoted ? [] : [optionId]);
  }

  function toggleMultiChoice(optionId: string) {
    const current = selection ?? poll.myVotes;
    setSelection(current.includes(optionId)
      ? current.filter((id) => id !== optionId)
      : [...current, optionId]);
  }

  async function changeClosedState(shouldClose: boolean) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setMessage("");
    try {
      const result = await togglePollClosed(poll.id, shouldClose);
      if (!result.ok) {
        setFeedback(result.message, true);
        return;
      }
      setFeedback(shouldClose ? "Sondaggio chiuso." : "Sondaggio riaperto.");
      onPollUpdated(result.poll);
    } catch {
      setFeedback("Impossibile aggiornare lo stato del sondaggio. Riprova.", true);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  async function removePoll() {
    if (busyRef.current) return;
    if (!window.confirm("Eliminare questo sondaggio con tutte le sue opzioni e i suoi voti?")) {
      return;
    }
    busyRef.current = true;
    setBusy(true);
    setMessage("");
    try {
      const result = await deletePoll(poll.id);
      if (!result.ok) {
        setFeedback(result.message, true);
        return;
      }
      onDeleted(poll.id);
    } catch {
      setFeedback("Impossibile eliminare il sondaggio. Riprova.", true);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  const header = (
    <div className="flex items-center gap-3">
      <Avatar
        src={poll.author.avatarUrl}
        name={poll.author.display_name}
        themeColor={poll.author.theme_color}
      />
      <div className="min-w-0">
        <p className="truncate font-medium">
          <Link className="link" href={`/u/${poll.author.username}`}>
            {poll.author.display_name}
          </Link>
        </p>
        <p className="text-sm text-slate-600">
          <Link className="link" href={`/u/${poll.author.username}`}>@{poll.author.username}</Link>
          {" · "}
          <time dateTime={poll.created_at} title={time.absolute}>{time.relative}</time>
        </p>
      </div>
    </div>
  );

  const badges = (
    <div className="flex flex-wrap items-center gap-2">
      <span
        className={open
          ? "rounded-full bg-green-100 px-2 py-0.5 text-sm text-green-900"
          : "rounded-full bg-slate-200 px-2 py-0.5 text-sm text-slate-800"}
      >
        {open
          ? poll.closes_at && deadline
            ? `Aperto · scade ${deadline.relative}`
            : "Aperto"
          : "Chiuso"}
      </span>
      {poll.allow_multiple && (
        <span className="rounded-full bg-sky-100 px-2 py-0.5 text-sm text-sky-900">
          Scelta multipla
        </span>
      )}
    </div>
  );

  return (
    <article className="rounded-xl border bg-white p-4 shadow-sm" aria-busy={busy}>
      {header}
      <div className="mt-3">{badges}</div>
      {editing ? (
        <div className="mt-4">
          <PollEditForm
            poll={poll}
            onSaved={(fresh) => {
              setEditing(false);
              setFeedback("Modifiche salvate.");
              onPollUpdated(fresh);
            }}
            onCancel={() => setEditing(false)}
          />
        </div>
      ) : (
        <>
          <h3 className="mt-3 text-lg font-semibold break-words">{poll.question}</h3>
          {poll.description && (
            <p className="mt-2 whitespace-pre-wrap break-words text-slate-800">{poll.description}</p>
          )}
          {poll.options.length === 0 ? (
            <p className="mt-4 text-slate-700">Nessuna opzione disponibile.</p>
          ) : (
            <ul className="mt-4 space-y-3">
              {poll.options.map((option) => {
                const percent = poll.totalVotes > 0
                  ? Math.round((option.voteCount / poll.totalVotes) * 100)
                  : 0;
                const selected = effectiveSelection.includes(option.id);
                return (
                  <li key={option.id}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      {open ? (
                        <button
                          type="button"
                          className="min-h-11 flex-1 rounded-lg border px-3 py-2 text-left break-words hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
                          aria-pressed={selected}
                          onClick={() => (poll.allow_multiple
                            ? toggleMultiChoice(option.id)
                            : toggleSingleChoice(option.id))}
                          disabled={busy}
                        >
                          {option.label}
                          {selected && <span className="sr-only"> (selezionata)</span>}
                        </button>
                      ) : (
                        <p className="min-h-11 flex-1 rounded-lg border bg-slate-50 px-3 py-2 break-words">
                          {option.label}
                        </p>
                      )}
                      <p className="text-sm text-slate-700">
                        {option.voteCount} {option.voteCount === 1 ? "voto" : "voti"} ({percent}%)
                      </p>
                    </div>
                    <div
                      className="mt-1 h-2 overflow-hidden rounded-full bg-slate-100"
                      role="presentation"
                    >
                      <div
                        className="h-full rounded-full bg-slate-700"
                        style={{ width: `${percent}%` }}
                      />
                    </div>
                    {option.voteCount > 0 && (
                      <details className="mt-1">
                        <summary className="cursor-pointer text-sm text-slate-700">
                          Vedi votanti ({option.voteCount})
                        </summary>
                        <ul className="mt-2 space-y-1">
                          {option.voters.map((voter) => (
                            <li key={voter.id} className="flex items-center gap-2">
                              <Avatar
                                src={voter.avatarUrl}
                                name={voter.display_name}
                                themeColor={voter.theme_color}
                                size="sm"
                              />
                              <Link className="link truncate" href={`/u/${voter.username}`}>
                                {voter.display_name}
                              </Link>
                            </li>
                          ))}
                        </ul>
                      </details>
                    )}
                    {option.voteCount === 0 && (
                      <p className="mt-1 text-sm text-slate-500">Nessun votante</p>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          <p className="mt-3 text-sm text-slate-700">
            {poll.voterCount} {poll.voterCount === 1 ? "votante" : "votanti"} ·{" "}
            {poll.totalVotes} {poll.totalVotes === 1 ? "voto espresso" : "voti espressi"}
          </p>
          {poll.allow_multiple && open && (
            <button
              type="button"
              className="button mt-3 w-full sm:w-auto"
              onClick={() => void submitVote(effectiveSelection)}
              disabled={busy || !selectionChanged}
            >
              {effectiveSelection.length === 0 ? "Ritira voto" : "Salva voto"}
            </button>
          )}
        </>
      )}
      {message && (
        <p
          role={messageIsError ? "alert" : "status"}
          aria-live="polite"
          className={messageIsError ? "mt-3 text-red-800" : "mt-3 text-green-800"}
        >
          {message}
        </p>
      )}
      {canManage && !editing && (
        <details className="mt-4">
          <summary className="cursor-pointer text-sm font-medium text-slate-700">Azioni</summary>
          <div className="mt-2 flex flex-wrap gap-2">
            <button className="button" type="button" onClick={() => setEditing(true)} disabled={busy}>
              Modifica
            </button>
            <button
              className="button"
              type="button"
              onClick={() => void changeClosedState(open)}
              disabled={busy}
            >
              {open ? "Chiudi sondaggio" : "Riapri sondaggio"}
            </button>
            <button className="button" type="button" onClick={() => void removePoll()} disabled={busy}>
              Elimina
            </button>
          </div>
        </details>
      )}
    </article>
  );
}
