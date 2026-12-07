import Link from "next/link.js";
import { notFound, redirect } from "next/navigation.js";
import { CalendarDays, FileText, Pencil } from "lucide-react";
import { getCurrentProfile } from "../../../lib/auth/session.ts";
import { getProfileByUsername, signAvatar } from "../../../lib/profile/queries.ts";
import { getProfileThemeClasses } from "../../../lib/profile-themes.ts";
import { createClient } from "../../../lib/supabase/server.ts";
import { AppShell } from "../../components/app-shell.tsx";
import { Avatar } from "../../components/avatar.tsx";
import { LogoutButton } from "../../components/auth-forms.tsx";
import { FeedList } from "../../components/feed-list.tsx";

export const dynamic = "force-dynamic";

type PageProps = {
  params: Promise<{ username: string }>;
};

function joinDate(value: string | null) {
  if (value === null) return "Data non disponibile";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    console.error("Profile creation timestamp is invalid");
    return "Data non valida";
  }
  return new Intl.DateTimeFormat("it-IT", { dateStyle: "long", timeZone: "Europe/Rome" }).format(date);
}

export default async function ProfilePage({ params }: PageProps) {
  const { username } = await params;
  const identity = await getCurrentProfile();
  if (!identity.ok) {
    if (identity.code === "unauthenticated") redirect("/login");
    return (
      <main className="mx-auto max-w-lg space-y-4 px-4 py-12">
        <div className="card space-y-4">
          <h1 className="text-2xl font-bold text-ink">Profilo</h1>
          <p role="alert" className="text-sm text-red-700 dark:text-red-400">{identity.message}</p>
          <LogoutButton />
        </div>
      </main>
    );
  }

  const result = await getProfileByUsername(username, identity.profile);
  if (!result.ok) {
    if (result.code === "unauthenticated") redirect("/login");
    if (result.code === "not_found") notFound();
    return (
      <main className="mx-auto max-w-lg space-y-4 px-4 py-12">
        <div className="card space-y-4">
          <h1 className="text-2xl font-bold text-ink">Profilo</h1>
          <p role="alert" className="text-sm text-red-700 dark:text-red-400">{result.message}</p>
          <LogoutButton />
        </div>
      </main>
    );
  }

  const { profile, avatarUrl, postCount, firstPage, pageError } = result.data;
  const theme = getProfileThemeClasses(profile.theme_color);
  const isOwner = profile.id === identity.user.id;
  const viewerIsAdmin = identity.profile.role === "admin";
  const client = await createClient();
  const viewerAvatarUrl = await signAvatar(client, identity.profile.avatar_path);

  return (
    <AppShell profile={identity.profile} avatarUrl={viewerAvatarUrl}>
      <section
        aria-labelledby="profile-heading"
        className="overflow-hidden rounded-2xl border border-border-subtle bg-surface shadow-xs"
      >
        <div aria-hidden="true" className={`h-28 sm:h-36 ${theme.banner}`} />
        <div className="px-4 pb-5 sm:px-6 sm:pb-6">
          <div className="-mt-12 flex flex-wrap items-end justify-between gap-3">
            <Avatar src={avatarUrl} name={profile.display_name} themeColor={profile.theme_color} size="lg" />
            <div className="flex flex-wrap items-center gap-2 pt-2">
              {profile.role === "admin" && (
                <span className="rounded-full bg-slate-900 px-3 py-1 text-xs font-semibold text-white dark:bg-zinc-100 dark:text-zinc-950">
                  Admin
                </span>
              )}
              {isOwner ? (
                <Link className={`button ${theme.button}`} href="/settings/profile">
                  <Pencil className="h-4 w-4" aria-hidden="true" />
                  <span>Modifica profilo</span>
                </Link>
              ) : viewerIsAdmin ? (
                <Link className={`button ${theme.button}`} href={`/admin/users/${profile.id}/edit`}>
                  <Pencil className="h-4 w-4" aria-hidden="true" />
                  <span>Modifica utente</span>
                </Link>
              ) : null}
            </div>
          </div>

          <div className="mt-4 space-y-3">
            <div className="min-w-0">
              <h1 className="break-words text-2xl font-bold tracking-tight text-ink" id="profile-heading">
                {profile.display_name}
              </h1>
              <p className="break-all text-sm text-ink-muted">@{profile.username}</p>
            </div>
            {profile.bio && (
              <p className="break-words whitespace-pre-wrap text-sm leading-relaxed text-ink sm:text-base">
                {profile.bio}
              </p>
            )}
            <dl className="flex flex-wrap gap-x-6 gap-y-2 border-t border-border-subtle pt-3 text-sm text-ink-muted">
              <div className="flex items-center gap-1.5">
                <CalendarDays className="h-4 w-4 shrink-0" aria-hidden="true" />
                <dt>Membro dal</dt>
                <dd className="font-medium text-ink">{joinDate(profile.created_at)}</dd>
              </div>
              <div className="flex items-center gap-1.5">
                <FileText className="h-4 w-4 shrink-0" aria-hidden="true" />
                <dt>Post</dt>
                <dd>{postCount}</dd>
              </div>
            </dl>
          </div>
        </div>
      </section>

      <section aria-labelledby="profile-posts-heading" className="space-y-4">
        <h2 className="text-xl font-bold tracking-tight text-ink" id="profile-posts-heading">Post</h2>
        <FeedList
          initialPage={firstPage}
          initialError={pageError}
          currentUserId={identity.user.id}
          isAdmin={viewerIsAdmin}
          authorId={profile.id}
          showComposer={false}
          emptyMessage="Nessun post pubblicato."
        />
      </section>
    </AppShell>
  );
}
