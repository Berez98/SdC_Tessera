import { Suspense, type ReactNode } from "react";
import { getCurrentProfile } from "../../lib/auth/session.ts";
import { AppShell } from "../components/app-shell.tsx";
import { Avatar } from "../components/avatar.tsx";
import { ViewerAvatar } from "../components/viewer-avatar.tsx";

type Props = {
  children: ReactNode;
};

export default async function AppLayout({ children }: Props) {
  const viewer = await getCurrentProfile();
  if (!viewer.ok) return <div className="min-h-dvh bg-background">{children}</div>;
  const { profile } = viewer;
  return (
    <AppShell
      profile={profile}
      avatar={(
        <Suspense
          fallback={(
            <Avatar
              src={null}
              name={profile.display_name}
              themeColor={profile.theme_color}
              size="sm"
            />
          )}
        >
          <ViewerAvatar profile={profile} />
        </Suspense>
      )}
    >
      {children}
    </AppShell>
  );
}
