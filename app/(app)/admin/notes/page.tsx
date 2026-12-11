import { redirect } from "next/navigation.js";
import { requireAdmin } from "../../../../lib/auth/session.ts";
import { getAdminNotes, getNoteFilterOptions } from "../../../../lib/notes/queries.ts";
import { LogoutButton } from "../../../components/auth-forms.tsx";
import { AdminNotesPanel } from "../../../components/notes/admin-notes-panel.tsx";

export const dynamic = "force-dynamic";

type AdminNotesPageProps = {
  searchParams?: Promise<{ [key: string]: string | string[] | undefined }>;
};

function firstParam(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value[0] ?? "";
  return value ?? "";
}

export default async function AdminNotesPage({ searchParams }: AdminNotesPageProps) {
  const authorization = await requireAdmin();
  if (!authorization.ok) {
    if (authorization.code === "unauthenticated") redirect("/login");
    if (authorization.code === "forbidden") redirect("/");
    return (
      <main className="mx-auto max-w-lg space-y-4 px-4 py-12">
        <div className="card space-y-4">
          <h1 className="text-2xl font-bold text-ink">Gestione appunti</h1>
          <p role="alert" className="text-sm text-red-700 dark:text-red-400">
            {authorization.message}
          </p>
          <LogoutButton />
        </div>
      </main>
    );
  }

  const params = (await searchParams) ?? {};
  const query = firstParam(params.q);
  const eventId = firstParam(params.eventId);
  const authorId = firstParam(params.authorId);

  const [notesRes, filterRes] = await Promise.all([
    getAdminNotes({ query, eventId, authorId }),
    getNoteFilterOptions(),
  ]);

  const filterOptions = filterRes.ok
    ? filterRes.data
    : { events: [], authors: [], tags: [] };

  return (
    <AdminNotesPanel
      initialNotes={notesRes.ok ? notesRes.data : []}
      filterOptions={filterOptions}
      initialQuery={query}
      initialEventId={eventId}
      initialAuthorId={authorId}
      initialError={notesRes.ok ? null : notesRes.message}
    />
  );
}
