import Link from "next/link.js";
import { redirect } from "next/navigation.js";
import { ArrowLeft } from "lucide-react";
import { requireAdmin } from "../../../../../lib/auth/session.ts";
import { getEvents } from "../../../../../lib/calendar/queries.ts";
import { getNotesByIds } from "../../../../../lib/notes/queries.ts";
import { LogoutButton } from "../../../../components/auth-forms.tsx";
import { AdminNotesMergeForm } from "../../../../components/notes/admin-notes-merge-form.tsx";

export const dynamic = "force-dynamic";

type MergeNotesPageProps = {
  searchParams?: Promise<{ [key: string]: string | string[] | undefined }>;
};

export default async function AdminNotesMergePage({
  searchParams,
}: MergeNotesPageProps) {
  const authorization = await requireAdmin();
  if (!authorization.ok) {
    if (authorization.code === "unauthenticated") redirect("/login");
    if (authorization.code === "forbidden") redirect("/");
    return (
      <main className="mx-auto max-w-lg space-y-4 px-4 py-12">
        <div className="card space-y-4">
          <h1 className="text-2xl font-bold text-ink">Merge appunti</h1>
          <p role="alert" className="text-sm text-red-700 dark:text-red-400">
            {authorization.message}
          </p>
          <LogoutButton />
        </div>
      </main>
    );
  }

  const params = (await searchParams) ?? {};
  const rawIds = Array.isArray(params.ids) ? params.ids[0] : params.ids;
  const ids = (rawIds ?? "")
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean);

  const [notesRes, eventsRes] = await Promise.all([
    getNotesByIds(ids),
    getEvents(),
  ]);

  return (
    <div className="space-y-5">
      <div>
        <Link
          href="/admin/notes"
          className="inline-flex min-h-10 items-center gap-1.5 text-sm font-medium text-ink-muted transition-colors hover:text-ink"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Torna a gestione appunti</span>
        </Link>
      </div>

      {!notesRes.ok ? (
        <section className="card space-y-3 border-red-200 dark:border-red-900/60">
          <h1 className="text-xl font-bold text-ink">Merge appunti</h1>
          <p role="alert" className="text-sm font-medium text-red-700 dark:text-red-400">
            {notesRes.message}
          </p>
          <Link href="/admin/notes" className="button-secondary w-fit">
            Seleziona almeno 2 appunti
          </Link>
        </section>
      ) : (
        <section className="card space-y-4">
          <h1 className="text-2xl font-bold tracking-tight text-ink">
            Unisci appunti
          </h1>
          <AdminNotesMergeForm
            sourceNotes={notesRes.data}
            events={eventsRes.ok ? eventsRes.data : []}
          />
        </section>
      )}
    </div>
  );
}
