"use client";

import { useRef, useState } from "react";
import Link from "next/link.js";
import { CalendarDays, Check, Loader2 } from "lucide-react";
import {
  deletePoll,
  resolveEventPollTie,
  togglePollClosed,
  votePoll,
} from "../actions/polls.ts";
import { getEventColorStyle } from "../../lib/calendar/colors.ts";
import { formatEventDateItalian } from "../../lib/calendar/validation.ts";
import type { FeedPoll } from "../../lib/polls/types.ts";
import { formatRelativeDate } from "../../lib/relative-date.ts";
import { ActionMenu, type ActionMenuItem } from "./action-menu.tsx";
import { Avatar } from "./avatar.tsx";
import { CardAuthor } from "./card-author.tsx";
import { ConfirmDialog } from "./confirm-dialog.tsx";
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
  const [pendingAction, setPendingAction] = useState<
    "idle" | "voting" | "closing" | "resolving_tie" | "deleting"
  >("idle");
  const [pendingOptionId, setPendingOptionId] = useState<string | null>(null);
  const [pendingVoteIntent, setPendingVoteIntent] = useState<"save" | "withdraw" | null>(null);
  const busyRef = useRef(false);
  const [message, setMessage] = useState("");
  const [messageIsError, setMessageIsError] = useState(false);
  const [editing, setEditing] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [selection, setSelection] = useState<Array<string> | null>(null);
  const [tieChoice, setTieChoice] = useState<string>("");
  const busy = pendingAction !== "idle";
  const voting = pendingAction === "voting";

  const open = poll.isOpen && (!poll.closes_at || Date.parse(poll.closes_at) > Date.now());
  const deadline = poll.closes_at ? formatRelativeDate(poll.closes_at) : null;
  const effectiveSelection = selection ?? poll.myVotes;
  const selectionChanged = selection !== null
    && (selection.length !== poll.myVotes.length
      || selection.some((optionId) => !poll.myVotes.includes(optionId)));

  const isEventPoll = poll.poll_type === "event";
  const colorStyle = isEventPoll ? getEventColorStyle(poll.event_color) : null;
  const tiedOptions = isEventPoll && poll.resolution_status === "tie_pending"
    ? poll.options.filter((option) => poll.tiedOptionIds.includes(option.id))
    : [];

  function setFeedback(text: string, isError = false) {
    setMessage(text);
    setMessageIsError(isError);
  }

  async function submitVote(optionIds: Array<string>, clickedOptionId: string | null = null) {
    if (busyRef.current) return;
    busyRef.current = true;
    setPendingAction("voting");
    setPendingOptionId(clickedOptionId);
    setPendingVoteIntent(optionIds.length > 0 ? "save" : "withdraw");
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
      setPendingAction("idle");
      setPendingOptionId(null);
      setPendingVoteIntent(null);
    }
  }

  function toggleSingleChoice(optionId: string) {
    const alreadyVoted = poll.myVotes.includes(optionId);
    void submitVote(alreadyVoted ? [] : [optionId], optionId);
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
    setPendingAction("closing");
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
      setPendingAction("idle");
    }
  }

  async function handleResolveTie() {
    if (busyRef.current || !tieChoice) return;
    busyRef.current = true;
    setPendingAction("resolving_tie");
    setMessage("");
    try {
      const result = await resolveEventPollTie(poll.id, tieChoice);
      if (!result.ok) {
        setFeedback(result.message, true);
        return;
      }
      setTieChoice("");
      setFeedback("Evento aggiunto al calendario.");
      onPollUpdated(result.poll);
    } catch {
      setFeedback("Impossibile confermare la data nel calendario. Riprova.", true);
    } finally {
      busyRef.current = false;
      setPendingAction("idle");
    }
  }

  async function executeRemovePoll() {
    if (busyRef.current) return;
    busyRef.current = true;
    setPendingAction("deleting");
    setMessage("");
    try {
      const result = await deletePoll(poll.id);
      if (!result.ok) {
        setConfirmOpen(false);
        setFeedback(result.message, true);
        return;
      }
      setConfirmOpen(false);
      onDeleted(poll.id);
    } catch {
      setConfirmOpen(false);
      setFeedback("Impossibile eliminare il sondaggio. Riprova.", true);
    } finally {
      busyRef.current = false;
      setPendingAction("idle");
    }
  }

  const canReopen = !(isEventPoll && poll.resolution_status === "resolved");

  const menuItems: ActionMenuItem[] = canManage && !editing
    ? [
        {
          label: "Modifica",
          onSelect: () => {
            setMessage("");
            setEditing(true);
          },
        },
        ...(open || canReopen
          ? [{
              label: open ? "Chiudi sondaggio" : "Riapri sondaggio",
              onSelect: () => void changeClosedState(open),
            }]
          : []),
        {
          label: "Elimina",
          variant: "danger",
          onSelect: () => setConfirmOpen(true),
        },
      ]
    : [];

  const statusLabel = open
    ? poll.closes_at && deadline
      ? `Aperto · Scade ${deadline.relative}`
      : "Aperto"
    : "Chiuso";

  return (
    <article className="card min-w-0" aria-busy={busy} aria-labelledby={`poll-author-${poll.id}`}>
      <CardAuthor
        author={poll.author}
        createdAt={poll.created_at}
        headingId={`poll-author-${poll.id}`}
        menu={menuItems.length > 0 ? <ActionMenu items={menuItems} disabled={busy} /> : null}
      />

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <p className="font-label text-label-sm text-on-surface-variant">{statusLabel}</p>
        {poll.allow_multiple && (
          <span className="badge-neutral">Scelta multipla</span>
        )}
        {isEventPoll && colorStyle ? (
          <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 font-label text-label-sm ${colorStyle.badge}`}>
            <span className={`h-2 w-2 rounded-full ${colorStyle.dot}`} aria-hidden="true" />
            <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Evento</span>
          </span>
        ) : (
          <span className="badge-neutral">Classico</span>
        )}
        <span className="ml-auto font-mono text-mono-md text-on-surface-variant">
          {poll.voterCount} {poll.voterCount === 1 ? "votante" : "votanti"}
        </span>
      </div>

      {editing ? (
        <div className="mt-4 border-t border-outline-variant pt-4">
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
          <h3 className="mt-3 break-words font-headline text-headline-md text-on-surface">
            {poll.question}
          </h3>
          {poll.description && (
            <p className="mt-2 break-words whitespace-pre-wrap font-body text-body-md text-on-surface-variant">
              {poll.description}
            </p>
          )}
          {poll.options.length === 0 ? (
            <p className="mt-4 font-body text-body-md text-on-surface-variant">Nessuna opzione disponibile.</p>
          ) : (
            <ul className="mt-4 space-y-3">
              {poll.options.map((option) => {
                const percent = poll.totalVotes > 0
                  ? Math.round((option.voteCount / poll.totalVotes) * 100)
                  : 0;
                const selected = effectiveSelection.includes(option.id);
                const isPendingOption = voting && !poll.allow_multiple && pendingOptionId === option.id;
                return (
                  <li key={option.id} className="space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      {open ? (
                        <button
                          type="button"
                          className={`flex min-h-11 flex-1 items-center justify-between gap-2 rounded-md border px-3.5 py-2.5 text-left font-body text-body-lg font-medium transition-colors break-words ${
                            voting ? "disabled:cursor-wait" : "disabled:cursor-not-allowed"
                          } disabled:opacity-60 ${
                            isPendingOption
                              ? "border-primary bg-primary-soft text-on-surface"
                              : selected
                                ? "border-primary bg-primary-soft text-on-surface"
                                : "border-outline-variant bg-surface-container-lowest text-on-surface hover:bg-surface-container"
                          }`}
                          aria-pressed={selected}
                          onClick={() => (poll.allow_multiple
                            ? toggleMultiChoice(option.id)
                            : toggleSingleChoice(option.id))}
                          disabled={busy}
                        >
                          <span className="min-w-0 flex-1 break-words">{option.label}</span>
                          {isPendingOption ? (
                            <Loader2
                              className="h-4 w-4 shrink-0 animate-spin text-primary"
                              aria-hidden="true"
                            />
                          ) : selected && (
                            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary text-on-primary">
                              <Check className="h-3.5 w-3.5" aria-hidden="true" />
                              <span className="sr-only"> (selezionata)</span>
                            </span>
                          )}
                        </button>
                      ) : (
                        <div
                          className={`flex min-h-11 flex-1 items-center justify-between gap-2 rounded-md border px-3.5 py-2.5 break-words font-body text-body-lg ${
                            selected
                              ? "border-primary bg-primary-soft font-medium text-on-surface"
                              : "border-outline-variant bg-surface-container text-on-surface"
                          }`}
                        >
                          <span className="min-w-0 flex-1 break-words">{option.label}</span>
                          {selected && (
                            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary text-on-primary">
                              <Check className="h-3.5 w-3.5" aria-hidden="true" />
                            </span>
                          )}
                        </div>
                      )}
                      <p className="font-mono text-mono-md text-on-surface-variant">{percent}%</p>
                    </div>
                    <div
                      className="h-1.5 overflow-hidden rounded-full bg-surface-container-high"
                      role="presentation"
                    >
                      <div
                        className={`h-full rounded-full transition-all ${
                          selected ? "bg-primary" : "bg-primary/45"
                        }`}
                        style={{ width: `${percent}%` }}
                      />
                    </div>
                    <p className="font-body text-label-sm text-on-surface-variant">
                      {option.voteCount} {option.voteCount === 1 ? "voto" : "voti"}
                    </p>
                    {option.voteCount > 0 ? (
                      <details className="pt-0.5">
                        <summary className="cursor-pointer font-body text-label-sm font-medium text-on-surface-variant hover:text-on-surface">
                          Vedi votanti ({option.voteCount})
                        </summary>
                        <ul className="mt-2 space-y-1.5 pl-1">
                          {option.voters.map((voter) => (
                            <li key={voter.id} className="flex items-center gap-2">
                              <Avatar
                                src={voter.avatarUrl}
                                name={voter.display_name}
                                themeColor={voter.theme_color}
                                size="sm"
                              />
                              <Link className="link truncate font-body text-body-md" href={`/u/${voter.username}`}>
                                {voter.display_name}
                              </Link>
                            </li>
                          ))}
                        </ul>
                      </details>
                    ) : (
                      <p className="font-body text-label-sm text-on-surface-variant">Nessun votante</p>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          {poll.allow_multiple && (
            <p className="mt-4 font-mono text-mono-md text-on-surface-variant">
              {poll.totalVotes} {poll.totalVotes === 1 ? "voto espresso" : "voti espressi"}
            </p>
          )}
          {poll.allow_multiple && open && (
            <button
              type="button"
              className="button mt-3 w-full sm:w-auto"
              onClick={() => void submitVote(effectiveSelection)}
              disabled={busy || !selectionChanged}
            >
              {voting && <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />}
              <span>
                {voting
                  ? pendingVoteIntent === "withdraw"
                    ? "Rimozione..."
                    : "Salvataggio..."
                  : effectiveSelection.length === 0
                    ? "Ritira voto"
                    : "Salva voto"}
              </span>
            </button>
          )}

          {isEventPoll && poll.resolution_status === "resolved" && (
            <div className="alert-success mt-4">
              <p className="font-semibold">
                Evento inserito in calendario
                {poll.linkedEvent
                  ? `: ${formatEventDateItalian(poll.linkedEvent.event_date)}${
                      poll.linkedEvent.event_time ? ` · ${poll.linkedEvent.event_time}` : ""
                    }`
                  : "."}
              </p>
              <Link
                href={
                  poll.linkedEvent
                    ? `/calendar?mese=${poll.linkedEvent.event_date.slice(0, 7)}&giorno=${poll.linkedEvent.event_date}`
                    : "/calendar"
                }
                className="link mt-1 inline-block font-body text-body-md"
              >
                Vedi nel calendario
              </Link>
            </div>
          )}

          {isEventPoll && poll.resolution_status === "no_votes" && (
            <div className="alert mt-4">
              Sondaggio chiuso senza voti: nessun evento aggiunto al calendario.
            </div>
          )}

          {isEventPoll && poll.resolution_status === "tie_pending" && (
            <div className="alert-warning mt-4 space-y-3">
              <p className="font-semibold">
                Pareggio tra più date in testa: {isAdmin ? "scegli la data da inserire in calendario." : "in attesa della scelta di un amministratore."}
              </p>
              {isAdmin && tiedOptions.length > 0 && (
                <div className="space-y-2">
                  <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Date a pari merito">
                    {tiedOptions.map((option) => {
                      const active = tieChoice === option.id;
                      return (
                        <button
                          key={option.id}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          disabled={busy}
                          onClick={() => setTieChoice(option.id)}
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
                    disabled={busy || !tieChoice}
                    onClick={() => void handleResolveTie()}
                  >
                    Conferma data nel calendario
                  </button>
                </div>
              )}
            </div>
          )}
        </>
      )}
      {voting ? (
        <p
          role="status"
          aria-live="polite"
          className="mt-3 inline-flex items-center gap-2 font-body text-body-md font-medium text-on-surface-variant"
        >
          <Loader2 className="h-4 w-4 shrink-0 animate-spin text-primary" aria-hidden="true" />
          <span>{pendingVoteIntent === "withdraw" ? "Rimozione voto..." : "Registrazione voto..."}</span>
        </p>
      ) : message && (
        <p
          role={messageIsError ? "alert" : "status"}
          aria-live="polite"
          className={messageIsError
            ? "mt-3 font-body text-body-md font-medium text-on-error"
            : "mt-3 font-body text-body-md font-medium text-on-success-container"}
        >
          {message}
        </p>
      )}

      <ConfirmDialog
        open={confirmOpen}
        title="Eliminare questo sondaggio?"
        description="Il sondaggio, le sue opzioni e tutti i voti espressi verranno eliminati definitivamente."
        confirmLabel="Elimina"
        busy={busy}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={() => void executeRemovePoll()}
      />
    </article>
  );
}
