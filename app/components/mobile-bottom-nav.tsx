"use client";

import Link from "next/link.js";
import { usePathname, useRouter } from "next/navigation.js";
import { useEffect, useState } from "react";
import { BarChart3, Home, PlusSquare, Settings, Shield, Trash2, User, Users, X } from "lucide-react";
import type { Profile } from "../../lib/auth/session.ts";

export const OPEN_COMPOSER_EVENT = "sdc:open-composer";

type Props = {
  profile: Profile;
};

export function MobileBottomNav({ profile }: Props) {
  const pathname = usePathname() ?? "/";
  const router = useRouter();
  const [adminSheetOpen, setAdminSheetOpen] = useState(false);

  useEffect(() => {
    setAdminSheetOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!adminSheetOpen) return;
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setAdminSheetOpen(false);
      }
    };
    document.addEventListener("keydown", handleKey);
    return () => document.removeEventListener("keydown", handleKey);
  }, [adminSheetOpen]);

  function handleCreateClick() {
    setAdminSheetOpen(false);
    if (pathname === "/") {
      window.dispatchEvent(new CustomEvent(OPEN_COMPOSER_EVENT, { detail: "post" }));
      const target = document.getElementById("composer-section");
      target?.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    router.push("/?compose=post");
  }

  const isFeed = pathname === "/";
  const isProfile = pathname === `/u/${profile.username}`;
  const isSettings = pathname.startsWith("/settings");
  const isAdmin = pathname.startsWith("/admin");

  return (
    <>
      {profile.role === "admin" && (
        <div
          hidden={!adminSheetOpen}
          className="fixed inset-0 z-40 md:hidden"
        >
          <div
            aria-hidden="true"
            className="fixed inset-0 bg-black/50 backdrop-blur-xs"
            onClick={() => setAdminSheetOpen(false)}
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Menu amministrazione"
            className="fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-50 mx-3 rounded-2xl border border-border-subtle bg-surface p-3 shadow-xl"
          >
            <div className="mb-2 flex items-center justify-between px-1">
              <span className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                Amministrazione
              </span>
              <button
                type="button"
                aria-label="Chiudi menu amministrazione"
                onClick={() => setAdminSheetOpen(false)}
                className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-muted hover:text-ink"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <div className="flex flex-col gap-1">
              <Link
                href="/admin/users"
                onClick={() => setAdminSheetOpen(false)}
                className="flex min-h-11 items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium text-ink hover:bg-surface-muted"
              >
                <Users className="h-4 w-4 text-ink-muted" aria-hidden="true" />
                <span>Gestione utenti</span>
              </Link>
              <Link
                href="/admin/polls"
                onClick={() => setAdminSheetOpen(false)}
                className="flex min-h-11 items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium text-ink hover:bg-surface-muted"
              >
                <BarChart3 className="h-4 w-4 text-ink-muted" aria-hidden="true" />
                <span>Gestione sondaggi</span>
              </Link>
              <Link
                href="/admin/cleanup"
                onClick={() => setAdminSheetOpen(false)}
                className="flex min-h-11 items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium text-ink hover:bg-surface-muted"
              >
                <Trash2 className="h-4 w-4 text-ink-muted" aria-hidden="true" />
                <span>Pulizia post</span>
              </Link>
            </div>
          </div>
        </div>
      )}

      <nav
        aria-label="Navigazione mobile"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-border-subtle bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md md:hidden"
      >
        <div className={`mx-auto grid h-16 max-w-lg ${profile.role === "admin" ? "grid-cols-5" : "grid-cols-4"}`}>
          <Link
            href="/"
            aria-current={isFeed ? "page" : undefined}
            className={`flex min-h-11 min-w-11 flex-col items-center justify-center gap-0.5 px-1 text-[11px] font-medium transition-colors ${
              isFeed ? "text-accent" : "text-ink-muted hover:text-ink"
            }`}
          >
            <Home className="h-5 w-5" aria-hidden="true" />
            <span>Feed</span>
          </Link>

          <button
            type="button"
            onClick={handleCreateClick}
            className="flex min-h-11 min-w-11 flex-col items-center justify-center gap-0.5 px-1 text-[11px] font-medium text-ink-muted transition-colors hover:text-ink"
          >
            <PlusSquare className="h-5 w-5" aria-hidden="true" />
            <span>Crea</span>
          </button>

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

          <Link
            href="/settings/profile"
            aria-label="Impostazioni profilo"
            aria-current={isSettings ? "page" : undefined}
            className={`flex min-h-11 min-w-11 flex-col items-center justify-center gap-0.5 px-1 text-[11px] font-medium transition-colors ${
              isSettings ? "text-accent" : "text-ink-muted hover:text-ink"
            }`}
          >
            <Settings className="h-5 w-5" aria-hidden="true" />
            <span>Impostazioni</span>
          </Link>

          {profile.role === "admin" && (
            <button
              type="button"
              aria-expanded={adminSheetOpen}
              onClick={() => setAdminSheetOpen((current) => !current)}
              className={`flex min-h-11 min-w-11 flex-col items-center justify-center gap-0.5 px-1 text-[11px] font-medium transition-colors ${
                isAdmin || adminSheetOpen ? "text-accent" : "text-ink-muted hover:text-ink"
              }`}
            >
              <Shield className="h-5 w-5" aria-hidden="true" />
              <span>Admin</span>
            </button>
          )}
        </div>
      </nav>
    </>
  );
}
