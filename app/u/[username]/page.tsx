import Link from "next/link.js";
import { notFound, redirect } from "next/navigation.js";
import { getCurrentProfile } from "../../../lib/auth/session.ts";
import { getProfileByUsername, signAvatar } from "../../../lib/profile/queries.ts";
import { getProfileThemeClasses } from "../../../lib/profile-themes.ts";
import { createClient } from "../../../lib/supabase/server.ts";
import { Avatar } from "../../components/avatar.tsx";
import { LogoutButton } from "../../components/auth-forms.tsx";
import { FeedList } from "../../components/feed-list.tsx";
import { SiteHeader } from "../../components/site-header.tsx";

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
        <h1 className="text-2xl font-semibold">Profilo</h1>
        <p role="alert" className="text-red-800">{identity.message}</p>
        <LogoutButton />
      </main>
    );
  }

  const result = await getProfileByUsername(username, identity.profile);
  if (!result.ok) {
    if (result.code === "unauthenticated") redirect("/login");
    if (result.code === "not_found") notFound();
    return (
      <main className="mx-auto max-w-lg space-y-4 px-4 py-12">
        <h1 className="text-2xl font-semibold">Profilo</h1>
        <p role="alert" className="text-red-800">{result.message}</p>
        <LogoutButton />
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
    <>
      <SiteHeader profile={identity.profile} avatarUrl={viewerAvatarUrl} />
      <main className="mx-auto max-w-3xl space-y-6 px-4 py-8">
        <section aria-labelledby="profile-heading">
          <div aria-hidden="true" className={`h-24 rounded-2xl sm:h-32 ${theme.banner}`}></div>
          <div className="-mt-10 space-y-3 px-1 sm:-mt-14 sm:px-6">
            <div className="flex flex-wrap items-center gap-4">
              <Avatar src={avatarUrl} name={profile.display_name} themeColor={profile.theme_color} size="lg" />
              <div className="min-w-0 flex-1">
                <h1 className="break-words text-2xl font-semibold" id="profile-heading">
                  {profile.display_name}
                </h1>
                <p className="break-all text-slate-600">@{profile.username}</p>
              </div>
              {profile.role === "admin" && (
                <span className="rounded-full bg-slate-900 px-3 py-1 text-sm font-medium text-white">Admin</span>
              )}
            </div>
            {profile.bio && <p className="break-words whitespace-pre-wrap">{profile.bio}</p>}
            <dl className="flex flex-wrap gap-x-6 gap-y-1 text-sm text-slate-600">
              <div className="flex gap-2">
                <dt>Membro dal</dt>
                <dd>{joinDate(profile.created_at)}</dd>
              </div>
              <div className="flex gap-2">
                <dt>Post</dt>
                <dd>{postCount}</dd>
              </div>
            </dl>
            {isOwner ? (
              <Link className={`button inline-block ${theme.button}`} href="/settings/profile">
                Modifica profilo
              </Link>
            ) : viewerIsAdmin ? (
              <Link className={`button inline-block ${theme.button}`} href={`/admin/users/${profile.id}/edit`}>
                Modifica utente
              </Link>
            ) : null}
          </div>
        </section>
        <section aria-labelledby="profile-posts-heading">
          <h2 className="mb-4 text-xl font-semibold" id="profile-posts-heading">Post</h2>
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
      </main>
    </>
  );
}
