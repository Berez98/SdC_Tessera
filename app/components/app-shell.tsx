import type { ReactNode } from "react";
import type { Profile } from "../../lib/auth/session.ts";
import { MobileBottomNav } from "./mobile-bottom-nav.tsx";
import { SiteHeader } from "./site-header.tsx";

type Props = {
  profile: Profile;
  avatarUrl?: string | null;
  maxWidth?: "2xl" | "3xl" | "4xl";
  children: ReactNode;
};

const WIDTH_CLASSES: Record<NonNullable<Props["maxWidth"]>, string> = {
  "2xl": "max-w-2xl",
  "3xl": "max-w-3xl",
  "4xl": "max-w-4xl",
};

export function AppShell({
  profile,
  avatarUrl = null,
  maxWidth = "3xl",
  children,
}: Props) {
  return (
    <div className="flex min-h-dvh flex-col bg-app">
      <SiteHeader profile={profile} avatarUrl={avatarUrl} />
      <main
        className={`mx-auto w-full ${WIDTH_CLASSES[maxWidth]} flex-1 space-y-6 px-4 pt-5 pb-[calc(5.25rem+env(safe-area-inset-bottom))] sm:pt-7 md:pb-12`}
      >
        {children}
      </main>
      <MobileBottomNav profile={profile} />
    </div>
  );
}
