import Link from "next/link.js";
import { redirect } from "next/navigation.js";
import { ArrowLeft } from "lucide-react";
import { requireAdmin } from "../../../lib/auth/session.ts";
import { getAdminPolls, parsePollStatus } from "../../../lib/polls/queries.ts";
import { signAvatar } from "../../../lib/profile/queries.ts";
import { createClient } from "../../../lib/supabase/server.ts";
import { AdminPollsPanel } from "../../components/admin-polls-panel.tsx";
import { AppShell } from "../../components/app-shell.tsx";

export const dynamic = "force-dynamic";

type AdminPollsPageProps = {
  searchParams?: Promise<{ [key: string]: string | string[] | undefined }>;
};

const STATUS_LINKS: Array<{ value: "all" | "open" | "closed"; label: string }> = [
  { value: "all", label: "Tutti" },
  { value: "open", label: "Aperti" },
  { value: "closed", label: "Chiusi" },
];

export default async function AdminPollsPage({ searchParams }: AdminPollsPageProps) {
  const authorization = await requireAdmin();
  if (!authorization.ok) {
    redirect(authorization.code === "unauthenticated" ? "/login" : "/");
  }
  const params = (await searchParams) ?? {};
  const status = parsePollStatus(params.stato);
  const result = await getAdminPolls(status);
  const client = await createClient();
  const viewerAvatarUrl = await signAvatar(client, authorization.profile.avatar_path);

  return (
    <AppShell profile={authorization.profile} avatarUrl={viewerAvatarUrl}>
      <div className="space-y-2">
        <Link className="inline-flex items-center gap-1.5 text-sm font-medium text-ink-muted hover:text-ink" href="/">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Torna alla community</span>
        </Link>
        <h1 className="text-2xl font-bold tracking-tight text-ink">Gestione sondaggi</h1>
      </div>

      <nav
        aria-label="Filtro dei sondaggi"
        className="inline-flex flex-wrap gap-1 rounded-xl border border-border-subtle bg-surface-muted p-1"
      >
        {STATUS_LINKS.map(({ value, label }) => (
          <Link
            key={value}
            href={value === "all" ? "/admin/polls" : `/admin/polls?stato=${value}`}
            aria-current={status === value ? "page" : undefined}
            className={status === value
              ? "inline-flex min-h-10 items-center rounded-lg bg-surface px-4 py-1.5 text-sm font-semibold text-ink shadow-xs"
              : "inline-flex min-h-10 items-center rounded-lg px-4 py-1.5 text-sm font-medium text-ink-muted transition-colors hover:text-ink"}
          >
            {label}
          </Link>
        ))}
      </nav>

      {result.ok ? (
        <AdminPollsPanel polls={result.data.polls} />
      ) : (
        <section
          className="card border-red-200 dark:border-red-900/60"
          aria-label="Errore sondaggi"
        >
          <p role="alert" className="text-sm text-red-700 dark:text-red-400">{result.message}</p>
          <Link className="button mt-3" href="/admin/polls">Riprova</Link>
        </section>
      )}
    </AppShell>
  );
}
