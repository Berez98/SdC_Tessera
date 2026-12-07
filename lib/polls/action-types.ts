import type { FeedPoll } from "./types.ts";

export type PollField =
  | "question"
  | "description"
  | "options"
  | "closesAt"
  | "eventColor"
  | "eventDates";

export type PollActionCode =
  | "validation"
  | "unauthenticated"
  | "profile_missing"
  | "forbidden"
  | "auth"
  | "database"
  | "not_found"
  | "conflict"
  | "poll_closed";

export type PollActionFailure = {
  ok: false;
  code: PollActionCode;
  message: string;
  fieldErrors?: Partial<Record<PollField, string>>;
};

export type PollInputValidation<T> =
  | { ok: true; data: T }
  | { ok: false; message: string; fieldErrors: Partial<Record<PollField, string>> };

export type CreatePollResult =
  | PollActionFailure
  | { ok: true; pollId: string };

export type PollMutationResult =
  | PollActionFailure
  | { ok: true; poll: FeedPoll };

export type PollDeletionResult =
  | PollActionFailure
  | { ok: true; pollId: string };

export type FeedPollResult =
  | PollActionFailure
  | { ok: true; data: FeedPoll };

export type AdminPollsResult =
  | PollActionFailure
  | { ok: true; data: { polls: FeedPoll[] } };
