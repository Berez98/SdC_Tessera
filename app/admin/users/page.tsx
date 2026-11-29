import Link from "next/link.js";
import { redirect } from "next/navigation.js";
import { requireAdmin } from "../../../lib/auth/session.ts";
import { createClient } from "../../../lib/supabase/server.ts";
import { isRole } from "../../../lib/supabase/roles.ts";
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
  const { data, error } = await client.from("profiles")
    .select("username, display_name, role, created_at")
    .order("created_at", { ascending: false, nullsFirst: false })
    .order("username");
  const invalidRoles = data?.some((profile) => !isRole(profile.role));
  if (error || !data || invalidRoles) {
    console.error("Admin user list failed", { code: error?.code ?? "invalid_response" });
  }

  return (
    <main className="mx-auto max-w-3xl space-y-8 px-4 py-8">
      <div>
        <Link className="link" href="/">Torna alla community</Link>
        <h1 className="mt-4 text-2xl font-semibold">Gestione utenti</h1>
      </div>
      <section aria-labelledby="users-heading">
        <h2 className="mb-4 text-xl font-semibold" id="users-heading">Utenti esistenti</h2>
        {error || !data || invalidRoles ? (
          <p role="alert" className="text-red-800">Impossibile caricare gli utenti. Riprova.</p>
        ) : data.length === 0 ? (
          <p>Nessun utente presente.</p>
        ) : (
          <ul className="space-y-3">
            {data.map((profile) => (
              <li className="rounded-lg border bg-white p-4" key={profile.username}>
                <dl className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <div className="min-w-0"><dt className="text-sm text-slate-600">Username</dt><dd className="break-all">{profile.username}</dd></div>
                  <div className="min-w-0"><dt className="text-sm text-slate-600">Nome visualizzato</dt><dd className="break-words">{profile.display_name}</dd></div>
                  <div><dt className="text-sm text-slate-600">Ruolo</dt><dd>{profile.role}</dd></div>
                  <div><dt className="text-sm text-slate-600">Data creazione</dt><dd>{createdDate(profile.created_at)}</dd></div>
                </dl>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section aria-labelledby="create-heading" className="max-w-md">
        <h2 className="mb-4 text-xl font-semibold" id="create-heading">Crea nuovo utente</h2>
        <CreateUserForm />
      </section>
    </main>
  );
}
