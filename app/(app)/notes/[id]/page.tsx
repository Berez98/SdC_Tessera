import Link from "next/link.js";
import { notFound, redirect } from "next/navigation.js";
import { ArrowLeft, Calendar, GitMerge, Tag } from "lucide-react";
import { MarkdownViewer } from "../../../../components/notes/MarkdownViewer.tsx";
import { getCurrentProfile } from "../../../../lib/auth/session.ts";
import { getEventColorStyle } from "../../../../lib/calendar/colors.ts";
import { formatEventDateItalian } from "../../../../lib/calendar/validation.ts";
import { getNoteById } from "../../../../lib/notes/queries.ts";
import { LogoutButton } from "../../../components/auth-forms.tsx";
import { Avatar } from "../../../components/avatar.tsx";
import { NoteDetailActions } from "../../../components/notes/note-detail-actions.tsx";

export const dynamic = "force-dynamic";

type NoteDetailPageProps = {
  params: Promise<{ id: string }>;
};

export default async function NoteDetailPage({ params }: NoteDetailPageProps) {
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
  const eventStyle = note.event ? getEventColorStyle(note.event.color) : null;

  return (
    <div className="space-y-5">
      <div>
        <Link
          href="/notes"
          className="inline-flex min-h-10 items-center gap-1.5 text-sm font-medium text-ink-muted transition-colors hover:text-ink"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Torna agli appunti</span>
        </Link>
      </div>

      <article className="card space-y-5">
        <header className="space-y-3 border-b border-border-subtle pb-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <h1 className="min-w-0 flex-1 break-words text-2xl font-bold tracking-tight text-ink sm:text-3xl">
              {note.title}
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted sm:text-sm">
            <Link
              href={`/u/${note.author.username}`}
              className="inline-flex items-center gap-2 font-semibold text-ink hover:underline"
            >
              <Avatar
                src={note.author.avatarUrl}
                name={note.author.display_name}
                themeColor={note.author.theme_color}
                size="sm"
              />
              <span>{note.author.display_name}</span>
            </Link>
            <span>·</span>
            <span>
              Aggiornato il{" "}
              {new Date(note.updated_at).toLocaleDateString("it-IT", {
                day: "2-digit",
                month: "long",
                year: "numeric",
              })}
            </span>
          </div>

          {note.merged_from_authors.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-border-subtle bg-surface-muted/60 px-3 py-2 text-xs font-medium text-ink">
              <GitMerge className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
              <span>
                Unito da: {note.merged_from_authors.join(", ")}
              </span>
            </div>
          )}

          {(note.event || note.tags.length > 0) && (
            <div className="flex flex-wrap items-center gap-2">
              {note.event && eventStyle && (
                <Link
                  href={`/calendar/${note.event.id}`}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition-opacity hover:opacity-85 ${eventStyle.badge}`}
                >
                  <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {note.event.title} ({formatEventDateItalian(note.event.event_date)})
                  </span>
                </Link>
              )}

              {note.tags.map((tag) => (
                <Link
                  key={tag}
                  href={`/notes?tag=${encodeURIComponent(tag)}`}
                  className="badge hover:bg-accent/10 hover:text-accent"
                >
                  <Tag className="h-3 w-3" aria-hidden="true" />
                  <span>#{tag}</span>
                </Link>
              ))}
            </div>
          )}

          <NoteDetailActions
            noteId={note.id}
            title={note.title}
            content={note.content}
            canManage={canManage}
          />
        </header>

        <MarkdownViewer content={note.content} />
      </article>
    </div>
  );
}
