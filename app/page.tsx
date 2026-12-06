import { redirect } from "next/navigation.js";
import { getCurrentProfile } from "../lib/auth/session.ts";
import { getFeedPage } from "../lib/feed/queries.ts";
import { createClient } from "../lib/supabase/server.ts";
import { signAvatar } from "../lib/profile/queries.ts";
import { LogoutButton } from "./components/auth-forms.tsx";
import { FeedList } from "./components/feed-list.tsx";
import { SiteHeader } from "./components/site-header.tsx";

export const dynamic = "force-dynamic";

export default async function Home() {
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
  const { profile, user } = result;
  const feedResult = await getFeedPage();
  const client = await createClient();
  const avatarUrl = await signAvatar(client, profile.avatar_path);
  return (
    <>
      <SiteHeader profile={profile} avatarUrl={avatarUrl} />
      <main className="mx-auto max-w-3xl space-y-5 px-4 py-8">
        <h1 className="text-2xl font-semibold">Feed del gruppo</h1>
        <FeedList
          initialPage={feedResult.ok ? feedResult.data : null}
          initialError={feedResult.ok ? null : feedResult.message}
          currentUserId={user.id}
          isAdmin={profile.role === "admin"}
        />
      </main>
    </>
  );
}
