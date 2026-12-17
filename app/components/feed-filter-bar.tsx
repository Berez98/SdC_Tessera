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
      className="inline-flex flex-wrap gap-1 segmented"
    >
      {FILTERS.map(({ value, label }) => (
        <Link
          key={value}
          href={value === "all" ? "/" : `/?filter=${value}`}
          aria-current={filter === value ? "page" : undefined}
          className={filter === value
            ? "segmented-item segmented-item-active"
            : "segmented-item"}
        >
          {label}
        </Link>
      ))}
    </nav>
  );
}
