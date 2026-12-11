import { notFound, redirect } from "next/navigation.js";
import { getCurrentProfile } from "../../../../lib/auth/session.ts";
import { getEventWithNotes } from "../../../../lib/calendar/queries.ts";
import { LogoutButton } from "../../../components/auth-forms.tsx";
import { CalendarEventDetail } from "../../../components/calendar-event-detail.tsx";

export const dynamic = "force-dynamic";

type EventDetailPageProps = {
  params: Promise<{ id: string }>;
};

export default async function CalendarEventDetailPage({
  params,
}: EventDetailPageProps) {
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
  const loaded = await getEventWithNotes(id);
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

  const isAdmin = result.profile.role === "admin";
  const canManageEvent = isAdmin || loaded.data.event.created_by === result.user.id;

  return (
    <CalendarEventDetail
      initialEvent={loaded.data.event}
      notes={loaded.data.notes}
      viewerNoteId={loaded.data.viewerNoteId}
      canManageEvent={canManageEvent}
      isAdmin={isAdmin}
    />
  );
}
