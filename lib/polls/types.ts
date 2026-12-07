import type { Tables } from "../supabase/database.types";
import type { EventColor } from "../calendar/colors.ts";
import type { FeedAuthor } from "../feed/types";

export type PollType = "standard" | "event";

export type PollResolutionStatus =
  | "none"
  | "pending"
  | "resolved"
  | "tie_pending"
  | "no_votes";

export type PollVoter = Pick<
  Tables<"profiles">,
  "username" | "display_name" | "avatar_path" | "theme_color"
> & {
  id: string;
  avatarUrl: string | null;
};

export type FeedPollOption = Tables<"poll_options"> & {
  voteCount: number;
  voters: PollVoter[];
};

export type LinkedCalendarEvent = {
  id: string;
  event_date: string;
  event_time: string | null;
};

export type FeedPoll = Omit<
  Tables<"polls">,
  "poll_type" | "event_color" | "resolution_status"
> & {
  itemType: "poll";
  poll_type: PollType;
  event_color: EventColor | null;
  resolution_status: PollResolutionStatus;
  author: FeedAuthor;
  options: FeedPollOption[];
  voterCount: number;
  totalVotes: number;
  myVotes: string[];
  isOpen: boolean;
  tiedOptionIds: string[];
  linkedEvent: LinkedCalendarEvent | null;
};
