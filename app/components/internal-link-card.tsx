import Link from "next/link.js";
import { ArrowRight, CalendarClock, FileText, Link as LinkIcon } from "lucide-react";
import type { InternalLinkTarget } from "../../lib/feed/internal-links.ts";

export function InternalLinkBody({ target }: { target: InternalLinkTarget }) {
  const Icon = target.kind === "note"
    ? FileText
    : target.kind === "event"
      ? CalendarClock
      : LinkIcon;
  const label = target.kind === "note"
    ? "Appunti"
    : target.kind === "event"
      ? "Calendario"
      : null;
  const context = label && target.context ? `${label} · ${target.context}` : (label ?? target.context);

  return (
    <span className="flex items-center justify-between gap-gutter-md">
      <span className="flex min-w-0 items-center gap-gutter-md">
        <span aria-hidden="true" className="icon-tile">
          <Icon className="h-5 w-5" />
        </span>
        <span className="flex min-w-0 flex-col">
          {target.title && (
            <span className="break-words font-title text-title-lg text-on-surface">
              {target.title}
            </span>
          )}
          {context && (
            <span className="break-words font-body text-label-sm text-on-surface-variant">
              {context}
            </span>
          )}
        </span>
      </span>
      <ArrowRight aria-hidden="true" className="h-4 w-4 shrink-0 text-primary" />
    </span>
  );
}

type CardProps = {
  href: string;
  target: InternalLinkTarget;
};

export function InternalLinkCard({ href, target }: CardProps) {
  return (
    <Link
      href={href}
      className="mt-4 block rounded-md border border-outline-variant bg-surface-container p-gutter-md transition-colors hover:border-primary-soft-border"
    >
      <InternalLinkBody target={target} />
    </Link>
  );
}
