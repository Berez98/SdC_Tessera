import type { ReactNode } from "react";
import type { Profile } from "../../lib/auth/session.ts";
import { MobileBottomNav } from "./mobile-bottom-nav.tsx";
import { SiteHeader } from "./site-header.tsx";

type Props = {
  profile: Profile;
  avatar: ReactNode;
  children: ReactNode;
};

export function AppShell({ profile, avatar, children }: Props) {
  return (
    <div className="flex min-h-dvh flex-col bg-app">
      <SiteHeader profile={profile} avatar={avatar} />
      <main
        className="mx-auto w-full max-w-3xl flex-1 space-y-6 px-4 pt-5 pb-[calc(5.25rem+env(safe-area-inset-bottom))] sm:pt-7 md:pb-12"
      >
        {children}
      </main>
      <MobileBottomNav profile={profile} />
    </div>
  );
}
