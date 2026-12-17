"use client";

import Link from "next/link.js";
import { usePathname } from "next/navigation.js";
import { BarChart3, CalendarDays, FileText, Home, User } from "lucide-react";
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
      className="fixed inset-x-0 bottom-0 z-40 border-t border-outline-variant bg-surface-container-lowest/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md md:hidden"
    >
      <div className="mx-auto grid h-16 max-w-lg grid-cols-5">
        <Link
          href="/"
          aria-current={isPosts ? "page" : undefined}
          className={`flex min-h-11 min-w-11 flex-col items-center justify-center gap-0.5 px-1 font-label text-label-sm transition-colors ${
            isPosts ? "text-primary" : "text-on-surface-variant hover:text-on-surface"
          }`}
        >
          <Home className="h-5 w-5" aria-hidden="true" />
          <span>Post</span>
        </Link>

        <Link
          href="/polls"
          aria-current={isPolls ? "page" : undefined}
          className={`flex min-h-11 min-w-11 flex-col items-center justify-center gap-0.5 px-1 font-label text-label-sm transition-colors ${
            isPolls ? "text-primary" : "text-on-surface-variant hover:text-on-surface"
          }`}
        >
          <BarChart3 className="h-5 w-5" aria-hidden="true" />
          <span>Sondaggi</span>
        </Link>

        <Link
          href="/notes"
          aria-current={isNotes ? "page" : undefined}
          className={`flex min-h-11 min-w-11 flex-col items-center justify-center gap-0.5 px-1 font-label text-label-sm transition-colors ${
            isNotes ? "text-primary" : "text-on-surface-variant hover:text-on-surface"
          }`}
        >
          <FileText className="h-5 w-5" aria-hidden="true" />
          <span>Appunti</span>
        </Link>

        <Link
          href="/calendar"
          aria-current={isCalendar ? "page" : undefined}
          className={`flex min-h-11 min-w-11 flex-col items-center justify-center gap-0.5 px-1 font-label text-label-sm transition-colors ${
            isCalendar ? "text-primary" : "text-on-surface-variant hover:text-on-surface"
          }`}
        >
          <CalendarDays className="h-5 w-5" aria-hidden="true" />
          <span>Calendario</span>
        </Link>

        <Link
          href={`/u/${profile.username}`}
          aria-current={isProfile ? "page" : undefined}
          className={`flex min-h-11 min-w-11 flex-col items-center justify-center gap-0.5 px-1 font-label text-label-sm transition-colors ${
            isProfile ? "text-primary" : "text-on-surface-variant hover:text-on-surface"
          }`}
        >
          <User className="h-5 w-5" aria-hidden="true" />
          <span>Profilo</span>
        </Link>
      </div>
    </nav>
  );
}
