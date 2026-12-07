"use client";

import { useRouter } from "next/navigation.js";
import { useEffect, useRef, useState } from "react";
import Link from "next/link.js";
import { deletePoll, togglePollClosed } from "../actions/polls.ts";
import type { FeedPoll } from "../../lib/polls/types.ts";
import { Avatar } from "./avatar.tsx";
import { ConfirmDialog } from "./confirm-dialog.tsx";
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
  const [confirmPoll, setConfirmPoll] = useState<FeedPoll | null>(null);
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

  async function executeRemovePoll() {
    if (busyRef.current || !confirmPoll) return;
    busyRef.current = true;
    setBusy(true);
    report("");
    try {
      const result = await deletePoll(confirmPoll.id);
      if (!result.ok) {
        setConfirmPoll(null);
        report(result.message, true);
        return;
      }
      setRows((current) => current.filter((row) => row.id !== confirmPoll.id));
      setConfirmPoll(null);
      report("Sondaggio eliminato.");
      router.refresh();
    } catch {
      setConfirmPoll(null);
      report("Operazione non riuscita. Riprova.", true);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  if (rows.length === 0) {
    return <p className="card text-center text-sm text-ink-muted">Nessun sondaggio per questo filtro.</p>;
  }

  return (
    <div className="space-y-4">
      {feedback && (
        <p
          role={feedbackIsError ? "alert" : "status"}
          aria-live="polite"
          className={feedbackIsError
            ? "rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm font-medium text-red-900 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-200"
            : "rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm font-medium text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/50 dark:text-emerald-200"}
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
            <li className="card" key={poll.id}>
              <div className="flex flex-wrap items-start gap-3">
                <Avatar
                  src={poll.author.avatarUrl}
                  name={poll.author.display_name}
                  themeColor={poll.author.theme_color}
                />
                <div className="min-w-0 flex-1">
                  <p className="break-words font-semibold text-ink">{poll.question}</p>
                  <p className="mt-1 text-sm text-ink-muted">
                    Autore:{" "}
                    <Link className="link" href={`/u/${poll.author.username}`}>
                      @{poll.author.username}
                    </Link>
                  </p>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <span
                      className={open
                        ? "rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-900 dark:bg-emerald-950/70 dark:text-emerald-200"
                        : "rounded-full bg-surface-muted px-2.5 py-0.5 text-xs font-semibold text-ink-muted"}
                    >
                      {open ? "Aperto" : "Chiuso"}
                    </span>
                    {poll.allow_multiple && (
                      <span className="rounded-full bg-sky-100 px-2.5 py-0.5 text-xs font-semibold text-sky-900 dark:bg-sky-950/70 dark:text-sky-200">
                        Scelta multipla
                      </span>
                    )}
                  </div>
                  <dl className="mt-3 grid grid-cols-1 gap-1.5 text-sm text-ink sm:grid-cols-2">
                    <div><dt className="inline text-ink-muted">Creazione: </dt><dd className="inline">{formatDate(poll.created_at, "Data non valida")}</dd></div>
                    <div><dt className="inline text-ink-muted">{closed ? "Chiusura: " : "Scadenza: "}</dt><dd className="inline">{closed ?? deadline}</dd></div>
                    <div><dt className="inline text-ink-muted">Votanti: </dt><dd className="inline">{poll.voterCount}</dd></div>
                    <div><dt className="inline text-ink-muted">Voti espressi: </dt><dd className="inline">{poll.totalVotes}</dd></div>
                  </dl>
                </div>
              </div>
              {editingId === poll.id ? (
                <div className="mt-4 border-t border-border-subtle pt-4">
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
                <div className="mt-4 flex flex-wrap gap-2 border-t border-border-subtle pt-3">
                  <button
                    className="button-secondary"
                    type="button"
                    onClick={() => setEditingId(poll.id)}
                    disabled={busy}
                  >
                    Modifica
                  </button>
                  <button
                    className="button-secondary"
                    type="button"
                    disabled={busy}
                    onClick={() => void closeOrReopen(poll, open)}
                  >
                    {open ? "Chiudi sondaggio" : "Riapri sondaggio"}
                  </button>
                  <button
                    className="button-danger"
                    type="button"
                    disabled={busy}
                    onClick={() => setConfirmPoll(poll)}
                  >
                    Elimina
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ul>

      <ConfirmDialog
        open={confirmPoll !== null}
        title="Eliminare questo sondaggio?"
        description="Il sondaggio verrà rimosso definitivamente insieme a tutte le sue opzioni e ai suoi voti."
        confirmLabel="Elimina"
        busy={busy}
        onCancel={() => setConfirmPoll(null)}
        onConfirm={() => void executeRemovePoll()}
      />
    </div>
  );
}
