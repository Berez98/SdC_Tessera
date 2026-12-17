import type { Tables } from "../supabase/database.types";

export type FeedCursor = {
  createdAt: string;
  id: string;
};

export type FeedFilter = "all" | "post" | "poll";

export type FeedAuthor = Pick<
  Tables<"profiles">,
  "username" | "display_name" | "avatar_path" | "theme_color" | "role"
> & {
  avatarUrl: string | null;
};

const TIMESTAMP_PATTERN =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_PATTERN.test(value);
}

export function parseFeedCursor(value: unknown): FeedCursor | null | false {
  if (value === undefined || value === null) return null;
  if (typeof value !== "object" || Array.isArray(value)) return false;
  if (!("createdAt" in value) || !("id" in value)) return false;
  const { createdAt, id } = value;
  if (
    typeof createdAt !== "string"
    || !TIMESTAMP_PATTERN.test(createdAt)
    || !Number.isFinite(Date.parse(createdAt))
    || typeof id !== "string"
    || !UUID_PATTERN.test(id)
  ) {
    return false;
  }
  return { createdAt, id };
}

export function parseFeedFilter(value: unknown): FeedFilter {
  return value === "post" || value === "poll" ? value : "all";
}
