import Link from "next/link.js";
import { redirect } from "next/navigation.js";
import { ArrowLeft } from "lucide-react";
import { requireAdmin } from "../../../../lib/auth/session.ts";
import { createClient } from "../../../../lib/supabase/server.ts";
import { isRole } from "../../../../lib/supabase/roles.ts";
import { signPaths } from "../../../../lib/supabase/signed-urls.ts";
import { Avatar } from "../../../components/avatar.tsx";
import { CreateUserForm } from "../../../components/auth-forms.tsx";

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
    <>
      <div className="space-y-2">
        <Link className="inline-flex min-h-11 items-center gap-1.5 font-body text-body-md font-medium text-on-surface-variant transition-colors hover:text-on-surface" href="/">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Torna alla community</span>
        </Link>
        <h1 className="page-title">Gestione utenti</h1>
      </div>

      <section aria-labelledby="users-heading" className="space-y-4">
        <h2 className="font-headline text-headline-md text-on-surface" id="users-heading">Utenti esistenti</h2>
        {error || !data || invalidRoles ? (
          <p role="alert" className="rounded-md border-error-container bg-error-container p-4 font-body text-body-md text-on-error-container">
            Impossibile caricare gli utenti. Riprova.
          </p>
        ) : data.length === 0 ? (
          <p className="card font-body text-body-md text-on-surface-variant">Nessun utente presente.</p>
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
                      <dt className="font-body text-label-sm font-medium text-on-surface-variant">Username</dt>
                      <dd className="break-all text-sm">
                        <Link className="link" href={`/u/${profile.username}`}>@{profile.username}</Link>
                      </dd>
                    </div>
                    <div className="min-w-0">
                      <dt className="font-body text-label-sm font-medium text-on-surface-variant">Nome visualizzato</dt>
                      <dd className="break-words font-body text-body-md font-medium text-on-surface">
                        <Link className="hover:underline" href={`/u/${profile.username}`}>{profile.display_name}</Link>
                      </dd>
                    </div>
                    <div>
                      <dt className="font-body text-label-sm font-medium text-on-surface-variant">Ruolo</dt>
                      <dd className="mt-0.5"><span className="badge">{profile.role}</span></dd>
                    </div>
                    <div>
                      <dt className="font-body text-label-sm font-medium text-on-surface-variant">Data creazione</dt>
                      <dd className="font-body text-body-md text-on-surface">{createdDate(profile.created_at)}</dd>
                    </div>
                  </dl>
                  <Link className="button-tonal shrink-0 self-center" href={`/admin/users/${profile.id}/edit`}>
                    Modifica
                  </Link>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="create-heading" className="card max-w-md space-y-4">
        <h2 className="font-headline text-headline-md text-on-surface" id="create-heading">Crea nuovo utente</h2>
        <CreateUserForm />
      </section>
    </>
  );
}
