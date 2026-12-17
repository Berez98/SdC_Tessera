"use client";

import Link from "next/link.js";
import { useRouter } from "next/navigation.js";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Calendar as CalendarIcon,
  CalendarCheck,
  ChevronLeft,
  ChevronRight,
  Clock,
  FileText,
  MapPin,
  Pencil,
  Plus,
  Trash2,
  Users,
} from "lucide-react";
import { deleteCalendarEvent } from "../actions/calendar.ts";
import { resolveEventPollTie } from "../actions/polls.ts";
import { getEventColorStyle } from "../../lib/calendar/colors.ts";
import type { CalendarEventItem, PendingTiePoll } from "../../lib/calendar/types.ts";
import { formatEventDateItalian } from "../../lib/calendar/validation.ts";
import { Avatar } from "./avatar.tsx";
import { CalendarEventForm } from "./calendar-event-form.tsx";
import { ConfirmDialog } from "./confirm-dialog.tsx";
import { PageHeader } from "./page-header.tsx";

type Props = {
  initialMonth: string; // YYYY-MM
  today: string; // YYYY-MM-DD
  initialEvents: CalendarEventItem[];
  initialPendingTies: PendingTiePoll[];
  initialSelectedDate?: string | null;
  initialError?: string | null;
  isAdmin: boolean;
  viewerId?: string;
};

const WEEKDAY_LABELS = ["Lun", "Mar", "Mer", "Gio", "Ven", "Sab", "Dom"];

function addMonths(month: string, delta: number): string {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

function formatMonthLabel(month: string): string {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1, 15, 12, 0, 0));
  const formatted = new Intl.DateTimeFormat("it-IT", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(d);
  return formatted.charAt(0).toUpperCase() + formatted.slice(1);
}

function formatTodayLabel(today: string): string {
  const parsed = new Date(`${today}T00:00:00Z`);
  if (!Number.isFinite(parsed.getTime())) return today;
  return new Intl.DateTimeFormat("it-IT", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  }).format(parsed);
}

function buildMonthCells(month: string): Array<{ date: string; day: number; inMonth: boolean }> {
  const [y, m] = month.split("-").map(Number);
  const firstDay = new Date(Date.UTC(y, m - 1, 1));
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const mondayBasedOffset = (firstDay.getUTCDay() + 6) % 7;

  const cells: Array<{ date: string; day: number; inMonth: boolean }> = [];
  for (let i = 0; i < mondayBasedOffset; i += 1) {
    cells.push({ date: `pad-start-${i}`, day: 0, inMonth: false });
  }
  for (let day = 1; day <= daysInMonth; day += 1) {
    const iso = `${month}-${String(day).padStart(2, "0")}`;
    cells.push({ date: iso, day, inMonth: true });
  }
  while (cells.length % 7 !== 0) {
    cells.push({ date: `pad-end-${cells.length}`, day: 0, inMonth: false });
  }
  return cells;
}

function sortEvents(list: CalendarEventItem[]): CalendarEventItem[] {
  return [...list].sort((a, b) => {
    if (a.event_date !== b.event_date) return a.event_date.localeCompare(b.event_date);
    if (a.event_time && !b.event_time) return -1;
    if (!a.event_time && b.event_time) return 1;
    if (a.event_time && b.event_time && a.event_time !== b.event_time) {
      return a.event_time.localeCompare(b.event_time);
    }
    return a.created_at.localeCompare(b.created_at);
  });
}

export function CalendarView({
  initialMonth,
  today,
  initialEvents,
  initialPendingTies,
  initialSelectedDate = null,
  initialError = null,
  isAdmin,
  viewerId = "",
}: Props) {
  const router = useRouter();
  const [events, setEvents] = useState<CalendarEventItem[]>(initialEvents);
  const [pendingTies, setPendingTies] = useState<PendingTiePoll[]>(initialPendingTies);
  const [selectedDate, setSelectedDate] = useState<string>(() => {
    if (initialSelectedDate && initialSelectedDate.startsWith(initialMonth)) {
      return initialSelectedDate;
    }
    if (today.startsWith(initialMonth)) {
      return today;
    }
    if (initialEvents.length > 0) {
      return initialEvents[0].event_date;
    }
    return `${initialMonth}-01`;
  });
  const [creating, setCreating] = useState(false);
  const [editingEvent, setEditingEvent] = useState<CalendarEventItem | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<CalendarEventItem | null>(null);
  const [tieChoices, setTieChoices] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState("");
  const [feedbackIsError, setFeedbackIsError] = useState(false);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);

  useEffect(() => {
    setEvents(initialEvents);
  }, [initialEvents]);

  useEffect(() => {
    setPendingTies(initialPendingTies);
  }, [initialPendingTies]);

  useEffect(() => {
    if (initialSelectedDate && initialSelectedDate.startsWith(initialMonth)) {
      setSelectedDate(initialSelectedDate);
    } else if (today.startsWith(initialMonth)) {
      setSelectedDate(today);
    } else if (initialEvents.length > 0) {
      setSelectedDate(initialEvents[0].event_date);
    } else {
      setSelectedDate(`${initialMonth}-01`);
    }
  }, [initialMonth, initialSelectedDate, initialEvents, today]);

  const eventsByDate = useMemo(() => {
    const map = new Map<string, CalendarEventItem[]>();
    for (const ev of sortEvents(events)) {
      const list = map.get(ev.event_date) ?? [];
      list.push(ev);
      map.set(ev.event_date, list);
    }
    return map;
  }, [events]);

  const cells = useMemo(() => buildMonthCells(initialMonth), [initialMonth]);
  const selectedDayEvents = eventsByDate.get(selectedDate) ?? [];
  const monthEvents = useMemo(() => sortEvents(events), [events]);

  const prevMonth = addMonths(initialMonth, -1);
  const nextMonth = addMonths(initialMonth, 1);

  function report(text: string, isError = false) {
    setFeedback(text);
    setFeedbackIsError(isError);
  }

  function handleSavedEvent(saved: CalendarEventItem) {
    setCreating(false);
    setEditingEvent(null);
    const sameMonth = saved.event_date.startsWith(initialMonth);
    if (sameMonth) {
      setEvents((current) => {
        const filtered = current.filter((item) => item.id !== saved.id);
        return sortEvents([...filtered, saved]);
      });
      setSelectedDate(saved.event_date);
      report(editingEvent ? "Evento aggiornato." : "Evento aggiunto al calendario.");
      router.refresh();
    } else {
      router.push(`/calendar?mese=${saved.event_date.slice(0, 7)}&giorno=${saved.event_date}`);
    }
  }

  async function executeDelete() {
    if (busyRef.current || !confirmDelete) return;
    busyRef.current = true;
    setBusy(true);
    report("");
    try {
      const result = await deleteCalendarEvent(confirmDelete.id);
      if (!result.ok) {
        setConfirmDelete(null);
        report(result.message, true);
        return;
      }
      setEvents((current) => current.filter((ev) => ev.id !== confirmDelete.id));
      setConfirmDelete(null);
      report("Evento eliminato dal calendario.");
      router.refresh();
    } catch {
      setConfirmDelete(null);
      report("Impossibile eliminare l'evento. Riprova.", true);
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
      setPendingTies((current) => current.filter((poll) => poll.id !== pollId));
      report("Evento inserito nel calendario.");
      router.refresh();
    } catch {
      report("Impossibile confermare la data nel calendario. Riprova.", true);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Calendario"
        subtitle="Riunioni, assemblee e appuntamenti condivisi del gruppo."
        action={!creating && !editingEvent ? (
          <button
            type="button"
            className="button w-full sm:w-auto"
            onClick={() => {
              report("");
              setCreating(true);
            }}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Nuovo evento</span>
          </button>
        ) : undefined}
      />

      {isAdmin && pendingTies.length > 0 && (
        <section
          aria-label="Pareggi sondaggi evento da risolvere"
          className="alert-warning space-y-3"
        >
          <p className="font-semibold">
            Sondaggi evento in pareggio da decidere ({pendingTies.length})
          </p>
          <div className="space-y-3">
            {pendingTies.map((tie) => (
              <div
                key={tie.id}
                className="space-y-2 rounded-md border border-outline-variant bg-surface-container-lowest p-3 text-on-surface"
              >
                <p className="font-semibold break-words">{tie.question}</p>
                <div
                  className="flex flex-wrap gap-2"
                  role="radiogroup"
                  aria-label={`Date a pari merito per ${tie.question}`}
                >
                  {tie.tiedOptions.map((option) => {
                    const active = tieChoices[tie.id] === option.id;
                    return (
                      <button
                        key={option.id}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        disabled={busy}
                        onClick={() =>
                          setTieChoices((cur) => ({ ...cur, [tie.id]: option.id }))
                        }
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
                  disabled={busy || !tieChoices[tie.id]}
                  onClick={() => void handleResolveTie(tie.id)}
                >
                  Conferma data nel calendario
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {(creating || editingEvent) && (
        <section
          className="card space-y-3"
          aria-label={editingEvent ? "Modifica evento" : "Nuovo evento"}
        >
          <h2 className="font-headline text-headline-md text-on-surface">
            {editingEvent ? "Modifica evento" : "Nuovo evento"}
          </h2>
          <CalendarEventForm
            key={editingEvent ? editingEvent.id : `create-${selectedDate}`}
            mode={editingEvent ? "edit" : "create"}
            initialEvent={editingEvent ?? undefined}
            defaultDate={selectedDate}
            onSaved={handleSavedEvent}
            onCancel={() => {
              setCreating(false);
              setEditingEvent(null);
            }}
          />
        </section>
      )}

      {feedback && (
        <p
          role={feedbackIsError ? "alert" : "status"}
          aria-live="polite"
          className={feedbackIsError ? "alert-error" : "alert-success"}
        >
          {feedback}
        </p>
      )}

      {initialError ? (
        <section className="card" aria-label="Errore calendario">
          <p role="alert" className="alert-error">
            {initialError}
          </p>
        </section>
      ) : (
        <>
          <section className="card space-y-4" aria-label="Calendario mensile">
            <div className="flex items-center justify-between gap-2">
              <Link
                href={`/calendar?mese=${prevMonth}`}
                aria-label="Mese precedente"
                className="button-tonal min-h-11 min-w-11 px-2.5 md:min-h-9 md:min-w-9"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              </Link>
              <h2 className="min-w-0 truncate text-center font-headline text-headline-md text-on-surface">
                {formatMonthLabel(initialMonth)}
              </h2>
              <div className="flex items-center gap-1.5">
                {initialMonth !== today.slice(0, 7) && (
                  <Link
                    href="/calendar"
                    aria-label="Oggi"
                    title="Oggi"
                    className="button-tonal min-h-11 min-w-11 gap-1.5 px-2.5 md:min-h-9 md:min-w-9 md:px-3"
                  >
                    <CalendarCheck className="h-4 w-4" aria-hidden="true" />
                    <span className="hidden sm:inline">Oggi</span>
                  </Link>
                )}
                <Link
                  href={`/calendar?mese=${nextMonth}`}
                  aria-label="Mese successivo"
                  className="button-tonal min-h-11 min-w-11 px-2.5 md:min-h-9 md:min-w-9"
                >
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </div>
            </div>

            <div className="grid grid-cols-7 gap-1 text-center" role="row">
              {WEEKDAY_LABELS.map((label) => (
                <div
                  key={label}
                  className="py-1 font-label text-label-sm font-semibold uppercase tracking-wider text-on-surface-variant"
                >
                  {label}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-1" role="grid" aria-label={formatMonthLabel(initialMonth)}>
              {cells.map((cell) => {
                if (!cell.inMonth) {
                  return <div key={cell.date} className="min-h-12" aria-hidden="true" />;
                }

                const dayEvents = eventsByDate.get(cell.date) ?? [];
                const hasEvents = dayEvents.length > 0;
                const isSelected = cell.date === selectedDate;
                const isToday = cell.date === today;

                return (
                  <button
                    key={cell.date}
                    type="button"
                    aria-pressed={isSelected}
                    aria-label={`${formatEventDateItalian(cell.date)}${
                      hasEvents
                        ? `, ${dayEvents.length} ${dayEvents.length === 1 ? "evento" : "eventi"}`
                        : ", nessun evento"
                    }`}
                    onClick={() => setSelectedDate(cell.date)}
                    className={`flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-md p-1 transition-colors ${
                      isSelected ? "" : "hover:bg-surface-container"
                    }`}
                  >
                    <span
                      className={`flex h-8 w-8 items-center justify-center rounded-full font-body text-body-md font-semibold ${
                        isSelected
                          ? "bg-primary text-on-primary"
                          : isToday
                            ? "border border-primary text-primary"
                            : "text-on-surface"
                      }`}
                    >
                      {cell.day}
                    </span>
                    {hasEvents && (
                      <span className="flex items-center gap-0.5" aria-hidden="true">
                        {dayEvents.slice(0, 3).map((ev) => (
                          <span
                            key={ev.id}
                            className={`h-1.5 w-1.5 rounded-full ${getEventColorStyle(ev.color).dot}`}
                          />
                        ))}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-gutter-lg px-1 font-body text-label-sm text-on-surface-variant">
              <span className="inline-flex items-center gap-1.5">
                <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-on-surface-variant" />
                <span>Giorno con eventi</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className="flex h-5 w-5 items-center justify-center rounded-full border border-primary font-body text-label-sm text-primary"
                >
                  <CalendarIcon className="h-3 w-3" />
                </span>
                <span>Oggi ({formatTodayLabel(today)})</span>
              </span>
            </div>
          </section>

          <section className="space-y-3" aria-label="Dettagli del giorno selezionato">
            <div className="flex items-center gap-2">
              <h2 className="font-headline text-headline-md text-on-surface">
                Eventi del {formatEventDateItalian(selectedDate)}
              </h2>
              {selectedDayEvents.length > 0 && (
                <span className="badge-numeric">{selectedDayEvents.length}</span>
              )}
            </div>

            {selectedDayEvents.length === 0 ? (
              <p className="card text-center font-body text-body-md text-on-surface-variant">
                Nessun evento in questa data.
              </p>
            ) : (
              <ul className="space-y-3">
                {selectedDayEvents.map((ev) => {
                  const style = getEventColorStyle(ev.color);
                  const canManage = isAdmin || (viewerId !== "" && ev.created_by === viewerId);
                  return (
                    <li key={ev.id} className="card space-y-3">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 font-label text-label-sm ${style.badge}`}>
                              <span className={`h-2 w-2 rounded-full ${style.dot}`} aria-hidden="true" />
                              <span>{style.label}</span>
                            </span>
                            {ev.event_time && (
                              <span className="inline-flex items-center gap-1 font-mono text-mono-md text-on-surface-variant">
                                <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>{ev.event_time}</span>
                              </span>
                            )}
                            {ev.location && (
                              <span className="inline-flex items-center gap-1 font-body text-label-sm font-medium text-on-surface-variant">
                                <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                                <span className="truncate max-w-48">{ev.location}</span>
                              </span>
                            )}
                            <span className="badge">
                              <FileText className="h-3 w-3" aria-hidden="true" />
                              <span>
                                {ev.notesCount} {ev.notesCount === 1 ? "appunto" : "appunti"}
                              </span>
                            </span>
                          </div>
                          <h3 className="break-words font-title text-title-lg text-on-surface">
                            <Link href={`/calendar/${ev.id}`} className="hover:underline">
                              {ev.title}
                            </Link>
                          </h3>
                        </div>

                        {canManage && (
                          <div className="flex shrink-0 items-center gap-1.5">
                            <button
                              type="button"
                              className="button-tonal min-h-11 px-3 md:min-h-9"
                              disabled={busy}
                              onClick={() => {
                                setCreating(false);
                                setEditingEvent(ev);
                                report("");
                              }}
                            >
                              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Modifica</span>
                            </button>
                            <button
                              type="button"
                              className="button-danger min-h-11 px-3 md:min-h-9"
                              disabled={busy}
                              onClick={() => setConfirmDelete(ev)}
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Elimina</span>
                            </button>
                          </div>
                        )}
                      </div>

                      {ev.description && (
                        <p className="break-words whitespace-pre-wrap font-body text-body-md text-on-surface-variant">
                          {ev.description}
                        </p>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <Link
                          href={`/calendar/${ev.id}`}
                          className="link font-body text-body-md"
                        >
                          Dettagli e appunti ({ev.notesCount})
                        </Link>
                      </div>

                      {ev.source_poll_id && (
                        <div className="space-y-2 rounded-md border border-outline-variant bg-surface-container p-3">
                          <p className="flex items-center gap-1.5 font-body text-label-sm font-semibold text-on-surface">
                            <Users className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                            <span>
                              Utenti che hanno selezionato questa data ({ev.voters.length})
                            </span>
                          </p>
                          {ev.sourcePollQuestion && (
                            <p className="font-body text-label-sm text-on-surface-variant">
                              Sondaggio: {ev.sourcePollQuestion}
                            </p>
                          )}
                          {ev.voters.length > 0 ? (
                            <ul className="flex flex-wrap gap-2">
                              {ev.voters.map((voter) => (
                                <li key={voter.id}>
                                  <Link
                                    href={`/u/${voter.username}`}
                                    className="inline-flex items-center gap-1.5 rounded-full border border-outline-variant bg-surface-container-lowest px-2.5 py-1 font-body text-label-sm font-medium text-on-surface transition-colors hover:bg-surface-container"
                                  >
                                    <Avatar
                                      src={voter.avatarUrl}
                                      name={voter.display_name}
                                      themeColor={voter.theme_color}
                                      size="sm"
                                    />
                                    <span className="truncate max-w-36">{voter.display_name}</span>
                                  </Link>
                                </li>
                              ))}
                            </ul>
                          ) : (
                            <p className="font-body text-label-sm text-on-surface-variant">Nessun votante registrato.</p>
                          )}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {monthEvents.length > 0 && (
            <section className="space-y-3" aria-label="Tutti gli eventi del mese">
              <div className="flex items-center gap-2">
                <h2 className="font-headline text-headline-md text-on-surface">
                  Tutti gli eventi di {formatMonthLabel(initialMonth)}
                </h2>
                <span className="badge-numeric">{monthEvents.length}</span>
              </div>
              <ul className="space-y-2">
                {monthEvents.map((ev) => {
                  const style = getEventColorStyle(ev.color);
                  return (
                    <li key={`month-${ev.id}`}>
                      <button
                        type="button"
                        onClick={() => setSelectedDate(ev.event_date)}
                        className="flex min-h-11 w-full items-center justify-between gap-2 rounded-md border border-outline-variant bg-surface-container-lowest px-3.5 py-2.5 text-left font-body text-body-md transition-colors hover:bg-surface-container"
                      >
                        <span className="flex min-w-0 items-center gap-2.5">
                          <span className={`h-3 w-3 shrink-0 rounded-full ${style.dot}`} aria-hidden="true" />
                          <span className="truncate font-semibold text-on-surface">{ev.title}</span>
                        </span>
                        <span className="shrink-0 font-body text-label-sm text-on-surface-variant">
                          {formatEventDateItalian(ev.event_date)}
                          {ev.event_time ? ` · ${ev.event_time}` : ""}
                          {ev.notesCount > 0 ? ` · ${ev.notesCount} app.` : ""}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
        </>
      )}

      <ConfirmDialog
        open={confirmDelete !== null}
        title="Eliminare questo evento?"
        description="L'evento verra rimosso definitivamente dal calendario."
        confirmLabel="Elimina"
        busy={busy}
        onCancel={() => setConfirmDelete(null)}
        onConfirm={() => void executeDelete()}
      />
    </div>
  );
}
