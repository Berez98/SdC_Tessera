import { redirect } from "next/navigation.js";
import { getCurrentProfile } from "../../lib/auth/session.ts";
import { getFeedPage } from "../../lib/feed/queries.ts";
import { LogoutButton } from "../components/auth-forms.tsx";
import { ComposerToggleButton } from "../components/composer-toggle-button.tsx";
import { FeedList } from "../components/feed-list.tsx";
import { InstallPwaBanner } from "../components/install-pwa-banner.tsx";
import { PageHeader } from "../components/page-header.tsx";

export const dynamic = "force-dynamic";

type HomeProps = {
  searchParams?: Promise<{ [key: string]: string | string[] | undefined }>;
};

export default async function Home({ searchParams }: HomeProps) {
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
  if (params.compose === "poll") {
    redirect("/polls?compose=poll");
  }
  if (params.filter === "poll") {
    redirect("/polls");
  }
  const composeParam = params.compose === "post" ? "post" : null;
  const { profile, user } = result;
  const feedResult = await getFeedPage(undefined, { filter: "post" });
  return (
    <>
      <InstallPwaBanner />
      <PageHeader
        title="Post"
        subtitle="Aggiornamenti, link utili e foto condivise dal gruppo."
        action={<ComposerToggleButton mode="post" label="Nuovo post" />}
      />
      <FeedList
        initialPage={feedResult.ok ? feedResult.data : null}
        initialError={feedResult.ok ? null : feedResult.message}
        currentUserId={user.id}
        isAdmin={profile.role === "admin"}
        filter="post"
        initialCompose={composeParam}
      />
    </>
  );
}
