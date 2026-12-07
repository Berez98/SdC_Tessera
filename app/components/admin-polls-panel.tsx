"use client";

import { useRouter } from "next/navigation.js";
import { useEffect, useRef, useState } from "react";
import Link from "next/link.js";
import { deletePoll, togglePollClosed } from "../actions/polls.ts";
import type { FeedPoll } from "../../lib/polls/types.ts";
import { Avatar } from "./avatar.tsx";
import { PollEditForm } from "./poll-edit-form.tsx";

type Props = {
  polls: FeedPoll[];
};

function formatDate(value: string | null, fallback: string) {
  if (value === null) return fallback;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return fallback;
  return new Intl.DateTimeFormat("it-IT", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Rome" }).format(date);
}

export function AdminPollsPanel({ polls }: Props) {
  const router = useRouter();
  const [rows, setRows] = useState(polls);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState("");
  const [feedbackIsError, setFeedbackIsError] = useState(false);
  const busyRef = useRef(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setRows(polls);
  }, [polls]);

  function report(text: string, isError = false) {
    setFeedback(text);
    setFeedbackIsError(isError);
  }

  function replacePoll(fresh: FeedPoll) {
    setRows((current) => current.map((row) => (row.id === fresh.id ? fresh : row)));
  }

  async function closeOrReopen(poll: FeedPoll, shouldClose: boolean) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    report("");
    try {
      const result = await togglePollClosed(poll.id, shouldClose);
      if (!result.ok) {
        report(result.message, true);
        return;
      }
      replacePoll(result.poll);
      report(shouldClose ? "Sondaggio chiuso." : "Sondaggio riaperto.");
      router.refresh();
    } catch {
      report("Operazione non riuscita. Riprova.", true);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  async function removePoll(poll: FeedPoll) {
    if (busyRef.current) return;
    if (!window.confirm("Eliminare questo sondaggio con tutte le sue opzioni e i suoi voti?")) {
      return;
    }
    busyRef.current = true;
    setBusy(true);
    report("");
    try {
      const result = await deletePoll(poll.id);
      if (!result.ok) {
        report(result.message, true);
        return;
      }
      setRows((current) => current.filter((row) => row.id !== poll.id));
      report("Sondaggio eliminato.");
      router.refresh();
    } catch {
      report("Operazione non riuscita. Riprova.", true);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }


  if (rows.length === 0) {
    return <p className="rounded-lg border bg-white p-4 text-slate-600">Nessun sondaggio per questo filtro.</p>;
  }

  return (
    <div className="space-y-4">
      {feedback && (
        <p
          role={feedbackIsError ? "alert" : "status"}
          aria-live="polite"
          className={feedbackIsError ? "text-red-800" : "text-green-800"}
        >
          {feedback}
        </p>
      )}
      <ul className="space-y-3">
        {rows.map((poll) => {
          const open = poll.isOpen && (!poll.closes_at || Date.parse(poll.closes_at) > Date.now());
          const deadline = poll.closes_at
            ? formatDate(poll.closes_at, "Scadenza non valida")
            : "Nessuna scadenza";
          const closed = poll.closed_at ? formatDate(poll.closed_at, "Chiusura non valida") : null;
          return (
            <li className="rounded-lg border bg-white p-4" key={poll.id}>
              <div className="flex flex-wrap items-start gap-3">
                <Avatar
                  src={poll.author.avatarUrl}
                  name={poll.author.display_name}
                  themeColor={poll.author.theme_color}
                />
                <div className="min-w-0 flex-1">
                  <p className="break-words font-medium">{poll.question}</p>
                  <p className="mt-1 text-sm text-slate-600">
                    Autore:{" "}
                    <Link className="hover:underline" href={`/u/${poll.author.username}`}>
                      @{poll.author.username}
                    </Link>
                  </p>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <span
                      className={open
                        ? "rounded-full bg-green-100 px-2 py-0.5 text-sm text-green-900"
                        : "rounded-full bg-slate-200 px-2 py-0.5 text-sm text-slate-800"}
                    >
                      {open ? "Aperto" : "Chiuso"}
                    </span>
                    {poll.allow_multiple && (
                      <span className="rounded-full bg-sky-100 px-2 py-0.5 text-sm text-sky-900">
                        Scelta multipla
                      </span>
                    )}
                  </div>
                  <dl className="mt-2 grid grid-cols-1 gap-1 text-sm text-slate-700 sm:grid-cols-2">
                    <div><dt className="inline text-slate-600">Creazione: </dt><dd className="inline">{formatDate(poll.created_at, "Data non valida")}</dd></div>
                    <div><dt className="inline text-slate-600">{closed ? "Chiusura: " : "Scadenza: "}</dt><dd className="inline">{closed ?? deadline}</dd></div>
                    <div><dt className="inline text-slate-600">Votanti: </dt><dd className="inline">{poll.voterCount}</dd></div>
                    <div><dt className="inline text-slate-600">Voti espressi: </dt><dd className="inline">{poll.totalVotes}</dd></div>
                  </dl>
                </div>
              </div>
              {editingId === poll.id ? (
                <div className="mt-3">
                  <PollEditForm
                    poll={poll}
                    onSaved={(fresh) => {
                      replacePoll(fresh);
                      report("Sondaggio aggiornato.");
                      router.refresh();
                      setEditingId(null);
                    }}
                    onCancel={() => setEditingId(null)}
                  />
                </div>
              ) : (
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    className="button"
                    type="button"
                    onClick={() => setEditingId(poll.id)}
                    disabled={busy}
                  >
                    Modifica
                  </button>
                  <button
                    className="button"
                    type="button"
                    disabled={busy}
                    onClick={() => void closeOrReopen(poll, open)}
                  >
                    {open ? "Chiudi sondaggio" : "Riapri sondaggio"}
                  </button>
                  <button
                    className="button"
                    type="button"
                    disabled={busy}
                    onClick={() => void removePoll(poll)}
                  >
                    Elimina
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
