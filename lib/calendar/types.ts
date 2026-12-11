import type { NoteListItem } from "../notes/types.ts";
import type { Tables } from "../supabase/database.types";
import type { EventColor } from "./colors.ts";

export type CalendarEventVoter = Pick<
  Tables<"profiles">,
  "username" | "display_name" | "avatar_path" | "theme_color"
> & {
  id: string;
  avatarUrl: string | null;
};

export type CalendarEventItem = Omit<Tables<"calendar_events">, "color"> & {
  color: EventColor;
  voters: CalendarEventVoter[];
  sourcePollQuestion: string | null;
  notesCount: number;
};

export type CalendarEventWithNotes = {
  event: CalendarEventItem;
  notes: NoteListItem[];
  viewerNoteId: string | null;
};

export type PendingTieOption = {
  id: string;
  label: string;
  event_date: string;
  event_time: string | null;
  voteCount: number;
};

export type PendingTiePoll = {
  id: string;
  question: string;
  event_color: EventColor;
  closed_at: string | null;
  closes_at: string | null;
  tiedOptions: PendingTieOption[];
};

export type CalendarMonthData = {
  month: string; // YYYY-MM
  today: string; // YYYY-MM-DD in Europe/Rome
  events: CalendarEventItem[];
  pendingTiePolls: PendingTiePoll[];
};
