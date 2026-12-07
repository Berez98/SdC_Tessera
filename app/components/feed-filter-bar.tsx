import Link from "next/link.js";
import type { FeedFilter } from "../../lib/feed/types.ts";

const FILTERS: Array<{ value: FeedFilter; label: string }> = [
  { value: "all", label: "Tutti" },
  { value: "post", label: "Post" },
  { value: "poll", label: "Sondaggi" },
];

export function FeedFilterBar({ filter }: { filter: FeedFilter }) {
  return (
    <nav aria-label="Filtro del feed" className="flex flex-wrap gap-2">
      {FILTERS.map(({ value, label }) => (
        <Link
          key={value}
          href={value === "all" ? "/" : `/?filter=${value}`}
          aria-current={filter === value ? "page" : undefined}
          className={filter === value
            ? "inline-flex min-h-11 items-center rounded-lg bg-slate-900 px-4 py-2 font-medium text-white"
            : "inline-flex min-h-11 items-center rounded-lg border bg-white px-4 py-2 text-slate-700 hover:bg-slate-50"}
        >
          {label}
        </Link>
      ))}
    </nav>
  );
}
