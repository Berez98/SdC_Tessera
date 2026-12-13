import { redirect } from "next/navigation.js";
import { getCurrentProfile } from "../../../../lib/auth/session.ts";
import { getViewerAvatarUrl } from "../../../../lib/profile/queries.ts";
import { createClient } from "../../../../lib/supabase/server.ts";
import { LogoutButton } from "../../../components/auth-forms.tsx";
import { ChangePasswordForm } from "../../../components/change-password-form.tsx";
import { NotificationSettings } from "../../../components/notification-settings.tsx";
import { ProfileSettingsForm } from "../../../components/profile-settings-form.tsx";

export const dynamic = "force-dynamic";

export default async function ProfileSettingsPage() {
  const result = await getCurrentProfile();
  if (!result.ok) {
    if (result.code === "unauthenticated") redirect("/login");
    return (
      <main className="mx-auto max-w-lg space-y-4 px-4 py-12">
        <div className="card space-y-4">
          <h1 className="text-2xl font-bold text-ink">Impostazioni profilo</h1>
          <p role="alert" className="text-sm text-red-700 dark:text-red-400">{result.message}</p>
          <LogoutButton />
        </div>
      </main>
    );
  }
  const client = await createClient();
  const avatarUrl = await getViewerAvatarUrl();
  const { count, error: countError } = await client
    .from("push_subscriptions")
    .select("id", { count: "exact", head: true })
    .eq("user_id", result.user.id);
  if (countError) {
    console.error("Push subscription count lookup failed", { code: countError.code });
  }
  const deviceCount = countError ? null : (count ?? 0);
  return (
    <div className="mx-auto w-full max-w-[40rem] space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-ink">Impostazioni profilo</h1>
        <p className="mt-1 text-sm text-ink-muted">
          Personalizza profilo, password e notifiche su questo dispositivo.
        </p>
      </div>
      <section className="card" aria-label="Dati del profilo">
        <ProfileSettingsForm profile={result.profile} avatarUrl={avatarUrl} />
      </section>
      <ChangePasswordForm />
      <NotificationSettings
        notifyNewPosts={result.profile.notify_new_posts}
        notifyNewPolls={result.profile.notify_new_polls}
        notifyNewNotes={result.profile.notify_new_notes}
        deviceCount={deviceCount}
      />
    </div>
  );
}
