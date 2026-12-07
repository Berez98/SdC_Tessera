import { redirect } from "next/navigation.js";
import { getCurrentProfile } from "../../../lib/auth/session.ts";
import { signAvatar } from "../../../lib/profile/queries.ts";
import { createClient } from "../../../lib/supabase/server.ts";
import { AppShell } from "../../components/app-shell.tsx";
import { LogoutButton } from "../../components/auth-forms.tsx";
import { NotificationSettings } from "../../components/notification-settings.tsx";
import { ProfileSettingsForm } from "../../components/profile-settings-form.tsx";
import { ThemeToggle } from "../../components/theme-toggle.tsx";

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
    <AppShell profile={result.profile} avatarUrl={avatarUrl} maxWidth="2xl">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-ink">Impostazioni profilo</h1>
        <p className="mt-1 text-sm text-ink-muted">
          Personalizza profilo, tema dell&apos;applicazione e notifiche su questo dispositivo.
        </p>
      </div>
      <section className="card space-y-4" aria-labelledby="app-appearance-heading">
        <div>
          <h2 id="app-appearance-heading" className="text-lg font-semibold text-ink">Aspetto dell&apos;app</h2>
          <p className="mt-1 text-sm text-ink-muted">
            Scegli se seguire il tema del dispositivo oppure forzare la modalità chiara o scura.
          </p>
        </div>
        <ThemeToggle variant="segmented" />
      </section>
      <section className="card" aria-label="Dati del profilo">
        <ProfileSettingsForm profile={result.profile} avatarUrl={avatarUrl} />
      </section>
      <NotificationSettings
        notifyNewPosts={result.profile.notify_new_posts}
        notifyNewPolls={result.profile.notify_new_polls}
        deviceCount={deviceCount}
      />
    </AppShell>
  );
}
