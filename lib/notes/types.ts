import type { EventColor } from "../calendar/colors.ts";
import { isUuid, parseFeedCursor, type FeedCursor } from "../feed/types.ts";
import type { Tables } from "../supabase/database.types";

export type NoteCursor = FeedCursor;
export const parseNoteCursor = parseFeedCursor;
export { isUuid };

export type NoteAuthor = Pick<
  Tables<"profiles">,
  "username" | "display_name" | "avatar_path" | "theme_color"
> & {
  avatarUrl: string | null;
};

export type NoteEventSummary = {
  id: string;
  title: string;
  event_date: string;
  event_time: string | null;
  color: EventColor;
  location: string | null;
};

export type NoteBase = Omit<Tables<"notes">, "search_vector">;

export type NoteListItem = NoteBase & {
  author: NoteAuthor;
  event: NoteEventSummary | null;
  excerpt: string;
};

export type NoteDetail = NoteBase & {
  author: NoteAuthor;
  event: NoteEventSummary | null;
};

export type NotesPage = {
  items: NoteListItem[];
  nextCursor: NoteCursor | null;
};

export type NoteFilterOptions = {
  events: NoteEventSummary[];
  authors: Array<{ id: string; username: string; display_name: string }>;
  tags: string[];
};

export const NOTE_SELECT =
  "id, author_id, event_id, title, content, tags, merged_from_authors, created_at, updated_at, author:profiles!notes_author_id_fkey(username, display_name, avatar_path, theme_color), event:calendar_events!notes_event_id_fkey(id, title, event_date, event_time, color, location)";

export type NoteQueryRow = Omit<Tables<"notes">, "search_vector"> & {
  author: Omit<NoteAuthor, "avatarUrl"> | null;
  event: {
    id: string;
    title: string;
    event_date: string;
    event_time: string | null;
    color: string;
    location: string | null;
  } | null;
};
