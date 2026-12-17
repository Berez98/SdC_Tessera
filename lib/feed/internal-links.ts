import { isUuid } from "./types.ts";

export type InternalLinkKind = "note" | "event" | "page";

export type InternalLink =
  | { kind: "note"; id: string }
  | { kind: "event"; id: string }
  | { kind: "page"; id: null };

export type InternalLinkPreviewSummary = {
  kind: "note" | "event";
  title: string;
  context: string;
};

export type InternalLinkTarget = {
  kind: InternalLinkKind;
  title: string | null;
  context: string | null;
};

export function sameOriginUrl(
  origin: string | null | undefined,
  candidate: string | null | undefined,
): boolean {
  if (!origin || !candidate) return false;
  try {
    return new URL(origin).origin === new URL(candidate).origin;
  } catch {
    return false;
  }
}

export function parseInternalLink(url: URL, origin: string | null | undefined): InternalLink | null {
  if (!sameOriginUrl(origin, url.href)) return null;
  const pathname = url.pathname.replace(/\/+$/, "");
  if (pathname.startsWith("/notes/")) {
    const id = pathname.slice("/notes/".length);
    if (isUuid(id)) return { kind: "note", id };
  }
  if (pathname.startsWith("/calendar/")) {
    const id = pathname.slice("/calendar/".length);
    if (isUuid(id)) return { kind: "event", id };
  }
  return { kind: "page", id: null };
}

export function formatDayMonth(date: string): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(date);
  if (!match) return null;
  return `${match[3]}/${match[2]}`;
}

export function formatEventContext(eventDate: string, eventTime: string | null): string | null {
  const dayMonth = formatDayMonth(eventDate);
  if (!dayMonth) return null;
  const parsed = new Date(`${eventDate}T00:00:00`);
  if (Number.isFinite(parsed.getTime())) {
    let context = new Intl.DateTimeFormat("it-IT", {
      weekday: "long",
      day: "numeric",
      month: "short",
      timeZone: "Europe/Rome",
    }).format(parsed);
    if (eventTime) context += ` · ${eventTime.slice(0, 5)}`;
    return context;
  }
  return eventTime ? `${dayMonth} · ${eventTime.slice(0, 5)}` : dayMonth;
}

export function formatNoteContext(input: {
  authorDisplayName: string | null;
  eventTitle: string | null;
  eventDate: string | null;
}): string | null {
  if (input.eventTitle && input.eventDate) {
    const dayMonth = formatDayMonth(input.eventDate);
    if (dayMonth) return `Collegato all'evento ${input.eventTitle} del ${dayMonth}`;
  }
  if (input.authorDisplayName) return `di ${input.authorDisplayName}`;
  return null;
}

export function hostnameOf(url: URL): string {
  return url.hostname.replace(/^www\./, "");
}
