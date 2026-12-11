import { notFound, redirect } from "next/navigation.js";
import { getCurrentProfile } from "../../../../lib/auth/session.ts";
import { getProfileByUsername } from "../../../../lib/profile/queries.ts";
import { LogoutButton } from "../../../components/auth-forms.tsx";
import { FeedList } from "../../../components/feed-list.tsx";
import { MembershipCard } from "../../../components/membership-card.tsx";

export const dynamic = "force-dynamic";

type PageProps = {
  params: Promise<{ username: string }>;
};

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
      <div className="mx-auto max-w-lg space-y-4 py-12">
        <div className="card space-y-4">
          <h1 className="text-2xl font-bold text-ink">Profilo</h1>
          <p role="alert" className="text-sm text-red-700 dark:text-red-400">{result.message}</p>
          <LogoutButton />
        </div>
      </div>
    );
  }

  const { profile, avatarUrl, postCount, firstPage, pageError } = result.data;
  const viewerIsAdmin = identity.profile.role === "admin";
  const isOwner = profile.id === identity.user.id;

  return (
    <>
      <MembershipCard
        profile={profile}
        avatarUrl={avatarUrl}
        postCount={postCount}
        isOwner={isOwner}
        viewerIsAdmin={viewerIsAdmin}
      />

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
    </>
  );
}
