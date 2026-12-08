import Link from "next/link.js";
import { redirect } from "next/navigation.js";
import { ArrowLeft } from "lucide-react";
import { requireAdmin } from "../../../lib/auth/session.ts";
import { signAvatar } from "../../../lib/profile/queries.ts";
import { createClient } from "../../../lib/supabase/server.ts";
import { isRole } from "../../../lib/supabase/roles.ts";
import { signPaths } from "../../../lib/supabase/signed-urls.ts";
import { AppShell } from "../../components/app-shell.tsx";
import { Avatar } from "../../components/avatar.tsx";
import { CreateUserForm } from "../../components/auth-forms.tsx";

export const dynamic = "force-dynamic";

function createdDate(value: string | null) {
  if (value === null) return "Data non disponibile";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    console.error("Profile creation timestamp is invalid");
    return "Data non valida";
  }
  return new Intl.DateTimeFormat("it-IT", { dateStyle: "medium", timeZone: "Europe/Rome" }).format(date);
}

export default async function AdminUsersPage() {
  const authorization = await requireAdmin();
  if (!authorization.ok) {
    redirect(authorization.code === "unauthenticated" ? "/login" : "/");
  }
  const client = await createClient();
  const viewerAvatarUrl = await signAvatar(client, authorization.profile.avatar_path);
  const { data, error } = await client.from("profiles")
    .select("id, username, display_name, role, created_at, avatar_path, theme_color")
    .order("created_at", { ascending: false, nullsFirst: false })
    .order("username");
  const invalidRoles = data?.some((profile) => !isRole(profile.role));
  if (error || !data || invalidRoles) {
    console.error("Admin user list failed", { code: error?.code ?? "invalid_response" });
  }

  const signed = await signPaths(
    client,
    "avatars",
    data?.flatMap((profile) => profile.avatar_path ? [profile.avatar_path] : []) ?? [],
    60 * 60,
  );

  return (
    <AppShell profile={authorization.profile} avatarUrl={viewerAvatarUrl}>
      <div className="space-y-2">
        <Link className="inline-flex items-center gap-1.5 text-sm font-medium text-ink-muted hover:text-ink" href="/">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Torna alla community</span>
        </Link>
        <h1 className="text-2xl font-bold tracking-tight text-ink">Gestione utenti</h1>
      </div>

      <section aria-labelledby="users-heading" className="space-y-4">
        <h2 className="text-xl font-semibold text-ink" id="users-heading">Utenti esistenti</h2>
        {error || !data || invalidRoles ? (
          <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300">
            Impossibile caricare gli utenti. Riprova.
          </p>
        ) : data.length === 0 ? (
          <p className="card text-ink-muted">Nessun utente presente.</p>
        ) : (
          <ul className="space-y-3">
            {data.map((profile) => (
              <li className="card" key={profile.id}>
                <div className="flex flex-wrap items-start gap-3">
                  <Avatar
                    src={profile.avatar_path ? signed.urls.get(profile.avatar_path) ?? null : null}
                    name={profile.display_name}
                    themeColor={profile.theme_color}
                  />
                  <dl className="grid min-w-0 flex-1 grid-cols-1 gap-2 sm:grid-cols-2">
                    <div className="min-w-0">
                      <dt className="text-xs font-medium text-ink-muted">Username</dt>
                      <dd className="break-all text-sm">
                        <Link className="link" href={`/u/${profile.username}`}>@{profile.username}</Link>
                      </dd>
                    </div>
                    <div className="min-w-0">
                      <dt className="text-xs font-medium text-ink-muted">Nome visualizzato</dt>
                      <dd className="break-words text-sm font-medium text-ink">
                        <Link className="hover:underline" href={`/u/${profile.username}`}>{profile.display_name}</Link>
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs font-medium text-ink-muted">Ruolo</dt>
                      <dd className="mt-0.5"><span className="badge">{profile.role}</span></dd>
                    </div>
                    <div>
                      <dt className="text-xs font-medium text-ink-muted">Data creazione</dt>
                      <dd className="text-sm text-ink">{createdDate(profile.created_at)}</dd>
                    </div>
                  </dl>
                  <Link className="button-secondary shrink-0 self-center" href={`/admin/users/${profile.id}/edit`}>
                    Modifica
                  </Link>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="create-heading" className="card max-w-md space-y-4">
        <h2 className="text-xl font-semibold text-ink" id="create-heading">Crea nuovo utente</h2>
        <CreateUserForm />
      </section>
    </AppShell>
  );
}
