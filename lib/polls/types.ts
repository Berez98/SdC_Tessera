import type { Tables } from "../supabase/database.types";
import type { FeedAuthor } from "../feed/types";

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

export type FeedPoll = Tables<"polls"> & {
  itemType: "poll";
  author: FeedAuthor;
  options: FeedPollOption[];
  voterCount: number;
  totalVotes: number;
  myVotes: string[];
  isOpen: boolean;
};
