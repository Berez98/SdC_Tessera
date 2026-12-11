"use client";

import Link from "next/link.js";
import { usePathname } from "next/navigation.js";
import { BarChart3, Calendar, FileText, Home, User } from "lucide-react";
import type { Profile } from "../../lib/auth/session.ts";

export const OPEN_COMPOSER_EVENT = "sdc:open-composer";

type Props = {
  profile: Profile;
};

export function MobileBottomNav({ profile }: Props) {
  const pathname = usePathname() ?? "/";

  const isPosts = pathname === "/";
  const isPolls = pathname === "/polls" || pathname.startsWith("/polls/");
  const isNotes = pathname === "/notes" || pathname.startsWith("/notes/");
  const isCalendar = pathname === "/calendar" || pathname.startsWith("/calendar/");
  const isProfile = pathname === `/u/${profile.username}`;

  return (
    <nav
      aria-label="Navigazione mobile"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-border-subtle bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md md:hidden"
    >
      <div className="mx-auto grid h-16 max-w-lg grid-cols-5">
        <Link
          href="/"
          aria-current={isPosts ? "page" : undefined}
          className={`flex min-h-11 min-w-11 flex-col items-center justify-center gap-0.5 px-1 text-[11px] font-medium transition-colors ${
            isPosts ? "text-accent" : "text-ink-muted hover:text-ink"
          }`}
        >
          <Home className="h-5 w-5" aria-hidden="true" />
          <span>Post</span>
        </Link>

        <Link
          href="/polls"
          aria-current={isPolls ? "page" : undefined}
          className={`flex min-h-11 min-w-11 flex-col items-center justify-center gap-0.5 px-1 text-[11px] font-medium transition-colors ${
            isPolls ? "text-accent" : "text-ink-muted hover:text-ink"
          }`}
        >
          <BarChart3 className="h-5 w-5" aria-hidden="true" />
          <span>Sondaggi</span>
        </Link>

        <Link
          href="/notes"
          aria-current={isNotes ? "page" : undefined}
          className={`flex min-h-11 min-w-11 flex-col items-center justify-center gap-0.5 px-1 text-[11px] font-medium transition-colors ${
            isNotes ? "text-accent" : "text-ink-muted hover:text-ink"
          }`}
        >
          <FileText className="h-5 w-5" aria-hidden="true" />
          <span>Appunti</span>
        </Link>

        <Link
          href="/calendar"
          aria-current={isCalendar ? "page" : undefined}
          className={`flex min-h-11 min-w-11 flex-col items-center justify-center gap-0.5 px-1 text-[11px] font-medium transition-colors ${
            isCalendar ? "text-accent" : "text-ink-muted hover:text-ink"
          }`}
        >
          <Calendar className="h-5 w-5" aria-hidden="true" />
          <span>Calendario</span>
        </Link>

        <Link
          href={`/u/${profile.username}`}
          aria-current={isProfile ? "page" : undefined}
          className={`flex min-h-11 min-w-11 flex-col items-center justify-center gap-0.5 px-1 text-[11px] font-medium transition-colors ${
            isProfile ? "text-accent" : "text-ink-muted hover:text-ink"
          }`}
        >
          <User className="h-5 w-5" aria-hidden="true" />
          <span>Profilo</span>
        </Link>
      </div>
    </nav>
  );
}
