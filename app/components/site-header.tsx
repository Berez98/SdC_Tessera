"use client";

import Link from "next/link.js";
import { usePathname } from "next/navigation.js";
import { useEffect, useRef, useState } from "react";
import {
  BarChart3,
  Calendar,
  ChevronDown,
  Home,
  Settings,
  Trash2,
  User,
  Users,
} from "lucide-react";
import type { Profile } from "../../lib/auth/session.ts";
import { Avatar } from "./avatar.tsx";
import { LogoutButton } from "./auth-forms.tsx";
import { ThemeToggle } from "./theme-toggle.tsx";

type Props = {
  profile: Profile;
  avatarUrl?: string | null;
};

export function SiteHeader({ profile, avatarUrl = null }: Props) {
  const pathname = usePathname() ?? "/";
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const userMenuRef = useRef<HTMLDivElement>(null);
  const userButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    setUserMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!userMenuOpen) return;
    const handlePointer = (event: MouseEvent | TouchEvent) => {
      if (userMenuRef.current && !userMenuRef.current.contains(event.target as Node)) {
        setUserMenuOpen(false);
      }
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setUserMenuOpen(false);
        userButtonRef.current?.focus();
      }
    };
    document.addEventListener("mousedown", handlePointer);
    document.addEventListener("touchstart", handlePointer);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handlePointer);
      document.removeEventListener("touchstart", handlePointer);
      document.removeEventListener("keydown", handleKey);
    };
  }, [userMenuOpen]);

  const isPosts = pathname === "/";
  const isPolls = pathname === "/polls" || pathname.startsWith("/polls/");
  const isCalendar = pathname === "/calendar" || pathname.startsWith("/calendar/");
  const isSettings = pathname.startsWith("/settings");

  return (
    <header className="sticky top-0 z-30 border-b border-border-subtle bg-surface/90 pt-[env(safe-area-inset-top)] backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-4xl items-center justify-between gap-2 px-3 sm:h-16 sm:gap-3 sm:px-4">
        <div className="flex min-w-0 items-center gap-2 sm:gap-4">
          <Link
            href="/"
            className="flex min-h-11 min-w-0 items-center gap-2 rounded-xl px-1.5 font-bold tracking-tight text-ink transition-opacity hover:opacity-80"
          >
            <img
              src="/icons/logo.png"
              alt=""
              aria-hidden="true"
              width={36}
              height={36}
              className="h-8 w-8 shrink-0 rounded-lg border border-border-subtle bg-white object-contain p-0.5 sm:h-9 sm:w-9"
            />
            <span className="truncate text-sm sm:text-base">Riprendiamoci</span>
          </Link>

          <nav aria-label="Navigazione principale" className="hidden items-center gap-1 md:flex">
            <Link
              href="/"
              aria-current={isPosts ? "page" : undefined}
              className={isPosts
                ? "inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-surface-muted px-3 py-1.5 text-sm font-semibold text-ink"
                : "inline-flex min-h-10 items-center gap-1.5 rounded-xl px-3 py-1.5 text-sm font-medium text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink"}
            >
              <Home className="h-4 w-4" aria-hidden="true" />
              <span>Post</span>
            </Link>

            <Link
              href="/polls"
              aria-current={isPolls ? "page" : undefined}
              className={isPolls
                ? "inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-surface-muted px-3 py-1.5 text-sm font-semibold text-ink"
                : "inline-flex min-h-10 items-center gap-1.5 rounded-xl px-3 py-1.5 text-sm font-medium text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink"}
            >
              <BarChart3 className="h-4 w-4" aria-hidden="true" />
              <span>Sondaggi</span>
            </Link>

            <Link
              href="/calendar"
              aria-current={isCalendar ? "page" : undefined}
              className={isCalendar
                ? "inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-surface-muted px-3 py-1.5 text-sm font-semibold text-ink"
                : "inline-flex min-h-10 items-center gap-1.5 rounded-xl px-3 py-1.5 text-sm font-medium text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink"}
            >
              <Calendar className="h-4 w-4" aria-hidden="true" />
              <span>Calendario</span>
            </Link>
          </nav>
        </div>

        <div className="flex shrink-0 items-center gap-1 sm:gap-2">
          <Link
            href="/settings/profile"
            aria-label="Impostazioni profilo"
            aria-current={isSettings ? "page" : undefined}
            title="Impostazioni profilo"
            className={`inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl transition-colors md:hidden ${
              isSettings
                ? "bg-surface-muted text-accent"
                : "text-ink-muted hover:bg-surface-muted hover:text-ink"
            }`}
          >
            <Settings className="h-4 w-4" aria-hidden="true" />
          </Link>
          <div className="md:hidden">
            <LogoutButton compact />
          </div>

          <div className="relative hidden md:block" ref={userMenuRef}>
            <button
              ref={userButtonRef}
              type="button"
              aria-expanded={userMenuOpen}
              aria-haspopup="menu"
              onClick={() => setUserMenuOpen((current) => !current)}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl px-2 py-1 transition-colors hover:bg-surface-muted"
            >
              <Avatar src={avatarUrl} name={profile.display_name} themeColor={profile.theme_color} size="sm" />
              <span className="max-w-36 truncate text-sm font-semibold text-ink">{profile.display_name}</span>
              <span className="badge">{profile.role}</span>
              <ChevronDown
                className={`h-3.5 w-3.5 text-ink-muted transition-transform ${userMenuOpen ? "rotate-180" : ""}`}
                aria-hidden="true"
              />
            </button>

            <div
              role="menu"
              hidden={!userMenuOpen}
              className="absolute right-0 z-40 mt-1.5 flex w-60 flex-col gap-1 rounded-xl border border-border-subtle bg-surface p-1.5 shadow-lg"
            >
              <Link
                role="menuitem"
                href={`/u/${profile.username}`}
                onClick={() => setUserMenuOpen(false)}
                className="flex min-h-10 items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-ink transition-colors hover:bg-surface-muted"
              >
                <User className="h-4 w-4 text-ink-muted" aria-hidden="true" />
                <span>Il mio profilo</span>
              </Link>
              <Link
                role="menuitem"
                href="/settings/profile"
                onClick={() => setUserMenuOpen(false)}
                className="flex min-h-10 items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-ink transition-colors hover:bg-surface-muted"
              >
                <Settings className="h-4 w-4 text-ink-muted" aria-hidden="true" />
                <span>Impostazioni profilo</span>
              </Link>

              {profile.role === "admin" && (
                <>
                  <div className="my-1 border-t border-border-subtle" role="separator" />
                  <p className="px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                    Amministrazione
                  </p>
                  <Link
                    role="menuitem"
                    href="/admin/users"
                    onClick={() => setUserMenuOpen(false)}
                    className="flex min-h-10 items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-ink transition-colors hover:bg-surface-muted"
                  >
                    <Users className="h-4 w-4 text-ink-muted" aria-hidden="true" />
                    <span>Gestione utenti</span>
                  </Link>
                  <Link
                    role="menuitem"
                    href="/admin/polls"
                    onClick={() => setUserMenuOpen(false)}
                    className="flex min-h-10 items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-ink transition-colors hover:bg-surface-muted"
                  >
                    <BarChart3 className="h-4 w-4 text-ink-muted" aria-hidden="true" />
                    <span>Gestione sondaggi</span>
                  </Link>
                  <Link
                    role="menuitem"
                    href="/admin/cleanup"
                    onClick={() => setUserMenuOpen(false)}
                    className="flex min-h-10 items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-ink transition-colors hover:bg-surface-muted"
                  >
                    <Trash2 className="h-4 w-4 text-ink-muted" aria-hidden="true" />
                    <span>Pulizia post</span>
                  </Link>
                </>
              )}

              <div className="my-1 border-t border-border-subtle" role="separator" />
              <LogoutButton variant="menuitem" />
            </div>
          </div>

          <ThemeToggle />
        </div>
      </div>
    </header>
  );
}
