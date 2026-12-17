import Link from "next/link.js";
import { redirect } from "next/navigation.js";
import { ArrowLeft } from "lucide-react";
import { requireAdmin } from "../../../../lib/auth/session.ts";
import { getAdminPolls, parsePollStatus } from "../../../../lib/polls/queries.ts";
import { AdminPollsPanel } from "../../../components/admin-polls-panel.tsx";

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

  return (
    <>
      <div className="space-y-2">
        <Link
          className="inline-flex min-h-11 items-center gap-1.5 font-body text-body-md font-medium text-on-surface-variant transition-colors hover:text-on-surface"
          href="/"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Torna alla community</span>
        </Link>
        <h1 className="page-title">Gestione sondaggi</h1>
      </div>

      <nav
        aria-label="Filtro dei sondaggi"
        className="segmented"
      >
        {STATUS_LINKS.map(({ value, label }) => (
          <Link
            key={value}
            href={value === "all" ? "/admin/polls" : `/admin/polls?stato=${value}`}
            aria-current={status === value ? "page" : undefined}
            className={status === value
              ? "segmented-item segmented-item-active"
              : "segmented-item"}
          >
            {label}
          </Link>
        ))}
      </nav>

      {result.ok ? (
        <AdminPollsPanel polls={result.data.polls} />
      ) : (
        <section className="card" aria-label="Errore sondaggi">
          <p role="alert" className="alert-error">{result.message}</p>
          <Link className="button mt-3" href="/admin/polls">Riprova</Link>
        </section>
      )}
    </>
  );
}
