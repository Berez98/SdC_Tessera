import Link from "next/link.js";
import { notFound, redirect } from "next/navigation.js";
import { requireAdmin } from "../../../../../lib/auth/session.ts";
import { signAvatar } from "../../../../../lib/profile/queries.ts";
import { isRole } from "../../../../../lib/supabase/roles.ts";
import { createClient } from "../../../../../lib/supabase/server.ts";
import { AdminUserEditForm } from "../../../../components/admin-user-edit-form.tsx";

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
  const { data: profile, error } = await client
    .from("profiles")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  if (error) {
    console.error("Admin user edit lookup failed", { code: error.code, targetId: id });
    return (
      <main className="mx-auto max-w-2xl space-y-4 px-4 py-12">
        <h1 className="text-2xl font-semibold">Modifica utente</h1>
        <p role="alert" className="text-red-800">Impossibile caricare l'utente. Riprova.</p>
        <Link className="link" href="/admin/users">Torna alla gestione utenti</Link>
      </main>
    );
  }
  if (!profile || !isRole(profile.role)) {
    notFound();
  }

  const avatarUrl = await signAvatar(client, profile.avatar_path);
  return (
    <main className="mx-auto max-w-2xl space-y-6 px-4 py-8">
      <div>
        <Link className="link" href="/admin/users">Torna alla gestione utenti</Link>
        <h1 className="mt-4 text-2xl font-semibold">Modifica utente</h1>
        <p className="mt-1 break-all text-sm text-slate-600">@{profile.username}</p>
      </div>
      <AdminUserEditForm profile={{ ...profile, role: profile.role }} avatarUrl={avatarUrl} />
    </main>
  );
}
