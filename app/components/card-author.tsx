import Link from "next/link.js";
import type { ReactNode } from "react";
import type { FeedAuthor } from "../../lib/feed/types.ts";
import { formatRelativeDate } from "../../lib/relative-date.ts";
import { Avatar } from "./avatar.tsx";

type Props = {
  author: FeedAuthor;
  createdAt: string;
  headingId: string;
  menu?: ReactNode;
};

export function CardAuthor({ author, createdAt, headingId, menu }: Props) {
  const { relative, absolute } = formatRelativeDate(createdAt);

  return (
    <header className="flex min-w-0 items-start gap-3">
      <Link
        href={`/u/${author.username}`}
        aria-label={`Apri il profilo di ${author.display_name}`}
        className="shrink-0 rounded-full"
      >
        <Avatar
          src={author.avatarUrl}
          name={author.display_name}
          themeColor={author.theme_color}
        />
      </Link>
      <div className="min-w-0 flex-1">
        <h2 id={headingId} className="break-words font-title text-title-lg text-on-surface">
          <Link href={`/u/${author.username}`} className="hover:underline">
            {author.display_name}
          </Link>
          {author.role === "admin" && (
            <span className="badge-tonal ml-1.5 align-middle uppercase">Admin</span>
          )}
        </h2>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 font-body text-label-sm text-on-surface-variant sm:text-body-md">
          <Link
            href={`/u/${author.username}`}
            className="break-all hover:underline"
          >
            @{author.username}
          </Link>
          <span aria-hidden="true">·</span>
          <time dateTime={createdAt} title={absolute} suppressHydrationWarning>
            {relative}
          </time>
        </p>
      </div>
      {menu}
    </header>
  );
}
