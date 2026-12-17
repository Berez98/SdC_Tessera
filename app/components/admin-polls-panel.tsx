"use client";

import { useRouter } from "next/navigation.js";
import { useEffect, useRef, useState } from "react";
import Link from "next/link.js";
import { Calendar } from "lucide-react";
import {
  deletePoll,
  resolveEventPollTie,
  togglePollClosed,
} from "../actions/polls.ts";
import { getEventColorStyle } from "../../lib/calendar/colors.ts";
import type { FeedPoll, PollResolutionStatus } from "../../lib/polls/types.ts";
import { Avatar } from "./avatar.tsx";
import { ConfirmDialog } from "./confirm-dialog.tsx";
import { PollEditForm } from "./poll-edit-form.tsx";

type Props = {
  polls: FeedPoll[];
};

const RESOLUTION_BADGES: Record<
  Exclude<PollResolutionStatus, "none">,
  { label: string; className: string }
> = {
  pending: {
    label: "In attesa",
    className: "bg-info-container text-on-info-container",
  },
  resolved: {
    label: "Evento creato",
    className: "bg-success-container text-on-success-container",
  },
  tie_pending: {
    label: "Pareggio da risolvere",
    className: "bg-warning-container text-on-warning-container",
  },
  no_votes: {
    label: "Nessun voto",
    className: "bg-surface-container text-on-surface-variant",
  },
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
  const [tieChoices, setTieChoices] = useState<Record<string, string>>({});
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

  async function handleResolveTie(pollId: string) {
    const optionId = tieChoices[pollId];
    if (busyRef.current || !optionId) return;
    busyRef.current = true;
    setBusy(true);
    report("");
    try {
      const result = await resolveEventPollTie(pollId, optionId);
      if (!result.ok) {
        report(result.message, true);
        return;
      }
      replacePoll(result.poll);
      report("Evento inserito in calendario.");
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
    return <p className="card text-center font-body text-body-md text-on-surface-variant">Nessun sondaggio per questo filtro.</p>;
  }

  return (
    <div className="space-y-4">
      {feedback && (
        <p
          role={feedbackIsError ? "alert" : "status"}
          aria-live="polite"
          className={feedbackIsError
            ? "alert-error"
            : "alert-success"}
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
          const isEvent = poll.poll_type === "event";
          const colorStyle = isEvent ? getEventColorStyle(poll.event_color) : null;
          const resolutionBadge = isEvent && poll.resolution_status !== "none"
            ? RESOLUTION_BADGES[poll.resolution_status]
            : null;
          const canReopen = !(isEvent && poll.resolution_status === "resolved");
          const tiedOptions = isEvent && poll.resolution_status === "tie_pending"
            ? poll.options.filter((opt) => poll.tiedOptionIds.includes(opt.id))
            : [];

          return (
            <li className="card" key={poll.id}>
              <div className="flex flex-wrap items-start gap-3">
                <Avatar
                  src={poll.author.avatarUrl}
                  name={poll.author.display_name}
                  themeColor={poll.author.theme_color}
                />
                <div className="min-w-0 flex-1">
                  <p className="font-body text-body-lg font-semibold text-on-surface">{poll.question}</p>
                  <p className="mt-1 font-body text-label-sm text-on-surface-variant">
                    Autore:{" "}
                    <Link className="link" href={`/u/${poll.author.username}`}>
                      @{poll.author.username}
                    </Link>
                  </p>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <span
                      className={open
                        ? "rounded-full bg-success-container px-2.5 py-0.5 font-label text-label-sm"
                        : "rounded-full bg-surface-container px-2.5 py-0.5 font-label text-label-sm text-on-surface-variant"}
                    >
                      {open ? "Aperto" : "Chiuso"}
                    </span>
                    {poll.allow_multiple && (
                      <span className="rounded-full bg-info-container px-2.5 py-0.5 font-label text-label-sm text-on-info-container">
                        Scelta multipla
                      </span>
                    )}
                    {isEvent && colorStyle && (
                      <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-label text-label-sm ${colorStyle.badge}`}>
                        <Calendar className="h-3 w-3" aria-hidden="true" />
                        <span>Evento</span>
                      </span>
                    )}
                    {resolutionBadge && (
                      <span className={`rounded-full px-2.5 py-0.5 font-label text-label-sm ${resolutionBadge.className}`}>
                        {resolutionBadge.label}
                      </span>
                    )}
                  </div>
                  <dl className="mt-3 grid grid-cols-1 gap-1.5 font-body text-body-md text-on-surface sm:grid-cols-2">
                    <div><dt className="inline text-on-surface-variant">Creazione: </dt><dd className="inline">{formatDate(poll.created_at, "Data non valida")}</dd></div>
                    <div><dt className="inline text-on-surface-variant">{closed ? "Chiusura: " : "Scadenza: "}</dt><dd className="inline">{closed ?? deadline}</dd></div>
                    <div><dt className="inline text-on-surface-variant">Votanti: </dt><dd className="inline">{poll.voterCount}</dd></div>
                    <div><dt className="inline text-on-surface-variant">Voti espressi: </dt><dd className="inline">{poll.totalVotes}</dd></div>
                  </dl>
                </div>
              </div>

              {tiedOptions.length > 0 && editingId !== poll.id && (
                <div className="alert-warning mt-4 space-y-2">
                  <p className="font-semibold">Scegli la data vincente per risolvere il pareggio:</p>
                  <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={`Date a pari merito per ${poll.question}`}>
                    {tiedOptions.map((option) => {
                      const active = tieChoices[poll.id] === option.id;
                      return (
                        <button
                          key={option.id}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          disabled={busy}
                          onClick={() => setTieChoices((cur) => ({ ...cur, [poll.id]: option.id }))}
                          className={`min-h-11 rounded-md border px-3 py-2 font-label text-label-lg transition-colors ${
                            active
                              ? "border-primary bg-primary text-on-primary"
                              : "border-outline-variant bg-surface-container-lowest text-on-surface hover:bg-surface-container"
                          }`}
                        >
                          {option.label} ({option.voteCount})
                        </button>
                      );
                    })}
                  </div>
                  <button
                    type="button"
                    className="button w-full sm:w-auto"
                    disabled={busy || !tieChoices[poll.id]}
                    onClick={() => void handleResolveTie(poll.id)}
                  >
                    Conferma data nel calendario
                  </button>
                </div>
              )}

              {editingId === poll.id ? (
                <div className="mt-4 border-t border-outline-variant pt-4">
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
                <div className="mt-4 flex flex-wrap gap-2 border-t border-outline-variant pt-3">
                  <button
                    className="button-tonal"
                    type="button"
                    onClick={() => setEditingId(poll.id)}
                    disabled={busy}
                  >
                    Modifica
                  </button>
                  {(open || canReopen) && (
                    <button
                      className="button-tonal"
                      type="button"
                      disabled={busy}
                      onClick={() => void closeOrReopen(poll, open)}
                    >
                      {open ? "Chiudi sondaggio" : "Riapri sondaggio"}
                    </button>
                  )}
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
