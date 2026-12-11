import { redirect } from "next/navigation.js";
import { getCurrentProfile } from "../../../lib/auth/session.ts";
import { getNoteFilterOptions, getNotes } from "../../../lib/notes/queries.ts";
import { LogoutButton } from "../../components/auth-forms.tsx";
import { NotesList } from "../../components/notes/notes-list.tsx";

export const dynamic = "force-dynamic";

type NotesPageProps = {
  searchParams?: Promise<{ [key: string]: string | string[] | undefined }>;
};

function firstParam(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value[0] ?? "";
  return value ?? "";
}

export default async function NotesPage({ searchParams }: NotesPageProps) {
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
  const query = firstParam(params.q);
  const eventId = firstParam(params.eventId);
  const authorId = firstParam(params.authorId);
  const tag = firstParam(params.tag);
  const cursorCreatedAt = firstParam(params.cursorCreatedAt);
  const cursorId = firstParam(params.cursorId);

  const cursor =
    cursorCreatedAt && cursorId
      ? { createdAt: cursorCreatedAt, id: cursorId }
      : undefined;

  const [notesRes, filterOptionsRes] = await Promise.all([
    getNotes({ query, eventId, authorId, tag, cursor }),
    getNoteFilterOptions(),
  ]);

  const filterOptions = filterOptionsRes.ok
    ? filterOptionsRes.data
    : { events: [], authors: [], tags: [] };

  return (
    <NotesList
      items={notesRes.ok ? notesRes.data.items : []}
      nextCursor={notesRes.ok ? notesRes.data.nextCursor : null}
      filterOptions={filterOptions}
      initialQuery={query}
      initialEventId={eventId}
      initialAuthorId={authorId}
      initialTag={tag}
      initialError={notesRes.ok ? null : notesRes.message}
    />
  );
}
