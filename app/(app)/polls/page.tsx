import { redirect } from "next/navigation.js";
import { getCurrentProfile } from "../../../lib/auth/session.ts";
import { getFeedPage } from "../../../lib/feed/queries.ts";
import { LogoutButton } from "../../components/auth-forms.tsx";
import { ComposerToggleButton } from "../../components/composer-toggle-button.tsx";
import { FeedList } from "../../components/feed-list.tsx";
import { InstallPwaBanner } from "../../components/install-pwa-banner.tsx";
import { PageHeader } from "../../components/page-header.tsx";

export const dynamic = "force-dynamic";

type PollsPageProps = {
  searchParams?: Promise<{ [key: string]: string | string[] | undefined }>;
};

export default async function PollsPage({ searchParams }: PollsPageProps) {
  const result = await getCurrentProfile();
  if (!result.ok) {
    if (result.code === "unauthenticated") redirect("/login");
    return (
      <main className="mx-auto max-w-lg space-y-4 px-gutter-md py-12">
        <div className="card space-y-4">
          <h1 className="page-title">Riprendiamoci</h1>
          <p role="alert" className="text-body-md text-on-error">{result.message}</p>
          <LogoutButton />
        </div>
      </main>
    );
  }
  const params = (await searchParams) ?? {};
  const composeParam = params.compose === "poll" ? "poll" : null;
  const { profile, user } = result;
  const feedResult = await getFeedPage(undefined, { filter: "poll" });
  return (
    <>
      <InstallPwaBanner />
      <PageHeader
        title="Sondaggi"
        subtitle="Proposte, votazioni e disponibilità per gli eventi del gruppo."
        action={<ComposerToggleButton mode="poll" label="Nuovo sondaggio" />}
      />
      <FeedList
        initialPage={feedResult.ok ? feedResult.data : null}
        initialError={feedResult.ok ? null : feedResult.message}
        currentUserId={user.id}
        isAdmin={profile.role === "admin"}
        filter="poll"
        initialCompose={composeParam}
      />
    </>
  );
}
