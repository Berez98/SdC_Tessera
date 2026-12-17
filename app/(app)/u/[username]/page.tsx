import { notFound, redirect } from "next/navigation.js";
import Link from "next/link.js";
import { Pencil } from "lucide-react";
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
      <main className="mx-auto max-w-lg space-y-4 px-gutter-md py-12">
        <div className="card space-y-4">
          <h1 className="page-title">Profilo</h1>
          <p role="alert" className="font-body text-body-md text-on-error">{identity.message}</p>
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
          <h1 className="page-title">Profilo</h1>
          <p role="alert" className="font-body text-body-md text-on-error">{result.message}</p>
          <LogoutButton />
        </div>
      </div>
    );
  }

  const { profile, avatarUrl, postCount, firstPage, pageError } = result.data;
  const viewerIsAdmin = identity.profile.role === "admin";
  const isOwner = profile.id === identity.user.id;
  const manageAction = isOwner
    ? { href: "/settings/profile", label: "Modifica profilo" }
    : viewerIsAdmin
      ? { href: `/admin/users/${profile.id}/edit`, label: "Modifica utente" }
      : null;

  return (
    <>
      <div className="page-header">
        <div className="min-w-0 space-y-1">
          <p className="font-headline text-headline-lg text-on-surface">Profilo socio</p>
          <p className="page-subtitle">
            {isOwner
              ? "La tua tessera digitale per eventi e verifiche del gruppo."
              : "La tessera digitale del socio per eventi e verifiche del gruppo."}
          </p>
        </div>
        {manageAction && (
          <Link href={manageAction.href} className="button-tonal w-full sm:w-auto">
            <Pencil className="h-4 w-4" aria-hidden="true" />
            <span>{manageAction.label}</span>
          </Link>
        )}
      </div>

      <MembershipCard
        profile={profile}
        avatarUrl={avatarUrl}
        postCount={postCount}
      />

      <section aria-labelledby="profile-posts-heading" className="space-y-4">
        <div className="flex items-center gap-2">
          <h2 className="font-headline text-headline-md text-on-surface" id="profile-posts-heading">Post</h2>
          <span className="badge-numeric">{postCount}</span>
        </div>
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
