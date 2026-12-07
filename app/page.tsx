import { redirect } from "next/navigation.js";
import { getCurrentProfile } from "../lib/auth/session.ts";
import { getFeedPage, parseFeedFilter } from "../lib/feed/queries.ts";
import { createClient } from "../lib/supabase/server.ts";
import { signAvatar } from "../lib/profile/queries.ts";
import { AppShell } from "./components/app-shell.tsx";
import { LogoutButton } from "./components/auth-forms.tsx";
import { FeedList } from "./components/feed-list.tsx";
import { InstallPwaBanner } from "./components/install-pwa-banner.tsx";

export const dynamic = "force-dynamic";

type HomeProps = {
  searchParams?: Promise<{ [key: string]: string | string[] | undefined }>;
};

export default async function Home({ searchParams }: HomeProps) {
  const result = await getCurrentProfile();
  if (!result.ok) {
    if (result.code === "unauthenticated") redirect("/login");
    return (
      <main className="mx-auto max-w-lg space-y-4 px-4 py-12">
        <div className="card space-y-4">
          <h1 className="text-2xl font-bold text-ink">SdC Tessera</h1>
          <p role="alert" className="text-sm text-red-700 dark:text-red-400">{result.message}</p>
          <LogoutButton />
        </div>
      </main>
    );
  }
  const params = (await searchParams) ?? {};
  const filter = parseFeedFilter(params.filter);
  const composeParam = params.compose === "post" || params.compose === "poll"
    ? params.compose
    : null;
  const { profile, user } = result;
  const feedResult = await getFeedPage(undefined, { filter });
  const client = await createClient();
  const avatarUrl = await signAvatar(client, profile.avatar_path);
  return (
    <AppShell profile={profile} avatarUrl={avatarUrl}>
      <InstallPwaBanner />
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-bold tracking-tight text-ink">Feed del gruppo</h1>
      </div>
      <FeedList
        key={filter}
        initialPage={feedResult.ok ? feedResult.data : null}
        initialError={feedResult.ok ? null : feedResult.message}
        currentUserId={user.id}
        isAdmin={profile.role === "admin"}
        filter={filter}
        initialCompose={composeParam}
        showFilters
      />
    </AppShell>
  );
}
