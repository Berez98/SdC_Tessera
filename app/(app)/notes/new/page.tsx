import Link from "next/link.js";
import { redirect } from "next/navigation.js";
import { ArrowLeft } from "lucide-react";
import { getCurrentProfile } from "../../../../lib/auth/session.ts";
import { getEvents } from "../../../../lib/calendar/queries.ts";
import { isUuid } from "../../../../lib/feed/types.ts";
import { LogoutButton } from "../../../components/auth-forms.tsx";
import { NoteForm } from "../../../components/notes/note-form.tsx";

export const dynamic = "force-dynamic";

type NewNotePageProps = {
  searchParams?: Promise<{ [key: string]: string | string[] | undefined }>;
};

export default async function NewNotePage({ searchParams }: NewNotePageProps) {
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

  const params = (await searchParams) ?? {};
  const rawEventId = Array.isArray(params.eventId)
    ? params.eventId[0]
    : params.eventId;
  const initialEventId = isUuid(rawEventId) ? rawEventId : null;

  const eventsRes = await getEvents();
  const events = eventsRes.ok ? eventsRes.data : [];

  return (
    <div className="space-y-5">
      <div>
        <Link
          href={initialEventId ? `/calendar/${initialEventId}` : "/notes"}
          className="inline-flex min-h-10 items-center gap-1.5 text-sm font-medium text-ink-muted transition-colors hover:text-ink"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>{initialEventId ? "Torna all'evento" : "Torna agli appunti"}</span>
        </Link>
      </div>

      <section className="card space-y-4">
        <h1 className="text-2xl font-bold tracking-tight text-ink">
          Nuovo appunto
        </h1>
        <NoteForm
          mode="create"
          events={events}
          initialEventId={initialEventId}
        />
      </section>
    </div>
  );
}
