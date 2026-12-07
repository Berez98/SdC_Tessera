import { redirect } from "next/navigation.js";
import { getCurrentProfile } from "../lib/auth/session.ts";
import { getFeedPage, parseFeedFilter } from "../lib/feed/queries.ts";
import { createClient } from "../lib/supabase/server.ts";
import { signAvatar } from "../lib/profile/queries.ts";
import { LogoutButton } from "./components/auth-forms.tsx";
import { FeedList } from "./components/feed-list.tsx";
import { InstallPwaBanner } from "./components/install-pwa-banner.tsx";
import { SiteHeader } from "./components/site-header.tsx";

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
        <h1 className="text-2xl font-semibold">SdC Tessera</h1>
        <p role="alert" className="text-red-800">{result.message}</p>
        <LogoutButton />
      </main>
    );
  }
  const params = (await searchParams) ?? {};
  const filter = parseFeedFilter(params.filter);
  const { profile, user } = result;
  const feedResult = await getFeedPage(undefined, { filter });
  const client = await createClient();
  const avatarUrl = await signAvatar(client, profile.avatar_path);
  return (
    <>
      <SiteHeader profile={profile} avatarUrl={avatarUrl} />
      <main className="mx-auto max-w-3xl space-y-5 px-4 py-8">
        <InstallPwaBanner />
        <h1 className="text-2xl font-semibold">Feed del gruppo</h1>
        <FeedList
          key={filter}
          initialPage={feedResult.ok ? feedResult.data : null}
          initialError={feedResult.ok ? null : feedResult.message}
          currentUserId={user.id}
          isAdmin={profile.role === "admin"}
          filter={filter}
          showFilters
        />
      </main>
    </>
  );
}
