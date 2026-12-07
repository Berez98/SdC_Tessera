"use client";

import Link from "next/link.js";
import { usePathname } from "next/navigation.js";
import { useEffect, useRef, useState } from "react";
import { ChevronDown, Home, Settings, Shield, Sparkles, Users, BarChart3, Trash2 } from "lucide-react";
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
  const [adminOpen, setAdminOpen] = useState(false);
  const adminRef = useRef<HTMLDivElement>(null);
  const adminButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    setAdminOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!adminOpen) return;
    const handlePointer = (event: MouseEvent | TouchEvent) => {
      if (adminRef.current && !adminRef.current.contains(event.target as Node)) {
        setAdminOpen(false);
      }
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setAdminOpen(false);
        adminButtonRef.current?.focus();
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
  }, [adminOpen]);

  const isFeed = pathname === "/";
  const isAdminRoute = pathname.startsWith("/admin");
  const isSettings = pathname.startsWith("/settings");

  return (
    <header className="sticky top-0 z-30 border-b border-border-subtle bg-surface/90 pt-[env(safe-area-inset-top)] backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-4xl items-center justify-between gap-2 px-4 sm:h-16 sm:gap-3">
        <div className="flex min-w-0 items-center gap-2 sm:gap-4">
          <Link
            href="/"
            className="flex min-h-11 items-center gap-2 rounded-xl px-1.5 font-bold tracking-tight text-ink transition-opacity hover:opacity-80"
          >
            <span
              aria-hidden="true"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-900 text-white dark:bg-zinc-100 dark:text-zinc-950"
            >
              <Sparkles className="h-4 w-4" />
            </span>
            <span className="truncate text-sm sm:text-base">SdC Tessera</span>
          </Link>

          <nav aria-label="Navigazione principale" className="hidden items-center gap-1 md:flex">
            <Link
              href="/"
              aria-current={isFeed ? "page" : undefined}
              className={isFeed
                ? "inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-surface-muted px-3 py-1.5 text-sm font-semibold text-ink"
                : "inline-flex min-h-10 items-center gap-1.5 rounded-xl px-3 py-1.5 text-sm font-medium text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink"}
            >
              <Home className="h-4 w-4" aria-hidden="true" />
              <span>Feed</span>
            </Link>

            {profile.role === "admin" && (
              <div className="relative" ref={adminRef}>
                <button
                  ref={adminButtonRef}
                  type="button"
                  aria-expanded={adminOpen}
                  aria-haspopup="menu"
                  onClick={() => setAdminOpen((current) => !current)}
                  className={isAdminRoute
                    ? "inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-surface-muted px-3 py-1.5 text-sm font-semibold text-ink"
                    : "inline-flex min-h-10 items-center gap-1.5 rounded-xl px-3 py-1.5 text-sm font-medium text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink"}
                >
                  <Shield className="h-4 w-4" aria-hidden="true" />
                  <span>Admin</span>
                  <ChevronDown className={`h-3.5 w-3.5 transition-transform ${adminOpen ? "rotate-180" : ""}`} aria-hidden="true" />
                </button>
                <div
                  role="menu"
                  hidden={!adminOpen}
                  className="absolute left-0 z-40 mt-1.5 flex w-52 flex-col gap-1 rounded-xl border border-border-subtle bg-surface p-1.5 shadow-lg"
                >
                  <Link
                    role="menuitem"
                    href="/admin/users"
                    onClick={() => setAdminOpen(false)}
                    className="flex min-h-10 items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-ink transition-colors hover:bg-surface-muted"
                  >
                    <Users className="h-4 w-4 text-ink-muted" aria-hidden="true" />
                    <span>Gestione utenti</span>
                  </Link>
                  <Link
                    role="menuitem"
                    href="/admin/polls"
                    onClick={() => setAdminOpen(false)}
                    className="flex min-h-10 items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-ink transition-colors hover:bg-surface-muted"
                  >
                    <BarChart3 className="h-4 w-4 text-ink-muted" aria-hidden="true" />
                    <span>Gestione sondaggi</span>
                  </Link>
                  <Link
                    role="menuitem"
                    href="/admin/cleanup"
                    onClick={() => setAdminOpen(false)}
                    className="flex min-h-10 items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-ink transition-colors hover:bg-surface-muted"
                  >
                    <Trash2 className="h-4 w-4 text-ink-muted" aria-hidden="true" />
                    <span>Pulizia post</span>
                  </Link>
                </div>
              </div>
            )}
          </nav>
        </div>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <ThemeToggle variant="compact" />

          <Link
            href="/settings/profile"
            aria-label="Impostazioni profilo"
            title="Impostazioni profilo"
            aria-current={isSettings ? "page" : undefined}
            className={isSettings
              ? "hidden min-h-11 items-center gap-1.5 rounded-xl bg-surface-muted px-3 text-sm font-semibold text-ink md:inline-flex"
              : "hidden min-h-11 items-center gap-1.5 rounded-xl px-2.5 text-sm font-medium text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink md:inline-flex"}
          >
            <Settings className="h-4 w-4" aria-hidden="true" />
            <span className="hidden lg:inline">Impostazioni profilo</span>
          </Link>

          <Link
            href={`/u/${profile.username}`}
            aria-label={`Apri il profilo di ${profile.display_name}`}
            className="hidden min-h-11 items-center gap-2 rounded-xl px-2 py-1 transition-colors hover:bg-surface-muted md:inline-flex"
          >
            <Avatar src={avatarUrl} name={profile.display_name} themeColor={profile.theme_color} size="sm" />
            <span className="max-w-32 truncate text-sm font-semibold text-ink">{profile.display_name}</span>
            <span className="badge">{profile.role}</span>
          </Link>

          <LogoutButton compact />
        </div>
      </div>
    </header>
  );
}
