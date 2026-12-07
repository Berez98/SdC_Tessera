import Link from "next/link.js";
import type { FeedFilter } from "../../lib/feed/types.ts";

const FILTERS: Array<{ value: FeedFilter; label: string }> = [
  { value: "all", label: "Tutti" },
  { value: "post", label: "Post" },
  { value: "poll", label: "Sondaggi" },
];

export function FeedFilterBar({ filter }: { filter: FeedFilter }) {
  return (
    <nav
      aria-label="Filtro del feed"
      className="inline-flex flex-wrap gap-1 rounded-xl border border-border-subtle bg-surface-muted p-1"
    >
      {FILTERS.map(({ value, label }) => (
        <Link
          key={value}
          href={value === "all" ? "/" : `/?filter=${value}`}
          aria-current={filter === value ? "page" : undefined}
          className={filter === value
            ? "inline-flex min-h-10 items-center rounded-lg bg-surface px-4 py-1.5 text-sm font-semibold text-ink shadow-xs"
            : "inline-flex min-h-10 items-center rounded-lg px-4 py-1.5 text-sm font-medium text-ink-muted transition-colors hover:text-ink"}
        >
          {label}
        </Link>
      ))}
    </nav>
  );
}
