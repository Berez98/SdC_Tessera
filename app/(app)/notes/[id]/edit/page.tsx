import Link from "next/link.js";
import { notFound, redirect } from "next/navigation.js";
import { ArrowLeft } from "lucide-react";
import { getCurrentProfile } from "../../../../../lib/auth/session.ts";
import { getEvents } from "../../../../../lib/calendar/queries.ts";
import { getNoteById } from "../../../../../lib/notes/queries.ts";
import { LogoutButton } from "../../../../components/auth-forms.tsx";
import { NoteForm } from "../../../../components/notes/note-form.tsx";

export const dynamic = "force-dynamic";

type EditNotePageProps = {
  params: Promise<{ id: string }>;
};

export default async function EditNotePage({ params }: EditNotePageProps) {
  const result = await getCurrentProfile();
  if (!result.ok) {
    if (result.code === "unauthenticated") redirect("/login");
    return (
      <main className="mx-auto max-w-lg space-y-4 px-4 py-12">
        <div className="card space-y-4">
          <h1 className="text-2xl font-bold text-ink">Riprendiamoci</h1>
          <p role="alert" className="text-sm text-red-700 dark:text-red-400">
            {result.message}
          </p>
          <LogoutButton />
        </div>
      </main>
    );
  }

  const { id } = await params;
  const loaded = await getNoteById(id);
  if (!loaded.ok) {
    if (loaded.code === "not_found" || loaded.code === "validation") {
      notFound();
    }
    return (
      <section className="card border-red-200 dark:border-red-900/60">
        <p role="alert" className="text-sm font-medium text-red-700 dark:text-red-400">
          {loaded.message}
        </p>
      </section>
    );
  }

  const note = loaded.data;
  const canManage =
    result.profile.role === "admin" || note.author_id === result.user.id;
  if (!canManage) {
    redirect(`/notes/${note.id}`);
  }

  const eventsRes = await getEvents();
  const events = eventsRes.ok ? eventsRes.data : [];

  return (
    <div className="space-y-5">
      <div>
        <Link
          href={`/notes/${note.id}`}
          className="inline-flex min-h-10 items-center gap-1.5 text-sm font-medium text-ink-muted transition-colors hover:text-ink"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Torna all&apos;appunto</span>
        </Link>
      </div>

      <section className="card space-y-4">
        <h1 className="text-2xl font-bold tracking-tight text-ink">
          Modifica appunto
        </h1>
        <NoteForm
          mode="edit"
          events={events}
          initialNote={{
            id: note.id,
            title: note.title,
            content: note.content,
            event_id: note.event_id,
            tags: note.tags,
          }}
        />
      </section>
    </div>
  );
}
