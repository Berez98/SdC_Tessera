"use client";

import Link from "next/link.js";
import { usePathname } from "next/navigation.js";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  BarChart3,
  Calendar,
  ChevronDown,
  FileText,
  Home,
  Settings,
  Shield,
  Trash2,
  User,
  Users,
  X,
} from "lucide-react";
import type { Profile } from "../../lib/auth/session.ts";
import { LogoutButton } from "./auth-forms.tsx";
import { ThemeToggle } from "./theme-toggle.tsx";

type Props = {
  profile: Profile;
  avatar: ReactNode;
};

export function SiteHeader({ profile, avatar }: Props) {
  const pathname = usePathname() ?? "/";
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [mobileAdminOpen, setMobileAdminOpen] = useState(false);
  const userMenuRef = useRef<HTMLDivElement>(null);
  const userButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    setUserMenuOpen(false);
    setMobileAdminOpen(false);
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

  useEffect(() => {
    if (!mobileAdminOpen) return;
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setMobileAdminOpen(false);
      }
    };
    document.addEventListener("keydown", handleKey);
    return () => document.removeEventListener("keydown", handleKey);
  }, [mobileAdminOpen]);

  const isPosts = pathname === "/";
  const isPolls = pathname === "/polls" || pathname.startsWith("/polls/");
  const isNotes = pathname === "/notes" || pathname.startsWith("/notes/");
  const isCalendar = pathname === "/calendar" || pathname.startsWith("/calendar/");
  const isSettings = pathname.startsWith("/settings");
  const isAdmin = pathname.startsWith("/admin");

  return (
    <>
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
                href="/notes"
                aria-current={isNotes ? "page" : undefined}
                className={isNotes
                  ? "inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-surface-muted px-3 py-1.5 text-sm font-semibold text-ink"
                  : "inline-flex min-h-10 items-center gap-1.5 rounded-xl px-3 py-1.5 text-sm font-medium text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink"}
              >
                <FileText className="h-4 w-4" aria-hidden="true" />
                <span>Appunti</span>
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

          <div className="flex shrink-0 items-center gap-0.5 sm:gap-2">
            {profile.role === "admin" && (
              <button
                type="button"
                aria-label="Menu amministrazione"
                aria-expanded={mobileAdminOpen}
                title="Amministrazione"
                onClick={() => setMobileAdminOpen((current) => !current)}
                className={`inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl transition-colors md:hidden ${
                  isAdmin || mobileAdminOpen
                    ? "bg-surface-muted text-accent"
                    : "text-ink-muted hover:bg-surface-muted hover:text-ink"
                }`}
              >
                <Shield className="h-4 w-4" aria-hidden="true" />
              </button>
            )}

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
                {avatar}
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
                      href="/admin/notes"
                      onClick={() => setUserMenuOpen(false)}
                      className="flex min-h-10 items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-ink transition-colors hover:bg-surface-muted"
                    >
                      <FileText className="h-4 w-4 text-ink-muted" aria-hidden="true" />
                      <span>Gestione appunti</span>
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

      {profile.role === "admin" && (
        <div
          hidden={!mobileAdminOpen}
          className="fixed inset-0 z-40 md:hidden"
        >
          <div
            aria-hidden="true"
            className="fixed inset-0 bg-black/50 backdrop-blur-xs"
            onClick={() => setMobileAdminOpen(false)}
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Menu amministrazione"
            className="fixed inset-x-0 top-[calc(3.75rem+env(safe-area-inset-top))] z-50 mx-3 rounded-2xl border border-border-subtle bg-surface p-3 shadow-xl"
          >
            <div className="mb-2 flex items-center justify-between px-1">
              <span className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                Amministrazione
              </span>
              <button
                type="button"
                aria-label="Chiudi menu amministrazione"
                onClick={() => setMobileAdminOpen(false)}
                className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-muted hover:text-ink"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <div className="flex flex-col gap-1">
              <Link
                href="/admin/users"
                onClick={() => setMobileAdminOpen(false)}
                className="flex min-h-11 items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium text-ink hover:bg-surface-muted"
              >
                <Users className="h-4 w-4 text-ink-muted" aria-hidden="true" />
                <span>Gestione utenti</span>
              </Link>
              <Link
                href="/admin/polls"
                onClick={() => setMobileAdminOpen(false)}
                className="flex min-h-11 items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium text-ink hover:bg-surface-muted"
              >
                <BarChart3 className="h-4 w-4 text-ink-muted" aria-hidden="true" />
                <span>Gestione sondaggi</span>
              </Link>
              <Link
                href="/admin/notes"
                onClick={() => setMobileAdminOpen(false)}
                className="flex min-h-11 items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium text-ink hover:bg-surface-muted"
              >
                <FileText className="h-4 w-4 text-ink-muted" aria-hidden="true" />
                <span>Gestione appunti</span>
              </Link>
              <Link
                href="/admin/cleanup"
                onClick={() => setMobileAdminOpen(false)}
                className="flex min-h-11 items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium text-ink hover:bg-surface-muted"
              >
                <Trash2 className="h-4 w-4 text-ink-muted" aria-hidden="true" />
                <span>Pulizia post</span>
              </Link>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
