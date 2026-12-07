"use client";

import { useRef, useState } from "react";
import Link from "next/link.js";
import { Check } from "lucide-react";
import { deletePoll, togglePollClosed, votePoll } from "../actions/polls.ts";
import type { FeedPoll } from "../../lib/polls/types.ts";
import { formatRelativeDate } from "../../lib/relative-date.ts";
import { ActionMenu, type ActionMenuItem } from "./action-menu.tsx";
import { Avatar } from "./avatar.tsx";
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
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [message, setMessage] = useState("");
  const [messageIsError, setMessageIsError] = useState(false);
  const [editing, setEditing] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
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

  async function executeRemovePoll() {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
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
      setBusy(false);
    }
  }

  const menuItems: ActionMenuItem[] = canManage && !editing
    ? [
        {
          label: "Modifica",
          onSelect: () => {
            setMessage("");
            setEditing(true);
          },
        },
        {
          label: open ? "Chiudi sondaggio" : "Riapri sondaggio",
          onSelect: () => void changeClosedState(open),
        },
        {
          label: "Elimina",
          variant: "danger",
          onSelect: () => setConfirmOpen(true),
        },
      ]
    : [];

  return (
    <article className="card min-w-0" aria-busy={busy} aria-labelledby={`poll-author-${poll.id}`}>
      <header className="flex min-w-0 items-start gap-3">
        <Link
          className="shrink-0 rounded-full"
          href={`/u/${poll.author.username}`}
          aria-label={`Apri il profilo di ${poll.author.display_name}`}
        >
          <Avatar
            src={poll.author.avatarUrl}
            name={poll.author.display_name}
            themeColor={poll.author.theme_color}
          />
        </Link>
        <div className="min-w-0 flex-1">
          <h2 className="break-words text-sm font-semibold text-ink sm:text-base" id={`poll-author-${poll.id}`}>
            <Link className="hover:underline" href={`/u/${poll.author.username}`}>
              {poll.author.display_name}
            </Link>
          </h2>
          <p className="flex flex-wrap items-center gap-x-1.5 text-xs text-ink-muted sm:text-sm">
            <Link className="break-all hover:underline" href={`/u/${poll.author.username}`}>
              @{poll.author.username}
            </Link>
            <span aria-hidden="true">·</span>
            <time dateTime={poll.created_at} title={time.absolute} suppressHydrationWarning>
              {time.relative}
            </time>
          </p>
        </div>
        {menuItems.length > 0 && <ActionMenu items={menuItems} disabled={busy} />}
      </header>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <span
          className={open
            ? "rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-900 dark:bg-emerald-950/70 dark:text-emerald-200"
            : "rounded-full bg-surface-muted px-2.5 py-0.5 text-xs font-semibold text-ink-muted"}
        >
          {open
            ? poll.closes_at && deadline
              ? `Aperto · scade ${deadline.relative}`
              : "Aperto"
            : "Chiuso"}
        </span>
        {poll.allow_multiple && (
          <span className="rounded-full bg-sky-100 px-2.5 py-0.5 text-xs font-semibold text-sky-900 dark:bg-sky-950/70 dark:text-sky-200">
            Scelta multipla
          </span>
        )}
      </div>

      {editing ? (
        <div className="mt-4 border-t border-border-subtle pt-4">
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
          <h3 className="mt-3 break-words text-lg font-bold tracking-tight text-ink">
            {poll.question}
          </h3>
          {poll.description && (
            <p className="mt-2 break-words whitespace-pre-wrap text-sm leading-relaxed text-ink-muted sm:text-base">
              {poll.description}
            </p>
          )}
          {poll.options.length === 0 ? (
            <p className="mt-4 text-sm text-ink-muted">Nessuna opzione disponibile.</p>
          ) : (
            <ul className="mt-4 space-y-3">
              {poll.options.map((option) => {
                const percent = poll.totalVotes > 0
                  ? Math.round((option.voteCount / poll.totalVotes) * 100)
                  : 0;
                const selected = effectiveSelection.includes(option.id);
                return (
                  <li key={option.id} className="space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      {open ? (
                        <button
                          type="button"
                          className={`flex min-h-11 flex-1 items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-left text-sm font-medium transition-colors break-words disabled:cursor-not-allowed disabled:opacity-60 sm:text-base ${
                            selected
                              ? "border-accent bg-accent/10 text-ink ring-1 ring-accent/30"
                              : "border-border-subtle bg-surface text-ink hover:bg-surface-muted"
                          }`}
                          aria-pressed={selected}
                          onClick={() => (poll.allow_multiple
                            ? toggleMultiChoice(option.id)
                            : toggleSingleChoice(option.id))}
                          disabled={busy}
                        >
                          <span className="min-w-0 flex-1 break-words">{option.label}</span>
                          {selected && (
                            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-accent text-accent-fg">
                              <Check className="h-3.5 w-3.5" aria-hidden="true" />
                              <span className="sr-only"> (selezionata)</span>
                            </span>
                          )}
                        </button>
                      ) : (
                        <div
                          className={`flex min-h-11 flex-1 items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-sm break-words sm:text-base ${
                            selected
                              ? "border-accent/50 bg-accent/10 font-medium text-ink"
                              : "border-border-subtle bg-surface-muted/60 text-ink"
                          }`}
                        >
                          <span className="min-w-0 flex-1 break-words">{option.label}</span>
                          {selected && (
                            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-accent text-accent-fg">
                              <Check className="h-3.5 w-3.5" aria-hidden="true" />
                            </span>
                          )}
                        </div>
                      )}
                      <p className="text-xs font-medium text-ink-muted sm:text-sm">
                        {option.voteCount} {option.voteCount === 1 ? "voto" : "voti"} ({percent}%)
                      </p>
                    </div>
                    <div
                      className="h-2 overflow-hidden rounded-full bg-surface-muted"
                      role="presentation"
                    >
                      <div
                        className={`h-full rounded-full transition-all ${
                          selected ? "bg-accent" : "bg-slate-400 dark:bg-zinc-600"
                        }`}
                        style={{ width: `${percent}%` }}
                      />
                    </div>
                    {option.voteCount > 0 ? (
                      <details className="pt-0.5">
                        <summary className="cursor-pointer text-xs font-medium text-ink-muted hover:text-ink sm:text-sm">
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
                              <Link className="link truncate text-sm" href={`/u/${voter.username}`}>
                                {voter.display_name}
                              </Link>
                            </li>
                          ))}
                        </ul>
                      </details>
                    ) : (
                      <p className="text-xs text-ink-muted/80">Nessun votante</p>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          <p className="mt-4 text-xs font-medium text-ink-muted sm:text-sm">
            {poll.voterCount} {poll.voterCount === 1 ? "votante" : "votanti"} ·{" "}
            {poll.totalVotes} {poll.totalVotes === 1 ? "voto espresso" : "voti espressi"}
          </p>
          {poll.allow_multiple && open && (
            <button
              type="button"
              className="button-accent mt-3 w-full sm:w-auto"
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
          className={messageIsError
            ? "mt-3 text-sm font-medium text-red-700 dark:text-red-400"
            : "mt-3 text-sm font-medium text-emerald-700 dark:text-emerald-400"}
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
