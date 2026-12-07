import Link from "next/link.js";
import { notFound, redirect } from "next/navigation.js";
import { ArrowLeft } from "lucide-react";
import { requireAdmin } from "../../../../../lib/auth/session.ts";
import { signAvatar } from "../../../../../lib/profile/queries.ts";
import { isRole } from "../../../../../lib/supabase/roles.ts";
import { createClient } from "../../../../../lib/supabase/server.ts";
import { AdminUserEditForm } from "../../../../components/admin-user-edit-form.tsx";
import { AppShell } from "../../../../components/app-shell.tsx";

export const dynamic = "force-dynamic";

type PageProps = {
  params: Promise<{ id: string }>;
};

export default async function AdminUserEditPage({ params }: PageProps) {
  const { id } = await params;
  const authorization = await requireAdmin();
  if (!authorization.ok) {
    redirect(authorization.code === "unauthenticated" ? "/login" : "/");
  }

  const client = await createClient();
  const viewerAvatarUrl = await signAvatar(client, authorization.profile.avatar_path);
  const { data: profile, error } = await client
    .from("profiles")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  if (error) {
    console.error("Admin user edit lookup failed", { code: error.code, targetId: id });
    return (
      <AppShell profile={authorization.profile} avatarUrl={viewerAvatarUrl} maxWidth="2xl">
        <div className="card space-y-4">
          <h1 className="text-2xl font-bold text-ink">Modifica utente</h1>
          <p role="alert" className="text-sm text-red-700 dark:text-red-400">Impossibile caricare l&apos;utente. Riprova.</p>
          <Link className="link inline-block" href="/admin/users">Torna alla gestione utenti</Link>
        </div>
      </AppShell>
    );
  }
  if (!profile || !isRole(profile.role)) {
    notFound();
  }

  const avatarUrl = await signAvatar(client, profile.avatar_path);
  return (
    <AppShell profile={authorization.profile} avatarUrl={viewerAvatarUrl} maxWidth="2xl">
      <div className="space-y-2">
        <Link className="inline-flex items-center gap-1.5 text-sm font-medium text-ink-muted hover:text-ink" href="/admin/users">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Torna alla gestione utenti</span>
        </Link>
        <h1 className="text-2xl font-bold tracking-tight text-ink">Modifica utente</h1>
        <p className="break-all text-sm text-ink-muted">@{profile.username}</p>
      </div>
      <div className="card">
        <AdminUserEditForm profile={{ ...profile, role: profile.role }} avatarUrl={avatarUrl} />
      </div>
    </AppShell>
  );
}
