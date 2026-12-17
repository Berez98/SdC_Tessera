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
    <div className="flex min-h-dvh flex-col bg-background">
      <SiteHeader profile={profile} avatar={avatar} />
      <main
        className="mx-auto w-full max-w-4xl flex-1 space-y-6 px-gutter-md pt-gutter-lg pb-[calc(5.25rem+env(safe-area-inset-bottom))] sm:px-gutter-lg sm:pt-gutter-xl md:pb-gutter-xl"
      >
        {children}
      </main>
      <MobileBottomNav profile={profile} />
    </div>
  );
}
