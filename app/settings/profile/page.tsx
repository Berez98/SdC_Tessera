import { redirect } from "next/navigation.js";
import { getCurrentProfile } from "../../../lib/auth/session.ts";
import { signAvatar } from "../../../lib/profile/queries.ts";
import { createClient } from "../../../lib/supabase/server.ts";
import { LogoutButton } from "../../components/auth-forms.tsx";
import { NotificationSettings } from "../../components/notification-settings.tsx";
import { ProfileSettingsForm } from "../../components/profile-settings-form.tsx";
import { SiteHeader } from "../../components/site-header.tsx";

export const dynamic = "force-dynamic";

export default async function ProfileSettingsPage() {
  const result = await getCurrentProfile();
  if (!result.ok) {
    if (result.code === "unauthenticated") redirect("/login");
    return (
      <main className="mx-auto max-w-lg space-y-4 px-4 py-12">
        <h1 className="text-2xl font-semibold">Impostazioni profilo</h1>
        <p role="alert" className="text-red-800">{result.message}</p>
        <LogoutButton />
      </main>
    );
  }
  const client = await createClient();
  const avatarUrl = await signAvatar(client, result.profile.avatar_path);
  const { count, error: countError } = await client
    .from("push_subscriptions")
    .select("id", { count: "exact", head: true })
    .eq("user_id", result.user.id);
  if (countError) {
    console.error("Push subscription count lookup failed", { code: countError.code });
  }
  const deviceCount = countError ? null : (count ?? 0);
  return (
    <>
      <SiteHeader profile={result.profile} avatarUrl={avatarUrl} />
      <main className="mx-auto max-w-2xl space-y-6 px-4 py-8">
        <h1 className="text-2xl font-semibold">Impostazioni profilo</h1>
        <ProfileSettingsForm profile={result.profile} avatarUrl={avatarUrl} />
        <NotificationSettings
          notifyNewPosts={result.profile.notify_new_posts}
          notifyNewPolls={result.profile.notify_new_polls}
          deviceCount={deviceCount}
        />
      </main>
    </>
  );
}
